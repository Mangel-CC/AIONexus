/** Salidas de red: proxies con nombre y qué addon o repo usa cada una. */
import { connect, isIP } from 'node:net';
import { config, fetchThroughProxy, isConnectionError, outboundFor, setOutboundSelector, type Outbound } from '@aiostreams/core';
import { usarPedidor, type AddonGeneral } from './addons.js';

export const DIRECTA = 'directa';
/** `respaldo`: si el proxy no responde, se intenta por la conexión directa. */
export interface Salida { id: string; nombre: string; url: string; respaldo?: boolean }
export interface Salidas {
  lista: Salida[];
  /** Salida de los addons que no eligen una; sin definir = directa. */
  addons?: string;
  /** Salida de los repos y plugins que no eligen una; sin definir = directa. */
  repos?: string;
}

export function leerSalidas(dato: string | null | undefined): Salidas {
  try {
    const v = JSON.parse(dato || '{}');
    return { ...v, lista: Array.isArray(v?.lista) ? v.lista : [] };
  } catch { return { lista: [] }; }
}

/** Dirección de proxy normalizada, o null si no sirve. */
export function proxyValido(texto: string): string | null {
  try {
    const u = new URL(texto.trim());
    if (!['http:', 'https:', 'socks5:', 'socks5h:'].includes(u.protocol) || !u.hostname) return null;
    if (u.protocol.startsWith('socks') && !u.port) u.port = '1080';
    if (u.pathname.length > 1 || u.search || u.hash) return null;
    return u.toString().replace(/\/$/, '');
  } catch { return null; }
}

/** Servidor y puerto, sin usuario ni contraseña. */
export const servidorDe = (s: Salida) => { try { return new URL(s.url).host; } catch { return ''; } };

/**
 * Proxy que corresponde a una elección (o al valor general si no eligió); undefined = directa.
 * Si la salida elegida ya no existe es un error.
 */
export function salidaDe(s: Salidas, eleccion?: string, general?: string): Outbound | undefined {
  const id = eleccion || general || DIRECTA;
  if (id === DIRECTA) return undefined;
  const x = s.lista.find((y) => y.id === id);
  if (!x) throw new Error('la salida elegida ya no existe');
  return { proxy: x.url, fallback: !!x.respaldo };
}

/** Servidores de la red propia: no usan la salida general, solo una elegida para ese addon. */
export function esLocal(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (isIP(h) === 4) return /^(127|10|0)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h);
  if (isIP(h) === 6) return /^(::1$|f[cd]|fe[89ab])/.test(h);
  return !h.includes('.') || /\.(local|internal|lan|home\.arpa)$/.test(h);
}

interface Regla { host: string; ruta: string; eleccion?: string }
const base = (url: string): Omit<Regla, 'eleccion'> | null => {
  try {
    const u = new URL(url.replace(/^stremio:/, 'https:'));
    return { host: u.host, ruta: u.pathname.replace(/\/manifest\.json$/, '').replace(/\/$/, '') };
  } catch { return null; }
};

/** Direcciones a las que salen los addons integrados. */
function urlsIntegrado(id: string): string[] {
  const p = config.presets as any, b = config.builtins as any;
  const u: Record<string, unknown[]> = {
    torrentio: [p.torrentio?.url], comet: [p.comet?.url], stremthruStore: [p.stremthruStore?.url],
    'anime-kitsu': [p.animeKitsu?.url], opensubtitles: [p.opensubtitles?.url], 'opensubtitles-v3-plus': [p.opensubtitlesV3Plus?.url],
    knaben: ['https://api.knaben.org', 'https://knaben.org'], eztv: [b.eztv?.url], seadex: [b.seadex?.url],
    'torrent-galaxy': [b.torrentGalaxy?.url], therarbg: [b.therarbg?.url],
  };
  return (u[id] ?? []).flat().filter(Boolean).map(String);
}

/** Función que dice, para una dirección, por qué proxy sale. Gana la ruta más larga que coincida. */
export function selectorDe(s: Salidas, generales: AddonGeneral[], enlace: (id: string) => string | null, urls = urlsIntegrado): (u: URL) => Outbound | undefined {
  if (!s.lista.length && !s.addons && !generales.some((a) => a.salida)) return () => undefined;
  const reglas: Regla[] = generales.flatMap((a) => (a.id.startsWith('custom:') ? [enlace(a.id)] : urls(a.id))
    .map((x) => (x ? base(x) : null)).filter((x) => x !== null).map((x) => ({ ...x, eleccion: a.salida })))
    .sort((a, b) => b.ruta.length - a.ruta.length);
  return (u) => {
    const r = reglas.find((x) => x.host === u.host && (!x.ruta || u.pathname === x.ruta || u.pathname.startsWith(`${x.ruta}/`)))
      // Mismo servidor en otra ruta (p. ej. enlaces de reproducción): solo si todos sus addons coinciden.
      ?? (() => { const m = reglas.filter((x) => x.host === u.host); return m.length && m.every((x) => x.eleccion === m[0].eleccion) ? m[0] : undefined; })();
    if (!r) return undefined;
    return salidaDe(s, r.eleccion, esLocal(u.hostname) ? undefined : s.addons);
  };
}

type Lector = () => { salidas: Salidas; generales: AddonGeneral[]; enlace: (id: string) => string | null };
const VIGENCIA = 5000;
let listo: () => Promise<unknown> = async () => {};
let leerActual: Lector | undefined;
let vigente: { t: number; elegir: ReturnType<typeof selectorDe> } | undefined;

/** Conecta las salidas guardadas con todo lo que se pide a los addons. */
export function usarSalidas(leer: Lector, iniciar?: () => Promise<unknown>) {
  if (iniciar) listo = iniciar;
  vigente = undefined;
  leerActual = leer;
  setOutboundSelector((u) => {
    if (!vigente || Date.now() - vigente.t > VIGENCIA) {
      const x = leer();
      vigente = { t: Date.now(), elegir: selectorDe(x.salidas, x.generales, x.enlace) };
    }
    return vigente.elegir(u);
  });
  usarPedidor(pedirPorSalida);
}
/** Los cambios guardados valen desde la siguiente petición. */
export const releerSalidas = () => { vigente = undefined; };

/** `fetch` por la salida que corresponda a esa dirección. */
/** Por el proxy; si no conecta y tiene respaldo, directo (solo lecturas). */
async function porSalida(x: Outbound | undefined, url: string, init?: RequestInit): Promise<Response> {
  if (!x) return fetch(url, init);
  try { return await fetchThroughProxy(url, init, x.proxy); }
  catch (e) {
    if (!x.fallback || init?.signal?.aborted || !/^(GET|HEAD)$/i.test(init?.method ?? 'GET') || !isConnectionError(e)) throw e;
    return fetch(url, init);
  }
}
export const pedirPorSalida: typeof fetch = async (entrada, init) => {
  const url = entrada instanceof Request ? entrada.url : String(entrada);
  // Las direcciones de los integrados salen de la configuración del motor.
  await listo();
  return porSalida(outboundFor(new URL(url)), url, init);
};

/** Por la primera salida guardada, para sitios que rechazan la conexión directa. Sin salidas, error. */
export const pedirPorOtraSalida = async (url: string, init?: RequestInit): Promise<Response> => {
  const x = leerActual?.().salidas.lista[0];
  if (!x) throw new Error('sin otra salida');
  await listo();
  return fetchThroughProxy(url, init, x.url);
};

const vivos = new Map<string, { t: number; v: Promise<boolean> }>();
/** Dirección del proxy, o undefined si no responde y se permite salir directo. Lo comprobado vale un minuto. */
export async function proxyDisponible(x: Outbound | undefined): Promise<string | undefined> {
  if (!x?.fallback) return x?.proxy;
  let g = vivos.get(x.proxy);
  if (!g || Date.now() - g.t > 60e3) {
    const u = new URL(x.proxy);
    g = { t: Date.now(), v: new Promise<boolean>((ok) => {
      const s = connect({ host: u.hostname.replace(/^\[|\]$/g, ''), port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80), timeout: 3000 });
      const fin = (v: boolean) => { s.destroy(); ok(v); };
      s.once('connect', () => fin(true)).once('error', () => fin(false)).once('timeout', () => fin(false));
    }) };
    vivos.set(x.proxy, g);
  }
  return await g.v ? x.proxy : undefined;
}

/** Primera lectura de un addon que aún no está en la lista: por la salida general. */
export async function pedirAddonNuevo(url: string, init?: RequestInit): Promise<Response> {
  await listo();
  const x = outboundFor(new URL(url)) ?? (esLocal(new URL(url).hostname) || !leerActual ? undefined : salidaDe(leerActual().salidas, undefined, leerActual().salidas.addons));
  return porSalida(x, url, init);
}

/** Comprueba una salida: país con el que se sale y cuánto tarda. */
export async function probarSalida(s: Salida, pedir = fetchThroughProxy): Promise<{ ms: number; pais?: string }> {
  const t = Date.now();
  const r = await pedir('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(10000) }, s.url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { ms: Date.now() - t, pais: (await r.text()).match(/^loc=([A-Z]{2})$/m)?.[1] };
}
