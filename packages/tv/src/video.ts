/** Comprobaciones con ffmpeg sobre partes ya descargadas (no abren otra conexión). */
import { spawn } from 'node:child_process';
import { setPriority } from 'node:os';
import { bajar, type Segmento } from './hls.js';

export function correr(cmd: string, args: string[], entrada: Buffer, ms = 20_000): Promise<Buffer> {
  return new Promise((ok, mal) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'ignore'] }), out: Buffer[] = [];
    if (p.pid) try { setPriority(p.pid, 10); } catch { /* sin permiso: prioridad normal */ } // nunca por delante de una reproducción
    const reloj = setTimeout(() => { p.kill('SIGKILL'); mal(new Error('sin tiempo')); }, ms);
    p.stdout.on('data', (d) => out.push(d));
    p.on('error', (e) => { clearTimeout(reloj); mal(e); });
    p.on('close', () => { clearTimeout(reloj); ok(Buffer.concat(out)); });
    p.stdin.on('error', () => {}); // ffmpeg cierra la entrada en cuanto tiene lo que necesita
    p.stdin.end(entrada);
  });
}

export type Clave = { k: string; iv: string } | 'otra' | null;
const claves = new Map<string, string>();
/** Clave AES-128 de una parte; `otra` = un cifrado que no se puede revisar aquí. */
export async function claveDe(s: Segmento, headers?: Record<string, string>): Promise<Clave> {
  if (!s.key) return null;
  const u = /URI="([^"]+)"/.exec(s.key)?.[1];
  if (!u || !s.key.includes('AES-128')) return 'otra';
  try {
    let k = claves.get(u);
    if (!k) { k = (await bajar(u, { headers, ms: 8000, limite: 1000 })).datos.toString('hex'); if (claves.size > 500) claves.clear(); claves.set(u, k); }
    return { k, iv: /IV=0x([0-9a-f]+)/i.exec(s.key)?.[1].padStart(32, '0') ?? s.n.toString(16).padStart(32, '0') };
  } catch { return 'otra'; }
}
const entradaDe = (c: Clave) => (c && c !== 'otra' ? ['-key', c.k, '-iv', c.iv, '-i', 'crypto:pipe:0'] : ['-i', 'pipe:0']);

// Revisar decodifica video: dos a la vez como mucho, por más fuentes que se revisen.
let libres = 2; const turnos: (() => void)[] = [];
async function porTurno<T>(f: () => Promise<T>): Promise<T> {
  if (libres > 0) libres--; else await new Promise<void>((r) => turnos.push(r));
  try { return await f(); } finally { const s = turnos.shift(); if (s) s(); else libres++; }
}
export type Imagen = 'bien' | 'negro' | 'fija' | 'sin-video' | 'no-se-sabe';
const LADO = 64 * 36;
/** Decide con cuadros de 64×36 en grises, uno por segundo. */
export function juzgarCuadros(raw: Buffer): Imagen {
  if (!raw.length) return 'sin-video';
  const fr: Buffer[] = [];
  for (let i = 0; i + LADO <= raw.length; i += LADO) fr.push(raw.subarray(i, i + LADO));
  if (!fr.length) return 'no-se-sabe';
  const negro = fr.every((b) => { let s = 0, q = 0; for (const x of b) { s += x; q += x * x; } const m = s / LADO; return m < 20 && Math.sqrt(Math.max(0, q / LADO - m * m)) < 6; });
  if (negro) return 'negro';
  // Avisos y cartas de ajuste: los cuadros de varios segundos son prácticamente iguales.
  const cambio = (b: Buffer) => { let s = 0; for (let i = 0; i < LADO; i++) s += Math.abs(b[i] - fr[0][i]); return s / LADO; };
  return fr.length >= 3 && fr.slice(1).every((b) => cambio(b) < 1) ? 'fija' : 'bien';
}
export async function revisarImagen(cuerpo: Buffer, clave: Clave): Promise<Imagen> {
  if (clave === 'otra') return 'no-se-sabe';
  try { return juzgarCuadros(await porTurno(() => correr('ffmpeg', ['-v', 'error', ...entradaDe(clave), '-an', '-vf', 'fps=1,scale=64:36,format=gray', '-frames:v', '6', '-f', 'rawvideo', 'pipe:1'], cuerpo))); } catch { return 'no-se-sabe'; }
}
/** Altura real del video; 0 si no se pudo leer. */
export async function alturaDe(cuerpo: Buffer, clave: Clave = null): Promise<number> {
  if (clave === 'otra') return 0;
  try { return parseInt(String(await correr('ffprobe', ['-v', 'error', ...entradaDe(clave), '-select_streams', 'v:0', '-show_entries', 'stream=height', '-of', 'csv=p=0'], cuerpo, 15_000)), 10) || 0; } catch { return 0; }
}
export async function idiomasDeAudio(cuerpo: Buffer): Promise<string[]> {
  const j = JSON.parse(String(await correr('ffprobe', ['-v', 'error', '-show_entries', 'stream=index,codec_type:stream_tags=language', '-of', 'json', 'pipe:0'], cuerpo)) || '{}');
  return (j.streams ?? []).filter((s: any) => s.codec_type === 'audio').map((s: any) => String(s.tags?.language ?? ''));
}
/** Pone la pista `i` de `n` como primera, sin recodificar. */
export const audioPrimero = (cuerpo: Buffer, i: number, n: number) => correr('ffmpeg', ['-v', 'error', '-copyts', '-i', 'pipe:0', '-map', '0:v?', '-map', `0:a:${i}`,
  ...Array.from({ length: n }, (_, x) => x).filter((x) => x !== i).flatMap((x) => ['-map', `0:a:${x}`]), '-c', 'copy', '-disposition:a:0', 'default', '-muxdelay', '0', '-muxpreload', '0', '-f', 'mpegts', 'pipe:1'], cuerpo);

/** Código de idioma en su forma corta: `spa`, `esp`, `es-MX` → `es`; `fre` → `fr`. */
export function idiomaCorto(s: string): string {
  const x = s.trim().toLowerCase(), raro = ({ esp: 'es', lat: 'es', spanish: 'es', english: 'en', french: 'fr', german: 'de', portuguese: 'pt' } as Record<string, string>)[x];
  try { return raro ?? new Intl.Locale(x).language; } catch { return ''; }
}
