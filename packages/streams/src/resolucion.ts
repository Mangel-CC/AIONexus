/**
 * Las páginas web muchas veces no dicen su resolución. No se muestran si el perfil no acepta «desconocida», pero su
 * audio sirve para combinarlo con un torrent: se apartan en lugar de perderlas. Los torrents sin resolución se descartan.
 */
export function apartarSinResolucion(streams: any[], resoluciones: string[]): { visibles: any[]; paginas: any[] } {
  if (!resoluciones.length || resoluciones.includes('Unknown')) return { visibles: streams, paginas: [] };
  const sin = (s: any) => (s?.parsedFile?.resolution ?? 'Unknown') === 'Unknown';
  return {
    visibles: streams.filter((s) => !sin(s)),
    paginas: streams.filter((s) => sin(s) && (s.type === 'http' || s.type === 'live') && /^https?:/.test(s.url ?? '') && !s.torrent?.infoHash),
  };
}
