// Prueba "Recomendado por IA". La IA no corre aquí: un script del
// host pide el historial y los candidatos del motor v2 a /internal/recs-ia/pool,
// los manda a opencode y devuelve la selección a /internal/recs-ia/save. Aquí solo se guardan y se
// sirven en el catálogo nuvio.recommended.ia. La IA solo puede elegir entre candidatos reales (ids de
// TMDB del motor), así que no hay títulos inventados.
import consola from 'consola';
import { readGlobalCache, writeGlobalCache } from './getCache.js';
import { getWatchedItems, getWatchProgress } from './nuvio';
import type { NuvioTarget } from './nuvioRecommendations';

const logger = consola.withTag('RecsIA');
export const NUVIO_RECOMMENDED_IA_ID = 'nuvio.recommended.ia';
const KEY = (t: NuvioTarget) => `nuvio:recs:ia:v1:${t.accountUUID}:${t.profileIndex}`;
const KEEP = 4 * 24 * 3600;

export interface IaItem { tmdbId: number; type: 'movie' | 'series'; reason?: string; row?: string }

/** ¿Este perfil está en la prueba? RECS_IA_PROFILES="<uuid o prefijo>:<perfil>,…" */
export function iaEnabled(t: NuvioTarget | null): boolean {
  if (!t) return false;
  return String(process.env.RECS_IA_PROFILES || '').split(',').map(s => s.trim()).filter(Boolean)
    .some(e => { const [u, p] = e.split(':'); return t.accountUUID.startsWith(u) && Number(p) === t.profileIndex; });
}

export async function readIa(t: NuvioTarget): Promise<IaItem[]> {
  const v = await readGlobalCache(KEY(t));
  return Array.isArray(v?.items) ? v.items : [];
}

export async function saveIa(t: NuvioTarget, items: IaItem[], meta: any): Promise<void> {
  await writeGlobalCache(KEY(t), { items, meta, at: Date.now() }, KEEP);
}

/** Historial (semillas con gusto) y candidatos del motor v2, con sus datos para el modelo. */
export async function buildPool(t: NuvioTarget, config: any, sizes = { main: 260, anime: 60 }): Promise<any> {
  const [watched, progress] = await Promise.all([getWatchedItems(t.accountUUID, t.profileIndex), getWatchProgress(t.accountUUID, t.profileIndex)]);
  const { prepareV2, rankV2 } = require('./recs/engine');
  const { themeCapsFor } = require('./nuvioRecommendations');
  const prep = await prepareV2(watched, progress, config, { themeCaps: themeCapsFor(config) });
  const ranked = rankV2(prep);
  const byKey = new Map<string, any>(prep.items.map((it: any) => [`${it.type}:${it.tmdbId}`, it]));
  const cand = (r: any, rank: number) => {
    const it = byKey.get(`${r.type}:${r.tmdbId}`); const d = it?.dna || {};
    return { type: r.type, tmdbId: r.tmdbId, rank, title: d.title, original: d.originalTitle !== d.title ? d.originalTitle : undefined,
      year: d.year, lang: d.language, genres: d.genres, anime: Boolean(d.anime), vote: d.voteAverage, votes: d.voteCount,
      because: r.because?.length ? `${r.becauseMode || ''}: ${r.because.slice(0, 2).join(' / ')}` : undefined };
  };
  logger.info(`Pool perfil ${t.profileIndex}: ${prep.seeds?.length || 0} semillas, ${ranked.main.length}+${ranked.anime.length} candidatos`);
  return {
    seeds: prep.seeds || [],
    main: ranked.main.slice(0, sizes.main).map(cand),
    anime: ranked.anime.slice(0, sizes.anime).map(cand),
  };
}
