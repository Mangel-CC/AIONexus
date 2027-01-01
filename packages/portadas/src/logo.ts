import { createCanvas, type Canvas, type Image } from '@napi-rs/canvas';

type Zona = { logoScale: number; logoX: number; logoY: number; logoAngle: number };
const lineal = Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const luz = (d: Uint8ClampedArray, i: number) => 0.2126 * lineal[d[i]] + 0.7152 * lineal[d[i + 1]] + 0.0722 * lineal[d[i + 2]];
const contraste = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const entre01 = (n: number) => Math.min(1, Math.max(0, n));
/** Cuánto se puede recolorear un píxel: todo si es gris o casi negro, nada si tiene color. */
const neutro = (d: Uint8ClampedArray, i: number, l: number) => {
  const croma = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
  return Math.max(entre01((90 - croma) / 60), entre01((0.05 - l) / 0.03));
};

/**
 * Pasa a blanco (o a negro) las partes neutras del logo que no se distinguen del fondo que queda detrás; los colores no cambian.
 * No toca los que llevan su propio fondo ni los que mezclan blanco y negro.
 */
export function contrastarLogo(fondo: Canvas, logo: Image, z: Zona): Image | Canvas {
  const w = Math.min(400, logo.width), h = Math.max(1, Math.round(w * logo.height / logo.width));
  if (!(z.logoScale > 0) || h > 2000) return logo;
  const mini = createCanvas(w, h).getContext('2d');
  mini.drawImage(logo, 0, 0, w, h);
  const m = mini.getImageData(0, 0, w, h).data;
  // El fondo, visto desde el logo: misma posición, tamaño y giro.
  const detras = createCanvas(w, h).getContext('2d'), k = w / (fondo.width * z.logoScale);
  detras.translate(w / 2, h / 2);
  detras.scale(k, k);
  detras.rotate(-z.logoAngle * Math.PI / 180);
  detras.drawImage(fondo, -fondo.width * z.logoX, -fondo.height * z.logoY);
  const f = detras.getImageData(0, 0, w, h).data;

  let peso = 0, tono = 0, base = 0, claros = 0, oscuros = 0, lleno = 0, x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let i = 0; i < m.length; i += 4) {
    const a = m[i + 3] / 255;
    if (a < 0.5) continue;
    const x = (i / 4) % w, y = Math.floor(i / 4 / w);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    lleno++;
    const l = luz(m, i), p = a * neutro(m, i, l);
    peso += p; tono += p * l; base += p * luz(f, i);
    if (l > 0.5) claros += p; else if (l < 0.18) oscuros += p;
  }
  if (!lleno || peso < lleno * 0.05) return logo;
  if (lleno > (x1 - x0 + 1) * (y1 - y0 + 1) * 0.75) return logo;                  // trae su propio fondo
  if (Math.min(claros, oscuros) > peso * 0.1) return logo;                        // ya combina claro y oscuro
  const actual = tono / peso, atras = base / peso, meta = actual < 0.4 ? 1 : 0;
  if (contraste(actual, atras) >= 3 || contraste(meta, atras) <= contraste(actual, atras)) return logo;

  const lienzo = createCanvas(logo.width, logo.height), ctx = lienzo.getContext('2d');
  ctx.drawImage(logo, 0, 0);
  const todo = ctx.getImageData(0, 0, logo.width, logo.height), d = todo.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const p = neutro(d, i, luz(d, i));
    for (let c = 0; c < 3; c++) d[i + c] += (meta * 255 - d[i + c]) * p;
  }
  ctx.putImageData(todo, 0, 0);
  return lienzo;
}
