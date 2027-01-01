/** Ids de un meta de AIOMetadata. */
export function idsDeMeta(m: any): { tmdbId?: string; imdbId?: string } {
  const id = String(m?.id || '');
  const tmdbId =
    String(
      m?._tmdbId ??
        m?.moviedb_id ??
        m?.tmdb_id ??
        m?.behaviorHints?.tmdbId ??
        (id.startsWith('tmdb:') ? id.slice(5) : ''),
    ) || undefined;
  const imdbId = String(m?._imdbId ?? m?.imdb_id ?? (id.startsWith('tt') ? id : '')) || undefined;
  return { tmdbId, imdbId };
}
