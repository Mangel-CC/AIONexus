/** Repos de CloudStream: lectura de su lista de plugins y lo que se guarda de los elegidos. */
import { createHash } from 'node:crypto';

export interface Repo { id: string; nombre: string; url: string; /** Conexión de sus plugins; sin definir = la general. */ salida?: string }
export interface Plugin {
  id: string; repo: string; interno: string; nombre: string; url: string; hash?: string; version: number; idioma: string; tipos: string[];
  activo: boolean; salida?: string;
  /** Por qué no puede funcionar en el servidor. */
  motivo?: string;
  /** Listas que ofrece, para usarlas como catálogos. */
  listas?: string[];
}
export interface Guardado { repos: Repo[]; plugins: Plugin[] }
export type Oferta = Pick<Plugin, 'id' | 'interno' | 'nombre' | 'url' | 'hash' | 'version' | 'idioma' | 'tipos'> & { descripcion: string; caido: boolean };

export function leerGuardado(dato: string | null | undefined): Guardado {
  try { const v = JSON.parse(dato || '{}'); return { repos: Array.isArray(v?.repos) ? v.repos : [], plugins: Array.isArray(v?.plugins) ? v.plugins : [] }; }
  catch { return { repos: [], plugins: [] }; }
}

/** Enlace https del repo, también desde `cloudstreamrepo://`; null si no sirve. */
export function enlaceRepo(texto: string): string | null {
  const t = texto.trim().replace(/^cloudstreamrepo:\/\//i, 'https://');
  try { const u = new URL(t); return u.protocol === 'https:' && !u.username && u.hostname.includes('.') ? u.toString() : null; } catch { return null; }
}

/** JSON con comentarios o comas de más, como el de algunos repos. */
export function leerJson(texto: string): any {
  try { return JSON.parse(texto); } catch {
    // Las cadenas se copian tal cual; fuera de ellas se quitan comentarios y comas finales.
    const limpio = texto.replace(/^\uFEFF/, '').replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, s) => s ?? '')
      .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[\]}])/g, (_, s) => s ?? '');
    return JSON.parse(limpio);
  }
}

const corto = (t: string, n = 12) => createHash('sha256').update(t).digest('hex').slice(0, n);
export const idRepo = (url: string) => `r${corto(url, 8)}`;

export function leerPlugins(lista: unknown, base: string): Oferta[] {
  if (!Array.isArray(lista)) throw new Error('la lista de plugins no es válida');
  const vistos = new Set<string>();
  return lista.flatMap((x: any): Oferta[] => {
    let url: string; try { url = new URL(String(x?.url ?? ''), base).toString(); } catch { return []; }
    const interno = String(x?.internalName ?? x?.name ?? '').trim();
    if (!interno || !url.startsWith('https://') || vistos.has(interno)) return [];
    vistos.add(interno);
    const hash = String(x.fileHash ?? '');
    return [{ id: `p${corto(`${base}|${interno}`)}`, interno, nombre: String(x.name || interno).replace(/Provider$/, '').trim().slice(0, 60), url,
      ...(/^sha256-/.test(hash) ? { hash } : {}), version: Number(x.version) || 0, idioma: String(x.language ?? '').toLowerCase().slice(0, 12),
      tipos: (Array.isArray(x.tvTypes) ? x.tvTypes : []).map(String).slice(0, 12), descripcion: String(x.description ?? '').slice(0, 300), caido: Number(x.status ?? 1) === 0 }];
  });
}

/** Baja un repo: `repo.json` con sus listas, o una lista de plugins directa. */
export async function leerRepo(url: string, bajar: (url: string) => Promise<string>): Promise<{ nombre: string; plugins: Oferta[] }> {
  const raiz = leerJson(await bajar(url));
  if (Array.isArray(raiz)) return { nombre: new URL(url).hostname, plugins: leerPlugins(raiz, url) };
  const listas = (Array.isArray(raiz?.pluginLists) ? raiz.pluginLists : []).map((x: unknown) => new URL(String(x), url).toString()).slice(0, 8);
  if (!listas.length) throw new Error('el enlace no es de un repo de CloudStream');
  const partes = await Promise.allSettled(listas.map(async (l: string) => leerPlugins(leerJson(await bajar(l)), url)));
  const bien = partes.filter((p) => p.status === 'fulfilled');
  if (!bien.length) throw new Error('no se pudo leer su lista de plugins');
  const vistos = new Set<string>();
  return { nombre: String(raiz.name || new URL(url).hostname).trim().slice(0, 60), plugins: bien.flatMap((p) => p.value).filter((p) => !vistos.has(p.id) && !!vistos.add(p.id)) };
}

const PELICULA = /^(movie|animemovie|documentary|torrent|others?)$/i, SERIE = /^(tvseries|anime|ova|cartoon|asiandrama)$/i;
export const ofreceVideo = (tipos: string[]) => !tipos.length || tipos.some((t) => PELICULA.test(t) || SERIE.test(t));
export const sirvePara = (tipos: string[], tipo: string) => !tipos.length || tipos.some((t) => (tipo === 'movie' ? PELICULA : SERIE).test(t));

/** Código de idioma del repo → idioma como lo nombra AIONexus. */
const IDIOMAS: Record<string, string> = { mx: 'Latino', co: 'Latino', 'es-mx': 'Latino', 'es-419': 'Latino', es: 'Spanish', en: 'English', pt: 'Portuguese', 'pt-br': 'Portuguese', br: 'Portuguese', fr: 'French', it: 'Italian', de: 'German', ja: 'Japanese', ko: 'Korean', hi: 'Hindi', ar: 'Arabic', ru: 'Russian', tr: 'Turkish', pl: 'Polish', vi: 'Vietnamese', id: 'Indonesian', zh: 'Chinese', th: 'Thai', uk: 'Ukrainian' };
export const idiomaPlugin = (codigo: string) => IDIOMAS[codigo.toLowerCase()];
