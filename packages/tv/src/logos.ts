/** Póster, tarjeta y fondo de un canal a partir de su logo. Portado de iptv-mx (make_logo, poster_file). */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { bajar, permitido, UA } from './hls.js';

sharp.cache(false); sharp.concurrency(1); // pocas imágenes y de vez en cuando: mejor poca memoria
// Gris claro: el blanco puro deslumbra con la habitación a oscuras. Oscuro si el logo es blanco o amarillo.
const CLARO = { r: 196, g: 200, b: 206 }, OSCURO = { r: 24, g: 28, b: 38 };
export const PIEZAS = { p: 'png', c: 'png', t: 'png', f: 'jpg' } as const;
export type Pieza = keyof typeof PIEZAS;

export async function piezasDeLogo(original: Buffer): Promise<Record<Pieza, Buffer>> {
  const { data: d, info } = await sharp(original, { limitInputPixels: 40_000_000 }).resize(640, 640, { fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info, en = (x: number, y: number) => (y * w + x) * 4;
  let opaco = true;
  for (let i = 3; i < d.length; i += 4) if (d[i] <= 200) { opaco = false; break; }
  if (opaco) { // fondo propio: si las cuatro esquinas son del mismo color, ese color se vuelve transparente
    const [a, ...o] = [en(0, 0), en(w - 1, 0), en(0, h - 1), en(w - 1, h - 1)], [r, g, b] = [d[a], d[a + 1], d[a + 2]];
    if (o.every((i) => Math.max(Math.abs(d[i] - r), Math.abs(d[i + 1] - g), Math.abs(d[i + 2] - b)) < 24)) for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 40) d[i + 3] = 0;
  }
  let x0 = w, y0 = h, x1 = -1, y1 = -1, lum = 0, n = 0;
  // Color dominante: el promedio del cuarto más saturado (por saturación, 0-255: cuántos y su suma).
  const sat = new Float64Array(256 * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = en(x, y);
    if (d[i + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (d[i + 3] > 128 && (x + y) % 5 === 0) { const [r, g, b] = [d[i], d[i + 1], d[i + 2]]; lum += 0.299 * r + 0.587 * g + 0.114 * b; n++; const k = (Math.max(r, g, b) - Math.min(r, g, b)) * 4; sat[k]++; sat[k + 1] += r; sat[k + 2] += g; sat[k + 3] += b; }
  }
  if (x1 < 0 || !n) throw new Error('logo vacío');
  lum /= n;
  const caja = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }, crudo = { raw: { width: w, height: h, channels: 4 as const } };
  const logo = await sharp(d, crudo).extract(caja).png().toBuffer(), fondo = lum > 175 ? OSCURO : CLARO;
  const sobre = async (W: number, H: number, aw: number, ah: number) => sharp({ create: { width: W, height: H, channels: 3, background: fondo } })
    .composite([{ input: await sharp(logo).resize(aw, ah, { fit: 'inside' }).toBuffer(), gravity: 'centre' }]).png().toBuffer();
  if (lum < 120) for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 40) for (let k = 0; k < 3; k++) d[i + k] = 255 - d[i + k]; // grises oscuros a claros para el fondo oscuro de la ficha
  const suma = [0, 0, 0, 0];
  for (let k = 255; k >= 0 && suma[0] < Math.max(1, n / 4); k--) for (let i = 0; i < 4; i++) suma[i] += sat[k * 4 + i];
  const dom = suma.slice(1).map((v) => Math.round((v / suma[0]) * 0.45));
  const deg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><defs><linearGradient id="g"><stop offset="0" stop-color="rgb(${dom})"/><stop offset=".4" stop-color="rgb(${dom})" stop-opacity=".44"/><stop offset=".86" stop-color="rgb(${dom})" stop-opacity="0"/></linearGradient></defs><rect width="1280" height="720" fill="rgb(12,14,20)"/><rect width="1280" height="720" fill="url(#g)"/></svg>`);
  return { p: await sobre(400, 600, 320, 240), c: await sobre(400, 400, 312, 312), t: await sharp(d, crudo).extract(caja).resize(600, 220, { fit: 'inside' }).png().toBuffer(), f: await sharp(deg).jpeg({ quality: 85 }).toBuffer() };
}
const TOPE = 8_000_000;
/** Otra forma de bajar una imagen cuando el sitio rechaza la conexión directa. */
export type OtraSalida = (url: string, init?: RequestInit) => Promise<Response>;
async function imagen(u: string, otra?: OtraSalida): Promise<Buffer> {
  try { return (await bajar(u, { ms: 20_000, limite: TOPE })).datos; }
  catch (e) {
    if (!otra || !(await permitido(u))) throw e;
    const r = await otra(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok || Number(r.headers.get('content-length')) > TOPE) { await r.body?.cancel(); throw e; }
    const b = Buffer.from(await r.arrayBuffer()); if (b.length > TOPE) throw e; return b;
  }
}
/** Prueba los logos en orden; true si se guardaron las piezas `<nombre>-<pieza>`. */
export async function guardarLogo(dir: string, nombre: string, urls: string[], otra?: OtraSalida): Promise<boolean> {
  for (const u of urls) try {
    const x = await piezasDeLogo(await imagen(u, otra));
    await mkdir(dir, { recursive: true });
    for (const k of ['c', 't', 'f', 'p'] as const) await writeFile(join(dir, `${nombre}-${k}.${PIEZAS[k]}`), x[k]);
    return true;
  } catch { /* el siguiente */ }
  return false;
}
/** Portada 16:9 con hasta seis logos (los de fondo oscuro), centrados por fila. */
export async function portadaDe(logos: Buffer[]): Promise<Buffer> {
  const W = 960, H = 540, n = logos.length, cols = n > 4 ? 3 : Math.min(n, 2), filas = Math.ceil(n / cols), cw = W / cols, ch = H / filas;
  const capas = await Promise.all(logos.map(async (l, i) => {
    const { data, info } = await sharp(l).resize(Math.round(cw * 0.7), Math.round(ch * 0.55), { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
    const f = Math.floor(i / cols), enFila = Math.min(cols, n - f * cols), x0 = (W - enFila * cw) / 2 + (i % cols) * cw;
    return { input: data, left: Math.round(x0 + (cw - info.width) / 2), top: Math.round(f * ch + (ch - info.height) / 2) };
  }));
  return sharp({ create: { width: W, height: H, channels: 3, background: OSCURO } }).composite(capas).jpeg({ quality: 88 }).toBuffer();
}
