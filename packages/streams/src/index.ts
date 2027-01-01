/**
 * Adaptador de AIOStreams core: arma el UserData de cada perfil a partir de sus
 * preferencias y credenciales, y devuelve la respuesta en formato de addon.
 */
import { apartarSinResolucion } from './resolucion.js';
import { leerGenerales, usa, presetDeGeneral, opcionesObligatorias, presetsDeSubtitulos, ajustarAddonsCore } from './addons.js';
import {
  PresetManager, AnimeDatabase, SeaDexDataset, KnabenAddon, EztvAddon, SeaDexAddon, TorrentGalaxyAddon, TheRARBGAddon,
  AIOStreams, StremioTransformer, validateConfig, initDb, closeDb, initialiseConfig, config as appConfig, createFormatter, IdParser,
  parseFileNames, isTitleWrong, isSeasonWrong, isEpisodeWrong,
} from '@aiostreams/core';
import { limpiarTexto } from './texto.js';
import { serviciosDe } from './servicios.js';

/**
 * Addons integrados del núcleo (los que AIOStreams publica en /builtins/<nombre>/…; sus presets apuntan a
 * INTERNAL_URL, que es este mismo servidor). Solo indexadores públicos de torrents; con TorBox consultan su caché.
 */
const INTEGRADOS: Record<string, new (config: any, ip?: string) => { getManifest(): any; getStreams(type: string, id: string): Promise<any[]> }> = {
  knaben: KnabenAddon as any, eztv: EztvAddon as any, seadex: SeaDexAddon as any,
  'torrent-galaxy': TorrentGalaxyAddon as any, therarbg: TheRARBGAddon as any,
};
export const addonsIntegrados = () => Object.keys(INTEGRADOS);
const configIntegrado = (cfg?: string) => (cfg ? JSON.parse(Buffer.from(cfg, 'base64url').toString('utf8')) : undefined);
export function manifestIntegrado(nombre: string, cfg?: string): any | null {
  const C = INTEGRADOS[nombre]; return C ? new C(configIntegrado(cfg)).getManifest() : null;
}
export async function streamsIntegrado(nombre: string, cfg: string | undefined, type: string, id: string, ip?: string): Promise<any[] | null> {
  const C = INTEGRADOS[nombre]; return C ? new C(configIntegrado(cfg), ip).getStreams(type, id) : null;
}

/**
 * Solo los torrents de un addon integrado, sin ningún servicio: `getStreams` con `services: []` busca y no consulta
 * cachés, pero tampoco devuelve nada, así que se toma lo que encontró su búsqueda y se comprueba con los filtros de core.
 */
export async function torrentsIntegrado(nombre: string, type: string, id: string, tmdb?: string): Promise<any[]> {
  const C = INTEGRADOS[nombre]; if (!C) return [];
  const a: any = new C({ services: [], ...(tmdb ? { tmdbApiKey: tmdb } : {}) });
  const buscar = a._searchTorrents.bind(a);
  let hallados: any[] = [], error: unknown;
  // Sin hash se descartan: averiguarlo obligaría a bajar cada .torrent.
  a._searchTorrents = async (p: unknown) => { try { hallados = (await buscar(p)).filter((t: any) => t.hash && t.title); } catch (e) { error = e; } return []; };
  await a.getStreams(type, id);
  if (error) throw error;
  if (!hallados.length) return [];
  const meta = await a.getSearchMetadata(), nombres = await parseFileNames(hallados.map((t) => t.title));
  return hallados.filter((t) => { const n: any = nombres.get(t.title); return !!n && (t.confirmed === true || !meta.titles?.length || !isTitleWrong(n, meta)) && !isSeasonWrong(n, meta) && !isEpisodeWrong(n, meta); })
    .map((t) => ({ torrent: { infoHash: t.hash, title: t.title, seeders: t.seeders }, folderName: t.title, size: t.size, indexer: t.indexer, addon: { name: a.name } }));
}
export { limpiarTexto };
import type { Credenciales, PerfilEfectivo } from '@aionexus/modelo';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

/**
 * Formato de texto predeterminado (plantilla del formateador personalizado de AIOStreams que usaba
 * aioproxy en producción): título + «⚡ Listo/⏳ No listo»; red, resolución, calidad, addon,
 * indexador; y líneas 📽️ video, 🔊 audio, 🌎 idiomas, 📝 subtítulos en español.
 */
/**
 * Formato por addon: las versiones de un addon con formato propio se vuelven a formatear con el
 * formateador de core (misma sintaxis que el general). El transformador conserva el orden, así que la
 * versión i de core es la i de la salida (los errores y estadísticas van al final y no se tocan).
 */
export async function aplicarFormatosAddon(origen: any[], salida: any[], formatos: Record<string, 'propio' | { name: string; description: string }>, fctx: any) {
  const nombres = Object.keys(formatos);
  if (!nombres.length) return;
  const cache = new Map<string, any>();
  for (let i = 0; i < origen.length && i < salida.length; i++) {
    const nombre = String(origen[i]?.addon?.name ?? '');
    const f = formatos[nombre];
    if (!f) continue;
    if (f === 'propio') {
      salida[i].name = origen[i].originalName || nombre;
      salida[i].description = origen[i].originalDescription ?? salida[i].description;
      continue;
    }
    let fmt = cache.get(nombre);
    if (!fmt) {
      try { fmt = createFormatter({ ...fctx, userData: { ...fctx.userData, formatter: { id: 'custom', definitions: { custom: f } } } }); } catch { fmt = null; }
      cache.set(nombre, fmt);
    }
    if (!fmt) continue;
    const r = await fmt.format(origen[i]).catch(() => null);
    if (r) { salida[i].name = r.name; salida[i].description = r.description; }
  }
}

/** Vista previa de una plantilla con una versión de ejemplo (para el panel). */
export async function vistaPreviaFormato(plantilla: { name: string; description: string }): Promise<{ name: string; description: string }> {
  const ejemplo: any = {
    id: 'ejemplo', type: 'debrid', url: 'https://ejemplo.invalid/v.mkv', filename: 'Pelicula.2025.2160p.WEB-DL.DV.HDR10.DDP5.1.Atmos.Latino.mkv',
    size: 18_400_000_000, addon: { name: 'Torrentio', presetType: 'torrentio', manifestUrl: '' },
    service: { id: 'torbox', cached: true },
    parsedFile: { title: 'Película', year: '2025', resolution: '2160p', quality: 'WEB-DL', encode: 'HEVC', visualTags: ['DV', 'HDR10'], audioTags: ['DD+', 'Atmos'], audioChannels: ['5.1'], languages: ['Latino', 'English'], releaseGroup: 'GRUPO', seasons: [], episodes: [] },
    torrent: { infoHash: '0'.repeat(40), seeders: 120 },
  };
  const fmt = createFormatter({ userData: { formatter: { id: 'custom', definitions: { custom: plantilla } } } as any, type: 'movie', title: 'Película', year: 2025 });
  return fmt.format(ejemplo);
}

export const FORMATO_CASA: { name: string; description: string } = createRequire(import.meta.url)('./formato-casa.json');

let listo: Promise<void> | null = null;

/** Nombre del addon como lo escribe su autor («Torrentio»), no el id interno. */
export function nombreAddon(tipo: string): string {
  try { return (PresetManager.fromId(tipo as any) as any).METADATA?.NAME || tipo; } catch { return tipo; }
}

/** Inicia la base interna de core (sus ajustes). Se inicializa al primer uso. */
export function iniciarStreams(): Promise<void> {
  listo ??= (async () => {
    await initDb(appConfig.bootstrap.databaseUri);
    await initialiseConfig();
    await ajustarDatosCore().catch(() => {});
  })();
  return listo;
}

let animeListo: Promise<void> | undefined;
export function iniciarAnimeStreams(actualizar: (fuente: any) => Promise<void>) {
  return animeListo ??= iniciarStreams().then(async () => {
    await (AnimeDatabase as any).getInstance().initialise(actualizar);
    await (SeaDexDataset as any).getInstance().initialise();
  });
}

/** Módulos internos del core que su índice no exporta (servicio de datos del título y Skyhook). */
async function moduloCore(ruta: string): Promise<any> {
  const base = pathToFileURL(createRequire(import.meta.url).resolve('@aiostreams/core')).href;
  return import(new URL(ruta, base).href);
}
const TOPE_SKYHOOK = 600;
/**
 * Skyhook solo dice si hay otra serie con el mismo nombre, y el core espera hasta 5 s por él antes de filtrar.
 * Se le da TOPE_SKYHOOK; si tarda más, su respuesta queda guardada para el siguiente pedido.
 */
async function ajustarDatosCore(): Promise<void> {
  const { SkyhookMetadata } = await moduloCore('./metadata/skyhook.js');
  const buscar = SkyhookMetadata.prototype.search;
  SkyhookMetadata.prototype.search = function (termino: string) {
    let t: NodeJS.Timeout;
    return Promise.race([buscar.call(this, termino), new Promise<unknown[]>((ok) => { t = setTimeout(() => ok([]), TOPE_SKYHOOK); })]).finally(() => clearTimeout(t));
  };
}

/**
 * Pide desde ya los datos del título (TMDB, Cinemeta, IMDb) para que estén guardados cuando el core los necesite:
 * así corren a la vez que la consulta de los addons propios y no después. Nunca falla ni hace esperar.
 */
export function adelantarDatos(cred: Credenciales, type: string, id: string): void {
  void (async () => {
    await iniciarStreams();
    const pedido = IdParser.parse(id, type);
    if (!pedido || !cred.tmdb) return;
    const { MetadataService } = await moduloCore('./metadata/service.js');
    await new MetadataService({ tmdbApiKey: cred.tmdb }).getMetadata(pedido, type);
  })().catch(() => {});
}

/** Cierra la base interna de core (al apagar). */
export async function cerrarStreams(): Promise<void> {
  if (listo) await closeDb().catch(() => {});
}

/** Addons propios de AIONexus que se suman a los del perfil como «custom» de core. */
const addonsPropios: { nombre: string; manifestUrl: string; timeout: number; opciones: Record<string, unknown>; soloCompleta: boolean; sinServicio: boolean }[] = [];
/** `soloCompleta`: no entra en la respuesta rápida, solo en la búsqueda completa (addons lentos). `sinServicio`: no necesita TorBox. */
export function registrarAddonPropio(nombre: string, manifestUrl: string, timeout = 7000, opciones: Record<string, unknown> = {}, soloCompleta = false, sinServicio = false) {
  if (!addonsPropios.some((a) => a.manifestUrl === manifestUrl)) addonsPropios.push({ nombre, manifestUrl, timeout, opciones, soloCompleta, sinServicio });
}

export const nombresPropios = () => addonsPropios.map((a) => a.nombre);

/**
 * Addon del perfil → preset de core. Los conocidos van por su tipo; «casa:<id>» es un addon de la
 * casa cuyo enlace (cifrado) llega en las credenciales como `addon:<id>`. null si falta.
 */
export function presetDeAddon(tipo: string, i: number, cred: Credenciales, servicios: string[]): any | null {
  const casa = tipo.match(/^casa:(.+)$/)?.[1];
  if (casa) {
    const dato = (cred as Record<string, string | undefined>)[`addon:${casa}`];
    if (!dato) return null;
    const a = JSON.parse(dato) as { nombre: string; url: string; timeout?: number; opciones?: Record<string, unknown> };
    // opciones: solo las de paso de core (el addon conserva su formato y no se filtra).
    const { formatPassthrough, resultPassthrough } = (a.opciones ?? {}) as Record<string, boolean | undefined>;
    return { type: 'custom', instanceId: `c${i}`, enabled: true, options: { name: a.nombre, manifestUrl: a.url, timeout: Math.max(2000, Math.min(a.timeout ?? 7000, 60000)),
      ...(formatPassthrough ? { formatPassthrough } : {}), ...(resultPassthrough ? { resultPassthrough } : {}) } };
  }
  return { type: tipo, instanceId: `a${i}`, enabled: true,
    options: { name: nombreAddon(tipo), timeout: 15000, useMultipleInstances: false, ...(servicios.length ? { services: servicios } : {}) } };
}

/** Lista general de addons (credencial `addons-generales`); null = todavía por perfil (versiones viejas). */
export const generalesDe = (cred: Credenciales) => leerGenerales((cred as Record<string, string | undefined>)['addons-generales']);
/** Addons con enlace propio en pausa (su llave ya no sirve): no se consultan. */
let enPausa: (id: string) => boolean = () => false;
export function usarAddonsEnPausa(fn: (id: string) => boolean) { enPausa = fn; }
const enlaceDe = (cred: Credenciales) => (id: string) => (cred as Record<string, string | undefined>)[`addon:${id}`];

/** Preferencias + credenciales → UserData de AIOStreams. */
/**
 * Pedidos automáticos (precarga del siguiente episodio, búsquedas nocturnas): los addons con
 * proveedores privados o con efectos (descargas) se dejan fuera.
 * Hosts en AIONEXUS_SOLO_A_MANO_HOSTS (coma).
 */
const HOSTS_SOLO_A_MANO = new Set(String(process.env.AIONEXUS_SOLO_A_MANO_HOSTS ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
export function soloAMano(manifestUrl: string): boolean {
  try { return HOSTS_SOLO_A_MANO.has(new URL(manifestUrl).hostname.toLowerCase()); } catch { return false; }
}

export function userDataDePerfil(p: PerfilEfectivo, cred: Credenciales, soloPropios = false, precarga = false): unknown {
  const ud: any = userDataBase(p, cred, soloPropios);
  if (precarga) ud.presets = ud.presets.filter((x: any) => !(x?.options?.manifestUrl && soloAMano(x.options.manifestUrl)));
  return ud;
}
function userDataBase(p: PerfilEfectivo, cred: Credenciales, soloPropios: boolean): unknown {
  const e = p.efectivas;
  const services = serviciosDe(cred);
  const servicios = services.map((s) => s.id);
  return {
    services,
    presets: [
      // Los propios solo con TorBox: sus versiones se reproducen con la llave del perfil.
      ...(addonsPropios.filter((a) => (a.sinServicio || servicios.includes('torbox')) && !(soloPropios && a.soloCompleta)).map((a, i) => ({
        type: 'custom', instanceId: `p${i}`, enabled: true,
        options: { name: a.nombre, manifestUrl: a.manifestUrl, timeout: a.timeout, ...a.opciones },
      }))),
      ...(soloPropios ? [] : (() => {
        const g = generalesDe(cred);
        // Generales: los activos que dan fuentes. Sin lista general aún: los del perfil (como antes).
        return g ? g.filter((a) => usa(a, 'stream') && !(a.id.startsWith('custom:') && enPausa(a.id.slice(7)))).map((a, i) => presetDeGeneral(a, i, enlaceDe(cred), servicios)).filter(Boolean)
          : e.addons.filter((x) => !(x.startsWith('casa:') && enPausa(x.slice(5)))).map((tipo, i) => presetDeAddon(tipo, i, cred, servicios)).filter(Boolean);
      })())],
    // Una sola copia de cada archivo (el primero en la lista de addons gana).
    deduplicator: { enabled: true, keys: ['infoHash', 'filename'], cached: 'single_result', uncached: 'single_result', p2p: 'single_result', http: 'per_addon' },
    // Solo lo que se reproduce al instante: nada sin caché en TorBox ni torrents
    // directos (p2p). Sin seeders nunca bajarían. Los propios sin servicio siguen.
    excludeUncached: true,
    excludedStreamTypes: ['p2p'],
    // Los addons caídos no salen como versiones «[❌]» en Nuvio (se ven en Panel → Fuentes).
    hideErrors: true,
    // Sin la tarjeta «🔍 Removal Reasons» de core en Nuvio.
    statistics: { enabled: false, showFilterStatsOnNoStreams: false },
    preferredLanguages: e.idiomas.flatMap((i) => (i === 'Portuguese' ? [i, 'Portuguese (Brazil)'] : [i])),
    preferredResolutions: e.resoluciones,
    // «Unknown» se aparta después (resolucion.ts): las páginas sin resolución sirven para combinar su audio.
    includedResolutions: e.resoluciones.length ? [...new Set([...e.resoluciones, 'Unknown'])] : e.resoluciones,
    sortCriteria: {
      global: [
        { key: 'cached', direction: 'desc' },
        { key: 'language', direction: 'desc' },
        { key: 'resolution', direction: 'desc' },
        { key: 'quality', direction: 'desc' },
        { key: 'size', direction: 'desc' },
      ],
    },
    formatter: { id: 'custom', definitions: { custom: p.efectivas.formato ?? FORMATO_CASA } },
    // Filtros de core reutilizados (necesitan TMDB): descartan otra película/episodio.
    ...(cred.tmdb ? {
      tmdbApiKey: cred.tmdb,
      titleMatching: { enabled: true, mode: 'contains', matchYear: true, yearTolerance: 1, ambiguousResults: 'keep' },
      yearMatching: { enabled: true, tolerance: 1, strict: false },
      seasonEpisodeMatching: { enabled: true },
    } : {}),
  };
}

export interface RespuestaStreams { streams: any[]; total: number; ms: number }

/** Streams de un título para un perfil, ya formateados para Nuvio/Stremio. */
/** Datos del título pedido que core ya resolvió (se reutilizan, sin otra consulta). */
export interface InfoPedido { tipo: string; anio?: number; anioFin?: number; titulo?: string; idiomaOriginal?: string; anime?: boolean; temporada?: number; episodio?: number;
  /** Páginas web que no dicen su resolución: no se muestran, pero su audio se puede combinar. */
  paginas?: any[] }

export interface OpcionesStreams {
  /** Título en el idioma del perfil: reemplaza al de core (inglés) en el nombre de cada versión. */
  titulo?: Promise<string | null>;
  /** Permite guardar alternativas filtradas sin ampliar la lista visible. */
  alElegir?: (todos: any[], visibles: any[]) => void;
  /** Reordena/enriquece los ParsedStream antes de formatear (p. ej. Reproducción). */
  postproceso?: (streams: any[], info: InfoPedido) => Promise<any[]>;
  /**
   * El mismo episodio en otras numeraciones («tt…:S:E»): se pide en paralelo y se juntan los
   * resultados antes de ordenar (las fuentes entienden una u otra numeración).
   */
  idsAlternos?: string[];
  /** Versiones ya analizadas por core en una búsqueda anterior (guardadas): se suman antes de ordenar. */
  guardados?: any[];
  /** Recibe las versiones de core (todas, antes de ordenar) para guardarlas. */
  alObtener?: (streams: any[]) => void;
  /** Solo los addons propios (extensiones): la respuesta rápida cuando ya tienen algo. */
  soloPropios?: boolean;
  /** Pedido automático (nadie está esperando para ver): sin los addons con proveedores privados. */
  precarga?: boolean;
  /** Una llamada por addon con su latencia real (datos que el core ya calcula; sin peticiones extra). */
  medirAddon?: (m: MedicionAddon) => void;
}

export interface MedicionAddon { addon: string; ms: number; ok: boolean; resultados: number; error?: string }

/**
 * Adaptador: el core calcula por addon latencia/estado («dispositions») pero no los devuelve.
 * Se envuelve su fetcher para leerlos. Si cambia su forma interna, simplemente no se mide.
 */
function capturarDisposiciones(aio: unknown, medir: (m: MedicionAddon) => void) {
  const fetcher = (aio as any)?.ctx?.fetcher;
  if (!fetcher || typeof fetcher.fetch !== 'function') return;
  const original = fetcher.fetch.bind(fetcher);
  fetcher.fetch = async (...args: unknown[]) => {
    const r = await original(...args);
    try {
      for (const info of (r?.dispositions as Map<string, any> | undefined)?.values() ?? []) {
        if (info.disposition === 'not_started') continue;
        const nombre = info.addon?.name ?? info.addon?.preset?.type ?? 'addon';
        medir({ addon: nombre, ms: info.latencyMs ?? 0, ok: info.status !== 'error', resultados: info.rawCount ?? 0,
          error: info.status === 'error' ? (info.errorKind ?? 'error') : undefined });
      }
    } catch { /* medir nunca rompe */ }
    return r;
  };
}

/** Subtítulos que mandan los addons de subtítulos del perfil (sin etiquetar). */
export async function subtitulosDePerfil(p: PerfilEfectivo, cred: Credenciales, type: string, id: string, extra?: string): Promise<any[]> {
  const g = generalesDe(cred);
  const servicios = serviciosDe(cred).map((s) => s.id);
  const idiomas = [...p.efectivas.idiomas, ...(p.efectivas.subtitulos?.idiomas ?? [])];
  // Generales con «Subtítulos» marcado (incluye addons de fuentes que también los dan, como WATCHO).
  const presets = presetsDeSubtitulos(g ? g.filter((a) => usa(a, 'subtitles')).map((a, i) => presetDeGeneral({ ...a, recursos: ['subtitles'] }, i, enlaceDe(cred), servicios, idiomas))
    : (p.efectivas.addonsSubtitulos ?? []).map((tipo, i) => ({ type: tipo, instanceId: `s${i}`, enabled: true, options: { ...opcionesObligatorias(tipo, idiomas), name: nombreAddon(tipo), timeout: 8000 } })), soloAMano);
  if (!presets.length) return [];
  await iniciarStreams();
  const userData = await validateConfig({ ...(userDataDePerfil(p, cred) as object), presets }, { skipErrorsFromAddonsOrProxies: true } as any);
  const aio = await new AIOStreams(userData).initialise();
  ajustarAddonsCore(aio, presets);
  const r: any = await aio.getSubtitles(type, id, extra);
  return r?.data ?? [];
}

export async function streamsDePerfil(
  p: PerfilEfectivo, cred: Credenciales, type: string, id: string, op: OpcionesStreams = {},
): Promise<RespuestaStreams> {
  await iniciarStreams();
  const t0 = Date.now();
  const userData = await validateConfig(userDataDePerfil(p, cred, op.soloPropios, op.precarga), { skipErrorsFromAddonsOrProxies: true } as any);
  const presetsUsados = (userDataDePerfil(p, cred, op.soloPropios, op.precarga) as any).presets;
  const aio = await new AIOStreams(userData).initialise();
  ajustarAddonsCore(aio, presetsUsados);
  if (op.medirAddon) capturarDisposiciones(aio, op.medirAddon);
  const alternos = (op.idsAlternos ?? []).map(async (alt) => {
    const otro = await new AIOStreams(userData).initialise();
    ajustarAddonsCore(otro, presetsUsados);
    return ((await otro.getStreams(alt, type)) as any)?.data?.streams ?? [];
  });
  const res: any = await aio.getStreams(id, type);
  const extra = [...(await Promise.all(alternos.map((p) => p.catch(() => [])))).flat(), ...(op.guardados ?? []).map((x) => structuredClone(x))];
  if (extra.length && res?.data?.streams) {
    const clave = (x: any) => `${x.torrent?.infoHash ?? ''}|${x.filename ?? ''}|${x.url ?? ''}`;
    const vistos = new Set(res.data.streams.map(clave));
    for (const x of extra) if (!vistos.has(clave(x))) { vistos.add(clave(x)); res.data.streams.push(x); }
  }
  if (process.env.AIONEXUS_DIAGNOSTICO === '1') {
    for (const st of res?.data?.statistics ?? []) console.log('[diagnóstico] estadística:', st.title, '::', String(st.description).replace(/\n/g, ' | ').slice(0, 800));
    for (const x of (res?.data?.streams ?? []).slice(0, 40)) console.log('[diagnóstico] stream:', x.filename || x.folderName, '| año:', x.parsedFile?.year, '| título:', x.parsedFile?.title);
  }
  const { visibles, paginas } = apartarSinResolucion(res?.data?.streams ?? [], p.efectivas.resoluciones);
  if (op.alObtener && res?.data?.streams) { try { op.alObtener([...visibles, ...paginas].map((x: any) => structuredClone(x))); } catch { /* no se pudo copiar: no se guarda */ } }
  if (res?.data?.streams) res.data.streams = visibles;
  const ctx = aio.getStreamContext();
  if (op.postproceso && res?.data?.streams) {
    const meta: any = await ctx?.getMetadata().catch(() => undefined);
    res.data.streams = await op.postproceso(res.data.streams, {
      tipo: type, anio: meta?.year, anioFin: meta?.yearEnd, titulo: meta?.title, idiomaOriginal: meta?.originalLanguage,
      anime: (ctx as any)?.isAnime ?? meta?.isAnime, temporada: meta?.season, episodio: meta?.episode, paginas,
    });
  }
  if (!ctx) throw new Error('core no devolvió contexto de streams');
  const fctx = ctx.toFormatterContext(res.data.streams);
  const out: any = await new StremioTransformer(userData).transformStreams(res, fctx);
  await aplicarFormatosAddon(res.data.streams, out.streams ?? [], p.efectivas.formatosAddon ?? {}, fctx);
  const original: string | undefined = op.titulo ? (await ctx.getMetadata().catch(() => undefined) as any)?.title : undefined;
  const local = op.titulo ? await op.titulo.catch(() => null) : null;
  const titular = (n?: string) => (n && original && local && local !== original && n.startsWith(original) ? local + n.slice(original.length) : n);
  const todos: any[] = (out.streams ?? []).map((x: any) => ({ ...x, name: limpiarTexto(titular(x.name)), description: limpiarTexto(x.description) }));
  const e = p.efectivas;
  const streams = e.modo === 'auto' ? todos.slice(0, 1) : todos.slice(0, e.maxResultados);
  op.alElegir?.(todos, streams);
  return { streams, total: todos.length, ms: Date.now() - t0 };
}
/** Enlace de un addon que lleva TorBox configurado (a la vista o en base64). */
export function enlaceConTorbox(url: string, llave?: string): boolean {
  let t = url; try { t = decodeURIComponent(url); } catch { /* tal cual */ }
  for (const x of t.match(/[A-Za-z0-9+/_-]{24,}={0,2}/g) ?? []) t += Buffer.from(x.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('latin1');
  return /torbox/i.test(t) || (!!llave && t.includes(llave));
}
/** Addons con cuota propia que nunca se usan en búsquedas automáticas (hosts en AIONEXUS_SIN_AUTOMATICO_HOSTS). */
const HOSTS_SIN_AUTOMATICO = new Set(String(process.env.AIONEXUS_SIN_AUTOMATICO_HOSTS ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
const conCuota = (url: string) => { try { return HOSTS_SIN_AUTOMATICO.has(new URL(url).hostname.toLowerCase()); } catch { return false; } };

/** Ajustes para `torrentsDe`: solo addons públicos; con `torbox: false` nada llega a TorBox (ni a addons que lo lleven dentro). */
export function userDataTorrents(p: PerfilEfectivo, cred: Credenciales, torbox: boolean, sin: Set<string> = new Set()): any {
  // Esta búsqueda solo usa TorBox (o nada): los demás servicios son para reproducir.
  const c = Object.fromEntries(Object.entries(cred).filter(([k]) => !k.startsWith('servicio:') && (torbox || k !== 'torbox')));
  const { includedResolutions: _r, excludeUncached: _u, excludedStreamTypes: _t, ...ud }: any = userDataDePerfil(p, c as Credenciales, false, true);
  ud.presets = ud.presets.filter((x: any) => {
    const url = x?.options?.manifestUrl as string | undefined;
    if (!torbox && (/^(stremthru|library)/i.test(x.type) || INTEGRADOS[x.type])) return false;
    return !/^p\d/.test(x.instanceId) && !sin.has(x.options?.name) && !(url && (conCuota(url) || (!torbox && enlaceConTorbox(url, cred.torbox))));
  });
  return ud;
}

/** Torrents que dan los addons públicos para un título, sin ordenar ni dar formato. */
export async function torrentsDe(p: PerfilEfectivo, cred: Credenciales, type: string, id: string, o: { torbox?: boolean; sin?: Set<string>; medirAddon?: OpcionesStreams['medirAddon'] } = {}): Promise<any[]> {
  await iniciarStreams();
  const ud = userDataTorrents(p, cred, !!o.torbox, o.sin);
  const aio = await new AIOStreams(await validateConfig(ud, { skipErrorsFromAddonsOrProxies: true } as any)).initialise();
  ajustarAddonsCore(aio, ud.presets);
  if (o.medirAddon) capturarDisposiciones(aio, o.medirAddon);
  // Sin TorBox los integrados no arrancan como addon: se les pide solo la búsqueda.
  const integrados = o.torbox ? [] : (generalesDe(cred) ?? []).filter((a) => usa(a, 'stream') && INTEGRADOS[a.id] && !o.sin?.has(a.nombre ?? a.id)).map((a) => torrentsIntegrado(a.id, type, id, cred.tmdb)
    .catch((e) => { o.medirAddon?.({ addon: a.nombre ?? a.id, ms: 0, ok: false, error: String(e?.message ?? e) } as MedicionAddon); return [] as any[]; }));
  const [r, ...otros] = await Promise.all([aio.getStreams(id, type) as Promise<any>, ...integrados]);
  const vistos = new Set<string>();
  return [...(r?.data?.streams ?? []), ...otros.flat()].filter((x: any) => { const h = x?.torrent?.infoHash; return h && !vistos.has(h + (x.filename ?? '')) && vistos.add(h + (x.filename ?? '')); });
}
export { importarAIOStreams, type ResultadoImportarStreams, type AddonPropioImportado } from './importar.js';
export * from './addons.js';
export * from './salidas.js';
export * from './llaves-addon.js';
export * from './servicios.js';
