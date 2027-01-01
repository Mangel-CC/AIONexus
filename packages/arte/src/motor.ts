import { principal, sello } from './disponibilidad.js';
import pLimit from 'p-limit';
import { distintivo, genero, type Ficha } from './distintivos.js';
import { ponderar, type Resenas } from './nota.js';
import sharp from 'sharp';
import type { PerfilEfectivo } from '@aionexus/modelo';
import type { PedidoPoster } from './index.js';
import { poster, type Insignias } from './pill.js';

type Tipo = 'movie' | 'tv';
interface Imagen {
  file_path: string;
  iso_639_1?: string | null;
  iso_3166_1?: string | null;
  vote_average?: number;
  width?: number;
}

interface Detalle extends Ficha {
  images?: { posters?: Imagen[]; logos?: Imagen[]; backdrops?: Imagen[] };
  title?: string;
  name?: string;
  poster_path?: string;
  backdrop_path?: string;
  original_language?: string;
  vote_average?: number;
}
export interface Recursos {
  detalle(tipo: Tipo, id: string): Promise<Detalle>;
  tendencias(tipo: Tipo): Promise<number[]>;
  lat(tipo: Tipo, id: string, episodio?: {s:number; e:number}): Promise<unknown>;
  votos?(tipo: Tipo, imdb: string): Promise<Resenas>;
  imagen?(ruta: string): Promise<Buffer>;
}
const formatos = new Set([
  '4K',
  '1080P',
  'DV',
  'HDR10+',
  'HDR10',
  'ATMOS',
  'TRUEHD',
  'DDP',
  'REMUX',
  'DTS-HD',
  'DTSX',
  'DTS',
  '5.1',
  '7.1',
]);
export function insignias(datos: unknown): Insignias {
  if (!datos || typeof datos !== 'object') return {};
  const { lat, quality, ver, dub, verified } = datos as Record<string, unknown>;
  const salida: Insignias = {};
  if (Array.isArray(quality)) salida.tokens = quality.filter((t) => formatos.has(t));
  if (lat !== 'audio' && lat !== 'subs') return salida;
  salida.lat = lat;
  salida.ver = (ver ?? verified) === true;
  if (lat === 'audio' && dub && typeof dub === 'object') {
    const { s, e, nuevo } = dub as Record<string, unknown>;
    if (
      typeof s === 'number' &&
      typeof e === 'number' &&
      Number.isSafeInteger(s) &&
      Number.isSafeInteger(e) &&
      s >= 0 &&
      e > 0
    )
      salida.dub = { s, e, nuevo: nuevo === true };
  }
  return salida;
}

// La respuesta de disponibilidad solo acredita latino. La calidad es independiente.
export function insigniasPerfil(p: PerfilEfectivo, datos: unknown, marca?: ReturnType<typeof sello>): Insignias {
  const base = insignias(datos);
  if (principal(p)?.id === 'Latino') return base;
  return { tokens: base.tokens, ...marca };
}

const valida = (ruta?: string): ruta is string => !!ruta && /^\/[\w-]+\.(jpg|jpeg|png|webp)$/i.test(ruta);
export function elegir(lista: Imagen[], idiomas: string[], region: string) {
  const prioridad = (i: Imagen) => idiomas.indexOf(i.iso_639_1 || '');
  const local = (i: Imagen) => Number(i.iso_3166_1 === region);
  return lista
    .filter((i) => valida(i.file_path) && prioridad(i) >= 0)
    .sort(
      (a, b) =>
        prioridad(a) - prioridad(b) ||
        local(b) - local(a) ||
        (b.vote_average || 0) - (a.vote_average || 0) ||
        (b.width || 0) - (a.width || 0),
    )[0]?.file_path;
}

export async function imagen(ruta: string) {
  if (!valida(ruta)) throw Error('Ruta de imagen inválida');
  return descargarImagen('https://image.tmdb.org/t/p/w500' + ruta);
}

export async function descargarImagen(url: string) {
  const r = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok || !r.body) throw Error('TMDB imagen HTTP ' + r.status);
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const parte of r.body) {
    total += parte.length;
    if (total > 8 * 1024 * 1024) throw Error('Imagen demasiado grande');
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

type Resultado = { jpg: Buffer; vence: number };
// Acota la memoria temporal cuando un televisor abre una fila de 25 títulos de golpe.
export const componer = pLimit(4);
const memoria = new Map<string, Promise<Resultado>>();
const tops = new Map<string, { datos: Promise<number[]>; vence: number }>();
async function top(p: PerfilEfectivo, tipo: Tipo, r: Recursos) {
  const key = JSON.stringify([p.id, tipo]);
  let fila = tops.get(key);
  if (!fila || fila.vence <= Date.now()) {
    if (tops.size >= 64) tops.delete(tops.keys().next().value!);
    fila = { datos: r.tendencias(tipo), vence: Date.now() + 3600_000 };
    tops.set(key, fila);
    fila.datos.catch(() => {
      if (tops.get(key) === fila) tops.delete(key);
    });
  }
  return fila.datos;
}

async function render(p: PerfilEfectivo, pet: PedidoPoster, r: Recursos, marca: ReturnType<typeof sello>): Promise<Resultado> {
  const q = new URLSearchParams(p.efectivas.arte);
  const tipo = pet.type === 'movie' ? 'movie' : 'tv';
  const prioridad = q.get('sash_priority')?.split(',') ?? ['trending'];
  const mostrar = q.get('sash_mode') !== 'hidden' && !pet.rank;
  let ttl = 86400;
  const breve = () => {
    ttl = Math.min(ttl, 120);
  };
  const ranking = mostrar && prioridad.includes('trending');
  const pesos = q.get(tipo + '_weights');
  const [info, lat, lista, votos] = await Promise.all([
    r.detalle(tipo, pet.tmdbId),
    q.get('lat') === '0'
      ? {}
      : r.lat(tipo, pet.tmdbId, pet.episodio).catch(() => {
          breve();
          return {};
        }),
    ranking
      ? top(p, tipo, r).catch(() => {
          breve();
          return [] as number[];
        })
      : Promise.resolve([] as number[]),
    pesos && pet.imdbId && r.votos
      ? r.votos(tipo, pet.imdbId).catch(() => {
          breve();
          return undefined;
        })
      : undefined,
  ]);
  if (ranking) ttl = Math.min(ttl, 3600);
  const [idioma, region] = p.efectivas.idiomaMetadatos.split('-');
  const idiomas = [...new Set([q.get('logo_language') || idioma, 'en', ''])];
  const posters = info.images?.posters ?? [];
  const original = q.get('use_original_art') === 'true';
  const limpio = original ? undefined : elegir(posters, [''], region);
  const propio = limpio || elegir(posters, idiomas, region);
  const ruta = propio || info.poster_path;
  // Un póster con el título en otro idioma también lleva logo: la franja de datos tapa el suyo.
  const superponer = !original && (limpio || !propio) && q.get('textless') !== 'true';
  if (!valida(ruta)) throw Error('Sin póster en TMDB');
  const descargar = r.imagen ?? imagen;
  const logoRuta = superponer && elegir(info.images?.logos ?? [], idiomas, region);
  const [base, logo] = await Promise.all([
    descargar(ruta),
    logoRuta
      ? descargar(logoRuta).catch(() => {
          breve();
          return undefined;
        })
      : undefined,
  ]);
  if (
    (superponer && !logo) ||
    ['In Production', 'Planned', 'Pilot', 'Post Production', 'Rumored'].includes(info.status || '')
  )
    ttl = Math.min(ttl, 1800);
  const generoTexto = genero(info, idiomas[0]);
  const nota =
    votos && pesos
      ? (ponderar(votos.votos, pesos, q.get('fallback_to_imdb') === 'true') ?? 0)
      : Math.round((info.vote_average || 0) * 10);
  const etiqueta = [generoTexto, nota > 0 ? '★ ' + (nota >= 100 ? '10' : (nota / 10).toFixed(1)) : '']
    .filter(Boolean)
    .join(' • ');
  const lugar = lista.slice(0, 25).indexOf(Number(pet.tmdbId)) + 1;
  const fecha = Date.parse(info.release_date || info.first_air_date || '');
  const dias = (Date.now() - fecha) / 86400_000;
  const premio = pet.episodio ? 'T' + pet.episodio.s + ' · E' + pet.episodio.e : mostrar
    ? distintivo(tipo, Number(pet.tmdbId), info, prioridad, lugar, votos?.keywords || [], dias)
    : undefined;
  const diseno = {
    ...insigniasPerfil(p, lat, marca),
    etiqueta,
    logo,
    titulo: superponer ? info.title || info.name : undefined,
    puesto: pet.rank,
    premio,
  };
  // TMDB puede llevar una fecha posterior a la emisión real: un episodio anunciado o ya con pistas manda.
  const emitida = tipo === 'tv' && (!!pet.episodio || !!info.last_episode_to_air || !!diseno.lat);
  const gris =
    q.get('cinema_greyscale') === 'true' &&
    dias < 0 &&
    !emitida &&
    !(q.get('cinema_greyscale_skip_if_available') === 'true' && diseno.tokens?.includes('REMUX'));
  // Que no siga en gris un día entero después del estreno.
  if (gris) ttl = Math.min(ttl, 3600);
  const jpg = await componer(async () => {
    const salida = await poster(
      gris ? await sharp(base, { limitInputPixels: 16_000_000 }).greyscale().png().toBuffer() : base,
      diseno,
    );
    const ow = Number(q.get('ow'));
    // Sharp redimensiona antes de componer. La salida pequeña necesita una segunda pasada.
    const ajustado =
      Number.isInteger(ow) && ow >= 64 && ow < 500 ? sharp(await salida.png().toBuffer()).resize(ow) : salida;
    return ajustado.jpeg({ quality: 88 }).toBuffer();
  });
  return { jpg, vence: Date.now() + ttl * 1000 };
}

/** Comparte renders simultáneos, nunca respuestas fallidas ni credenciales. */
export async function nativo(p: PerfilEfectivo, pet: PedidoPoster, r: Recursos): Promise<Response> {
  const marca = new URLSearchParams(p.efectivas.arte).get('lat') === '0' ? undefined
    : sello(p, pet.type === 'movie' ? 'movie' : 'tv', pet.tmdbId, pet.episodio, pet.imdbId);
  const key = JSON.stringify([
    p.id, principal(p)?.id, marca,
    p.efectivas.idiomaMetadatos,
    p.efectivas.arte,
    pet.type,
    pet.tmdbId,
    pet.imdbId,
    pet.rank,
    pet.episodio,
    !!r.votos,
  ]);
  let tarea = memoria.get(key);
  if (tarea && (await tarea).vence <= Date.now() && memoria.get(key) === tarea) memoria.delete(key);
  tarea = memoria.get(key);
  if (!tarea) {
    if (memoria.size >= 256) memoria.delete(memoria.keys().next().value!);
    tarea = render(p, pet, r, marca);
    memoria.set(key, tarea);
    tarea.catch(() => {
      if (memoria.get(key) === tarea) memoria.delete(key);
    });
  }
  const { jpg, vence } = await tarea;
  return new Response(new Uint8Array(jpg), {
    headers: {
      'content-type': 'image/jpeg',
      'x-arte-motor': 'ts',
      'cache-control': 'private, max-age=' + Math.max(0, Math.floor((vence - Date.now()) / 1000)),
    },
  });
}
