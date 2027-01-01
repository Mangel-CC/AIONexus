/**
 * Importa una configuración de AIOMetadata (la principal o una derivada con `inheritsFrom`, p. ej. un perfil de Nuvio) a preferencias de
 * perfil de AIONexus. Nunca copia llaves ni sesiones: las llaves se toman de Ajustes → Llaves y aquí solo se
 * avisa cuáles faltan. Las definiciones de los catálogos activos se conservan tal cual (las usa getCatalog).
 */
export interface CatalogoAIO { id: string; type: string; name?: string; enabled?: boolean; source?: string; [k: string]: unknown }
export interface ResultadoImportar {
  /** Preferencias a guardar en el perfil (parciales). */
  preferencias: { idiomaMetadatos?: string; arte?: string; catalogos: { type: 'movie' | 'series' | 'anime' | 'all'; id: string; name: string }[]; metadatos?: Record<string, unknown> };
  /** Catálogos activos que no se pudieron traer, con el motivo. */
  omitidos: { id: string; name: string; motivo: string }[];
  /** Llaves que harán falta (proveedor de Ajustes → motivo). */
  llaves: Record<string, string>;
  /** Llaves que trae la configuración (proveedor → valor), para guardarlas en Ajustes → Llaves. */
  valoresLlaves?: Record<string, string>;
  /** Configuración derivada de otra (perfil que hereda): nombre sugerido y de quién hereda. */
  derivada?: { nombre?: string; heredaDe: string };
  /** Solo en derivadas: catálogos que apaga (false) o prende (true) respecto a su principal. */
  toggles?: Record<string, boolean>;
}

/** Campos que nunca se copian (llaves, sesiones, sellos internos). */
const FUERA = new Set(['apiKeys', 'sessionId', 'configHash', 'lastModified', 'catalogSetupComplete', 'configVersion', 'uuid', 'password', 'traktTokenId']);
/** Prefijos que entiende getCatalog del AIOMetadata incluido. */
const PREFIJOS = ['tmdb.', 'mdblist.', 'streaming.', 'tvdb.', 'seasonal.', 'custom.', 'trakt.', 'mal.', 'tvmaze.schedule', 'anilist.', 'letterboxd.', 'simkl.', 'recommendations.', 'movielens.', 'flixpatrol.', 'lumiere.', 'publicmetadb.', 'merged.', 'stremthru.', 'nuvio.recommended'];
/** Catálogos que dependen de una cuenta enlazada (token): no se pueden traer sin volver a enlazarla. */
const CUENTA: [RegExp, string][] = [
  [/^trakt\./, 'necesita enlazar Trakt'], [/^simkl\./, 'necesita enlazar Simkl'], [/^(anilist\.(?!discover\.)|mal\.userlist\.|mal\.suggestions)/, 'necesita enlazar la cuenta de anime'],
  [/^nuvio\.recommended/, 'recomendaciones por perfil de Nuvio (aún no portadas)'], [/^letterboxd\./, 'necesita la cuenta de Letterboxd'],
];
const LLAVE: [RegExp, string, string][] = [
  [/^mdblist\./, 'mdblist', 'listas de MDBList'], [/^tvdb\./, 'tvdb', 'catálogos de TVDB'], [/^publicmetadb\./, 'publicmetadb', 'catálogos de PublicMetaDB'],
];

/** Llaves de AIOMetadata que AIONexus usa (nombre en `apiKeys` → proveedor de AIONexus). */
const LLAVES_AIOM: Record<string, string> = { tmdb: 'tmdb', tvdb: 'tvdb', fanart: 'fanart', mdblist: 'mdblist', gemini: 'gemini', openrouter: 'openrouter', publicmetadb: 'publicmetadb' };
export function llavesDeAIOMetadata(cfg: Record<string, any>): Record<string, string> {
  const k = (cfg?.apiKeys ?? {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(LLAVES_AIOM).flatMap(([de, a]) => (typeof k[de] === 'string' && (k[de] as string).trim().length >= 8 ? [[a, (k[de] as string).trim()]] : [])));
}

export function importarAIOMetadata(cfg: Record<string, any>): ResultadoImportar {
  if (!cfg || typeof cfg !== 'object') throw new Error('No es una configuración de AIOMetadata');
  // Derivada: solo trae qué catálogos apaga (o prende) respecto a la principal.
  if (cfg.inheritsFrom) {
    const t = (cfg.catalogToggles ?? {}) as Record<string, boolean>;
    return { preferencias: { catalogos: [] }, omitidos: [], llaves: {}, derivada: { nombre: cfg.nuvio?.profileName, heredaDe: String(cfg.inheritsFrom) }, toggles: t };
  }
  if (!Array.isArray(cfg.catalogs)) throw new Error('La configuración no tiene catálogos');
  const omitidos: ResultadoImportar['omitidos'] = [];
  const llaves: Record<string, string> = {};
  const activos: CatalogoAIO[] = [];
  for (const c of cfg.catalogs as CatalogoAIO[]) {
    if (!c?.enabled || !c.id || !['movie', 'series', 'anime', 'all'].includes(c.type)) continue;
    const name = String(c.name ?? c.id);
    const cuenta = CUENTA.find(([r]) => r.test(c.id));
    if (cuenta) { omitidos.push({ id: c.id, name, motivo: cuenta[1] }); continue; }
    if (!PREFIJOS.some((p) => c.id.startsWith(p))) { omitidos.push({ id: c.id, name, motivo: 'origen no disponible' }); continue; }
    for (const [r, prov, para] of LLAVE) if (r.test(c.id)) llaves[prov] = para;
    activos.push(c);
  }
  const metadatos = Object.fromEntries(Object.entries(cfg).filter(([k]) => !FUERA.has(k)));
  metadatos.catalogs = activos;
  if (cfg.providers?.series === 'tvdb' || cfg.providers?.anime === 'tvdb') llaves.tvdb = 'fichas de series en TVDB';
  if (cfg.search?.ai_enabled) llaves[cfg.search.ai_provider === 'openrouter' ? 'openrouter' : 'gemini'] = 'búsqueda con IA';
  for (const t of ['movie', 'series', 'anime'] as const) for (const k of ['poster', 'background', 'logo'] as const)
    if (cfg.artProviders?.[t]?.[k] === 'fanart') llaves.fanart = 'imágenes de Fanart.tv';
  return {
    preferencias: {
      ...(typeof cfg.language === 'string' ? { idiomaMetadatos: cfg.language } : {}),
      ...(arteDe(cfg.customPosterUrlPattern) ? { arte: arteDe(cfg.customPosterUrlPattern) } : {}),
      catalogos: activos.map((c) => ({ type: c.type as 'movie' | 'series' | 'anime' | 'all', id: c.id, name: String(c.name ?? c.id) })),
      metadatos,
    },
    omitidos, llaves, valoresLlaves: llavesDeAIOMetadata(cfg),
  };
}

/**
 * Diseño de pósters: del patrón de pósters propio (`…/poster.jpg?tmdb={tmdb_id}&layout=pill…`) se queda la
 * consulta, que AIONexus pasa a su servicio de pósters. Sin la llave de acceso (AIONexus usa el suyo).
 */
export function arteDe(patron: unknown): string | undefined {
  if (typeof patron !== 'string' || !patron.includes('?')) return undefined;
  const q = patron.slice(patron.indexOf('?') + 1).split('&').filter((p) => p && !/^access_key=/i.test(p)).join('&');
  return q || undefined;
}

/** Aplica los interruptores de una derivada sobre los catálogos de su principal. */
export function catalogosDerivados(base: { type: 'movie' | 'series' | 'anime' | 'all' | 'tv'; id: string; name: string }[], toggles: Record<string, boolean>, todos: CatalogoAIO[] = []) {
  const fuera = new Set(Object.entries(toggles).filter(([, v]) => v === false).map(([k]) => k));
  const out = base.filter((c) => !fuera.has(c.id) && !fuera.has(`${c.type}:${c.id}`));
  for (const [k, v] of Object.entries(toggles)) {
    if (!v || out.some((c) => c.id === k)) continue;
    const def = todos.find((c) => c.id === k);
    if (def) out.push({ type: def.type as 'movie' | 'series' | 'anime' | 'all', id: def.id, name: String(def.name ?? def.id) });
  }
  return out;
}
