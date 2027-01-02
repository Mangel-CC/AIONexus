/**
 * TV en vivo incluida. No trae listas ni canales: cada instalación agrega las suyas en el panel. Con ellas arma un
 * catálogo por país, revisa las fuentes, prepara logos y guía, y sirve cada canal con cambio automático de fuente.
 */
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { armarCanales, leerM3u, logosPorNombre, Nombres, nombresConocidos, type Canal, type DatosOrg, type Entrada, type Fuente, type ListaTv } from './listas.js';
import { bajar } from './hls.js';
import { limitada, ordenarFuentes, RESOLUTORES, resolutorDe, revisarFuente, sirve, type Salud } from './fuentes.js';
import { Sesion } from './sesion.js';
import { generoDe, GENEROS } from './generos.js';
import { guardarLogo, PIEZAS, portadaDe, type Pieza, type OtraSalida } from './logos.js';
import { armarGuia, type Guia } from './guia.js';
import { idiomaCorto } from './video.js';
import { AddonsTv, catalogosAutomaticos, entradasDeAddon, leerRef, porPais, marcaDe, type AddonDetectado, type AddonTv, type AjusteAddon } from './addons.js';

export interface ConfigTv { paises: string[]; ocultarLocales: boolean; listas: ListaTv[]; fuentes?: Record<string, string[]>; ultimas?: Record<string, string[]>; /** Por id de addon; sin ajuste, automático. */ addons?: Record<string, AjusteAddon>; /** Inicio de los identificadores («tv:»); otro valor conserva los canales guardados con un addon anterior. */ prefijo?: string; /** Categorías que se muestran dentro de otra. */ juntar?: Record<string, string>; /** Categorías propias: nombre → inicio del nombre de sus canales. */ grupos?: Record<string, string> }
export interface EstadoLista { entradas?: number; error?: string }
interface Org extends DatosOrg { t: number; logos: Record<string, string[]>; idiomas: Record<string, string[]> }
/** Lo único de iptv-org que queda en memoria; el resto (32 mil canales) se lee del disco al armar el catálogo. */
interface Resto { t: number; logos: Record<string, string[]>; idiomas: string[] }
const VACIA: ConfigTv = { paises: [], ocultarLocales: true, listas: [] };
const API = 'https://iptv-org.github.io/api/', MIN = 60_000, H = 60 * MIN;
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref());
async function enParalelo<T>(xs: T[], n: number, f: (x: T) => Promise<void>) { const it = xs[Symbol.iterator](); await Promise.all(Array.from({ length: n }, async () => { for (let x = it.next(); !x.done; x = it.next()) await f(x.value); })); }

export const idUrl = (id: string) => encodeURIComponent(id);
/** Cada cuánto se revisa una fuente: sana, 30 min; caída, cada vez más espaciada (hasta 12 h). Sin uso reciente, cada 6 h. */
export function tocaRevisar(s: Salud | undefined, enUso: boolean, ahora = Date.now()): boolean {
  if (!s) return true;
  const cada = s.ok || limitada(s) ? 30 * MIN : Math.min(12 * H, 30 * MIN * 2 ** Math.min(6, (s.fallos ?? 1) - 1));
  return ahora - s.t >= (enUso ? cada : Math.max(cada, 6 * H));
}

const sitio = (f: { url: string }) => { try { return new URL(f.url).hostname; } catch { return ''; } };
/** Lo que toca revisar, con los sitios que pidieron ir despacio aparte: pocas fuentes de cada uno, las más atrasadas primero. */
export function repartir<F extends { url: string }>(fs: F[], salud: ReadonlyMap<string, Salud>, lentos: ReadonlySet<string>, tanda = 10) {
  const libres: F[] = [], porSitio = new Map<string, F[]>();
  for (const f of fs) { const h = sitio(f); if (!lentos.has(h)) libres.push(f); else porSitio.set(h, [...(porSitio.get(h) ?? []), f]); }
  return { libres, lentas: [...porSitio.values()].map((l) => l.sort((a, b) => (salud.get(a.url)?.t ?? 0) - (salud.get(b.url)?.t ?? 0)).slice(0, tanda)) };
}

export class MotorTv {
  config: ConfigTv = VACIA; canales = new Map<string, Canal>(); salud = new Map<string, Salud>(); listas: Record<string, EstadoLista> = {}; guia: Guia = {}; cargando = false; actualizado = 0;
  private resto: Resto = { t: 0, logos: {}, idiomas: [] }; private logos = new Set<string>(); private sinLogo = new Map<string, number>(); private sesiones = new Map<string, Sesion>(); private nom = new Nombres([]); private uso = 0; private vivo = false; private pendiente = false;
  /** Addons que ofrecen canales (se refresca al recargar). */ detectados: AddonDetectado[] = []; estadoAddons: Record<string, EstadoLista> = {}; readonly addons: AddonsTv;
  constructor(readonly dir: string, private log: (m: string) => void = () => {}, instalados: () => AddonTv[] = () => [], pedir?: typeof fetch, private otraSalida?: OtraSalida) {
    this.addons = new AddonsTv(instalados, undefined, pedir);
    RESOLUTORES.addon = { abrir: (r) => this.addons.abrir(r), disponible: (r) => this.addons.disponible(leerRef(r).a), sinRevisar: true };
  }

  private leer = async <T>(f: string): Promise<T | null> => readFile(join(this.dir, f), 'utf8').then((x) => JSON.parse(x) as T).catch(() => null);
  private async guardar(f: string, x: unknown) { await mkdir(this.dir, { recursive: true }); const t = join(this.dir, `${f}.tmp`); await writeFile(t, JSON.stringify(x), { mode: 0o600 }); await rename(t, join(this.dir, f)); }
  get activa() { return this.config.paises.length > 0 && (this.config.listas.length > 0 || this.usados().length > 0); }
  ajuste(id: string): AjusteAddon { return this.config.addons?.[id] ?? { activo: true }; }
  catalogosUsados(a: AddonDetectado): string[] { const c = this.ajuste(a.id).catalogos; return c ? c.filter((x) => a.catalogos.some((y) => y.id === x)) : catalogosAutomaticos(a.catalogos, this.config.paises); }
  private usados() { return this.detectados.filter((a) => this.ajuste(a.id).activo); }
  get prefijo() { const p = this.config.prefijo ?? ''; return /^[a-z]{2,12}:$/.test(p) ? p : 'tv:'; }
  async detectar() { this.detectados = await this.addons.detectar(); return this.detectados; }

  async iniciar() {
    this.config = { ...VACIA, ...(await this.leer<ConfigTv>('config.json')) }; this.nom = new Nombres(this.config.paises);
    this.salud = new Map(Object.entries((await this.leer<Record<string, Salud>>('salud.json')) ?? {}));
    this.canales = new Map(((await this.leer<Canal[]>('canales.json')) ?? []).map((c) => [c.id, c])); this.guia = (await this.leer<Guia>('guia.json')) ?? {}; this.resto = (await this.leer<Resto>('resto.json')) ?? this.resto;
    for (const f of await readdir(join(this.dir, 'logos')).catch(() => [])) if (f.endsWith('-p.png')) this.logos.add(f.slice(0, -6));
    this.addons.cache = (await this.leer<AddonsTv['cache']>('addons.json')) ?? {};
    this.vivo = true; void this.detectar().catch(() => {});
    void this.cada(12 * H, () => this.recargar()); void this.cada(H, () => this.buscarEnAddons(), 4 * MIN); void this.cada(5 * MIN, () => this.revisar(), MIN); void this.cada(6 * H, () => this.hacerGuia(), 2 * MIN); void this.cada(30 * MIN, () => this.hacerLogos(), 3 * MIN);
  }
  private async cada(ms: number, f: () => Promise<unknown>, espera = 0) { await dormir(espera); while (this.vivo) { if (this.activa) await f().catch((e) => this.log(`tarea: ${e?.message}`)); await dormir(ms); } }
  detener() { this.vivo = false; for (const s of this.sesiones.values()) s.parar(); }

  /** Guarda la configuración y vuelve a armar los canales por detrás. */
  async configurar(c: Partial<ConfigTv>) {
    const paises = this.config.paises.join();
    this.config = { ...this.config, ...c }; this.nom = new Nombres(this.config.paises); await this.guardar('config.json', this.config);
    if (paises !== this.config.paises.join()) this.guia = {};
    void (async () => { await this.recargar(); if (!this.activa || this.cargando) return; await this.hacerLogos(); await this.buscarEnAddons(); if (!Object.keys(this.guia).length) await this.hacerGuia(); await this.revisar(); })().catch((e) => this.log(`recarga: ${e?.message}`));
  }

  private async datosOrg(): Promise<Org> {
    let org = await this.leer<Org>('org.json');
    if (org && Date.now() - org.t < 7 * 24 * H) return org;
    try {
      const j = async (f: string): Promise<any[]> => JSON.parse((await bajar(`${API}${f}.json`, { ms: 120_000 })).datos.toString('utf8'));
      const channels = (await j('channels')).map((c) => ({ id: c.id, name: c.name, alt_names: c.alt_names, country: c.country, categories: c.categories, is_nsfw: c.is_nsfw, closed: c.closed }));
      const feeds = (await j('feeds')).map((f) => ({ channel: f.channel, broadcast_area: f.broadcast_area })), regions = (await j('regions')).map((r) => ({ code: r.code, countries: r.countries })), logos: Record<string, string[]> = {};
      for (const l of (await j('logos')).filter((l) => l.in_use !== false).sort((a, b) => (b.width || 0) - (a.width || 0))) if ((logos[l.channel] ??= []).length < 2) logos[l.channel].push(l.url);
      org = { t: Date.now(), channels, feeds, regions, logos, idiomas: Object.fromEntries((await j('countries')).map((c) => [c.code === 'UK' ? 'GB' : c.code, c.languages])) };
      await this.guardar('org.json', org);
    } catch (e: any) { if (!org) throw e; this.log(`datos de iptv-org sin actualizar: ${e?.message}`); }
    return org!;
  }

  async recargar(): Promise<void> {
    if (this.cargando) { this.pendiente = true; return; }
    this.cargando = true;
    try {
      const cfg = this.config;
      if (cfg.paises.length) await this.detectar();
      if (!this.activa) { this.canales = new Map(); await this.guardar('canales.json', []); return; }
      const org = await this.datosOrg(), leidas: { lista: string; filtrar?: boolean; entradas: Entrada[] }[] = [], estado: Record<string, EstadoLista> = {};
      await enParalelo(cfg.listas, 4, async (l) => {
        try { const entradas = leerM3u((await bajar(l.url, { ms: 40_000 })).datos.toString('utf8')); if (!entradas.length) throw new Error('sin canales'); leidas.push({ lista: l.url, filtrar: l.filtrar, entradas }); estado[l.url] = { entradas: entradas.length }; }
        catch (e: any) { estado[l.url] = { error: String(e?.message ?? e).slice(0, 120) }; }
      });
      const orden = new Map(cfg.listas.map((l, i) => [l.url, i])); leidas.sort((a, b) => orden.get(a.lista)! - orden.get(b.lista)!);
      this.listas = estado;
      leidas.push(...(await this.leerAddons(org, leidas, cfg)));
      // Todas fallaron (sin red): se conservan los canales que había.
      if (leidas.length || !this.canales.size) { this.canales = armarCanales(leidas, org, cfg).canales; this.actualizado = Date.now(); await this.guardar('canales.json', [...this.canales.values()]); }
      const logos: Record<string, string[]> = {}, sin: Canal[] = []; for (const c of this.canales.values()) { const l = org.logos[c.id] ?? org.logos[c.iptv ?? '']; if (l) logos[c.id] = l; else sin.push(c); }
      Object.assign(logos, logosPorNombre(sin, org, new Nombres(cfg.paises), cfg.paises));
      this.resto = { t: Date.now(), logos, idiomas: [...new Set(cfg.paises.flatMap((p) => org.idiomas[p] ?? []).map(idiomaCorto).filter(Boolean))] }; await this.guardar('resto.json', this.resto);
      const usadas = new Set([...this.canales.values()].flatMap((c) => c.fuentes.map((f) => f.url))); for (const k of this.salud.keys()) if (!usadas.has(k)) this.salud.delete(k);
      this.log(`${this.canales.size} canales de ${leidas.length - Object.values(this.estadoAddons).filter((e) => e.entradas).length}/${cfg.listas.length} listas y ${Object.keys(this.estadoAddons).length} addons`);
    } finally { this.cargando = false; }
    if (this.pendiente) { this.pendiente = false; return this.recargar(); }
  }
  /** Canales de los addons como listas; pide solo lo que no tenga guardado. */
  private async leerAddons(org: Org, listas: { lista: string; filtrar?: boolean; entradas: Entrada[] }[], cfg: ConfigTv) {
    const nom = new Nombres(cfg.paises), marca = marcaDe(cfg.paises), conocidos = nombresConocidos(org, cfg.paises, nom), previo = armarCanales(listas, org, cfg), propios = [...previo.canales.values()], out: { lista: string; entradas: Entrada[] }[] = [];
    this.vacios = previo.vacios;
    const nombres = [...propios.map((c) => c.nombre), ...previo.vacios];
    for (const n of nombres) conocidos.add(nom.canon(n));
    this.estadoAddons = {};
    for (const a of this.usados()) {
      const aj = this.ajuste(a.id), entradas: Entrada[] = [], suyos = this.catalogosUsados(a), es = (n: string) => conocidos.has(nom.canon(n)); let error = '';
      for (const c of a.catalogos.filter((c) => suyos.includes(c.id) && !c.soloBuscar)) try { entradas.push(...entradasDeAddon(a.id, await this.addons.catalogo(a.id, c), !!aj.catalogos?.includes(c.id) || marca.test(c.nombre.replace(/_/g, ' ')) || marca.test(c.id.replace(/[-_.]/g, ' ')), cfg.paises, es)); } catch (e: any) { error = String(e?.message ?? e).slice(0, 120); }
      if (aj.buscar) { const tiene = new Set(entradas.map((e) => nom.canon(e.nombre))); for (const [q, hs] of await this.hallados(a, nombres.filter((n) => !tiene.has(nom.canon(n))), nom, true)) entradas.push(...entradasDeAddon(a.id, porPais(hs, cfg.paises), false, cfg.paises, es).filter((e) => nom.canon(e.nombre) === nom.canon(q)).slice(0, 1)); }
      const van = aj.sinDeportes ? entradas.filter((e) => generoDe({ id: '', nombre: e.nombre, logo: '', cats: [], fuentes: [] }) !== 'Deportes' && !/tudn|f[uú]tbol|dazn|nfl|nba|mlb|wwe|box\b|golf|tenis|f1\b/i.test(e.nombre)) : entradas;
      this.estadoAddons[a.id] = error && !van.length ? { error } : { entradas: van.length };
      if (van.length) out.push({ lista: `addon:${a.id}`, entradas: van });
    }
    this.addons.podar(new Set(this.detectados.map((a) => a.id))); await this.guardar('addons.json', this.addons.cache);
    return out;
  }
  private async hallados(a: AddonDetectado, nombres: string[], nom: Nombres, soloGuardado: boolean) {
    const cat = a.catalogos.find((c) => c.soloBuscar) ?? a.catalogos.find((c) => c.buscar), out: [string, import('./addons.js').Hallado[]][] = []; let n = 0;
    if (cat) for (const nombre of nombres) {
      const q = nom.limpio(nombre).replace(/\b(latin america|latinoam[eé]rica|latam|hd|fhd)\b/gi, '').trim();
      if (q.length < 3 || /^pluto/i.test(q)) continue;
      const r = await this.addons.buscar(a.id, cat, q, soloGuardado);
      if (r?.metas.length) out.push([nombre, r.metas]);
      if (r?.pedido && ++n >= 120) break; // el resto, en la siguiente vuelta
    }
    return out;
  }
  /** Busca por nombre, en los addons que lo tengan activado, los canales que aún no traen ese addon: primero los que no tienen ninguna fuente que abra. */
  async buscarEnAddons() {
    const nom = new Nombres(this.config.paises); let antes = Object.keys(this.addons.cache).length;
    for (const a of this.usados().filter((a) => this.ajuste(a.id).buscar)) await this.hallados(a, [...this.vacios, ...[...this.canales.values()].filter((c) => !c.fuentes.some((f) => f.url.startsWith(`addon:${encodeURIComponent(a.id)}/`))).sort((x, y) => Math.min(1, this.sanas(x)) - Math.min(1, this.sanas(y)) || x.fuentes.length - y.fuentes.length).map((c) => c.nombre)], nom, false).catch((e) => this.log(`búsqueda en ${a.nombre}: ${e?.message}`));
    if (Object.keys(this.addons.cache).length !== antes) await this.recargar();
  }
  private vacios: string[] = []; private portadas = new Map<string, { t: number; v: Buffer }>();
  /** Portada de un género (o de todos) con los logos de sus primeros canales; se rehace cada día. */
  async portada(genero: string): Promise<Buffer | null> {
    const g = this.portadas.get(genero);
    if (g && Date.now() - g.t < 24 * H) return g.v;
    if (genero !== 'Todos' && !GENEROS.includes(genero) && !this.grupo(genero)) return null;
    const conLogo = (l: Iterable<Canal>) => [...l].filter((c) => (genero === 'Todos' || this.enGenero(c, genero)) && this.logos.has(idUrl(c.id))).slice(0, 6);
    const vivos = conLogo(this.visibles()), cs = vivos.length ? vivos : conLogo(this.canales.values());
    const ls = (await Promise.all(cs.map((c) => this.logo(c.id, 't')))).filter((x) => !!x);
    if (!ls.length) return null;
    const v = await portadaDe(ls); this.portadas.set(genero, { t: Date.now(), v }); return v;
  }
  private revisando = false; private pintando = false;
  /** Sitios que contestaron «demasiadas peticiones» y hasta cuándo no se les pregunta. */
  private lentos = new Map<string, number>();
  /** false = el sitio pidió ir más despacio; el canal conserva su último estado. */
  private async revisarUna(f: Fuente): Promise<boolean> {
    const antes = this.salud.get(f.url), s = await revisarFuente(f, antes);
    if (!limitada(s)) { this.salud.set(f.url, s); return true; }
    this.lentos.set(sitio(f), Date.now() + 30 * MIN);
    if (!antes || limitada(antes)) this.salud.set(f.url, s);
    return false;
  }
  async revisar() {
    if (this.revisando) return;
    this.revisando = true;
    try {
      const enUso = Date.now() - this.uso < 24 * H, fs = new Map([...this.canales.values()].flatMap((c) => c.fuentes).filter((f) => !resolutorDe(f)?.sinRevisar && tocaRevisar(this.salud.get(f.url), enUso)).map((f) => [f.url, f]));
      let n = 0, guardado = Date.now();
      for (const [u, s] of this.salud) if (limitada(s) && !this.lentos.has(sitio({ url: u }))) this.lentos.set(sitio({ url: u }), 0);
      const { libres, lentas } = repartir([...fs.values()], this.salud, new Set(this.lentos.keys()));
      const despacio = lentas.map(async (l) => { for (const f of l) { if (Date.now() < this.lentos.get(sitio(f))!) return; if (await this.revisarUna(f)) n++; await new Promise((ok) => setTimeout(ok, 4000).unref()); } });
      await enParalelo(libres, 8, async (f) => { if (await this.revisarUna(f)) n++; if (Date.now() - guardado > 30_000) { guardado = Date.now(); await this.guardar('salud.json', Object.fromEntries(this.salud)); } });
      await Promise.all(despacio);
      if (n) { await this.guardar('salud.json', Object.fromEntries(this.salud)); this.log(`${n} fuentes revisadas`); }
    } finally { this.revisando = false; }
  }
  async hacerGuia() { this.guia = await armarGuia([...this.canales.values()], this.config.paises, this.log); await this.guardar('guia.json', this.guia); this.log(`guía de ${Object.keys(this.guia).length} canales`); }
  private urlsLogo(c: Canal): string[] { const pl = c.fuentes.map((f) => /(?:plu-|\/channel\/)([0-9a-f]{24})/.exec(f.url)?.[1]).find(Boolean); return [...(this.resto.logos[c.id] ?? []), ...(c.logo ? [c.logo] : []), ...(pl ? [`https://images.pluto.tv/channels/${pl}/colorLogoPNG.png`] : [])]; }
  async hacerLogos() {
    if (this.pintando) return;
    this.pintando = true;
    const cs = [...this.canales.values()].filter((c) => !this.logos.has(idUrl(c.id)) && Date.now() - (this.sinLogo.get(c.id) ?? 0) > 24 * H);
    await enParalelo(cs, 2, async (c) => { if (await guardarLogo(join(this.dir, 'logos'), idUrl(c.id), this.urlsLogo(c), this.otraSalida)) { this.logos.add(idUrl(c.id)); this.portadas.clear(); } else this.sinLogo.set(c.id, Date.now()); }).finally(() => { this.pintando = false; });
  }
  logo(id: string, p: Pieza): Promise<Buffer | null> { return readFile(join(this.dir, 'logos', `${idUrl(id).replace(/\//g, '')}-${p}.${PIEZAS[p]}`)).catch(() => null); }

  genero(c: Canal) { const g = this.nom.generos[this.nom.canon(c.nombre)] ?? generoDe(c, this.nom.abiertos.has(this.nom.canon(c.nombre))); return this.config.juntar?.[g] ?? g; }
  private grupo(g: string) { const x = this.config.grupos; return x && Object.hasOwn(x, g) ? this.nom.norm(x[g]) : ''; }
  /** Un canal de un grupo sigue también en su género. */
  enGenero(c: Canal, g: string) { const t = this.grupo(g); return t ? this.nom.norm(c.nombre).startsWith(t) : this.genero(c) === g; }
  /** Géneros con canales y, al final, los grupos propios. */
  categorias(): string[] { const v = this.visibles(), u = new Set(v.map((c) => this.genero(c))); return [...GENEROS.filter((g) => u.has(g)), ...Object.keys(this.config.grupos ?? {}).filter((g) => !u.has(g) && v.some((c) => this.enGenero(c, g)))]; }
  /** Canales con alguna fuente que pueda servir, los más conocidos primero. */
  visibles(): Canal[] {
    const orden = (c: Canal) => { const i = this.nom.prioridad.indexOf(this.nom.canon(c.nombre)), g = GENEROS.indexOf(this.genero(c)); return [g < 4 ? g : 4, i < 0 ? 999 : i, this.logos.has(idUrl(c.id)) ? 0 : 1, -Math.min(3, this.sanas(c))]; };
    return [...this.canales.values()].filter((c) => c.fuentes.some((f) => sirve(f, this.salud.get(f.url)) !== false)).map((c) => ({ c, o: orden(c) }))
      .sort((a, b) => { for (let i = 0; i < 4; i++) if (a.o[i] !== b.o[i]) return a.o[i] - b.o[i]; return a.c.nombre.localeCompare(b.c.nombre); }).map((x) => x.c);
  }
  sanas(c: Canal) { return c.fuentes.filter((f) => this.salud.get(f.url)?.ok).length; }
  buscar(q: string): Canal[] { const k = this.nom.norm(q); return k ? this.visibles().filter((c) => this.nom.norm(c.nombre).includes(k)) : []; }
  get nombre(): string { const p = this.config.paises; return p.length === 1 ? `TV ${new Intl.DisplayNames(['es'], { type: 'region' }).of(p[0])}` : 'TV en vivo'; }
  imagen(c: Canal, p: Pieza, base: string): string | undefined { return this.logos.has(idUrl(c.id)) ? `${base}/logo/${idUrl(c.id)}-${p}.${PIEZAS[p]}` : p === 'p' || p === 'c' ? this.urlsLogo(c)[0] : undefined; }
  ahora(c: Canal, t = Date.now()): Programa2 | undefined { return this.guia[c.id]?.find((p) => p.ini <= t && p.fin > t); }

  sesion(id: string, crear = true): Sesion | null {
    const c = this.canales.get(id), s = this.sesiones.get(id);
    if (s && !s.parada) return s;
    if (!c || !crear) return null;
    this.uso = Date.now();
    const n = new Sesion(id, { fuentes: () => ordenarFuentes(this.canales.get(id)?.fuentes ?? c.fuentes, this.salud), salud: this.salud, idiomas: this.resto.idiomas, log: (m) => this.log(`[${c.nombre}] ${m}`) });
    this.sesiones.set(id, n); return n;
  }
  viendo() { return [...this.sesiones].filter(([, s]) => !s.parada).map(([id, s]) => ({ id, nombre: this.canales.get(id)?.nombre ?? id, cambios: s.cambios, desde: s.desde })); }
}
type Programa2 = Guia[string][number];
