/** Filtro de catálogo por pistas de audio. La fuente de SEASONAL_LATINO_URL solo informa Latino. */
import fs from 'node:fs';
import { IDIOMAS } from '@aionexus/modelo';
import { leerTmdb, guardarTmdb, idiomaAlmacen } from './almacen-tmdb.js';

const URL_LAT = (process.env.SEASONAL_LATINO_URL || '').trim();
function fuente(id: string) {
  const idioma = IDIOMAS.find(i => i.id === id);
  if (!idioma) return;
  const legado = id === 'Latino' && !!URL_LAT;
  try {
    const url = legado ? URL_LAT : JSON.parse(process.env.AIONEXUS_AUDIO_URLS || '{}')?.[id];
    if (typeof url === 'string' && /^https?:$/.test(new URL(url).protocol))
      return { url, legado, idioma, original: idioma.ficha.split('-')[0] };
  } catch { /* Configuración opcional inválida: no filtrar. */ }
}
export const hayFuenteAudio = (id: string) => !!fuente(id);
type Fuente = NonNullable<ReturnType<typeof fuente>>;

const VIDA = 6 * 3600e3, ESTRENO = 30 * 86400e3;
const latCache = new Map<string, { at: number; lat: boolean }>();
const infoCache = new Map<string, { at: number; v: Info | null }>();
interface Info { lang: string; anime: boolean; fecha: number }

async function latinos(f: Fuente, tipo: 'movie' | 'tv', ids: string[]): Promise<Record<string, boolean> | null> {
  const clave = (id: string) => `${f.idioma.id}:${tipo}:${id}`;
  const out: Record<string, boolean> = {}, pedir: string[] = [];
  for (const id of ids) { const c = latCache.get(clave(id)); if (c && Date.now() - c.at < VIDA) out[id] = c.lat; else pedir.push(id); }
  for (let i = 0; i < pedir.length; i += 200) {
    const lote = pedir.slice(i, i + 200);
    try {
      const r = await fetch(f.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: tipo, ids: lote, ...(!f.legado && { language: f.idioma.ficha }) }), signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const datos = await r.json() as any;
      const lat = f.legado ? datos?.lat ?? {} : datos?.audio;
      if (!f.legado && !lote.every(id => typeof lat?.[id] === 'boolean')) return null;
      for (const id of lote) { out[id] = lat[id] === true; latCache.set(clave(id), { at: Date.now(), lat: out[id] }); }
    } catch { return null; }
  }
  return out;
}

const PAGINAS = 10, LOTE = 50, FRESCO = 6 * 3600e3;
const listas = new Map<string, { at: number; lista: Promise<any[]> }>();
/** Listas ya armadas, también en disco: armar una tarda alrededor de un minuto y nadie debe esperarla dos veces. */
const hechas: Record<string, { at: number; lista: any[] }> = {}, renovando = new Set<string>();
const VIEJA = 30 * 86400e3, REINTENTO = 15 * 60e3;
let archivo = '';
export function guardarAnimeEn(ruta: string) {
  archivo = ruta;
  try {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(ruta, 'utf8')) as typeof hechas))
      if (Array.isArray(v?.lista) && v.lista.length && Date.now() - v.at < VIEJA) { hechas[k] = v; listas.set(k, { at: v.at, lista: Promise.resolve(v.lista) }); }
  } catch { /* aún no hay listas guardadas */ }
}
function anotar(k: string, lista: any[]) {
  if (!lista.length) return;
  hechas[k] = { at: Date.now(), lista };
  listas.set(k, { at: Date.now(), lista: Promise.resolve(lista) });
  if (!archivo) return;
  try { fs.writeFileSync(`${archivo}.tmp`, JSON.stringify(hechas), { mode: 0o600 }); fs.renameSync(`${archivo}.tmp`, archivo); }
  catch (e: any) { console.warn(`[anime con audio] lista sin guardar en disco: ${e?.message}`); }
}
export async function consultarSerie(llave: string, fichas: string, ruta: string, filtros: Record<string, string>) {
  const q = new URLSearchParams({ api_key: llave, language: fichas, ...filtros });
  const r = await fetch(`https://api.themoviedb.org/3/${ruta}?${q}`, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Object.assign(new Error(`TMDB HTTP ${r.status}`), { retryAfter: r.headers.get('retry-after') });
  return await r.json() as any;
}

export async function descubrirAnime(llave: string, fichas: string, filtros: Record<string, string> = {}) {
  const vistos = new Map<string, any>();
  for (let page = 1, total = 1; page <= Math.min(PAGINAS, total); page++) {
    const d = await consultarSerie(llave, fichas, 'discover/tv', {
      with_genres: '16', with_original_language: 'ja', sort_by: 'popularity.desc', page: String(page), ...filtros,
    });
    if (!Array.isArray(d?.results)) throw new Error('Página de series inválida');
    total = Number(d.total_pages) || 1;
    for (const x of d.results) if (x?.id && x.name) vistos.set(String(x.id), x);
  }
  return vistos;
}

/**
 * Los animes más populares de TMDB que la fuente tiene con ese audio, en orden de popularidad. Una sola lista por
 * idioma para todos los perfiles; pasadas 6 h se entrega la anterior y se renueva por detrás. Si falla TMDB o la
 * fuente lanza error: así no se guarda un catálogo vacío.
 */
export function animeConAudio(idioma: string, llave: string | undefined, fichas: string): Promise<any[]> {
  const f = fuente(idioma);
  if (!f || !llave || f.original === 'ja') return Promise.resolve([]);
  const k = `${idioma}|${fichas}`, g = listas.get(k);
  if (g && (renovando.has(k) || Date.now() - g.at < FRESCO)) return g.lista;
  const armar = async () => {
    const vistos = await descubrirAnime(llave, fichas);
    const ids = [...vistos.keys()], salida: any[] = [];
    for (let i = 0; i < ids.length; i += LOTE) {   // lotes cortos: la fuente calcula los títulos nuevos uno por uno
      const lote = ids.slice(i, i + LOTE), audio = await latinos(f, 'tv', lote);
      if (!audio) throw new Error('La fuente de audio no respondió');
      salida.push(...lote.filter((id) => audio[id]).map((id) => vistos.get(id)));
    }
    return salida;
  };
  if (g) {
    renovando.add(k);
    // Si falla se sigue con la anterior y se intenta otra vez más tarde.
    void armar().then((l) => { if (l.length) anotar(k, l); else g.at = Date.now() - FRESCO + REINTENTO; }, () => { g.at = Date.now() - FRESCO + REINTENTO; }).finally(() => renovando.delete(k));
    return g.lista;
  }
  const lista = armar();
  listas.set(k, { at: Date.now(), lista });
  lista.then((l) => anotar(k, l), () => { if (listas.get(k)?.lista === lista) listas.delete(k); });
  return lista;
}

/** Solo lee idioma original, géneros y fecha, iguales en cualquier idioma. */
async function info(tipo: 'movie' | 'tv', id: string, llave?: string): Promise<Info | null> {
  const k = `${tipo}:${id}`, c = infoCache.get(k);
  if (c && Date.now() - c.at < VIDA) return c.v;
  let d: any = await leerTmdb(`/${tipo}/${id}`, { language: idiomaAlmacen }).catch(() => null);
  if (!d && llave) {
    try {
      const r = await fetch(`https://api.themoviedb.org/3/${tipo}/${id}?api_key=${llave}&language=${encodeURIComponent(idiomaAlmacen)}`, { signal: AbortSignal.timeout(10000) });
      if (r.ok) { d = await r.json(); guardarTmdb(`/${tipo}/${id}`, { language: idiomaAlmacen }, d); }
    } catch { /* sin datos */ }
  }
  const v: Info | null = d ? {
    lang: String(d.original_language || ''),
    anime: (d.genres ?? []).some((g: any) => g.id === 16) && (d.original_language === 'ja' || (d.origin_country ?? []).includes('JP')),
    fecha: Date.parse(d.release_date || d.first_air_date || '') || 0,
  } : null;
  infoCache.set(k, { at: Date.now(), v });
  return v;
}

const tmdbDe = (m: any) => String(m._tmdbId ?? (typeof m.id === 'string' && m.id.startsWith('tmdb:') ? m.id.split(':')[1] : '') ?? '').replace(/\D/g, '');
const esAnimeId = (m: any) => typeof m.id === 'string' && /^(kitsu|mal|anilist|anidb):/.test(m.id);

/** Deja solo lo que cumple la regla; conserva el orden. */
export async function filtrarLatino(metas: any[], llaveTmdb?: string, idioma = "Latino"): Promise<any[]> {
  const f = fuente(idioma);
  if (!f || !metas.length) return metas;
  const porTipo: Record<'movie' | 'tv', string[]> = { movie: [], tv: [] };
  for (const m of metas) { const id = tmdbDe(m); if (id && !esAnimeId(m)) porTipo[m.type === 'movie' ? 'movie' : 'tv'].push(id); }
  const [lm, lt] = await Promise.all([latinos(f, 'movie', porTipo.movie), latinos(f, 'tv', porTipo.tv)]);
  if (!lm || !lt) return metas;
  const quedan = await Promise.all(metas.map(async (m) => {
    if (esAnimeId(m)) return true;
    const id = tmdbDe(m); if (!id) return true;                 // sin TMDB no se puede saber: no se esconde
    const tipo = m.type === 'movie' ? 'movie' : 'tv';
    if ((tipo === 'movie' ? lm : lt)[id]) return true;
    const i = await info(tipo, id, llaveTmdb);
    if (!i) return true;
    return i.anime || i.lang === f.original || (i.fecha > 0 && Date.now() - i.fecha <= ESTRENO);
  }));
  return metas.filter((_, n) => quedan[n]);
}
