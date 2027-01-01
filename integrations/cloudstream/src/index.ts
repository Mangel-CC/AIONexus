/**
 * Plugins de CloudStream como fuentes. El servicio `servicios/cloudstream` los ejecuta aislados; aquí se les
 * pide cada título, se mide lo que devuelven y, al reproducir, se vuelve a pedir el enlace porque caducan.
 */
import type { OpcionesCache } from '@aionexus/cache';
import { VideoWeb, FRESCA, b64, deB64, claveFuente, comparar, type Medida } from '../../../packages/medios/src/web.js';
import { idiomaPlugin, leerRepo, sirvePara, type Guardado, type Plugin } from './repos.js';
export * from './repos.js';

export interface Titulo { titulos: string[]; anio: number; anime?: boolean; /** Otros nombres con los que buscar primero. */ alias?: string[] }
export interface Enlace { nombre: string; servidor: string; url: string; res: number | null; pista: string; hls: boolean; cab: Record<string, string> }
/** Medida con su idioma en nombres de AIONexus (`Latino`, `English`…); vacío = sin confirmar. */
export type Fuente = Medida & { idioma: string; subtitulada: boolean };
export interface ConfigCloudstream {
  cifrador?: OpcionesCache['cifrador'];
  url: string; token: string; cache: string;
  guardado: () => Guardado;
  /** Proxy del plugin; undefined = directa. */
  proxy?: (p: Plugin) => Promise<string | undefined>;
  medir?: <T>(fuente: string, fn: () => Promise<T>) => Promise<T>;
  /** Cambia el motivo guardado de un plugin que dejó de servir. */
  alIncompatible?: (id: string, motivo: string) => void;
}
export class ErrorPlugin extends Error { constructor(readonly codigo: number, readonly motivo?: string) { super(motivo ?? `HTTP ${codigo}`); } }

/** Los que el servicio ejecuta a la vez; los demás esperan aquí para que su tiempo no corra en la fila. */
const A_LA_VEZ = 3;
const FALLOS = 3, PAUSA = 10 * 60e3, POR_PLUGIN = 6, RECIENTE = 10 * 60e3;
const LATINO = /\blatino|\blat\b|latam|es-419|es-mx/i, CASTELLANO = /castellano|\bcast?\b|españa|es-es/i, SUB = /subtitulad|\bsub(bed|s)?\b|\bvose?\b/i, DOBLADO = /\bdub(bed)?\b|doblad/i;

/** Idioma que dice el enlace; si no dice nada, el del plugin, salvo en anime, que suele venir en japonés con subtítulos. */
export function idiomaDe(x: Pick<Enlace, 'nombre' | 'servidor' | 'pista'>, p: Pick<Plugin, 'idioma'>, anime = false): { idioma: string; subtitulada: boolean } {
  const t = `${x.nombre} ${x.servidor}`.replace(/_/g, ' ');
  if (LATINO.test(t)) return { idioma: 'Latino', subtitulada: false };
  if (CASTELLANO.test(t)) return { idioma: 'Spanish', subtitulada: false };
  const del = idiomaPlugin(p.idioma) ?? '';
  if (SUB.test(t)) return { idioma: '', subtitulada: true };
  if (DOBLADO.test(`${t} ${x.pista}`)) return { idioma: del, subtitulada: false };
  return anime || SUB.test(x.pista) ? { idioma: '', subtitulada: true } : { idioma: del, subtitulada: false };
}
const langDe = (x: { idioma: string; subtitulada: boolean }): Medida['lang'] => (x.subtitulada ? 'sub' : x.idioma === 'Latino' ? 'lat' : x.idioma === 'Spanish' ? 'cast' : null);

export class CloudStream extends VideoWeb<ConfigCloudstream & { edge: string }> {
  private enCurso = new Map<string, Promise<unknown>>();
  private recientes = new Map<string, { t: number; v: Enlace[] }>();
  private fallos = new Map<string, { n: number; pausa: number }>();
  private paginas = new Map<string, number[]>();
  private ocupados = 0;
  private fila: { ok: () => void; urgente: boolean }[] = [];
  constructor(c: ConfigCloudstream) { super({ ...c, url: c.url.replace(/\/$/, ''), edge: c.url.replace(/\/$/, '') }); }

  private async pedir(metodo: string, ruta: string, o: { cuerpo?: unknown; proxy?: string; ms?: number } = {}): Promise<any> {
    const r = await fetch(`${this.c.url}${ruta}`, {
      method: metodo, headers: { 'x-relay-token': this.c.token, ...(o.proxy ? { 'x-proxy': o.proxy } : {}) },
      ...(o.cuerpo ? { body: JSON.stringify(o.cuerpo) } : {}), signal: AbortSignal.timeout(o.ms ?? 40000),
    });
    const j: any = await r.json().catch(() => null);
    if (!r.ok) throw new ErrorPlugin(r.status, j?.motivo);
    return j;
  }
  private proxy = async (p: Plugin) => this.c.proxy?.(p);

  async vivo(): Promise<boolean> { return this.pedir('GET', '/plugins', { ms: 4000 }).then(() => true, () => false); }
  repo(url: string, proxy?: string) { return leerRepo(url, async (u) => String((await this.pedir('POST', '/repos', { cuerpo: { url: u }, proxy }))?.texto ?? '')); }

  /** Instala o actualiza; devuelve por qué no sirve, o sus listas. */
  async instalar(p: Plugin): Promise<{ motivo?: string; listas?: string[] }> {
    const proxy = await this.proxy(p);
    const r = await this.pedir('POST', '/plugins', { cuerpo: { id: p.id, url: p.url, ...(p.hash ? { sha256: p.hash } : {}) }, proxy });
    if (!r?.compatible) return { motivo: r?.motivo ?? 'clase' };
    this.fallos.delete(p.id);
    return { listas: ((await this.pedir('GET', `/plugins/${p.id}/listas`).catch(() => [])) as unknown[]).map(String).filter(Boolean) };
  }
  async quitar(id: string) { await this.pedir('DELETE', `/plugins/${id}`).catch(() => {}); }

  private async turno<T>(urgente: boolean, fn: () => Promise<T>): Promise<T> {
    if (this.ocupados >= A_LA_VEZ) await new Promise<void>((ok) => {
      const x = { ok, urgente }, i = urgente ? this.fila.findIndex((y) => !y.urgente) : -1;
      if (i < 0) this.fila.push(x); else this.fila.splice(i, 0, x);
    });
    else this.ocupados++;
    // Al terminar se pasa el lugar al siguiente.
    try { return await fn(); } finally { const s = this.fila.shift(); if (s) s.ok(); else this.ocupados--; }
  }

  /** Operación de un plugin. Si el servicio perdió su archivo se vuelve a instalar una vez. */
  private async operar(p: Plugin, op: string, cuerpo: unknown): Promise<any[]> {
    const proxy = await this.proxy(p), llamar = () => this.pedir('POST', `/plugins/${p.id}/${op}`, { cuerpo, proxy });
    const hacer = async () => {
      try { return await llamar(); } catch (e) {
        if (!(e instanceof ErrorPlugin) || e.codigo !== 404) throw e;
        const r = await this.instalar(p); if (r.motivo) throw new ErrorPlugin(422, r.motivo);
        return llamar();
      }
    };
    try {
      const v = await this.turno(op === 'lista', () => (this.c.medir ? this.c.medir(`CloudStream · ${p.nombre}`, hacer) : hacer()));
      this.fallos.delete(p.id);
      return Array.isArray(v) ? v : [];
    } catch (e) {
      if (e instanceof ErrorPlugin && e.motivo && e.motivo !== 'bloqueo') this.c.alIncompatible?.(p.id, e.motivo);
      const n = (this.fallos.get(p.id)?.n ?? 0) + 1;
      this.fallos.set(p.id, { n, pausa: n >= FALLOS ? Date.now() + PAUSA : 0 });
      throw e;
    }
  }
  enPausa(id: string) { return (this.fallos.get(id)?.pausa ?? 0) > Date.now(); }
  /** Al cambiar su conexión se prueba de nuevo enseguida. */
  olvidarFallos(id: string) { this.fallos.delete(id); }
  private una<T>(clave: string, fn: () => Promise<T>): Promise<T> {
    let p = this.enCurso.get(clave) as Promise<T> | undefined;
    if (!p) { p = fn().finally(() => this.enCurso.delete(clave)); this.enCurso.set(clave, p); }
    return p;
  }
  activos(tipo: string): Plugin[] { return this.c.guardado().plugins.filter((p) => p.activo && !p.motivo && sirvePara(p.tipos, tipo)); }

  /** Enlaces del momento; los de hace poco se reutilizan. */
  private enlaces(p: Plugin, id: string, t: Titulo): Promise<Enlace[]> {
    const clave = `${p.id}|${id}`, g = this.recientes.get(clave);
    if (g && Date.now() - g.t < RECIENTE) return Promise.resolve(g.v);
    return this.una(`e|${clave}`, async () => {
      const [temporada, episodio] = id.split(':').slice(-2).map(Number);
      const v = await this.operar(p, 'fuentes', { titulos: [...new Set([...(t.alias ?? []), ...t.titulos])], anio: t.anio, ...(temporada && episodio && id.split(':').length > 2 ? { temporada, episodio } : {}) }) as Enlace[];
      if (this.recientes.size > 500) this.recientes.delete(this.recientes.keys().next().value!);
      this.recientes.set(clave, { t: Date.now(), v });
      return v;
    });
  }
  /** Enlaces de video con la identidad que permite volver a encontrarlos. */
  private identificar(p: Plugin, lista: Enlace[], anime = false): { x: Enlace; e: Fuente }[] {
    const cuenta = new Map<string, number>(), vistos = new Set<string>();
    return lista.filter((x) => /^https?:/.test(x.url) && !vistos.has(x.url) && !!vistos.add(x.url)).map((x) => {
      const i = idiomaDe(x, p, anime), res = x.res ?? 0, server = x.nombre.replace(/\s+/g, ' ').slice(0, 60), k = `${server}|${res}|${i.idioma}`;
      const n = cuenta.get(k) ?? 0; cuenta.set(k, n + 1);
      return { x, e: { prov: p.nombre, server, res, lres: res, n, lang: langDe(i), at: Date.now(), ...i } };
    });
  }

  private async renovar(p: Plugin, tipo: string, id: string, titulo: () => Promise<Titulo | null>, alTorrents?: (p: Plugin, magnets: string[]) => void) {
    const t = await titulo(); if (!t) return;
    const lista = await this.enlaces(p, id, t), clave = `${p.id}|${tipo}|${id}`;
    const magnets = lista.filter((x) => x.url.startsWith('magnet:')).map((x) => x.url);
    if (magnets.length) alTorrents?.(p, magnets);
    const todas = this.identificar(p, lista, t.anime).sort((a, b) => comparar(a.e, b.e)).slice(0, POR_PLUGIN);
    if (!this.cache.obtener(clave)?.valor.length) this.cache.guardar(clave, todas.map((y) => y.e));
    const proxy = await this.proxy(p);
    const medidas = await Promise.all(todas.map(async ({ x, e }): Promise<Fuente | null> => {
      const m = await this.medirEnTurno(x.url, { ...x.cab, ...(proxy ? { 'x-proxy': proxy } : {}) });
      return m.ok ? { ...e, res: m.vres || m.res || e.lres, vres: m.vres, vcodec: m.vcodec, kbps: m.kbps, mbs: m.mbs, audio: m.audio, atracks: m.atracks } : null;
    }));
    this.cache.guardar(clave, medidas.filter((m) => m !== null));
  }

  /** Lo que hay de cada plugin; lo que falta se busca y se espera hasta `espera` ms. Lo tardío queda para la próxima vez. */
  async obtener(tipo: string, id: string, titulo: () => Promise<Titulo | null>, espera = 6000, alTorrents?: (p: Plugin, magnets: string[]) => void): Promise<{ plugin: Plugin; fuentes: Fuente[] }[]> {
    const plugins = this.activos(tipo);
    let datos: Promise<Titulo | null> | undefined; const uno = () => (datos ??= titulo());
    const faltan = plugins.flatMap((p) => {
      const g = this.cache.obtener(`${p.id}|${tipo}|${id}`);
      if (this.enPausa(p.id) || (g && Date.now() - g.t < FRESCA)) return [];
      const r = this.una(`r|${p.id}|${tipo}|${id}`, () => this.renovar(p, tipo, id, uno, alTorrents)).catch(() => {});
      return g?.valor.length ? [] : [r];
    });
    if (faltan.length) {
      let reloj: NodeJS.Timeout | undefined;
      await Promise.race([Promise.all(faltan), new Promise<void>((ok) => { reloj = setTimeout(ok, espera); })]).finally(() => clearTimeout(reloj));
    }
    return plugins.map((plugin) => ({ plugin, fuentes: (this.cache.obtener(`${plugin.id}|${tipo}|${id}`)?.valor ?? []) as Fuente[] }));
  }

  /** Versión para el addon interno. El nombre de archivo lleva lo que se sabe para ordenar y filtrar como las demás. */
  versionDe(base: string, p: Plugin, tipo: string, id: string, e: Fuente, t: Titulo | null) {
    const res = e.res || e.lres, [s, ep] = id.split(':').slice(-2).map((x) => x.padStart(2, '0'));
    const idioma = e.subtitulada ? 'Subbed' : e.idioma, nombre = [t?.titulos[0] ?? '', tipo === 'series' ? `S${s}E${ep}` : t?.anio ?? '', res ? `${res}p` : '', 'WEB', e.vcodec ?? '', idioma].filter(Boolean).join(' ');
    return {
      name: `CloudStream${res ? ` ${res}p` : ''}`, description: [`${p.nombre} · ${e.server}`, nombre, ...(e.kbps ? [`${(e.kbps / 1000).toFixed(1)} Mbps`] : [])].join('\n'),
      url: `${base}/cs/v/${b64(`${p.id}|${tipo}|${id}`)}/${claveFuente(e)}`,
      behaviorHints: { bingeGroup: `cs|${p.id}|${res}|${idioma}`, notWebReady: true, filename: `${nombre}.mp4` },
    };
  }

  /** Enlace del momento para una versión: la misma fuente u otra del mismo plugin e idioma. */
  async reproducir(v: string, k: string, titulo: (tipo: string, id: string) => Promise<Titulo | null>): Promise<{ plugin: string; url: string; cab: Record<string, string>; hls: boolean } | null> {
    const [pid, tipo, id] = deB64(v).split('|'), [, server, res, n, lang] = deB64(k).split('|');
    const p = this.c.guardado().plugins.find((x) => x.id === pid && x.activo);
    const t = p && tipo && id ? await titulo(tipo, id) : null;
    if (!p || !t) return null;
    const lista = this.identificar(p, await this.enlaces(p, id, t), t.anime);
    const mismas = lista.filter(({ e }) => e.server === server && e.lres === Number(res) && (e.lang ?? '') === lang);
    const y = mismas.find(({ e }) => e.n === Number(n)) ?? mismas[0] ?? lista.filter(({ e }) => (e.lang ?? '') === lang).sort((a, b) => b.e.lres - a.e.lres)[0];
    return y ? { plugin: p.id, url: y.x.url, cab: y.x.cab, hls: y.x.hls } : null;
  }
  /** Bytes de un enlace por la misma conexión que lo consiguió. */
  async abrir(plugin: string, url: string, cab: Record<string, string>, rango?: string): Promise<Response> {
    const p = this.c.guardado().plugins.find((x) => x.id === plugin); if (!p) throw new Error('plugin desconocido');
    const proxy = await this.proxy(p);
    return this.relevo(url, { ...cab, ...(proxy ? { 'x-proxy': proxy } : {}) }, rango, 6 * 3600e3);
  }

  /** Listas de los plugins activos, en el formato de los catálogos de addons. */
  catalogos(): { addon: string; addonNombre: string; type: string; id: string; name: string; extra: any[] }[] {
    return this.c.guardado().plugins.filter((p) => p.activo && !p.motivo).flatMap((p) => (p.listas ?? []).map((l) => ({
      addon: 'cloudstream', addonNombre: `CloudStream · ${p.nombre}`, type: tipoLista(l, p.tipos), id: `${p.id}/${b64(l)}`, name: l, extra: [{ name: 'skip' }],
    })));
  }
  async catalogo(type: string, id: string, extra: Record<string, string> = {}): Promise<any[]> {
    const [pid, l] = id.split('/'), p = this.c.guardado().plugins.find((x) => x.id === pid && x.activo && !x.motivo);
    if (!p || !l || this.enPausa(p.id)) return [];
    // El sitio pagina por número y el cliente por cantidad: cada salto nuevo es la página siguiente.
    const salto = Number(extra.skip) || 0, vistos = this.paginas.get(id) ?? [0];
    if (!vistos.includes(salto)) { vistos.push(salto); vistos.sort((a, b) => a - b); }
    this.paginas.set(id, vistos);
    const r = await this.operar(p, 'lista', { nombre: deB64(l), pagina: vistos.indexOf(salto) + 1 });
    return r.filter((x) => x?.nombre && (!x.tipo || sirvePara([x.tipo], type === 'movie' ? 'movie' : 'series')))
      .map((x) => ({ id: `cs:${p.id}:${b64(String(x.nombre)).slice(0, 60)}`, type, name: limpiarNombre(String(x.nombre)), ...(x.anio ? { year: x.anio } : {}) }));
  }
}
export const limpiarNombre = (t: string) => { let x = t; for (;;) { const y = x.replace(/\s*[[(][^\])]*[\])]\s*$/, ''); if (y === x || !y.trim()) return x.trim(); x = y; } };
export const tipoLista = (nombre: string, tipos: string[]) => (!sirvePara(tipos, 'movie') || (sirvePara(tipos, 'series') && /serie|anime|dorama|novela|show|episod|cap[ií]tulo|tempor/i.test(nombre)) ? 'series' : 'movie');

/** Reescribe una lista HLS para que cada parte pase por `enlace`. */
export function reescribirHls(texto: string, base: string, enlace: (url: string, lista: boolean) => string): string {
  const abs = (u: string) => { try { return new URL(u, base).toString(); } catch { return u; } };
  let maestra = false;
  return texto.split(/\r?\n/).map((l) => {
    if (l.startsWith('#')) {
      if (l.startsWith('#EXT-X-STREAM-INF')) maestra = true;
      return l.replace(/URI="([^"]+)"/g, (todo, u) => (/^data:/i.test(u) ? todo : `URI="${enlace(abs(u), /^#EXT-X-(MEDIA|I-FRAME-STREAM-INF)/.test(l))}"`));
    }
    if (!l.trim()) return l;
    const lista = maestra; maestra = false;
    return enlace(abs(l.trim()), lista);
  }).join('\n');
}
