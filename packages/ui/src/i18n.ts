import { AsyncLocalStorage } from 'node:async_hooks';
import es from './es.js';
import en from './en.js';

export type IdiomaPanel = 'es' | 'en';
export type PreferenciaPanel = IdiomaPanel | 'auto';
const contexto = new AsyncLocalStorage<IdiomaPanel>();
export const idiomaPanel = () => contexto.getStore() ?? 'es';
export const conIdioma = <T>(idioma: IdiomaPanel, fn: () => T) => contexto.run(idioma, fn);
export function elegirIdioma(preferencia: string | null, cabecera?: string): IdiomaPanel {
  if (preferencia !== 'auto') return preferencia === 'en' ? 'en' : 'es';
  const opciones = (cabecera ?? '').toLowerCase().split(',').map(item => {
    const [tag, calidad = 'q=1'] = item.trim().split(/\s*;\s*/);
    return { idioma: tag.split('-')[0], q: Number(calidad.replace(/^q=/, '')) };
  }).filter(x => ['es', 'en'].includes(x.idioma) && x.q > 0 && x.q <= 1);
  return opciones.sort((a, b) => b.q - a.q)[0]?.idioma === 'en' ? 'en' : 'es';
}

const agregados: Record<string, string> = {};
/** Traducciones al inglés de una extensión. */
export const agregarTextos = (textos: Record<string, string>) => void Object.assign(agregados, textos);

// El literal español es la clave. Solo se traducen textos propios, antes de escapar el HTML.
export function tr(clave: string, ...variables: unknown[]): string {
  const dic: Record<string,string> = idiomaPanel() === 'en' ? en : es;
  const texto = Object.hasOwn(dic, clave) ? dic[clave] : idiomaPanel() === 'en' && Object.hasOwn(agregados, clave) ? agregados[clave] : clave;
  return variables.length ? texto.replace(/\{(\d+)\}/g, (_, i) => String(variables[Number(i)])) : texto;
}

export function porIdioma<T>(crear: () => T) {
  const valores = new Map<IdiomaPanel,T>();
  return () => {
    const idioma = idiomaPanel();
    if (!valores.has(idioma)) valores.set(idioma, crear());
    return valores.get(idioma)!;
  };
}

export function numeroPanel(n: number, decimales?: number) {
  if (idiomaPanel() === 'es') return decimales === undefined ? String(n) : n.toFixed(decimales);
  return new Intl.NumberFormat('en', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(n);
}
