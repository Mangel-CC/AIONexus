import { channel } from 'node:diagnostics_channel';
import { createRequire } from 'node:module';
import type { Detalle, Emision } from './estrenos-anime.js';

const require = createRequire(import.meta.url);
const cabeceras = channel('undici:request:headers');
const errores = channel('undici:request:error');

/**
 * El motor aplica las fechas a los episodios que reconoce y deja intactos los demás.
 * Reutilizamos esa proyección y su caché. Los episodios sin fecha confirmada no compiten.
 */
export async function fechasAnime(imdb: string, d: Detalle): Promise<Emision[]> {
  const base = require.resolve('@vendor/aiometadata/package.json').replace(/package\.json$/, '');
  const { applyAnimeDatesApiProjection } = require(base + 'addon/lib/animeEpisodeDates.ts');
  const temporadas = new Map<number, number>();
  for (const t of d.seasons ?? []) if (t.season_number > 0) temporadas.set(t.season_number, t.episode_count);
  for (const e of [d.last_episode_to_air, d.next_episode_to_air]) if (e && e.season_number > 0)
    temporadas.set(e.season_number, Math.max(e.episode_number, temporadas.get(e.season_number) ?? 0));
  // El calendario puede ir una emisión por delante incluso del recuento de TMDB.
  // Reservar dos números adicionales no aporta una fecha salvo si la fuente la confirma.
  const actual = Math.max(0, ...temporadas.keys());
  if (actual) temporadas.set(actual, (temporadas.get(actual) ?? 0) + 2);
  const videos = [...temporadas].flatMap(([season, n]) => Array.from({ length: n }, (_, i) => ({ season, episode: i + 1 })));
  if (!videos.length) return [];
  const meta = { id: imdb, _metaProvider: 'tmdb', videos };
  // La proyección tolera errores para poder abrir una ficha. En la lista compartida
  // necesitamos distinguir un fallo HTTP y respetar la pausa solicitada por la fuente.
  const origen = new URL(process.env.ANIME_DATES_API_URL!).origin;
  let fallo: Error | undefined;
  const observar = ({ request, response, error }: any) => {
    if (String(request?.origin) !== origen || !request.path?.includes('/episode-info?')) return;
    if (!error && (response?.statusCode < 400 || response?.statusCode === 404)) return;
    if (new URLSearchParams(request.path.split('?')[1]).get('imdb') !== imdb) return;
    const h = response?.headers || [];
    let retryAfter: string | undefined;
    for (let i = 0; i < h.length; i += 2) if (String(h[i]).toLowerCase() === 'retry-after') retryAfter = String(h[i + 1]);
    fallo = Object.assign(new Error('No se pudieron comprobar las fechas'), { retryAfter });
  };
  errores.subscribe(observar);
  cabeceras.subscribe(observar);
  try { await applyAnimeDatesApiProjection(meta); }
  finally { cabeceras.unsubscribe(observar); errores.unsubscribe(observar); }
  if (fallo) throw fallo;
  // Sin correspondencia unívoca, omitir solo esta serie.
  if (meta.videos === videos) return [];
  return meta.videos.flatMap((v: any) => v.released ?
    [{ temporada: v.season, episodio: v.episode, fecha: v.released }] : []);
}
