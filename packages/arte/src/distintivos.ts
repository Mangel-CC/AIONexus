// Catálogo de datos procedente de awards.py, config.py y languages/es.json (véase README).
import datos from './catalogo.json' with { type: 'json' };
export interface Ficha {
  genres?: { id?: number; name: string }[];
  status?: string;
  runtime?: number;
  number_of_seasons?: number;
  number_of_episodes?: number;
  release_date?: string;
  first_air_date?: string;
  last_episode_to_air?: { air_date: string; season_number: number; episode_number: number };
}
export function genero(info: Ficha, idioma: string) {
  const id = datos.GENRE_PRIORITY.find((id) => info.genres?.some((g) => g.id === id));
  const nombre = datos.GENRE_MAP[String(id) as keyof typeof datos.GENRE_MAP];
  return (
    (idioma === 'es' && datos.es[nombre as keyof typeof datos.es]) ||
    info.genres?.find((g) => g.id === id)?.name ||
    info.genres?.[0]?.name ||
    ''
  );
}
export function distintivo(
  tipo: 'tv' | 'movie',
  id: number,
  info: Ficha,
  prioridad: string[],
  lugar: number,
  keywords: string[],
  dias: number,
) {
  const tv = tipo === 'tv',
    temporadas = info.number_of_seasons || 0,
    eps = info.number_of_episodes || 0;
  const globos = tv ? datos.globoTVGanador : datos.globoCineGanador;
  const nominados = tv ? datos.globoTVNominado : datos.globoCineNominado;
  const hay = (s: string) => keywords.includes(s);
  const festivales = [
    'Cannes',
    'Venice',
    'Berlin',
    'Toronto',
    'Sundance',
    'Busan',
    'Locarno',
    'Rotterdam',
    'SXSW',
    'Tribeca',
  ];
  const reciente = info.last_episode_to_air;
  const edad = reciente ? (Date.now() - Date.parse(reciente.air_date)) / 86400_000 : Infinity;
  const ep =
    reciente && edad >= 0 && edad < 7
      ? 'T' + reciente.season_number + ' · E' + reciente.episode_number
      : undefined;
  if (
    lugar > 0 &&
    lugar <= 25 &&
    prioridad.includes('trending') &&
    !(ep && prioridad.includes('new_episode') && prioridad.indexOf('new_episode') < prioridad.indexOf('trending'))
  )
    return '#' + lugar + ' Hoy';
  const etiquetas: Record<string, string | undefined | false> = {
    wins: tv
      ? datos.emmyGanador.includes(id) && 'Ganador de un Emmy'
      : hay('best-picture-winner') && 'Mejor Película',
    gg_wins: globos.includes(id) && 'Globo de Oro',
    festival: festivales.find((f) => hay('festival-' + f.toLowerCase() + '-winner')),
    pic_noms: tv
      ? datos.emmyNominado.includes(id) && 'Nominado al Emmy'
      : hay('best-picture-nominated') && 'Mejor Película',
    gg_noms: nominados.includes(id) && 'Globo de Oro',
    cult: (hay('cult-classic') || hay('cult-film')) && 'De Culto',
    new_release: dias >= 0 && dias < 15 && 'Nuevo',
    new_episode: ep,
    metacritic: hay('metacritic-must-see') && 'Imprescindible',
    true_story: hay('based-on-true-story') && 'Historia Real',
    structural: tv
      ? temporadas === 1 && eps > 0 && eps <= 8
        ? 'Miniserie'
        : temporadas >= 3 && eps / temporadas >= 6 && eps / temporadas <= 20 && 'Para Maratonear'
      : !!info.runtime && info.runtime < 40 && 'Cortometraje',
    release_status:
      dias < 0
        ? 'Próximamente'
        : ['In Production', 'Planned', 'Pilot', 'Post Production', 'Rumored'].includes(info.status || '') &&
          'En Producción',
  };
  for (const llave of prioridad) {
    const valor = etiquetas[llave];
    if (typeof valor === 'string' && valor) return valor;
  }
}
