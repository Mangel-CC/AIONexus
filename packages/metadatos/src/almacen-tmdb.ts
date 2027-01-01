/**
 * Almacén permanente de respuestas de TMDB en un almacén externo (TMDB_STORE_URL): se consulta
 * antes que la API y lo nuevo se guarda ahí. Claves `tmdb:<ruta>?<parámetros>` sin api_key (y sin language
 * para el idioma base del almacén). Lo estable no vence; lo demás, 7 días; listas, búsquedas,
 * tendencias y descubrir no pasan por aquí (cambian a diario). Si almacen no responde se salta hasta que vuelva.
 */
import fs from 'node:fs';

export const idiomaAlmacen = process.env.TMDB_STORE_LANGUAGE || 'en-US';
const URL_ = (process.env.TMDB_STORE_URL || '').replace(/\/$/, '');
const TOKEN = (() => {
  if (process.env.TMDB_STORE_TOKEN) return process.env.TMDB_STORE_TOKEN;
  try { return process.env.TMDB_STORE_TOKEN_FILE ? fs.readFileSync(process.env.TMDB_STORE_TOKEN_FILE, 'utf8').trim() : ''; } catch { return ''; }
})();
const st = { caido: 0, rq: new Map<string, ((v: any) => void)[]>(), rt: null as NodeJS.Timeout | null, w: new Map<string, [string, number, any]>(), wt: null as NodeJS.Timeout | null, almacen: 0, api: 0 };
const activo = () => !!URL_ && !!TOKEN && !st.caido;
/** Con almacen caído nadie vuelve a esperarlo: se revisa por detrás cada 30 s y se usa otra vez cuando conteste. */
let vigia: NodeJS.Timeout | null = null;
const caer = (e: unknown) => {
  if (!st.caido) console.warn(`[almacén TMDB] almacen sin respuesta (${(e as any)?.message ?? e}): directo a la API hasta que vuelva`);
  st.caido = Date.now();
  if (vigia) return;
  vigia = setInterval(async () => {
    try {
      await fetch(`${URL_}/get`, { method: 'POST', headers: { 'x-token': TOKEN, 'content-type': 'application/json' }, body: '{"keys":[]}', signal: AbortSignal.timeout(3000) });
      if (vigia) clearInterval(vigia);
      vigia = null; st.caido = 0;
      console.log('[almacén TMDB] almacen volvió a contestar');
    } catch { /* sigue caído */ }
  }, 30e3);
  vigia.unref();
};

async function vaciarLecturas() {
  st.rt = null;
  const lote = st.rq; st.rq = new Map();
  let got: Record<string, any> = {};
  if (activo()) {
    try {
      const r = await fetch(`${URL_}/get`, { method: 'POST', headers: { 'x-token': TOKEN, 'content-type': 'application/json' }, body: JSON.stringify({ keys: [...lote.keys()] }), signal: AbortSignal.timeout(1500 + lote.size * 5) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      got = await r.json() as Record<string, any>;
    } catch (e) { caer(e); }
  }
  for (const [k, rs] of lote) for (const res of rs) res(got[k] ?? null);
}
const leer = (k: string): Promise<{ at: number; v: any } | null> => !activo() ? Promise.resolve(null) : new Promise((res) => {
  const a = st.rq.get(k); if (a) a.push(res); else st.rq.set(k, [res]);
  if (st.rq.size >= 200) { if (st.rt) clearTimeout(st.rt); void vaciarLecturas(); } else st.rt ??= setTimeout(vaciarLecturas, 10);
});
async function vaciarEscrituras() {
  st.wt = null;
  const items = [...st.w.values()]; st.w = new Map();
  if (!items.length || !activo()) return;
  try {
    const r = await fetch(`${URL_}/put`, { method: 'POST', headers: { 'x-token': TOKEN, 'content-type': 'application/json' }, body: JSON.stringify({ items }), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  } catch (e) { caer(e); }
}
const escribir = (k: string, v: any) => {
  st.w.set(k, [k, Date.now(), v]);
  if (st.w.size >= 200) { if (st.wt) clearTimeout(st.wt); void vaciarEscrituras(); } else st.wt ??= setTimeout(vaciarEscrituras, 1000);
};

/** Ruta + parámetros → clave del almacén; null si esa ruta no se guarda. */
export function claveTmdb(ruta: string, params: Record<string, any> = {}): string | null {
  const r = ruta.replace(/^\/+/, '');
  if (!/^(movie|tv|collection|person|find)\//.test(r) || /^(movie|tv)\/(popular|top_rated|now_playing|upcoming|airing_today|on_the_air|latest)/.test(r)) return null;
  const q = Object.entries(params).filter(([k, v]) => k !== 'api_key' && v != null && !(k === 'language' && v === idiomaAlmacen)).map(([k, v]) => `${k}=${String(v)}`).join('&');
  return `tmdb:${r}${q ? `?${q}` : ''}`;
}
/** Películas, colecciones, personas y find no cambian; series terminadas y temporadas viejas tampoco. */
export function esEstable(clave: string, v: any): boolean {
  const p = clave.slice(5);
  if (!v) return false;
  if (/^(movie\/\d+|collection\/\d+|person\/\d+|find\/)/.test(p)) return true;
  if (/^tv\/\d+(\?|$)/.test(p)) return /^(Ended|Canceled)$/.test(v.status || '');
  if (/^tv\/\d+\/season\/\d+(\?|$)/.test(p) && Array.isArray(v.episodes) && v.episodes.length) {
    const lim = Date.now() - 30 * 86400000;
    return v.episodes.every((e: any) => e.air_date && Date.parse(e.air_date) < lim);
  }
  return false;
}
const VIDA = 7 * 86400000;
const almacen = {
  async leer(ruta: string, params: Record<string, any>) {
    const k = claveTmdb(ruta, params); if (!k) return null;
    const s = await leer(k);
    if (s && (esEstable(k, s.v) || Date.now() - s.at < VIDA)) { st.almacen++; return s.v; }
    st.api++; return null;
  },
  guardar(ruta: string, params: Record<string, any>, v: any) { const k = claveTmdb(ruta, params); if (k && v && activo()) escribir(k, v); },
};
/** Lectura/escritura directa para otros módulos (mismas claves y vida). */
export const leerTmdb = (ruta: string, params: Record<string, any> = {}) => almacen.leer(ruta, params);
export const guardarTmdb = (ruta: string, params: Record<string, any>, v: any) => almacen.guardar(ruta, params, v);
/** Lo instala para el motor de fichas (getTmdb lo busca en globalThis). */
export function iniciarAlmacenTmdb(): boolean {
  if (!URL_ || !TOKEN) return false;
  (globalThis as any).__aionexusAlmacenTmdb = almacen;
  setInterval(() => { if (st.almacen + st.api) console.log(`[almacén TMDB] 10 min: almacen ${st.almacen} · API ${st.api}`); st.almacen = st.api = 0; }, 600000).unref();
  return true;
}
