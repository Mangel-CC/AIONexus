/**
 * Junta listas M3U en un catálogo sin repetidos para los países elegidos. Los datos de cada canal (país, categorías,
 * cobertura, logo) son los de iptv-org; lo propio de un país va en `reglas/`. Portado de iptv-mx (listas.py).
 */
import { REGLAS, type ReglasPais } from './reglas/index.js';

export interface Fuente { url: string; headers: Record<string, string>; titulo: string; /** Lista de la que salió. */ lista: string; /** Solo si las demás fallan. */ ultima?: boolean }
export interface Canal { id: string; nombre: string; logo: string; cats: string[]; fuentes: Fuente[]; /** Id de iptv-org, si `id` no lo es. */ iptv?: string }
export interface Entrada { nombre: string; tvg: string; logo: string; grupo: string; url: string; headers: Record<string, string> }
export interface CanalOrg { id: string; name: string; alt_names?: string[]; country: string; categories?: string[]; is_nsfw?: boolean; closed?: string | null }
export interface DatosOrg { channels: CanalOrg[]; feeds: { channel: string; broadcast_area?: string[] }[]; regions: { code: string; countries: string[] }[] }
export interface ListaTv { url: string; /** Tomar solo las entradas de los países elegidos. */ filtrar?: boolean }

const sinAcentos = (s: string) => s.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase();
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function leerM3u(txt: string): Entrada[] {
  const out: Entrada[] = [];
  let cur: Entrada | null = null;
  for (const cruda of txt.split(/\r\n|\r|\n/)) {
    const ln = cruda.trim();
    if (ln.startsWith('#EXTINF')) {
      const a = Object.fromEntries([...ln.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
      let nombre = ln.includes(',') ? ln.slice(ln.lastIndexOf(',') + 1).trim() : '';
      if (!nombre || nombre.startsWith('#EXTINF') || nombre.includes('="')) nombre = a['tvg-name'] ?? '';
      cur = { nombre, tvg: a['tvg-id'] ?? '', logo: a['tvg-logo'] ?? '', grupo: a['group-title'] ?? '', url: '', headers: {} };
    } else if (ln.startsWith('#EXTVLCOPT:') && cur) {
      const i = ln.indexOf('='), k = ln.slice(11, i), v = ln.slice(i + 1);
      if (k === 'http-referrer') cur.headers.Referer = v;
      if (k === 'http-user-agent') cur.headers['User-Agent'] = v;
    } else if (ln && !ln.startsWith('#') && cur) { cur.url = ln; out.push(cur); cur = null; }
  }
  return out;
}

/** Comparar nombres de canales según los países elegidos. */
/** Códigos de idioma (ISO 639-2) que algunas listas ponen delante: «SPA | HBO», «GER: Arte». Sin los que también son de un país (FRA, ITA…). */
const CODIGO_IDIOMA: Record<string, string> = { es: 'SPA', en: 'ENG', fr: 'FRE', de: 'GER', pt: 'POR', nl: 'DUT', ar: 'ARA', el: 'GRE', ro: 'RUM', cs: 'CZE', zh: 'CHI' };
export class Nombres {
  private ruido: RegExp; private prefijo: RegExp; private suelto: RegExp | null; private sufijo: RegExp;
  private apodos: Record<string, string>; private finales: Record<string, string>;
  readonly nombres: Record<string, string>; readonly generos: Record<string, string>; readonly prioridad: string[]; readonly abiertos: Set<string>; readonly cerrados: Set<string>;
  constructor(readonly paises: string[]) {
    const r = paises.map((p) => REGLAS[p]).filter((x): x is ReglasPais => !!x), junta = (f: (x: ReglasPais) => Record<string, string> | undefined) => Object.assign({}, ...r.map((x) => f(x) ?? {}));
    // «FR | TF1», «FRANCE: TF1», «MEX - Canal 5»: código o nombre del país antes de un separador.
    const pais = paises.flatMap((p) => [p, ...(p === 'GB' ? ['UK'] : p === 'MX' ? ['MEX', 'México', 'Mexico'] : []), ...['en', 'es', 'fr', 'de', 'pt', 'it'].map((l) => new Intl.DisplayNames([l], { type: 'region' }).of(p) ?? p)]);
    const idiomas = paises.map((p) => CODIGO_IDIOMA[new Intl.Locale('und', { region: p }).maximize().language]).filter(Boolean);
    const alt = [...new Set([...pais, ...idiomas].map(escapar))].sort((a, b) => b.length - a.length).join('|');
    this.prefijo = new RegExp(`^\\s*(${alt})\\s*[|:\\-]\\s*`, 'i');
    this.ruido = new RegExp(`\\b(${['hd', 'fhd', 'sd', 'uhd', '4k', 'tv', 'canal', 'channel', 'en vivo', 'live', 'backup', 'alt', '\\d{3,4}p', ...r.flatMap((x) => x.ruido ?? [])].join('|')})\\b`, 'g');
    const sueltos = r.map((x) => x.prefijosSueltos).filter(Boolean).join('|');
    this.suelto = sueltos ? new RegExp(`^\\s*(${sueltos})\\s*[:|]?\\s+`, 'i') : null;
    this.sufijo = new RegExp(`(${[...r.map((x) => x.sufijos).filter(Boolean), 'uhd'].join('|')})$`);
    this.apodos = junta((x) => x.apodos); this.finales = junta((x) => x.apodosFinales); this.nombres = junta((x) => x.nombres); this.generos = junta((x) => x.generos);
    this.prioridad = r.flatMap((x) => x.prioridad ?? []); this.abiertos = new Set(r.flatMap((x) => x.abiertos ?? [])); this.cerrados = new Set(r.flatMap((x) => x.cerrados ?? []));
  }
  /** Clave de comparación: minúsculas, sin acentos, calidad ni palabras de relleno. */
  norm(s: string): string {
    const x = s.replace(this.prefijo, '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
    // Otros alfabetos (ТВ3, 日本テレビ) se comparan con sus propias letras; en el latino solo cuentan a-z y 0-9.
    const t = x.replace(this.ruido, ' ').replace(/[^\p{L}\p{N}]+/gu, '');
    const k = /[^\x00-\x7f]/.test(t) && /[^\x00-\u024f]/.test(t) ? t.normalize('NFC') : t.replace(/[^a-z0-9]+/g, '');
    return this.apodos[k] ?? k;
  }
  /** Nombre presentable: sin número de canal, opción, prefijo de país ni notas. */
  limpio(n: string): string {
    return n.replace(/^\s*\d{1,3}\s*[•.)\-]\s*/, '').replace(/^\s*[*@+]\s*/, '').replace(/^D\.\s*/, 'Discovery ').replace(/\s+op(t)?-?\d\b|\s+\d{1,2}\.\d\b|\s+(ma|md)$/gi, '')
      .replace(this.prefijo, '').replace(/\s*[\[(].*/, '').replace(/\s*[|✪].*$/, '').trim();
  }
  /** Clave de grupo: además junta las variantes de región e idioma del mismo canal. */
  canon(n: string): string {
    let k = this.norm(this.limpio(this.suelto ? n.replace(this.suelto, '') : n));
    for (let i = 0; i < 2; i++) k = k.replace(this.sufijo, '') || k;
    k = k.replace(/1(hora|hr|h)$/, '1h');
    k = this.finales[k] ?? k;
    return this.apodos[k] ?? k;
  }
}

/** Enlaces con usuario y contraseña de la cuenta de alguien más, filtrados en listas públicas: no se usan. */
const CUENTA_AJENA = /\/(live|movie)\/[^/]+\/[^/]+\/\d+(\.\w+)?(\?|$)|get\.php\?username=|[?&](username|password)=/;

export interface Opciones {
  paises: string[]; ocultarLocales?: boolean;
  /** Enlaces directos de un canal (por id), y los que solo se usan si los demás fallan. */
  fuentes?: Record<string, string[]>; ultimas?: Record<string, string[]>;
}
export function armarCanales(entradas: { lista: string; filtrar?: boolean; entradas: Entrada[] }[], org: DatosOrg, o: Opciones): { canales: Map<string, Canal>; locales: string[]; /** Canales nombrados en las listas pero sin un enlace que sirva. */ vacios: string[] } {
  const nom = new Nombres(o.paises), reglas = o.paises.map((p) => REGLAS[p]).filter((x): x is ReglasPais => !!x);
  // iptv-org usa «UK» para el Reino Unido.
  const paises = new Set(o.paises.map((p) => (p === 'GB' ? 'UK' : p)));
  const ch = new Map(org.channels.map((c) => [c.id, c])), areas = new Map<string, Set<string>>();
  for (const f of org.feeds) { const a = areas.get(f.channel) ?? new Set(); for (const x of f.broadcast_area ?? []) a.add(x); areas.set(f.channel, a); }
  const regiones = new Set(org.regions.filter((r) => r.countries.some((c) => paises.has(c))).map((r) => `r/${r.code}`));
  const porNombre = new Map<string, string>(), porBase = new Map<string, string>();
  const base = (s: string) => s.replace(/nacional/g, '');
  for (const c of ch.values()) if (paises.has(c.country)) {
    for (const n of [c.name, ...(c.alt_names ?? [])]) { const k = nom.norm(n); if (k && !porNombre.has(k)) porNombre.set(k, c.id); }
    porBase.set(base(nom.norm(c.name)), c.id);
  }
  const cubre = (id: string) => [...(areas.get(id) ?? [])].some((a) => regiones.has(a) || paises.has(a.slice(2).split('-')[0]));
  const marca = new RegExp(o.paises.map((p) => REGLAS[p]?.esDelPais?.source ?? `^\\s*${p}\\s*[|:\\-]|${['en', 'es', 'fr', 'de', 'pt', 'it'].map((l) => escapar(new Intl.DisplayNames([l], { type: 'region' }).of(p) ?? p)).join('|')}|${String.fromCodePoint(...[...p].map((c) => 0x1f1a5 + c.charCodeAt(0)))}`).join('|'), 'iu');
  const canales = new Map<string, Canal>(), locales: string[] = [];
  for (const l of entradas) for (const e of l.entradas) {
    if (l.filtrar && !marca.test(e.grupo) && !marca.test(e.nombre)) continue;
    let id = e.tvg.split('@')[0];
    if (!ch.has(id)) id = porNombre.get(nom.norm(nom.limpio(e.nombre))) ?? porNombre.get(nom.norm(e.nombre)) ?? '';
    const c = ch.get(id);
    const ajeno = reglas.map((r) => r.esExtranjero?.(e.nombre, id)).find((x) => x !== undefined);
    if (ajeno ?? (!!c && !paises.has(c.country) && !cubre(id))) continue;
    // Cerrado según iptv-org: su enlace de una lista ya no vale, pero si un addon lo está dando, existe.
    if (c?.is_nsfw || (c?.closed && !e.url.startsWith('addon:'))) continue;
    if (o.ocultarLocales !== false) {
      const a = [...(areas.get(id) ?? [])], texto = sinAcentos(`${c?.name ?? ''} ${e.nombre}`);
      if ((a.length && !a.some((x) => /^[cr]\//.test(x))) || reglas.some((r) => r.esLocal?.(texto)) || /regional|estatal|\blocal|\blokal|r[eé]gional/i.test(e.grupo)) { locales.push(e.nombre); continue; }
    }
    const suelta = base(nom.norm(nom.limpio(e.nombre)));
    const key = id || porBase.get(suelta) || (suelta && `n:${suelta}`);
    if (!key) continue;
    let k = canales.get(key);
    if (!k) canales.set(key, k = { id: key, nombre: c?.name || nom.limpio(e.nombre), logo: '', cats: c?.categories?.length ? c.categories : e.grupo ? [e.grupo.toLowerCase()] : [], fuentes: [] });
    if (!k.logo && e.logo) k.logo = e.logo;
    if (CUENTA_AJENA.test(e.url) || !/^(https?:\/\/|addon:)/i.test(e.url)) continue;
    if (!k.fuentes.some((f) => f.url === e.url)) k.fuentes.push({ url: e.url, headers: e.headers, lista: l.lista, titulo: e.nombre });
  }
  const juntos = juntar(canales, nom), con = new Set([...juntos.values()].map((c) => nom.canon(c.nombre)));
  const vacios = [...canales.values()].filter((c) => !c.fuentes.length && !con.has(nom.canon(c.nombre))).map((c) => c.nombre);
  for (const c of juntos.values()) if (c.id.startsWith('n:')) { const i = porNombre.get(nom.norm(nom.limpio(c.nombre))); if (i) c.iptv = i; }
  for (const [x, ultima] of [[o.fuentes, false], [o.ultimas, true]] as const) for (const [id, urls] of Object.entries(x ?? {})) {
    const c = juntos.get(id);
    for (const url of c ? urls : []) if (!c!.fuentes.some((f) => f.url === url)) c!.fuentes.push({ url, headers: {}, lista: '', titulo: c!.nombre, ...(ultima ? { ultima } : {}) });
  }
  for (const [id, c] of juntos) if (nom.cerrados.has(nom.canon(c.nombre))) juntos.delete(id);
  return { canales: juntos, locales, vacios };
}

/** Logos de canales que iptv-org solo conoce en otro país («Space», «VH1»): mismo nombre, primero de un país con el mismo idioma. */
export function logosPorNombre(sin: Canal[], org: DatosOrg & { logos: Record<string, string[]>; idiomas: Record<string, string[]> }, nom: Nombres, paises: string[]): Record<string, string[]> {
  const faltan = new Map(sin.map((c) => [nom.canon(c.nombre), c.id])), hablan = new Set(paises.flatMap((p) => org.idiomas[p] ?? [])), va = new Map<string, number>(), out: Record<string, string[]> = {};
  if (faltan.size) for (const c of org.channels) {
    if (!org.logos[c.id] || c.is_nsfw) continue;
    const id = faltan.get(nom.canon(c.name)), r = (org.idiomas[c.country === 'UK' ? 'GB' : c.country] ?? []).some((i) => hablan.has(i)) ? 2 : 1;
    if (id && r > (va.get(id) ?? 0)) { va.set(id, r); out[id] = org.logos[c.id]; }
  }
  return out;
}

/** Nombres (normalizados) de los canales que iptv-org conoce de esos países. */
export function nombresConocidos(org: DatosOrg, paises: string[], nom = new Nombres(paises)): Set<string> {
  const ps = new Set(paises.map((p) => (p === 'GB' ? 'UK' : p)));
  return new Set(org.channels.filter((c) => ps.has(c.country) && !c.closed).flatMap((c) => [c.name, ...(c.alt_names ?? [])].map((n) => nom.canon(n))).filter(Boolean));
}

/** Une las variantes del mismo canal («bitMe» y «bitMe Latin America»). */
function juntar(canales: Map<string, Canal>, nom: Nombres): Map<string, Canal> {
  const grupos = new Map<string, Canal[]>(), out = new Map<string, Canal>();
  for (const c of canales.values()) if (c.fuentes.length) { const k = nom.canon(c.nombre); grupos.set(k, [...(grupos.get(k) ?? []), c]); }
  for (const [k, cs] of grupos) {
    cs.sort((a, b) => Number(a.id.startsWith('n:')) - Number(b.id.startsWith('n:')) || b.fuentes.length - a.fuentes.length);
    const p: Canal = { ...cs[0], fuentes: [...cs[0].fuentes] };
    for (const x of cs.slice(1)) {
      p.logo ||= x.logo; if (!p.cats.length) p.cats = x.cats;
      for (const f of x.fuentes) if (!p.fuentes.some((y) => y.url === f.url)) p.fuentes.push(f);
    }
    // «Azteca Noticias HD», «Canal Sony ONE Novelas MX»: la calidad y el país no son parte del nombre.
    p.nombre = p.nombre.replace(new RegExp(`(\\s+(fhd|uhd|hd|sd|${nom.paises.join('|')}))+$`, 'i'), '') || p.nombre;
    if (nom.nombres[k]) p.nombre = nom.nombres[k];
    // «DISNEY CHANNEL» → «Disney Channel»; las siglas cortas se quedan.
    else if (p.nombre.length > 3 && p.nombre === p.nombre.toUpperCase() && p.nombre !== p.nombre.toLowerCase())
      p.nombre = p.nombre.split(/\s+/).map((w) => (/^\p{L}+$/u.test(w) && (w.length > 3 || ['THE', 'DEL', 'LAS', 'LOS'].includes(w)) ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
    out.set(p.id, p);
  }
  return out;
}
