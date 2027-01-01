// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
require("dotenv").config();
import * as moviedb from "./getTmdb.js";
import { getMeta } from './getMeta.js';
import { cacheWrapMetaSmart } from './getCache.js';
import { UserConfig } from '../types/index.js';
import { allowsUnrated, hasAgeRatingCap, passesAgeRating } from '../utils/ageRating.js';
import { applyContentRatingProjection, buildCertificationMap, replaceCertifications } from '../utils/contentRating.js';
import { withListedTotal } from './catalogPagination';
import { traktWatchedWeekly, simklTrendingAnime, availableInOrder } from './topSources';
const consola = require('consola');

const logger = consola.withTag('GetTrending');

const TMDB_MAX_LISTED = 10000;

// Puesto en el catalogo Top: index.ts lo agrega como rank=N al poster del layout pill de Posters Plus.
function withRank(meta: any, rank: number) {
  return meta ? { ...meta, _catalogRank: rank } : meta;
}

// Anime en tendencia: series animadas japonesas del trending del dia (se recorren varias paginas).
async function trendingAnimeResults(language: string, config: UserConfig, max: number): Promise<any[]> {
  const out: any[] = [];
  for (let p = 1; p <= 10 && out.length < max; p++) {
    const res: any = await moviedb.trending({ media_type: 'tv', time_window: 'day', language, page: p }, config);
    const items = res?.results || [];
    for (const it of items) {
      if ((it.genre_ids || []).includes(16) && it.original_language === 'ja') out.push(it);
    }
    if (!items.length) break;
  }
  return out.slice(0, max);
}

// Top de PELICULAS solo con lo que ya se puede ver en casa: fuera lo que solo
// esta en cines o aun no se estrena. Disponible = estreno digital (4), fisico (5) o TV (6) en algun pais con fecha
// de hoy o antes; si TMDB no tiene ninguno, solo si el estreno en cines fue hace mas de 4 meses. El puesto (#N) se
// cuenta sobre la lista ya filtrada. TOP_HOME_ONLY=0 lo apaga.
const _homeTop = new Map<string, { at: number; items: any[] }>();
async function availableAtHome(id: number, config: UserConfig): Promise<boolean> {
  try {
    const rd: any = await moviedb.getMovieCertifications({ id }, config);
    const now = Date.now();
    let home = false, anyHomeType = false, firstCinema = Infinity;
    for (const c of rd?.results || []) {
      for (const r of c.release_dates || []) {
        const t = Number(r.type), d = Date.parse(r.release_date || '');
        if (!Number.isFinite(d)) continue;
        if (t === 4 || t === 5 || t === 6) { anyHomeType = true; if (d <= now) home = true; }
        if ((t === 2 || t === 3) && d < firstCinema) firstCinema = d;
      }
    }
    if (home) return true;
    if (anyHomeType) return false;   // tiene fecha digital/fisica pero es futura
    return Number.isFinite(firstCinema) && now - firstCinema > 120 * 86400000;
  } catch { return true; }   // si TMDB falla, no se esconde nada
}
// Series (2026-11-17): fuera las que aun no estrenan su primer episodio. Si TMDB no trae first_air_date (nadie la
// capturo), se mira si ya hay algun episodio emitido (last_episode_to_air); si no se puede saber, se deja.
async function seriesAired(it: any, config: UserConfig): Promise<boolean> {
  const d = Date.parse(it?.first_air_date || '');
  if (Number.isFinite(d)) return d <= Date.now();
  try {
    const info: any = await moviedb.tvInfo({ id: it.id }, config);
    const first = Date.parse(info?.first_air_date || ''), last = Date.parse(info?.last_episode_to_air?.air_date || '');
    if (Number.isFinite(last)) return last <= Date.now();
    if (Number.isFinite(first)) return first <= Date.now();
    return !info?.next_episode_to_air;   // sin fechas: solo se esconde si TMDB anuncia un primer episodio por salir
  } catch { return true; }
}
async function homeTrendingMovies(time_window: string, language: string, config: UserConfig, max: number, media_type: 'movie' | 'tv' = 'movie'): Promise<any[]> {
  const key = `${media_type}|${time_window}|${language}`;
  const c = _homeTop.get(key);
  if (c && Date.now() - c.at < 3600000) return c.items;
  const out: any[] = [];
  for (let p = 1; p <= 8 && out.length < max; p++) {
    const res: any = await moviedb.trending({ media_type, time_window, language, page: p }, config);
    const items = res?.results || [];
    for (const it of items) {
      if (out.length >= max) break;
      if (out.some((x) => x.id === it.id)) continue;   // TMDB repite titulos entre paginas
      if (media_type === 'tv' ? await seriesAired(it, config) : await availableAtHome(it.id, config)) out.push(it);
    }
    if (!items.length) break;
  }
  _homeTop.set(key, { at: Date.now(), items: out });
  return out;
}

// Top 25 con visualizaciones reales y solo lo que ya está en digital en México
// (ver topSources.ts). TOP_SOURCE=tmdb vuelve al trending de TMDB de antes. Si Trakt/Simkl fallan, también.
const _realTop = new Map<string, { at: number; items: any[] }>();
// Trending de TMDB sin el filtro viejo de fechas: availableInOrder ya deja fuera lo que no salió en digital.
async function plainTrending(media_type: 'movie' | 'tv', language: string, config: UserConfig, pages: number): Promise<any[]> {
  const out: any[] = [];
  for (let p = 1; p <= pages; p++) {
    const res: any = await moviedb.trending({ media_type, time_window: 'day', language, page: p }, config);
    for (const it of res?.results || []) if (!out.some((x) => x.id === it.id)) out.push(it);
    if (!(res?.results || []).length) break;
  }
  return out;
}
const isJpAnime = (it: any) => (it.genre_ids || []).includes(16) && it.original_language === 'ja';
async function realTop(kind: 'movie' | 'series' | 'anime', language: string, config: UserConfig, max: number): Promise<any[] | null> {
  if (process.env.TOP_SOURCE === 'tmdb') return null;
  const key = `${kind}|${language}`;
  const c = _realTop.get(key);
  if (c && Date.now() - c.at < 3600000) return c.items;
  let items: any[] = [];
  if (kind === 'movie') {
    const trakt = await traktWatchedWeekly('movies');
    if (!trakt.length) return null;
    items = await availableInOrder(trakt, 'movie', config, max);
    if (items.length < max) {   // semana floja: se completa con el trending de TMDB (también filtrado a México)
      const tm = (await plainTrending('movie', language, config, 3)).filter((it) => !items.some((x) => x.id === it.id));
      items = items.concat(await availableInOrder(tm, 'movie', config, max - items.length));
    }
  } else if (kind === 'series') {
    const trakt = (await traktWatchedWeekly('shows')).filter((x) => !x.anime);
    if (!trakt.length) return null;
    // Intercalado 1 a 1: Trakt (lo más visto) y TMDB (más internacional); sin anime (tiene su propio Top)
    const tm = (await plainTrending('tv', language, config, 3)).filter((it) => !isJpAnime(it));
    const mixed: any[] = [];
    for (let i = 0; i < Math.max(trakt.length, tm.length); i++) {
      for (const it of [trakt[i], tm[i]]) if (it && !mixed.some((x) => x.id === it.id)) mixed.push({ id: it.id });
    }
    items = await availableInOrder(mixed, 'series', config, max);
  } else {
    const simkl = await simklTrendingAnime();
    if (!simkl.length) return null;
    items = await availableInOrder(simkl, 'series', config, max);
  }
  if (!items.length) return null;
  logger.info(`[Top] ${kind}: ${items.length} títulos (${kind === 'anime' ? 'Simkl' : kind === 'series' ? 'Trakt + TMDB' : 'Trakt'}, ya en digital)`);
  _realTop.set(key, { at: Date.now(), items });
  return items;
}

async function getTrending(type: string, language: string, page: number, genre: string, config: UserConfig, userUUID: string, includeVideos: boolean = false): Promise<{ metas: any[] }> {
  const startTime = performance.now();
  try {
    logger.debug(`[getTrending] Fetching trending for type=${type}, language=${language}, page=${page}, genre=${genre}`);
    const media_type = type === "series" ? "tv" : type;
    const time_window = genre && ['day', 'week'].includes(genre.toLowerCase()) ? genre.toLowerCase() : "day";
    
    // Top N (como el "Top 25" de btttr): TMDB devuelve 20 por pagina; se corta al llegar a N.
    const TOP_MAX = Number(process.env.TMDB_TRENDING_MAX || 25);
    const startIndex = (page - 1) * 20;
    if (TOP_MAX > 0 && startIndex >= TOP_MAX) return { metas: [] };

    const parameters = { media_type, time_window, language, page };
    
    const tmdbStartTime = performance.now();
    const anime = genre === 'anime';
    const homeOnly = (type === 'movie' || type === 'series') && !anime && process.env.TOP_HOME_ONLY !== '0';
    const real = (anime || homeOnly) ? await realTop(anime ? 'anime' : type === 'series' ? 'series' : 'movie', language, config, TOP_MAX > 0 ? TOP_MAX : 25).catch((e: any) => { logger.warn(`[Top] ${e.message}`); return null; }) : null;
    const res: any = real
      ? { results: real.slice(startIndex, startIndex + 20) }
      : anime
      ? { results: (await trendingAnimeResults(language, config, TOP_MAX > 0 ? TOP_MAX : 25)).slice(startIndex, startIndex + 20) }
      : homeOnly
        ? { results: (await homeTrendingMovies(time_window, language, config, TOP_MAX > 0 ? TOP_MAX : 25, type === 'series' ? 'tv' : 'movie')).slice(startIndex, startIndex + 20) }
        : await moviedb.trending(parameters, config);
    const tmdbTime = performance.now() - tmdbStartTime;
    logger.debug(`[getTrending] TMDB trending fetch took ${tmdbTime.toFixed(2)}ms`);
    
    const metasStartTime = performance.now();
    let preferredProvider;
    if (type === 'movie') {
      preferredProvider = config.providers?.movie || 'tmdb';
    } else {
      preferredProvider = config.providers?.series || 'tvdb';
    }

    const topResults = (anime || homeOnly) ? (res?.results || []) : (res?.results || []).slice(0, TOP_MAX > 0 ? Math.max(0, TOP_MAX - startIndex) : undefined);
    const metas = await Promise.all(topResults.map(async (item: any, idx: number) => {
      let stremioId = `tmdb:${item.id}`;
      const result =  await cacheWrapMetaSmart(userUUID, stremioId, async () => {
        return await getMeta(type, language, stremioId, config, userUUID, includeVideos);
      }, undefined, {enableErrorCaching: true, maxRetries: 2, config}, type as any, includeVideos);
      
      if (result && result.meta) {
        
        const certifications: any = type === 'movie'
            ? await moviedb.getMovieCertifications({ id: item.id }, config)
            : await moviedb.getTvCertifications({ id: item.id }, config);
        const map = type === 'movie'
            ? buildCertificationMap({ tmdbMovie: certifications })
            : buildCertificationMap({ tmdbTv: certifications });
        replaceCertifications(result.meta, map);
        applyContentRatingProjection(result.meta, config);
            
        return withRank(result.meta, startIndex + idx + 1);
      }
      return null;
    }));
    const metasTime = performance.now() - metasStartTime;
    const validMetas = metas.filter(meta => meta !== null);
    logger.debug(`[getTrending] ${validMetas.length} Metas processing took ${metasTime.toFixed(2)}ms`);

    const userRating = config.ageRating;
    let filteredMetas = validMetas;

    if (hasAgeRatingCap(config)) {
      const allowUnrated = allowsUnrated(config);
      const beforeCount = filteredMetas.length;
      const filterStartTime = performance.now();

      filteredMetas = validMetas.filter(meta =>
        passesAgeRating(meta.app_extras?.certification, type, userRating, allowUnrated)
      );

      const afterCount = filteredMetas.length;
      const filterTime = performance.now() - filterStartTime;
      if (beforeCount !== afterCount) {
        logger.debug(`[getTrending] Age rating filter removed ${beforeCount - afterCount} items in ${filterTime.toFixed(2)}ms`);
      }
    } else {
      logger.debug(`[getTrending] No age rating filtering applied (ageRating: ${userRating})`);
    }
    
    const totalTime = performance.now() - startTime;
    logger.debug(`[getTrending] Total function execution took ${totalTime.toFixed(2)}ms`);
    
    // TMDB serves at most 500 pages of 20, whatever total it reports.
    if (typeof res?.total_results === 'number') {
      withListedTotal(filteredMetas, Math.min(res.total_results, TMDB_MAX_LISTED));
    }

    return { metas: filteredMetas };

  } catch (error: any) {
    console.error(`Error fetching trending for type=${type}:`, error.message);
    return { metas: [] };
  }
}

export { getTrending };
