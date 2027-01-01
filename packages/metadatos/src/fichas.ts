/**
 * Ajustes de fichas editables en el panel (por perfil, heredan del perfil base clave por clave). Cada campo sabe leer
 * y escribir su valor en la configuración del motor de fichas; el perfil guarda solo lo que cambia.
 */
export type ValorFicha = string | boolean;
export interface CampoFicha {
  clave: string; grupo: string; etiqueta: string; ayuda?: string;
  opciones?: [string, string][];   // sin opciones = sí/no
  leer: (c: any) => ValorFicha | undefined;
  poner: (c: any, v: ValorFicha) => void;
  defecto: ValorFicha;
}
const sub = (c: any, k: string) => (c[k] ??= {});
const PROV_PELI: [string, string][] = [['tmdb', 'TMDB'], ['tvdb', 'TVDB'], ['imdb', 'IMDb']];
const PROV_SERIE: [string, string][] = [['tmdb', 'TMDB'], ['tvdb', 'TVDB'], ['imdb', 'IMDb'], ['tvmaze', 'TVmaze']];
const PROV_ANIME: [string, string][] = [['kitsu', 'Kitsu'], ['mal', 'MyAnimeList'], ['tvdb', 'TVDB'], ['tmdb', 'TMDB'], ['imdb', 'IMDb']];
const ARTE: [string, string][] = [['meta', 'El mismo de la ficha'], ['tmdb', 'TMDB'], ['tvdb', 'TVDB'], ['fanart', 'Fanart.tv'], ['imdb', 'IMDb']];
const TIPOS: [string, string][] = [['movie', 'películas'], ['series', 'series'], ['anime', 'anime']];
const PIEZAS: [string, string][] = [['poster', 'Póster'], ['background', 'Fondo'], ['logo', 'Logo']];

export const CAMPOS_FICHAS: CampoFicha[] = [
  ...TIPOS.map(([t, n]) => ({
    clave: `prov.${t}`, grupo: 'De dónde salen las fichas', etiqueta: `Fichas de ${n}`,
    opciones: t === 'movie' ? PROV_PELI : t === 'series' ? PROV_SERIE : PROV_ANIME,
    ayuda: t === 'series' ? 'TVDB e IMDb ordenan mejor las temporadas; TVDB necesita su llave.' : undefined,
    leer: (c: any) => c.providers?.[t], poner: (c: any, v: ValorFicha) => { sub(c, 'providers')[t] = v; }, defecto: t === 'anime' ? 'kitsu' : 'tmdb',
  })),
  ...TIPOS.flatMap(([t, n]) => PIEZAS.map(([pz, pn]) => ({
    clave: `arte.${t}.${pz}`, grupo: `Arte de ${n}`, etiqueta: pn, opciones: ARTE,
    leer: (c: any) => { const a = c.artProviders?.[t]; return typeof a === 'string' ? a : a?.[pz]; },
    poner: (c: any, v: ValorFicha) => { const ap = sub(c, 'artProviders'); if (typeof ap[t] !== 'object' || !ap[t]) ap[t] = {}; ap[t][pz] = v; }, defecto: 'meta',
  }))),
  { clave: 'arteIngles', grupo: 'Arte', etiqueta: 'Arte solo en inglés', ayuda: 'Si no, se prefiere el del idioma de las fichas.', leer: (c) => c.artProviders?.englishArtOnly, poner: (c, v) => { sub(c, 'artProviders').englishArtOnly = v; }, defecto: false },
  { clave: 'arteOriginal', grupo: 'Arte', etiqueta: 'Si no hay arte en el idioma, usar el del idioma original', leer: (c) => c.artProviders?.originalLangFallback, poner: (c, v) => { sub(c, 'artProviders').originalLangFallback = v; }, defecto: false },
  { clave: 'ocultarPeliculas', grupo: 'Qué se muestra', etiqueta: 'Ocultar películas que aún no salen en digital', ayuda: 'En catálogos; las que solo están en cines no aparecen.', leer: (c) => c.hideUnreleasedDigital, poner: (c, v) => { c.hideUnreleasedDigital = v; }, defecto: false },
  { clave: 'ocultarPeliculasBusqueda', grupo: 'Qué se muestra', etiqueta: 'También en la búsqueda', leer: (c) => c.hideUnreleasedDigitalSearch, poner: (c, v) => { c.hideUnreleasedDigitalSearch = v; }, defecto: false },
  { clave: 'ocultarSeries', grupo: 'Qué se muestra', etiqueta: 'Ocultar series que aún no se estrenan', leer: (c) => c.hideUnreleasedShows, poner: (c, v) => { c.hideUnreleasedShows = v; }, defecto: false },
  { clave: 'ocultarSeriesBusqueda', grupo: 'Qué se muestra', etiqueta: 'También en la búsqueda', leer: (c) => c.hideUnreleasedShowsSearch, poner: (c, v) => { c.hideUnreleasedShowsSearch = v; }, defecto: false },
  { clave: 'edad', grupo: 'Qué se muestra', etiqueta: 'Clasificación máxima', ayuda: 'Lo que pase de esta clasificación no aparece.', opciones: [['None', 'Sin límite'], ['G', 'Todo público (G)'], ['PG', 'Con supervisión (PG)'], ['PG-13', 'Mayores de 13 (PG-13)'], ['R', 'Mayores de 17 (R)'], ['NC-17', 'Solo adultos (NC-17)']], leer: (c) => c.ageRating, poner: (c, v) => { c.ageRating = v; }, defecto: 'None' },
  { clave: 'traducir', grupo: 'Qué se muestra', etiqueta: 'Traducir descripciones en inglés', ayuda: 'Si falta la descripción en tu idioma, envía el texto al traductor configurado.', leer: (c) => c.aionexusTraducir, poner: (c, v) => { c.aionexusTraducir = v; }, defecto: false },
  { clave: 'soloLatino', grupo: 'Qué se muestra', etiqueta: 'Solo títulos con audio en {0}', ayuda: 'Solo en catálogos. Incluye anime, títulos originales en ese idioma y estrenos de los últimos 30 días.', leer: (c) => c.aionexusSoloLatino, poner: (c, v) => { c.aionexusSoloLatino = v; }, defecto: false },
  { clave: 'ocultarVisto', grupo: 'Qué se muestra', etiqueta: 'Ocultar lo que ya vi', ayuda: 'Con el historial de Nuvio de este perfil: películas vistas y series ya empezadas. No se aplica en «Recomendado para ti», en las novedades de lo que sigues ni en catálogos de otros addons.', leer: (c) => c.aionexusOcultarVisto, poner: (c, v) => { c.aionexusOcultarVisto = v; }, defecto: false },
  { clave: 'adultos', grupo: 'Qué se muestra', etiqueta: 'Incluir contenido para adultos', leer: (c) => c.includeAdult, poner: (c, v) => { c.includeAdult = v; c.sfw = !v; }, defecto: false },
  { clave: 'mostrarEdad', grupo: 'Qué se muestra', etiqueta: 'Mostrar la clasificación en la ficha', leer: (c) => c.displayAgeRating, poner: (c, v) => { c.displayAgeRating = v; }, defecto: false },
  { clave: 'difuminar', grupo: 'Episodios', etiqueta: 'Difuminar imágenes de episodios no vistos', ayuda: 'Evita spoilers.', leer: (c) => c.blurThumbs, poner: (c, v) => { c.blurThumbs = v; }, defecto: false },
  { clave: 'saltarRelleno', grupo: 'Episodios', etiqueta: 'Anime: ocultar episodios de relleno', leer: (c) => c.mal?.skipFiller, poner: (c, v) => { sub(c, 'mal').skipFiller = v; }, defecto: false },
  { clave: 'saltarResumen', grupo: 'Episodios', etiqueta: 'Anime: ocultar episodios de resumen', leer: (c) => c.mal?.skipRecap, poner: (c, v) => { sub(c, 'mal').skipRecap = v; }, defecto: false },
  { clave: 'zona', grupo: 'Episodios', etiqueta: 'Zona horaria', ayuda: 'Para las fechas y horas de estreno de episodios.', get opciones(): [string, string][] {
    return [...new Set([process.env.ZONA_HORARIA || 'UTC', 'UTC', ...Intl.supportedValuesOf('timeZone')])].map(z => [z, z.replaceAll('_', ' ')]);
  }, leer: (c) => c.timezone, poner: (c, v) => { c.timezone = v; }, get defecto() { return process.env.ZONA_HORARIA || 'UTC'; } },
  { clave: 'ia', grupo: 'Búsqueda', etiqueta: 'Búsqueda con IA', ayuda: 'Entiende frases como «películas de robots de los 80». Necesita la llave de Gemini u OpenRouter.', leer: (c) => c.search?.ai_enabled, poner: (c, v) => { sub(c, 'search').ai_enabled = v; }, defecto: false },
  { clave: 'iaProveedor', grupo: 'Búsqueda', etiqueta: 'Servicio de IA', opciones: [['gemini', 'Gemini'], ['openrouter', 'OpenRouter']], leer: (c) => c.search?.ai_provider, poner: (c, v) => { sub(c, 'search').ai_provider = v; }, defecto: 'gemini' },
];

/** Valor de cada campo en una configuración ya armada. */
export function valoresFichas(cfg: any): Record<string, ValorFicha> {
  return Object.fromEntries(CAMPOS_FICHAS.map((f) => [f.clave, f.leer(cfg) ?? f.defecto]));
}
/** Aplica los cambios del perfil sobre la configuración (la modifica). */
export function aplicarFichas(cfg: any, fichas?: Record<string, ValorFicha>): any {
  for (const f of CAMPOS_FICHAS) {
    const v = fichas?.[f.clave];
    if (v === undefined) continue;
    if (f.opciones ? typeof v === 'string' && f.opciones.some(([k]) => k === v) : typeof v === 'boolean') f.poner(cfg, v);
  }
  return cfg;
}
