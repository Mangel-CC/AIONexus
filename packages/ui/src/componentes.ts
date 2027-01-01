import { tr, idiomaPanel } from './i18n.js';
import { html, crudo, type Html } from './html.js';
import { ESTILOS, FUENTES } from './estilos.js';
import { CLIENTE } from './cliente.js';

type Hijo = Html | string | number | null | undefined | false | Hijo[];

const ICONOS: Record<string, string> = {
  perfiles: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  catalogos: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v6H4zM14 15h6v6h-6z',
  fuentes: 'M4 12h16M12 4v16',
  registro: 'M5 6h14M5 12h14M5 18h9',
  ajustes: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6',
};
export const icono = (nombre: keyof typeof ICONOS | string) =>
  html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONOS[nombre] ?? ''}"/></svg>`;

export interface BotonOpc { variante?: 'normal' | 'principal' | 'texto' | 'peligro'; chico?: boolean; tipo?: 'button' | 'submit'; href?: string; atributos?: Record<string, string | number | boolean | undefined> }
const attrs = (a: BotonOpc['atributos'] = {}) => crudo(Object.entries(a).filter(([, v]) => v !== undefined && v !== false)
  .map(([k, v]) => v === true ? ` ${k}` : html` ${crudo(k)}="${String(v)}"`.s).join(''));

export function boton(texto: Hijo, o: BotonOpc = {}): Html {
  const clase = ['ax-boton', o.variante && o.variante !== 'normal' && `ax-boton--${o.variante}`, o.chico && 'ax-boton--chico'].filter(Boolean).join(' ');
  return o.href
    ? html`<a class="${clase}" href="${o.href}"${attrs(o.atributos)}>${texto}</a>`
    : html`<button type="${o.tipo ?? 'button'}" class="${clase}"${attrs(o.atributos)}>${texto}</button>`;
}

/** Marca (`marca/AN-play-*`): la sirve el servidor en /marca/. */
export const RUTA_MARCA = '/marca';
export const logoMarca = () => html`<img src="${RUTA_MARCA}/AN-play-transparente.svg" alt="" width="22" height="22">`;

export const avatar = (nombre: string, o: { activo?: boolean; tamano?: 'chico' | 'grande' } = {}) =>
  html`<span class="ax-avatar${o.activo ? ' ax-avatar--activo' : ''}${o.tamano ? ` ax-avatar--${o.tamano}` : ''}" aria-hidden="true">${[...nombre.trim()][0]?.toUpperCase() ?? '?'}</span>`;

export const estado = (texto: Hijo, tono?: 'apagado' | 'error') => html`<span class="ax-estado${tono ? ` ax-estado--${tono}` : ''}">${texto}</span>`;

/**
 * Interruptor accesible. Con `accion`, el cliente envía {clave, valor} por POST al cambiar;
 * con `campo`, dentro de un formulario, guarda 1/0 en un campo oculto con ese nombre.
 */
export function interruptor(o: { etiqueta: string; ayuda?: string; activo: boolean; accion?: string; clave?: string; campo?: string }): Html {
  const b = html`<button type="button" class="ax-interruptor" role="switch" aria-checked="${String(o.activo)}" aria-label="${o.etiqueta}"${attrs({ 'data-accion': o.accion, 'data-clave': o.clave })}></button>${o.campo && html`<input type="hidden" name="${o.campo}" value="${o.activo ? '1' : '0'}">`}`;
  return html`<div class="ax-ajuste"><span><span>${o.etiqueta}</span>${o.ayuda && html`<span class="ax-ayuda">${o.ayuda}</span>`}</span>${b}</div>`;
}

export const itemMenu = (o: { texto: string; href: string; icono?: string; activo?: boolean }) =>
  html`<a class="ax-menu" href="${o.href}"${o.activo ? crudo(' aria-current="page"') : ''}>${o.icono && icono(o.icono)}${o.texto}</a>`;

export const buscador = (placeholder = tr("Buscar")) =>
  html`<label class="ax-buscador"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" name="q" aria-label="${tr("Buscar")}" placeholder="${placeholder}"></label>`;

/** `secundaria`: se oculta en pantallas angostas. */
export interface Columna<T> { titulo: string; celda: (f: T) => Hijo; num?: boolean; secundaria?: boolean }
export function tabla<T>(o: { columnas: Columna<T>[]; filas: T[]; seleccionada?: (f: T) => boolean }): Html {
  const clase = (c: Columna<T>) => [c.num && 'ax-num', c.secundaria && 'ax-sec'].filter(Boolean).join(' ');
  const cl = (c: Columna<T>) => (clase(c) ? html` class="${clase(c)}"` : '');
  return html`<table class="ax-tabla"><thead><tr>${o.columnas.map((c) => html`<th${cl(c)}${c.num ? crudo(' style="text-align:right"') : ''}>${c.titulo}</th>`)}</tr></thead>
<tbody>${o.filas.map((f) => html`<tr${o.seleccionada?.(f) ? crudo(' aria-selected="true"') : ''}>${o.columnas.map((c) => html`<td${cl(c)}>${c.celda(f)}</td>`)}</tr>`)}</tbody></table>`;
}

/** Barras de actividad (p. ej. 24 horas). Altura por cantidad; las cubetas con errores se marcan en peligro. */
export function barras(cubetas: { n: number; errores?: number }[], etiqueta: string): Html {
  const max = Math.max(1, ...cubetas.map((c) => c.n));
  return html`<span class="ax-barras" role="img" aria-label="${etiqueta}">${cubetas.map((c) =>
    html`<i class="${c.errores ? 'ax-barra-error' : c.n ? '' : 'ax-barra-vacia'}" style="height:${c.n ? Math.max(3, Math.round((c.n / max) * 22)) : 2}px"></i>`)}</span>`;
}

export const listaDatos = (pares: [string, Hijo][]) => html`<dl class="ax-datos">${pares.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>`;

export const copiable = (texto: string) =>
  html`<div class="ax-copiable"><span class="ax-mono">${texto}</span>${boton(tr("Copiar"), { chico: true, atributos: { 'data-copiar': texto } })}</div>`;

export const campoTexto = (o: { nombre: string; etiqueta: string; valor?: string; ayuda?: string; tipo?: string; requerido?: boolean; auto?: string }) =>
  html`<div class="ax-campo"><label for="c-${o.nombre}">${o.etiqueta}</label><input class="ax-entrada" id="c-${o.nombre}" name="${o.nombre}" type="${o.tipo ?? 'text'}" value="${o.valor ?? ''}"${attrs({ required: o.requerido, autocomplete: o.auto })}>${o.ayuda && html`<span class="ax-ayuda">${o.ayuda}</span>`}</div>`;

export const opciones = (o: { nombre: string; etiqueta: string; columnas?: number; items: { valor: string; titulo: string; ayuda?: string; elegido?: boolean }[] }) =>
  html`<fieldset class="ax-campo"><legend>${o.etiqueta}</legend><div class="ax-opciones" style="grid-template-columns:repeat(${o.columnas ?? o.items.length},minmax(0,1fr))">${o.items.map((i) =>
    html`<label class="ax-opcion"><input type="radio" name="${o.nombre}" value="${i.valor}"${i.elegido ? crudo(' checked') : ''}><b>${i.titulo}</b>${i.ayuda && html`<small>${i.ayuda}</small>`}</label>`)}</div></fieldset>`;

export const aviso = (texto: Hijo, error = false) => html`<p class="ax-aviso${error ? ' ax-aviso--error' : ''}" role="${error ? 'alert' : 'status'}">${texto}</p>`;

function codigoFuente() {
  const url = URL.parse(process.env.AIONEXUS_CODIGO_URL ?? '');
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
  return html`<a href="${url.href}" target="_blank" rel="noopener noreferrer">${tr("Código fuente")}</a>`;
}

function documento(titulo: string, cuerpo: Html): Html {
  return html`<!doctype html><html lang="${idiomaPanel()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${titulo} · AIONexus</title><link rel="icon" type="image/svg+xml" href="/marca/AN-play-cuadrado.svg"><link rel="apple-touch-icon" href="/marca/AN-play-cuadrado.png"><link rel="stylesheet" href="${FUENTES}">
<style>${crudo(ESTILOS)}</style></head><body>${cuerpo}<script>${crudo(CLIENTE())}</script></body></html>`;
}

export interface Seccion { id: string; texto: string; href: string }
/** Página completa: barra lateral, barra superior con buscador y una acción principal, y el contenido. */
export function pagina(o: { titulo: string; secciones: Seccion[]; actual: string; lateral?: Html; estadoPie?: Html; pieExtra?: Html; accion?: Html; contenido: Html }): Html {
  return documento(o.titulo, html`<div class="ax-app"><div class="ax-luz" aria-hidden="true"></div>
<aside class="ax-lateral"><a class="ax-logo" href="${o.secciones[0]?.href ?? '#'}">${logoMarca()}AIONexus</a>
<nav class="ax-nav" aria-label="${tr("Secciones")}">${o.secciones.map((s) => itemMenu({ texto: s.texto, href: s.href, icono: s.id, activo: s.id === o.actual }))}</nav>
${o.lateral ?? ''}<div class="ax-pie">${o.estadoPie ?? estado(tr("Todo funcionando"))}${o.pieExtra ?? ''}${codigoFuente()}</div></aside>
<main class="ax-principal"><nav class="ax-nav-movil" aria-label="${tr("Secciones")}" style="--n:${o.secciones.length}">${o.secciones.map((s) => html`<a href="${s.href}"${s.id === o.actual ? crudo(' aria-current="page"') : ''}>${icono(s.id)}${s.texto}</a>`)}</nav><header class="ax-barra${o.accion && String(o.accion).trim() ? '' : ' ax-barra--sola'}"><a class="ax-logo-movil" href="${o.secciones[0]?.href ?? '#'}">${logoMarca()}AIONexus</a><span class="ax-hueco"></span>${o.accion ?? ''}</header>${o.contenido}<div class="ax-pie-movil">${o.estadoPie ?? estado(tr("Todo funcionando"))}${o.pieExtra ?? ''}${codigoFuente()}</div></main></div>`);
}

/** Página suelta centrada (entrar). */
export const paginaSola = (titulo: string, contenido: Html) =>
  documento(titulo, html`<div class="ax-entrar"><div class="ax-luz" aria-hidden="true"></div>${contenido}${codigoFuente()}</div>`);

/** Ventana emergente (<dialog>): se abre con un botón que tenga data-abrir="<id>". */
export const modal = (id: string, titulo: Hijo, contenido: Hijo) =>
  html`<dialog class="ax-modal" id="${id}" aria-labelledby="${id}-t"><div class="ax-modal-cab"><h2 id="${id}-t">${titulo}</h2><button type="button" class="ax-boton ax-boton--texto" data-cerrar aria-label="${tr("Cerrar")}">✕</button></div><div class="ax-modal-cuerpo">${contenido}</div></dialog>`;
/** Botón que abre una ventana emergente. */
export const abrir = (texto: Hijo, id: string, o: BotonOpc = {}) => boton(texto, { ...o, atributos: { ...(o.atributos ?? {}), 'data-abrir': id } });
/** Botón que pide al servidor una ventana emergente (un `modal('ax-remoto', …)`) y la abre: para formularios pesados. */
export const abrirRemoto = (texto: Hijo, url: string, o: BotonOpc = {}) => boton(texto, { ...o, atributos: { ...(o.atributos ?? {}), 'data-abrir-url': url } });
/** Lista desplegable con etiqueta y ayuda. */
export const selector = (o: { nombre: string; etiqueta: string; items: [string, string][]; valor?: string; ayuda?: string; id?: string }) => {
  const id = o.id ?? `s-${o.nombre.replace(/[^a-z0-9]/gi, '')}`;
  return html`<div class="ax-campo"><label for="${id}">${o.etiqueta}</label><select class="ax-entrada" id="${id}" name="${o.nombre}">${o.items.map(([k, t]) => html`<option value="${k}"${(o.valor ?? '') === k ? html` selected` : ''}>${t}</option>`)}</select>${o.ayuda ? html`<span class="ax-ayuda">${o.ayuda}</span>` : ''}</div>`;
};
