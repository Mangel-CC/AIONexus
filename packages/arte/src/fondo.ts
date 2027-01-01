// Adaptación del diseño pill del fork de PostersPlus de Mangel-CC (AGPL-3.0).
import sharp from 'sharp';

export const limite = { limitInputPixels: 16_000_000 };
const piso = Math.floor;

// Las cuatro semillas corresponden al muestreo fijo de la banda 60 × 18 del original.
function dominante(px: Buffer) {
  let centros = [291, 551, 916, 686].map((i) => [...px.subarray(i * 3, i * 3 + 3)]);
  let cuenta: number[] = [];
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const sumas = centros.map(() => [0, 0, 0]);
    cuenta = centros.map(() => 0);
    for (let i = 0; i < px.length; i += 3) {
      const dist = centros.map(([r, g, b]) => (px[i] - r) ** 2 + (px[i + 1] - g) ** 2 + (px[i + 2] - b) ** 2);
      const j = dist.indexOf(Math.min(...dist));
      cuenta[j]++;
      for (let k = 0; k < 3; k++) sumas[j][k] += px[i + k];
    }
    centros = sumas.map((s, j) => (cuenta[j] ? s.map((x) => x / cuenta[j]) : centros[j]));
  }
  const rgb = centros[cuenta.indexOf(Math.max(...cuenta))].map(piso);
  const v = Math.max(...rgb);
  return v < 76.5 && Math.min(...rgb) >= v * 0.55 ? [27, 27, 28] : rgb;
}

export function color(rgb: number[], top: boolean) {
  const max = Math.max(...rgb),
    min = Math.min(...rgb);
  if (top && rgb.join() !== '27,27,28') {
    const valor = max > 127.5 ? max * 0.82 : max + 35.7;
    const sat = (max - min) / max;
    const s = max > 127.5 ? Math.min(1, sat * 1.25 + 0.05) : sat;
    rgb = rgb.map((x) => piso(valor * (1 - (s * (max - x)) / (max - min || 1))));
  }
  return {
    fondo: 'rgb(' + rgb.join() + ')',
    tinta: rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 < 127.5 ? '#fff' : '#161618',
  };
}

export async function fondo(base: Buffer, w: number, h: number) {
  const datos = await sharp(base, limite)
    .resize(w, h, { fit: 'fill' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer();
  const imagen = sharp(datos, { raw: { width: w, height: h, channels: 3 } });
  const [blur, banda] = await Promise.all([
    imagen
      .clone()
      .blur(Math.max(4, piso(h * 0.022)))
      .raw()
      .toBuffer(),
    imagen
      .clone()
      .extract({ left: 0, top: 0, width: w, height: piso(h * 0.22) })
      .resize(60, 18, { fit: 'fill' })
      .raw()
      .toBuffer(),
  ]);
  const inicio = piso(h * 0.82) * w * 3;
  const tinte = [0, 0, 0];
  for (let i = inicio; i < blur.length; i++) tinte[i % 3] += blur[i];
  const tono = tinte.map((v) => piso((v * 0.6) / (blur.length - inicio)));
  const d = piso(h * 0.54),
    a = piso(h * 0.58),
    b = piso(h * 0.8);
  for (let y = d; y < h; y++) {
    const f = piso(255 * Math.min(1, Math.max(0, (y - a) / (b - a - 1))) ** 1.4) / 255;
    const t = piso(255 * 0.93 * ((y - d) / (h - d - 1)) ** 1.2) / 255;
    for (let i = y * w * 3; i < (y + 1) * w * 3; i++) {
      datos[i] = Math.round(Math.round(datos[i] * (1 - f) + blur[i] * f) * (1 - t) + tono[i % 3] * t);
    }
  }
  return { datos, acento: dominante(banda) };
}
