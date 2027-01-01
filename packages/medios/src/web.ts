import { spawn } from 'node:child_process';
import { CacheDisco, type OpcionesCache } from '../../cache/src/index.js';

export type Idioma = 'lat' | 'cast' | 'sub' | null;
export interface Medida {
  prov: string; server: string; res: number; lres: number; n: number; lang: Idioma; at: number;
  audio?: string[]; kbps?: number | null; mbs?: number | null; vres?: number; vcodec?: string; atracks?: string[];
}

const MIN_KBPS: [number, number][] = [[2160, 4000], [1080, 1400], [720, 800], [576, 600], [480, 450], [360, 300]];
const CODEC: Record<string, string> = { h264: 'H.264', hevc: 'H.265', av1: 'AV1', vp9: 'VP9' };
const BYTES_SONDEO = 1536 * 1024;
export const FRESCA = 3 * 3600e3;
const RANGO_IDIOMA: Record<string, number> = { lat: 0, cast: 2, sub: 3 };
export const rangoIdioma = (l: Idioma) => RANGO_IDIOMA[l ?? ''] ?? 1;

const minKbps = (res: number, codec?: string) => {
  const lim = MIN_KBPS.find(([k]) => res >= k)?.[1] ?? 0;
  return codec && /hevc|av1|vp9/.test(codec) ? Math.floor(lim * 0.6) : lim;
};

/** Idioma > que no se trabe > resolución > compresión > velocidad. */
export function puntaje(e: Medida): (number | boolean)[] {
  const kb = e.kbps ?? 0, res = e.res || e.lres || 0, mbs = e.mbs ?? 0, lim = minKbps(res, e.vcodec);
  return [rangoIdioma(e.lang), !!(mbs && kb && mbs < kb / 8000 * 1.5), -res, !!(lim && kb && kb < lim), -mbs];
}
export const comparar = (a: Medida, b: Medida) => { const x = puntaje(a), y = puntaje(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return Number(x[i]) - Number(y[i]); return 0; };

export const b64 = (t: string) => Buffer.from(t).toString('base64url');
export const deB64 = (t: string) => Buffer.from(t, 'base64url').toString();
export const claveFuente = (e: Pick<Medida, 'prov' | 'server' | 'lres' | 'n' | 'lang'>) => b64(`${e.prov}|${e.server}|${e.lres}|${e.n}|${e.lang ?? ''}`);

/** ffprobe sobre bytes ya bajados (stdin); busca la sincronía MPEG-TS si vienen disfrazados. */
async function ffprobe(datos: Buffer): Promise<{ vres?: number; vcodec?: string; atracks?: string[]; dur?: number }> {
  const correr = (b: Buffer) => new Promise<any>((ok) => {
    const p = spawn('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', '-i', 'pipe:0']);
    let out = '';
    const t = setTimeout(() => p.kill('SIGKILL'), 15000);
    p.stdout.on('data', (d) => (out += d));
    p.on('close', () => { clearTimeout(t); try { const j = JSON.parse(out || '{}'); ok(j.streams?.length ? j : null); } catch { ok(null); } });
    p.on('error', () => { clearTimeout(t); ok(null); });
    p.stdin.on('error', () => {});
    p.stdin.end(b);
  });
  let j = await correr(datos);
  if (!j) for (let i = 0; i < Math.min(datos.length - 400, 4096); i++) {
    if (datos[i] === 0x47 && datos[i + 188] === 0x47 && datos[i + 376] === 0x47) { if (i) j = await correr(datos.subarray(i)); break; }
  }
  if (!j) return {};
  const out: { vres?: number; vcodec?: string; atracks?: string[]; dur?: number } = {};
  const auds: string[] = [];
  for (const st of j.streams) {
    if (st.codec_type === 'video' && !['mjpeg', 'png'].includes(st.codec_name) && !out.vres) {
      out.vres = Math.max(Number(st.height) || 0, Math.floor((Number(st.width) || 0) * 9 / 16)); out.vcodec = st.codec_name;
    } else if (st.codec_type === 'audio') auds.push(st.tags?.language || st.codec_name || '?');
  }
  if (auds.length) out.atracks = auds.slice(0, 6);
  const d = Number(j.format?.duration) || 0;
  if (d > 600) out.dur = Math.floor(d);
  return out;
}

export interface ConfigWeb { token: string; cache: string; edge?: string; cifrador?: OpcionesCache['cifrador'] }
export class VideoWeb<C extends ConfigWeb = ConfigWeb> {
  protected cache: CacheDisco<Medida[]>;
  constructor(protected c: C) { this.cache = new CacheDisco(c.cache, { vida: 8 * 86400e3, maximo: 20000, cifrador: c.cifrador }); }
  /** Antigüedad de lo medido (ms) o undefined. */
  edad(tipo: string, id: string): number | undefined { const t = this.cache.momento(`${tipo}|${id}`); return t == null ? undefined : Date.now() - t; }
  protected relevo(url: string, cab: Record<string, string>, rango?: string, ms = 45000) {
    const h: Record<string, string> = { 'user-agent': 'Mozilla/5.0' };
    for (const [k, v] of Object.entries(cab)) if (!/^(range|host|cookie)$/i.test(k)) h[k] = v;
    h['x-relay-token'] = this.c.token;
    if (rango) h.range = rango;
    return fetch(`${this.c.edge}/f?u=${encodeURIComponent(url)}`, { headers: h, signal: AbortSignal.timeout(ms) });
  }
  private async leerHasta(r: Response, max: number): Promise<Buffer> {
    const partes: Buffer[] = []; let n = 0;
    const lector = r.body?.getReader();
    if (!lector) return Buffer.alloc(0);
    try {
      while (n < max) { const { done, value } = await lector.read(); if (done) break; partes.push(Buffer.from(value)); n += value.length; }
    } catch { /* se cortó (tiempo): se mide con lo que alcanzó a llegar */ }
    void lector.cancel().catch(() => {});
    return Buffer.concat(partes).subarray(0, max);
  }

  /** Mide una fuente: velocidad y bitrate con un trozo de la mitad del video; ffprobe para lo real. */
  async medir(url: string, cab: Record<string, string>): Promise<{ ok: boolean; res: number; kbps?: number | null; mbs?: number | null; audio?: string[]; vres?: number; vcodec?: string; atracks?: string[] }> {
    const out: any = { ok: false, res: 0, kbps: null, mbs: null };
    try {
      const r = await this.relevo(url, cab);
      if (r.status >= 400) return out;
      const tipo = r.headers.get('content-type') ?? '';
      if (!url.includes('.m3u8') && !/mpegurl/i.test(tipo)) {
        const t0 = Date.now(); const d = await this.leerHasta(r, BYTES_SONDEO); const dt = Math.max((Date.now() - t0) / 1000, 0.05);
        const total = Number(r.headers.get('content-length')) || 0;
        Object.assign(out, { ok: d.length > 0, mbs: Math.round(d.length / dt / 1e5) / 10 });
        const fp = await ffprobe(d); Object.assign(out, fp);
        if (fp.vres) out.res = fp.vres;
        if (fp.dur && total) out.kbps = Math.floor(total * 8 / fp.dur / 1000);
        delete out.dur;
        return out;
      }
      let texto = (await this.leerHasta(r, 400000)).toString('utf8'); let base = r.headers.get('x-relay-final') || url;
      if (!texto.trimStart().startsWith('#EXTM3U')) return out;
      const auds: string[] = [];
      for (const am of texto.matchAll(/#EXT-X-MEDIA:[^\n]*TYPE=AUDIO[^\n]*/g)) {
        const v = am[0].match(/LANGUAGE="([^"]+)"/)?.[1] || am[0].match(/NAME="([^"]+)"/)?.[1];
        if (v && !auds.includes(v)) auds.push(v);
      }
      if (auds.length) out.audio = auds.slice(0, 6);
      if (texto.includes('#EXT-X-STREAM-INF')) {
        let mejor: [number, number, string] | null = null;
        for (const m of texto.matchAll(/#EXT-X-STREAM-INF:([^\n]*)\n([^\n#][^\n]*)/g)) {
          const c: [number, number, string] = [Number(m[1].match(/RESOLUTION=\d+x(\d+)/)?.[1] ?? 0), Number(m[1].match(/BANDWIDTH=(\d+)/)?.[1] ?? 0), new URL(m[2].trim(), base).href];
          if (!mejor || c[0] > mejor[0] || (c[0] === mejor[0] && c[1] > mejor[1])) mejor = c;
        }
        if (!mejor) return out;
        out.res = mejor[0];
        if (mejor[1]) out.kbps = Math.floor(mejor[1] / 1000);
        const r2 = await this.relevo(mejor[2], cab);
        texto = (await this.leerHasta(r2, 400000)).toString('utf8'); base = r2.headers.get('x-relay-final') || mejor[2];
      }
      let segs = [...texto.matchAll(/#EXTINF:([\d.]+)[^\n]*\n(?:#[^\n]*\n)*([^\n#][^\n]*)/g)].map((m) => [m[1], m[2]] as const);
      if (!segs.length) return out;
      if (texto.includes('#EXT-X-MAP')) segs = segs.slice(0, 1);
      const [durS, segU] = segs.length > 6 ? segs[Math.floor(segs.length / 3)] : segs[0];
      const dur = Number(durS) || 1;
      const t0 = Date.now();
      const r3 = await this.relevo(new URL(segU.trim(), base).href, cab, undefined, 60000);
      const d = await this.leerHasta(r3, BYTES_SONDEO); const total = Number(r3.headers.get('content-length')) || 0;
      const n = d.length, dt = Math.max((Date.now() - t0) / 1000, 0.05);
      if (n < 1000) return out;
      const tam = total >= n ? total : n < BYTES_SONDEO ? n : 0;
      if (tam) out.kbps = Math.floor(tam * 8 / dur / 1000);
      Object.assign(out, { ok: true, mbs: Math.round(n / dt / 1e5) / 10 });
      const fp = await ffprobe(d); delete fp.dur; Object.assign(out, fp);
    } catch { /* la fuente no respondió */ }
    return out;
  }

  /** Mediciones de 3 en 3 (con 10 a la vez el relevo se satura y se cortan). */
  private midiendo = 0;
  private colaMedir: (() => void)[] = [];
  protected async medirEnTurno(url: string, cab: Record<string, string>) {
    if (this.midiendo >= 3) await new Promise<void>((ok) => this.colaMedir.push(ok));
    this.midiendo++;
    try { return await this.medir(url, cab); } finally { this.midiendo--; this.colaMedir.shift()?.(); }
  }

  /** Versión para el addon: texto propio (medición incluida) y enlace al momento. */
  version(base: string, tipo: string, id: string, e: Medida, ruta: string): any {
    const res = e.res || e.lres || 0;
    const lineas = [`🌐 Web · ${e.prov}${e.server ? ` · ${e.server}` : ''} (último recurso)`];
    let v = res ? `🎬 ${res}p` : '🎬 calidad sin dato';
    if (e.vcodec) v += ` · ${CODEC[e.vcodec] ?? e.vcodec.toUpperCase()}`;
    if (e.vres && e.lres && Math.abs(e.vres - e.lres) > 100) v += ` (el sitio dice ${e.lres}p)`; else if (e.vres) v += ' ✔️ verificado';
    lineas.push(v);
    const q: string[] = []; const kb = e.kbps;
    if (kb) { q.push(`📶 ${(kb / 1000).toFixed(1)} Mbps`); const lim = minKbps(res, e.vcodec); if (lim && kb < lim) q.push('⚠️ muy comprimido'); }
    if (e.mbs != null) { const necesita = (kb || 2500) / 8000 * 1.5; q.push(e.mbs >= necesita ? `🚀 servidor ${e.mbs} MB/s` : `🐢 puede trabarse (${e.mbs} MB/s)`); }
    if (q.length) lineas.push(q.join(' · '));
    let et = ({ lat: '🌎 Español Latino', cast: '🇪🇸 Castellano', sub: '💬 Subtitulado' } as Record<string, string>)[e.lang ?? ''] ?? '❔ Idioma sin confirmar';
    if (e.audio?.length) et += ` · 🔊 ${e.audio.slice(0, 4).join(', ')}`; else if ((e.atracks?.length ?? 0) > 1) et += ` · 🔊 ${e.atracks!.length} pistas`;
    lineas.push(`${et} · ▶️ enlace al momento`);
    const idioma = ({ lat: 'Latino', cast: 'Castellano', sub: 'Subtitulado' } as Record<string, string>)[e.lang ?? ''] ?? '';
    return {
      name: res ? `🌐 ${e.prov}\n${res}p` : `🌐 ${e.prov}`, description: lineas.join('\n'),
      url: `${base}/${ruta}/${b64(`${tipo}|${id}`)}/${claveFuente(e)}`,
      // El nombre de archivo lleva resolución e idioma para que core los lea (idioma estricto, orden).
      behaviorHints: { bingeGroup: `${ruta}|${e.prov}|${res}|${e.lang}`, notWebReady: true, filename: `${e.prov} ${res ? `${res}p` : ''} ${idioma}`.trim() },
    };
  }
}
