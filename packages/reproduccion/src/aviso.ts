/** El texto anuncia subtítulos y nada dice que el audio esté en latino («🌐 Subs Español», «DUAL 🇲🇽 Sub Latino»). */
export function soloSubtitulos(texto: string): boolean {
  const n = texto.replace(/[._]/g, ' '), subs = /\bsub(?:s|t[ií]tulos?|bed)?\b(?: (?:en )?(?:espa[nñ]ol(?: latino)?|latinos?|lat|verificados))?/gi;
  return subs.test(n) && !/\blatino\b|\blat\b|\baudio\b/i.test(n.replace(subs, ' '));
}

const MULTISUB = /\bmulti(?:ple|s)?[\s_-]*sub(?:s|bed|t[ií]tulos?|titles?)?\b/gi;
/**
 * Anime: los idiomas que declara el addon son de los subtítulos, no del audio. Pasa cuando el nombre dice «Multiple
 * Subtitle»/«MultiSub», o cuando la lista trae 4 idiomas o más, y nada en el nombre habla de doblaje ni de varios audios.
 */
export function idiomasDeSubtitulos(nombre: string, declarados: string[]): boolean {
  const n = nombre.replace(/[._]/g, ' '), resto = n.replace(MULTISUB, ' ');
  if (/\b(dual|multi|dub(?:bed|s)?|doblad[oa]|doblaje|audios?)\b/i.test(resto)) return false;
  return resto !== n || new Set(declarados).size >= 4;
}
