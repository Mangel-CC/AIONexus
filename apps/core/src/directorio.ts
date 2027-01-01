/**
 * Directorio público de addons: https://stremio-addons.net (API v0, de solo lectura y sin cuenta).
 * Sus condiciones piden crédito visible con enlace; la pantalla lo muestra siempre. Las respuestas se
 * guardan un día, lo mismo que indica su cabecera de caché.
 */
import { html, tr, boton, abrir, modal, estado, selector, crudo, type Html } from '@aionexus/ui';

export const DIRECTORIO = 'https://stremio-addons.net';
const DIA = 86400e3, POR_PAGINA = 24, MAXIMO = 200;

export interface AddonDirectorio {
  nombre: string; descripcion: string; logo?: string; ficha: string; manifiesto: string; configurar?: string;
  exigeConfigurar: boolean; estrellas: number; categorias: string[];
}
export interface PaginaDirectorio { addons: AddonDirectorio[]; pagina: number; paginas: number; total: number }
export interface Consulta { buscar?: string; categoria?: string; orden?: string; pagina?: number }

export const CATEGORIAS: [string, string][] = [
  ['', 'Todas'], ['movies', 'Películas'], ['tv+shows', 'Series'], ['anime', 'Anime'], ['live+tv', 'TV en vivo'], ['subtitles', 'Subtítulos'],
  ['metadata', 'Metadatos'], ['torrents', 'Torrents'], ['debrid+support', 'Con debrid'], ['http+streams', 'Enlaces directos'], ['usenet', 'Usenet'],
  ['tracking', 'Seguimiento'], ['asian+drama', 'Dramas asiáticos'], ['bollywood', 'Bollywood'], ['music', 'Música'], ['radios', 'Radio'],
  ['self-hostable', 'Autohospedables'], ['misc', 'Otros'],
];
export const ORDENES: [string, string][] = [['stars', 'Populares'], ['createdAt', 'Recientes']];

/** Solo https: los enlaces vienen de terceros y terminan en un href o en una petición del servidor. */
const segura = (v: unknown): string | undefined => {
  const u = typeof v === 'string' ? URL.parse(v) : null;
  return u?.protocol === 'https:' && !u.username && !u.password ? u.href : undefined;
};
const texto = (v: unknown, largo: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, largo);

export function leerAddon(x: any): AddonDirectorio | null {
  const manifiesto = segura(x?.manifestUrl), m = x?.manifest ?? {}, nombre = texto(m.name, 60);
  if (!manifiesto || !nombre || x.nsfw || !new URL(manifiesto).pathname.endsWith('/manifest.json')) return null;
  const configurar = segura(x.configureUrl);
  return {
    nombre, manifiesto, descripcion: texto(m.description, 220), logo: segura(m.logo), configurar,
    ficha: String(x.url ?? '').startsWith(`${DIRECTORIO}/addons/`) ? x.url : DIRECTORIO,
    exigeConfigurar: !!m.behaviorHints?.configurationRequired, estrellas: Number(x.stars) || 0,
    categorias: (Array.isArray(x.categories) ? x.categories : []).map((c: any) => String(c?.slug ?? '')).filter(Boolean),
  };
}

export class Directorio {
  private cache = new Map<string, { t: number; v: PaginaDirectorio }>();
  private enCurso = new Map<string, Promise<PaginaDirectorio>>();

  async consultar(c: Consulta): Promise<PaginaDirectorio> {
    const q = new URLSearchParams({ limit: String(POR_PAGINA), nsfw: 'exclude', order: 'desc' });
    q.set('sort_by', ORDENES.some(([k]) => k === c.orden) ? c.orden! : 'stars');
    q.set('page', String(Math.min(500, Math.max(1, Math.trunc(Number(c.pagina)) || 1))));
    const buscar = texto(c.buscar, 60);
    if (buscar) q.set('search', buscar);
    // Las categorías llevan un «+» literal que la API espera como espacio codificado.
    if (c.categoria && CATEGORIAS.some(([k]) => k === c.categoria)) q.set('category', c.categoria.replace(/\+/g, ' '));
    const clave = q.toString(), g = this.cache.get(clave);
    if (g && Date.now() - g.t < DIA) return g.v;
    let p = this.enCurso.get(clave);
    if (!p) {
      p = this.pedir(clave).finally(() => this.enCurso.delete(clave));
      this.enCurso.set(clave, p);
    }
    return p.catch((e) => { if (g) return g.v; throw e; });
  }

  private async pedir(clave: string): Promise<PaginaDirectorio> {
    const r = await fetch(`${DIRECTORIO}/api/v0/addons?${clave}`, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json', 'user-agent': 'AIONexus' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json() as any;
    if (!Array.isArray(d?.addons)) throw new Error('respuesta no válida');
    const v = { addons: d.addons.map(leerAddon).filter((x: AddonDirectorio | null) => !!x), pagina: Number(d.pagination?.page) || 1,
      paginas: Number(d.pagination?.totalPages) || 1, total: Number(d.pagination?.total) || 0 };
    this.cache.delete(clave); this.cache.set(clave, { t: Date.now(), v });
    if (this.cache.size > MAXIMO) this.cache.delete(this.cache.keys().next().value!);
    return v;
  }
}

const RUTA = '/panel/fuentes/explorar';
const externo = { target: '_blank', rel: 'noopener noreferrer' };

/** Buscador, resultados y crédito. `agregado` dice si un addon ya está en la lista general. */
export function vistaDirectorio(r: PaginaDirectorio | null, c: Consulta, agregado: (a: AddonDirectorio) => boolean): Html {
  const ir = (pagina: number) => `${RUTA}?${new URLSearchParams({ q: c.buscar ?? '', categoria: c.categoria ?? '', orden: c.orden ?? '', pagina: String(pagina) })}`;
  const agregar = (url: string) => html`<form method="post" action="/panel/fuentes/addons/agregar" style="display:grid"><input type="hidden" name="url" value="${url}">${boton(tr("Agregar"), { tipo: 'submit', chico: true })}</form>`;
  const tarjeta = (a: AddonDirectorio, i: number) => html`<article class="ax-addon"><div class="ax-addon-cab">
<span class="ax-addon-logo" aria-hidden="true">${[...a.nombre][0]?.toUpperCase()}${a.logo ? html`<img src="${a.logo}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>
<div style="min-width:0;flex:1"><h2>${a.nombre}</h2><span class="ax-ayuda">★ ${a.estrellas.toLocaleString('en-US')}${a.categorias.length ? html` · ${a.categorias.slice(0, 2).map((k) => { const n = CATEGORIAS.find(([x]) => x === k)?.[1]; return n ? tr(n) : k; }).join(', ')}` : ''}</span></div>${agregado(a) ? estado(tr("Agregado")) : ''}</div>
<p>${a.descripcion}</p>
<div class="ax-addon-pie">${a.configurar ? abrir(tr("Configurar"), `m-dir-${i}`, { chico: true }) : ''}${a.exigeConfigurar ? '' : agregar(a.manifiesto)}
${boton(tr("Ver ficha"), { href: a.ficha, variante: 'texto', chico: true, atributos: externo })}</div>
${a.configurar ? modal(`m-dir-${i}`, a.nombre, html`<ol class="ax-pasos"><li>${tr("Abre la página del addon y elige tus opciones.")}<div style="display:grid;margin-top:8px">${boton(tr("Abrir configuración"), { href: a.configurar, atributos: externo })}</div></li>
<li>${tr("Copia el enlace de instalación y pégalo aquí.")}<form method="post" action="/panel/fuentes/addons/agregar" style="display:grid;gap:10px;margin-top:8px"><input class="ax-entrada" name="url" type="text" inputmode="url" autocomplete="off" required placeholder="https://…/manifest.json" aria-label="${tr("Enlace del addon")}">${boton(tr("Agregar"), { variante: 'principal', tipo: 'submit' })}</form></li></ol>`) : ''}</article>`;
  return html`<style>${crudo(ESTILO)}</style>
<form method="get" action="${RUTA}" class="ax-addon-filtros"><div class="ax-campo ax-addon-buscar"><label for="dir-q">${tr("Buscar")}</label><input class="ax-entrada" id="dir-q" name="q" type="search" maxlength="60" value="${c.buscar ?? ''}"></div>
${selector({ nombre: 'categoria', etiqueta: tr("Categoría"), items: CATEGORIAS.map(([k, t]) => [k, tr(t)]), valor: c.categoria ?? '' })}${selector({ nombre: 'orden', etiqueta: tr("Orden"), items: ORDENES.map(([k, t]) => [k, tr(t)]), valor: c.orden || 'stars' })}
${boton(tr("Buscar"), { tipo: 'submit' })}</form>
${!r ? html`<p class="ax-vacio">${tr("El directorio no responde. Intenta más tarde.")}</p>` : !r.addons.length ? html`<p class="ax-vacio">${tr("Sin resultados.")}</p>` : html`<div class="ax-addons">${r.addons.map(tarjeta)}</div>
${r.paginas > 1 ? html`<nav class="ax-addon-paginas" aria-label="${tr("Páginas")}">${r.pagina > 1 ? boton(tr("Anterior"), { href: ir(r.pagina - 1) }) : html`<span></span>`}<span class="ax-ayuda">${tr("{0} de {1}", r.pagina, r.paginas)}</span>${r.pagina < r.paginas ? boton(tr("Siguiente"), { href: ir(r.pagina + 1) }) : html`<span></span>`}</nav>` : ''}`}
<p class="ax-ayuda" style="margin-top:20px">${tr("Directorio de")} <a href="${DIRECTORIO}" target="_blank" rel="noopener noreferrer">Stremio Addons</a>. ${tr("Los addons son servicios de terceros.")}</p>`;
}

const ESTILO = `.ax-addon-filtros{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1fr) auto;gap:12px;align-items:end;margin:18px 0 22px}
.ax-addons{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:12px}
.ax-addon{display:flex;flex-direction:column;gap:10px;min-width:0;padding:16px;border:1px solid var(--linea);border-radius:12px}
.ax-addon-cab{display:flex;align-items:center;gap:12px}.ax-addon h2{margin:0;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ax-addon-logo{position:relative;flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:9px;overflow:hidden;border:1px solid var(--linea-suave);color:var(--tinta-3);font-weight:600}
.ax-addon-logo img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:var(--fondo,#0b0b0c)}
.ax-addon>p{margin:0;flex:1;color:var(--tinta-2);font-size:13px;line-height:1.45;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.ax-addon-pie{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.ax-addon-pie .ax-boton{justify-content:center;box-sizing:border-box;width:100%;padding-inline:8px}
.ax-pasos{margin:0;padding-left:20px;display:grid;gap:16px}
.ax-addon-paginas{display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center;margin-top:20px}.ax-addon-paginas>:last-child{justify-self:end}.ax-addon-paginas>:first-child{justify-self:start}
@media(max-width:700px){.ax-addon-filtros{grid-template-columns:repeat(2,minmax(0,1fr))}.ax-addon-buscar,.ax-addon-filtros>.ax-boton{grid-column:1/-1}.ax-addons{grid-template-columns:minmax(0,1fr)}}`;
