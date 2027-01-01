/**
 * Catálogos que AIONexus ofrece en el panel. Solo los comprobados (2026-12-26) con la llave
 * de TMDB predeterminados; los de MyAnimeList quedan fuera hasta que el addon abra ids de anime.
 */
export interface CatalogoDisponible { type: 'movie' | 'series' | 'anime' | 'all' | 'tv'; id: string; name: string; origen: string }

export const CATALOGOS: CatalogoDisponible[] = [
  { type: 'movie', id: 'tmdb.trending', name: 'Tendencias', origen: 'TMDB' },
  { type: 'series', id: 'tmdb.trending', name: 'Tendencias', origen: 'TMDB' },
  { type: 'movie', id: 'tmdb.top', name: 'Populares', origen: 'TMDB' },
  { type: 'series', id: 'tmdb.top', name: 'Populares', origen: 'TMDB' },
  { type: 'movie', id: 'tmdb.top_rated', name: 'Mejor calificadas', origen: 'TMDB' },
  { type: 'series', id: 'tmdb.airing_today', name: 'Al aire hoy', origen: 'TMDB' },
];

export const claveCatalogo = (c: { type: string; id: string }) => `${c.type}:${c.id}`;
export const TIPO: Record<string, string> = { movie: 'Películas', series: 'Series', anime: 'Anime', all: 'Todo', tv: 'TV en vivo' };

type Cat = { type: 'movie' | 'series' | 'anime' | 'all' | 'tv'; id: string; name: string };

/** Activa o desactiva un catálogo en la lista (al activar va al final). */
export function alternar(lista: Cat[], clave: string, activo: boolean, disponibles: Cat[] = CATALOGOS): Cat[] {
  const sin = lista.filter((c) => claveCatalogo(c) !== clave);
  if (!activo) return sin;
  const c = disponibles.find((x) => claveCatalogo(x) === clave);
  return c ? [...sin, { type: c.type, id: c.id, name: c.name }] : lista;
}

/** Mueve un catálogo una posición arriba (-1) o abajo (+1). */
export function mover(lista: Cat[], clave: string, dir: -1 | 1): Cat[] {
  const i = lista.findIndex((c) => claveCatalogo(c) === clave), j = i + dir;
  if (i < 0 || j < 0 || j >= lista.length) return lista;
  const out = [...lista];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export const ORIGEN: Record<string, string> = { tmdb: 'TMDB', tvdb: 'TVDB', mdblist: 'MDBList', mal: 'MyAnimeList', streaming: 'Plataformas', flixpatrol: 'FlixPatrol', tvmaze: 'TVmaze', anilist: 'AniList', trakt: 'Trakt', simkl: 'Simkl', letterboxd: 'Letterboxd', nuvio: 'Nuvio', seasonal: 'Temporada', custom: 'Personalizado', movielens: 'MovieLens', publicmetadb: 'PublicMetaDB' };
/** Catálogos que se pueden activar en un perfil: los generales + los de su configuración importada. */
export function catalogosDisponibles(metadatos?: Record<string, any>, biblioteca: any[] = []): CatalogoDisponible[] {
  const vistos = new Set<string>();
  const imp = ([...biblioteca, ...((metadatos?.catalogs ?? []) as any[])]).filter((d) => !vistos.has(claveCatalogo(d)) && vistos.add(claveCatalogo(d)))
    .map((d) => ({ type: d.type, id: d.id, name: String(d.name ?? d.id), origen: ORIGEN[String(d.source ?? d.id.split('.')[0])] ?? String(d.source ?? 'Importado') }));
  return [...imp, ...CATALOGOS.filter((c) => !imp.some((x) => claveCatalogo(x) === claveCatalogo(c)))];
}
