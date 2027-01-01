/**
 * Subtítulos de los addons, elegidos y comprobados: de los cientos que mandan quedan pocos por idioma, los que
 * mejor le van al archivo que se reproduce, leídos de verdad (nada de listas con archivos vacíos o rechazados)
 * y con un nombre corto: «Latino · Tu versión», «Castellano», «Inglés · SDH», «Latino · Forzado».
 */
import { IDIOMAS, idiomaPropio } from '@aionexus/modelo';
import { createHash } from 'node:crypto';

export interface Subtitulo { id?: string; url?: string; lang?: string; [k: string]: unknown }
export type Variante = 'latino' | 'castellano' | '';
export interface InfoTexto { lineas: number; sdh: number; variante: Variante }
/** Texto ya leído y limpio, listo para servir. */
export interface TextoSub { info: InfoTexto; ext: 'srt' | 'ass'; texto: string }
/** `nombre`: con el que se sirve (`<clave>.srt`). */
export interface Lectura { info: InfoTexto; nombre: string }

// ── Idiomas ─────────────────────────────────────────────────────────────────
const IDIOMA_DE = new Map(IDIOMAS.flatMap((i) => i.codigos.split(' ').map((c) => [c, i.id] as const)));
/** Código que entiende el reproductor. */
const CODIGO_SALIDA: Record<string, string> = Object.fromEntries(IDIOMAS.map((i) => [i.id, i.salida]));
const NOMBRE: Record<string, string> = { ...Object.fromEntries(IDIOMAS.map((i) => [i.id, i.nombre])), Spanish: 'Español' };
export const IDIOMAS_SUBTITULOS = Object.keys(NOMBRE);
/** OpenSubtitles V3+ manda «Spanish (LA)» en vez de un código. */
const DECLARA_LATINO = /^(?:spanish|español|espanol) ?\((?:la|latin(?: america)?|latino|latinoamérica|419)\)$/i;
export function idiomaDeCodigo(lang: unknown): string | undefined {
  const l = String(lang ?? '').trim().toLowerCase();
  return DECLARA_LATINO.test(l) ? 'Latino' : IDIOMA_DE.get(l);
}
/** Idioma de la traducción local, compartido por las rutas stream y subtitles. */
export function idiomaReemplazo(idiomas: readonly string[] = []) {
  const id = idiomaPropio([...idiomas]);
  const idioma = IDIOMAS.find(i => i.id === id);
  return {
    lang: idioma?.salida ?? 'und',
    nombre: id === 'Latino' ? 'Español' : idioma?.nombre,
    sustituye: (lang: unknown) => !!idioma && (idiomaDeCodigo(lang) === id ||
      (id === 'Latino' && /^(spa|es)$/i.test(String(lang)))),
  };
}

const familia = (idioma: string) => (idioma === 'Latino' ? 'Spanish' : idioma);

// ── Texto ───────────────────────────────────────────────────────────────────
const cuenta = (re: RegExp, t: string) => (t.match(re) ?? []).length;
const SDH_MARCA = /[[(][^\])\n]{2,30}[\])]|♪|♫/g;
// Solo palabras que delatan la variante. «Padre», «lana» o «tío» existen en las dos y etiquetaban mal: por eso,
// para decir castellano hace falta además «vosotros» y sus formas, que en latino no aparecen.
const VOSOTROS = /(?<!\p{L})(?:vosotr[oa]s|os|vuestr[oa]s?|sois|(?!dieci|veinti|treinti)\p{L}+[áé]is)(?!\p{L})/giu;
const CASTELLANO = /(?<!\p{L})(?:vale(?! la pena)|t[ií]os?|ordenador(?:es)?|m[oó]vil(?:es)?|joder|hostias?|gilipollas|capullo|mola|coged|coger(?:lo|la|me|te)?|cojo|coche|zumo|follar)(?!\p{L})/giu;
const LATINO = /(?<!\p{L})(?:computadoras?|carros?|celular(?:es)?|g[uü]ey|ahorita|platicar|chamba|pinche|cuates?|chav[oa]s?|ch[eé]vere|jugo|enojad[oa]s?|enoj[eoó]|rentar?|acá|boletos?|alberca|manej(?:ar|as?|o|é|ó|ando))(?!\p{L})/giu;
const USTEDES = /(?<!\p{L})ustedes(?!\p{L})/giu;

export function varianteDe(cuerpo: string): Variante {
  const v = cuenta(VOSOTROS, cuerpo), c = v + cuenta(CASTELLANO, cuerpo), l = cuenta(LATINO, cuerpo), u = cuenta(USTEDES, cuerpo);
  if (v >= 2 && c >= 4 && c > 2 * l) return 'castellano';
  // Un texto largo que trata de «ustedes» y nunca de «vosotros» es latino.
  if ((l >= 3 && l > 2 * c) || (u >= 4 && v <= 1)) return 'latino';
  return '';
}

/** Bytes → texto con acentos bien (UTF-8, UTF-16 o el Windows-1252 de los subtítulos viejos). */
export function decodificar(buf: Buffer): string {
  if (buf.subarray(0, 200).includes(0)) return new TextDecoder(buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : 'utf-16le').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

const TIEMPO = /^\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})/;
const hora = (t: string) => { const [s, f] = t.replace(',', '.').split('.'); const p = s.split(':'); if (p.length < 3) p.unshift('00'); return `${p.map((x) => x.padStart(2, '0')).join(':')},${f.padEnd(3, '0')}`; };
/** Avisos que algunos addons meten como si fueran diálogo. */
const AVISO = /OpenSubtitles v3\+|error getting sub/i;

/** SRT o WebVTT (aun mal formado) → SRT limpio; ASS se deja igual. null si no trae diálogo. */
export function limpiarTextoSub(crudo: string): TextoSub | null {
  const t = crudo.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/^Dialogue:/m.test(t)) {
    const dial = t.match(/^Dialogue:.*$/gm)!.map((l) => l.split(',').slice(9).join(',')).join('\n').replace(/\{[^}]*\}/g, '').replace(/\\[Nnh]/g, ' ');
    const lineas = cuenta(/^Dialogue:/gm, t);
    return { ext: 'ass', texto: t, info: { lineas, sdh: cuenta(SDH_MARCA, dial), variante: varianteDe(dial) } };
  }
  const cues: string[] = [], dialogo: string[] = [], l = t.split('\n');
  for (let i = 0; i < l.length; i++) {
    const m = l[i].match(TIEMPO);
    if (!m) continue;
    const txt: string[] = [];
    while (i + 1 < l.length && l[i + 1].trim() && !TIEMPO.test(l[i + 1])) txt.push(l[++i]);
    // Sin renglón vacío entre diálogos, el número del siguiente queda pegado al final.
    if (i + 1 < l.length && TIEMPO.test(l[i + 1]) && /^\s*\d+\s*$/.test(txt.at(-1) ?? '')) txt.pop();
    const cuerpo = txt.join('\n').replace(/\{\\[^}]*\}/g, '');
    if (!cuerpo.replace(/<[^>]+>/g, '').trim() || AVISO.test(cuerpo)) continue;
    cues.push(`${cues.length + 1}\n${hora(m[1])} --> ${hora(m[2])}\n${cuerpo}\n`); dialogo.push(cuerpo);
  }
  if (!cues.length) return null;
  const d = dialogo.join('\n').replace(/<[^>]+>/g, '');
  return { ext: 'srt', texto: cues.join('\n'), info: { lineas: cues.length, sdh: cuenta(SDH_MARCA, d), variante: varianteDe(d) } };
}

// ── Lectura ─────────────────────────────────────────────────────────────────
/** Enlace sin parámetros, salvo cuando el parámetro es el que dice qué archivo es (`sub_id`). */
const claveUrl = (url: string) => { const [base, q = ''] = url.split('?'); const id = new URLSearchParams(q).get('sub_id'); return id ? `${base}?sub_id=${id}` : base; };
export interface AlmacenTextos { obtener(clave: string): { valor: TextoSub } | undefined; guardar(clave: string, v: TextoSub): void }

/** Lee, limpia y guarda. `null` = llegó sin diálogo; lanza si el addon no respondió (se podrá volver a intentar). */
export function lectorDeTextos(almacen: AlmacenTextos, pedir: typeof fetch = fetch) {
  return async (url: string): Promise<Lectura | null> => {
    const clave = createHash('sha1').update(claveUrl(url)).digest('hex').slice(0, 24);
    let v = almacen.obtener(clave)?.valor;
    if (!v) {
      let r = await pedir(url, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'AIONexus' } });
      if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 1500)); r = await pedir(url, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'AIONexus' } }); }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const limpio = limpiarTextoSub(decodificar(Buffer.from(await r.arrayBuffer()).subarray(0, 3_000_000)));
      if (!limpio) return null;
      v = limpio; almacen.guardar(clave, v);
    }
    return { info: v.info, nombre: `${clave}.${v.ext}` };
  };
}

// ── Elección ────────────────────────────────────────────────────────────────
/** Número de OpenSubtitles: V3 lo manda solo («123»), V3+ como «v3+|123|nombre». */
const idOpenSubs = (s: Subtitulo) => String(s.id ?? '').match(/^(?:v3\+\|)?(\d+)(?:\||$)/)?.[1];
const ORIGENES: [RegExp, string][] = [[/blu-?ray|b[dr]-?rip|remux|(?<![a-z])bd(?![a-z])/, 'bd'], [/web-?dl|web-?rip|(?<![a-z])web(?![a-z])|amzn|(?<![a-z])(?:nf|dsnp|hmax|cr)(?![a-z])/, 'web'], [/hdtv|(?<![a-z])tv-?rip/, 'tv'], [/dvd/, 'dvd']];
const origen = (t: string) => ORIGENES.find(([re]) => re.test(t))?.[1];
const grupo = (t: string) => t.replace(/\.(?:mkv|mp4|avi|srt|ass|vtt|m4v|ts)$/i, '').match(/-\s*([a-z0-9]{3,20})(?:\[[^\]]*\])?$/i)?.[1]?.toLowerCase();

/** Qué tan probable es que vaya a tiempo con el archivo que se reproduce. */
export function parecido(s: Subtitulo, archivo?: string): number {
  if (s.m === 'h' || s.moviehash) return 100;
  if (!archivo) return 0;
  const a = archivo.toLowerCase(), nombres = [s.title, s.subtitleFileName, s.movieReleaseName].filter(Boolean).map((x) => String(x).toLowerCase());
  const g = grupo(a), o = origen(a);
  let p = 0;
  for (const n of nombres) {
    let q = 0;
    if (g && (grupo(n) === g || new RegExp(`(?<![a-z0-9])${g}(?![a-z0-9])`).test(n))) q += 50;
    const on = origen(n);
    if (o && on) q += o === on ? 20 : -10;
    p = Math.abs(q) > Math.abs(p) ? q : p;
  }
  return p;
}

export interface OpcionesSubtitulos {
  /** En orden: 'Latino', 'Spanish', 'English'… Los demás no se muestran. */
  idiomas: string[];
  /** Cuántos completos por idioma. */
  maximo: number;
  /** Archivo que se reproduce, para elegir los que van a tiempo con él. */
  archivo?: string;
  /** Idiomas que el archivo ya trae completos y bien marcados: de esos basta uno de respaldo. */
  integrados?: string[];
  limiteMs?: number;
  /** Lista terminada por detrás cuando se pasó del tope. */
  alCompletar?: (subs: Subtitulo[]) => void;
  /** Dirección propia de un texto ya leído. */
  urlDe: (nombre: string) => string;
}
interface Candidato { s: Subtitulo; idioma: string; puntos: number; orden: number; leido?: Lectura | null; fallo?: boolean }

export async function elegirSubtitulos(subs: Subtitulo[], leer: (url: string) => Promise<Lectura | null>, o: OpcionesSubtitulos): Promise<Subtitulo[]> {
  const familias = [...new Set(o.idiomas.map(familia))];
  const vistos = new Map<string, Candidato>(), grupos = new Map<string, Candidato[]>(familias.map((f) => [f, []]));
  subs.forEach((s, orden) => {
    const idioma = idiomaDeCodigo(s.lang);
    if (!s.url || !idioma || !grupos.has(familia(idioma))) return;
    const claves = [idOpenSubs(s) && `os:${idOpenSubs(s)}`, claveUrl(s.url)].filter(Boolean) as string[];
    const puntos = parecido(s, o.archivo) + (idioma === 'Latino' && o.idiomas.includes('Latino') ? 15 : 0) + (s.from_trusted ? 5 : 0) - (s.ai_translated ? 30 : 0);
    const igual = claves.map((k) => vistos.get(k)).find(Boolean);
    // El mismo archivo desde dos addons: se queda uno, con lo mejor que se sabe de él.
    if (igual) { if (idioma === 'Latino') igual.idioma = 'Latino'; igual.puntos = Math.max(igual.puntos, puntos); return; }
    const c: Candidato = { s, idioma, puntos, orden };
    for (const k of claves) vistos.set(k, c);
    grupos.get(familia(idioma))!.push(c);
  });
  for (const l of grupos.values()) l.sort((a, b) => b.puntos - a.puntos || a.orden - b.orden);

  // Se leen pocos y de a tres: OpenSubtitles rechaza (429) las ráfagas.
  const cola: Candidato[] = [];
  const tope = (f: string) => (f === 'Spanish' ? 4 * o.maximo + 4 : o.maximo + 2);
  for (let i = 0; i < 40; i++) for (const f of familias) { const c = grupos.get(f)![i]; if (c && i < tope(f)) cola.push(c); }
  let sig = 0;
  const lector = async () => { while (sig < cola.length) { const c = cola[sig++]; try { c.leido = await leer(c.s.url!); } catch { c.fallo = true; } } };
  const todos = Promise.all([lector(), lector(), lector()]).then(() => true);
  if (o.limiteMs) {
    let reloj: NodeJS.Timeout | undefined;
    const aTiempo = await Promise.race([todos, new Promise<boolean>((ok) => { reloj = setTimeout(() => ok(false), o.limiteMs); })]);
    clearTimeout(reloj);
    if (!aTiempo) void todos.then(() => o.alCompletar?.(armar(grupos, o)));
  } else await todos;
  return armar(grupos, o);
}

function armar(grupos: Map<string, Candidato[]>, o: OpcionesSubtitulos): Subtitulo[] {
  const salida: Subtitulo[] = [], forzados: Subtitulo[] = [], usados = new Set<string>();
  const poner = (c: Candidato, idioma: string, extra: string[], lista: Subtitulo[]) => {
    const base = [idioma === 'Spanish' && c.leido?.info.variante === 'castellano' ? 'Castellano' : NOMBRE[idioma], ...extra].join(' · ');
    let id = base;
    for (let n = 2; usados.has(id); n++) id = `${base} · ${n}`;
    usados.add(id);
    lista.push({ id, lang: CODIGO_SALIDA[idioma], url: c.leido ? o.urlDe(c.leido.nombre) : c.s.url, label: id });
  };
  for (const [f, lista] of grupos) {
    const leidos = lista.filter((c) => c.leido);
    const maximo = Math.max(0, ...leidos.map((c) => c.leido!.info.lineas));
    const esForzado = (c: Candidato) => { const n = c.leido!.info.lineas; return n < 15 || (maximo >= 150 && n < 0.25 * maximo && n < 250); };
    const completos = leidos.filter((c) => !esForzado(c)).map((c) => {
      const i = c.leido!.info, sdh = i.sdh >= Math.max(8, 0.04 * i.lineas);
      // Mitades («CD 1») y versiones recortadas, al final.
      return { c, sdh, puntos: c.puntos - (i.lineas < 0.7 * maximo ? 60 : 0) - (sdh ? 12 : 0) };
    }).sort((a, b) => b.puntos - a.puntos || a.c.orden - b.c.orden);
    const deIdioma = (c: Candidato) => (f !== 'Spanish' ? f : c.leido!.info.variante === 'castellano' ? 'Spanish' : c.leido!.info.variante === 'latino' || c.idioma === 'Latino' ? 'Latino' : 'Spanish');
    for (const idioma of o.idiomas.filter((x) => familia(x) === f)) {
      const cupo = o.integrados?.includes(idioma) ? 1 : o.maximo;
      const suyos = completos.filter((x) => deIdioma(x.c) === idioma).slice(0, cupo);
      for (const x of suyos) poner(x.c, idioma, [...(x.c.puntos >= 50 ? ['Tu versión'] : []), ...(x.sdh ? ['SDH'] : []), ...(x.c.s.ai_translated ? ['Traducción automática'] : [])], salida);
    }
    // Si no se pudo leer ninguno a tiempo, mejor ofrecer los más probables que nada.
    if (!leidos.length) for (const c of lista.filter((c) => c.leido === undefined).slice(0, o.maximo)) poner(c, o.idiomas.includes(c.idioma) ? c.idioma : f, [], salida);
    if (f === 'Spanish') {
      const z = leidos.find((c) => esForzado(c) && c.leido!.info.lineas >= 2 && o.idiomas.includes(deIdioma(c)) && c.leido!.info.lineas < maximo);
      if (z) poner(z, deIdioma(z), ['Forzado'], forzados);
    }
  }
  const orden = (s: Subtitulo) => { const i = o.idiomas.findIndex((x) => CODIGO_SALIDA[x] === s.lang); return i < 0 ? 99 : i; };
  return [...salida.map((s, i) => ({ s, i })).sort((a, b) => orden(a.s) - orden(b.s) || a.i - b.i).map((x) => x.s), ...forzados];
}

/** Idiomas de los que el archivo ya trae una pista completa bien marcada. */
export function idiomasIntegrados(pistas: { lang: string; etiqueta: string; lineas: number | null; forzado?: boolean }[]): string[] {
  const out = new Set<string>();
  for (const p of pistas) {
    if (p.forzado || /for[zc]|sign/i.test(p.etiqueta) || (p.lineas != null && p.lineas < 100)) continue;
    const i = idiomaDeCodigo(p.lang);
    if (!i) continue;
    out.add(i === 'Spanish' && /latin|latam|\bla\b|419|m[eé]x/i.test(p.etiqueta) ? 'Latino' : i);
  }
  return [...out];
}
