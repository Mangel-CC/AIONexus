/** Peticiones que nacen en este mismo servidor. */
import type { FastifyRequest } from 'fastify';

const REENVIO = ['x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded', 'via', 'cf-connecting-ip'];
/** Viene del propio equipo y no la reenvió un proxy que también corre en él. */
export const directa = (req: Pick<FastifyRequest, 'ip' | 'headers'>) =>
  /^(127\.|::1$|::ffff:127\.)/.test(req.ip) && !REENVIO.some((h) => req.headers[h] !== undefined);

/** Origen para contar los intentos de entrada: detrás de un proxy de la red propia, la última dirección que anotó. */
export function origen(req: Pick<FastifyRequest, 'ip' | 'headers'>): string {
  if (!/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd]|::ffff:(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/i.test(req.ip)) return req.ip;
  return String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim().slice(0, 64) || req.ip;
}

/** Formularios enviados desde otra página. Los programas que no son navegadores no mandan estas cabeceras. */
export function ajena(req: Pick<FastifyRequest, 'headers'>, baseUrl: string): boolean {
  const sitio = req.headers['sec-fetch-site'], origenWeb = req.headers.origin;
  if (sitio !== undefined) return sitio !== 'same-origin' && sitio !== 'none';
  if (origenWeb === undefined) return false;
  try { const h = new URL(String(origenWeb)).host; return h !== req.headers.host && h !== new URL(baseUrl).host; } catch { return true; }
}
