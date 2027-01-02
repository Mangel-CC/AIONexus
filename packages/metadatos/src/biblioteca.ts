/**
 * Biblioteca general de catálogos: definiciones en el formato que entiende el motor de fichas incluido
 * (id, type, name, source, showInHome, cacheTTL, enableRatingPosters, metadata…). Se guarda en la credencial
 * general `catalogos-biblioteca`; cada perfil elige de aquí cuáles ve y en qué orden.
 */
export type TipoCat = 'movie' | 'series' | 'anime' | 'all' | 'tv';
export interface DefCatalogo {
  id: string; type: TipoCat; name: string; source: string; enabled?: boolean; showInHome?: boolean;
  cacheTTL?: number; enableRatingPosters?: boolean; metadata?: Record<string, any>; [k: string]: unknown;
}

export function leerBiblioteca(dato?: string | null): DefCatalogo[] {
  if (!dato) return [];
  try { const j = JSON.parse(dato); return Array.isArray(j) ? j.filter((d) => d && typeof d.id === 'string' && typeof d.type === 'string') : []; }
  catch { return []; }
}
export const claveDef = (d: { type: string; id: string }) => `${d.type}:${d.id}`;

/** Une la biblioteca general con las definiciones importadas de un perfil (gana la de la biblioteca). */
export function unirDefs(biblioteca: DefCatalogo[], importadas: DefCatalogo[] = []): DefCatalogo[] {
  const ya = new Set(biblioteca.map(claveDef));
  return [...biblioteca, ...importadas.filter((d) => !ya.has(claveDef(d)))];
}

// ── Datos para los formularios ──────────────────────────────────────────────
export const GENEROS_TMDB: Record<'movie' | 'series', [number, string][]> = {
  movie: [[28, 'Acción'], [12, 'Aventura'], [16, 'Animación'], [35, 'Comedia'], [80, 'Crimen'], [99, 'Documental'], [18, 'Drama'], [10751, 'Familia'], [14, 'Fantasía'], [36, 'Historia'], [27, 'Terror'], [10402, 'Música'], [9648, 'Misterio'], [10749, 'Romance'], [878, 'Ciencia ficción'], [53, 'Suspenso'], [10752, 'Bélica'], [37, 'Western']],
  series: [[10759, 'Acción y aventura'], [16, 'Animación'], [35, 'Comedia'], [80, 'Crimen'], [99, 'Documental'], [18, 'Drama'], [10751, 'Familia'], [10762, 'Infantil'], [9648, 'Misterio'], [10763, 'Noticias'], [10764, 'Reality'], [10765, 'Ciencia ficción y fantasía'], [10766, 'Telenovela'], [10767, 'Entrevistas'], [10768, 'Bélica y política'], [37, 'Western']],
};
/** Plataformas por región (ids de proveedor de TMDB). */
export const PLATAFORMAS_TMDB: [string, string][] = [['8', 'Netflix'], ['119', 'Prime Video'], ['337', 'Disney+'], ['1899', 'HBO Max'], ['350', 'Apple TV+'], ['531', 'Paramount+'], ['283', 'Crunchyroll'], ['457', 'ViX'], ['167', 'Claro video'], ['11', 'MUBI']];
export const ORDENES: [string, string][] = [['popularity', 'Más populares'], ['fecha', 'Más recientes'], ['vote_average', 'Mejor calificadas'], ['vote_count', 'Más votadas']];
export const PERIODOS: [string, string][] = [['', 'Cualquier fecha'], ['last_30_days', 'Último mes'], ['last_90_days', 'Últimos 3 meses'], ['last_year', 'Último año'], ['last_5_years', 'Últimos 5 años'], ['last_10_years', 'Últimos 10 años'], ['anios', 'Entre años…']];
export const IDIOMAS_ORIGINALES: [string, string][] = [['', 'Cualquiera'], ['es', 'Español'], ['en', 'Inglés'], ['ja', 'Japonés'], ['ko', 'Coreano'], ['fr', 'Francés'], ['it', 'Italiano'], ['pt', 'Portugués'], ['de', 'Alemán'], ['hi', 'Hindi'], ['zh', 'Chino'], ['tr', 'Turco']];
export const PAISES_ORIGEN: [string, string][] = [['', 'Cualquiera'], ['MX', 'México'], ['US', 'Estados Unidos'], ['ES', 'España'], ['AR', 'Argentina'], ['CO', 'Colombia'], ['KR', 'Corea del Sur'], ['JP', 'Japón'], ['GB', 'Reino Unido'], ['IN', 'India'], ['TR', 'Turquía']];
export const TOP_PLATAFORMAS: [string, string][] = [['netflix', 'Netflix'], ['disney', 'Disney+'], ['hbo-max', 'HBO Max'], ['amazon-prime', 'Prime Video'], ['apple-tv', 'Apple TV+'], ['paramount', 'Paramount+']];
export const TOP_PAISES: [string, string][] = [['mexico', 'México'], ['world', 'Todo el mundo'], ['united-states', 'Estados Unidos'], ['spain', 'España'], ['argentina', 'Argentina'], ['colombia', 'Colombia']];

/** Catálogos fijos del motor que se pueden agregar tal cual. */
// Se agregan desde Biblioteca → Nuevo catálogo. Nunca forman parte de la migración automática.
export const COLECCIONES = 'search.tvdb.collections.search';
export const CALENDARIO = 'calendar-videos';
export const OPCIONALES: DefCatalogo[] = [
  { id: 'people_search.people_search_movie', type: 'movie', name: 'Películas por persona', source: 'search', enabled: false },
  { id: 'people_search.people_search_series', type: 'series', name: 'Series por persona', source: 'search', enabled: false },
  { id: COLECCIONES, type: 'all', name: 'Buscar colecciones (requiere clave de TVDB)', source: 'search', enabled: false },
  { id: CALENDARIO, type: 'series', name: 'Calendario de episodios (Stremio)', source: 'calendar', enabled: false },
];

/** Anime con el audio principal del perfil, según la fuente de audio de la instalación (ver latino.ts). */
export const ANIME_DOBLADO = 'audio.anime';

export const ANIME_NUEVO = 'anime.latest';

/** Para el carrusel «Destacado» de la app: solo títulos con imagen horizontal, logo y sinopsis. */
export const DESTACADOS = 'aionexus.destacados';
export const destacables = (metas: any[]) => {
  const vistos = new Set<string>();
  return metas.filter((m) => m?.id && m.background && m.background !== m.poster && m.logo && m.description && !vistos.has(m.id) && vistos.add(m.id)).slice(0, 20);
};

export const PREDEFINIDOS: DefCatalogo[] = [
  { id: ANIME_NUEVO, type: 'series', name: 'Anime con episodio nuevo', source: 'anime', enabled: false },
  { id: ANIME_DOBLADO, type: 'series', name: 'Anime doblado', source: 'audio', enabled: false },
  { id: DESTACADOS, type: 'movie', name: 'Destacados · Películas', source: 'tmdb', enabled: false },
  { id: DESTACADOS, type: 'series', name: 'Destacados · Series', source: 'tmdb', enabled: false },
  ...OPCIONALES,
  ...(['movie', 'series'] as const).flatMap((t) => [
    { id: 'tmdb.trending', type: t, name: t === 'movie' ? 'Tendencias en películas' : 'Tendencias en series', source: 'tmdb' },
    { id: 'tmdb.top', type: t, name: t === 'movie' ? 'Películas populares' : 'Series populares', source: 'tmdb' },
    { id: 'tmdb.top_rated', type: t, name: t === 'movie' ? 'Películas mejor calificadas' : 'Series mejor calificadas', source: 'tmdb' },
    { id: 'tmdb.year', type: t, name: t === 'movie' ? 'Películas por año' : 'Series por año', source: 'tmdb' },
    { id: 'tmdb.language', type: t, name: t === 'movie' ? 'Películas por idioma' : 'Series por idioma', source: 'tmdb' },
  ] as DefCatalogo[]),
  { id: 'tmdb.airing_today', type: 'series', name: 'Al aire hoy', source: 'tmdb' },
  { id: 'tmdb.trending_anime', type: 'anime', name: 'Tendencias en anime', source: 'tmdb' },
  { id: 'tvmaze.schedule', type: 'series', name: 'Programación del día', source: 'tvmaze' },
  { id: 'tvdb.genres', type: 'movie', name: 'Géneros (TVDB)', source: 'tvdb' },
  { id: 'tvdb.trending', type: 'movie', name: 'Tendencias (TVDB)', source: 'tvdb' },
  { id: 'tvdb.collections', type: 'movie', name: 'Colecciones (TVDB)', source: 'tvdb' },
  ...([['airing', 'Anime en emisión'], ['seasons', 'Temporada actual'], ['upcoming', 'Próxima temporada'], ['schedule', 'Calendario de anime'], ['genres', 'Géneros de anime'], ['studios', 'Anime por estudio'], ['top_anime', 'Top anime'], ['most_favorites', 'Anime más favorito'], ['season_top', 'Top de la semana'], ['80sDecade', 'Lo mejor de los 80'], ['90sDecade', 'Lo mejor de los 90'], ['00sDecade', 'Lo mejor de los 2000'], ['10sDecade', 'Lo mejor de los 2010'], ['20sDecade', 'Lo mejor de los 2020']] as const)
    .map(([k, n]) => ({ id: `mal.${k}`, type: 'anime' as const, name: n, source: 'mal' })),
  { id: 'mdblist.recommended.recommended', type: 'all', name: 'Recomendado (MDBList)', source: 'mdblist', cacheTTL: 86400 },
  // Personales de Trakt: solo dan algo en los perfiles con su cuenta de Trakt conectada (Perfil → Cuentas).
  { id: 'trakt.upnext', type: 'series', name: 'Siguiente episodio (Trakt)', source: 'trakt', cacheTTL: 1800 },
  { id: 'trakt.calendar', type: 'series', name: 'Mis estrenos de la semana (Trakt)', source: 'trakt', cacheTTL: 3600 },
  { id: 'trakt.watchlist.movies', type: 'movie', name: 'Mi lista: películas (Trakt)', source: 'trakt', cacheTTL: 1800 },
  { id: 'trakt.watchlist.series', type: 'series', name: 'Mi lista: series (Trakt)', source: 'trakt', cacheTTL: 1800 },
  { id: 'trakt.recommendations.movies', type: 'movie', name: 'Películas recomendadas (Trakt)', source: 'trakt', cacheTTL: 21600 },
  { id: 'trakt.recommendations.shows', type: 'series', name: 'Series recomendadas (Trakt)', source: 'trakt', cacheTTL: 21600 },
  { id: 'trakt.favorites.movies', type: 'movie', name: 'Películas favoritas (Trakt)', source: 'trakt', cacheTTL: 3600 },
  { id: 'trakt.favorites.shows', type: 'series', name: 'Series favoritas (Trakt)', source: 'trakt', cacheTTL: 3600 },
  // Especiales: los arma el motor (ver esEspecial en index.ts).
  { id: 'nuvio.recommended', type: 'all', name: 'Recomendado para ti', source: 'nuvio', showInHome: true },
  { id: 'nuvio.recommended.anime', type: 'all', name: 'Anime recomendado para ti', source: 'nuvio', showInHome: true },
  { id: 'seasonal.halloween', type: 'movie', name: 'Especial de Halloween', source: 'seasonal', showInHome: true },
  { id: 'seasonal.christmas', type: 'movie', name: 'Especial de Navidad', source: 'seasonal', showInHome: true },
  { id: 'seasonal.valentines', type: 'movie', name: 'Especial de San Valentín', source: 'seasonal', showInHome: true },
  { id: 'seasonal.summer', type: 'movie', name: 'Especial de verano', source: 'seasonal', showInHome: true },
  { id: 'aiom.similar', type: 'movie', name: 'Películas similares', source: 'similar' },
  { id: 'aiom.similar', type: 'series', name: 'Series similares', source: 'similar' },
  { id: 'search.anime_series', type: 'anime', name: 'Buscar anime (series)', source: 'search' },
  { id: 'search.anime_movie', type: 'anime', name: 'Buscar anime (películas)', source: 'search' },
  { id: 'gemini.search', type: 'all', name: 'Búsqueda con IA', source: 'search' },
];

// ── Descubrir de TMDB ───────────────────────────────────────────────────────
export interface FormDescubrir {
  tipo: 'movie' | 'series'; generos: number[]; sinGeneros: number[]; periodo: string; desde?: number; hasta?: number;
  soloEstrenadas: boolean; idioma: string; pais: string; plataforma: string; orden: string; calificacion?: number; votos?: number;
}
const TOKEN = '__tmdb_date__';
const fechas = (t: 'movie' | 'series') => (t === 'movie' ? 'primary_release_date' : 'first_air_date');
/** Claves que el formulario controla; el resto de params (si venían importados) se conserva al editar. */
const CONTROLADAS = ['sort_by', 'with_genres', 'without_genres', 'with_original_language', 'with_origin_country', 'watch_region', 'with_watch_providers', 'with_watch_monetization_types', 'vote_average.gte', 'vote_count.gte', 'primary_release_date.gte', 'primary_release_date.lte', 'first_air_date.gte', 'first_air_date.lte'];

/** País para saber en qué plataformas está un título: el que diga la instalación o el del idioma de las fichas. */
let region = () => process.env.AIONEXUS_REGION || 'US';
export const paisTop = () => new Map([['MX', 'mexico'], ['US', 'united-states'], ['ES', 'spain'], ['AR', 'argentina'], ['CO', 'colombia']]).get(region()) ?? 'world';
export const regionActual = () => region();
export const ponerRegion = (f: () => string | undefined) => { region = () => process.env.AIONEXUS_REGION || f() || 'US'; };

export function paramsDescubrir(f: FormDescubrir, previos: Record<string, any> = {}): Record<string, any> {
  const p: Record<string, any> = Object.fromEntries(Object.entries(previos).filter(([k]) => !CONTROLADAS.includes(k)));
  p.include_adult ??= false;
  const campo = fechas(f.tipo);
  p.sort_by = `${f.orden === 'fecha' ? campo : (f.orden || 'popularity')}.desc`;
  if (f.generos.length) p.with_genres = f.generos.join(',');
  if (f.sinGeneros.length) p.without_genres = f.sinGeneros.join(',');
  if (f.idioma) p.with_original_language = f.idioma;
  if (f.pais) p.with_origin_country = f.pais;
  if (f.plataforma) { p.watch_region = region(); p.with_watch_providers = f.plataforma; p.with_watch_monetization_types = 'flatrate|free|ads|rent|buy'; }
  if (f.calificacion) p['vote_average.gte'] = f.calificacion;
  if (f.votos) p['vote_count.gte'] = f.votos;
  if (f.periodo === 'anios') {
    if (f.desde) p[`${campo}.gte`] = `${f.desde}-01-01`;
    if (f.hasta) p[`${campo}.lte`] = `${f.hasta}-12-31`;
  } else if (f.periodo) p[`${campo}.gte`] = `${TOKEN}:${f.periodo}:from`;
  if (f.soloEstrenadas && !p[`${campo}.lte`]) p[`${campo}.lte`] = `${TOKEN}:today:to`;
  return p;
}

/** Lee los params guardados de vuelta al formulario (para editar). */
export function formDescubrir(tipo: 'movie' | 'series', p: Record<string, any> = {}): FormDescubrir {
  const campo = fechas(tipo);
  const lista = (v: unknown) => String(v ?? '').split(/[,|]/).map(Number).filter((n) => n > 0);
  const gte = String(p[`${campo}.gte`] ?? ''), lte = String(p[`${campo}.lte`] ?? '');
  const tok = gte.match(/^__tmdb_date__:([a-z0-9_]+):from$/)?.[1];
  const anio = (s: string) => (/^\d{4}/.test(s) ? Number(s.slice(0, 4)) : undefined);
  const orden = String(p.sort_by ?? 'popularity.desc').replace(/\.(desc|asc)$/, '');
  return {
    tipo, generos: lista(p.with_genres), sinGeneros: lista(p.without_genres),
    periodo: tok === 'last_3_months' ? 'last_90_days' : tok ?? (anio(gte) || anio(lte) ? 'anios' : ''),
    desde: anio(gte), hasta: /^__/.test(lte) ? undefined : anio(lte), soloEstrenadas: lte.startsWith(TOKEN),
    idioma: String(p.with_original_language ?? ''), pais: String(p.with_origin_country ?? ''), plataforma: String(p.with_watch_providers ?? '').split(/[,|]/)[0] ?? '',
    orden: orden === campo ? 'fecha' : orden, calificacion: Number(p['vote_average.gte']) || undefined, votos: Number(p['vote_count.gte']) || undefined,
  };
}

const sufijo = () => Math.random().toString(36).slice(2, 10);
const slug = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'catalogo';

export function nuevoDescubrir(nombre: string, f: FormDescubrir): DefCatalogo {
  return { id: `tmdb.discover.${f.tipo}.${slug(nombre)}.${sufijo()}`, type: f.tipo, name: nombre, source: 'tmdb', enabled: true, showInHome: false, cacheTTL: 43200, enableRatingPosters: true,
    metadata: { discover: { version: 2, source: 'tmdb', mediaType: f.tipo, params: paramsDescubrir(f) } } };
}
export function nuevaListaMdblist(nombre: string, tipo: TipoCat, lista: { id: number | string; url: string; items?: number; autor?: string }): DefCatalogo {
  return { id: `mdblist.${lista.id}`, type: tipo, name: nombre, source: 'mdblist', enabled: true, showInHome: false, cacheTTL: 86400, enableRatingPosters: true,
    sort: 'default', order: 'asc', genreSelection: 'standard', displayType: tipo,
    metadata: { url: lista.url, ...(lista.items ? { itemCount: String(lista.items) } : {}), ...(lista.autor ? { author: lista.autor } : {}), mediatype: tipo === 'series' ? 'show' : 'movie' } };
}
export function nuevoTop(nombre: string, plataforma: string, pais: string, tipo: 'movie' | 'series'): DefCatalogo {
  return { id: `flixpatrol.${plataforma}.world.${tipo}`, type: tipo, name: nombre, source: 'flixpatrol', enabled: true, showInHome: false, enableRatingPosters: true, displayType: tipo, metadata: { countrySlug: pais } };
}
/** Enlace público de una lista de MDBList → usuario y nombre de la lista. */
export function partesMdblist(url: string): { usuario: string; lista: string } | null {
  const m = url.trim().match(/^https?:\/\/(?:www\.)?mdblist\.com\/lists\/([^/?#]+)\/([^/?#]+)/i);
  return m ? { usuario: decodeURIComponent(m[1]), lista: decodeURIComponent(m[2]) } : null;
}

/** Tipo de catálogo legible para la lista. */
export function claseDe(d: DefCatalogo): string {
  if (d.id.startsWith('tmdb.discover.')) return 'Descubrir de TMDB';
  if (d.id.startsWith('flixpatrol.')) return `Top 10 · ${TOP_PAISES.find(([k]) => k === d.metadata?.countrySlug)?.[1] ?? d.metadata?.countrySlug ?? ''}`;
  if (/^mdblist\.\d+$/.test(d.id)) return 'Lista de MDBList';
  if (d.id.startsWith('streaming.')) return 'Plataforma';
  return ({ tmdb: 'TMDB', mal: 'MyAnimeList', tvdb: 'TVDB', tvmaze: 'TVmaze', audio: 'Por audio', mdblist: 'MDBList', anilist: 'AniList', trakt: 'Trakt', simkl: 'Simkl', nuvio: 'Recomendaciones de Nuvio', seasonal: 'Temporada (sale solo en sus fechas)', similar: '«Más como esto» en cada ficha', search: 'Búsqueda', calendar: 'Calendario de episodios (Stremio)', addon: 'Addon' } as Record<string, string>)[d.source] ?? d.source;
}

/** Catálogo de un addon general como definición de la biblioteca (lo atiende el addon, no el motor de fichas). */
export function defDeAddon(c: { addon: string; catalogo: string; type: string; name: string; extra?: any[] }, enInicio = true): DefCatalogo | null {
  if (!['movie', 'series', 'anime', 'tv'].includes(c.type)) return null;   // tv: canales en vivo (TV México)
  return { id: `ax.${c.addon.replace(/^custom:/, '')}.${c.catalogo}`, type: c.type as TipoCat, name: c.name, source: 'addon', enabled: true, showInHome: enInicio,
    metadata: { addon: c.addon, catalogo: c.catalogo, ...(c.extra?.length ? { extra: c.extra } : {}) } };
}
export const esDeAddon = (d: { source?: string; id: string }) => d.source === 'addon' || d.id.startsWith('ax.');
/** Extra para el manifiesto: «solo en Descubrir» = un género obligatorio (así Nuvio no lo pone en inicio). */
export function extraDeAddon(d: DefCatalogo): any[] {
  const propio = (d.metadata?.extra ?? []) as any[];
  const resto = propio.filter((e) => e?.name !== 'skip' && e?.name !== 'genre');
  const genero = propio.find((e) => e?.name === 'genre');
  if (d.showInHome) return [...resto, ...(genero ? [{ ...genero, isRequired: false }] : []), { name: 'skip' }];
  return [...resto, { name: 'skip' }, { name: 'genre', options: genero?.options?.length ? genero.options : ['Todo'], isRequired: true }];
}
