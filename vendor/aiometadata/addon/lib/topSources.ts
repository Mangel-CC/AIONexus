// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Top 25 con visualizaciones reales:
//  - Películas: lo más visto de la semana en Trakt (personas distintas que la vieron en 7 días).
//  - Series: Trakt semanal intercalado con el trending de TMDB (Trakt solo tiene sesgo de EE. UU.).
//  - Anime: trending del día de Simkl (data.simkl.in, archivo público; Simkl pide atribución).
// Todo filtrado a lo que YA SALIÓ EN DIGITAL en algún país (TMDB/JustWatch: suscripción, gratis, renta o compra) = ya
// hay WEB-DL. Lo que solo está en cines no tiene proveedores en ningún lado y queda fuera. (Antes se exigía México,
// pero dejaba fuera estrenos ya en WEB-DL como Whalefall, digital en 42 países y aún no en México.)
// Pocas peticiones: cada lista se pide como mucho cada TOP_SOURCE_TTL_H horas (6) y la disponibilidad se guarda 7 días.
import * as moviedb from './getTmdb.js';
import { cacheWrapGlobal } from './getCache';
import { UserConfig } from '../types/index.js';
const consola = require('consola');
const logger = consola.withTag('TopSources');

import { pais } from './instalacion';
export const TOP_REGION = pais(process.env.TOP_REGION);
const TTL = Math.max(1, Number(process.env.TOP_SOURCE_TTL_H || 6)) * 3600;
const UA = 'AIOMetadata-Top (self-hosted)';

export interface TopItem { id: number; count: number; anime?: boolean; }

async function getJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${new URL(url).host}`);
  return r.json();
}

// Trakt: lo más visto de la semana. Con extended=full trae géneros para separar el anime.
export async function traktWatchedWeekly(kind: 'movies' | 'shows'): Promise<TopItem[]> {
  const cid = process.env.TRAKT_CLIENT_ID;
  if (!cid) return [];
  const res: any = await cacheWrapGlobal(`top:trakt:watched-weekly:v1:${kind}`, async () => {
    const d = await getJson(`https://api.trakt.tv/${kind}/watched/weekly?limit=100&extended=full`,
      { 'trakt-api-version': '2', 'trakt-api-key': cid, 'Content-Type': 'application/json' });
    const items = (Array.isArray(d) ? d : []).map((x: any) => {
      const m = x.movie || x.show || {};
      return { id: Number(m.ids?.tmdb) || 0, count: Number(x.watcher_count) || 0, anime: (m.genres || []).includes('anime') };
    }).filter((x: TopItem) => x.id > 0);
    if (!items.length) throw new Error('Trakt devolvió una lista vacía');
    return { items };
  }, TTL).catch((e: any) => { logger.warn(`Trakt ${kind}: ${e.message}`); return null; });
  return res?.items || [];
}

// Simkl: anime en tendencia hoy (solo series/ONA; se quitan repetidos cuando Simkl separa temporadas).
export async function simklTrendingAnime(): Promise<TopItem[]> {
  const res: any = await cacheWrapGlobal('top:simkl:anime-today:v1', async () => {
    const d = await getJson('https://data.simkl.in/discover/trending/today_100.json');
    const seen = new Set<number>(); const items: TopItem[] = [];
    for (const x of d?.anime || []) {
      if (x.anime_type === 'movie') continue;
      const id = Number(x.ids?.tmdb) || 0;
      if (!id || seen.has(id)) continue;
      seen.add(id); items.push({ id, count: Number(x.watching) || 0 });
    }
    if (!items.length) throw new Error('Simkl devolvió una lista vacía');
    return { items };
  }, TTL).catch((e: any) => { logger.warn(`Simkl anime: ${e.message}`); return null; });
  return res?.items || [];
}

// Filtra en orden hasta juntar `max`, revisando disponibilidad de 5 en 5. Si TMDB no responde para un título
// (null), se deja pasar: mejor mostrarlo que esconderlo por un fallo.
export async function availableInOrder<T extends { id: number }>(items: T[], type: 'movie' | 'series', config: UserConfig, max: number): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < items.length && out.length < max; i += 5) {
    const chunk = items.slice(i, i + 5);
    const ok = await Promise.all(chunk.map((it) => (TOP_REGION
      ? moviedb.availableInRegion(type, it.id, TOP_REGION, config) : moviedb.digitalAnywhere(type, it.id, config)).catch(() => null)));
    chunk.forEach((it, k) => { if (out.length < max && ok[k] !== false) out.push(it); });
  }
  return out;
}

// Catálogo de temporada "lo que se ve ahora": Trakt trending
// (personas viéndola EN ESTE MOMENTO) filtrado por su género (p. ej. holiday), seguido de lo más visto de la semana
// con el mismo género. Se renueva cada hora (trending) / 6 h (semana). Se quitan los géneros de excludeGenres.
export async function traktSeasonalNow(genre: string, excludeGenres: string[] = []): Promise<number[]> {
  const cid = process.env.TRAKT_CLIENT_ID;
  if (!cid) return [];
  const H = { 'trakt-api-version': '2', 'trakt-api-key': cid, 'Content-Type': 'application/json' };
  const ex = new Set(excludeGenres);
  const grab = (path: string, ttl: number) => cacheWrapGlobal(`seasonal:trakt:v1:${path}`, async () => {
    const d = await getJson(`https://api.trakt.tv/${path}`, H);
    const ids = (Array.isArray(d) ? d : []).map((x: any) => x.movie || {})
      .filter((m: any) => !(m.genres || []).some((g: string) => ex.has(g))).map((m: any) => Number(m.ids?.tmdb) || 0).filter(Boolean);
    if (!ids.length) throw new Error('Trakt devolvió una lista vacía');
    return { ids };
  }, ttl).catch((e: any) => { logger.warn(`Trakt ${path}: ${e.message}`); return null; });
  const g = encodeURIComponent(genre);
  const [now, week]: any[] = await Promise.all([
    grab(`movies/trending?genres=${g}&limit=100&extended=full`, 3600),
    grab(`movies/watched/weekly?genres=${g}&limit=100&extended=full`, 6 * 3600),
  ]);
  return [...new Set<number>([...(now?.ids || []), ...(week?.ids || [])])];
}
