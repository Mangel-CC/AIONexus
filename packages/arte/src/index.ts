export { elegir, descargarImagen } from './motor.js';
import { idsDeMeta } from './ids.js';
export { idsDeMeta };
import { versionArte } from './disponibilidad.js';
export { registrarPistasArte } from './disponibilidad.js';
export { recurso, origenFoto } from './recursos.js';
export { nativo, type Recursos };
export { miniaturas, fotograma } from './episodios.js';
import { nativo, type Recursos } from './motor.js';
export { valoraciones, valoracionesGuardadas, type Resenas } from './nota.js';
export { poster, episodio } from './pill.js';
import type { PerfilEfectivo } from '@aionexus/modelo';

export interface PedidoPoster {
  type: 'movie' | 'series';
  tmdbId: string;
  imdbId: string;
  rank?: number;
  episodio?: {s:number; e:number};
}

const ARTE_URL = (process.env.ARTE_URL || '').replace(/\/$/, '');
const motor = () => process.env.ARTE_MOTOR || 'auto';
export const arteActivo = (plantilla = 'layout=pill') =>
  (motor() !== 'python' && new URLSearchParams(plantilla).get('layout') === 'pill') ||
  (!!ARTE_URL && motor() !== 'ts');

export async function respuestaPoster(
  perfil: PerfilEfectivo,
  p: PedidoPoster,
  recursos: () => Recursos,
): Promise<Response> {
  if (
    !perfil.efectivas.arte ||
    !/^[1-9][0-9]{0,9}$/.test(p.tmdbId) ||
    (p.rank !== undefined && (!Number.isInteger(p.rank) || p.rank < 1 || p.rank > 25))
  )
    return new Response(null, { status: 404 });
  const plantilla = new URLSearchParams(perfil.efectivas.arte);
  if (motor() !== 'python' && plantilla.get('layout') === 'pill') {
    try {
      return await nativo(perfil, p, recursos());
    } catch (error) {
      if (motor() === 'ts' || !ARTE_URL) throw error;
    }
  }
  const url = urlInterna(perfil, p);
  if (!url || motor() === 'ts') return new Response(null, { status: 404 });
  return fetch(url, { signal: AbortSignal.timeout(30000), redirect: 'error' });
}

/** URL pública del póster de un título para un enlace de perfil (lo sirve el núcleo). */
export function urlPoster(baseUrl: string, token: string, p: PedidoPoster): string {
  const q = p.rank ? `?rank=${p.rank}` : '';
  return `${baseUrl}/p/${token}/arte/${p.type}/${encodeURIComponent(p.tmdbId)}/${encodeURIComponent(p.imdbId || 'none')}.jpg${q}`;
}

/** URL interna de arte con el diseño del perfil. */
export function urlInterna(perfil: PerfilEfectivo, p: PedidoPoster): string | null {
  const plantilla = perfil.efectivas.arte;
  if (!ARTE_URL || !plantilla) return null;
  const q = plantilla
    .replaceAll('{tmdb_id}', encodeURIComponent(p.tmdbId))
    .replaceAll('{imdb_id}', encodeURIComponent(p.imdbId || ''))
    .replaceAll('{type}', p.type === 'series' ? 'tv' : 'movie');
  return `${ARTE_URL}/poster.jpg?${q}${p.rank ? `&rank=${p.rank}` : ''}${process.env.ARTE_ACCESS_KEY ? `&access_key=${encodeURIComponent(process.env.ARTE_ACCESS_KEY)}` : ''}`;
}

/** Reescribe posters de una lista de metas para que pasen por arte. */
export function reescribir(
  baseUrl: string,
  token: string,
  perfil: PerfilEfectivo,
  metas: any[],
  conRango = false,
) {
  if (!arteActivo(perfil.efectivas.arte) || !perfil.efectivas.arte) return metas;
  return metas.map((m, i) => {
    const { tmdbId, imdbId } = idsDeMeta(m);
    if (!tmdbId) return m;
    const type = m.type === 'series' ? 'series' : 'movie';
    return {
      ...m,
      ...piezasAnteriores(m, baseUrl, token, type, tmdbId),
      poster: versionArte(urlPoster(baseUrl, token, {
        type,
        tmdbId,
        imdbId: imdbId || '',
        rank: conRango && i < 25 ? i + 1 : undefined,
      }), perfil, type === 'movie' ? 'movie' : 'tv', tmdbId, undefined, imdbId),
    };
  });
}

// Fichas ya guardadas por el motor o por un addon externo. Evitar publicar la clave de las URL anteriores.
function piezasAnteriores(m:any, base:string, token:string, tipo:string, id:string) {
  const piezas:Record<string,string>={};
  for(const k of ['logo','background']) {
    const raw=m[k];
    if(typeof raw!=='string') continue;
    try {
      const u=new URL(raw);
      if(u.hostname===process.env.ARTE_HOST_ANTERIOR && /^\d+$/.test(id))
        piezas[k]=[base,'p',token,'imagen',tipo,id,k].join('/');
    } catch { /* una ruta relativa es del proveedor */ }
  }
  return piezas;
}
