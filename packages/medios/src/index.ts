/**
 * Fase de medios: cada versión se entrega con una URL propia y opaca (la original, que puede
 * llevar llaves de debrid, se guarda cifrada). Al reproducir se resuelve el destino real y, en
 * segundo plano, se sondea ese archivo UNA vez (solo cabeceras); su información (capítulos,
 * pistas) se agrega a la lista la próxima vez. La lista nunca espera un sondeo.
 */
import type Database from 'better-sqlite3';
import { abrirBase } from '@aionexus/sqlite';
import type { Cifrador } from '@aionexus/cifrado';
import { sondear as sondearFfprobe, type InfoMedio } from './sondeo.js';
import { camposCapitulos } from './capitulos.js';
import { idiomaReemplazo } from './etiquetas.js';
import { Reemplazos } from './subtitulos.js';

import { Recuperacion, opcion, validar, Fallo, type Apertura, type Plan, type Opcion } from './recuperacion.js';
export { reservas, Fallo } from './recuperacion.js';
export * from './sondeo.js';
export * from './capitulos.js';
export * from './subtitulos.js';
export * from './etiquetas.js';
export * from './directos.js';
export * from './relevo.js';
export * from './red-publica.js';
export { Adelanto } from './adelanto.js';

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS reproduccion (id TEXT PRIMARY KEY, perfil_id TEXT NOT NULL, url BLOB NOT NULL, clave_medio TEXT NOT NULL, usado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS info_medio (clave TEXT PRIMARY KEY, info TEXT NOT NULL, t INTEGER NOT NULL);
`;
const DIA = 86400e3;

export interface OpcionesMedios {
  ruta: string;
  cifrador: Cifrador;
  /** Carpeta de subtítulos de reemplazo (opcional). */
  dirReemplazos?: string;
  /** Vida de la información de un archivo (aioproxy: 3 días). */
  vidaInfoMs?: number;
  /** Vida de una URL guardada sin uso. */
  vidaUrlMs?: number;
  sondear?: (url: string) => Promise<InfoMedio | null>;
  /** Resolución de la URL original al destino real (inyectable en pruebas). */
  fetch?: typeof fetch;
  /**
   * Resolución propia para enlaces internos (p. ej. los de una extensión). Devuelve
   * undefined si el enlace no es suyo (sigue la resolución normal) o null si no se pudo.
   */
  resolverPropio?: (url: string, perfilId: string, identidad?: Opcion, signal?: AbortSignal) => Promise<string | null | undefined>;
  /** Enlaces que se mandan tal cual, sin URL propia (p. ej. «Agarrar»: no es un video). */
  noEnvolver?: RegExp;
  /** Medición opcional (p. ej. Salud.medir). */
  medir?: <T>(fuente: string, fn: () => Promise<T>) => Promise<T>;
  ahora?: () => number;
  alError?: (msg: string, e: unknown) => void;
}

export interface Contexto { base: string; perfilId: string; videoId?: string; reglas?: string; idiomas?: readonly string[] }

export class Medios {
  private db: Database.Database;
  private o: Required<Omit<OpcionesMedios, 'dirReemplazos' | 'medir' | 'alError' | 'resolverPropio' | 'noEnvolver'>> & Pick<OpcionesMedios, 'medir' | 'alError' | 'resolverPropio' | 'noEnvolver'>;
  readonly reemplazos: Reemplazos | null;
  private recuperacion = new Recuperacion();
  private destinos = new Map<string, { url: string; t: number; identidad?: Opcion; comprobado?: boolean; salto?: { posicion: string; t: number } }>();
  private enCurso = new Set<string>();
  private cola: (() => Promise<void>)[] = [];
  private activos = 0;

  constructor(o: OpcionesMedios) {
    this.o = {
      vidaInfoMs: 3 * DIA, vidaUrlMs: 30 * DIA, sondear: (u: string) => sondearFfprobe(u), fetch: globalThis.fetch, ahora: Date.now, ...o,
    } as any;
    this.db = abrirBase(o.ruta);
    this.db.exec(ESQUEMA);
    const cols = (this.db.prepare('PRAGMA table_info(reproduccion)').all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes('titulo')) this.db.exec('ALTER TABLE reproduccion ADD COLUMN titulo TEXT');
    if (!cols.includes('plan')) this.db.exec('ALTER TABLE reproduccion ADD COLUMN plan BLOB');
    this.reemplazos = o.dirReemplazos ? new Reemplazos(o.dirReemplazos) : null;
  }

  /** Clave de un archivo para compartir su información entre perfiles y addons. */
  static claveMedio(s: any): string {
    const bh = s?.behaviorHints ?? {};
    return `${bh.filename ?? s?.url ?? ''}|${bh.videoSize ?? ''}`;
  }

  /** Información ya sondeada de un archivo (nunca sondea). */
  info(clave: string): InfoMedio | null {
    const r = this.db.prepare('SELECT info, t FROM info_medio WHERE clave=?').get(clave) as any;
    if (!r || this.o.ahora() - r.t >= this.o.vidaInfoMs) return null;
    // Ante un error de red ffprobe puede devolver JSON vacío. No bloquear los intentos posteriores.
    const info: InfoMedio = JSON.parse(r.info);
    return info.audio?.length || info.pistas?.length || info.capitulos?.length ? info : null;
  }

  /**
   * Reescribe la lista: URL opaca propia, capítulos si ya se conocen y el subtítulo de reemplazo
   * del archivo (primero, quitando los del idioma sustituido, que son los que venían mal).
   */
  envolver(streams: any[], c: Contexto): any[] {
    const idioma = idiomaReemplazo(c.idiomas);
    const guardar = this.db.prepare(`INSERT INTO reproduccion (id,perfil_id,url,clave_medio,usado,titulo,plan) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET usado=excluded.usado, titulo=excluded.titulo`);
    return streams.map((entrada) => {
      const { _reservas, ...s } = entrada ?? {};
      if (!entrada) return entrada;
      if (!s?.url || !/^https?:\/\//.test(s.url) || this.o.noEnvolver?.test(s.url)) return s;
      const clave = Medios.claveMedio(s);
      const plan: Plan = { video: c.videoId || s.url, reglas: c.reglas ?? '', opciones: [opcion(s)] };
      if (c.reglas && c.videoId && !s.esHls && _reservas?.[0]?.url === s.url)
        plan.opciones = _reservas.filter((x: Opcion) => !this.o.noEnvolver?.test(x.url));
      // Un enlace ya entregado conserva su archivo incluso tras reiniciar. Las listas nuevas
      // pueden volver a elegir sin modificar el destino de una sesión anterior.
      const lote = plan.opciones.length > 1 ? JSON.stringify([plan.video, c.reglas, Math.floor(this.o.ahora() / 3600e3)]) : '';
      const id = this.o.cifrador.huella(`${c.perfilId}\n${s.url}${lote}`);
      // Primera línea del nombre (el formato predeterminado pone ahí «Título (año) • S01E01»).
      const titulo = String(s.name ?? '').split('\n')[0].trim() || null;
      guardar.run(id, c.perfilId, this.o.cifrador.cifrar(s.url), clave, this.o.ahora(), titulo, this.o.cifrador.cifrar(JSON.stringify(plan)));
      let archivo = String(s.behaviorHints?.filename || 'video').replace(/[/?#]/g, '_');
      // El reproductor elige cómo abrirlo por la extensión: una lista HLS llamada .mkv falla.
      const { esHls, ...limpio } = s;
      if (esHls) archivo = `${archivo.replace(/\.(mkv|mp4|avi|m4v|webm|ts|txt|m3u8)$/i, '')}.m3u8`;
      const out = { ...limpio, url: `${c.base}/ver/${id}/${encodeURIComponent(archivo)}`, ...camposCapitulos(this.info(clave)) };
      const r = this.reemplazos?.deArchivo(s.behaviorHints?.filename, idioma.nombre);
      if (r) {
        const resto = (s.subtitles ?? []).filter((e: any) => !idioma.sustituye(e?.lang));
        out.subtitles = [{ id: r.id, lang: idioma.lang, label: r.etiqueta, format: r.formato, url: this.urlReemplazo(c.base, r.nombre, r.formato) }, ...resto];
      }
      return out;
    });
  }

  urlReemplazo(base: string, nombre: string, formato: string) {
    return `${base}/sub/${encodeURIComponent(nombre)}${formato === 'ass' ? '?simple=1' : ''}`;
  }

  /** Recurso /subtitles del addon (Nuvio móvil muestra en su menú los que pide a los addons). */
  subtitulosDeVideo(c: Contexto & { videoId: string }, archivo?: string) {
    const idioma = idiomaReemplazo(c.idiomas);
    return (this.reemplazos?.deVideo(c.videoId, archivo, idioma.nombre) ?? [])
      .map((r) => ({ id: r.id, lang: idioma.lang, url: this.urlReemplazo(c.base, r.nombre, r.formato) }));
  }

  /**
   * Al reproducir: destino real (siguiendo las redirecciones del addon, sin bajar el video)
   * y sondeo del archivo en segundo plano si aún no se conoce. null si el id no existe.
   */
  async reproducir(id: string, perfilId: string): Promise<string | null> {
    return (await this.abrir(id, perfilId))?.destino ?? null;
  }

  /** Como `reproducir`, con el título guardado de esa versión (para la bitácora). */
  async abrir(id: string, perfilId: string): Promise<{ destino: string; titulo: string | null } | null> {
    const fila = this.db.prepare('SELECT url, clave_medio, titulo FROM reproduccion WHERE id=? AND perfil_id=?').get(id, perfilId) as any;
    if (!fila) return null;
    const ahora = this.o.ahora();
    this.db.prepare('UPDATE reproduccion SET usado=? WHERE id=?').run(ahora, id);
    const original = this.o.cifrador.descifrar(fila.url);
    const llave = this.o.cifrador.huella(`${perfilId}\n${original}`);
    const cache = this.destinos.get(llave);
    if (cache && ahora - cache.t < 3600e3) return { destino: cache.url, titulo: fila.titulo ?? null };
    const identidad: Opcion = { url: original, altura: 0 };
    // El identificador interno nunca es una URL de vídeo. Si el conector falla, el siguiente intento debe resolverlo de nuevo.
    let externo = false;
    const resolver = async () => {
      const propio = await this.o.resolverPropio?.(original, perfilId, identidad);
      if (propio === null) throw Object.assign(new Error('el enlace interno no se pudo resolver'), { interno: true });
      if (propio !== undefined) return propio;
      externo = true;
      return this.resolver(original, identidad);
    };
    const destino = await (this.o.medir ? this.o.medir('Reproducción', resolver) : resolver()).catch((e) => {
      this.o.alError?.('no se pudo resolver la reproducción', e);
      return externo ? original : null; // que el reproductor lo intente directo (salvo enlaces internos)
    });
    if (!destino) return null;
    this.destinos.set(llave, { url: destino, t: ahora, identidad });
    if (this.destinos.size > 5000) this.destinos.clear();
    this.programarSondeo(fila.clave_medio, destino);
    return { destino, titulo: fila.titulo ?? null };
  }

  /** Reutiliza el sondeo de reproducción y su cola limitada, sin volver a abrir un archivo ya analizado. */
  async pistasDe(id: string, perfilId: string): Promise<InfoMedio | null> {
    const fila = this.db.prepare('SELECT clave_medio FROM reproduccion WHERE id=? AND perfil_id=?').get(id, perfilId) as { clave_medio: string } | undefined;
    if (!fila) return null;
    const clave = fila.clave_medio;
    const cache = this.info(clave);
    if (cache) return cache;
    const url = await this.reproducir(id, perfilId);
    if (!url) return null;
    this.programarSondeo(clave, url);
    const fin = Date.now() + 23000;
    while (this.enCurso.has(clave) && Date.now() < fin) await new Promise(r => setTimeout(r,100));
    return this.info(clave);
  }

  async abrirReproduccion(id: string, perfil: string, a: Apertura) {
    const leer = () => {
      const fila = this.db.prepare('SELECT url, titulo, plan FROM reproduccion WHERE id=? AND perfil_id=?').get(id, perfil) as any;
      if (!fila) return null;
      const url = this.o.cifrador.descifrar(fila.url);
      const plan: Plan = fila.plan ? JSON.parse(this.o.cifrador.descifrar(fila.plan))
        : { opciones: [{ url, altura: 0 }], video: url, reglas: '' };
      return { plan, titulo: fila.titulo as string | null };
    };
    const inicial = leer();
    if (!inicial) return null;
    const grupo = JSON.stringify([perfil, inicial.plan.video]);
    const posicion = /^bytes=(\d+)-\d*$/i.exec(a.range ?? '')?.[1];
    const parcial = posicion && posicion !== '0' ? posicion : undefined;
    return this.recuperacion.ejecutar(grupo, JSON.stringify([perfil,id,parcial ?? a.range,!!a.lista,a.reglas]), async signal => {
      const fila = leer(); // una apertura anterior puede haber fijado el archivo
      if (!fila) return null;
      const { plan, titulo } = fila;
      const resultado = await this.recuperacion.intentar(plan, perfil, a, signal, async (x, renovar, intento) => {
        const llave = this.o.cifrador.huella(`${perfil}\n${x.url}`);
        const cache = this.destinos.get(llave);
        if (cache?.identidad && !plan.fijada) {
          const { bytes, etag, archivo, nombreServidor } = cache.identidad;
          Object.assign(x, { bytes, etag, archivo, nombreServidor });
        }
        const resolver = async () => {
          if (!renovar && cache && (cache.comprobado || x.archivo || x.bytes || x.etag) && this.o.ahora() - cache.t < 3600e3 &&
            x.nombreServidor === cache.identidad?.nombreServidor && x.archivo === cache.identidad?.archivo && x.etag === cache.identidad?.etag && x.bytes === cache.identidad?.bytes) {
            // Un salto normal no requiere ninguna petición. Solo un reintento rápido
            // en la misma posición justifica comprobar el CDN antes de renovar.
            const anterior = cache.salto;
            const ahora = this.o.ahora();
            cache.salto = parcial ? { posicion: parcial, t: ahora } : undefined;
            if (!a.lista && parcial && anterior?.posicion === parcial && ahora - anterior.t < 5000) {
              cache.salto = undefined;
              await this.resolver(cache.url, { ...x }, AbortSignal.any([intento, AbortSignal.timeout(3000)]));
            }
            return cache.url;
          }
          this.destinos.delete(llave);
          const propio = await this.o.resolverPropio?.(x.url, perfil, x, intento);
          x.externo = propio === undefined;
          if (propio === null) throw new Fallo('API');
          return propio ?? this.resolver(x.url, x, intento, !!a.lista);
        };
        const destino = await (this.o.medir ? this.o.medir('Reproducción', resolver) : resolver());
        intento.throwIfAborted();
        const lista = await a.lista?.(destino, intento);
        return { destino, titulo, lista };
      });
      if (signal.aborted) return null;
      if (!resultado) return null;
      const x = plan.opciones[0];
      const clave = Medios.claveMedio({ url: x.url, behaviorHints: { filename: x.nombre, videoSize: x.estimado } });
      // La URL original sigue disponible para los consumidores internos de abrir().
      this.db.prepare('UPDATE reproduccion SET usado=?, plan=? WHERE id=?')
        .run(this.o.ahora(), this.o.cifrador.cifrar(JSON.stringify(plan)), id);
      // Un destino sin comprobar no se guarda como sano ni se sondea en segundo plano.
      if (resultado.directo) return { ...resultado, titulo };
      if (this.destinos.size > 5000) this.destinos.clear();
      const llave = this.o.cifrador.huella(`${perfil}\n${x.url}`);
      if (!this.destinos.has(llave)) this.destinos.set(llave, { url: resultado.destino, t: this.o.ahora(), identidad: x, comprobado: true,
        salto: parcial ? { posicion: parcial, t: this.o.ahora() } : undefined });
      this.programarSondeo(clave, resultado.destino);
      return resultado;
    });
  }

  private async resolver(url: string, x?: Opcion, signal?: AbortSignal, lista = false): Promise<string> {
    let actual = url;
    for (let i = 0; i < 4; i++) {
      const r = await this.o.fetch(actual, { redirect: 'manual', signal: signal ?? AbortSignal.timeout(20000), headers: { range: 'bytes=0-0' } });
      const loc = r.headers.get('location');
      await r.body?.cancel().catch(() => {});
      if (r.status >= 300 && r.status < 400 && loc) { actual = new URL(loc, actual).toString(); continue; }
      if (x) {
        // Los consumidores internos conservan la resolución permisiva. Una respuesta
        // sin identidad válida no se reutiliza para la ruta pública.
        try { validar(r, x, lista); } catch (e) { if (signal) throw e; }
      }
      if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
      return actual;
    }
    if (signal) throw new Fallo('HTTP 508');
    return actual;
  }

  private programarSondeo(clave: string, url: string) {
    if (this.info(clave) || this.enCurso.has(clave)) return;
    this.enCurso.add(clave);
    this.cola.push(async () => {
      try {
        const tarea = () => this.o.sondear(url).then((i) => { if (!i || !(i.audio.length || i.pistas.length || i.capitulos.length)) throw new Error('sondeo sin resultado'); return i; });
        const info = await (this.o.medir ? this.o.medir('Sondeo de archivos', tarea) : tarea());
        this.db.prepare('INSERT OR REPLACE INTO info_medio (clave,info,t) VALUES (?,?,?)').run(clave, JSON.stringify(info), this.o.ahora());
      } catch (e) { this.o.alError?.('sondeo fallido', e); } finally { this.enCurso.delete(clave); }
    });
    this.siguiente();
  }

  /** Como mucho 2 sondeos a la vez. */
  private siguiente() {
    while (this.activos < 2 && this.cola.length) {
      const t = this.cola.shift()!;
      this.activos++;
      t().finally(() => { this.activos--; this.siguiente(); });
    }
  }

  /** Espera a que terminen los sondeos pendientes (pruebas y apagado ordenado). */
  async vaciar() { while (this.activos || this.cola.length) await new Promise((r) => setTimeout(r, 5)); }

  podar() {
    const a = this.o.ahora();
    this.db.prepare('DELETE FROM reproduccion WHERE usado < ?').run(a - this.o.vidaUrlMs);
    this.db.prepare('DELETE FROM info_medio WHERE t < ?').run(a - this.o.vidaInfoMs);
  }
}
