import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import pLimit from 'p-limit';
import { descargarImagen, origenFoto, elegir, idsDeMeta, type Recursos } from '@aionexus/arte';
import { registerServerFonts } from '../origen/serverFonts.js';
import { renderMosaic, configFromParams } from '../origen/mosaic.js';
import { renderCover, coverConfigFromParams } from '../origen/cover.js';
import { contrastarLogo } from './logo.js';
import { logoPropio, type Catalogo, type Portada } from './opciones.js';

export interface Origen {
  idioma: string;
  catalogo(c: Catalogo): Promise<any[]>;
  detalle?: Recursos['detalle'];
  imagen?: typeof descargarImagen;
}
const limitar = pLimit(4);
const lienzos = pLimit(2);

export async function seleccion(p: Portada, origen: Origen) {
  const excluir = new Set(p.opciones.exclude?.split(','));
  const pos = Number(p.opciones.pick ?? 1);
  const tope = p.modo === 'cover' ? pos + 5 : Number(p.opciones.limit ?? 60);
  const listas = await Promise.all(p.catalogos.map(async c => {
    const items = await origen.catalogo(c);
    if (!items?.length) throw Error('Catálogo vacío');
    return items.filter(m => m && !excluir.has(m.id)).slice(0,tope);
  }));
  const vistos = new Set<string>();
  const mezcla = [];
  for (let i=0; i<tope && mezcla.length<tope; i++) for (const lista of listas) {
    const m = lista[i];
    if (!m || mezcla.length >= tope) continue;
    const { tmdbId } = idsDeMeta(m);
    const id = String(m.id || tmdbId || m.poster || m.background || '');
    if (!id || vistos.has(id) || !(tmdbId || m.poster || m.background)) continue;
    vistos.add(id);
    mezcla.push({ id, tmdbId, tipo: m.type === 'movie' ? 'movie' as const : 'tv' as const,
      poster: m.poster, fondo: m.background });
  }
  const fijas = p.opciones.imgs?.split(',').map(x => ({ id:x, tmdbId:undefined, tipo:'movie' as const, poster:x, fondo:x })) ?? [];
  const items = p.modo === 'cover' ? (p.catalogos.length ? mezcla : fijas).slice(pos-1,pos) : [...fijas,...mezcla].slice(0,tope);
  if (!items.length) throw Error('Sin títulos');
  return items;
}

type Items = Awaited<ReturnType<typeof seleccion>>;
function urlFoto(valor: unknown, ancho: string) {
  if (typeof valor !== 'string') return null;
  return origenFoto(/^\/[\w-]+\.(jpe?g|png|webp)$/i.test(valor) ? 'https://image.tmdb.org/t/p/'+ancho+valor : valor);
}

export function dibujar(p: Portada, items: Items, origen: Origen, corte?: AbortSignal) {
  return lienzos(async () => {
    corte?.throwIfAborted();
    const params = new URLSearchParams(p.opciones);
    const mosaico = configFromParams(params), portada = coverConfigFromParams(params);
    const fondo = mosaico.imageType === 'backdrop';
    const [idioma,region] = origen.idioma.split('-');
    const leer = async (url: string) => {
      const bytes = await (origen.imagen ?? descargarImagen)(url);
      const foto = sharp(bytes, {limitInputPixels: 16_000_000});
      const meta = await foto.metadata();
      if (meta.width * meta.height > 2_500_000) return loadImage(await foto.resize({width:1600,height:1600,fit:"inside"}).png().toBuffer());
      return loadImage(bytes);
    };
    const fotos = await Promise.all(items.map(m => limitar(async () => {
      corte?.throwIfAborted();
      const ancho = fondo ? 'w1280' : 'w500';
      const opciones: unknown[] = [];
      if (origen.detalle && m.tmdbId && /^\d+$/.test(m.tmdbId)) {
        const d = await origen.detalle(m.tipo,m.tmdbId).catch(() => null);
        if (d) {
          const orden = p.opciones.notext === '1' ? [''] : [idioma, ''];
          const poster = elegir(d.images?.posters ?? [], orden,region);
          const bg = elegir(d.images?.backdrops ?? [], orden,region);
          if (p.opciones.notext === '1') opciones.push(fondo ? bg : poster, fondo ? poster : bg);
          opciones.push(...(fondo ? [d.backdrop_path,bg,d.poster_path] : [d.poster_path,poster,d.backdrop_path]));
        }
      }
      opciones.push(...(fondo ? [m.fondo,m.poster] : [m.poster,m.fondo]));
      for (const url of new Set(opciones.map(x => urlFoto(x,ancho)))) {
        if (!url) continue;
        const imagen = await leer(url).catch(() => null);
        if (imagen) return imagen;
      }
      return null;
    })));
    const imagenes = fotos.filter(x => x !== null);
    if (!imagenes.length) throw Error('Sin imágenes');
    registerServerFonts();
    const canvas = createCanvas(portada.width, portada.height);
    const ctx = canvas.getContext('2d');
    if (p.modo === 'cover') {
      const url = logoPropio(p.opciones.logo ?? '') ? p.opciones.logo : urlFoto(p.opciones.logo,'original'), logo = url ? await leer(url) : null;
      if (logo) renderCover(ctx,imagenes[0],null,{ ...portada, text:'' });
      renderCover(ctx,imagenes[0],logo && contrastarLogo(canvas,logo,portada),portada);
    } else {
      renderMosaic(ctx,imagenes,mosaico);
      if (portada.text) renderCover(ctx,await loadImage(await canvas.encode("png")),null,{ ...portada, darken:0, bottomFade:0, vignette:0 });
    }
    const imagen = sharp(await canvas.encode('png')).resize({width: Number(p.opciones.ow || portada.width),withoutEnlargement:true});
    const formato = p.opciones.ofmt ?? 'webp';
    const datos = formato === 'png' ? await imagen.png().toBuffer() : formato === 'webp' ?
      await imagen.webp({quality:85}).toBuffer() : await imagen.jpeg({quality:82}).toBuffer();
    return { datos, tipo: 'image/'+(formato === 'jpg' ? 'jpeg' : formato) };
  });
}
