/**
 * Subtítulos de reemplazo (traducciones o forzados hechos a mano) y ASS simplificado para
 * reproductores sin libass. Port de sub_override_* y simplify_ass_for_android de aioproxy;
 * misma carpeta y formato: <nombre del archivo sin extensión>.ass|.srt, opcional .label = "id|label",
 * e index.json { "<videoId>": [archivos], "all:<videoId>": [archivos] }.
 */
import fs from 'node:fs';
import path from 'node:path';

const raiz = (archivo: string) => path.basename(archivo || '').trim().toLowerCase().replace(/\.(mkv|mp4|avi|m4v|webm|ts|m3u8)$/, '');

export interface Reemplazo { nombre: string; formato: 'ass' | 'srt'; id: string; etiqueta: string }

export class Reemplazos {
  constructor(private dir: string) {}

  private leerIndice(): Record<string, string[]> {
    try { return JSON.parse(fs.readFileSync(path.join(this.dir, 'index.json'), 'utf8')); } catch { return {}; }
  }

  private describir(nombre: string, idioma?: string): Reemplazo | null {
    const fp = path.join(this.dir, path.basename(nombre));
    if (!/\.(ass|srt)$/i.test(nombre) || !fs.existsSync(fp)) return null;
    const r: Reemplazo = { nombre: path.basename(nombre), formato: nombre.toLowerCase().endsWith('.ass') ? 'ass' : 'srt', id: 'Traducido · Completo', etiqueta: idioma ? `${idioma} (traducido)` : 'Traducido' };
    try {
      const [id, etiqueta] = fs.readFileSync(fp + '.label', 'utf8').trim().split('|');
      if (id) r.id = id;
      if (etiqueta) r.etiqueta = etiqueta;
    } catch { /* sin .label */ }
    return r;
  }

  /** El reemplazo del archivo exacto (por nombre), si existe. */
  deArchivo(archivo?: string, idioma?: string): Reemplazo | null {
    const r = raiz(archivo ?? '');
    if (!r) return null;
    for (const ext of ['ass', 'srt']) { const d = this.describir(`${r}.${ext}`, idioma); if (d) return d; }
    return null;
  }

  /**
   * Para el recurso /subtitles: con el archivo que se reproduce basta (el de otro release va desfasado);
   * si no, los del índice para ese video, y al final los «para todos» de ese video.
   */
  deVideo(videoId: string, archivo?: string, idioma?: string): Reemplazo[] {
    const exacto = this.deArchivo(archivo, idioma);
    if (exacto) return [exacto];
    const idx = this.leerIndice(), vid = decodeURIComponent(videoId);
    const nombres = idx[vid]?.length ? idx[vid] : idx['all:' + vid] ?? [];
    return nombres.map((n) => this.describir(n, idioma)).filter(Boolean) as Reemplazo[];
  }

  /** Contenido listo para servir; ASS simplificado si se pide. null si no existe. */
  contenido(nombre: string, simple = false): { tipo: string; datos: string } | null {
    const d = this.describir(nombre);
    if (!d) return null;
    let datos = fs.readFileSync(path.join(this.dir, d.nombre), 'utf8').replace(/^\uFEFF/, '');
    if (d.formato === 'ass' && simple) { try { datos = simplificarAss(datos); } catch { /* se sirve tal cual */ } }
    return { tipo: d.formato === 'ass' ? 'text/x-ssa; charset=utf-8' : 'application/x-subrip; charset=utf-8', datos };
  }
}

const BLOQUE = /\{[^}]*\}/g;

/**
 * Nuvio Android dibuja un .ass de addon con posición pero SIN colores/tamaños en línea: cada
 * combinación usada en línea pasa a un Style derivado y se quitan esas etiquetas (se conservan \pos, \an…).
 */
export function simplificarAss(texto: string): string {
  const lineas = texto.replace(/\r\n/g, '\n').split('\n');
  let fmtEstilo: string[] | null = null;
  const estilos: Record<string, string[]> = {};
  for (const ln of lineas) {
    if (ln.startsWith('Format:') && !fmtEstilo && ln.includes('PrimaryColour')) fmtEstilo = ln.slice(7).split(',').map((x) => x.trim());
    else if (ln.startsWith('Style:') && fmtEstilo) {
      const v = partir(ln.slice(6), fmtEstilo.length).map((x) => x.trim());
      estilos[v[0]] = v;
    }
  }
  if (!fmtEstilo || !fmtEstilo.includes('Name')) return texto;
  const ix = Object.fromEntries(fmtEstilo.map((k, i) => [k, i]));
  const derivados = new Map<string, string>();
  const out: string[] = [];
  let fmtDialogo: string[] | null = null;
  for (let ln of lineas) {
    if (ln.startsWith('Format:') && ln.includes('Layer') && ln.includes('Text')) fmtDialogo = ln.slice(7).split(',').map((x) => x.trim());
    if (ln.startsWith('Dialogue:') && fmtDialogo?.includes('Style')) {
      const si = fmtDialogo.indexOf('Style'), ti = fmtDialogo.indexOf('Text');
      const partes = partir(ln.slice(9).trimStart(), fmtDialogo.length);
      const base = partes[si].trim(), txt = partes[ti] ?? '';
      let col: string | undefined, fs: string | undefined, b: string | undefined, it: string | undefined;
      for (const blk of txt.match(BLOQUE) ?? []) {
        col ??= blk.match(/\\1?c&H([0-9A-Fa-f]{1,6})&?/)?.[1]?.padStart(6, '0').toUpperCase();
        fs ??= blk.match(/\\fs(\d+(?:\.\d+)?)/)?.[1];
        const mb = blk.match(/\\b(\d)/)?.[1]; if (b === undefined && mb !== undefined) b = mb !== '0' ? '-1' : '0';
        const mi = blk.match(/\\i(\d)/)?.[1]; if (it === undefined && mi !== undefined) it = mi !== '0' ? '-1' : '0';
      }
      if ((col || fs || b || it) && estilos[base]) {
        const nombre = `${base}|${col ?? ''}|${fs ?? ''}|${b ?? ''}|${it ?? ''}`;
        if (!derivados.has(nombre)) {
          const v = [...estilos[base]]; v[ix.Name] = nombre;
          if (col && 'PrimaryColour' in ix) v[ix.PrimaryColour] = '&H00' + col;
          if (fs && 'Fontsize' in ix) v[ix.Fontsize] = fs;
          if (b && 'Bold' in ix) v[ix.Bold] = b;
          if (it && 'Italic' in ix) v[ix.Italic] = it;
          derivados.set(nombre, 'Style: ' + v.join(','));
        }
        partes[si] = nombre;
      }
      partes[ti] = txt.replace(BLOQUE, (blk) => {
        const limpio = blk.replace(/\\1?c&H[0-9A-Fa-f]{1,6}&?|\\fs\d+(?:\.\d+)?|\\b\d|\\i\d/g, '');
        return limpio === '{}' ? '' : limpio;
      });
      ln = 'Dialogue: ' + partes.join(',');
    }
    out.push(ln);
  }
  if (derivados.size) {
    const i = out.findIndex((l) => l.startsWith('[Events]'));
    if (i >= 0) out.splice(i, 0, ...derivados.values(), '');
  }
  return out.join('\n');
}

/** split(',', n-1) de Python: como mucho n partes; la última se queda con el resto. */
function partir(s: string, n: number): string[] {
  const p = s.split(',');
  return p.length <= n ? p : [...p.slice(0, n - 1), p.slice(n - 1).join(',')];
}
