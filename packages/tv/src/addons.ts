/**
 * Canales de los addons instalados: se detectan por su manifiesto (catálogos de TV y videos para ellos) y se unen con
 * los de las listas M3U. El enlace del addon puede llevar llaves: aquí solo se guarda su id, nunca el enlace.
 */
import type { Entrada } from './listas.js';
import { REGLAS } from './reglas/index.js';
import { UA } from './hls.js';

export interface AddonTv { id: string; nombre: string; /** Enlace del manifiesto. */ url: string }
export interface CatalogoTv { type: string; id: string; nombre: string; buscar: boolean; soloBuscar: boolean }
/** Ajuste por addon; sin ajuste = automático (catálogos de los países elegidos). */
export interface AjusteAddon { activo: boolean; catalogos?: string[]; sinDeportes?: boolean; buscar?: boolean }
export interface AddonDetectado extends AddonTv { catalogos: CatalogoTv[] }

const base = (u: string) => u.replace(/\/manifest\.json(\?.*)?$/, '');
const TIPOS = new Set(['tv', 'channel']);
export function catalogosDeTv(m: any): CatalogoTv[] {
  const videos = (m?.resources ?? []).some((r: any) => (r === 'stream' && (m.types ?? []).some((t: string) => TIPOS.has(t))) || (r?.name === 'stream' && (r.types ?? m.types ?? []).some((t: string) => TIPOS.has(t))));
  if (!videos) return [];
  return (m.catalogs ?? []).filter((c: any) => TIPOS.has(c?.type) && c.id).flatMap((c: any) => {
    const ex: any[] = [...(c.extra ?? []), ...(c.extraSupported ?? []).map((name: string) => ({ name, isRequired: (c.extraRequired ?? []).includes(name) }))], pide = ex.filter((e) => e?.isRequired).map((e) => e.name);
    return pide.some((n) => n !== 'search') ? [] : [{ type: c.type, id: String(c.id), nombre: String(c.name || c.id), buscar: ex.some((e) => e?.name === 'search'), soloBuscar: pide.includes('search') }];
  });
}

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ISO = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
/** ¿Un nombre o catálogo es de los países elegidos? Por su código o su nombre en varios idiomas. */
export function marcaDe(paises: string[]): RegExp {
  const xs = paises.flatMap((p) => [p, ...(p === 'GB' ? ['UK'] : []), ...['en', 'es', 'fr', 'de', 'pt', 'it'].map((l) => new Intl.DisplayNames([l], { type: 'region' }).of(p) ?? p)]);
  return new RegExp(`(?<![\\p{L}\\p{N}])(${[...new Set(xs.map(escapar))].join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}
// Transmisiones de un solo evento: no son canales.
const EVENTO = /\bppv\b|pay.?per.?view|\bevent(o|s|os)?\b|live now|en vivo ahora|\bliga\b|\bleague\b/i;
/** Catálogos que se usan sin tocar nada: los de los países elegidos; si ninguno dice país, todos. */
export function catalogosAutomaticos(cs: CatalogoTv[], paises: string[]): string[] {
  const m = marcaDe(paises), xs = cs.filter((c) => !c.soloBuscar && !EVENTO.test(c.nombre)), suyos = xs.filter((c) => m.test(c.nombre.replace(/_/g, ' ')) || m.test(c.id.replace(/[-_.]/g, ' ')));
  return (suyos.length ? suyos : xs).map((c) => c.id);
}

/** «📺 MX | CANAL 5 ᴿᴬᵂ» → { pais: 'MX', nombre: 'CANAL 5' }. */
export function nombreDeAddon(s: string): { prefijo: string; nombre: string } {
  let n = s.normalize('NFKC').replace(/^[^\p{L}\p{N}+(]+/u, '').trim();
  const m = /^([A-Z][A-Z&]{1,4}(?:\s[A-Z]{2})?)\s*[|┃:]\s*(.+)$/u.exec(n);
  if (m) n = m[2];
  for (let i = 0; i < 2; i++) n = n.replace(/\s*[[(]?\b(raw|fhd|uhd|hevc|h\.?265|hd|sd|4k|\d{3,4}p)\b[\])]?\s*$/i, '');
  return { prefijo: m?.[1] ?? '', nombre: n.replace(/\s+opc\.?\s*\d+$/i, '').trim() };
}
export type Pertenece = 'si' | 'no' | 'si-conocido';
/** Si una entrada va: su prefijo manda; sin prefijo, lo que diga el catálogo; en la duda, solo canales ya conocidos. */
export function pertenece(prefijo: string, catalogoDelPais: boolean, paises: string[]): Pertenece {
  const p = prefijo.split(' ')[0], propio = (x: string) => paises.includes(x) || (x === 'UK' && paises.includes('GB'));
  if (!p) return catalogoDelPais ? 'si' : 'si-conocido';
  if (propio(p) || marcaDe(paises).test(p)) return 'si';
  if (paises.some((c) => REGLAS[c]?.prefijosAfines?.includes(p))) return 'si-conocido';
  // «VIX |» dentro del catálogo de México es una marca, no un país.
  let pais = p === 'UK' || p === 'USA' || p === 'ARG' || p === 'ESP'; try { pais ||= p.length === 2 && !!ISO.of(p); } catch { /* no es un código */ }
  return pais || !catalogoDelPais ? 'no' : 'si';
}

/** Resultados de una búsqueda: primero la señal de los países elegidos, luego las de su región en el orden de sus reglas. */
export function porPais(hs: Hallado[], paises: string[]): Hallado[] {
  const afines = paises.flatMap((p) => REGLAS[p]?.prefijosAfines ?? []), rango = (h: Hallado) => { const p = nombreDeAddon(h.nombre).prefijo.split(' ')[0]; if (paises.includes(p) || (p === 'UK' && paises.includes('GB'))) return 0; const i = afines.indexOf(p); return i < 0 ? 99 : i + 1; };
  return hs.map((h) => ({ h, r: rango(h) })).sort((a, b) => a.r - b.r).map((x) => x.h);
}

export interface Hallado { id: string; type: string; nombre: string; logo: string; generos: string[] }
interface Guardado { t: number; metas: Hallado[] }
const H = 3600e3, dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
class Limite extends Error {}

/** Cliente de los addons: pocas peticiones, espaciadas y guardadas; con un 429 descansa. */
export class AddonsTv {
  private estado = new Map<string, { pausa: number }>(); private manifiestos = new Map<string, { t: number; v: CatalogoTv[] }>(); private videos = new Map<string, { t: number; v: { url: string; headers: Record<string, string> }[] }>();
  cache: Record<string, Guardado> = {};
  constructor(private lista: () => AddonTv[], private espera = 1500, private pedirUrl: typeof fetch = (u, i) => fetch(u, i)) {}
  disponible(id: string) { return (this.estado.get(id)?.pausa ?? 0) <= Date.now() && this.lista().some((a) => a.id === id); }
  private pausar(id: string, ms: number) { this.estado.set(id, { pausa: Date.now() + ms }); }
  private async pedir(id: string, ruta: string, ms = 20_000): Promise<any> {
    const a = this.lista().find((x) => x.id === id);
    if (!a) throw new Error('addon no disponible');
    if (!this.disponible(id)) throw new Limite('en pausa');
    const r = await this.pedirUrl(`${base(a.url)}${ruta}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(ms) });
    if (r.status === 429) { await r.body?.cancel(); this.pausar(id, Math.min(H, Math.max(600, Number(r.headers.get('retry-after')) || 0) * 1000)); throw new Limite('límite de peticiones'); }
    if (!r.ok) { await r.body?.cancel(); throw new Error(`HTTP ${r.status}`); }
    return r.json();
  }
  /** Addons instalados que ofrecen canales. */
  async detectar(): Promise<AddonDetectado[]> {
    const xs = await Promise.all(this.lista().map(async (a) => {
      let c = this.manifiestos.get(a.id);
      if (!c || Date.now() - c.t > H) try { c = { t: Date.now(), v: catalogosDeTv(await this.pedir(a.id, '/manifest.json', 10_000)) }; this.manifiestos.set(a.id, c); } catch { /* lo último conocido */ }
      return { ...a, catalogos: c?.v ?? [] };
    }));
    return xs.filter((a) => a.catalogos.length);
  }
  private async pagina(id: string, c: CatalogoTv, extra: string): Promise<Hallado[]> {
    const j = await this.pedir(id, `/catalog/${c.type}/${encodeURIComponent(c.id)}${extra ? `/${extra}` : ''}.json`, 45_000);
    return (Array.isArray(j?.metas) ? j.metas : []).filter((m: any) => m?.id && m?.name).map((m: any) => ({ id: String(m.id), type: String(m.type || c.type), nombre: String(m.name), logo: String(m.logo || m.poster || ''), generos: (m.genres ?? []).map(String) }));
  }
  /** Todos los canales de un catálogo, guardados 12 h; si el addon falla, los últimos conocidos. */
  async catalogo(id: string, c: CatalogoTv): Promise<Hallado[]> {
    const k = `${id}|${c.id}`, g = this.cache[k];
    if (g && Date.now() - g.t < 12 * H) return g.metas;
    try {
      const out = new Map<string, Hallado>();
      for (let n = 0; n < 15; n++) {
        const xs = await this.pagina(id, c, out.size ? `skip=${out.size}` : ''), antes = out.size;
        for (const x of xs) out.set(x.id, x);
        if (out.size === antes || xs.length < 20) break;
        await dormir(this.espera);
      }
      this.cache[k] = { t: Date.now(), metas: [...out.values()] };
    } catch (e) { if (!g) throw e; }
    return this.cache[k]?.metas ?? g?.metas ?? [];
  }
  /** Un canal por su nombre, guardado 7 días. `null` = no se pudo preguntar. */
  async buscar(id: string, c: CatalogoTv, q: string, soloGuardado = false): Promise<{ metas: Hallado[]; pedido: boolean } | null> {
    const k = `${id}|${c.id}|${q}`, g = this.cache[k];
    if (g && Date.now() - g.t < 7 * 24 * H) return { metas: g.metas, pedido: false };
    if (soloGuardado) return null;
    try { await dormir(this.espera); const metas = await this.pagina(id, c, `search=${encodeURIComponent(q)}`); this.cache[k] = { t: Date.now(), metas }; return { metas, pedido: true }; }
    catch (e) { if (e instanceof Limite) throw e; return null; }
  }
  podar(ids: Set<string>) { for (const [k, g] of Object.entries(this.cache)) if (!ids.has(k.split('|')[0]) || Date.now() - g.t > 14 * 24 * H) delete this.cache[k]; }

  /** Enlaces de un canal, el de más resolución primero. Se piden solo al reproducir. */
  async abrir(ref: string): Promise<{ url: string; headers: Record<string, string> }[]> {
    const hit = this.videos.get(ref);
    if (hit && Date.now() - hit.t < 5 * 60e3) return hit.v;
    const { a, t, i } = leerRef(ref);
    let j: any;
    try { j = await this.pedir(a, `/stream/${encodeURIComponent(t)}/${encodeURIComponent(i)}.json`); } catch (e) { if (!(e instanceof Limite)) this.pausar(a, 5 * 60e3); throw e; }
    const alto = (s: any) => Math.min(1080, Number(/(\d{3,4})p/i.exec(`${s.behaviorHints?.filename ?? ''} ${s.name ?? ''} ${s.title ?? s.description ?? ''}`)?.[1] ?? 0));
    const v = (j?.streams ?? []).filter((s: any) => /^https?:/i.test(s?.url ?? '')).sort((x: any, y: any) => alto(y) - alto(x)).slice(0, 5).map((s: any) => ({ url: String(s.url), headers: { ...(s.behaviorHints?.proxyHeaders?.request ?? {}) } }));
    if (!v.length) throw new Error('sin enlaces');
    if (this.videos.size > 500) this.videos.clear();
    this.videos.set(ref, { t: Date.now(), v }); return v;
  }
}
export const refDe = (a: string, t: string, i: string) => [a, t, i].map(encodeURIComponent).join('/');
export function leerRef(r: string) { const [a = '', t = '', i = ''] = r.split('/').map(decodeURIComponent); return { a, t, i }; }

const DIFERIDO = /[-–+]\s*\d\s*h(ora|r)?s?\b|\b\d\s*horas?\b/i;
/** Canales de un addon como entradas de lista: así pasan por las mismas reglas (país, locales, repetidos) que las M3U. */
export function entradasDeAddon(addon: string, hs: Hallado[], delPais: boolean, paises: string[], conocido: (nombre: string) => boolean): Entrada[] {
  return hs.flatMap((h) => {
    const { prefijo, nombre } = nombreDeAddon(h.nombre), plano = nombre.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
    if (!nombre || EVENTO.test(h.nombre) || DIFERIDO.test(nombre) || paises.some((p) => REGLAS[p]?.fueraDeAddons?.test(plano))) return [];
    const va = pertenece(prefijo, delPais, paises);
    if (va === 'no' || (va === 'si-conocido' && !conocido(nombre))) return [];
    return [{ nombre, tvg: '', logo: h.logo, grupo: h.generos[0] ?? '', url: `addon:${refDe(addon, h.type, h.id)}`, headers: {} }];
  });
}
