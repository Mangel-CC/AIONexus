import { configFromParams } from '../origen/mosaic.js';

export type Catalogo = { type: string; id: string; genre?: string };
export type Portada = { modo: 'render' | 'cover'; catalogos: Catalogo[]; opciones: Record<string, string> };
export const fuentes = ['Poppins','Roboto','Oswald','Playfair Display','Bebas Neue','Anton'];
export const estilos = { netflix: 'Inclinado', grid: 'Cuadrícula', backdrops: 'Fondos', cover: 'Imagen única' };
export const limites: Record<string, [number, number]> = {
  w: [64,3840], h: [64,3840], ow: [64,3840], cols: [1,32], gap: [0,200], rot: [-360,360],
  radius: [0,400], stagger: [0,1], darken: [0,1], vignette: [0,1], fade: [0,1], scale: [0.2,5],
  limit: [1,60], pick: [1,100], bgscale: [0.2,5], textsize: [0.001,1], textx: [-1,2], texty: [-1,2],
  textangle: [-360,360], textshadow: [0,1], plateopacity: [0,1], platesize: [0,1], plateslant: [-1,1],
  platefade: [0,1], plateblur: [0,100], logoscale: [0,2], logox: [-1,2], logoy: [-1,2], logoangle: [-360,360],
};
const rutaTmdb = /^\/[\w-]+\.(jpe?g|png|webp)$/i;
const quitarTmdb = (v: string) => v.trim().replace(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:original|w\d+)/,'');
/** Logos propios: además de TMDB, los alojados en ImageKit. */
export const logoPropio = (v: string) => /^https:\/\/ik\.imagekit\.io\/[\w./%-]{1,300}\.(png|webp|jpe?g)$/i.test(v);
const comunes = 'imgs w h ow ofmt type bg darken vignette fade text font textcolor textbold textsize textx texty textangle textshadow'.split(' ');
const deModo = {
  render: 'preset cols gap rot radius stagger scale limit exclude'.split(' '),
  cover: 'pick notext bgscale plate platecolor plateopacity platesize plateslant platefade plateblur logo logoscale logox logoy logoangle'.split(' '),
};
const valores: Record<string, string[]> = {
  ofmt: ['jpeg','jpg','png','webp'], type: ['poster','backdrop'], preset: ['netflix','grid','backdrops'], font: fuentes,
  plate: ['none','left','right','top','bottom'], textbold: ['0','1'], notext: ['0','1'],
};

export function configurar(modo: Portada['modo'], catalogos: Catalogo[], params: URLSearchParams, avisos: string[] = []): Portada {
  const opciones: Record<string,string> = {};
  for (const [k,v] of params) {
    if (k === 'catalog' || !v) continue;
    if (![...comunes,...deModo[modo]].includes(k)) {
      avisos.push(/^[\w-]{1,40}$/.test(k) ? k : 'parámetro desconocido');
      continue;
    }
    const rango = limites[k];
    if (rango) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < rango[0] || n > rango[1] ||
        (['w','h','ow','cols','limit','pick'].includes(k) && !Number.isInteger(n))) throw Error(`Valor fuera de rango (${k}).`);
    }
    if ((valores[k] && !valores[k].includes(v)) ||
      (['bg','textcolor','platecolor'].includes(k) && !/^[0-9a-f]{6}$/i.test(v)) ||
      (k === 'exclude' && !/^[\w.,: -]{1,2000}$/.test(v)) ||
      (k === 'text' && v.length > 80)) { avisos.push(k); continue; }
    if (k === 'logo') {
      const ruta = quitarTmdb(v);
      if (!rutaTmdb.test(ruta) && !logoPropio(ruta)) { avisos.push(k); continue; }
      opciones.logo = ruta;
    } else if (k === 'imgs') {
      const todas = v.split(',').map(quitarTmdb).filter(Boolean), rutas = todas.filter(x => rutaTmdb.test(x)).slice(0,60);
      if (rutas.length < todas.length) avisos.push('imágenes fijas');
      if (rutas.length) opciones.imgs = rutas.join(',');
    } else opciones[k] = v;
  }
  if (catalogos.length > 12 || (!catalogos.length && !opciones.imgs)) throw Error('Elige entre 1 y 12 catálogos o agrega imágenes fijas.');
  const cfg = configFromParams(new URLSearchParams(opciones));
  if (cfg.width * cfg.height > 9_000_000 || (modo === 'render' && Math.hypot(cfg.width,cfg.height)*cfg.scale/cfg.cols <= cfg.gap))
    throw Error('Ajusta las dimensiones o reduce la separación.');
  return { modo, catalogos, opciones };
}

/** Descarta el origen, el prefijo del perfil y todas las credenciales antes de devolver el formulario. */
export function importar(enlace: string, disponibles: Catalogo[]) {
  if (enlace.length > 32768 || !URL.canParse(enlace)) throw Error('Enlace de Mosaiq inválido.');
  const u = new URL(enlace);
  const modo = u.pathname.match(/^\/api\/(render|cover)\/?$/)?.[1] as Portada['modo'];
  if (!modo || !/^https?:$/.test(u.protocol)) throw Error('Usa un enlace de mosaico o portada de Mosaiq.');
  const avisos: string[] = [];
  const catalogos = u.searchParams.getAll('catalog').map(valor => {
    if (!URL.canParse(valor)) throw Error('El enlace del catálogo no es válido.');
    const origen = new URL(valor);
    const partes = origen.pathname.replace(/\.json$/i,'').split('/');
    const pos = partes.lastIndexOf('catalog');
    if (pos < 0 || partes.length > pos+4) throw Error('No se reconoce el catálogo.');
    const [type,id,extra] = partes.slice(pos+1).map(x => decodeURIComponent(x));
    if (!disponibles.some(c => c.type === type && c.id === id)) throw Error('El catálogo no está disponible en este perfil.');
    const filtros = new URLSearchParams(extra);
    for (const [k,v] of origen.searchParams) filtros.set(k,v);
    for (const k of filtros.keys()) if (k !== 'genre') avisos.push('filtro del catálogo');
    return { type, id, ...genero(filtros.get('genre') ?? '') };
  });
  const params = new URLSearchParams(u.searchParams);
  if (params.has('img') && !catalogos.length) { params.set('imgs',params.get('img')!); params.delete('id'); }
  params.delete('img');
  if (!catalogos.length && !params.get('imgs')) throw Error('Se necesita un enlace completo. Los enlaces cortos no se importan.');
  return { portada: configurar(modo,catalogos,params,avisos), avisos: [...new Set(avisos)] };
}

export function genero(valor: string) {
  const genre = valor.trim();
  if (genre.length > 100 || /[/?#&=]/.test(genre)) throw Error('Género inválido.');
  return !genre || /^none$/i.test(genre) ? {} : { genre };
}
