// SPDX-License-Identifier: AGPL-3.0-or-later
// AIONexus: duración típica de los episodios de una serie de TMDB. Misma regla que
// AIOMetadata v3.9.0 en getMeta.js (episode_run_time, si no el último o el próximo
// episodio); si se pasan temporadas ya cargadas, se usa la duración más común de sus episodios.
export async function resolveSeriesRuntime(details: any, seasons?: any): Promise<number | null> {
  const fromList = Array.isArray(details?.episode_run_time) ? details.episode_run_time.find((n: any) => Number(n) > 0) : null;
  const direct = Number(fromList ?? details?.last_episode_to_air?.runtime ?? details?.next_episode_to_air?.runtime);
  if (direct > 0) return direct;
  const counts = new Map<number, number>();
  const list = Array.isArray(seasons) ? seasons : seasons ? Object.values(seasons) : [];
  for (const season of list as any[]) for (const ep of season?.episodes ?? []) {
    const r = Number(ep?.runtime); if (r > 0) counts.set(r, (counts.get(r) || 0) + 1);
  }
  let best: number | null = null, n = 0;
  for (const [r, c] of counts) if (c > n) { best = r; n = c; }
  return best;
}
module.exports = { resolveSeriesRuntime };
