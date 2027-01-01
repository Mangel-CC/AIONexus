import { lookup, type LookupAddress } from 'node:dns';
import { BlockList, isIP } from 'node:net';
import { Agent } from 'undici';

/** Direcciones que no son de internet: red local, del propio equipo, de enlace, reservadas y sus equivalentes en IPv6. */
const internas = new BlockList();
for (const [r, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) internas.addSubnet(r, n);
for (const [r, n] of [['::', 127], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) internas.addSubnet(r, n, 'ipv6');
export const ipPublica = (ip: string) => { const f = isIP(ip); return f > 0 && !internas.check(ip, f === 6 ? 'ipv6' : 'ipv4'); };

type Buscar = (host: string, o: { all: true; family?: any }, listo: (e: Error | null, d: LookupAddress[]) => void) => void;
/** Resuelve un nombre y falla si alguna de sus direcciones es interna. Se usa al conectar: la dirección revisada es la que se abre. */
export const resolverPublica = (buscar: Buscar = lookup as any) => (host: string, o: any, listo: (e: Error | null, d?: any, f?: number) => void) =>
  buscar(host, { all: true, family: o?.family }, (e, dirs) => {
    if (e) return listo(e);
    if (!dirs.length || !dirs.every((d) => ipPublica(d.address))) return listo(new Error('dirección no permitida'));
    return o?.all ? listo(null, dirs) : listo(null, dirs[0].address, dirs[0].family);
  });
const agente = new Agent({ connect: { lookup: resolverPublica() } });

/** ¿La dirección es http(s) y apunta a internet? */
export async function esPublica(url: string): Promise<boolean> {
  try {
    const u = new URL(url), h = u.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(u.protocol)) return false;
    if (isIP(h)) return ipPublica(h);
    return await new Promise((ok) => resolverPublica()(h, { all: true }, (e) => ok(!e)));
  } catch { return false; }
}
/** `fetch` que solo conecta con direcciones de internet. Las redirecciones se revisan una a una con `redirect: 'manual'`. */
export const pedirPublica: typeof fetch = async (url, init) => {
  const h = new URL(String(url)).hostname.replace(/^\[|\]$/g, '');
  if (isIP(h) && !ipPublica(h)) throw new Error('dirección no permitida');
  return fetch(url, { ...init, dispatcher: agente } as RequestInit);
};
