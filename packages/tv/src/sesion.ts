/**
 * Un canal que alguien está viendo: baja sus partes y, si la fuente falla, se traba o se queda en negro, sigue con otra
 * sin cortar al reproductor. Se reproduce con retraso para que un cambio de fuente gaste el colchón y no se note.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Fuente } from './listas.js';
import { bajar, elegirVariante, leerMaestra, leerMedia, UA, type Media, type Segmento } from './hls.js';
import { AVISO, abrirFuente, resolutorDe, sirve as sirveFuente, type Abierta, type Salud } from './fuentes.js';
import { alturaDe, audioPrimero, claveDe, idiomaCorto, idiomasDeAudio, revisarImagen } from './video.js';

const VENTANA = 24, GUARDADAS = 60, RETRASO_S = 30, INACTIVO_MS = 45_000;
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface Parte { n: number; dur: number; disc: boolean; init: number | null; key: string | null }
/** Lista que ve el reproductor: termina `retraso` segundos antes de lo último bajado. */
export function escribirLista(partes: Parte[], retraso: number, discIdas: number): string | null {
  let fin = partes.length - 1, ac = 0;
  while (fin > 0 && ac + partes[fin].dur <= retraso) ac += partes[fin--].dur;
  const desde = Math.max(0, fin - VENTANA + 1), v = partes.slice(desde, fin + 1);
  if (!v.length) return null;
  const out = ['#EXTM3U', '#EXT-X-VERSION:6', `#EXT-X-TARGETDURATION:${Math.ceil(Math.max(...v.map((s) => s.dur)))}`, `#EXT-X-START:TIME-OFFSET=-${RETRASO_S}`,
    `#EXT-X-MEDIA-SEQUENCE:${v[0].n}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${discIdas + partes.slice(0, desde).filter((s) => s.disc).length + (v[0].disc ? 1 : 0)}`];
  let init: number | null = null, key: string | null = null;
  v.forEach((s, i) => {
    const corte = s.disc && i > 0;
    if (corte) out.push('#EXT-X-DISCONTINUITY');
    if (s.key !== key) { out.push(s.key ?? '#EXT-X-KEY:METHOD=NONE'); key = s.key; }
    if (s.init !== null && (s.init !== init || corte)) { out.push(`#EXT-X-MAP:URI="${s.init}.mp4"`); init = s.init; }
    out.push(`#EXTINF:${s.dur.toFixed(3)},`, `${s.n}.ts`);
  });
  return out.join('\n') + '\n';
}

export interface Entorno {
  /** Fuentes del canal, ya ordenadas. */
  fuentes(): Fuente[];
  salud: Map<string, Salud>;
  /** Idiomas de los países elegidos: su audio va primero. */
  idiomas: string[];
  log(msg: string): void;
}

export class Sesion {
  fuente: Fuente | null = null; cambios = 0; readonly desde = Date.now(); parada = false;
  private partes: Parte[] = []; private inits = new Map<string, { i: number; datos: Buffer }>();
  // Numeración por hora: si el servidor se reinicia, la lista nueva sigue hacia adelante y el reproductor no se pierde.
  private seq = Math.floor(Date.now() / 2000);
  private abierta: Abierta | null = null; private ultimo: number | null = null; private corte = false; private target = 6;
  private retraso: number | null = null; private discIdas = 0; private pedido = Date.now(); private nuevaT = Date.now();
  private carpeta = ''; private ff: ChildProcess | null = null; private ffDir = '';
  private negras = 0; private revisada = 0; private revisando = false; private audio: { i: number; n: number } | false | null = null;
  private espera = new Set<() => void>(); private probadas = new Map<string, number>();
  constructor(readonly canal: string, private e: Entorno) { void this.correr().catch((x) => e.log(`sesión detenida: ${x?.message}`)).finally(() => this.cerrar()); }

  parar() { this.parada = true; this.avisar(); }
  private avisar() { for (const f of this.espera) f(); this.espera.clear(); }
  private async cerrar() {
    this.parada = true; this.avisar(); await this.matar();
    if (this.carpeta) await rm(this.carpeta, { recursive: true, force: true }).catch(() => {});
  }
  private async matar() {
    const p = this.ff, d = this.ffDir; this.ff = null; this.ffDir = '';
    if (p && p.exitCode === null && p.signalCode === null) { const fin = new Promise((r) => p.once('exit', r)); p.kill('SIGKILL'); await Promise.race([fin, dormir(3000)]); }
    if (d) await rm(d, { recursive: true, force: true }).catch(() => {});
  }

  /** Abre la mejor fuente disponible que no sea la actual ni una que acabe de fallar. */
  private async elegir(): Promise<boolean> {
    const todas = this.e.fuentes(), actual = this.fuente?.url, reciente = (f: Fuente) => Date.now() - (this.probadas.get(f.url) ?? 0) < 60_000;
    const sirve = (f: Fuente) => sirveFuente(f, this.e.salud.get(f.url)) !== false;
    // Primero las sanas; las que constan caídas solo si no queda otra, y la actual al final.
    const cola = [...todas.filter((f) => f.url !== actual && sirve(f) && !reciente(f)), ...todas.filter((f) => f.url !== actual && !sirve(f) && !reciente(f)), ...todas.filter((f) => f.url === actual)];
    for (const f of cola) {
      if (this.parada || Date.now() - this.pedido > INACTIVO_MS) return false;
      this.probadas.set(f.url, Date.now());
      try {
        const a = await abrirFuente(f);
        await this.matar();
        if (a.tipo === 'ts') { await this.partir(['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '4', ...this.ent(a.url, a.headers)], ['-map', '0:v?', '-map', '0:a?']); void this.medir(f); }
        else if (a.tipo === 'separado') await this.juntarAudio(a);
        if (a.h && resolutorDe(f)?.sinRevisar) this.e.salud.set(f.url, { t: Date.now(), ok: true, lento: 0.3, h: a.h });
        if (this.fuente && f.url !== actual) { this.cambios++; this.e.log(`cambio de fuente (${a.h || '?'}p)`); }
        this.fuente = f; this.abierta = a; this.ultimo = null; this.corte = this.partes.length > 0; this.audio = null; this.negras = 0; this.nuevaT = Date.now();
        return true;
      } catch (x: any) { this.marcar(f, x?.message); }
    }
    return false;
  }
  private marcar(f: Fuente, error: unknown) { this.e.salud.set(f.url, { ...(this.e.salud.get(f.url) ?? { lento: 9, h: 0 }), t: Date.now(), ok: false, error: String(error).slice(0, 80) }); }

  private ent(url: string, h: Record<string, string>): string[] {
    const { 'User-Agent': ua = UA, ...resto } = h, cab = Object.entries(resto).filter(([k, v]) => !/[\r\n]/.test(k + v)).map(([k, v]) => `${k}: ${v}\r\n`).join('');
    // Solo protocolos de red: una lista ajena no puede hacer que ffmpeg lea archivos locales.
    return ['-protocol_whitelist', 'http,https,tcp,tls,crypto', '-user_agent', ua, ...(cab ? ['-headers', cab] : []), '-i', url];
  }
  /** ffmpeg parte un flujo en trozos HLS, sin recodificar, en una carpeta temporal. */
  private async partir(entradas: string[], mapas: string[]) {
    const d = await mkdtemp(join(tmpdir(), 'tv-ff-'));
    const p = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', ...entradas, ...mapas, '-c', 'copy', '-f', 'hls', '-hls_time', '4', '-hls_list_size', '10', '-hls_flags', 'delete_segments+omit_endlist+temp_file',
      '-hls_segment_filename', join(d, 's%06d.ts'), join(d, 'index.m3u8')], { stdio: 'ignore' });
    p.on('error', () => {}); this.ff = p; this.ffDir = d;
    for (let i = 0; i < 60 && !this.parada; i++) {
      if (await stat(join(d, 'index.m3u8')).catch(() => null)) return;
      if (p.exitCode !== null || p.signalCode !== null || p.pid === undefined) break;
      await dormir(500);
    }
    await this.matar(); throw new Error('el flujo no arrancó');
  }
  /** Audio en otra lista (Pluto): se une a la mejor variante de video, con el idioma del país por delante. */
  private async juntarAudio(a: Abierta) {
    const v = elegirVariante(leerMaestra(a.maestra!, a.url));
    if (!v) throw new Error('lista vacía');
    const puntos = (l: string) => (this.e.idiomas.includes(idiomaCorto(/LANGUAGE="([^"]+)/.exec(l)?.[1] ?? '')) ? 3 : 0) + (l.includes('DEFAULT=YES') ? 2 : 0);
    const l = [...a.maestra!.matchAll(/#EXT-X-MEDIA:[^\n]*TYPE=AUDIO[^\n]*/g)].map((m) => m[0]).sort((x, y) => puntos(y) - puntos(x))[0] ?? '', u = /URI="([^"]+)"/.exec(l)?.[1];
    await this.partir([...this.ent(v.url, a.headers), ...(u ? this.ent(new URL(u, a.url).toString(), a.headers) : [])], ['-map', '0:v:0', '-map', u ? '1:a:0' : '0:a?']);
  }
  private async medir(f: Fuente) {
    const d = this.ffDir;
    for (let i = 0; i < 40 && this.ffDir === d; i++) {
      await dormir(1000);
      const ts = (await readdir(d).catch(() => [])).filter((x) => x.endsWith('.ts')).sort();
      if (ts.length < 2) continue;
      const b = await readFile(join(d, ts[0])).catch(() => null), h = b ? await alturaDe(b) : 0;
      if (h) this.e.salud.set(f.url, { t: Date.now(), ok: true, lento: 0.3, h, tMedida: Date.now() });
      return;
    }
  }

  private async lista(): Promise<Media> {
    if (this.ffDir) return leerMedia(await readFile(join(this.ffDir, 'index.m3u8'), 'utf8'), `file://${this.ffDir}/`);
    const r = await bajar(this.abierta!.url, { headers: this.abierta!.headers, ms: 8000, limite: 2_000_000 });
    return leerMedia(r.datos.toString('utf8'), r.url);
  }
  private async cuerpo(s: Segmento): Promise<{ datos: Buffer; seg: number }> {
    if (this.ffDir) return { datos: await readFile(join(this.ffDir, s.url.slice(s.url.lastIndexOf('/') + 1))), seg: 0 };
    const o = { headers: this.abierta!.headers, ms: Math.max(6, s.dur * 1.5) * 1000 };
    return bajar(s.url, o).catch(() => bajar(s.url, o)); // un tropiezo suelto no cambia de fuente
  }

  private async correr() {
    this.carpeta = await mkdtemp(join(tmpdir(), 'tv-'));
    if (!(await this.elegir())) { this.e.log('sin fuentes que funcionen'); return; }
    let fallos = 0, lentas = 0;
    const mala = async (por: string) => { fallos = lentas = 0; this.e.log(`fuente con problemas (${por})`); if (this.fuente) this.marcar(this.fuente, por); if (!(await this.elegir())) await dormir(3000); };
    while (!this.parada && Date.now() - this.pedido <= INACTIVO_MS) {
      try {
        if (!this.abierta) throw new Error('sin fuente');
        const m = await this.lista();
        this.target = m.target;
        if (!m.segs.length) throw new Error('lista vacía');
        // Al arrancar, todo el colchón que tenga la fuente; tras un cambio, solo lo último para no repetir.
        let nuevas = this.ultimo === null ? m.segs.slice(this.partes.length ? -2 : -12) : m.segs.filter((s) => s.n > this.ultimo!);
        if (!nuevas.length && m.segs.at(-1)!.n < this.ultimo! - 5) nuevas = m.segs.slice(-3); // reinició su numeración
        if (nuevas.length) this.nuevaT = Date.now();
        else if (Date.now() - this.nuevaT > Math.max(15, 3 * m.target) * 1000) { await mala('señal detenida'); continue; }
        if (this.ff && (this.ff.exitCode !== null || this.ff.signalCode !== null)) { await mala('el flujo se cortó'); continue; }
        if (nuevas.some((s) => AVISO.test(s.url))) { await mala('canal retirado'); continue; }
        let motivo = '';
        for (const s of nuevas) {
          if (this.parada) break;
          let { datos, seg } = await this.cuerpo(s);
          if (datos.length < 500) throw new Error('parte vacía');
          lentas = seg > s.dur * 0.9 ? lentas + 1 : Math.max(0, lentas - 1);
          if (!s.map && !s.key) datos = await this.ordenarAudio(datos);
          await this.agregar(s, datos);
          this.ultimo = s.n;
          if (Date.now() - this.revisada > 20_000 && !this.revisando) void this.revisar(datos, s);
          if (this.negras >= 3) { motivo = 'sin imagen'; break; }
          if (lentas >= 3) { motivo = 'se traba'; break; }
        }
        fallos = 0;
        if (motivo) { await mala(motivo); continue; }
        if (m.fin) { await mala('la lista terminó'); continue; }
      } catch (x: any) { if (++fallos >= 2) { await mala(String(x?.message ?? x).slice(0, 60)); continue; } }
      await dormir(Math.max(1000, this.target * 500));
    }
    this.e.log(`terminó (${Math.round((Date.now() - this.desde) / 60000)} min, ${this.cambios} cambios)`);
  }
  private async revisar(datos: Buffer, s: Segmento) {
    this.revisando = true; this.revisada = Date.now();
    const f = this.fuente?.url, enc = s.map ? this.inits.get(s.map)?.datos : undefined;
    try {
      const v = await revisarImagen(enc ? Buffer.concat([enc, datos]) : datos, await claveDe(s, this.abierta?.headers));
      if (this.fuente?.url === f && v !== 'no-se-sabe') this.negras = v === 'bien' ? 0 : this.negras + 1;
    } finally { this.revisando = false; }
  }
  /** Varias pistas de audio y la del país no es la primera: se pone por delante. Se decide una vez por fuente. */
  private async ordenarAudio(datos: Buffer): Promise<Buffer> {
    try {
      if (this.audio === null) {
        this.audio = false;
        const l = (await idiomasDeAudio(datos)).map(idiomaCorto), i = l.findIndex((x) => this.e.idiomas.includes(x));
        if (i > 0) this.audio = { i, n: l.length };
      }
      if (!this.audio) return datos;
      const b = await audioPrimero(datos, this.audio.i, this.audio.n);
      return b.length > 1000 ? b : datos;
    } catch { return datos; }
  }
  private async agregar(s: Segmento, datos: Buffer) {
    let init: number | null = null;
    if (s.map) {
      if (!this.inits.has(s.map)) this.inits.set(s.map, { i: this.inits.size, datos: (await bajar(s.map, { headers: this.abierta!.headers, ms: 8000 })).datos });
      init = this.inits.get(s.map)!.i;
    }
    const n = this.seq++;
    await writeFile(join(this.carpeta, String(n)), datos);
    this.partes.push({ n, dur: s.dur, disc: s.disc || this.corte, init, key: s.key });
    this.corte = false;
    while (this.partes.length > GUARDADAS) { const v = this.partes.shift()!; if (v.disc) this.discIdas++; void rm(join(this.carpeta, String(v.n)), { force: true }).catch(() => {}); }
    if (this.partes.length >= 3) this.avisar();
  }

  async playlist(): Promise<string | null> {
    this.pedido = Date.now();
    if (this.partes.length < 3 && !this.parada) await new Promise<void>((r) => { const t = setTimeout(() => { this.espera.delete(f); r(); }, 25_000), f = () => { clearTimeout(t); r(); }; this.espera.add(f); });
    if (!this.partes.length) return null;
    if (this.retraso === null) { const total = this.partes.reduce((a, x) => a + x.dur, 0); this.retraso = Math.max(0, Math.min(RETRASO_S, total - (3 * total) / this.partes.length)); }
    return escribirLista(this.partes, this.retraso, this.discIdas);
  }
  async parte(n: number): Promise<Buffer | null> { this.pedido = Date.now(); return this.partes.some((x) => x.n === n) ? readFile(join(this.carpeta, String(n))).catch(() => null) : null; }
  encabezado(i: number): Buffer | null { for (const x of this.inits.values()) if (x.i === i) return x.datos; return null; }
}
