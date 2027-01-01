// Títulos quitados de "Continuar viendo".
//
// Nuvio BORRA el progreso del servidor cuando se quita algo de "Continuar viendo", y es justo lo que el
// usuario hace con lo que no le gustó ("me da toc que quede ahí"). Sin esto el motor nunca veía
// abandonos: de 112 títulos del historial solo 2 salían como "lo dejó".
//
// Aquí se guarda una copia propia de lo que hay en progreso (tabla nuvio_progress_seen, permanente; Redis
// no sirve porque es caché y se vacía). Si un título sin terminar desaparece del progreso, se anota la
// fecha (gone_at): eso es "lo quitó". Se lee cada vez que el motor pide el progreso y además cada hora
// para no perder lo que se empieza y se quita el mismo día.

import database from '../database';
import { baseId, toEpochMs } from '../nuvioRecommendations';

const consola = { info: (m: string) => console.log(`[recs-quitados] ${m}`), warn: (m: string) => console.warn(`[recs-quitados] ${m}`) };

/** Si desaparecen más que esto de golpe no se cree: fallo de Nuvio, limpieza del servidor o cambio de perfil. */
const MAX_GONE_AT_ONCE = Number(process.env.RECS_DISMISS_MAX_BATCH || 15);
const FINISHED = 0.8;

export interface Dismissal {
  id: string;
  kind: 'movie' | 'series';
  /** Mejor avance visto (películas) 0–1. */
  completion: number;
  /** Episodios con progreso que se llegaron a ver en la copia. */
  episodes: number;
  goneAt: number;
  lastAt: number;
}

let ready: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const big = database.type === 'sqlite' ? 'INTEGER' : 'BIGINT';
      await database.runQuery(`CREATE TABLE IF NOT EXISTS nuvio_progress_seen (
        account_uuid TEXT NOT NULL,
        profile INTEGER NOT NULL,
        content_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        title TEXT,
        completion REAL NOT NULL DEFAULT 0,
        episodes INTEGER NOT NULL DEFAULT 0,
        last_at ${big} NOT NULL DEFAULT 0,
        first_seen ${big} NOT NULL,
        last_seen ${big} NOT NULL,
        gone_at ${big},
        PRIMARY KEY (account_uuid, profile, content_id)
      )`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const ph = (i: number) => (database.type === 'sqlite' ? '?' : `$${i}`);
const pl = (n: number) => Array.from({ length: n }, (_, i) => ph(i + 1)).join(', ');

const lastRun = new Map<string, number>();

/**
 * Anota lo que hay en progreso y marca como quitado lo que ya no está. `rows` = lo que devolvió
 * sync_pull_watch_progress. No lanza errores: nunca debe romper las recomendaciones.
 */
export async function recordProgressSnapshot(account: string, profile: number, rows: any[], now = Date.now()): Promise<void> {
  try {
    const k = `${account}:${profile}`;
    if (now - (lastRun.get(k) || 0) < 5 * 60000) return;
    lastRun.set(k, now);
    if (!Array.isArray(rows) || !rows.length) return;   // lista vacía = casi seguro un fallo, no "lo quitó todo"
    await ensureTable();

    const cur = new Map<string, { kind: string; title: string; completion: number; eps: Set<string>; lastAt: number }>();
    for (const r of rows) {
      const id = baseId(r.content_id);
      if (!id) continue;
      const kind = String(r.content_type || '').toLowerCase() === 'movie' ? 'movie' : 'series';
      const c = cur.get(id) || { kind, title: '', completion: 0, eps: new Set<string>(), lastAt: 0 };
      const d = Number(r.duration) || 0;
      c.completion = Math.max(c.completion, d > 0 ? Math.min(1, (Number(r.position) || 0) / d) : 0);
      if (kind === 'series') c.eps.add(`${r.season ?? 0}:${r.episode ?? 0}`);
      c.lastAt = Math.max(c.lastAt, toEpochMs(r.last_watched) || 0);
      if (!c.title && r.title) c.title = String(r.title).slice(0, 200);
      cur.set(id, c);
    }

    const prev: any[] = await database.allQuery(
      `SELECT content_id, kind, completion, gone_at FROM nuvio_progress_seen WHERE account_uuid = ${ph(1)} AND profile = ${ph(2)}`, [account, profile]);
    const known = new Map(prev.map((p) => [p.content_id, p]));

    const upsert = database.type === 'sqlite'
      ? `INSERT INTO nuvio_progress_seen (account_uuid, profile, content_id, kind, title, completion, episodes, last_at, first_seen, last_seen, gone_at)
         VALUES (${pl(10)}, NULL)
         ON CONFLICT(account_uuid, profile, content_id) DO UPDATE SET kind = excluded.kind, title = COALESCE(excluded.title, title),
           completion = MAX(completion, excluded.completion), episodes = MAX(episodes, excluded.episodes),
           last_at = MAX(last_at, excluded.last_at), last_seen = excluded.last_seen, gone_at = NULL`
      : `INSERT INTO nuvio_progress_seen (account_uuid, profile, content_id, kind, title, completion, episodes, last_at, first_seen, last_seen, gone_at)
         VALUES (${pl(10)}, NULL)
         ON CONFLICT (account_uuid, profile, content_id) DO UPDATE SET kind = EXCLUDED.kind, title = COALESCE(EXCLUDED.title, nuvio_progress_seen.title),
           completion = GREATEST(nuvio_progress_seen.completion, EXCLUDED.completion), episodes = GREATEST(nuvio_progress_seen.episodes, EXCLUDED.episodes),
           last_at = GREATEST(nuvio_progress_seen.last_at, EXCLUDED.last_at), last_seen = EXCLUDED.last_seen, gone_at = NULL`;
    for (const [id, c] of cur) {
      await database.runQuery(upsert, [account, profile, id, c.kind, c.title || null, c.completion, c.eps.size, c.lastAt, now, now]);
    }

    // Lo que estaba y ya no está. Las películas terminadas no cuentan (Nuvio puede limpiar lo terminado).
    const gone = prev.filter((p) => !cur.has(p.content_id) && p.gone_at == null && !(p.kind === 'movie' && Number(p.completion) >= FINISHED));
    if (!gone.length) return;
    if (gone.length > MAX_GONE_AT_ONCE) {
      consola.warn(`perfil ${profile}: desaparecieron ${gone.length} títulos de golpe; no se toman como quitados`);
      // Se marcan como ya vistos-desaparecidos con fecha 0 para no contarlos después.
      for (const g of gone) await database.runQuery(
        `UPDATE nuvio_progress_seen SET gone_at = 0 WHERE account_uuid = ${ph(1)} AND profile = ${ph(2)} AND content_id = ${ph(3)}`, [account, profile, g.content_id]);
      return;
    }
    for (const g of gone) await database.runQuery(
      `UPDATE nuvio_progress_seen SET gone_at = ${ph(1)} WHERE account_uuid = ${ph(2)} AND profile = ${ph(3)} AND content_id = ${ph(4)}`, [now, account, profile, g.content_id]);
    consola.info(`perfil ${profile}: ${gone.length} quitado(s) de Continuar viendo: ${gone.map((g) => g.content_id).join(', ')}`);
  } catch (e: any) {
    consola.warn(`no se pudo guardar la copia del progreso: ${e?.message}`);
  }
}

/** Títulos quitados (gone_at > 0) de un perfil. */
export async function readDismissals(account: string, profile: number): Promise<Map<string, Dismissal>> {
  const out = new Map<string, Dismissal>();
  try {
    await ensureTable();
    const rows: any[] = await database.allQuery(
      `SELECT content_id, kind, completion, episodes, gone_at, last_at FROM nuvio_progress_seen
       WHERE account_uuid = ${ph(1)} AND profile = ${ph(2)} AND gone_at > 0`, [account, profile]);
    for (const r of rows) out.set(r.content_id, {
      id: r.content_id, kind: r.kind === 'movie' ? 'movie' : 'series', completion: Number(r.completion) || 0,
      episodes: Number(r.episodes) || 0, goneAt: Number(r.gone_at) || 0, lastAt: Number(r.last_at) || 0,
    });
  } catch (e: any) {
    consola.warn(`no se pudieron leer los quitados: ${e?.message}`);
  }
  return out;
}

/** Cada hora: vuelve a leer el progreso de los perfiles que ya tienen copia (lo que se quita el mismo día). */
let timer: NodeJS.Timeout | null = null;
export function startDismissalWatcher(): void {
  if (timer || process.env.RECS_DISMISS_WATCH === '0') return;
  const tick = async () => {
    try {
      await ensureTable();
      const pairs: any[] = await database.allQuery(`SELECT DISTINCT account_uuid, profile FROM nuvio_progress_seen`);
      const { getWatchProgress } = require('../nuvio');
      for (const p of pairs) {
        try { await getWatchProgress(p.account_uuid, Number(p.profile)); } catch { /* sesión caída: se intenta en la próxima */ }
      }
    } catch (e: any) {
      consola.warn(`revisión horaria: ${e?.message}`);
    }
  };
  timer = setInterval(tick, 3600000);
  timer.unref?.();
  setTimeout(tick, 120000).unref?.();
}
