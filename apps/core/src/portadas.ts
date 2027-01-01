import type { FastifyInstance } from 'fastify';
import type { Catalogo, Portadas } from '@aionexus/portadas';

// Los catálogos de addons se resolverían con una petición a su manifiesto externo.
export const admitePortada = (c: Catalogo) => c.type !== 'tv' && !/^(ax\.|nuvio\.|search\.|gemini\.search)/.test(c.id);

/** Enlace de lectura independiente del manifiesto. */
export function registrarPortadas(app: FastifyInstance, motor: Portadas) {
  app.get<{ Params: { id: string } }>('/portadas/:id', async (req, rep) => {
    const { id } = req.params;
    const foto = /^[\w-]{32}$/.test(id) ? await motor.imagen(id) : null;
    if (!foto) return rep.header('cache-control','no-store').code(404).send();
    rep.header('cache-control', 'public, max-age=120, s-maxage=900, stale-while-revalidate=300, stale-if-error=86400')
      .header('cloudflare-cdn-cache-control','public, max-age=900, stale-while-revalidate=300, stale-if-error=86400')
      .header('etag',foto.etag).header('x-content-type-options','nosniff');
    const previo = req.headers['if-none-match']?.split(',').map(x=>x.trim().replace(/^W\//,''));
    if (previo?.includes(foto.etag) || previo?.includes('*')) return rep.code(304).send();
    return rep.type(foto.tipo).send(foto.datos);
  });
}
