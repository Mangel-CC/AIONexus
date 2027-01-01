/**
 * Cuenta de Nuvio (Supabase): perfiles y el bloque de ajustes de cada perfil.
 * Basado en el cliente de solo lectura de nuestro fork de AIOMetadata (addon/lib/nuvio.ts).
 *
 * - La sesión (access + refresh token) la guarda quien llama (cifrada); la contraseña nunca se guarda.
 * - Supabase ROTA el refresh token en cada renovación: una sola renovación a la vez por cuenta, y la sesión
 *   nueva se entrega a `guardar` antes de seguir (si no, la sesión queda inválida).
 * - Escribe el bloque de ajustes y la lista de addons de un perfil (esta última como AIOManager,
 *   MIT: `sync_push_addons`; quien llama guarda copia antes). Vistos, progreso y biblioteca: solo LEE.
 */
import type Database from 'better-sqlite3';
import { abrirBase } from '@aionexus/sqlite';

import { conexionNuvio } from './config.js';
export { nuvioConfigurado } from './config.js';
const PLATAFORMA = 'mobile';
const MARGEN_S = 300;

export interface SesionNuvio { access_token: string; refresh_token: string; expires_at: number; correo?: string }
export interface PerfilNuvio { indice: number; nombre: string; color: string; avatar?: string | null; pin: boolean; addonsDelPrincipal?: boolean }
/** Un addon instalado en un perfil de Nuvio (en su orden). */
export interface AddonNuvio { url: string; nombre: string; activo: boolean }
/** Bloque de ajustes de un perfil tal como lo guarda Nuvio (version + features). */
export interface BloqueAjustes { version?: number; features: Record<string, unknown>; [k: string]: unknown }

async function post(ruta: string, cuerpo: unknown, token?: string): Promise<any> {
  const { api: API, clave: CLAVE_PUBLICA } = conexionNuvio();
  const r = await fetch(API + ruta, {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    headers: { apikey: CLAVE_PUBLICA, authorization: `Bearer ${token ?? CLAVE_PUBLICA}`, 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo ?? {}),
  });
  const texto = await r.text();
  const datos = texto ? (() => { try { return JSON.parse(texto); } catch { return texto; } })() : null;
  if (!r.ok) {
    const msg = (datos && (datos.error_description || datos.msg || datos.message || datos.error)) || `HTTP ${r.status}`;
    throw Object.assign(new Error(String(msg)), { status: r.status });
  }
  return datos;
}
async function get(ruta: string, token: string): Promise<any> {
  const { api: API, clave: CLAVE_PUBLICA } = conexionNuvio();
  const r = await fetch(API + ruta, { signal: AbortSignal.timeout(30_000), headers: { apikey: CLAVE_PUBLICA, authorization: `Bearer ${token}`, accept: 'application/json' } });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json();
}
/** Fecha de Nuvio (ISO, segundos o milisegundos) en ms. */
const aMs = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (Number.isFinite(n)) return n < 1e12 ? n * 1000 : n;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
};
const aSesion = (d: any, correo?: string): SesionNuvio => ({
  access_token: d.access_token, refresh_token: d.refresh_token,
  expires_at: d.expires_at ?? Math.floor(Date.now() / 1000) + (d.expires_in ?? 3600), correo: correo ?? d.user?.email,
});

/** Entra con correo y contraseña; devuelve la sesión (la contraseña no se guarda). */
export async function entrarNuvio(correo: string, clave: string): Promise<SesionNuvio> {
  try { return aSesion(await post('/auth/v1/token?grant_type=password', { email: correo.trim(), password: clave }), correo.trim()); }
  catch (e: any) { throw new Error(e?.status === 400 ? 'Correo o contraseña de Nuvio incorrectos.' : `Nuvio no respondió: ${e?.message ?? e}`); }
}

const renovando = new Map<string, Promise<SesionNuvio>>();

/** Cliente de una cuenta: `leer`/`guardar` persisten la sesión (rotada) donde decida quien llama. */
export class ClienteNuvio {
  constructor(private clave: string, private leer: () => SesionNuvio | null, private guardar: (s: SesionNuvio) => void) {}

  private async token(forzar = false): Promise<string> {
    const s = this.leer();
    if (!s) throw new Error('La cuenta de Nuvio no está conectada.');
    if (!forzar && s.expires_at - MARGEN_S > Date.now() / 1000) return s.access_token;
    let p = renovando.get(this.clave);
    if (!p) {
      p = post('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh_token })
        .then((d) => { const n = aSesion(d, s.correo); this.guardar(n); return n; })
        .catch((e: any) => { throw new Error(e?.status === 400 ? 'La sesión de Nuvio venció: vuelve a conectar la cuenta.' : String(e?.message ?? e)); })
        .finally(() => renovando.delete(this.clave));
      renovando.set(this.clave, p);
    }
    return (await p).access_token;
  }
  private async rpc(fn: string, cuerpo: unknown = {}): Promise<any> {
    try { return await post(`/rest/v1/rpc/${fn}`, cuerpo, await this.token()); }
    catch (e: any) { if (e?.status !== 401) throw e; return post(`/rest/v1/rpc/${fn}`, cuerpo, await this.token(true)); }
  }

  /** Sesión con el access token vigente (renueva si hace falta, guardando la nueva antes de seguir). */
  async sesionVigente(): Promise<SesionNuvio> { await this.token(); return this.leer()!; }
  async perfiles(): Promise<PerfilNuvio[]> {
    const l = (await this.rpc('sync_pull_profiles')) as any[];
    return (l ?? []).map((p) => ({ indice: Number(p.profile_index ?? 1), nombre: String(p.name ?? ''), color: String(p.avatar_color_hex ?? '#1E88E5'), avatar: p.avatar_url ?? null, pin: !!p.pin_enabled, addonsDelPrincipal: !!p.uses_primary_addons }))
      .sort((a, b) => a.indice - b.indice);
  }
  async ajustes(indice: number): Promise<{ bloque: BloqueAjustes | null; actualizado: string | null }> {
    const l = (await this.rpc('sync_pull_profile_settings_blob', { p_profile_id: indice, p_platform: PLATAFORMA })) as any[];
    const f = (l ?? [])[0];
    return { bloque: f?.settings_json ?? null, actualizado: f?.updated_at ?? null };
  }
  /** Solo lectura: lo marcado como visto (películas y episodios) y lo que va a medias. */
  async vistos(indice: number): Promise<{ id: string; tipo: string; season: number | null; episode: number | null; at: number | null }[]> {
    const out: any[] = [];
    for (let pagina = 1; pagina <= 20; pagina++) {
      const l = (await this.rpc('sync_pull_watched_items', { p_profile_id: indice, p_page: pagina, p_page_size: 1000 })) as any[];
      if (!Array.isArray(l) || !l.length) break;
      out.push(...l);
      if (l.length < 1000) break;
    }
    return out.map((r) => ({ id: String(r.content_id ?? ''), tipo: String(r.content_type ?? ''), season: r.season ?? null, episode: r.episode ?? null, at: aMs(r.watched_at) })).filter((r) => r.id);
  }
  async progreso(indice: number): Promise<{ id: string; tipo: string; season: number | null; episode: number | null; at: number | null }[]> {
    const l = (await this.rpc('sync_pull_watch_progress', { p_profile_id: indice, p_since_last_watched: 0, p_limit: 100000 })) as any[];
    return (Array.isArray(l) ? l : []).map((r) => ({ id: String(r.content_id ?? ''), tipo: String(r.content_type ?? ''), season: r.season ?? null, episode: r.episode ?? null, at: aMs(r.last_watched) })).filter((r) => r.id);
  }
  /** Addons del perfil, en su orden. */
  async addons(indice: number): Promise<AddonNuvio[]> {
    const ruta = `/rest/v1/addons?select=*&profile_id=eq.${Math.trunc(indice)}&order=sort_order`;
    let l: any[];
    try { l = await get(ruta, await this.token()); }
    catch (e: any) { if (e?.status !== 401) throw e; l = await get(ruta, await this.token(true)); }
    return (Array.isArray(l) ? l : []).map((a) => ({ url: String(a.url ?? ''), nombre: String(a.name ?? ''), activo: a.enabled !== false })).filter((a) => a.url);
  }
  /** Reemplaza la lista de addons del perfil (sin URLs repetidas: Nuvio rechaza todo si se repite una). */
  async guardarAddons(indice: number, lista: AddonNuvio[]): Promise<void> {
    const vistos = new Set<string>();
    const unicos = lista.filter((a) => a.url && !vistos.has(a.url) && (vistos.add(a.url), true));
    await this.rpc('sync_push_addons', { p_profile_id: Math.trunc(indice), p_addons: unicos.map((a, i) => ({ url: a.url, name: a.nombre, enabled: a.activo, sort_order: i })) });
  }
  async guardarAjustes(indice: number, bloque: BloqueAjustes): Promise<void> {
    await this.rpc('sync_push_profile_settings_blob', { p_profile_id: indice, p_platform: PLATAFORMA, p_settings_json: bloque, p_origin_client_id: `aionexus-${this.clave}` });
  }
}

/** Copias de cada bloque antes de cambiarlo (para «Deshacer»). */
export class CopiasNuvio {
  private db: Database.Database;
  constructor(ruta: string) {
    this.db = abrirBase(ruta);
    this.db.exec('CREATE TABLE IF NOT EXISTS copia (id INTEGER PRIMARY KEY, cuenta TEXT NOT NULL, indice INTEGER NOT NULL, t INTEGER NOT NULL, que TEXT NOT NULL, bloque TEXT NOT NULL)');
  }
  guardar(cuenta: string, indice: number, que: string, bloque: BloqueAjustes | null) {
    this.db.prepare('INSERT INTO copia (cuenta,indice,t,que,bloque) VALUES (?,?,?,?,?)').run(cuenta, indice, Date.now(), que, JSON.stringify(bloque ?? { features: {} }));
    // Se quedan las últimas 30 por perfil.
    this.db.prepare('DELETE FROM copia WHERE cuenta=? AND indice=? AND id NOT IN (SELECT id FROM copia WHERE cuenta=? AND indice=? ORDER BY id DESC LIMIT 30)').run(cuenta, indice, cuenta, indice);
  }
  ultima(cuenta: string, indice: number): { id: number; t: number; que: string; bloque: BloqueAjustes } | null {
    const r = this.db.prepare('SELECT * FROM copia WHERE cuenta=? AND indice=? ORDER BY id DESC LIMIT 1').get(cuenta, indice) as any;
    return r ? { id: r.id, t: r.t, que: r.que, bloque: JSON.parse(r.bloque) } : null;
  }
  quitar(id: number) { this.db.prepare('DELETE FROM copia WHERE id=?').run(id); }
}

/** Empareja perfiles de AIONexus con los de Nuvio: por nombre (sin acentos ni mayúsculas); «Principal» → el 1. */
export function emparejar(locales: { id: string; nombre: string }[], nuvio: PerfilNuvio[]): Map<string, number> {
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const out = new Map<string, number>(), usados = new Set<number>();
  for (const l of locales) { const n = nuvio.find((p) => !usados.has(p.indice) && norm(p.nombre) === norm(l.nombre)); if (n) { out.set(l.id, n.indice); usados.add(n.indice); } }
  const principal = locales.find((l) => norm(l.nombre) === 'principal' && !out.has(l.id));
  const uno = nuvio.find((p) => p.indice === 1);
  if (principal && uno && !usados.has(1)) out.set(principal.id, 1);
  return out;
}
