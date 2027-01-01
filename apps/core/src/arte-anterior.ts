import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { PerfilEfectivo } from '@aionexus/modelo';
import { fotograma, nativo, origenFoto, recurso, type Recursos } from '@aionexus/arte';

interface Opciones {
  host?: string;
  raiz: () => PerfilEfectivo | undefined | null;
  perfil: (token: string) => PerfilEfectivo | undefined | null;
  recursos: (p: PerfilEfectivo) => Recursos;
  lat: Parameters<typeof fotograma>[4];
}

export async function enviarImagen(rep:FastifyReply, r:Response) {
  rep.header('cache-control',r.headers.get('cache-control') || 'no-store');
  rep.header('x-arte-motor','ts');
  rep.header('referrer-policy','no-referrer');
  if (r.status===302) return rep.redirect(r.headers.get('location')!);
  if (!r.ok) return rep.code(r.status).send();
  return rep.type(r.headers.get('content-type') || 'image/jpeg').send(Buffer.from(await r.arrayBuffer()));
}

function autorizar(p:PerfilEfectivo, host:string, clave:string) {
  if (!clave || typeof clave!=='string') return false;
  const m=p.efectivas.metadatos as Record<string,unknown> | undefined;
  try {
    const u=new URL(String(m?.customPosterUrlPattern));
    const original=u.searchParams.get('access_key');
    return u.hostname===host && !!original && Buffer.byteLength(original)===Buffer.byteLength(clave)
      && timingSafeEqual(Buffer.from(original),Buffer.from(clave));
  } catch { return false; }
}

export function registrarImagenes(app:FastifyInstance, o:Opciones) {
  app.get<{Params:{token:string; tipo:string; id:string; pieza:string}}>('/p/:token/imagen/:tipo/:id/:pieza', {logLevel:'silent'}, async (req,rep)=>{
    const {token,tipo,id,pieza}=req.params;
    const p=o.perfil(token);
    if(!p || !['series','movie'].includes(tipo) || (pieza!=='background' && pieza!=='logo')) return rep.code(404).send();
    return enviarImagen(rep,await recurso(tipo==='movie'?'movie':'tv',id,pieza,p.efectivas.idiomaMetadatos,o.recursos(p)));
  });
  // Los clientes conservan URL de fichas anteriores. No registrar el query, que puede contener access_key.
  const host=o.host;
  if(!host) return;
  for (const ruta of ['poster','poster.jpg','logo','background','still','poster.jpg/logo','poster.jpg/background'] as const) {
    const pieza=ruta==='poster.jpg/logo'?'logo':ruta==='poster.jpg/background'?'background':ruta;
    app.get<{Querystring:Record<string,string>}>('/'+ruta,{logLevel:'silent'},async(req,rep)=>{
      if(req.hostname.split(':')[0]!==host) return rep.code(404).send();
      const q=req.query;
      const id=pieza==='still'?q.tmdb:q.tmdb_id;
      if(typeof id!=='string'|| !/^[1-9]\d{0,9}$/.test(id)) return rep.code(400).send();
      if(pieza==='still'){
        const src=typeof q.src==='string' && origenFoto(q.src);
        if(!src || !/^\d{1,5}$/.test(q.s) || !/^[1-9]\d{0,4}$/.test(q.e)) return rep.code(400).send();
        return enviarImagen(rep,await fotograma(id,+q.s,+q.e,'~'+Buffer.from(src).toString('base64url'),o.lat,o.raiz() ?? undefined));
      }
      const p=o.raiz();
      if(!p || !autorizar(p,host,q.access_key)) return rep.code(403).send();
      const tipo=q.type==='tv'||q.type==='series'?'tv':'movie';
      const recursos=o.recursos(p);
      if(pieza==='logo'||pieza==='background'){
        const idioma=/^[a-z]{2}(-[A-Z]{2})?$/.test(q.logo_language) ? q.logo_language : p.efectivas.idiomaMetadatos;
        return enviarImagen(rep,await recurso(tipo,id,pieza,idioma,recursos,q.size));
      }
      const episodio=q.episode_authoritative==='1' && /^\d{1,5}$/.test(q.season) && /^[1-9]\d{0,4}$/.test(q.episode)
        ? {s:+q.season,e:+q.episode} : undefined;
      return enviarImagen(rep,await nativo(p,{type:tipo==='tv'?'series':'movie',tmdbId:id,
        imdbId:/^tt\d{1,13}$/.test(q.imdb_id)?q.imdb_id:'',episodio},recursos));
    });
  }
}
