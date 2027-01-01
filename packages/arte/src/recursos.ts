import { createCanvas } from '@napi-rs/canvas';
import { elegir, type Recursos } from './motor.js';

const hosts = new Set(['image.tmdb.org','artworks.thetvdb.com','thetvdb.com','www.thetvdb.com',
  'images.metahub.space','episodes.metahub.space','img.anili.st','media.kitsu.app','media.kitsu.io',
  's4.anilist.co','cdn.myanimelist.net']);

/** Solo imágenes públicas de los CDN de fichas. Nunca se siguen redirecciones del servidor. */
export function origenFoto(src: string): string | null {
  if (!src || src.length > 1400) return null;
  try {
    const u = new URL(src);
    if (!hosts.has(u.hostname) || u.username || u.password || u.port || !/^https?:$/.test(u.protocol)
      || !/\.(?:jpe?g|png|webp)$/i.test(u.pathname)) return null;
    u.protocol='https:';
    u.hash='';
    return u.href;
  } catch { return null; }
}

export async function recurso(tipo: 'movie'|'tv', id:string, pieza:'logo'|'background', locale:string, recursos:Recursos, tamano='w1280'): Promise<Response> {
  if (!/^[1-9]\d{0,9}$/.test(id)) return new Response(null,{status:400});
  const info=await recursos.detalle(tipo,id);
  const [idioma,region = ''] = locale.split('-');
  const logo=pieza==='logo';
  const imagenes=info.images;
  const ruta=logo ? elegir(imagenes?.logos ?? [],[idioma,'en',info.original_language ?? '',''],region)
    : elegir(imagenes?.backdrops ?? [],['',idioma,'en'],region) || info.backdrop_path;
  const headers=new Headers({'cache-control':'private, max-age=21600'});
  if (ruta && /^\/[\w-]+\.(png|webp|jpe?g)$/i.test(ruta)) {
    const size=logo ? 'original' : ['w300','w780','w1280','original'].includes(tamano) ? tamano : 'w1280';
    headers.set('location','https://image.tmdb.org/t/p/'+size+ruta);
    return new Response(null,{status:302,headers});
  }
  const titulo=info.name || info.title;
  if (!logo || !titulo) return new Response(null,{status:404});
  const canvas=createCanvas(920,190);
  const ctx=canvas.getContext('2d');
  ctx.font='bold 84px sans-serif';
  ctx.fillStyle='#ffffff';
  ctx.textAlign='center';
  ctx.fillText(titulo,460,125,890);
  headers.set('content-type','image/png');
  return new Response(new Uint8Array(canvas.toBuffer('image/png')),{headers});
}
