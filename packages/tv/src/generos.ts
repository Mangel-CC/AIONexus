import type { Canal } from './listas.js';
const CATS: Record<string, string> = { general: 'Generales', news: 'Noticias', legislative: 'Noticias', business: 'Noticias', weather: 'Noticias', sports: 'Deportes', movies: 'Películas', series: 'Series',
  kids: 'Infantiles', animation: 'Infantiles', family: 'Infantiles', music: 'Música', relax: 'Música', entertainment: 'Entretenimiento', comedy: 'Entretenimiento', classic: 'Entretenimiento', shop: 'Entretenimiento',
  religious: 'Religiosos', documentary: 'Documentales', education: 'Documentales', culture: 'Documentales', travel: 'Documentales', outdoor: 'Documentales', science: 'Documentales', auto: 'Documentales',
  lifestyle: 'Estilo de vida', cooking: 'Estilo de vida' };
const ANIME = /anime|naruto|pok[eé]mon|one piece|dragon ball|yu-gi|inuyasha|death note|hunter x|jojo|boruto|tsubasa|tokusa|sailor|digimon|saint seiya|caballeros del zodiaco/i;
const ADULTOS = /south park|comedy central|family guy|padre de familia|simpson|futurama|american dad/i;
const POR_NOMBRE: [RegExp, string][] = [[/nick|disney|kids|junior|baby|cartoon|toon|pitufos|popeye|bob esponja|rugrats/i, 'Infantiles'], [/cine|pel[ií]cula|movie|film|golden|premier/i, 'Películas'],
  [/noticias|news|nachrichten|info\b/i, 'Noticias'], [/sport|deport|esporte|espn|ufc|fifa|\bgolf?\b|\bnfl\b|\bnba\b|\bmlb\b/i, 'Deportes'], [/mtv|vh1|musi[ck]|música|concert/i, 'Música']];
export const GENEROS = ['Generales', 'Noticias', 'Deportes', 'Películas', 'Series', 'Infantiles', 'Anime', 'Música', 'Entretenimiento', 'Documentales', 'Estilo de vida', 'Religiosos'];
/** Las categorías de iptv-org marcan el anime como infantil: el nombre manda en esos casos. */
export function generoDe(c: Canal, abierto = false): string {
  if (abierto) return 'Generales';
  if (ANIME.test(c.nombre)) return 'Anime';
  if (ADULTOS.test(c.nombre)) return 'Entretenimiento';
  if (/pet collective|mascotas/i.test(c.nombre)) return 'Estilo de vida';
  for (const k of c.cats) for (const x of k.split(';')) if (CATS[x.trim()]) return CATS[x.trim()];
  return POR_NOMBRE.find(([r]) => r.test(c.nombre))?.[1] ?? 'Entretenimiento';
}
