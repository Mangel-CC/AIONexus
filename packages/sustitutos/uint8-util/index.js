// Conversiones entre bytes y texto sobre Buffer de Node.
import { webcrypto } from 'node:crypto';

const ver = (b) => Buffer.from(b.buffer, b.byteOffset, b.byteLength);
const bytes = (b) => new Uint8Array(b);
export const arr2hex = (b) => ver(b).toString('hex');
export const hex2arr = (s) => bytes(Buffer.from(s, 'hex'));
export const text2arr = (s) => bytes(Buffer.from(s, 'utf8'));
export const arr2text = (b, codificacion = 'utf-8') => new TextDecoder(codificacion).decode(b);
export const arr2base = (b) => ver(b).toString('base64');
export const base2arr = (s) => bytes(Buffer.from(s, 'base64'));
export const bin2hex = (s) => Buffer.from(s, 'latin1').toString('hex');
export const hex2bin = (s) => Buffer.from(s, 'hex').toString('latin1');
export const randomBytes = (n) => webcrypto.getRandomValues(new Uint8Array(n));
export const equal = (a, b) => a.length === b.length && ver(a).equals(ver(b));
export const compare = (a, b) => Buffer.compare(ver(a), ver(b));
export const concat = (partes, total = partes.reduce((n, p) => n + p.length, 0)) => {
  const r = new Uint8Array(total);
  let en = 0;
  for (const p of partes) { r.set(p, en); en += p.length; }
  return r;
};
export async function hash(datos, formato, algoritmo = 'sha-1') {
  const r = new Uint8Array(await webcrypto.subtle.digest(algoritmo, typeof datos === 'string' ? text2arr(datos) : datos));
  return formato === 'hex' ? arr2hex(r) : formato === 'base64' ? arr2base(r) : r;
}
