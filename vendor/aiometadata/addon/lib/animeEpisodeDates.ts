// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { resolveAnimeEpisode } from './animeEpisodeIds';
import { anilistIdForMal, anilistReleaseTimes, hasAnime, isStale, releaseTime } from './animeAiringSchedule';
import type { ScheduleKind } from './animeAiringSchedule';

export type AnimeEpisodeDates = 'provider' | 'earliest' | 'dub';

interface Target {
  anilistId: number;
  episode: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Dubs trail the original by months, so the window reaches well back.
const LOOKBACK_MS = 365 * DAY_MS;

// getMeta.js ya corrige las fechas con anime-dates-api al descargar la meta, pero las
// respuestas servidas desde cache no pasan por ahi. La misma correccion se aplica
// aqui en la proyeccion de cache, para que TV Tokyo no gane sobre la fecha de streaming.
const ANIME_DATES_API_URL = process.env.ANIME_DATES_API_URL || 'http://anime-dates-api:8091';
const ANIME_DATES_API_TOKEN = process.env.ANIME_DATES_API_TOKEN || '';
const animeDatesApiCache = new Map<string, { time: number; value: any }>();
const ANIME_DATES_API_CACHE_TTL_MS = 15 * 60 * 1000;

async function fetchAnimeDatesApi(imdbId: string): Promise<any | null> {
  const hit = animeDatesApiCache.get(imdbId);
  if (hit && Date.now() - hit.time < ANIME_DATES_API_CACHE_TTL_MS) return hit.value;
  const params = new URLSearchParams({ imdb: imdbId });
  if (ANIME_DATES_API_TOKEN) params.set('token', ANIME_DATES_API_TOKEN);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const url = `${ANIME_DATES_API_URL.replace(/\/$/, '')}/episode-info?${params}`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const body: any = await res.json();
    const value = body && body.ok ? body : null;
    animeDatesApiCache.set(imdbId, { time: Date.now(), value });
    return value;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Fecha de streaming (no TV Tokyo) aplicada tambien a metas servidas desde cache. */
export async function applyAnimeDatesApiProjection(meta: any): Promise<void> {
  if (!Array.isArray(meta?.videos) || !meta.videos.length) return;
  if (!['tvdb', 'imdb', 'tmdb', 'kitsu', 'mal'].includes(meta._metaProvider)) return;
  const rawId = meta.imdb_id || meta.id;
  const imdbId = typeof rawId === 'string' && /^tt\d+$/i.test(rawId) ? rawId : null;
  if (!imdbId) return;
  const data = await fetchAnimeDatesApi(imdbId);
  if (!data || data.season == null || !Array.isArray(data.episodes)) return;
  const season = Number(data.season);
  const byEpisode = new Map<number, any>();
  for (const ep of data.episodes) {
    const n = Number(ep?.episode);
    if (Number.isFinite(n)) byEpisode.set(n, ep);
  }
  const now = Date.now();
  meta.videos = meta.videos.map((video: any) => {
    if (Number(video?.season) !== season) return video;
    const ep = byEpisode.get(Number(video?.episode));
    if (!ep?.airDate) return video;
    const released = new Date(ep.airDate).toISOString();
    const updated: any = { ...video, released };
    if (Object.prototype.hasOwnProperty.call(video, 'available')) {
      updated.available = new Date(released).getTime() <= now;
    }
    return updated;
  });
}

/** The AniList anime and episode a video belongs to, or null when the mapping is not certain. */
async function resolveTarget(meta: any, video: any, config: any): Promise<Target | null> {
  const found = await resolveAnimeEpisode(meta, video, config);
  const anilistId = found ? found.anilistId ?? anilistIdForMal(found.malId) : null;
  return found && anilistId ? { anilistId, episode: found.episode } : null;
}

function releasedMs(video: any): number | null {
  if (!video?.released) return null;
  const ms = video.released instanceof Date ? video.released.getTime() : new Date(video.released).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Replaces anime episode dates with the earliest release anywhere or the English dub release, as
 * the user chose. Applied when a meta is served, so the cached meta keeps the provider's dates.
 */
export async function applyAnimeEpisodeDatesProjection(meta: any, config: any): Promise<void> {
  const choice: AnimeEpisodeDates = config?.animeEpisodeDates || 'provider';
  if (choice === 'provider' || !Array.isArray(meta?.videos) || !meta.videos.length) return;
  if (!['tvdb', 'imdb', 'tmdb', 'kitsu', 'mal'].includes(meta._metaProvider)) return;
  const kind: ScheduleKind = choice === 'dub' ? 'dub' : 'earliest';

  try {
    const now = Date.now();
    const candidates = meta.videos.filter((video: any) => {
      const ms = releasedMs(video);
      return ms === null || ms >= now - LOOKBACK_MS;
    });
    const targets = new Map<any, Target>();
    for (const video of candidates) {
      const target = await resolveTarget(meta, video, config).catch(() => null);
      if (target) targets.set(video, target);
    }
    if (!targets.size) return;

    const anilistIds = [...new Set([...targets.values()].map((target) => target.anilistId))];
    const fromAnilist = kind === 'earliest' && isStale() ? await anilistReleaseTimes(anilistIds) : null;
    if (!fromAnilist && !anilistIds.some((id) => hasAnime(kind, id))) return;

    const dates = new Map<any, number>();
    for (const [video, target] of targets) {
      const scheduled = fromAnilist
        ? fromAnilist.get(target.anilistId)?.get(target.episode) ?? null
        : releaseTime(kind, target.anilistId, target.episode);
      if (scheduled === null) continue;
      const provider = releasedMs(video);
      // The earliest release never moves an episode later than its provider date.
      const chosen = kind === 'earliest' && provider !== null ? Math.min(provider, scheduled) : scheduled;
      if (chosen !== provider) dates.set(video, chosen);
    }
    if (!dates.size) return;

    meta.videos = meta.videos.map((video: any) => {
      const chosen = dates.get(video);
      if (chosen === undefined) return video;
      const updated = { ...video, released: new Date(chosen).toISOString() };
      if (Object.prototype.hasOwnProperty.call(video, 'available')) updated.available = chosen <= now;
      return updated;
    });
  } catch {
    // The provider's dates stand when anything about the schedule fails.
  }
}
