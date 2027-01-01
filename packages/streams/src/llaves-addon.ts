/**
 * Llaves de TorBox que un addon lleva dentro de su propio enlace. Si TorBox deja de aceptarla, el addon sigue
 * anunciando versiones listas que no abren: hay que encontrarla, comprobarla y poder cambiarla sin tocar lo demás.
 */
const LLAVE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Forma = 'texto' | 'url' | 'base64' | 'base64url';

/** Un tramo del enlace como objeto, y cómo volver a escribirlo igual. */
function leerTramo(t: string): { valor: any; forma: Forma } | null {
  const json = (s: string) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : null; } catch { return null; } };
  let suelto = t; try { suelto = decodeURIComponent(t); } catch { /* tal cual */ }
  const directo = json(suelto);
  if (directo) return { valor: directo, forma: suelto === t ? 'texto' : 'url' };
  if (!/^[A-Za-z0-9+/_-]{16,}={0,2}$/.test(suelto)) return null;
  const v = json(Buffer.from(suelto, 'base64').toString('utf8'));
  return v ? { valor: v, forma: /[-_]/.test(suelto) || !/[+/=]/.test(suelto) ? 'base64url' : 'base64' } : null;
}
const escribirTramo = (texto: string, forma: Forma, original: string): string => {
  if (forma === 'texto') return texto;
  if (forma === 'url') return encodeURIComponent(texto);
  const cruda = original.includes('%') ? decodeURIComponent(original) : original;
  let s = Buffer.from(texto).toString(forma);
  if (forma === 'base64url' && cruda.length % 4 === 0 && /=$/.test(cruda)) s = s.padEnd(Math.ceil(s.length / 4) * 4, '=');
  if (forma === 'base64' && !/=$/.test(cruda)) s = s.replace(/=+$/, '');
  return original.includes('%') ? encodeURIComponent(s) : s;
};

/** Llaves de TorBox de un objeto: campos «torbox…», o la llave de un bloque cuyo servicio es TorBox. */
function deObjeto(v: any, out: Set<string>, bajoTorbox = false, nivel = 0) {
  if (!v || typeof v !== 'object' || nivel > 6) return;
  const servicio = Object.entries(v).some(([k, x]) => /^(id|name|service|debrid|debridservice|provider|store|code|c)$/i.test(k) && /^(torbox|tb)$/i.test(String(x)));
  for (const [k, x] of Object.entries(v)) {
    const suyo = bajoTorbox || servicio || /torbox/i.test(k);
    if (typeof x === 'string') { if (LLAVE.test(x.trim()) && (/torbox/i.test(k) || (suyo && /key|token|^t$/i.test(k)))) out.add(x.trim()); }
    else deObjeto(x, out, suyo, nivel + 1);
  }
}

export function llavesTorbox(url: string): string[] {
  const out = new Set<string>();
  let u: URL; try { u = new URL(url); } catch { return []; }
  for (const t of u.pathname.split('/').filter(Boolean)) {
    const l = leerTramo(t);
    if (l) { deObjeto(l.valor, out); continue; }
    let s = t; try { s = decodeURIComponent(t); } catch { /* tal cual */ }
    for (const m of s.matchAll(/torbox(?:_?(?:api)?_?(?:key|token))?=([0-9a-f-]{36})/gi)) if (LLAVE.test(m[1])) out.add(m[1]);
  }
  for (const [k, v] of u.searchParams) if (/torbox/i.test(k) && LLAVE.test(v)) out.add(v);
  return [...out];
}

/** El enlace con unos textos cambiados por otro, también dentro de sus tramos codificados. Lo que no se pueda reescribir idéntico no se toca. */
function reescribir(url: string, viejas: string[], nueva: string): string | null {
  const pone = (s: string) => viejas.reduce((x, v) => x.replaceAll(v, nueva), s);
  const [, origen, ruta, resto] = url.match(/^(https?:\/\/[^/]+)([^?#]*)(.*)$/i) ?? [];
  if (!origen) return null;
  return origen + ruta.split('/').map((t) => {
    const l = t && leerTramo(t);
    if (!l) return pone(t);
    const crudo = l.forma === 'texto' ? t : l.forma === 'url' ? decodeURIComponent(t) : Buffer.from(decodeURIComponent(t), 'base64').toString('utf8');
    // Si al volver a escribirlo sin cambios no queda idéntico, no se toca.
    return escribirTramo(crudo, l.forma, t) === t ? escribirTramo(pone(crudo), l.forma, t) : t;
  }).join('/') + pone(resto);
}

/** El mismo enlace con otra llave; null si no se puede cambiar sin alterar nada más. */
export function cambiarLlaveTorbox(url: string, nueva: string): string | null {
  const viejas = llavesTorbox(url);
  if (!viejas.length || !LLAVE.test(nueva)) return null;
  const salida = reescribir(url, viejas, nueva), quedaron = salida ? llavesTorbox(salida) : [];
  return quedaron.length && quedaron.every((k) => k === nueva) ? salida : null;
}

/** ¿El enlace lleva este dato (a la vista o dentro de un tramo codificado)? Los datos cortos no se buscan: coincidirían por azar. */
export function llevaDato(url: string, dato: string): boolean {
  if (dato.length < 16) return false;
  const plano = (t: string) => { try { return decodeURIComponent(t); } catch { return t; } };
  return url.split(/[/?#&=|]/).some((t) => { const l = leerTramo(t); return plano(t).includes(dato) || (!!l && JSON.stringify(l.valor).includes(dato)); });
}
/** El mismo enlace con un dato cambiado por otro; null si no lo lleva o no se puede cambiar del todo. */
export function cambiarDato(url: string, viejo: string, nuevo: string): string | null {
  if (!llevaDato(url, viejo) || !/^[\w.~-]{8,}$/.test(nuevo)) return null;
  const salida = reescribir(url, [viejo], nuevo);
  return salida && !llevaDato(salida, viejo) && llevaDato(salida, nuevo) ? salida : null;
}

/** true = TorBox la acepta; false = la rechaza; null = no se pudo saber (caída, límite de peticiones…). */
export async function probarTorbox(llave: string, pedir: typeof fetch = fetch): Promise<boolean | null> {
  try {
    const r = await pedir('https://api.torbox.app/v1/api/user/me', { headers: { authorization: `Bearer ${llave}` }, signal: AbortSignal.timeout(15000) });
    if (r.ok) { await r.body?.cancel(); return true; }
    if (r.status !== 401 && r.status !== 403) return null;
    const e = String(((await r.json().catch(() => null)) as any)?.error ?? '');
    return /^(AUTH_ERROR|BAD_TOKEN|NO_AUTH)$/.test(e) ? false : null;
  } catch { return null; }
}
