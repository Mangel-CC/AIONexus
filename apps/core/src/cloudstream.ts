/** CloudStream en el servidor: addon interno, reproducción por el servicio de plugins y sus ajustes guardados. */
import { directa } from './local.js';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { CloudStream, leerGuardado, reescribirHls, type Guardado, type Plugin, type Titulo } from '@aionexus/int-cloudstream';
import { comparar } from '../../../packages/medios/src/web.js';
import { leerSalidas, proxyDisponible, registrarAddonPropio, salidaDe } from '@aionexus/streams';
import type { Perfiles } from '@aionexus/perfiles';
import type { Salud } from '@aionexus/salud';
import { Cifrador } from '@aionexus/cifrado';

const VIGENCIA = 6 * 3600e3, MAX_LISTA = 5e6, MAX_VERSIONES = 20;
interface Enlace { p: string; u: string; h: Record<string, string>; e: number; l?: 1 }

export interface OpcionesCloudstream {
  perfiles: Perfiles; salud: Salud; secreto: string; datos: string; baseUrl: string; puerto: number;
  titulo: (tipo: string, id: string) => Promise<Titulo | null>;
  alTorrents?: (id: string, plugin: Plugin, magnets: string[]) => void;
  env?: Record<string, string | undefined>;
}
export interface AjustesCloudstream { cs: CloudStream; guardado: () => Guardado; guardar: (g: Guardado) => void }

/** null si no hay servicio configurado. */
export function registrarCloudstream(app: FastifyInstance, o: OpcionesCloudstream): AjustesCloudstream | null {
  const { CLOUDSTREAM_URL: url, CLOUDSTREAM_TOKEN: token } = o.env ?? process.env;
  if (!url || !token) return null;
  const guardado = () => leerGuardado(o.perfiles.credencialDe('cloudstream', ''));
  const guardar = (g: Guardado) => o.perfiles.guardarCredencial('cloudstream', JSON.stringify(g), null);
  const cs = new CloudStream({
    url, token, cache: path.join(o.datos, 'cloudstream.db'), cifrador: new Cifrador(o.secreto, 'aionexus/cache'), guardado,
    medir: (f, fn) => o.salud.medir(f, fn),
    proxy: async (p) => {
      const s = leerSalidas(o.perfiles.credencialDe('salidas', ''));
      return proxyDisponible(salidaDe(s, p.salida || guardado().repos.find((r) => r.id === p.repo)?.salida, s.repos));
    },
    alIncompatible: (id, motivo) => { const g = guardado(), p = g.plugins.find((x) => x.id === id); if (p) { p.motivo = motivo; guardar(g); } },
  });

  const llave = new Cifrador(o.secreto, 'aionexus/cloudstream'), clave = llave.huella('addon');
  const sellar = (x: Enlace) => llave.cifrar(JSON.stringify(x)).toString('base64url');
  const abrir = (d: string): Enlace | null => { try { const x = JSON.parse(llave.descifrar(Buffer.from(d, 'base64url'))); return x.e > Date.now() ? x : null; } catch { return null; } };
  const interno = '/interno/:clave/cloudstream';

  app.get<{ Params: { clave: string } }>(`${interno}/manifest.json`, async (req, rep) => {
    if (req.params.clave !== clave || !directa(req)) return rep.code(404).send();
    return { id: 'dev.aionexus.cloudstream', version: '0.0.1', name: 'CloudStream', description: 'Plugins de CloudStream', resources: ['stream'], types: ['movie', 'series'], idPrefixes: ['tt', 'tmdb:'], catalogs: [] };
  });
  app.get<{ Params: { clave: string; type: string; id: string } }>(`${interno}/stream/:type/:id.json`, async (req, rep) => {
    if (req.params.clave !== clave || !directa(req)) return rep.code(404).send();
    const tipo = req.params.type, id = decodeURIComponent(req.params.id);
    if (!['movie', 'series'].includes(tipo) || !cs.activos(tipo).length) return { streams: [] };
    const r = await cs.obtener(tipo, id, () => o.titulo(tipo, id), 6000, (p, m) => o.alTorrents?.(id, p, m));
    const t = r.some((x) => x.fuentes.length) ? await o.titulo(tipo, id) : null;
    return { streams: r.flatMap(({ plugin, fuentes }) => fuentes.map((e) => ({ plugin, e }))).sort((a, b) => comparar(a.e, b.e)).slice(0, MAX_VERSIONES).map(({ plugin, e }) => cs.versionDe(o.baseUrl, plugin, tipo, id, e, t)) };
  });

  app.get<{ Params: { v: string; k: string } }>('/cs/v/:v/:k', async (req, rep) => {
    const x = await cs.reproducir(req.params.v, req.params.k, o.titulo).catch((e) => { req.log.warn({ err: e?.message }, 'cloudstream: reproducir'); return null; });
    if (!x) return rep.code(404).type('text/plain').send('El video ya no está disponible');
    const lista = x.hls || /\.m3u8(\?|$)/i.test(x.url);
    return rep.header('cache-control', 'no-store').redirect(`${o.baseUrl}/cs/r/${sellar({ p: x.plugin, u: x.url, h: x.cab, e: Date.now() + VIGENCIA, ...(lista ? { l: 1 as const } : {}) })}/v${lista ? '.m3u8' : '.mp4'}`, 302);
  });
  // HEAD explícito: el automático de Fastify pone tamaño 0.
  app.route<{ Params: { d: string; f: string } }>({ method: ['GET', 'HEAD'], url: '/cs/r/:d/:f', handler: async (req, rep) => {
    const x = abrir(req.params.d);
    if (!x) return rep.code(404).send();
    const cabeza = req.method === 'HEAD', rango = cabeza ? 'bytes=0-0' : req.headers.range;
    const r = await cs.abrir(x.p, x.u, x.h, x.l ? undefined : rango).catch(() => null);
    if (!r) return rep.code(502).send();
    const tipo = r.headers.get('content-type') ?? '';
    rep.header('cache-control', 'no-store').header('access-control-allow-origin', '*');
    if (x.l || /mpegurl/i.test(tipo)) {
      if (!r.ok) { await r.body?.cancel(); return rep.code(r.status).send(); }
      const partes: Uint8Array[] = []; let n = 0;
      for await (const b of r.body as unknown as AsyncIterable<Uint8Array>) { n += b.length; if (n > MAX_LISTA) return rep.code(502).send(); partes.push(b); }
      const texto = Buffer.concat(partes).toString('utf8');
      if (!texto.trimStart().startsWith('#EXTM3U')) return rep.code(502).send();
      return rep.type('application/vnd.apple.mpegurl').send(reescribirHls(texto, r.headers.get('x-relay-final') || x.u,
        (u, l) => `${o.baseUrl}/cs/r/${sellar({ p: x.p, u, h: x.h, e: x.e, ...(l ? { l: 1 as const } : {}) })}/${l ? 'v.m3u8' : 's.ts'}`));
    }
    for (const c of ['accept-ranges', 'content-range', 'content-length', 'last-modified', 'etag']) { const v = r.headers.get(c); if (v) rep.header(c, v); }
    rep.type(tipo || 'application/octet-stream');
    if (cabeza) {
      const total = r.headers.get('content-range')?.split('/')[1]; await r.body?.cancel();
      rep.removeHeader('content-range'); if (total && /^\d+$/.test(total)) rep.header('content-length', total);
      return rep.code(r.ok ? 200 : r.status).send();
    }
    rep.code(r.status);
    return r.body ? rep.send(Readable.fromWeb(r.body as any)) : rep.send();
  } });
  registrarAddonPropio('CloudStream', `http://127.0.0.1:${o.puerto}/interno/${clave}/cloudstream/manifest.json`, 9000, {}, true, true);
  return { cs, guardado, guardar };
}
