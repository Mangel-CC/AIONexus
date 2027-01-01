/**
 * Sondeo de un archivo con ffprobe (solo cabeceras: no descarga el video).
 * Port de _ffprobe_media_info de aioproxy (mismas reglas de forzado/SDH).
 */
import { execFile } from 'node:child_process';

export interface PistaSub { relIdx: number; codec: string; lang: string; titulo: string; etiqueta: string; lineas: number | null; forzado?: boolean; sdh?: boolean; predeterminado?: boolean }
export interface Capitulo { titulo: string; inicio: number; fin: number }
export interface InfoMedio { pistas: PistaSub[]; capitulos: Capitulo[]; audio: { lang: string; titulo: string }[] }

const FORZADO_RE = /forced|forzad|signs?\s*(?:&|and|y)\s*songs?|signs?\s*\/\s*songs?/i;
const SDH_RE = /\bsdh\b|\bcc\b|hearing|sordos/i;

/** Convierte la salida JSON de ffprobe (-show_streams -show_chapters) en InfoMedio. */
export function analizarFfprobe(data: any): InfoMedio {
  const streams: any[] = data?.streams ?? [];
  const audio = streams.filter((s) => s.codec_type === 'audio')
    .map((a) => ({ lang: String(a.tags?.language ?? '').toLowerCase(), titulo: String(a.tags?.title ?? '').toLowerCase() }));
  const crudas = streams.filter((s) => s.codec_type === 'subtitle');
  const lineas = crudas.map((s) => {
    const tags = s.tags ?? {};
    const n = tags.NUMBER_OF_FRAMES ?? Object.entries(tags).find(([k]) => k.startsWith('NUMBER_OF_FRAMES'))?.[1];
    const v = n == null ? NaN : parseInt(String(n), 10);
    return Number.isFinite(v) ? v : null;
  });
  const pistas = crudas.map((s, rel): PistaSub => {
    const tags = s.tags ?? {}, disp = s.disposition ?? {};
    const titulo = String(tags.title ?? '');
    const t: PistaSub = { relIdx: rel, codec: s.codec_name ?? '', lang: String(tags.language ?? '').toLowerCase(), titulo: titulo.toLowerCase(), etiqueta: titulo, lineas: lineas[rel] };
    // Un título «[Forzado]» sobre una pista de texto con todo el diálogo está mal puesto (en ASS los carteles sí suman miles de líneas).
    const completa = s.codec_name === 'subrip' && lineas[rel]! >= 150 && lineas[rel]! >= 0.6 * Math.max(...lineas.map((n) => n ?? 0));
    // El título manda; la bandera sola no basta: hay releases que marcan forced la pista COMPLETA.
    if (FORZADO_RE.test(titulo)) t.forzado = !completa;
    else if ('forced' in disp) {
      if (disp.forced === 1) {
        const otras = lineas.filter((f, i) => i !== rel && f) as number[];
        if (lineas[rel] && otras.length) t.forzado = lineas[rel]! < 0.4 * [...otras].sort((a, b) => a - b)[Math.floor(otras.length / 2)];
        else t.forzado = true;
      } else t.forzado = false;
    }
    if ('hearing_impaired' in disp) t.sdh = disp.hearing_impaired === 1 || SDH_RE.test(titulo);
    else if (SDH_RE.test(titulo)) t.sdh = true;
    if ('default' in disp) t.predeterminado = disp.default === 1;
    return t;
  });
  const capitulos: Capitulo[] = [];
  for (const ch of data?.chapters ?? []) {
    const inicio = parseFloat(ch.start_time), fin = parseFloat(ch.end_time);
    if (Number.isFinite(inicio) && Number.isFinite(fin)) capitulos.push({ titulo: String(ch.tags?.title ?? '').trim(), inicio, fin });
  }
  return { pistas, capitulos, audio };
}

/** Ejecuta ffprobe. null si falla, tarda de más o no está instalado. */
export function sondear(url: string, timeoutMs = 20000, binario = process.env.FFPROBE || 'ffprobe'): Promise<InfoMedio | null> {
  return new Promise((ok) => {
    execFile(binario, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_chapters', url],
      { timeout: timeoutMs, maxBuffer: 8 << 20 }, (err, stdout) => {
        if (err && !stdout) return ok(null);
        try { ok(analizarFfprobe(JSON.parse(stdout || '{}'))); } catch { ok(null); }
      });
  });
}
