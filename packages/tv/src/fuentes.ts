/** Abrir y revisar una fuente, y ordenar las de un canal. Portado de iptv-mx (server.py). */
import type { Fuente } from './listas.js';
import { bajar, elegirVariante, leerMaestra, leerMedia, UA } from './hls.js';
import { alturaDe, claveDe, revisarImagen } from './video.js';

export interface Salud { t: number; ok: boolean; /** Tiempo de bajada / duración: más de 1 se traba. */ lento: number; h: number; tMedida?: number; error?: string; separado?: boolean; fallos?: number }
/** `hls`: lista de partes. `separado`: el audio va en otra lista (Pluto). `ts`: flujo continuo. */
export interface Abierta { tipo: 'hls' | 'separado' | 'ts'; url: string; h: number; headers: Record<string, string>; maestra?: string; listaDirecta?: string }

/** Fuentes que no son un enlace fijo («mdstrm:ID»): se resuelven al abrirlas. */
export interface Resolutor {
  /** Enlaces posibles, por orden de preferencia. */
  abrir(id: string): Promise<{ url: string; headers?: Record<string, string> }[]>;
  /** false = el servicio no responde: sus fuentes van al final. */
  disponible?(id: string): boolean;
  /** Pide su enlace solo al reproducir: no entra en la revisión periódica. */
  sinRevisar?: boolean;
}
const clienteMdstrm = () => process.env.MDSTRM_CLIENT_ID?.trim();
export const RESOLUTORES: Record<string, Resolutor> = {
  /** Señal oficial de TV Azteca: su página pide un permiso nuevo cada vez. */
  mdstrm: {
    disponible: () => !!clienteMdstrm(),
    get sinRevisar() { return !clienteMdstrm(); },
    async abrir(id) {
      const cliente = clienteMdstrm();
      if (!cliente) return [];
      const r = await fetch('https://next.mediastream.co/graphql', { method: 'POST', signal: AbortSignal.timeout(15_000),
        headers: { 'content-type': 'application/json', 'x-client-id': cliente, origin: 'https://envivo.tvazteca.com', 'user-agent': UA },
        body: JSON.stringify({ query: 'query($id:String!){getLive(_id:$id){accessToken}}', variables: { id } }) });
      const t = ((await r.json()) as any)?.data?.getLive?.accessToken;
      if (!t) throw new Error('sin permiso');
      return [{ url: `https://mdstrm.com/live-stream-playlist/${id}.m3u8?access_token=${t}`, headers: { Referer: 'https://envivo.tvazteca.com/' } }];
    },
  },
};
export const resolutorDe = (f: Fuente): Resolutor | undefined => { const p = f.url.slice(0, f.url.indexOf(':')); return Object.hasOwn(RESOLUTORES, p) ? RESOLUTORES[p] : undefined; };

const refDeFuente = (f: Fuente) => f.url.slice(f.url.indexOf(':') + 1);
/** ¿Se puede usar? `undefined` = sin datos. Las que no se revisan recuperan la oportunidad una hora después de fallar. */
/** El sitio pidió ir más despacio: no dice nada de si el canal funciona. */
export const limitada = (s: Salud | undefined) => s?.error === 'HTTP 429';
export function sirve(f: Fuente, s: Salud | undefined): boolean | undefined {
  const r = resolutorDe(f);
  if (r?.disponible && !r.disponible(refDeFuente(f))) return false;
  if (limitada(s)) return undefined;
  return s && r?.sinRevisar && !s.ok && Date.now() - s.t > 3600e3 ? undefined : s?.ok;
}
export async function abrirFuente(f: Fuente): Promise<Abierta> {
  const r = resolutorDe(f);
  let error: unknown = new Error('sin enlaces');
  for (const x of r ? await r.abrir(refDeFuente(f)) : [{ url: f.url }]) try { return await abrirEnlace(x.url, { ...f.headers, ...('headers' in x ? x.headers : {}) }); } catch (e) { error = e; }
  throw error;
}
async function abrirEnlace(enlace: string, headers: Record<string, string>): Promise<Abierta> {
  const { datos, url } = await bajar(enlace, { headers, limite: 2_000_000, parcial: true });
  if (datos.length >= 188 && datos[0] === 0x47 && (datos.length < 377 || datos[188] === 0x47)) return { tipo: 'ts', url, h: 0, headers };
  const txt = datos.toString('utf8');
  if (!txt.slice(0, 200).includes('#EXTM3U')) throw new Error('no es HLS');
  if (/#EXT-X-MEDIA:[^\n]*TYPE=AUDIO[^\n]*URI=/.test(txt)) return { tipo: 'separado', url, h: elegirVariante(leerMaestra(txt, url))?.h ?? 0, headers, maestra: txt };
  if (txt.includes('#EXT-X-STREAM-INF')) {
    const v = elegirVariante(leerMaestra(txt, url));
    if (!v) throw new Error('lista vacía');
    return { tipo: 'hls', url: v.url, h: v.h, headers };
  }
  // Una lista directa puede ser de un solo uso. No reutilizar lecturas parciales.
  return { tipo: 'hls', url, h: 0, headers, listaDirecta: datos.length < 2_000_000 ? txt : undefined };
}

/** Pluto TV pone un video de «ya no está disponible» cuando retira un canal. */
export const AVISO = /takedown|_slate|unavailable/i;
const NOMBRE_IMAGEN = { negro: 'pantalla negra', fija: 'imagen fija', 'sin-video': 'sin video' } as Record<string, string>;

export async function revisarFuente(f: Fuente, antes?: Salud): Promise<Salud> {
  const s: Salud = { t: Date.now(), ok: false, lento: 9, h: 0 };
  try {
    const a = await abrirFuente(f);
    if (a.tipo !== 'hls') return { ...s, ok: true, lento: 0.5, h: a.h, separado: a.tipo === 'separado' || undefined };
    const l = a.listaDirecta === undefined ? await bajar(a.url, { headers: a.headers, limite: 2_000_000 }) : null;
    const m = l ? leerMedia(l.datos.toString('utf8'), l.url) : leerMedia(a.listaDirecta!, a.url);
    if (!m.segs.length) throw new Error('sin partes');
    if (m.segs.slice(-3).some((x) => AVISO.test(x.url))) throw new Error('canal retirado');
    if (m.fin && m.segs.length > 50) throw new Error('no es en vivo');
    const seg = m.segs.at(-2) ?? m.segs[0];
    const { datos, seg: tardo } = await bajar(seg.url, { headers: a.headers, ms: Math.max(8, seg.dur * 2) * 1000 });
    if (datos.length < 1000) throw new Error('parte vacía');
    // fMP4: la parte no se puede leer sin su encabezado.
    const cuerpo = seg.map ? Buffer.concat([(await bajar(seg.map, { headers: a.headers, ms: 8000 })).datos, datos]) : datos;
    const clave = await claveDe(seg, a.headers), img = await revisarImagen(cuerpo, clave);
    if (NOMBRE_IMAGEN[img]) throw new Error(NOMBRE_IMAGEN[img]);
    s.h = a.h;
    if (!s.h) {
      const vale = antes?.tMedida && Date.now() - antes.tMedida < 86400e3;
      s.h = vale ? antes!.h : await alturaDe(cuerpo, clave); s.tMedida = vale ? antes!.tMedida : Date.now();
    }
    return { ...s, ok: true, lento: Math.round((tardo / Math.max(seg.dur, 1)) * 1000) / 1000 };
  } catch (e: any) { return { ...s, error: String(e?.message ?? e).slice(0, 80), fallos: (antes?.ok === false ? antes.fallos ?? 1 : 0) + 1 }; }
}

/** Sana, que no se trabe, la de más resolución (hasta 1080) y la más rápida. Sin revisar, en medio; caídas, al final. */
export function ordenarFuentes(fs: Fuente[], salud: ReadonlyMap<string, Salud>): Fuente[] {
  const k = (f: Fuente): number[] => {
    const s = salud.get(f.url), r = resolutorDe(f), va = sirve(f, s);
    if (r?.disponible && !r.disponible(refDeFuente(f))) return [4, 0, 0, 0];
    if (!s || va === undefined) return r?.sinRevisar ? [0, 0, -720, 0.3] : [1, 0, 0, 5];
    if (!s.ok) return [3, 0, 0, 9];
    if (f.ultima) return [1.5, 0, 0, s.lento];
    if (s.separado) return [0.5, 0, 0, s.lento];
    return [0, s.lento >= 0.8 ? 1 : 0, -Math.min(s.h, 1080), s.lento];
  };
  return fs.map((f) => ({ f, k: k(f) })).sort((a, b) => { for (let i = 0; i < 4; i++) if (a.k[i] !== b.k[i]) return a.k[i] - b.k[i]; return 0; }).map((x) => x.f);
}
