/**
 * Idiomas que se pueden elegir. `id` es el nombre que usa AIOStreams core para el audio y los subtítulos; `ficha`, el
 * código de TMDB para títulos y sinopsis. Única lista del proyecto: panel, fichas, subtítulos y orden de versiones.
 */
export interface Idioma { id: string; nombre: string; ficha: string; /** Códigos y nombres con que llega en subtítulos. */ codigos: string; /** El que entiende el reproductor. */ salida: string }
export const IDIOMAS: Idioma[] = [
  { id: 'Latino', nombre: 'Latino', ficha: 'es-MX', codigos: 'es-419 es-mx es-la lat-es spl spa-419 ea latino', salida: 'es-419' },
  { id: 'Spanish', nombre: 'Castellano', ficha: 'es-ES', codigos: 'spa es esp spanish spn es-es castilian', salida: 'spa' },
  { id: 'English', nombre: 'Inglés', ficha: 'en-US', codigos: 'eng en english en-us en-gb', salida: 'eng' },
  { id: 'Portuguese', nombre: 'Portugués', ficha: 'pt-BR', codigos: 'por pob pt pt-br pt-pt portuguese pb', salida: 'por' },
  { id: 'French', nombre: 'Francés', ficha: 'fr-FR', codigos: 'fre fra fr french', salida: 'fre' },
  { id: 'Italian', nombre: 'Italiano', ficha: 'it-IT', codigos: 'ita it italian', salida: 'ita' },
  { id: 'German', nombre: 'Alemán', ficha: 'de-DE', codigos: 'ger deu de german', salida: 'ger' },
  { id: 'Japanese', nombre: 'Japonés', ficha: 'ja-JP', codigos: 'jpn ja japanese', salida: 'jpn' },
  { id: 'Korean', nombre: 'Coreano', ficha: 'ko-KR', codigos: 'kor ko korean', salida: 'kor' },
  { id: 'Chinese', nombre: 'Chino', ficha: 'zh-CN', codigos: 'chi zho zh zh-cn zh-tw ze chinese', salida: 'chi' },
  { id: 'Russian', nombre: 'Ruso', ficha: 'ru-RU', codigos: 'rus ru russian', salida: 'rus' },
  { id: 'Ukrainian', nombre: 'Ucraniano', ficha: 'uk-UA', codigos: 'ukr uk ukrainian', salida: 'ukr' },
  { id: 'Polish', nombre: 'Polaco', ficha: 'pl-PL', codigos: 'pol pl polish', salida: 'pol' },
  { id: 'Dutch', nombre: 'Neerlandés', ficha: 'nl-NL', codigos: 'dut nld nl dutch', salida: 'dut' },
  { id: 'Turkish', nombre: 'Turco', ficha: 'tr-TR', codigos: 'tur tr turkish', salida: 'tur' },
  { id: 'Greek', nombre: 'Griego', ficha: 'el-GR', codigos: 'gre ell el greek', salida: 'gre' },
  { id: 'Romanian', nombre: 'Rumano', ficha: 'ro-RO', codigos: 'rum ron ro romanian', salida: 'rum' },
  { id: 'Hungarian', nombre: 'Húngaro', ficha: 'hu-HU', codigos: 'hun hu hungarian', salida: 'hun' },
  { id: 'Czech', nombre: 'Checo', ficha: 'cs-CZ', codigos: 'cze ces cs czech', salida: 'cze' },
  { id: 'Arabic', nombre: 'Árabe', ficha: 'ar-SA', codigos: 'ara ar arabic', salida: 'ara' },
  { id: 'Hindi', nombre: 'Hindi', ficha: 'hi-IN', codigos: 'hin hi hindi', salida: 'hin' },
  { id: 'Thai', nombre: 'Tailandés', ficha: 'th-TH', codigos: 'tha th thai', salida: 'tha' },
  { id: 'Vietnamese', nombre: 'Vietnamita', ficha: 'vi-VN', codigos: 'vie vi vietnamese', salida: 'vie' },
  { id: 'Indonesian', nombre: 'Indonesio', ficha: 'id-ID', codigos: 'ind id indonesian', salida: 'ind' },
];
/** Idiomas de fichas: el de cada idioma, con el país que hace falta distinguir. */
export const IDIOMAS_FICHAS: [string, string][] = [['es-MX', 'Español de México'], ['es-ES', 'Español de España'], ['en-US', 'Inglés'], ['pt-BR', 'Portugués de Brasil'], ['pt-PT', 'Portugués de Portugal'],
  ...IDIOMAS.filter((i) => !/^(es|en|pt)-/.test(i.ficha)).map((i) => [i.ficha, i.nombre] as [string, string])];

export const nombreDeIdioma = (id: string) => (id === 'Original' ? 'Original' : IDIOMAS.find((i) => i.id === id)?.nombre ?? id);
/** Las dos variantes del español se sustituyen entre sí. */
export const hermano = (id: string) => (id === 'Latino' ? 'Spanish' : id === 'Spanish' ? 'Latino' : undefined);
/** Código de fichas (o del navegador) → idioma de audio: es-ES = castellano, cualquier otro español = latino. */
export function idiomaDeFicha(codigo: string): string | undefined {
  const [l, r] = String(codigo).split('-');
  if (l === 'es') return r?.toUpperCase() === 'ES' ? 'Spanish' : 'Latino';
  return IDIOMAS.find((i) => i.ficha.split('-')[0] === l)?.id;
}
/** Idioma principal + el de las fichas (el que entiende la persona) → orden completo de idiomas de audio. */
export function listaDeAudio(principal: string, ficha: string): string[] {
  const propio = idiomaDeFicha(ficha);
  const l = principal === 'Original' ? ['Original', propio, propio && hermano(propio)] : hermano(principal) ? [principal, hermano(principal), 'Original'] : [principal, propio, 'Original'];
  return [...new Set(l.filter((x): x is string => !!x))];
}
/** Idioma en que la persona entiende el contenido: el principal, o el que le sigue si eligió «Original» o japonés. */
export const idiomaPropio = (idiomas: string[]) => (/^(Original|Japanese)$/.test(idiomas[0] ?? '') && idiomas[1] && idiomas[1] !== 'Original' ? idiomas[1] : idiomas[0] ?? 'Original');
/** Primer idioma conocido de la cabecera Accept-Language, con su código de fichas. */
export function idiomaDelNavegador(cabecera: unknown): Idioma | undefined {
  for (const x of String(cabecera ?? '').split(',')) { const id = idiomaDeFicha(x.split(';')[0].trim()); const i = id && IDIOMAS.find((y) => y.id === id); if (i) return i; }
  return undefined;
}
