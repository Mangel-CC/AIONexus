/**
 * Plataforma de origen de un título → etiqueta con la que salen sus torrents (DSNP, NF, AMZN…). Sirve para elegir
 * con qué video conviene probar un doblaje; que de verdad encajen se decide midiendo el audio.
 */
const ETIQUETAS: [RegExp, string][] = [
  [/netflix/i, 'NF'], [/disney/i, 'DSNP'], [/crunchyroll/i, 'CR'], [/hulu/i, 'HULU'], [/peacock/i, 'PCOK'], [/paramount/i, 'PMTP'],
  [/^(hbo )?max\b|^hbo\b/i, 'HMAX'], [/apple tv ?(\+|plus)/i, 'ATVP'], [/^apple tv( store)?$|itunes/i, 'IT'], [/mubi/i, 'MUBI'],
  [/showtime/i, 'SHO'], [/starz/i, 'STARZ'], [/\bamc\b/i, 'AMC'], [/\bmgm\b/i, 'MGM'], [/crave/i, 'CRAV'], [/hidive/i, 'HIDI'],
  [/^vix\b/i, 'VIX'], [/claro/i, 'CLARO'], [/universal/i, 'UNIV'], [/^stan\b/i, 'STAN'], [/amazon|prime video/i, 'AMZN'],
];
/** «Paramount+ Amazon Channel»: el contenido es de Paramount, pero quien lo copia puede sacarlo de Amazon (o de Apple). */
const CANAL = /^(.*?)\s+(amazon|apple tv)\s+channel\b/i;

/** Etiquetas en orden de preferencia, sin repetir: primero las plataformas propias, después las que solo prestan el canal. */
export function etiquetasDePlataformas(nombres: string[]): string[] {
  const propias: string[] = [], prestadas: string[] = [];
  const de = (n: string) => ETIQUETAS.find(([rx]) => rx.test(n))?.[1];
  for (const nombre of nombres) {
    const n = nombre.trim(), canal = n.match(CANAL);
    const e = de(canal ? canal[1] : n);
    if (e) propias.push(e);
    if (canal) prestadas.push(/amazon/i.test(canal[2]) ? 'AMZN' : 'ATVP');
  }
  return [...new Set([...propias, ...prestadas])];
}

/** Nombres de las plataformas que lo tienen incluido en la región (respuesta de watch/providers de TMDB). */
export const plataformasEnRegion = (d: any, region: string): string[] =>
  ['flatrate', 'free', 'ads'].flatMap((k) => (d?.results?.[region]?.[k] ?? []).map((x: any) => String(x?.provider_name ?? ''))).filter(Boolean);
