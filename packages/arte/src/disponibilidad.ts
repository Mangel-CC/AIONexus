import { IDIOMAS, type PerfilEfectivo } from '@aionexus/modelo';

type Pistas = { audio: string[] | null; subs: string[] | null; sospechoso: boolean };
type Marca = 'audio' | 'subs';
type Entrada = { marca: Marca; vence: number };
const pistas = new Map<string, Entrada>();
const series = new Map<string, string>();

function guardar<T>(mapa: Map<string, T>, clave: string, valor: T) {
  mapa.delete(clave);
  mapa.set(clave, valor);
  if (mapa.size > 10000) mapa.delete(mapa.keys().next().value!);
}

export function principal(p: PerfilEfectivo) {
  return IDIOMAS.find(i => i.id === p.efectivas.idiomas?.[0]);
}

// Las miniaturas antiguas solo contienen el id de TMDB. La ficha ya conoce ambos ids.
export function vincularSerie(perfil: string, tmdb: string, imdb?: string) {
  if (imdb && /^tt\d+$/.test(imdb)) guardar(series, JSON.stringify([perfil, tmdb]), imdb);
}

// Solo pistas leídas por Reproducción. No se guardan nombres, enlaces ni credenciales.
export function registrarPistasArte(p: PerfilEfectivo, video: string, lista: Iterable<Pistas>) {
  const idioma = principal(p)?.id;
  if (!idioma || idioma === 'Latino' || !/^tt\d+(:\d+:\d+)?$/.test(video)) return;
  let marca: Marca | undefined;
  for (const a of lista) {
    if (a.sospechoso) continue;
    if (a.audio?.includes(idioma)) { marca = 'audio'; break; }
    if (a.subs?.includes(idioma)) marca = 'subs';
  }
  if (!marca) return;
  const parte = video.split(':');
  for (const id of new Set([video, parte[0] + (parte.length > 1 ? ':serie' : '')])) {
    const clave = JSON.stringify([p.id, idioma, id]);
    const antes = pistas.get(clave);
    if (antes && antes.vence > Date.now() && antes.marca === 'audio' && marca === 'subs') continue;
    guardar(pistas, clave, { marca, vence: Date.now() + 6 * 3600_000 });
  }
}

export function sello(p: PerfilEfectivo, tipo: 'movie' | 'tv', tmdb: string, cap?: {s:number; e:number}, imdb?: string) {
  const idioma = principal(p);
  if (!idioma || idioma.id === 'Latino') return;
  const id = imdb || (tipo === 'tv' && series.get(JSON.stringify([p.id, tmdb])));
  if (!id) return;
  const video = tipo === 'movie' ? id : cap ? `${id}:${cap.s}:${cap.e}` : id + ':serie';
  const dato = pistas.get(JSON.stringify([p.id, idioma.id, video]));
  if (!dato || dato.vence <= Date.now()) return;
  // Un episodio basta para anunciar disponibilidad, nunca para certificar la serie completa.
  return { lat: dato.marca, codigo: idioma.salida.toUpperCase(), ver: tipo === 'movie' || !!cap };
}

// Cambia la URL al aparecer una pista para que el cliente no conserve la imagen sin sello.
// El servidor vuelve a calcular la marca con el perfil, nunca confía en este parámetro.
export function versionArte(url: string, p: PerfilEfectivo, tipo: 'movie' | 'tv', tmdb: string, cap?: {s:number;e:number}, imdb?: string) {
  const idioma = principal(p);
  if (idioma?.id === 'Latino') return url;
  const marca = sello(p, tipo, tmdb, cap, imdb);
  return url + (url.includes('?') ? '&' : '?') + 'sello=' + (idioma?.salida ?? 'original') + '-' + (marca?.lat ?? '0');
}
