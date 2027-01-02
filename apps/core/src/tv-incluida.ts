/**
 * TV en vivo incluida: sirve el motor de `@aionexus/tv` con las rutas de un addon, bajo una clave propia de la
 * instalación. Los perfiles la usan como cualquier otro addon con catálogos.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { leerGenerales } from '@aionexus/streams';
import type { Perfiles } from '@aionexus/perfiles';
import { escribirXmltv, GENEROS, idUrl, PIEZAS, type Canal, type MotorTv, type Pieza } from '@aionexus/tv';

const PAGINA = 100;
const enlaceDe = (perfiles: Perfiles, id: string) => { try { return String(JSON.parse(perfiles.credencialDe(`addon:${id.slice(7)}`, '') ?? '{}').url ?? ''); } catch { return ''; } };
/** El enlace es de la TV incluida, aunque el addon tenga otro nombre. */
export const esTvIncluida = (url: string) => /\/tv\/[0-9a-f]{32}\/manifest\.json$/.test(url);
export const usaTvIncluida = (perfiles: Perfiles, g: { id: string }[]) => g.some((a) => a.id.startsWith('custom:') && esTvIncluida(enlaceDe(perfiles, a.id)));
/** Addons generales activos con enlace propio; ni la TV incluida ni el motor externo, que ya salen de las mismas listas. */
export function addonsInstalados(perfiles: Perfiles) {
  const externo = (process.env.TVMX_URL || '').replace(/\/+$/, '');
  return (leerGenerales(perfiles.credencialDe('addons-generales', '') ?? undefined) ?? []).filter((a) => a.activo && a.id.startsWith('custom:')).flatMap((a) => {
    const url = enlaceDe(perfiles, a.id); return url && !esTvIncluida(url) && !(externo && url.startsWith(externo)) ? [{ id: a.id, nombre: a.nombre, url }] : [];
  });
}
export const claveTv = (secreto: string) => createHmac('sha256', secreto).update('tv-en-vivo').digest('hex').slice(0, 32);

export function registrarTv(app: FastifyInstance, tv: MotorTv, o: { clave: string; baseUrl: string }) {
  const base = `${o.baseUrl}/tv/${o.clave}`, buena = Buffer.from(o.clave);
  const entra = (k: string, rep: FastifyReply) => { const b = Buffer.from(k); if (b.length === buena.length && timingSafeEqual(b, buena)) { rep.header('access-control-allow-origin', '*'); return true; } void rep.code(404).send(); return false; };
  const canal = (id: string) => tv.canales.get(id);
  const meta = (c: Canal) => {
    const g = tv.genero(c), a = tv.ahora(c);
    return { id: `${tv.prefijo}${c.id}`, type: 'tv', name: c.nombre, poster: tv.imagen(c, 'p', base), posterShape: 'poster', logo: tv.imagen(c, 't', base), background: tv.imagen(c, 'f', base), genres: [g], description: a ? `Ahora: ${a.t}${a.d ? `\n${a.d}` : ''}` : g };
  };
  const manifest = () => {
    const usados = new Set(tv.visibles().map((c) => tv.genero(c)));
    return { id: 'dev.aionexus.tv', version: '1.0.0', name: tv.nombre, description: 'Canales de TV en vivo con cambio automático de fuente.', resources: ['catalog', 'meta', 'stream'], types: ['tv'], idPrefixes: [tv.prefijo],
      catalogs: tv.activa ? [{ type: 'tv', id: 'tv.canales', name: tv.nombre, extra: [{ name: 'genre', options: GENEROS.filter((g) => usados.has(g)) }, { name: 'search' }, { name: 'skip' }] }] : [], behaviorHints: { configurable: false } };
  };
  type P = { Params: { clave: string; '*': string } };
  app.get<P>('/tv/:clave/*', async (req, rep) => {
    if (!entra(req.params.clave, rep)) return rep;
    const ruta = req.raw.url!.split('?')[0].split('/').slice(3).map((x) => { try { return decodeURIComponent(x); } catch { return x; } }), [r, x, y] = ruta, sin = (s = '') => s.replace(/\.(json|m3u8|ts|mp4|png|jpg)$/, '');
    const id = (s = '') => { const x = sin(s); return x.startsWith(tv.prefijo) ? x.slice(tv.prefijo.length) : x; };
    if (r === 'manifest.json') return manifest();
    if (r === 'catalog' && x === 'tv') {
      const q = new URLSearchParams(sin(req.raw.url!.split('?')[0].split('/')[6])), salto = Math.max(0, Number(q.get('skip')) || 0);
      const cs = (q.get('search') ? tv.buscar(q.get('search')!) : tv.visibles()).filter((c) => !q.get('genre') || tv.genero(c) === q.get('genre'));
      return rep.header('cache-control', 'max-age=300').send({ metas: cs.slice(salto, salto + PAGINA).map(meta) });
    }
    if (r === 'meta') { const c = canal(id(y)); return { meta: c ? meta(c) : null }; }
    if (r === 'stream') { const c = canal(id(y)); return { streams: c ? [{ name: tv.nombre, title: c.nombre, url: `${base}/live/${idUrl(c.id)}/index.m3u8`, behaviorHints: { notWebReady: false, bingeGroup: 'tv' } }] : [] }; }
    if (r === 'live' && y) {
      if (y === 'index.m3u8') { const l = await tv.sesion(x)?.playlist(); return l ? rep.type('application/vnd.apple.mpegurl').header('cache-control', 'no-cache').send(l) : rep.code(503).send(); }
      const s = tv.sesion(x, false), n = Number(sin(y)), b = s && Number.isInteger(n) ? (y.endsWith('.mp4') ? s.encabezado(n) : await s.parte(n)) : null;
      return b ? rep.type(y.endsWith('.mp4') ? 'video/mp4' : 'video/mp2t').header('cache-control', 'max-age=60').send(b) : rep.code(404).send();
    }
    if (r === 'logo') { const m = /^(.+)-([a-z])$/.exec(sin(x)), p = m?.[2] as Pieza, b = m && Object.hasOwn(PIEZAS, p) ? await tv.logo(m[1], p) : null; return b ? rep.type(PIEZAS[p] === 'jpg' ? 'image/jpeg' : 'image/png').header('cache-control', 'public, max-age=604800').send(b) : rep.code(404).send(); }
    if (r === 'portada') { const b = await tv.portada(sin(x)); return b ? rep.type('image/jpeg').header('cache-control', 'public, max-age=86400').send(b) : rep.code(404).send(); }
    // Para aplicaciones de IPTV: la misma lista ya revisada, con guía.
    if (r === 'lista.m3u') return rep.type('audio/x-mpegurl; charset=utf-8').send(`#EXTM3U url-tvg="${base}/guia.xml.gz"\n` + tv.visibles().map((c) => { const n = c.nombre.replace(/[,"\r\n]/g, ' '); return `#EXTINF:-1 tvg-id="${c.id}" tvg-name="${n}" tvg-logo="${tv.imagen(c, 'c', base) ?? ''}" group-title="${tv.genero(c)}",${n}\n${base}/live/${idUrl(c.id)}/index.m3u8\n`; }).join(''));
    if (r === 'guia.xml.gz') return rep.type('application/gzip').send(gzipSync(escribirXmltv([...tv.canales.values()], tv.guia)));
    return rep.code(404).send();
  });
}
