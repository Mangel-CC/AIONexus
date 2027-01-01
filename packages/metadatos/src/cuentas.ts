/**
 * Cuentas personales por perfil (Trakt, Simkl, AniList, MyAnimeList y MDBList). Trakt se conecta con un código en pantalla
 * (flujo de dispositivo: se escribe en trakt.tv/activate), así no hace falta registrar otra dirección
 * de retorno en la aplicación. El token queda en la base del motor de fichas (oauth_tokens), que
 * ya sabe renovarlo; en el perfil solo se guarda su id.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const base = require.resolve('@vendor/aiometadata/package.json').replace(/package\.json$/, '');
const db = () => require(base + 'addon/lib/database.js');

const TRAKT = 'https://api.trakt.tv';
const cabecerasTrakt = (token?: string) => ({
  'content-type': 'application/json', 'trakt-api-version': '2', 'trakt-api-key': process.env.TRAKT_CLIENT_ID ?? '',
  'user-agent': 'AIONexus/1.0', ...(token ? { authorization: `Bearer ${token}` } : {}),
});

export const traktDisponible = () => !!(process.env.TRAKT_CLIENT_ID && process.env.TRAKT_CLIENT_SECRET);

/** Código de dispositivo (Trakt, Simkl): se muestra `codigo` y se abre `url`. */
export interface CodigoDispositivo { deviceCode: string; codigo: string; url: string; vence: number; cada: number }
export type CodigoTrakt = CodigoDispositivo;

/** Pide un código para escribir en trakt.tv/activate. */
export async function traktPedirCodigo(): Promise<CodigoTrakt> {
  const r = await fetch(`${TRAKT}/oauth/device/code`, { method: 'POST', headers: cabecerasTrakt(), body: JSON.stringify({ client_id: process.env.TRAKT_CLIENT_ID }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Trakt respondió ${r.status}`);
  const d: any = await r.json();
  return { deviceCode: d.device_code, codigo: d.user_code, url: d.verification_url, vence: Date.now() + d.expires_in * 1000, cada: Math.max(5, d.interval ?? 5) };
}

export type EstadoDispositivo = { estado: 'esperando' | 'lento' | 'rechazado' | 'vencido' | 'error' } | { estado: 'listo'; usuario: string; tokenId: string };
export type EstadoTrakt = EstadoDispositivo;

/** Revisa si ya se autorizó el código; si sí, guarda el token para el perfil. */
export async function traktSondear(perfilId: string, deviceCode: string): Promise<EstadoTrakt> {
  const r = await fetch(`${TRAKT}/oauth/device/token`, {
    method: 'POST', headers: cabecerasTrakt(), signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ code: deviceCode, client_id: process.env.TRAKT_CLIENT_ID, client_secret: process.env.TRAKT_CLIENT_SECRET }),
  });
  if (r.status === 400) return { estado: 'esperando' };
  if (r.status === 429) return { estado: 'lento' };
  if (r.status === 418) return { estado: 'rechazado' };
  if (r.status === 410 || r.status === 404) return { estado: 'vencido' };
  if (!r.ok) return { estado: 'error' };
  const t: any = await r.json();
  const u = await fetch(`${TRAKT}/users/settings`, { headers: cabecerasTrakt(t.access_token), signal: AbortSignal.timeout(15000) });
  const usuario = u.ok ? String(((await u.json()) as any)?.user?.username ?? '') : '';
  const tokenId = `aionexus-trakt-${perfilId}`;
  const expira = ((t.created_at ?? Math.floor(Date.now() / 1000)) + (t.expires_in ?? 86400)) * 1000;
  const ok = await db().saveOAuthToken(tokenId, 'trakt', usuario || perfilId, t.access_token, t.refresh_token, expira, t.scope ?? '');
  if (!ok) return { estado: 'error' };
  return { estado: 'listo', usuario, tokenId };
}

/** Desconecta: revoca el token en Trakt (si se puede) y lo borra de la base. */
export async function traktDesconectar(tokenId: string): Promise<void> {
  const fila = await db().getOAuthToken(tokenId).catch(() => null);
  if (fila?.access_token) {
    await fetch(`${TRAKT}/oauth/revoke`, { method: 'POST', headers: cabecerasTrakt(), signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ token: fila.access_token, client_id: process.env.TRAKT_CLIENT_ID, client_secret: process.env.TRAKT_CLIENT_SECRET }) }).catch(() => {});
  }
  await db().deleteOAuthToken(tokenId).catch(() => {});
}

// ---------- Simkl (AUTH V2, flujo de dispositivo RFC 8628; client_secret si la aplicación es de servidor) ----------
const SIMKL = 'https://api.simkl.com';
const simklId = () => process.env.SIMKL_V2_CLIENT_ID ?? '';
export const simklDisponible = () => !!simklId();
async function simklForm(ruta: string, form: Record<string, string>): Promise<{ status: number; data: any }> {
  const r = await fetch(`${SIMKL}${ruta}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', 'user-agent': 'AIONexus/1.0' },
    body: new URLSearchParams({ ...form, ...(process.env.SIMKL_V2_CLIENT_SECRET && ruta !== '/oauth2/device' ? { client_secret: process.env.SIMKL_V2_CLIENT_SECRET } : {}) }), signal: AbortSignal.timeout(15000) });
  return { status: r.status, data: await r.json().catch(() => null) };
}
/** Pide un código; `url` ya lleva el código puesto (verification_uri_complete). */
export async function simklPedirCodigo(): Promise<CodigoDispositivo> {
  const { status, data: d } = await simklForm('/oauth2/device', { client_id: simklId(), scope: 'media:read' });
  if (status !== 200 || !d?.device_code) throw new Error(`Simkl respondió ${status}`);
  return { deviceCode: d.device_code, codigo: d.user_code, url: d.verification_uri_complete || d.verification_uri, vence: Date.now() + d.expires_in * 1000, cada: Math.max(5, d.interval ?? 5) };
}
export async function simklSondear(perfilId: string, deviceCode: string): Promise<EstadoDispositivo> {
  const { status, data: t } = await simklForm('/oauth2/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: deviceCode, client_id: simklId() });
  if (status !== 200 || !t?.access_token) {
    const e = String(t?.error ?? '');
    if (e === 'authorization_pending') return { estado: 'esperando' };
    if (e === 'slow_down' || status === 429) return { estado: 'lento' };
    if (e === 'access_denied') return { estado: 'rechazado' };
    if (e === 'expired_token' || e === 'invalid_grant') return { estado: 'vencido' };
    return { estado: 'error' };
  }
  const u = await fetch(`${SIMKL}/users/settings`, { headers: { authorization: `Bearer ${t.access_token}`, 'simkl-api-key': simklId(), 'user-agent': 'AIONexus/1.0' }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  const ud: any = u?.ok ? await u.json().catch(() => null) : null;
  const usuario = String(ud?.user?.name ?? ud?.account?.name ?? ud?.user?.username ?? '');
  const tokenId = `aionexus-simkl-${perfilId}`;
  const ok = await db().saveOAuthToken(tokenId, 'simkl', usuario || perfilId, t.access_token, t.refresh_token ?? null, Date.now() + (t.expires_in ?? 604800) * 1000, t.scope ?? 'media:read');
  if (!ok) return { estado: 'error' };
  return { estado: 'listo', usuario, tokenId };
}
export async function simklDesconectar(tokenId: string): Promise<void> {
  const fila = await db().getOAuthToken(tokenId).catch(() => null);
  if (fila?.access_token) await simklForm('/oauth2/revoke', { client_id: simklId(), token: fila.access_token }).catch(() => {});
  await db().deleteOAuthToken(tokenId).catch(() => {});
}

// ---------- AniList (permiso implícito: AniList muestra un código en su página y se pega en el panel) ----------
const anilistId = () => process.env.ANILIST_CLIENT_ID ?? '';
export const anilistDisponible = () => !!anilistId();
export const anilistUrl = () => `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(anilistId())}&response_type=token`;
/** Comprueba el código pegado (una consulta a AniList) y lo guarda. null si no sirve. */
export async function anilistGuardar(perfilId: string, token: string): Promise<{ usuario: string; tokenId: string } | null> {
  // El código es un JWT de AniList: sub = id de la cuenta, exp = vencimiento. Si no tiene esa forma, no sirve.
  let jwt: any = null;
  try { jwt = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')); } catch { /* no es JWT */ }
  if (!jwt?.sub || (jwt.exp && jwt.exp * 1000 < Date.now())) return null;
  // Se confirma con AniList (nombre de la cuenta). AniList limita las peticiones por IP (429): se espera lo que
  // pide (máx. 8 s) y se reintenta una vez; si sigue saturado se acepta el código por su contenido.
  let usuario: string | null = null;
  for (let i = 0; i < 2 && !usuario; i++) {
    const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${token}`, 'user-agent': 'AIONexus/1.0' },
      body: JSON.stringify({ query: '{ Viewer { id name } }' }), signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (r?.status === 401 || r?.status === 400) return null;   // código rechazado de verdad
    const d: any = r?.ok ? await r.json().catch(() => null) : null;
    usuario = d?.data?.Viewer?.name ?? null;
    if (!usuario && r?.status === 429 && i === 0) await new Promise((ok) => setTimeout(ok, Math.min(8, Number(r.headers.get('retry-after')) || 5) * 1000));
    else if (!usuario) break;
  }
  usuario ??= `cuenta ${jwt.sub}`;
  const tokenId = `aionexus-anilist-${perfilId}`;
  // Los códigos de AniList duran un año y no se renuevan: al vencer hay que volver a conectar.
  const ok = await db().saveOAuthToken(tokenId, 'anilist', String(usuario), token, '', (jwt.exp ? jwt.exp * 1000 : Date.now() + 365 * 86400e3), '');
  return ok ? { usuario: String(usuario), tokenId } : null;
}

// ---------- MyAnimeList (OAuth con PKCE; MAL vuelve a /panel/cuentas/mal) ----------
const malLib = () => require(base + 'addon/lib/malTracker.js');
export const malDisponible = () => !!(process.env.MAL_CLIENT_ID && process.env.MAL_CLIENT_SECRET);
export const malRetorno = () => `${String(process.env.BASE_URL ?? '').replace(/\/+$/, '')}/panel/cuentas/mal`;
export function malIniciar(state: string): { url: string; verifier: string } {
  const verifier: string = malLib().generateCodeVerifier();
  return { url: malLib().getAuthorizationUrl(malRetorno(), state, verifier), verifier };
}
export async function malTerminar(perfilId: string, code: string, verifier: string): Promise<{ usuario: string; tokenId: string } | null> {
  const t = await malLib().exchangeCodeForTokens(code, malRetorno(), verifier);
  if (!t?.access_token) return null;
  const u = await malLib().getAuthenticatedUser(t.access_token).catch(() => null);
  const tokenId = `aionexus-mal-${perfilId}`;
  const ok = await db().saveOAuthToken(tokenId, 'mal', String(u?.username ?? perfilId), t.access_token, t.refresh_token, t.expires_at, '');
  return ok ? { usuario: String(u?.username ?? ''), tokenId } : null;
}
/** Borra el token guardado (AniList y MAL no tienen forma de revocarlo desde aquí). */
export async function olvidarToken(tokenId: string): Promise<void> { await db().deleteOAuthToken(tokenId).catch(() => {}); }

/** Comprueba una llave de MDBList (una sola consulta) y devuelve el usuario. null si no sirve. */
export async function mdblistUsuario(llave: string): Promise<string | null> {
  const r = await fetch(`https://api.mdblist.com/user?apikey=${encodeURIComponent(llave)}`, { headers: { 'user-agent': 'AIONexus/1.0' }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r?.ok) return null;
  const d: any = await r.json().catch(() => null);
  return d ? String(d.username ?? d.user?.username ?? d.name ?? 'conectado') : null;
}
