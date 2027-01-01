// Diseño de Mangel-CC sobre PostersPlus (AGPL-3.0). Véase README.md.
import { createRequire } from 'node:module';
import { createCanvas, GlobalFonts, loadImage, type SKRSContext2D as Lienzo } from '@napi-rs/canvas';
import sharp from 'sharp';
import { color, fondo, limite } from './fondo.js';

const resolver = createRequire(import.meta.url).resolve;
for (const nombre of ['Inter', 'Arimo']) {
  const ruta = '@expo-google-fonts/' + nombre.toLowerCase() + '/700Bold/' + nombre + '_700Bold.ttf';
  if (!GlobalFonts.registerFromPath(resolver(ruta), 'Nexus' + nombre)) throw Error('Falta la fuente ' + nombre);
}

export type Latino = 'audio' | 'subs';
export interface Insignias {
  lat?: Latino;
  codigo?: string;
  ver?: boolean;
  dub?: { s: number; e: number; nuevo: boolean };
  tokens?: string[];
}
export interface Diseno extends Insignias {
  titulo?: string;
  logo?: Buffer;
  etiqueta?: string;
  premio?: string;
  puesto?: number;
  ancho?: number;
}

const gris = '#b2b5bd';
const entero = Math.floor;
function fuente(c: Lienzo, px: number, arimo = false) {
  c.font = 'bold ' + entero(px) + 'px Nexus' + (arimo ? 'Arimo' : 'Inter');
}
function ancho(c: Lienzo, s: string) {
  return c.measureText(s).width;
}
function texto(c: Lienzo, s: string, x: number, y: number, tinta = gris, max?: number) {
  const m = c.measureText(s);
  c.fillStyle = tinta;
  c.textAlign = 'center';
  c.fillText(s, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, max ?? m.width + 1);
}
function caja(c: Lienzo, x: number, y: number, w: number, h: number, r: number | number[], tinta: string) {
  c.fillStyle = tinta;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

function insignia(c: Lienzo, lat: Latino, ver: boolean, size: number, codigo = 'LAT') {
  fuente(c, size);
  const w = ancho(c, codigo) + 2,
    h = entero(size * 1.15);
  const esc = entero(h * 0.92),
    gap = entero(size * 0.2);
  return {
    w: w + (ver ? gap + esc * 0.8 : 0),
    h,
    pintar(x: number, y: number) {
      fuente(c, size);
      texto(c, codigo, x + w / 2, y - h / 2 + size * 0.365);
      fuente(c, Math.max(6, size * 0.36));
      texto(c, lat === 'audio' ? 'A U D I O' : 'S U B S', x + w / 2, y + h / 2 - size * 0.13, gris, w);
      if (!ver) return;
      c.save();
      c.translate(x + w + gap, y - esc / 2);
      c.scale(esc, esc);
      c.fillStyle = gris;
      c.beginPath();
      c.moveTo(0.4, 0);
      c.quadraticCurveTo(0.55, 0.14, 0.8, 0.16);
      c.lineTo(0.8, 0.55);
      c.quadraticCurveTo(0.8, 0.85, 0.4, 1);
      c.quadraticCurveTo(0, 0.85, 0, 0.55);
      c.lineTo(0, 0.16);
      c.quadraticCurveTo(0.25, 0.14, 0.4, 0);
      c.fill();
      c.globalCompositeOperation = 'destination-out';
      c.lineWidth = 0.105;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(0.25, 0.5);
      c.lineTo(0.35, 0.6);
      c.lineTo(0.55, 0.4);
      c.stroke();
      c.restore();
    },
  };
}

export function pie(tokens: string[]) {
  const hay = (t: string) => tokens.includes(t);
  const audio = ['ATMOS', 'TRUEHD', 'DDP'].find(hay);
  const dolby = [audio === 'DDP' ? 'DIGITAL' : audio, hay('DV') ? 'VISION' : ''].filter(Boolean).join(' · ');
  const dts = hay('DTSX') ? 'DTS:X' : hay('DTS-HD') ? 'DTS-HD' : hay('DTS') ? 'DTS' : '';
  return [
    dolby && 'Dolby ' + dolby,
    hay('HDR10+') ? 'HDR10+' : hay('HDR10') ? 'HDR10' : '',
    hay('REMUX') ? 'REMUX' : '',
    dts,
    ...['7.1', '5.1'].filter(hay),
  ].filter(Boolean);
}

function pieTecnico(c: Lienzo, items: string[], w: number, y: number) {
  const h = entero(w * 0.092),
    gap = entero(w * 0.008);
  const bloques = items
    .flatMap((s, i) => (i ? ['·', s] : [s]))
    .map((s) => {
      if (!s.startsWith('Dolby ')) {
        const largo = entero(ancho(c, s)) + 2;
        return { largo, dibujar: (x: number) => texto(c, s, x + largo / 2, y) };
      }
      c.save();
      const alto = entero(h * 1.05),
        sub = s.slice(6),
        simbolo = alto * 0.48;
      fuente(c, alto * 0.588);
      const marca = ancho(c, 'Dolby'),
        arriba = marca + simbolo * 1.32 + alto * 0.12;
      fuente(c, alto * 0.3);
      c.letterSpacing = alto * 0.085 + 'px';
      const largo = Math.max(arriba, ancho(c, sub));
      c.restore();
      return {
        largo,
        dibujar(x: number) {
          c.save();
          const inicio = x + (largo - arriba) / 2,
            centro = y - alto * 0.22;
          c.fillStyle = gris;
          for (const lado of [0, 1]) {
            c.save();
            c.translate(inicio + lado * simbolo * 1.32, centro);
            c.scale(lado ? -1 : 1, 1);
            c.beginPath();
            c.moveTo(0, -simbolo / 2);
            c.lineTo(simbolo * 0.3, -simbolo / 2);
            c.ellipse(simbolo * 0.3, 0, simbolo * 0.3, simbolo * 0.5, 0, -Math.PI / 2, Math.PI / 2);
            c.lineTo(0, simbolo / 2);
            c.fill();
            c.restore();
          }
          fuente(c, alto * 0.588);
          texto(c, 'Dolby', inicio + arriba - marca / 2, centro);
          fuente(c, alto * 0.3);
          c.letterSpacing = alto * 0.085 + 'px';
          texto(c, sub, x + largo / 2, y + alto * 0.33);
          c.restore();
        },
      };
    });
  let total = bloques.reduce((n, b) => n + gap + b.largo, -gap);
  while (total > w * 0.9 && bloques.length > 1) {
    total -= bloques.pop()!.largo + bloques.pop()!.largo + 2 * gap;
  }
  let x = entero((w - total) / 2);
  for (const b of bloques) {
    b.dibujar(x);
    x += gap + b.largo;
  }
}

function inferior(c: Lienzo, d: Diseno, w: number, h: number) {
  const dub = d.lat === 'audio' ? d.dub : undefined;
  const items = pie(d.tokens || []);
  const lift = dub || items.length ? 0.034 : 0;
  const y = entero(h * (0.896 - lift)),
    etiqueta = d.etiqueta || '';
  for (let size = entero(w * 0.08); size >= 6; size--) {
    const lat = d.lat ? insignia(c, d.lat, !!d.ver, size, d.codigo) : null;
    fuente(c, size);
    const gap = lat && etiqueta ? 0.03 * w : 0;
    const tw = ancho(c, etiqueta) - (lat ? size * 0.2 : 0),
      total = tw + gap + (lat?.w || 0);
    if (total > w * 0.86 && size > 6) continue;
    const x = (w - total) / 2;
    if (etiqueta) texto(c, etiqueta, x + tw / 2, y, gris, tw);
    lat?.pintar(x + tw + gap, y);
    break;
  }
  const cy = entero(h * 0.958);
  fuente(c, entero(0.092 * w) * 0.62);
  if (dub) {
    const txt = (dub.nuevo ? 'DOBLAJE · T' : 'DOBLAJE HASTA T') + dub.s + ' · E' + dub.e;
    const pref = dub.nuevo ? 'NUEVO' : '';
    const a = ancho(c, pref),
      b = ancho(c, txt),
      gap = pref ? entero(w * 0.023) + 4 : 0;
    c.save();
    c.translate(w / 2, cy);
    c.scale(Math.min(1, (w * 0.94) / (a + b + gap)), 1);
    if (pref) texto(c, pref, -(b + gap) / 2, 0, '#4ade80');
    texto(c, txt, (a + gap) / 2, 0);
    c.restore();
  } else {
    pieTecnico(c, items, w, cy);
  }
  return lift;
}

function lineas(c: Lienzo, s: string, max: number) {
  if (ancho(c, s) <= max) return [s];
  const palabras = s.split(/\s+/);
  let mejor = [s],
    largo = Infinity;
  for (let i = 1; i < palabras.length; i++) {
    const par = [palabras.slice(0, i).join(' '), palabras.slice(i).join(' ')];
    const n = Math.max(...par.map((t) => ancho(c, t)));
    if (n < largo) {
      mejor = par;
      largo = n;
    }
  }
  return mejor;
}

function cabecera(c: Lienzo, d: Diseno, w: number, rgb: number[]) {
  const m = entero(w * 0.056),
    h = entero(w * 0.114),
    cy = m + h / 2;
  const { fondo, tinta } = color(rgb, !!d.puesto);
  if (d.puesto) {
    const s = '#' + d.puesto + ' Hoy',
      alto = entero(w * 0.136),
      r = alto * 0.22;
    fuente(c, w * 0.08, true);
    const total = ancho(c, s) + 2 * entero(w * 0.072);
    caja(c, (w - total) / 2, 0, total, alto, [0, 0, r, r], fondo);
    texto(c, s, w / 2, alto / 2, tinta);
    return;
  }
  let libre = w - 2 * m;
  const res = ['4K', '1080P'].find((t) => d.tokens?.includes(t));
  if (res) {
    const factor = d.premio ? 1 : 1.18,
      bh = entero(w * 0.082 * factor),
      size = entero(w * 0.066 * factor);
    const main = res === '4K' ? res : '1080',
      suf = res === '4K' ? '' : 'p';
    fuente(c, size * 0.78, true);
    const sw = ancho(c, suf);
    fuente(c, size, true);
    const tw = ancho(c, main),
      bw = entero(tw + sw + bh * 0.5),
      x = d.premio ? w - m - bw : (w - bw) / 2;
    caja(c, x, cy - bh / 2, bw, bh, bh * 0.17, 'rgba(236,237,241,.96)');
    c.save();
    c.textAlign = 'left';
    const base = cy + c.measureText(main).actualBoundingBoxAscent / 2;
    for (const modo of ['destination-out', 'source-over'] as const) {
      c.globalCompositeOperation = modo;
      c.fillStyle = modo === 'destination-out' ? 'black' : 'rgba(0,0,0,.55)';
      fuente(c, size, true);
      c.fillText(main, x + bh / 4, base);
      fuente(c, size * 0.78, true);
      c.fillText(suf, x + bh / 4 + tw, base);
    }
    c.restore();
    libre -= bw + w * 0.03;
  }
  if (!d.premio) return;
  const pad = entero(0.058 * w),
    min = entero(0.05 * w);
  let size = entero(w * 0.074),
    partes = [d.premio];
  for (; size >= min; size--) {
    fuente(c, size, true);
    if (ancho(c, d.premio) + pad * 1.2 <= libre) break;
  }
  if (size < min) {
    for (size = entero(w * 0.054); size >= min; size--) {
      fuente(c, size, true);
      partes = lineas(c, d.premio, libre - pad * 1.2);
      if (partes.every((t) => ancho(c, t) <= libre - pad * 1.2)) break;
    }
  }
  const total = Math.min(libre, Math.max(...partes.map((s) => ancho(c, s))) + pad * 2);
  const alto = partes.length === 1 ? h : Math.ceil(min * 2.7);
  caja(c, m, m, total, alto, h * 0.16, fondo);
  partes.forEach((s, i) =>
    texto(c, s, m + total / 2, m + (alto * (i + 0.5)) / partes.length, tinta, total - pad * 1.2),
  );
}

export async function poster(base: Buffer, d: Diseno = {}) {
  const w = d.ancho ?? 500,
    h = Math.round(w * 1.5);
  if (!Number.isInteger(w) || w < 200 || w > 1500) throw RangeError('Ancho de póster inválido');
  const { datos, acento } = await fondo(base, w, h);
  const capa = createCanvas(w, h),
    c = capa.getContext('2d');
  const lift = inferior(c, d, w, h);
  if (d.logo) {
    const img = await loadImage(
      await sharp(d.logo, limite)
        .resize(entero(0.78 * w), entero(0.2 * h), { fit: 'inside' })
        .png()
        .toBuffer(),
    );
    c.drawImage(img, entero((w - img.width) / 2), entero(h * (0.715 - lift)) - entero(img.height / 2));
  } else if (d.titulo) {
    fuente(c, h * 0.09, true);
    const partes = lineas(c, d.titulo.slice(0, 150), w * 0.78);
    c.shadowBlur = 6;
    c.shadowColor = '#000';
    partes.forEach((s, i) =>
      texto(c, s, w / 2, h * (0.77 - lift + (i - (partes.length - 1) / 2) * 0.086), 'white', w * 0.78),
    );
    c.shadowBlur = 0;
    c.shadowColor = 'transparent';
  }
  cabecera(c, d, w, acento);
  return sharp(datos, { raw: { width: w, height: h, channels: 3 } }).composite([
    { input: Buffer.from(c.getImageData(0, 0, w, h).data), raw: { width: w, height: h, channels: 4 } },
  ]);
}

export async function episodio(base: Buffer, lat: Latino, ver = false, codigo = 'LAT') {
  const { width: w, height: h } = await sharp(base, limite).metadata();
  const capa = createCanvas(w, h),
    c = capa.getContext('2d');
  const marca = insignia(c, lat, ver, Math.max(14, entero(h * 0.11)), codigo);
  const x = entero(w * 0.085),
    y = entero(h * 0.09),
    p = entero(h * 0.06);
  caja(c, 0, 0, x + marca.w + p, y + marca.h + p, 0, 'rgba(0,0,0,.55)');
  const halo = await sharp(capa.data(), { raw: { width: w, height: h, channels: 4 } })
    .blur(Math.max(1, p))
    .png()
    .toBuffer();
  c.clearRect(0, 0, w, h);
  marca.pintar(x, y + marca.h / 2);
  return sharp(base, limite)
    .composite([
      { input: halo },
      { input: Buffer.from(c.getImageData(0, 0, w, h).data), raw: { width: w, height: h, channels: 4 } },
    ])
    .jpeg({ quality: 88 })
    .toBuffer();
}
