export function idiomasExcluidos(): Set<string> {
  return new Set((process.env.CATALOG_EXCLUDE_LANGS || '').split(',').map(x => x.trim()).filter(Boolean));
}

export function pais(valor?: string): string {
  const codigo = valor?.trim().toUpperCase() ?? '';
  return /^[A-Z]{2}$/.test(codigo) ? codigo : '';
}

// Ajustes puede cambiar la zona durante la ejecución.
export function zonaInstalacion(alternativa?: string): string {
  const zona = process.env.ZONA_HORARIA || alternativa || process.env.TZ || 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone: zona });
    return zona;
  } catch { return 'UTC'; }
}

export function fuentesNavidad() {
  const lista = process.env.SEASONAL_CHRISTMAS_MDBLIST?.trim();
  return {
    ...(lista && /^[\w.-]+\/[\w.-]+$/.test(lista) ? { mdblistMovies: lista } : {}),
    ...(process.env.SEASONAL_CHRISTMAS_TRAKT === '1' ? {
      traktMovies: { genre: 'holiday', excludeGenres: ['horror', 'thriller', 'suspense', 'war', 'crime', 'superhero'] },
    } : {}),
  };
}
