/**
 * Clasificación de idioma de pistas y nombres. Portado de aioproxy (proxy.py:
 * _LATAM_TITLE_RE, _SPAIN_TITLE_RE, _track_word, _name_latino, _EXPLICIT_LATINO_RE).
 */
import { FileParser, convertLangCodeToName, iso6392ToIso6391 } from '@aiostreams/core';
import { IDIOMAS, type PistaAudio, type PistaSub } from '@aionexus/modelo';

const POR_CODIGO = new Map(IDIOMAS.flatMap((i) => i.codigos.split(' ').map((c) => [c, i.id] as const)));

export const LATAM_TITULO = /latin|lat\b|latam|m[eé]xic|419|americ|\(\s*la\s*\)|\bla\s*$|hispanoam/i;
export const ESPANA_TITULO = /spain|españa|espana|castellano|castil|european|\bes-es\b|\(\s*(eu|es)\s*\)|\b(eu|es)\s*$/i;
export const LATINO_EXPLICITO = /\blatino\b|\blatam\b|\bes-la\b|\bes-419\b|\bes-mx\b/i;
const NOMBRE_LATINO = /\b(latino|latam|es[-_.]?419|dual[\s._-]?lat)\b|(^|[\s._\-\[(])lat([\s._\-\])]|$)/i;
const SUB_LATINO = /\b(sub(s|titulad[oa]s?)?|vose?)\b[\s._\-\[\]()]*(esp(a[nñ]ol)?[\s._-]*)?(lat|latino)\b/gi;

/** El nombre del archivo dice audio latino (no «subs latinos»; «Dual»/«Multi» solos no cuentan). */
export function nombreDiceLatino(nombre: string): boolean {
  return NOMBRE_LATINO.test(nombre.replace(SUB_LATINO, ' '));
}

/** El nombre del archivo dice que trae audio en ese idioma (nombres de AIOStreams). El latino tiene sus propias reglas. */
export function nombreDiceIdioma(nombre: string, idioma: string): boolean {
  if (idioma === 'Latino') return nombreDiceLatino(nombre);
  if (idioma === 'Spanish' && nombreDiceLatino(nombre)) return false;
  const l: string[] = FileParser.parse(nombre).languages;
  return l.includes(idioma) || (idioma === 'Portuguese' && l.includes('Portuguese (Brazil)'));
}

/**
 * Idioma de una pista en los nombres de AIOStreams ('Latino', 'Spanish', 'Japanese'…).
 * Una pista «spa» sin región se considera latina solo si el nombre del archivo lo dice.
 */
export function idiomaDePista(t: PistaAudio | PistaSub, pistaLatinaPorNombre = false): string | undefined {
  const lang = String(t.lang || '').toLowerCase();
  const titulo = t.title || '';
  if (['es-419', 'es-mx', 'es-la'].includes(lang)) return 'Latino';
  if (lang === 'spa' || lang === 'es') {
    if (LATAM_TITULO.test(titulo)) return 'Latino';
    if (ESPANA_TITULO.test(titulo)) return 'Spanish';
    return pistaLatinaPorNombre ? 'Latino' : 'Spanish';
  }
  if (!lang || ['und', 'unknown', 'mul', 'zxx'].includes(lang)) return undefined;
  // Los códigos bibliográficos de los MKV (fre, ger, chi, dut…) core no los conoce.
  return POR_CODIGO.get(lang) ?? convertLangCodeToName(lang) ?? convertLangCodeToName(iso6392ToIso6391(lang) ?? lang);
}
