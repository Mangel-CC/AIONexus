/**
 * Adaptador de AIOMetadata (backend extraído en vendor/aiometadata): fichas y catálogos
 * con la configuración generada desde el perfil. Sin servidor de AIOMetadata ni Redis
 * obligatorio (REDIS_URL=memory por defecto).
 */
import { createRequire } from 'node:module';
export { renovarFuente } from './anime.js';
import { Descripciones, traductor } from './descripcion.js';
import { Renovador, hora, estadoFuentes, type Grupo } from './anime.js';
import { basename, join } from 'node:path';
import { readFileSync } from 'node:fs';
import type { Credenciales, PerfilEfectivo } from '@aionexus/modelo';
import { equivalencias, type EpisodioRef, type Equivalencias } from './episodios.js';
import { animeConEpisodio } from './estrenos-anime.js';
import { fechasAnime } from './fechas-anime.js';
import { ANIME_NUEVO, ANIME_DOBLADO, DESTACADOS, destacables, OPCIONALES, CALENDARIO, COLECCIONES, leerBiblioteca, unirDefs, esDeAddon, extraDeAddon, type DefCatalogo } from './biblioteca.js';
export * from './episodios.js';
export * from './biblioteca.js';
export * from './fichas.js';
export { filtrarLatino, guardarAnimeEn, hayFuenteAudio } from './latino.js';
export * from './cuentas.js';
export { etiquetasDePlataformas } from './plataformas.js';
import { etiquetasDePlataformas, plataformasEnRegion } from './plataformas.js';
import { regionActual } from './biblioteca.js';
import { animeConAudio, filtrarLatino, hayFuenteAudio } from './latino.js';
import { aplicarFichas } from './fichas.js';
import { iniciarAlmacenTmdb } from './almacen-tmdb.js';
export { claveTmdb, esEstable } from './almacen-tmdb.js';
iniciarAlmacenTmdb();

/** Definiciones que puede usar un perfil: la biblioteca general + las importadas en su configuración. */
export function defsDePerfil(p: PerfilEfectivo, cred: Credenciales): DefCatalogo[] {
  const imp = (p.efectivas.metadatos as Record<string, any> | undefined)?.catalogs as DefCatalogo[] | undefined;
  return unirDefs(leerBiblioteca((cred as Record<string, string | undefined>)['catalogos-biblioteca']), imp ?? []);
}

process.env.REDIS_URL ??= 'memory';
// Top 25: el motor arma hasta 60 para poder rellenar cuando se esconden títulos; aquí se corta a 25.
process.env.TMDB_TRENDING_MAX ??= '60';
// Identificador de cliente de Trakt (Top 25 «lo más visto»): por archivo, como las demás claves.
if (!process.env.TRAKT_CLIENT_ID && process.env.TRAKT_CLIENT_ID_FILE) {
  try { process.env.TRAKT_CLIENT_ID = readFileSync(process.env.TRAKT_CLIENT_ID_FILE, 'utf8').trim(); } catch { /* sin Trakt: Top de TMDB */ }
}
// Clave y dirección de retorno de la misma aplicación de Trakt: cuentas por perfil (y su renovación).
// SIMKL_V2_CLIENT_ID: aplicación AUTH V2 de Simkl (tipo dispositivo, sin secreto); el motor renueva con ella.
for (const [v, f] of [['TRAKT_CLIENT_SECRET', 'TRAKT_CLIENT_SECRET_FILE'], ['TRAKT_REDIRECT_URI', 'TRAKT_REDIRECT_URI_FILE'], ['SIMKL_V2_CLIENT_ID', 'SIMKL_V2_CLIENT_ID_FILE'], ['SIMKL_V2_CLIENT_SECRET', 'SIMKL_V2_CLIENT_SECRET_FILE'],
  ['ANILIST_CLIENT_ID', 'ANILIST_CLIENT_ID_FILE'], ['MAL_CLIENT_ID', 'MAL_CLIENT_ID_FILE'], ['MAL_CLIENT_SECRET', 'MAL_CLIENT_SECRET_FILE']] as const) {
  if (!process.env[v] && process.env[f]) { try { process.env[v] = readFileSync(process.env[f]!, 'utf8').trim(); } catch { /* sin cuentas de Trakt */ } }
}
const require = createRequire(import.meta.url);
const base = require.resolve('@vendor/aiometadata/package.json').replace(/package\.json$/, '');

let mods: { getTrending: Function; getManifest: Function; getMeta: Function; getCatalog: Function; getSearch: Parameters<typeof buscarCatalogo>[4]; seasonInfo: Function; cinemeta: Function; resolveAllIds: Function; tvInfo: Function } | null = null;
function cargar() {
  if (!process.env.HOST_NAME) throw new Error('HOST_NAME no definido (debe ser BASE_URL)');
  mods ??= {
    getManifest: require(base + 'addon/lib/getManifest.ts').getManifest,
    getMeta: require(base + 'addon/lib/getMeta.js').getMeta,
    getCatalog: require(base + 'addon/lib/getCatalog.ts').getCatalog,
    getSearch: require(base + 'addon/lib/getSearch.ts').getSearch,
    getTrending: require(base + 'addon/lib/getTrending.ts').getTrending,
    resolveAllIds: require(base + 'addon/lib/id-resolver.ts').resolveAllIds,
    tvInfo: require(base + 'addon/lib/getTmdb.ts').tvInfo,
    seasonInfo: require(base + 'addon/lib/getTmdb.ts').seasonInfo,
    cinemeta: require(base + 'addon/lib/imdb.ts').getMetaFromImdb,
  };
  return mods;
}

/** Preferencias + credenciales → config de AIOMetadata. */
/** Configuración del motor; `sinFichas` = sin los ajustes de fichas del propio perfil (para comparar). */
export function configDePerfil(p: PerfilEfectivo, cred: Credenciales, sinFichas = false): any {
  const fichas = sinFichas ? undefined : (p.efectivas as any).fichas;
  const llaves = { tmdb: cred.tmdb, mdblist: cred.mdblist, tvdb: cred.tvdb, fanart: cred.fanart, gemini: cred.gemini, openrouter: cred.openrouter, publicmetadb: cred.publicmetadb,
    // Cuenta de Trakt del perfil (no se hereda): id del token guardado en la base del motor.
    traktTokenId: cred['trakt-token'], simklTokenId: cred['simkl-token'], anilistTokenId: cred['anilist-token'], malTokenId: cred['mal-token'] };
  let imp = p.efectivas.metadatos as Record<string, any> | undefined;
  if (!imp) return aplicarFichas({
    language: p.efectivas.idiomaMetadatos,
    providers: { movie: 'tmdb', series: 'tmdb' },
    // Búsqueda con TMDB en ambos tipos (por defecto AIOMetadata usa TVDB en series y no hay llave).
    search: { providers: { movie: 'tmdb.search', series: 'tmdb.search' } },
    apiKeys: Object.fromEntries(Object.entries(llaves).filter(([, v]) => v)),
    catalogs: defsDePerfil(p, cred),
  }, fichas);
  // Importada: se respeta, pero sin llave de TVDB se cae a TMDB/Kitsu y sin llave de IA se apaga la búsqueda con IA.
  const sinTvdb = (v: unknown, alt: string) => (v === 'tvdb' && !cred.tvdb ? alt : v);
  const base = aplicarFichas(structuredClone({ providers: imp.providers, artProviders: imp.artProviders, search: imp.search, mal: imp.mal,
    hideUnreleasedDigital: imp.hideUnreleasedDigital, hideUnreleasedDigitalSearch: imp.hideUnreleasedDigitalSearch, hideUnreleasedShows: imp.hideUnreleasedShows,
    hideUnreleasedShowsSearch: imp.hideUnreleasedShowsSearch, ageRating: imp.ageRating, includeAdult: imp.includeAdult, sfw: imp.sfw, displayAgeRating: imp.displayAgeRating,
    blurThumbs: imp.blurThumbs, timezone: imp.timezone }), fichas);
  imp = { ...imp, ...Object.fromEntries(Object.entries(base).filter(([, v]) => v !== undefined)) };
  const providers = { ...(imp.providers ?? {}) };
  providers.movie = sinTvdb(providers.movie, 'tmdb'); providers.series = sinTvdb(providers.series, 'tmdb'); providers.anime = sinTvdb(providers.anime, 'kitsu');
  const search = { ...(imp.search ?? {}), providers: Object.fromEntries(Object.entries(imp.search?.providers ?? {}).map(([k, v]) => [k, v === 'tvdb.search' && !cred.tvdb ? 'tmdb.search' : v])) };
  if (search.ai_enabled && !cred[(search.ai_provider === 'openrouter' ? 'openrouter' : 'gemini') as 'gemini']) search.ai_enabled = false;
  return { ...imp, catalogs: defsDePerfil(p, cred), language: p.efectivas.idiomaMetadatos, providers, search, apiKeys: Object.fromEntries(Object.entries(llaves).filter(([, v]) => v)) };
}

/** Uuid estable por perfil para las cachés internas de AIOMetadata (no se mezclan perfiles). */
const uuid = (p: PerfilEfectivo) => `aionexus-${p.id}`;

// Stremio solicita hasta cien series. Se limita la concurrencia y se conservan las fichas en caché intactas.
export async function calendario(ids: string, obtener: (id: string) => Promise<any>, ahora = Date.now()) {
  const lista = [...new Set(ids.split(',').filter(id => /^(anilist|kitsu|mal|anidb|tmdb|tvdb|tvmaze):\d+$/.test(id)))].slice(0, 100);
  const resultados: any[] = [];
  for (let i = 0; i < lista.length; i += 4) {
    const tanda = await Promise.allSettled(lista.slice(i,i+4).map(async id => obtener(id)));
    for (const r of tanda) {
      if (r.status !== 'fulfilled' || !Array.isArray(r.value?.videos)) continue;
      const videos = r.value.videos.filter((v: any) => v?.released && Date.parse(v.released) >= ahora)
        .sort((a: any,b: any) => Date.parse(a.released) - Date.parse(b.released));
      if (videos.length) resultados.push({ ...r.value, videos });
    }
  }
  return resultados;
}

export async function ficha(p: PerfilEfectivo, cred: Credenciales, type: string, id: string) {
  if (directorioAnime && (type === 'anime' || /^(kitsu|mal|anilist|anidb):/.test(id))) await iniciarMapeosAnime();
  const r = await cargar().getMeta(type, p.efectivas.idiomaMetadatos, id, configDePerfil(p, cred), uuid(p));
  const meta = r?.meta ?? r ?? null;
  if (id.startsWith('tvdbc:') && Array.isArray(meta?.videos)) {
    const items = meta.videos.map((v: any) => ({ id: v.id, type: 'movie', name: v.title || v.name, poster: v.thumbnail,
      ...(v.released ? { releaseInfo: String(v.released).slice(0,4) } : {}) }));
    return { meta: { ...meta, collection: { items } } };
  }
  return { meta: meta && descripciones ? await enSuIdioma(p, cred, type, id, meta) : meta };
}

let descripciones: Descripciones | undefined;
export function configurarDescripciones(almacen: ConstructorParameters<typeof Descripciones>[0]) {
  descripciones = new Descripciones(almacen, traductor({ url: process.env.TRADUCTOR_URL || 'https://api.kilo.ai/api/gateway',
    modelo: process.env.TRADUCTOR_MODELO || 'kilo-auto/free', clave: process.env.TRADUCTOR_CLAVE }));
}
function enSuIdioma(p: PerfilEfectivo, cred: Credenciales, type: string, id: string, meta: any) {
  return descripciones!.arreglar(meta, `${type === 'movie' ? 'movie' : 'tv'}|${id}`, p.efectivas.idiomaMetadatos, !!(p.efectivas as any).fichas?.traducir, async () => {
    if (!cred.tmdb) return [];
    const cfg = configDePerfil(p, cred), tmdb = require(base + 'addon/lib/getTmdb.ts');
    const tmdbId = /^tmdb:(\d+)/.exec(id)?.[1] ?? (await cargar().resolveAllIds(id, type, cfg))?.tmdbId;
    if (!tmdbId) return [];
    const info = await (type === 'movie' ? tmdb.movieInfo : tmdb.tvInfo)({ id: tmdbId, append_to_response: 'translations' }, cfg);
    return info?.translations?.translations;
  }).catch(() => meta);
}

const comparable = (t: unknown) => String(t ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** El único resultado que se llama exactamente igual; con dudas, ninguno (mejor sin datos que con los de otro título). */
export function mismoTitulo(nombre: string, resultados: any[], anio?: number): string | undefined {
  const n = comparable(nombre);
  const iguales = n ? resultados.filter((r) => [r?.name, r?.title, r?.original_name, r?.original_title].some((t) => comparable(t) === n)) : [];
  // Con el año del addon se distinguen los que se llaman igual.
  const delAnio = anio ? iguales.filter((r) => Math.abs(Number(String(r.release_date ?? r.first_air_date ?? '').slice(0, 4)) - anio) <= 1) : iguales;
  return delAnio.length === 1 ? `tmdb:${delAnio[0].id}` : undefined;
}

/** Id de TMDB de un título que llega de un addon con un id propio, sin equivalencias. */
export async function idPorTitulo(p: PerfilEfectivo, cred: Credenciales, type: string, nombre: string, anio?: number): Promise<string | undefined> {
  if (!cred.tmdb) return undefined;
  const tmdb = require(base + 'addon/lib/getTmdb.ts');
  const buscar = type === 'movie' ? tmdb.searchMovie : tmdb.searchTv;
  const pedir = async (language: string) => mismoTitulo(nombre, (await buscar({ query: nombre, include_adult: false, language }, configDePerfil(p, cred)))?.results ?? [], anio);
  const idioma = p.efectivas.idiomaMetadatos;
  return await pedir('en-US') ?? (/^en/.test(idioma) ? undefined : await pedir(idioma));
}

/**
 * Catálogos para el manifest. Con configuración importada se arman con getManifest de AIOMetadata (géneros,
 * «mostrar en inicio» = filtro de género obligatorio, nombres traducidos), en el orden y la selección del perfil.
 * Sin importar: id + nombre del perfil, solo con paginación.
 */
export async function catalogosManifest(p: PerfilEfectivo, cred: Credenciales): Promise<any[]> {
  const lista = p.efectivas.catalogos;
  const opcional = (c: {id: string; type: string; name: string}) => {
    if (c.id === ANIME_NUEVO) return [{ id: c.id, name: c.name, type: 'series', extra: extraDeAddon(c as DefCatalogo) }];
    if (c.id === ANIME_DOBLADO) return hayFuenteAudio(p.efectivas.idiomas[0]) ? [{ id: c.id, name: c.name, type: 'series', extra: extraDeAddon(c as DefCatalogo) }] : [];
    // Sin filtro obligatorio: la app solo ofrece como fuente de «Destacado» los catálogos que pueden salir en inicio.
    if (c.id === DESTACADOS) return [{ id: c.id, name: c.name, type: c.type, extra: [] }];
    if (!OPCIONALES.some(x => x.id === c.id)) return undefined;
    if (c.id === COLECCIONES && !cred.tvdb) return [];
    const { id, name } = c;
    if (id === CALENDARIO) return [{ id, name, type: 'series', extra: [{ name: 'calendarVideosIds', isRequired: true, optionsLimit: 100 }],
      extraSupported: ['calendarVideosIds'], extraRequired: ['calendarVideosIds'] }];
    return [{ id, name, type: id === COLECCIONES ? 'collection' : c.type, extra: [{ name: 'search', isRequired: true }, { name: 'skip' }] }];
  };
  const simple = () => lista.flatMap<any>((c) => opcional(c) ?? [{ ...c, extra: [{ name: 'skip' }] }]);
  const defs: any[] = defsDePerfil(p, cred);
  if (!defs.length) return simple();
  // Cada elegido con su definición; el perfil puede cambiar el nombre y «en inicio».
  const elegidos = lista.flatMap((c) => {
    const d = defs.find((x) => x.id === c.id && (x.type === c.type || (c.type === 'series' && x.type === 'anime')));
    // Sin definición (catálogos fijos de TMDB): una mínima, como las del motor.
    const base = d ?? { id: c.id, type: c.type, name: c.name, source: c.id.split('.')[0], showInHome: false };
    return [{ ...base, enabled: true, name: c.name || base.name, ...(typeof c.inicio === 'boolean' ? { showInHome: c.inicio } : {}) }];
  });
  if (!elegidos.length) return simple();
  try {
    // Los especiales (recomendados, temporada, similares, búsquedas) los arma el motor solo: no se le pasan.
    const normales = elegidos.filter((d) => !esEspecial(d.id) && !esDeAddon(d));
    const m = await cargar().getManifest({ ...(await configConNuvio(p, cred)), catalogs: normales }, { userUUID: uuid(p) });
    const todos: any[] = m?.catalogs ?? [];
    const porClave = new Map<string, any>(todos.map((c: any) => [`${c.type}:${c.id}`, c]));
    const out = elegidos.flatMap<any>((d) => {
      const propio = opcional(d);
      if (propio) return propio;
      if (esDeAddon(d)) return [{ id: d.id, type: d.type, name: d.name, extra: extraDeAddon(d as DefCatalogo), showInHome: !!d.showInHome }];
      if (!esEspecial(d.id)) { const c = porClave.get(`${d.type}:${d.id}`); return c ? [c] : []; }
      // Recomendados y búsqueda con IA tienen su propio tipo; los demás se emparejan por tipo.
      const c = porClave.get(`${d.type}:${d.id}`) ?? (/^(nuvio\.|gemini\.|search\.)/.test(d.id) ? todos.find((x) => x.id === d.id) : undefined);
      return c ? [{ ...c, name: d.name || c.name, ...(typeof d.showInHome === 'boolean' && !d.id.startsWith('aiom.') ? { showInHome: d.showInHome } : {}) }] : [];
    });
    return out.length ? out : simple();
  } catch { return simple(); }
}

/** Catálogos que arma el motor por su cuenta (no vienen de una definición). */
export const esEspecial = (id: string) => id === ANIME_NUEVO || id === ANIME_DOBLADO || id === DESTACADOS || OPCIONALES.some(x => x.id === id) || /^(nuvio\.recommended|seasonal\.|aiom\.similar$|gemini\.search$|search\.)/.test(id);

/**
 * Cuenta de Nuvio para «Recomendado para ti»: quien llama (core) dice qué cuenta y perfil de Nuvio
 * corresponden al perfil y entrega un access token vigente. Al motor se le da SOLO ese token (sin el
 * refresh token real), para que nunca renueve por su lado: Supabase rota el refresh token y dos copias
 * renovando romperían la sesión.
 */
export type FuenteNuvio = (perfilId: string) => Promise<{ indice: number; acceso: string; expira: number } | null>;
let fuenteNuvio: FuenteNuvio | null = null;
export const usarNuvio = (f: FuenteNuvio) => { fuenteNuvio = f; };
async function configConNuvio(p: PerfilEfectivo, cred: Credenciales): Promise<any> {
  const c = configDePerfil(p, cred);
  if (!fuenteNuvio) return c;
  try {
    const n = await fuenteNuvio(p.id);
    if (!n) return c;
    await require(base + 'addon/lib/database.js').saveNuvioSession(uuid(p), 'aionexus-sin-renovar', n.acceso, n.expira);
    return { ...c, nuvio: { ...(c.nuvio ?? {}), profileIndex: n.indice } };
  } catch { return c; }
}

/** Id del catálogo de búsqueda que se anuncia en el manifest (película y serie). */
export const CATALOGO_BUSQUEDA = 'search';

/** La clave histórica se conserva en todos los perfiles. */
export const soloLatino = (p: PerfilEfectivo) => (p.efectivas as any).fichas?.soloLatino === true && hayFuenteAudio(p.efectivas.idiomas[0]);
/** El perfil pidió «Ocultar lo que ya vi» (historial de Nuvio; lo aplica core al responder). */
export const ocultarVisto = (p: PerfilEfectivo) => (p.efectivas as any).fichas?.ocultarVisto === true;

// La ruta corta y los nombres del manifiesto de AIOMetadata comparten motor y paginación.
export async function buscarCatalogo(type: string, id: string, extra: Record<string, string>, cfg: Record<string, any>,
  buscar: (modo: string, tipo: string, idioma: string, args: Record<string,string>, config: Record<string,any>) => Promise<{ metas?: any[]; error?: string }>) {
  const q = extra.search?.trim();
  if (!q) return { metas: [] };
  const persona = id.startsWith('people_search.');
  const clave = id === CATALOGO_BUSQUEDA ? type : id.replace(/^(search|people_search)\./, '');
  const tipos: Record<string,string> = { movie: 'movie', series: 'series', anime_series: 'anime.series', anime_movie: 'anime.movie', 'gemini.search': 'other' };
  const tipo = id === COLECCIONES ? 'collection' : tipos[clave] ?? type;
  const modo = persona ? 'people_search' : clave === 'gemini.search' ? 'gemini.search' : 'search';
  // Una importación parcial puede omitir el proveedor de series. El motor asumiría TVDB incluso sin llave.
  const proveedores = cfg.search?.providers ?? {};
  const elegido = proveedores[clave];
  const porDefecto = persona ? 'tmdb.people.search' : clave.startsWith('anime') ? 'mal.search'
    : tipo === 'series' && cfg.apiKeys?.tvdb ? 'tvdb.search' : 'tmdb.search';
  const motor = id === COLECCIONES ? 'tvdb.collections.search' : modo === 'gemini.search' ? modo
    : typeof elegido === 'string' && elegido ? elegido : porDefecto;
  const config = !elegido && clave === 'series'
    ? { ...cfg, search: { ...cfg.search, providers: { ...proveedores, series: motor } } } : cfg;
  const tamano = motor.startsWith('mal.') ? Number(process.env.MAL_PAGE_SIZE) || 25
    : motor.startsWith('tvdb.') ? 25 : motor.startsWith('trakt.') ? 30 : 20;
  const skip = Number(extra.skip);
  const pagina = Number.isSafeInteger(skip) && skip > 0 ? Math.ceil(skip / tamano) + 1 : 1;
  const args: Record<string,string> = { search: q };
  if (pagina > 1) args.page = String(pagina);
  const r = await buscar(modo, tipo, cfg.language, args, { ...config, _currentSearchEngine: motor,
    _currentSearchType: tipo, _currentSearchCatalogId: clave, _searchLight: extra.light === '1' });
  if (r?.error) throw new Error(r.error);
  return { metas: r?.metas ?? [] };
}

export async function catalogo(p: PerfilEfectivo, cred: Credenciales, type: string, id: string, extra: Record<string, string> = {}): Promise<{ metas: any[] }> {
  if (directorioAnime && (type.startsWith('anime') || id.startsWith('search.anime'))) await iniciarMapeosAnime();
  const skip = Number(extra.skip || 0);
  const page = Math.floor(skip / 20) + 1;
  const opt = OPCIONALES.find(x => x.id === id);
  if (opt && (id === CALENDARIO || (id === COLECCIONES ? !cred.tvdb || type !== 'collection' : type !== opt.type)
    || !p.efectivas.catalogos.some(c => c.id === id))) return { metas: [] };
  if (opt || id === CATALOGO_BUSQUEDA || id.startsWith('search.') || id === 'gemini.search') {
    if (!extra.search?.trim()) return { metas: [] };
    return buscarCatalogo(type, id, extra, configDePerfil(p, cred), cargar().getSearch);
  }
  // Top 25 con lo más visto de verdad (Trakt semanal, Simkl para anime), como la ruta del motor original.
  if (id === 'tmdb.trending' || id === 'tmdb.trending_anime') {
    // Lista completa (hasta 60), filtro de audio si el perfil lo pide, y los primeros 25 con su puesto renumerado.
    const cfg = configDePerfil(p, cred), todo: any[] = [];
    for (let pg = 1; pg <= 3; pg++) {
      const r = await cargar().getTrending(type === 'anime' ? 'series' : type, p.efectivas.idiomaMetadatos, pg, id === 'tmdb.trending_anime' ? 'anime' : (extra.genre || ''), cfg, uuid(p), false);
      const l = r?.metas ?? []; todo.push(...l); if (l.length < 20) break;
    }
    const lista = (soloLatino(p) ? await filtrarLatino(todo, cred.tmdb, p.efectivas.idiomas[0]) : todo).slice(0, 25).map((m, n) => ({ ...m, _catalogRank: n + 1 }));
    return { metas: lista.slice(skip, skip + 20) };
  }
  if (id === ANIME_NUEVO) {
    if (type !== 'series' || !Number.isSafeInteger(skip) || skip < 0 ||
        !p.efectivas.catalogos.some(c => c.id === id && c.type === type)) return { metas: [] };
    // El servidor ya responde la página anterior mientras renueva la caché del perfil.
    const fechas = process.env.ANIME_DATES_API_URL?.trim() ? fechasAnime : undefined;
    const lista = await animeConEpisodio(cred.tmdb, p.efectivas.idiomaMetadatos, fechas, true);
    return { metas: await paginaAnime(p, cred, lista, skip) };
  }
  if (id === DESTACADOS) {
    if (skip || (type !== 'movie' && type !== 'series') || !p.efectivas.catalogos.some(c => c.id === id && c.type === type)) return { metas: [] };
    const paginas = await Promise.all(['0', '20'].map((s) => catalogo(p, cred, type, 'tmdb.trending', { skip: s })));
    return { metas: destacables(paginas.flatMap((r) => r.metas)).map(({ _catalogRank, ...m }) => m) };
  }
  if (id === ANIME_DOBLADO) return { metas: type === 'series' ? await animeDoblado(p, cred, skip) : [] };
  if (id === 'aiom.similar') return { metas: extra.similar ? await similares(p, cred, type, extra.similar) : [] };
  const r = await cargar().getCatalog(type, p.efectivas.idiomaMetadatos, page, id, extra.genre || '', id.startsWith('nuvio.') ? await configConNuvio(p, cred) : configDePerfil(p, cred), uuid(p));
  return { metas: r?.metas ?? [] };
}

/** Una página de `animeConAudio` con las fichas completas y el id de IMDb, como el resto de los catálogos. */
async function animeDoblado(p: PerfilEfectivo, cred: Credenciales, skip: number): Promise<any[]> {
  return paginaAnime(p, cred, await animeConAudio(p.efectivas.idiomas[0], cred.tmdb, p.efectivas.idiomaMetadatos), skip);
}

async function paginaAnime(p: PerfilEfectivo, cred: Credenciales, lista: any[], skip: number): Promise<any[]> {
  const cfg = configDePerfil(p, cred);
  const pagina = lista.slice(skip, skip + 20);
  const salida: any[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < pagina.length) {
      const n = i++, x = pagina[n], propio = `tmdb:${x.id}`;
      const id = x.imdbId || (await cargar().resolveAllIds(propio, 'series', cfg).catch(() => null))?.imdbId || propio;
      const meta = (await ficha(p, cred, 'series', id).catch(() => null))?.meta;
      const { videos, trailers, trailerStreams, links, ...corta } = meta ?? {};
      salida[n] = { releaseInfo: String(x.first_air_date ?? '').slice(0, 4), ...(x.overview ? { description: x.overview } : {}),
        ...(x.poster_path ? { poster: `https://image.tmdb.org/t/p/w500${x.poster_path}` } : {}), ...corta, id, type: 'series', name: corta.name || x.name, _tmdbId: x.id };
    }
  }));
  return salida;
}

/**
 * «Más como esto» de una ficha: las recomendaciones de TMDB del título (código propio; el del motor original
 * es FSL y no se incluye). Devuelve fichas cortas con id tmdb: (el arte del perfil se aplica al responder).
 */
async function similares(p: PerfilEfectivo, cred: Credenciales, type: string, fuente: string): Promise<any[]> {
  if (type !== 'movie' && type !== 'series') return [];
  const cfg = configDePerfil(p, cred);
  const tmdb = fuente.startsWith('tmdb:') ? fuente.split(':')[1] : (await cargar().resolveAllIds(fuente.split(':')[0], type, cfg).catch(() => null))?.tmdbId;
  if (!tmdb) return [];
  const m = require(base + 'addon/lib/getTmdb.ts');
  const r = await (type === 'movie' ? m.movieRecommendations : m.tvRecommendations)({ id: tmdb, language: p.efectivas.idiomaMetadatos }, cfg).catch(() => null);
  return ((r?.results ?? []) as any[]).filter((x) => x?.id && x.poster_path).slice(0, 20).map((x) => ({
    id: `tmdb:${x.id}`, type, name: x.title ?? x.name, poster: `https://image.tmdb.org/t/p/w500${x.poster_path}`, posterShape: 'poster',
    ...(x.backdrop_path ? { background: `https://image.tmdb.org/t/p/original${x.backdrop_path}` } : {}),
    ...(x.overview ? { description: x.overview } : {}), releaseInfo: String(x.release_date ?? x.first_air_date ?? '').slice(0, 4),
  }));
}

/** Quita los campos internos de AIOMetadata (prefijo «_») antes de responder al cliente. */
export function limpiar<T extends Record<string, any>>(m: T): T {
  return Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith('_'))) as T;
}

/**
 * Temporada/episodio relativos a partir de un episodio que puede ser ABSOLUTO (Nuvio manda
 * «tmdb:ID:1:1100» en animes largos). Portado de aioproxy (_relocalize_if_absolute_episode).
 */
export function relocalizar(temporadas: { season_number: number; episode_count?: number }[], s: number, e: number): [number, number] {
  const cuenta = new Map(temporadas.map((t) => [t.season_number, t.episode_count ?? 0]));
  const enTemp = cuenta.get(s);
  if (enTemp != null && e >= 1 && e <= enTemp) return [s, e];
  let total = 0;
  for (const t of [...temporadas].sort((a, b) => a.season_number - b.season_number)) {
    if (t.season_number === 0) continue;
    const n = t.episode_count ?? 0;
    if (e > total && e <= total + n) return [t.season_number, e - total];
    total += n;
  }
  return [s, e];
}

let renovador: Renovador | undefined;
let directorioAnime = '';
let alActivar: (() => void) | undefined;

export function configurarAnime(dir: string, activar: () => void) {
  directorioAnime = join(dir,'aiometadata-cache');
  alActivar = activar;
  // Desactivar los temporizadores perezosos del motor incluso si se abre una ficha normal.
  require(base+'addon/lib/fillerData.ts').fuenteNexus();
  require(base+'addon/lib/animeAiringSchedule.ts').fuentesNexus();
}

export function usaAnime(p: PerfilEfectivo) {
  const f = (p.efectivas as any).fichas;
  return !!(f?.saltarRelleno || f?.saltarResumen || p.efectivas.catalogos.some(c =>
    c.type === 'anime' || /^(mal\.|anilist\.|kitsu\.|search\.anime)|[._]anime$/.test(c.id)));
}

export function gruposAnime(dir: string): Grupo[] {
  const mapper = require(base+'addon/lib/id-mapper.js');
  const xml = require(base+'addon/lib/anime-list-mapper.js');
  const ids = require(base+'addon/lib/id-mappings.ts');
  const relleno = require(base+'addon/lib/fillerData.ts');
  const fechas = require(base+'addon/lib/animeAiringSchedule.ts');
  const origen = relleno.fuenteNexus(), horario = fechas.fuentesNexus();
  const grupos: Grupo[] = [];
  const dia = 24*hora;
  const nombres = ['Kitsu','AnimeAPI','Fribb','Trakt','Anime-Lists'];
  const variables = ['KITSU_TO_IMDB','ANIME_LIST','ANIME_LIST','TRAKT_ANIME_MOVIES','ANIME_LIST_XML'];
  const fuentes = [...mapper.fuentesNexus,xml.fuenteNexus];
  let revisar = false;
  for (const [i,[url,ruta,aplicar]] of fuentes.entries()) {
    if (i === 1 && process.env.ANIME_API_OVERLAY_ENABLED === 'false') continue;
    grupos.push({id:nombres[i], archivos:[{url,nombre:basename(ruta)}],
      intervalo:(Number(process.env[variables[i]+'_UPDATE_INTERVAL_HOURS']) || 24)*hora,
      aplicar: async leer => {
        await aplicar(leer(0));
        if (i === 1) revisar = true;
        if (i === 2) revisar = false;
      }});
  }
  if (origen.url) grupos.push({id:'Relleno y resumen', intervalo:origen.intervalo,
    archivos:[{nombre:'fillers.json',url:origen.url}], aplicar:leer=>relleno.cargarRelleno(JSON.parse(leer(0)))});
  if (horario.base) grupos.push({id:'Fechas de emisión', intervalo:horario.intervalo,
    sello:(i,m)=>m?.[i <= 2 ? 'subbed' : 'dubbed']?.[i % 2 ? 'episodes' : 'schedule'] ?? '',
    archivos:horario.rutas.map((ruta:string)=>({nombre:ruta.replaceAll('/','-'),url:horario.base+'/'+ruta})),
    aplicar:leer=>fechas.cargarFechas(JSON.parse(leer(0)),async (ruta:string)=>JSON.parse(leer(horario.rutas.indexOf(ruta))))});
  for (const tipo of ['series','movie']) {
    grupos.push({id:tipo === 'series' ? 'IDs de series' : 'IDs de películas',
      intervalo:Number(process.env.WIKI_MAPPER_UPDATE_INTERVAL_HOURS)*hora || dia,
      archivos:ids.fuentesPar(tipo).map((x:any)=>({nombre:basename(x.cachePath),url:x.url})),
      aplicar:leer=>{ ids.cargarPar(tipo,leer); revisar = true; }});
  }
  const fribb = join(dir,basename(fuentes[2][1]));
  grupos[0].finalizar = () => {
    if (revisar && mapper.isInitialized()) {
      fuentes[2][2](readFileSync(fribb,'utf8'));
      revisar = false;
    }
  };
  return grupos;
}

export const estadoAnime = () => [...(renovador?.estado() ?? []), ...estadoFuentes()];

export async function iniciarMapeosAnime(): Promise<boolean> {
  if (!directorioAnime) return false;
  if (!renovador) {
    renovador = new Renovador(directorioAnime,gruposAnime(directorioAnime));
    void renovador.ejecutar().then(()=>alActivar?.()).catch(()=>{});
    setInterval(()=>{ void renovador!.ejecutar().catch(()=>{}); },60000).unref();
  }
  const tarea = renovador.ejecutar().catch(()=>{});
  const listo = () => estadoAnime().some(x=>x.listo && (x.id === 'Kitsu' || x.id === 'Fribb'));
  if (!listo()) await Promise.race([tarea, new Promise(resolve=>setTimeout(resolve,3000).unref())]);
  return listo();
}

/**
 * kitsu:ID[:EP] → id de IMDb con la numeración de Cinemeta (como aioproxy `_kitsu_to_tt_id`; Nuvio en la
 * TV pide anime por Kitsu, una entrada por temporada). Primero la tabla de stremio-kitsu-anime (temporada y
 * episodio donde empieza cada entrada de Kitsu, la misma que usa Torrentio); si no, Fribb (temporada).
 */
export async function kitsuAImdb(type: string, kitsuId: string, episodio?: number): Promise<string | null> {
  if (!(await iniciarMapeosAnime().catch(() => false))) return null;
  const mapper = require(base + 'addon/lib/id-mapper.js');
  const m = mapper.getKitsuToImdbMapping(kitsuId);
  if (m?.imdb_id) {
    if (type !== 'series' || episodio == null) return m.imdb_id;
    const s = Number.isInteger(m.fromSeason) ? m.fromSeason : 1, e0 = Number.isInteger(m.fromEpisode) && m.fromEpisode > 0 ? m.fromEpisode : 1;
    return `${m.imdb_id}:${s}:${e0 + episodio - 1}`;
  }
  const f = await mapper.resolveImdbSeasonFromKitsu(kitsuId).catch(() => null);
  if (!f?.imdbId) return null;
  return type !== 'series' || episodio == null ? f.imdbId : `${f.imdbId}:${f.seasonNumber ?? 1}:${episodio}`;
}

/**
 * Algunos «especiales» (T0) son en realidad PELÍCULAS (Go-toubun T0E1 = «Las Quintillizas: La película», que en
 * TMDB es la 820067) y las fuentes las tienen como película. Port de aioproxy `_special_movie_imdb`: se busca en
 * TMDB una película con ese título (o el de la serie) y año ±1; si el título dice «película/movie/劇場版» basta el
 * año, si no, el título debe ser igual. Devuelve su tt o null. Caché 7 días.
 */
const cacheEspecial = new Map<string, { t: number; v: string | null }>();
export async function especialComoPelicula(p: PerfilEfectivo, cred: Credenciales, imdb: string, episodio: number): Promise<string | null> {
  const idioma = p.efectivas.idiomaMetadatos, k = `${imdb}:${episodio}:${idioma}`;
  const hit = cacheEspecial.get(k);
  if (hit && Date.now() - hit.t < 7 * 86400e3) return hit.v;
  let v: string | null = null;
  try {
    if (!cred.tmdb) return null;
    // La temporada 0 sale de TMDB (la ficha no trae especiales).
    const cfg = { ...configDePerfil(p, cred), language: idioma };
    const ids = await cargar().resolveAllIds(imdb, 'series', cfg).catch(() => null);
    const t0 = ids?.tmdbId ? await cargar().seasonInfo({ id: String(ids.tmdbId), season_number: 0, language: idioma }, cfg).catch(() => null) : null;
    let ep: { titulo: string; fecha: string; serie: string } | null = null;
    const e0 = (t0?.episodes ?? []).find((x: any) => x.episode_number === episodio);
    if (e0) ep = { titulo: e0.name, fecha: e0.air_date, serie: (await cargar().tvInfo({ id: String(ids.tmdbId) }, cfg).catch(() => null))?.name };
    else { // TMDB a veces no tiene la temporada 0 (Go-toubun): Cinemeta sí (la que usaba aioproxy venía de TVDB).
      const cm = await cargar().cinemeta(imdb, 'series').catch(() => null);
      const v = (cm?.videos ?? []).find((x: any) => x.season === 0 && (x.episode ?? x.number) === episodio);
      if (v) ep = { titulo: v.name || v.title, fecha: v.released || v.firstAired, serie: cm?.name };
    }
    if (ep) {
      const titulo = String(ep.titulo || '').trim();
      const serie = String(ep.serie || '').trim();
      const anio = Number(String(ep.fecha || '').slice(0, 4)) || 0;
      const pelicula = /pel[ií]cula|\bmovie\b|\bfilme?\b|gekijouban|劇場版/i.test(titulo);
      const tmdb = (ruta: string) => fetch(`https://api.themoviedb.org/3${ruta}${ruta.includes('?') ? '&' : '?'}api_key=${cred.tmdb}`, { signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<any>;
      const consultas = [...new Set([titulo, titulo.replace(/[\s:–-]*(la )?pel[ií]cula\b/i, '').trim(), serie].filter(Boolean))];
      const cands: any[] = [];
      for (const q of consultas) cands.push(...((await tmdb(`/search/movie?query=${encodeURIComponent(q)}&language=${idioma}`))?.results ?? []));
      for (const c of cands) {
        const ca = Number(String(c.release_date || '').slice(0, 4)) || 0;
        if (anio && ca && Math.abs(ca - anio) <= 1 && (pelicula || String(c.title || '').toLowerCase() === titulo.toLowerCase())) {
          v = (await tmdb(`/movie/${c.id}/external_ids`))?.imdb_id || null;
          if (v) break;
        }
      }
    }
  } catch { v = null; }
  cacheEspecial.set(k, { t: Date.now(), v });
  if (cacheEspecial.size > 2000) cacheEspecial.delete(cacheEspecial.keys().next().value!);
  return v;
}

export async function idParaStreams(p: PerfilEfectivo, cred: Credenciales, type: string, idCrudo: string): Promise<string> {
  const id = decodeURIComponent(idCrudo);
  const partes = id.split(':');
  if (partes[0] === 'kitsu' && /^\d+$/.test(partes[1] ?? '')) {
    const ep = partes[2] && /^\d+$/.test(partes[2]) ? Number(partes[2]) : undefined;
    return (await kitsuAImdb(type, partes[1], ep).catch(() => null)) ?? id;
  }
  if (partes[0] !== 'tmdb' || !partes[1]) return id;
  const cfg = configDePerfil(p, cred);
  const ids = await cargar().resolveAllIds(`tmdb:${partes[1]}`, type, cfg).catch(() => null);
  const imdb = ids?.imdbId;
  if (!imdb) return id;
  if (type !== 'series' || partes.length < 4) return imdb;
  let [s, e] = [Number(partes[2]), Number(partes[3])];
  const info = await cargar().tvInfo({ id: partes[1] }, cfg).catch(() => null);
  if (info?.seasons) [s, e] = relocalizar(info.seasons, s, e);
  return `${imdb}:${s}:${e}`;
}

/** Cuántos episodios de una temporada ya se estrenaron según TMDB (0 = la temporada no existe; null = no se sabe). */
export function emitidosDe(info: any, temporada: number, hoy: string): number | null {
  if (!Array.isArray(info?.seasons)) return null;
  const t = info.seasons.find((x: any) => x.season_number === temporada);
  if (!t || (t.air_date && t.air_date > hoy)) return 0;
  const u = info.last_episode_to_air;
  return u?.season_number === temporada ? Math.min(u.episode_number, t.episode_count ?? u.episode_number)
    : u && temporada > u.season_number ? 0 : t.episode_count ?? null;
}
export async function episodiosEmitidos(p: PerfilEfectivo, cred: Credenciales, id: string, temporada: number): Promise<number | null> {
  const info = await cargar().tvInfo({ id: id.replace(/^tmdb:/, '') }, configDePerfil(p, cred)).catch(() => null);
  return emitidosDe(info, temporada, new Date().toISOString().slice(0, 10));
}

/**
 * Mismo episodio en las otras numeraciones (TMDB ↔ IMDb/Cinemeta), para pedir a los addons con
 * ambas. Reutiliza Cinemeta (caché 24 h) y las temporadas de TMDB de AIOMetadata (en inglés, para
 * comparar títulos con Cinemeta). [] si no hay diferencia o faltan datos.
 */
export async function equivalentesEpisodio(p: PerfilEfectivo, cred: Credenciales, imdb: string, s: number, e: number): Promise<Equivalencias> {
  const nada: Equivalencias = { pares: [], temporadaPacks: null };
  if (!/^tt\d+$/.test(imdb) || !cred.tmdb) return nada;
  const m = cargar();
  const cfg = { ...configDePerfil(p, cred), language: 'en-US' };
  const ids = await m.resolveAllIds(imdb, 'series', cfg).catch(() => null);
  if (!ids?.tmdbId) return nada;
  const [meta, info] = await Promise.all([m.cinemeta(imdb, 'series').catch(() => null), m.tvInfo({ id: String(ids.tmdbId) }, cfg).catch(() => null)]);
  const cinemeta: EpisodioRef[] = (meta?.videos ?? [])
    .filter((v: any) => Number.isInteger(v.season) && Number.isInteger(v.episode ?? v.number))
    .map((v: any) => ({ s: v.season, e: v.episode ?? v.number, fecha: (v.released || v.firstAired || '').slice(0, 10), titulo: v.name || v.title }));
  const tmdbConteo = (info?.seasons ?? []).map((t: any) => ({ s: t.season_number, n: t.episode_count ?? 0 }));
  if (!cinemeta.length || !tmdbConteo.length) return nada;
  return equivalencias(s, e, {
    cinemeta, tmdbConteo,
    tmdbTemporada: async (n) => {
      const d = await m.seasonInfo({ id: String(ids.tmdbId), season_number: n, language: 'en-US' }, cfg).catch(() => null);
      return d?.episodes?.map((x: any) => ({ s: n, e: x.episode_number, fecha: x.air_date || '', titulo: x.name })) ?? null;
    },
  });
}

/**
 * Episodio que sigue a s:e según Cinemeta (caché 24 h), también al cambiar de temporada. null si no hay
 * o si sale en más de `holguraDias` (TMDB/Cinemeta a veces van corridos una semana en anime: aioproxy usaba 8).
 */
export async function siguienteEpisodio(imdb: string, s: number, e: number, holguraDias = 8): Promise<{ s: number; e: number } | null> {
  if (!/^tt\d+$/.test(imdb)) return null;
  const meta = await cargar().cinemeta(imdb, 'series').catch(() => null);
  const eps = (meta?.videos ?? [])
    .map((v: any) => ({ s: v.season, e: v.episode ?? v.number, fecha: String(v.released || v.firstAired || '').slice(0, 10) }))
    .filter((v: any) => Number.isInteger(v.s) && v.s > 0 && Number.isInteger(v.e))
    .sort((a: any, b: any) => a.s - b.s || a.e - b.e);
  const sig = eps.find((v: any) => v.s > s || (v.s === s && v.e > e));
  if (!sig?.fecha) return null;
  return Date.parse(sig.fecha) - Date.now() <= holguraDias * 864e5 ? { s: sig.s, e: sig.e } : null;
}

/** Tiempo desde el estreno del episodio o película según Cinemeta (caché 24 h), o null si no hay fecha. */
export async function edadEstreno(type: string, id: string): Promise<number | null> {
  const [imdb, s, e] = id.split(':');
  if (!/^tt\d+$/.test(imdb)) return null;
  const meta = await cargar().cinemeta(imdb, type).catch(() => null);
  const v = type === 'series' ? (meta?.videos ?? []).find((x: any) => x.season === Number(s) && (x.episode ?? x.number) === Number(e)) : meta;
  const t = Date.parse(String(v?.released || v?.firstAired || ''));
  return Number.isFinite(t) ? Date.now() - t : null;
}

/** Título en el idioma del perfil (para el texto de las versiones). Caché 7 días. */
const titulos = new Map<string, { t: number; v: string | null }>();
export async function tituloLocal(p: PerfilEfectivo, cred: Credenciales, type: string, id: string): Promise<string | null> {
  const base_ = id.split(':')[0] === 'tmdb' ? `tmdb:${id.split(':')[1]}` : id.split(':')[0];
  const k = `${p.efectivas.idiomaMetadatos}|${type}|${base_}`;
  const hit = titulos.get(k);
  if (hit && Date.now() - hit.t < 7 * 86400e3) return hit.v;
  const cfg = configDePerfil(p, cred);
  const ids = base_.startsWith('tmdb:') ? { tmdbId: base_.slice(5) } : await cargar().resolveAllIds(base_, type, cfg).catch(() => null);
  if (!ids?.tmdbId) return null;
  const info = await recursosArte(p, cred).detalle(type === 'series' ? 'tv' : 'movie', String(ids.tmdbId)).catch(() => null);
  const v = (type === 'series' ? info?.name : info?.title) || null;
  titulos.set(k, { t: Date.now(), v });
  if (titulos.size > 5000) titulos.delete(titulos.keys().next().value!);
  return v;
}

/** Id de TMDB y títulos (idioma del perfil, inglés y original) de un id de Nuvio; para que la auto-limpieza
 *  de qBittorrent reconozca lo que se está viendo por el nombre del torrent. */
export async function titulosDe(p: PerfilEfectivo, cred: Credenciales, type: string, id: string): Promise<{ tmdbId: number | null; titulos: string[]; anio?: number; anime?: boolean }> {
  const base_ = id.split(':')[0] === 'tmdb' ? `tmdb:${id.split(':')[1]}` : id.split(':')[0];
  const ids = base_.startsWith('tmdb:') ? { tmdbId: base_.slice(5) } : await cargar().resolveAllIds(base_, type, configDePerfil(p, cred)).catch(() => null);
  if (!ids?.tmdbId) return { tmdbId: null, titulos: [] };
  const tipo = type === 'series' ? 'tv' : 'movie';
  const en = { ...p, efectivas: { ...p.efectivas, idiomaMetadatos: 'en-US' } } as PerfilEfectivo;
  const [a, b] = await Promise.all([recursosArte(p, cred).detalle(tipo, String(ids.tmdbId)).catch(() => null), recursosArte(en, cred).detalle(tipo, String(ids.tmdbId)).catch(() => null)]);
  const titulos = [a?.name ?? a?.title, b?.name ?? b?.title, a?.original_name ?? a?.original_title].filter((x): x is string => !!x);
  const anio = Number(String(b?.release_date ?? b?.first_air_date ?? a?.release_date ?? a?.first_air_date ?? '').slice(0, 4)) || undefined;
  return { tmdbId: Number(ids.tmdbId) || null, titulos: [...new Set(titulos)], anio, anime: [a, b].some((x: any) => x?.original_language === 'ja' && x.genres?.some((g: any) => g.id === 16)) };
}

/** Nombres japoneses en letras latinas (romaji), los que usan los sitios de anime; primero sin signos de vocal larga. */
export function romajiDe(info: any): string[] {
  const lista: any[] = info?.alternative_titles?.results ?? info?.alternative_titles?.titles ?? [];
  const latino = (t: string) => /[a-z]/i.test(t) && !/[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(t);
  const orden = (x: any) => (/romaji|romani[sz]/i.test(x.type ?? '') ? 0 : x.type ? 2 : 1) + (/[āēīōū]/i.test(x.title) ? 0.5 : 0);
  const jp = lista.filter((x) => x?.iso_3166_1 === 'JP' && latino(String(x.title ?? ''))).sort((x, y) => orden(x) - orden(y));
  return [...new Set(jp.map((x) => String(x.title).trim()))].slice(0, 2);
}
export async function titulosRomaji(p: PerfilEfectivo, cred: Credenciales, type: string, tmdbId: number): Promise<string[]> {
  const tmdb = require(base + 'addon/lib/getTmdb.ts');
  return romajiDe(await (type === 'movie' ? tmdb.movieInfo : tmdb.tvInfo)({ id: tmdbId, append_to_response: 'alternative_titles' }, configDePerfil(p, cred)).catch(() => null));
}

/** Película que sigue solo en cines: estreno en cines (TMDB tipo 2/3) hace menos de 120 días y ninguna salida digital,
 *  física ni de TV (4/5/6) ya cumplida en ningún país. Lo que aparezca entonces es grabación de cine o falso. Caché 12 h. */
const cacheCines = new Map<string, { t: number; v: boolean }>();
export async function enCines(p: PerfilEfectivo, cred: Credenciales, id: string): Promise<boolean> {
  const base_ = id.startsWith('tmdb:') ? `tmdb:${id.split(':')[1]}` : id.split(':')[0];
  const hit = cacheCines.get(base_);
  if (hit && Date.now() - hit.t < 12 * 3600e3) return hit.v;
  const ids = base_.startsWith('tmdb:') ? { tmdbId: base_.slice(5) } : await cargar().resolveAllIds(base_, 'movie', configDePerfil(p, cred)).catch(() => null);
  let v = false;
  if (ids?.tmdbId && cred.tmdb) {
    const d: any = await fetch(`https://api.themoviedb.org/3/movie/${ids.tmdbId}/release_dates?api_key=${cred.tmdb}`, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!d) return false;   // sin datos no se esconde nada (y no se guarda)
    const ahora = Date.now(), fechas = (d.results ?? []).flatMap((r: any) => r.release_dates ?? []);
    const ya = (t: number[]) => fechas.filter((x: any) => t.includes(x.type)).map((x: any) => Date.parse(x.release_date)).filter((x: number) => x <= ahora);
    const cines = ya([2, 3]);
    v = cines.length > 0 && ahora - Math.min(...cines) < 120 * 86400e3 && ya([4, 5, 6]).length === 0;
  }
  cacheCines.set(base_, { t: Date.now(), v });
  if (cacheCines.size > 2000) cacheCines.delete(cacheCines.keys().next().value!);
  return v;
}

/** Etiquetas de torrent de las plataformas que tienen el título en la región (Disney+ → DSNP). Caché 3 días; [] si no se sabe. */
const cachePlataformas = new Map<string, { t: number; v: string[] }>();
export async function plataformasDe(p: PerfilEfectivo, cred: Credenciales, type: string, id: string): Promise<string[]> {
  const base_ = id.startsWith('tmdb:') ? `tmdb:${id.split(':')[1]}` : id.split(':')[0], region = regionActual(), clave = `${type}|${base_}|${region}`;
  const hit = cachePlataformas.get(clave);
  if (hit && Date.now() - hit.t < 3 * 86400e3) return hit.v;
  const ids = base_.startsWith('tmdb:') ? { tmdbId: base_.slice(5) } : await cargar().resolveAllIds(base_, type, configDePerfil(p, cred)).catch(() => null);
  if (!ids?.tmdbId || !cred.tmdb) return [];
  const d: any = await fetch(`https://api.themoviedb.org/3/${type === 'series' ? 'tv' : 'movie'}/${ids.tmdbId}/watch/providers?api_key=${cred.tmdb}`, { signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d) return [];
  const v = etiquetasDePlataformas(plataformasEnRegion(d, region));
  cachePlataformas.set(clave, { t: Date.now(), v });
  if (cachePlataformas.size > 2000) cachePlataformas.delete(cachePlataformas.keys().next().value!);
  return v;
}

/** Borra de la caché del motor la ficha de un título (tmdb:N o tt…), con su almacén frío, como «clear-by-id» de
 *  AIOMetadata: así un tráiler nuevo sale en la próxima apertura. Devuelve cuántas entradas borró. */
export async function olvidarFicha(id: string): Promise<number> {
  const redis = require(base + 'addon/lib/redisClient.ts');
  const Dashboard = require(base + 'addon/lib/dashboardApi.js');
  const r = await new Dashboard(redis?.default ?? redis, null, {}, null, null).clearCacheByToken(id, { includeColdStore: true });
  return Number(r?.deletedCount ?? 0);   // incluye el almacén frío
}

/** Anime: el póster lleva el logo en inglés, igual que el nombre. Si no hay en inglés, el que haya. */
export function logosDeAnime<T>(d: T): T {
  const x = d as any;
  if (!x?.images?.logos) return d;
  const logos = require(base + 'addon/utils/parseProps.js').logosDeAnime(x.images.logos, x.original_language, x.genres);
  return { ...x, images: { ...x.images, logos } };
}

/** Arte usa la caché y las credenciales del mismo cliente que las fichas. */
export function recursosArte(p:PerfilEfectivo, cred:Credenciales) {
  const tmdb = require(base + 'addon/lib/getTmdb.ts');
  const cfg = configDePerfil(p,cred);
  return {
    async detalle(tipo:'movie'|'tv', id:string) {
      const info = tipo==='movie' ? tmdb.movieInfo : tmdb.tvInfo;
      const idioma=p.efectivas.idiomaMetadatos;
      return logosDeAnime(await info({id,language:idioma,append_to_response:'images',
        include_image_language:[...new Set([idioma.split('-')[0],'es','en','null'])].join(',')},cfg));
    },
    async tendencias(tipo:'movie'|'tv'): Promise<number[]> {
      const paginas = await Promise.all([1,2].map(page=>tmdb.trending({media_type:tipo,time_window:'day',page},cfg)));
      return paginas.flatMap(r=>r.results.map((item:{id:number})=>item.id)).slice(0,25);
    },
  };
}

export { importarAIOMetadata, catalogosDerivados, type ResultadoImportar, type CatalogoAIO } from './importar.js';
