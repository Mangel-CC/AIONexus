/** Lectura de listas HLS y descarga de sus partes. Portado de iptv-mx (server.py). */
import { esPublica, pedirPublica } from '@aionexus/medios';

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
/** Ancho de banda máximo al elegir variante: lo que baja sin trabarse casi cualquier conexión. */
export const MAX_BW = 6_000_000;

export interface Variante { bw: number; h: number; url: string }
export interface Segmento { url: string; dur: number; disc: boolean; map: string | null; key: string | null; n: number }
export interface Media { target: number; segs: Segmento[]; fin: boolean }

const abs = (u: string, base: string) => { try { return new URL(u, base).toString(); } catch { return u; } };

export function leerMaestra(txt: string, base: string): Variante[] {
  const out: Variante[] = [];
  let cur: { bw: number; h: number } | null = { bw: 0, h: 0 };
  for (const x of txt.split(/\r\n|\r|\n/)) {
    const ln = x.trim();
    if (ln.startsWith('#EXT-X-STREAM-INF')) cur = { bw: Number(/[:,]BANDWIDTH=(\d+)/.exec(ln)?.[1] ?? 0), h: Number(/RESOLUTION=\d+x(\d+)/.exec(ln)?.[1] ?? 0) };
    else if (ln && !ln.startsWith('#') && cur) { out.push({ ...cur, url: abs(ln, base) }); cur = null; }
  }
  return out.sort((a, b) => a.bw - b.bw);
}
/** La mejor variante sin pasar del máximo; si todas lo pasan, la más ligera. */
export const elegirVariante = (vs: Variante[], max = MAX_BW): Variante | undefined => vs.filter((v) => v.bw <= max).at(-1) ?? vs[0];

export function leerMedia(txt: string, base: string): Media {
  let target = 6, seq = 0, disc = false, map: string | null = null, key: string | null = null, dur = 0, fin = false;
  const segs: Segmento[] = [];
  for (const x of txt.split(/\r\n|\r|\n/)) {
    const ln = x.trim();
    if (ln.startsWith('#EXT-X-TARGETDURATION:')) target = Number(ln.split(':')[1]) || 6;
    else if (ln.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = Number(ln.split(':')[1]) || 0;
    else if (ln === '#EXT-X-DISCONTINUITY') disc = true;
    else if (ln.startsWith('#EXT-X-MAP:')) { const u = /URI="([^"]+)"/.exec(ln)?.[1]; map = u ? abs(u, base) : null; }
    else if (ln.startsWith('#EXT-X-KEY:')) key = ln.includes('METHOD=NONE') ? null : ln.replace(/URI="([^"]+)"/, (_, u) => `URI="${abs(u, base)}"`);
    else if (ln.startsWith('#EXTINF:')) dur = parseFloat(ln.slice(8)) || target;
    else if (ln.startsWith('#EXT-X-ENDLIST')) fin = true;
    else if (ln && !ln.startsWith('#')) { segs.push({ url: abs(ln, base), dur: dur || target, disc, map, key, n: seq + segs.length }); disc = false; }
  }
  return { target, segs, fin };
}

const publicos = new Map<string, { t: number; v: boolean }>();
/** Las listas son de terceros: nada de lo que apunten puede ser la red interna. */
export async function permitido(url: string): Promise<boolean> {
  let host: string; try { host = new URL(url).host; } catch { return false; }
  const hit = publicos.get(host);
  if (hit && Date.now() - hit.t < 60e3) return hit.v;
  const v = await esPublica(url);
  if (publicos.size > 2000) publicos.clear();
  publicos.set(host, { t: Date.now(), v });
  return v;
}

export interface Respuesta { datos: Buffer; url: string; seg: number }
export class ErrorHttp extends Error { constructor(readonly estado: number) { super(`HTTP ${estado}`); } }
/** GET con límite de tamaño y de tiempo, siguiendo redirecciones solo hacia direcciones públicas. `parcial`: corta al llegar al límite. */
export async function bajar(url: string, o: { headers?: Record<string, string>; ms?: number; limite?: number; parcial?: boolean } = {}): Promise<Respuesta> {
  const t = performance.now(), ctl = new AbortController(), reloj = setTimeout(() => ctl.abort(new Error('sin respuesta a tiempo')), o.ms ?? 10_000), limite = o.limite ?? 40_000_000;
  try {
    for (let salto = 0; salto < 8; salto++) {
      if (!(await permitido(url))) throw new Error('dirección no permitida');
      const r = await pedirPublica(url, { headers: { 'user-agent': UA, ...o.headers }, redirect: 'manual', signal: ctl.signal });
      const a = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && a) { await r.body?.cancel(); url = abs(a, url); continue; }
      if (!r.ok) { await r.body?.cancel(); throw new ErrorHttp(r.status); }
      const partes: Uint8Array[] = []; let n = 0;
      if (r.body) for await (const p of r.body as AsyncIterable<Uint8Array>) {
        partes.push(p); n += p.length;
        if (o.parcial && n >= 1880 && partes[0][0] === 0x47) break; // flujo continuo: no termina nunca
        if (n >= limite) { if (o.parcial) break; throw new Error('respuesta demasiado grande'); }
      }
      return { datos: Buffer.concat(partes), url, seg: (performance.now() - t) / 1000 };
    }
    throw new Error('demasiadas redirecciones');
  } finally { clearTimeout(reloj); }
}
