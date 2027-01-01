import type { Cifrador } from '@aionexus/cifrado';
import { Adelanto, pedazosDe } from './adelanto.js';
import { esPublica, pedirPublica } from './red-publica.js';

/**
 * Relevo de listas HLS atadas a la red que pidió el enlace (la firma lleva `asn` o `ip`): el servidor las ve bien,
 * pero al reproductor le contestan 403, y sus pedazos igual. La lista se reescribe para que todo pase por aquí.
 * Cada dirección va cifrada: solo se releva lo que salió de una lista propia.
 */
export const atadoALaRed = (url: string) => {
  try { const q = new URL(url).searchParams; return !!(q.get('asn') || q.get('ip')); } catch { return false; }
};

export function reescribirHls(texto: string, base: string, enlace: (url: string) => string): string {
  const nuevo = (u: string) => (/^(data|skd):/i.test(u) ? u : enlace(new URL(u, base).toString()));
  return texto.split(/\r?\n/).map((l) => {
    if (l.startsWith('#')) return l.replace(/\bURI="([^"]+)"/g, (_, u) => `URI="${nuevo(u)}"`);
    return l.trim() ? nuevo(l.trim()) : l;
  }).join('\n');
}

/** Un día: alcanza para pausar un video y seguirlo después. */
const VIDA_ENLACE = 24 * 3600e3;
/** Un pedazo de video no pasa de esto; lo que lo rebase va directo, sin adelantar. */
const MAX_PEDAZO = 24e6;

export interface Relevado { estado: number; cabeceras: Record<string, string>; cuerpo: string | Uint8Array | ReadableStream<Uint8Array> | null }

export class Relevo {
  readonly adelanto: Adelanto;
  /** Servidores que no le entregan el video a esta red: el reproductor va directo por 10 minutos. */
  private negados = new Map<string, number>();
  constructor(private o: { cifrador: Cifrador; fetch?: typeof fetch; permitida?: (url: string) => Promise<boolean>; esperaMs?: number }) {
    this.adelanto = new Adelanto({ bajar: async (url, cab, señal) => {
      const r = await this.traer(url, '', cab, señal);
      if (r.estado !== 200 || !(r.cuerpo instanceof ReadableStream)) throw new Error(`pedazo: ${r.estado}`);
      const partes: Uint8Array[] = []; let n = 0;
      for await (const x of r.cuerpo as any as AsyncIterable<Uint8Array>) { n += x.length; if (n > MAX_PEDAZO) throw new Error('pedazo demasiado grande'); partes.push(x); }
      const largo = Number(r.cabeceras['content-length']);
      if (!n || (largo && largo !== n)) throw new Error('pedazo incompleto');
      const datos = Buffer.concat(partes);
      // Hay páginas que al servidor le contestan 200 con un aviso en HTML en lugar del video.
      if (/^\s*<(!doctype|html|head|body|\?xml)/i.test(datos.subarray(0, 64).toString('latin1'))) {
        this.negados.set(new URL(url).host, Date.now());
        throw Object.assign(new Error('la página no entrega el video al servidor'), { definitivo: true });
      }
      return { estado: 200, tipo: r.cabeceras['content-type'], datos };
    } });
  }

  /** Dirección relevada; conserva la extensión porque algunos reproductores eligen por ella. */
  enlace(base: string, url: string): string {
    const ext = new URL(url).pathname.match(/\.([a-z0-9]{2,4})$/i)?.[1] ?? 'ts';
    return `${base}/relevo/v.${ext}?d=${this.o.cifrador.cifrar(`${Date.now() + VIDA_ENLACE}|${url}`).toString('base64url')}`;
  }

  /** null si el dato no lo generó este servidor o ya venció. */
  leer(d: unknown): string | null {
    try {
      const x = this.o.cifrador.descifrar(Buffer.from(String(d), 'base64url')), i = x.indexOf('|');
      return Number(x.slice(0, i)) > Date.now() ? x.slice(i + 1) : null;
    } catch { return null; }
  }

  async pedir(url: string, base: string, cab: Record<string, unknown>, señal: AbortSignal): Promise<Relevado> {
    // Las que Nuvio manda por indicación del addon (proxyHeaders), más el rango.
    const headers: Record<string, string> = {};
    for (const k of ['user-agent', 'referer', 'origin', 'range']) if (typeof cab[k] === 'string') headers[k] = cab[k] as string;
    if (this.adelanto.conoce(url) && (!headers.range || headers.range === 'bytes=0-')) {
      const { range: _, ...resto } = headers;
      if (Date.now() - (this.negados.get(new URL(url).host) ?? 0) < 600e3) return { estado: 502, cabeceras: {}, cuerpo: null };
      let reloj: NodeJS.Timeout | undefined;
      const p = await Promise.race([this.adelanto.pedir(url, resto).catch(() => null), new Promise<null>((ok) => { reloj = setTimeout(() => ok(null), 2 * (this.o.esperaMs ?? 8000)); })]).finally(() => clearTimeout(reloj));
      if (!p) return { estado: 502, cabeceras: {}, cuerpo: null };
      return { estado: 200, cabeceras: { 'content-type': p.tipo, 'content-length': String(p.datos.length) }, cuerpo: p.datos };
    }
    return this.traer(url, base, headers, señal);
  }

  private async traer(url: string, base: string, headers: Record<string, string>, señal: AbortSignal): Promise<Relevado> {
    let actual = url;
    for (let i = 0; i < 5; i++) {
      if (!(await (this.o.permitida ?? esPublica)(actual))) return { estado: 403, cabeceras: {}, cuerpo: null };
      // Tope solo para empezar a contestar; el video ya abierto no se corta.
      const mudo = new AbortController(), reloj = setTimeout(() => mudo.abort(new Error('la página no contesta')), (this.o.esperaMs ?? 8000) * (atadoALaRed(url) ? 2 : 1));
      const r = await (this.o.fetch ?? pedirPublica)(actual, { headers, redirect: 'manual', signal: AbortSignal.any([señal, mudo.signal]) }).finally(() => clearTimeout(reloj));
      const loc = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && loc) { await r.body?.cancel(); actual = new URL(loc, actual).toString(); continue; }
      if (!r.ok) { await r.body?.cancel(); return { estado: r.status, cabeceras: {}, cuerpo: null }; }
      const tipo = r.headers.get('content-type') ?? 'application/octet-stream';
      if (/mpegurl/i.test(tipo) || /\.m3u8$/i.test(new URL(actual).pathname)) {
        const texto = await r.text();
        if (!texto.trimStart().startsWith('#EXTM3U')) return { estado: 502, cabeceras: {}, cuerpo: null };
        this.adelanto.anotar(pedazosDe(texto, actual));
        return { estado: 200, cabeceras: { 'content-type': 'application/vnd.apple.mpegurl' }, cuerpo: reescribirHls(texto, actual, (u) => this.enlace(base, u)) };
      }
      const cabeceras: Record<string, string> = { 'content-type': tipo };
      for (const k of ['content-range', 'accept-ranges']) { const v = r.headers.get(k); if (v) cabeceras[k] = v; }
      // Con compresión, fetch ya entrega el contenido abierto y el largo original no corresponde.
      const largo = r.headers.get('content-length');
      if (largo && !r.headers.get('content-encoding')) cabeceras['content-length'] = largo;
      return { estado: r.status, cabeceras, cuerpo: r.body };
    }
    return { estado: 508, cabeceras: {}, cuerpo: null };
  }
}
