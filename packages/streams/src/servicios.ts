/**
 * Servicios de descarga (debrid) que usan los addons integrados. Los datos de cada uno salen del núcleo; aquí se
 * eligen los que algún addon integrado admite y se guarda cada uno como credencial cifrada (`servicio:<id>`).
 * TorBox conserva su credencial de siempre (`torbox`): también la usan las extensiones y el reproductor.
 */
import { constants } from '@aiostreams/core';
import { cambiarDato, cambiarLlaveTorbox, llavesTorbox, llevaDato, probarTorbox } from './llaves-addon.js';

export interface CampoServicio { id: string; nombre: string; secreto: boolean }
export interface Servicio { id: string; nombre: string; campos: CampoServicio[]; /** Página donde se obtiene la llave. */ ayuda?: string; comprobable: boolean }
export type DatosServicio = Record<string, string>;

const USADOS = ['torbox', 'realdebrid', 'alldebrid', 'premiumize', 'debridlink', 'offcloud', 'easydebrid', 'debrider', 'putio', 'pikpak', 'torrin'];
const CAMPOS: Record<string, string> = { apiKey: 'Llave de API', email: 'Correo', password: 'Contraseña', clientId: 'ID de cliente', token: 'Token' };

type Prueba = (d: DatosServicio, pedir: typeof fetch) => Promise<boolean | null>;
/** Pide la cuenta del servicio: solo un rechazo explícito de la llave cuenta como «no la acepta». */
const conLlave = (url: string, campo: string, rechazo: (codigo: number, cuerpo: any) => boolean, acepta: (cuerpo: any) => boolean): Prueba => async (d, pedir) => {
  const r = await pedir(url, { headers: { authorization: `Bearer ${d[campo]}` }, redirect: 'manual', signal: AbortSignal.timeout(15000) });
  const c = await r.json().catch(() => null) as any;
  return rechazo(r.status, c) ? false : r.ok && c && acepta(c) ? true : null;
};
const PRUEBAS: Record<string, Prueba> = {
  torbox: (d, pedir) => probarTorbox(d.apiKey, pedir),
  realdebrid: conLlave('https://api.real-debrid.com/rest/1.0/user', 'apiKey', (s, c) => s === 401 && c?.error_code === 8, (c) => c.id != null),
  alldebrid: conLlave('https://api.alldebrid.com/v4/user', 'apiKey', (_s, c) => /^AUTH_(BAD_APIKEY|MISSING_APIKEY)$/.test(c?.error?.code ?? ''), (c) => c.status === 'success'),
  premiumize: conLlave('https://www.premiumize.me/api/account/info', 'apiKey', (_s, c) => c?.code === 'authentication_failed', (c) => c.status === 'success'),
  debridlink: conLlave('https://debrid-link.com/api/v2/account/infos', 'apiKey', (s, c) => s === 401 && c?.error === 'badToken', (c) => c.success === true),
  putio: conLlave('https://api.put.io/v2/account/info', 'token', (s, c) => s === 401 && c?.error_type === 'Unauthorized', (c) => c.status === 'OK'),
  debrider: conLlave('https://debrider.app/api/v1/account', 'apiKey', (s, c) => s === 401 && /invalid token/i.test(c?.message ?? ''), () => true),
};

export const SERVICIOS: Servicio[] = USADOS.map((id) => {
  const d = (constants.SERVICE_DETAILS as Record<string, any>)[id];
  const campos = (d.credentials as any[]).filter((c) => c.type !== 'alert');
  return {
    id, nombre: d.name, comprobable: id in PRUEBAS,
    campos: campos.map((c) => ({ id: c.id, nombre: CAMPOS[c.id] ?? c.name, secreto: c.id !== 'email' })),
    ayuda: campos.map((c) => String(c.description ?? '').match(/\((https:\/\/[^)\s]+)\)/)?.[1]).find(Boolean),
  };
});
export const servicioDe = (id?: string) => SERVICIOS.find((s) => s.id === id);
/** Credencial donde se guarda un servicio y su contenido. */
export const claveServicio = (id: string) => (id === 'torbox' ? 'torbox' : `servicio:${id}`);
export const escribirServicio = (id: string, d: DatosServicio) => (id === 'torbox' ? d.apiKey : JSON.stringify(d));
/** Datos de un servicio, o null si falta alguno (un servicio incompleto haría fallar toda la búsqueda). */
export function leerServicio(id: string, valor?: string | null): DatosServicio | null {
  const s = servicioDe(id);
  if (!s || !valor?.trim()) return null;
  let v: any; if (id === 'torbox') v = { apiKey: valor.trim() }; else try { v = JSON.parse(valor); } catch { return null; }
  const d = Object.fromEntries(s.campos.map((c) => [c.id, String(v?.[c.id] ?? '').trim()]));
  return Object.values(d).every(Boolean) ? d : null;
}
/** Los que tienen todos sus datos, en la forma que pide el núcleo. TorBox va primero. */
export function serviciosDe(cred: object): { id: string; enabled: true; credentials: DatosServicio }[] {
  return SERVICIOS.flatMap((s) => { const d = leerServicio(s.id, (cred as Record<string, string | undefined>)[claveServicio(s.id)]); return d ? [{ id: s.id, enabled: true as const, credentials: d }] : []; });
}
/** Dato del servicio que los addons llevan en su enlace. */
const llavePrincipal = (d: DatosServicio) => d.apiKey ?? d.token;
/** Servicio cuya llave lleva un enlace de addon, o null. */
export function servicioEnEnlace(url: string, cred: object): Servicio | null {
  if (llavesTorbox(url).length) return servicioDe('torbox')!;
  const x = serviciosDe(cred).find((s) => { const k = llavePrincipal(s.credentials); return !!k && llevaDato(url, k); });
  return x ? servicioDe(x.id)! : null;
}
/** El enlace con la llave nueva del servicio; null si no la lleva o no se puede cambiar sin tocar lo demás. */
export function enlaceConServicio(url: string, id: string, nuevo: DatosServicio, viejo?: DatosServicio | null): string | null {
  const n = llavePrincipal(nuevo), v = viejo && llavePrincipal(viejo);
  return !n ? null : id === 'torbox' ? cambiarLlaveTorbox(url, n) : v ? cambiarDato(url, v, n) : null;
}
/** true = lo acepta; false = lo rechaza; null = no se pudo saber (o no hay forma de comprobarlo). */
export async function probarServicio(id: string, d: DatosServicio, pedir: typeof fetch = fetch): Promise<boolean | null> {
  try { return (await PRUEBAS[id]?.(d, pedir)) ?? null; } catch { return null; }
}
/** Valor borrado («<redacted>») o cifrado por el servidor de origen: no sirve fuera de él. */
const ilegible = (v: string) => {
  if (/^<.*>$/.test(v)) return true;
  if (!v.startsWith('eyJ')) return false;
  try { const j = JSON.parse(Buffer.from(v, 'base64').toString('utf8')); return ['aioEncrypt', 'a'].includes(j?.type || j?.t); } catch { return false; }
};
/** Servicios activos y completos de una configuración de AIOStreams (los cifrados por su servidor no se pueden leer). */
export function serviciosImportados(cfg: any): { id: string; nombre: string; datos: DatosServicio }[] {
  return (Array.isArray(cfg?.services) ? cfg.services : []).flatMap((x: any) => {
    const s = servicioDe(x?.id), d = s && x.enabled && leerServicio(s.id, escribirServicio(s.id, x.credentials ?? {}));
    return s && d && !Object.values(d as DatosServicio).some(ilegible) ? [{ id: s.id, nombre: s.nombre, datos: d }] : [];
  });
}
