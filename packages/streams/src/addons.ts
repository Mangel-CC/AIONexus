/**
 * Addons generales (para toda la instalación, como la lista de AIOStreams): qué se trae de cada uno
 * (fuentes, catálogos, metadatos, subtítulos), para qué tipos, fijado, biblioteca, formato propio…
 * Se guardan cifrados en la credencial general `addons-generales`; el enlace de los personalizados va
 * aparte en `addon:<id>` (puede llevar llaves).
 */
export type Recurso = 'stream' | 'catalog' | 'meta' | 'subtitles';
export const RECURSOS: [Recurso, string][] = [['stream', 'Fuentes'], ['catalog', 'Catálogos'], ['meta', 'Metadatos'], ['subtitles', 'Subtítulos']];
export type TipoMedio = 'movie' | 'series' | 'anime';
export const TIPOS_MEDIO: [TipoMedio, string][] = [['movie', 'Películas'], ['series', 'Series'], ['anime', 'Anime']];

/** Lo define quien arranca el servicio (salidas.ts); sin él se pide directo. */
let pedir: typeof fetch = (u, i) => fetch(u, i);
export const usarPedidor = (f: typeof fetch) => { pedir = f; };

export interface AddonGeneral {
  /** `custom:<id>` (enlace en `addon:<id>`) o el tipo de preset integrado (p. ej. `torrentio`). */
  id: string;
  nombre: string;
  activo: boolean;
  /** Qué se usa de él; vacío o sin definir = todo lo que ofrece. */
  recursos?: Recurso[];
  /** Lo que ofrece según su manifiesto (para mostrar solo esas casillas). */
  ofrece?: Recurso[];
  /** Solo para estos tipos (vacío = todos). */
  tipos?: TipoMedio[];
  fijar?: 'top' | 'bottom';
  biblioteca?: boolean;
  formatoPropio?: boolean;
  mostrarTodo?: boolean;
  /** Salida de red elegida; sin definir = la general. */
  salida?: string;
  /** ms */
  timeout: number;
}

/** Integrados de core que se pueden agregar (tipo de preset → nombre y lo que ofrecen). */
export const ADDONS_INTEGRADOS: { id: string; nombre: string; ofrece: Recurso[] }[] = [
  { id: 'torrentio', nombre: 'Torrentio', ofrece: ['stream', 'catalog', 'meta'] },
  { id: 'comet', nombre: 'Comet', ofrece: ['stream'] },
  { id: 'stremthruStore', nombre: 'StremThru Store', ofrece: ['stream', 'catalog', 'meta'] },
  { id: 'knaben', nombre: 'Knaben', ofrece: ['stream'] },
  { id: 'eztv', nombre: 'EZTV', ofrece: ['stream'] },
  { id: 'seadex', nombre: 'SeaDex', ofrece: ['stream'] },
  { id: 'torrent-galaxy', nombre: 'TorrentGalaxy', ofrece: ['stream'] },
  { id: 'therarbg', nombre: 'TheRARBG', ofrece: ['stream'] },
  { id: 'library', nombre: 'Biblioteca', ofrece: ['stream', 'catalog', 'meta'] },
  { id: 'anime-kitsu', nombre: 'Anime Kitsu', ofrece: ['catalog', 'meta'] },
  { id: 'opensubtitles', nombre: 'OpenSubtitles', ofrece: ['subtitles'] },
  { id: 'opensubtitles-v3-plus', nombre: 'OpenSubtitles V3+', ofrece: ['subtitles'] },
];

export const tiempoValido = (ms: unknown, defecto = 15000) => Math.max(2000, Math.min(Number(ms) || defecto, 60000));
export const usa = (a: AddonGeneral, r: Recurso) => a.activo && (!a.recursos?.length ? (a.ofrece?.length ? a.ofrece.includes(r) : true) : a.recursos.includes(r));

/** Opciones comunes de core para un addon general. */
function opcionesCore(a: AddonGeneral) {
  return {
    name: a.nombre, timeout: tiempoValido(a.timeout),
    ...(a.recursos?.length ? { resources: a.recursos } : {}),
    ...(a.tipos?.length ? { mediaTypes: a.tipos } : {}),
    ...(a.fijar ? { pinPosition: a.fijar } : {}),
    ...(a.biblioteca ? { libraryAddon: true } : {}),
    ...(a.formatoPropio ? { formatPassthrough: true } : {}),
    ...(a.mostrarTodo ? { resultPassthrough: true } : {}),
  };
}

/** Códigos de idioma del addon OpenSubtitles V3+ para los idiomas de un perfil. */
const IDIOMA_OPENSUBTITLES: Record<string, string> = { Latino: 'ea', Spanish: 'es', English: 'en', Portuguese: 'pt-br', French: 'fr', Italian: 'it', German: 'de', Japanese: 'ja', Korean: 'ko' };

/**
 * Opciones que core exige a algunos integrados y que AIONexus no pregunta. Sin ellas el preset
 * se descarta en silencio (OpenSubtitles V3+ sin idioma nunca cargaba).
 */
export function opcionesObligatorias(tipo: string, idiomas: string[] = []): Record<string, unknown> {
  if (tipo !== 'opensubtitles-v3-plus') return {};
  const pedidos = idiomas.map((i) => IDIOMA_OPENSUBTITLES[i]).filter(Boolean);
  // Inglés de respaldo; core admite 10 como máximo.
  const language = [...new Set([...pedidos.slice(0, 9), 'en'])];
  return { language, sources: 'all', includeAiTranslated: true, movieHashPlusAutoAdjustment: false };
}

/** Addon general → preset de core (null si es personalizado y falta su enlace). */
export function presetDeGeneral(a: AddonGeneral, i: number, enlace: (id: string) => string | undefined, servicios: string[], idiomas: string[] = []): any | null {
  const casa = a.id.match(/^custom:(.+)$/)?.[1];
  if (casa) {
    const dato = enlace(casa);
    if (!dato) return null;
    const url = (JSON.parse(dato) as { url: string }).url;
    return { type: 'custom', instanceId: `g${i}`, enabled: true, options: { ...opcionesCore(a), manifestUrl: url } };
  }
  return { type: a.id, instanceId: `g${i}`, enabled: true, options: { ...opcionesObligatorias(a.id, idiomas), ...opcionesCore(a), useMultipleInstances: false, ...(servicios.length ? { services: servicios } : {}) } };
}

/**
 * Presets para pedir subtítulos: sin los addons «solo a mano» (alguno repite su búsqueda completa
 * en vivo: ~25 s y casi siempre 0 subtítulos) y con un tope corto, porque la respuesta
 * espera al más lento. El que se pasa termina por detrás y core lo guarda para la próxima.
 */
export const TOPE_SUBTITULOS = 5000;
export function presetsDeSubtitulos(presets: any[], soloAMano: (url: string) => boolean): any[] {
  return presets.filter((x) => x && !(x.options?.manifestUrl && soloAMano(x.options.manifestUrl)))
    .map((x) => ({ ...x, options: { ...x.options, timeout: Math.min(Number(x.options?.timeout) || TOPE_SUBTITULOS, TOPE_SUBTITULOS) } }));
}

/**
 * Core solo aplica tipos/fijado/biblioteca a los personalizados: a los integrados se les ponen a mano
 * sobre los addons ya generados (mismo instanceId de preset). Si cambia su forma interna, no pasa nada.
 */
export function ajustarAddonsCore(aio: unknown, presets: any[]) {
  const addons = (aio as any)?.ctx?.addons as any[] | undefined;
  if (!Array.isArray(addons)) return;
  for (const ad of addons) {
    const p = presets.find((x) => x?.instanceId && String(ad.instanceId ?? ad.preset?.id ?? '').startsWith(x.instanceId));
    if (!p || p.type === 'custom') continue;
    const o = p.options ?? {};
    if (o.mediaTypes) ad.mediaTypes = o.mediaTypes;
    if (o.pinPosition) ad.pinPosition = o.pinPosition;
    if (o.libraryAddon) ad.library = true;
    if (o.formatPassthrough) ad.formatPassthrough = true;
    if (o.resultPassthrough) ad.resultPassthrough = true;
  }
}

/** Lee la lista general guardada (o null si aún no existe). */
export function leerGenerales(dato: string | undefined): AddonGeneral[] | null {
  if (!dato) return null;
  try { const v = JSON.parse(dato); return Array.isArray(v) ? v : null; } catch { return null; }
}

/** Lista general a partir de los addons de un perfil (para pasar de la lista por perfil a la general). */
export function generalesDesdePerfil(addons: string[], subs: string[], casa: { id: string; nombre: string; timeout: number; opciones: Record<string, unknown> }[]): AddonGeneral[] {
  const out: AddonGeneral[] = [];
  for (const x of addons) {
    const c = x.match(/^casa:(.+)$/)?.[1];
    if (c) {
      const a = casa.find((y) => y.id === c);
      if (a) out.push({ id: `custom:${a.id}`, nombre: a.nombre, activo: true, recursos: ['stream'], timeout: tiempoValido(a.timeout, 7000),
        ...(a.opciones.formatPassthrough ? { formatoPropio: true } : {}), ...(a.opciones.resultPassthrough ? { mostrarTodo: true } : {}) });
      continue;
    }
    const i = ADDONS_INTEGRADOS.find((y) => y.id === x);
    out.push({ id: x, nombre: i?.nombre ?? x, activo: true, timeout: 15000, ofrece: i?.ofrece, recursos: ['stream'] });
  }
  for (const s of subs) {
    const i = ADDONS_INTEGRADOS.find((y) => y.id === s);
    out.push({ id: s, nombre: i?.nombre ?? s, activo: true, timeout: 8000, ofrece: ['subtitles'], recursos: ['subtitles'] });
  }
  // Los personalizados que no estaban activos en el perfil también entran, apagados.
  for (const a of casa) if (!out.some((y) => y.id === `custom:${a.id}`)) out.push({ id: `custom:${a.id}`, nombre: a.nombre, activo: false, recursos: ['stream'], timeout: tiempoValido(a.timeout, 7000) });
  return out;
}

/** Recursos que ofrece un manifiesto de Stremio. */
export function recursosDeManifiesto(m: any): Recurso[] {
  const nombres = new Set<string>((m?.resources ?? []).map((r: any) => (typeof r === 'string' ? r : r?.name)).filter(Boolean));
  if (Array.isArray(m?.catalogs) && m.catalogs.length) nombres.add('catalog');
  return RECURSOS.map(([r]) => r).filter((r) => nombres.has(r));
}

// ── Catálogos de los addons ─────────────────────────────────────────────────
/** Enlace del manifiesto de un addon general personalizado (de su credencial `addon:<id>`). */
export function enlaceAddon(cred: Record<string, string | undefined>, idGeneral: string): string | null {
  const casa = idGeneral.match(/^custom:(.+)$/)?.[1];
  const dato = casa ? cred[`addon:${casa}`] : undefined;
  if (!dato) return null;
  try { return String(JSON.parse(dato).url ?? '') || null; } catch { return null; }
}
const baseAddon = (url: string) => url.replace(/\/manifest\.json(\?.*)?$/, '');

export interface CatalogoAddon { addon: string; addonNombre: string; type: string; id: string; name: string; extra: any[] }
/** Catálogos que ofrecen los addons generales activos que traen catálogos (lee sus manifiestos). */
export async function catalogosDeAddons(cred: Record<string, string | undefined>, generales: AddonGeneral[]): Promise<CatalogoAddon[]> {
  const conCat = generales.filter((a) => a.activo && a.id.startsWith('custom:') && usa(a, 'catalog'));
  const listas = await Promise.all(conCat.map(async (a) => {
    const url = enlaceAddon(cred, a.id);
    if (!url) return [];
    try {
      const r = await pedir(url, { signal: AbortSignal.timeout(10000) });
      const m: any = r.ok ? await r.json() : null;
      return ((m?.catalogs ?? []) as any[]).filter((c) => c?.id && c?.type).map((c) => ({ addon: a.id, addonNombre: a.nombre, type: String(c.type), id: String(c.id), name: String(c.name ?? c.id), extra: Array.isArray(c.extra) ? c.extra : [] }));
    } catch { return []; }
  }));
  return listas.flat();
}

/** Pide una página de un catálogo de addon. `extra` en formato Stremio (genre=…&skip=…). */
export async function catalogoDeAddon(cred: Record<string, string | undefined>, idGeneral: string, type: string, catalogo: string, extra: Record<string, string> = {}, timeout = 15000): Promise<any[]> {
  const url = enlaceAddon(cred, idGeneral);
  if (!url) return [];
  const e = Object.entries(extra).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const r = await pedir(`${baseAddon(url)}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogo)}${e ? `/${e}` : ''}.json`, { signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`el addon respondió ${r.status}`);
  const j: any = await r.json();
  return Array.isArray(j?.metas) ? j.metas : [];
}

/** Pide una ruta cualquiera (manifest, meta, stream…) a un addon general; null si no tiene enlace o falla. */
export async function pedirAddon(cred: Record<string, string | undefined>, idGeneral: string, ruta: string, timeout = 15000): Promise<any | null> {
  const url = enlaceAddon(cred, idGeneral);
  if (!url) return null;
  const r = await pedir(`${baseAddon(url)}${ruta}`, { signal: AbortSignal.timeout(timeout), headers: { 'user-agent': 'AIONexus' } }).catch(() => null);
  return r?.ok ? r.json().catch(() => null) : null;
}
