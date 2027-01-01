import { zonaInstalacion } from '../instalacion';
/**
 * Rotación de catálogos (motor v3, ver docs/specs/motor-recomendaciones-v3-rotacion.md).
 *
 * El motor v2 es determinista: con el mismo historial siempre da la misma lista, así que "Recomendado para
 * ti" solo cambiaba al ver algo nuevo. Aquí van las piezas que la hacen respirar sin perder relevancia:
 *
 *  - Ruido diario (dithering): a cada título se le aplica un factor aleatorio estable durante el día, con
 *    semilla perfil + día. Lo muy afín sigue arriba; entra lo del puesto 20-60 que antes nunca se veía.
 *  - Fatiga: desde el segundo día que un título estuvo en el top 20 sin que el perfil lo abriera, baja
 *    un 8 % por día (hasta 10 días; se olvida a los 21).
 *  - Aperturas: abrir la ficha en Nuvio es un "me interesa" débil. Abierto hace ≤ 3 días: sube un poco
 *    (lo está considerando). Abierto hace más y no visto: baja (lo vio y lo dejó pasar).
 *  - Exploración: 2 de cada 10 de los primeros lugares se le dan a títulos más profundos de la lista,
 *    elegidos al azar del día; la variedad (franquicias, temas, público) se sigue aplicando después.
 */
import { readGlobalCache, writeGlobalCache } from '../getCache.js';

/** Fecha local (México) como YYYY-MM-DD: la lista cambia de un día para otro, no a media sesión. */
export function dayKey(now: number = Date.now(), tz = zonaInstalacion(process.env.RECS_TZ)): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

/** Hash FNV-1a de 32 bits a [0, 1). Mismo texto = mismo número: el azar es reproducible por día. */
export function unitHash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Mezcla final para que textos parecidos no den números parecidos.
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Normal estándar (Box-Muller) con semilla. */
export function gauss(seed: string): number {
  const u1 = Math.max(unitHash(`${seed}#a`), 1e-9);
  const u2 = unitHash(`${seed}#b`);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export interface RotationInput {
  /** Semilla estable del perfil (cuenta + perfil). */
  seed: string;
  day: string;
  /** "movie:123" / "series:456" -> días distintos (sin hoy) en el top 20 sin haberse abierto después. */
  exposures: Record<string, number>;
  /** "movie:123" -> epoch ms de la última vez que se abrió la ficha en Nuvio. */
  opens: Record<string, number>;
  now?: number;
}

const NOISE_SIGMA = Number(process.env.RECS_ROTATION_SIGMA || 0.2); // probado: 0.35 cambiaba 16-18 de 20 al día; 0.12 casi nada
// 2026-11-22 (el usuario: "los mismos títulos de siempre siguen apareciendo al inicio de la fila"): con 0.92 por día
// The Dark Knight y Coco llevaban 7 días seguidos en el top 20 del perfil 1, y 8 títulos del perfil 3 también.
// Ahora cada día repetido pesa más (0.75^n) y a los 5 días el título descansa (×0.3) hasta que esos días vencen (21 d).
const FATIGUE_STEP = Number(process.env.RECS_FATIGUE_STEP || 0.75);
const FATIGUE_MAX_DAYS = 14;
const REST_AFTER_DAYS = Number(process.env.RECS_REST_AFTER_DAYS || 5);
const REST_FACTOR = 0.3;
const OPEN_FRESH_DAYS = 3;
const OPEN_FRESH_BOOST = 1.15;
const OPEN_PASSED_FACTOR = 0.75;
const OPEN_MEMORY_DAYS = 30;

/** Factor multiplicativo del día para un título (ruido × fatiga × aperturas). */
export function rotationFactor(key: string, r: RotationInput): number {
  let f = Math.exp(NOISE_SIGMA * gauss(`${r.seed}|${r.day}|${key}`));
  // el primer día mostrado no cuenta (verlo un día no es ignorarlo)
  const shown = Math.min(FATIGUE_MAX_DAYS, Math.max(0, (r.exposures[key] || 0) - 1));
  if (shown > 0) f *= Math.pow(FATIGUE_STEP, shown);
  if ((r.exposures[key] || 0) >= REST_AFTER_DAYS) f *= REST_FACTOR;
  const opened = r.opens[key];
  if (opened) {
    const ageDays = ((r.now ?? Date.now()) - opened) / 86400000;
    if (ageDays <= OPEN_FRESH_DAYS) f *= OPEN_FRESH_BOOST;
    else if (ageDays <= OPEN_MEMORY_DAYS) f *= OPEN_PASSED_FACTOR;
  }
  return f;
}

/** Cuántos lugares de cada 10 son de exploración, y desde qué profundidad se eligen. */
export const EXPLORE_PER_10 = 2;
export const EXPLORE_TOP = 40;
export const EXPLORE_FROM = 30;
export const EXPLORE_TO = 200;

/**
 * Elige los títulos de exploración del día: de las posiciones EXPLORE_FROM..EXPLORE_TO de la lista ya
 * ordenada, (EXPLORE_TOP / 10) × EXPLORE_PER_10 al azar con la semilla del día.
 */
export function pickExplorers<T>(sorted: T[], keyOf: (t: T) => string, r: RotationInput, lane: string): Set<T> {
  const deep = sorted.slice(EXPLORE_FROM, EXPLORE_TO);
  const n = Math.min(deep.length, Math.round((EXPLORE_TOP / 10) * EXPLORE_PER_10));
  const picked = [...deep]
    .map(t => ({ t, k: unitHash(`${r.seed}|${r.day}|explore|${lane}|${keyOf(t)}`) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, n)
    .map(x => x.t);
  return new Set(picked);
}

/**
 * Orden "con aire" para catálogos que no son personales (p. ej. Temporada Actual): dithering por rango
 * (Dunning): clave = ln(rango + 1) + ruido, con ε de 1.5 (suave) a 3 (fuerte). Lo popular sigue arriba
 * casi siempre, pero el inicio cambia cada día.
 */
export function ditherByRank<T>(items: T[], keyOf: (t: T) => string, seed: string, epsilon = 2): T[] {
  const sigma = Math.log(Math.max(1.01, epsilon));
  return items
    .map((t, i) => ({ t, k: Math.log(i + 1) + sigma * gauss(`${seed}|${keyOf(t)}`) }))
    .sort((a, b) => a.k - b.k)
    .map(x => x.t);
}

// ---------- Estado por perfil (en la caché global, Redis) ----------

const EXPOSURE_DAYS = 21;
const EXPOSURE_TOP = 20;
const STATE_TTL = 60 * 24 * 3600;

const exposureKey = (account: string, profile: number) => `nuvio:recs:exposure:v1:${account}:${profile}`;
const opensKey = (account: string, profile: number) => `nuvio:recs:opens:v1:${account}:${profile}`;

type ExposureState = Record<string, string[]>; // key -> días (YYYY-MM-DD) en el top 20
type OpensState = Record<string, number>; // key -> epoch ms

/** Estado para el cálculo de hoy: días mostrado sin abrirse después (sin contar hoy) y aperturas. */
export async function readRotation(account: string, profile: number, now = Date.now()): Promise<RotationInput> {
  const day = dayKey(now);
  const [expo, opens] = await Promise.all([
    readGlobalCache(exposureKey(account, profile)).catch(() => null) as Promise<ExposureState | null>,
    readGlobalCache(opensKey(account, profile)).catch(() => null) as Promise<OpensState | null>,
  ]);
  const exposures: Record<string, number> = {};
  for (const [key, days] of Object.entries(expo || {})) {
    const openedDay = opens?.[key] ? dayKey(opens[key]) : '';
    // Solo cuentan los días mostrados después de la última vez que se abrió (si lo abrió, no es fatiga).
    const n = (days || []).filter(d => d !== day && d > openedDay).length;
    if (n > 0) exposures[key] = n;
  }
  return { seed: `${account}:${profile}`, day, exposures, opens: opens || {}, now };
}

/** Registra que estos títulos quedaron hoy en el top 20 de un catálogo del perfil. */
export async function recordExposure(account: string, profile: number, keys: string[], now = Date.now()): Promise<void> {
  const day = dayKey(now);
  const cutoff = dayKey(now - EXPOSURE_DAYS * 86400000);
  const state: ExposureState = ((await readGlobalCache(exposureKey(account, profile)).catch(() => null)) as ExposureState) || {};
  let changed = false;
  for (const key of keys.slice(0, EXPOSURE_TOP)) {
    const days = state[key] || (state[key] = []);
    if (!days.includes(day)) { days.push(day); changed = true; }
  }
  for (const [key, days] of Object.entries(state)) {
    const kept = days.filter(d => d >= cutoff);
    if (kept.length !== days.length) { changed = true; if (kept.length) state[key] = kept; else delete state[key]; }
  }
  if (changed) await writeGlobalCache(exposureKey(account, profile), state, STATE_TTL);
}

/** Registra que el perfil abrió la ficha de un título en Nuvio. */
export async function recordOpen(account: string, profile: number, key: string, now = Date.now()): Promise<void> {
  const state: OpensState = ((await readGlobalCache(opensKey(account, profile)).catch(() => null)) as OpensState) || {};
  state[key] = now;
  const entries = Object.entries(state).sort((a, b) => b[1] - a[1]).slice(0, 2000);
  const keep = entries.filter(([, at]) => now - at < STATE_TTL * 1000);
  await writeGlobalCache(opensKey(account, profile), Object.fromEntries(keep), STATE_TTL);
}
