/** Guía de programación: lee guías públicas por país y las pasa a los canales propios. Portado de iptv-mx (epg.py). */
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { REGLAS } from './reglas/index.js';
import { Nombres, type Canal } from './listas.js';

export interface Programa { ini: number; fin: number; t: string; d: string }
export type Guia = Record<string, Programa[]>;
/** Las que no terminan en «1» en el sitio. */
const NUMERO: Record<string, number> = { BE: 2, CA: 2, PH: 2, SA: 2, US: 2 };
export const guiasDe = (paises: string[]) => paises.flatMap((p) => { const c = p === 'GB' ? 'UK' : p; return [`https://epgshare01.online/epgshare01/epg_ripper_${c}${NUMERO[c] ?? 1}.xml.gz`, `https://i.mjh.nz/PlutoTV/${p.toLowerCase()}.xml.gz`]; });

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const texto = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(e.slice(e[1] === 'x' ? 2 : 1), e[1] === 'x' ? 16 : 10) || 32)) : ENT[e] ?? m)).trim();
const atr = (s: string, k: string) => texto(new RegExp(`\\b${k}="([^"]*)"`).exec(s)?.[1] ?? '');
const etq = (s: string, k: string) => texto(new RegExp(`<${k}\\b[^>]*>([\\s\\S]*?)</${k}>`).exec(s)?.[1] ?? '');
export function fechaXmltv(v: string): number {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*([+-])?(\d\d)?(\d\d)?/.exec(v);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) - (m[7] === '-' ? -1 : 1) * (+(m[8] ?? 0) * 60 + +(m[9] ?? 0)) * 60000;
}

export function emparejador(canales: Iterable<Canal>, paises: string[]) {
  const nom = new Nombres(paises), g = paises.map((p) => REGLAS[p]?.guia).filter((x) => !!x), apodos: Record<string, string> = Object.assign({}, ...g.map((x) => x.apodos ?? {}));
  const claves = (n: string) => {
    const out = new Set<string>();
    for (let x of [n, ...[...n.matchAll(/\(([^)]+)\)/g)].map((m) => m[1])]) {
      for (const r of g) if (r.quitar) x = x.replace(r.quitar, ' ');
      for (const p of x.replace(/\(.*?\)/g, ' ').split(/\s+-\s+/)) { let k = nom.canon(p).replace(/nacional/g, ''); k = Object.hasOwn(apodos, k) ? apodos[k] : k; if (k.length >= 2 || /^\d$/.test(k)) out.add(k); }
    }
    return out;
  };
  const porClave = new Map<string, string>(), porPluto = new Map<string, string>(), usados = new Set<string>();
  for (const c of canales) { for (const k of claves(c.nombre)) if (!porClave.has(k)) porClave.set(k, c.id); for (const f of c.fuentes) { const m = /(?:plu-|\/channel\/)([0-9a-f]{24})/.exec(f.url); if (m) porPluto.set(m[1], c.id); } }
  return (id: string, nombres: string[]): string | undefined => {
    const ks = nombres.flatMap((n) => [...claves(n)]);
    // «Azteca 7 (XHLAT) Nuevo Laredo»: el nombre propio como inicio, solo si es largo.
    const r = porPluto.get(id) ?? ks.map((k) => porClave.get(k)).find(Boolean) ?? ks.map((k) => [...porClave].find(([x, c]) => x.length >= 6 && k.startsWith(x) && !usados.has(c))?.[1]).find(Boolean);
    if (!r || usados.has(r)) return undefined;
    usados.add(r); return r;
  };
}
/** Lee un XMLTV por partes: solo guarda lo de canales propios y de las próximas 48 h. */
export async function leerXmltv(flujo: AsyncIterable<Buffer | string>, empareja: ReturnType<typeof emparejador>, guia: Guia, ahora = Date.now()) {
  const dec = new TextDecoder(), ids = new Map<string, string>(); let resto = '';
  for await (const p of flujo) {
    resto += typeof p === 'string' ? p : dec.decode(p, { stream: true });
    let i = 0;
    for (const m of resto.matchAll(/<(channel|programme)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
      i = m.index + m[0].length;
      if (m[1] === 'channel') { const id = atr(m[2], 'id'), c = empareja(id, [...m[3].matchAll(/<display-name[^>]*>([\s\S]*?)<\/display-name>/g)].map((x) => texto(x[1]))); if (c) ids.set(id, c); continue; }
      const c = ids.get(atr(m[2], 'channel'));
      if (!c) continue;
      const ini = fechaXmltv(atr(m[2], 'start')), fin = fechaXmltv(atr(m[2], 'stop'));
      if (fin > ahora - 3 * 3600e3 && ini < ahora + 48 * 3600e3) (guia[c] ??= []).push({ ini, fin, t: etq(m[3], 'title'), d: etq(m[3], 'desc').slice(0, 280) });
    }
    resto = resto.slice(i);
    if (resto.length > 2_000_000) resto = resto.slice(-100_000); // etiqueta sin cerrar
  }
}
/** Tope de una guía ya descomprimida. */
const MAX_GUIA = 2 ** 30;
export async function armarGuia(canales: Canal[], paises: string[], log: (m: string) => void): Promise<Guia> {
  const guia: Guia = {}, empareja = emparejador(canales, paises);
  for (const u of guiasDe(paises)) try {
    const r = await fetch(u, { signal: AbortSignal.timeout(180_000) });
    if (!r.ok || !r.body) { await r.body?.cancel(); if (r.status !== 404) log(`guía ${new URL(u).host}: HTTP ${r.status}`); continue; }
    const gz = createGunzip(), src = Readable.fromWeb(r.body as any); src.on('error', (e) => gz.destroy(e));
    let leido = 0; gz.on('data', (p: Buffer) => { if ((leido += p.length) > MAX_GUIA) gz.destroy(new Error('guía demasiado grande')); });
    await leerXmltv(src.pipe(gz), empareja, guia);
  } catch (e: any) { log(`guía ${new URL(u).host}: ${e?.message}`); }
  for (const l of Object.values(guia)) l.sort((a, b) => a.ini - b.ini);
  return guia;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]};`).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const fecha = (t: number) => `${new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14)} +0000`;
export const escribirXmltv = (cs: { id: string; nombre: string }[], g: Guia) => `<?xml version="1.0" encoding="UTF-8"?>\n<tv generator-info-name="AIONexus">\n${cs.filter((c) => g[c.id]).map((c) => `<channel id="${esc(c.id)}"><display-name>${esc(c.nombre)}</display-name></channel>\n`).join('')}${cs.flatMap((c) => (g[c.id] ?? []).map((p) => `<programme start="${fecha(p.ini)}" stop="${fecha(p.fin)}" channel="${esc(c.id)}"><title>${esc(p.t)}</title>${p.d ? `<desc>${esc(p.d)}</desc>` : ''}</programme>\n`)).join('')}</tv>\n`;
