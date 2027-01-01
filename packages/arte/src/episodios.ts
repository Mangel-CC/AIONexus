import type { PerfilEfectivo } from '@aionexus/modelo';
import { principal, sello, versionArte, vincularSerie } from './disponibilidad.js';
import { episodio } from './pill.js';
import { origenFoto } from './recursos.js';
import { insignias, componer, descargarImagen } from './motor.js';
import type { PedidoPoster } from './index.js';
import { idsDeMeta } from './ids.js';

interface Video {
  thumbnail?: string;
  season: number;
  episode: number;
}
const archivo = /^[\w-]+\.(?:jpg|png|webp)$/i;
export function miniaturas(base: string, token: string, meta: { videos?: Video[]; type?: PedidoPoster['type'] }, perfil?: PerfilEfectivo) {
  const { tmdbId, imdbId } = idsDeMeta(meta);
  if (meta.type !== 'series' || !tmdbId || !/^\d+$/.test(tmdbId) || !Array.isArray(meta.videos)) return meta;
  if (perfil) vincularSerie(perfil.id, tmdbId, imdbId);
  const videos = meta.videos.map((v) => {
    let src=v.thumbnail;
    if (!src || typeof src !== 'string') return v;
    try {
      const u = new URL(src);
      if (u.hostname === process.env.ARTE_HOST_ANTERIOR && u.pathname === '/still') src=u.searchParams.get('src') || '';
    } catch { return v; }
    const foto = src.match(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)\/([\w.-]+)$/);
    const permitida = origenFoto(src);
    const nombre = foto && archivo.test(foto[1]) ? foto[1] :
      permitida ? '~' + Buffer.from(permitida).toString('base64url') : null;
    if (
      !nombre ||
      !Number.isSafeInteger(v.season) ||
      !Number.isSafeInteger(v.episode) ||
      v.season < 0 ||
      v.episode < 1
    )
      return v;
    const url = [base, 'p', token, 'fotograma', tmdbId, v.season, v.episode, nombre].join('/');
    const thumbnail = perfil ? versionArte(url, perfil, 'tv', tmdbId, {s:v.season, e:v.episode}) : url;
    return { ...v, thumbnail };
  });
  return { ...meta, videos };
}
type Consulta = (tipo: 'tv', id: string, cap: { s: number; e: number }) => Promise<unknown>;
type Entrada = { jpg?: Buffer; vence: number };
const cache = new Map<string, Promise<Entrada>>();
export async function fotograma(
  id: string,
  s: number,
  e: number,
  nombre: string,
  consulta: Consulta,
  p?: PerfilEfectivo,
): Promise<Response> {
  const ruta = nombre.startsWith('~') && nombre.length < 2000
    ? origenFoto(Buffer.from(nombre.slice(1),'base64url').toString('utf8'))
    : archivo.test(nombre) && nombre.length <= 160 ? 'https://image.tmdb.org/t/p/w500/' + nombre : null;
  if (
    !/^[1-9]\d{0,9}$/.test(id) ||
    !Number.isSafeInteger(s) ||
    !Number.isSafeInteger(e) ||
    s < 0 ||
    e < 1 ||
    !ruta
  )
    return new Response(null, { status: 404 });

  const idioma = p ? principal(p)?.id : undefined;
  const ocultar = p && new URLSearchParams(p.efectivas.arte).get('lat') === '0';
  const marca = p && !ocultar ? sello(p, 'tv', id, { s, e }) : undefined;
  const key = JSON.stringify([p?.id, idioma, ocultar, marca, id, s, e, nombre]);
  async function crear(): Promise<Entrada> {
    try {
      const { lat, ver, codigo } = !ocultar && idioma === 'Latino'
        ? insignias(await consulta('tv', id, { s, e })) : marca ?? {};
      if (!lat) return { vence: Date.now() + 3600_000 };
      const raw = await descargarImagen(ruta!);
      const jpg = await componer(() => episodio(raw, lat, ver, codigo));
      return { jpg, vence: Date.now() + 3600_000 };
    } catch {
      return { vence: Date.now() + 60_000 };
    }
  }
  const previo = cache.get(key);
  if (previo && (await previo).vence < Date.now() && cache.get(key) === previo) cache.delete(key);
  if (!cache.has(key)) {
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    cache.set(key, crear());
  }
  const { jpg, vence } = await cache.get(key)!;
  const headers = new Headers({
    'cache-control': 'private, max-age=' + Math.max(0, Math.floor((vence - Date.now()) / 1000)),
  });
  if (!jpg) {
    headers.set('location', ruta);
    return new Response(null, { status: 302, headers });
  }
  headers.set('content-type', 'image/jpeg');
  return new Response(new Uint8Array(jpg), { headers });
}
