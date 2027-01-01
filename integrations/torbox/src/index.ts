/**
 * Enlace reproducible de TorBox para un torrent YA EN CACHÉ (port de `torbox_link` de aioproxy).
 * Dentro de los términos de TorBox: primero `checkcached`; si no está en caché no se agrega nada
 * y devuelve null. Agregar algo en caché es instantáneo (no descarga). Un pedido a la vez por hash.
 */
const API = 'https://api.torbox.app/v1/api';
const VIDEO = /\.(mkv|mp4|avi|m4v|mov|webm|ts)$/i;

export interface ArchivoTorbox { id: number; name?: string; short_name?: string; size?: number }
export interface OpcionesTorbox { fetch?: typeof fetch; esperaMs?: number; intervaloMs?: number; api?: string; signal?: AbortSignal; identidad?: { archivo?: string } }

/** (temporada|null, episodio|null) declarados en el nombre de un archivo de un pack. */
export function episodioDeArchivo(nombre: string): [number | null, number | null] {
  let m = nombre.match(/\bS0*(\d{1,2})[ ._-]?E0*(\d{1,4})\b/i);
  if (m) return [Number(m[1]), Number(m[2])];
  m = nombre.match(/(?:\bEP?|\bepisode[ ._-]*)0*(\d{1,4})\b/i);
  if (m) return [null, Number(m[1])];
  m = nombre.replace(/\.[A-Za-z0-9]{2,4}$/, '').match(/(?:^|[\s._\])-])-?[\s._]*0*(\d{2,4})(?:v\d)?(?=[\s._[(]|$)/);
  return m ? [null, Number(m[1])] : [null, null];
}

/** Archivo a reproducir: el de nombre exacto; si es un pack, el del episodio pedido; si no, el más grande. */
export function elegirArchivo(archivos: ArchivoTorbox[], nombre?: string, temporada?: number, episodio?: number): number {
  const base = (f: ArchivoTorbox) => (f.short_name || f.name || '').split('/').pop()!;
  const fn = nombre?.split('/').pop();
  if (fn) { const f = archivos.find((x) => base(x) === fn && VIDEO.test(base(x))); if (f) return f.id; }
  if (episodio != null) {
    const c = archivos.filter((f) => {
      if (!VIDEO.test(base(f))) return false;
      const [s, e] = episodioDeArchivo(base(f));
      return e === episodio && (s == null || temporada == null || s === temporada);
    });
    if (c.length) return c.reduce((a, b) => ((b.size ?? 0) > (a.size ?? 0) ? b : a)).id;
  }
  return archivos.length ? archivos.reduce((a, b) => ((b.size ?? 0) > (a.size ?? 0) ? b : a)).id : 0;
}

const candados = new Map<string, Promise<unknown>>();
async function enSerie<T>(clave: string, fn: () => Promise<T>): Promise<T> {
  const previo = candados.get(clave) ?? Promise.resolve();
  const p = previo.catch(() => {}).then(fn);
  candados.set(clave, p);
  try { return await p; } finally { if (candados.get(clave) === p) candados.delete(clave); }
}

export async function enlaceTorbox(
  llave: string, hash: string, archivo?: string, temporada?: number, episodio?: number, o: OpcionesTorbox = {},
): Promise<string | null> {
  const pedir = o.fetch ?? globalThis.fetch;
  const f: typeof fetch = (url, init) => pedir(url, o.signal
    ? { ...init, signal: AbortSignal.any([o.signal, ...(init?.signal ? [init.signal] : [])]) } : init);
  const api = o.api ?? API;
  const ih = hash.toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(ih)) return null;
  const h = { authorization: `Bearer ${llave}` };
  const json = async (r: Response) => { if (!r.ok) throw new Error(`TorBox HTTP ${r.status}`); return r.json() as Promise<any>; };
  return enSerie(ih, async () => {
    o.signal?.throwIfAborted();
    const c = await f(`${api}/torrents/checkcached?format=object&hash=${ih}`, { headers: h, signal: AbortSignal.timeout(10000) }).then(json);
    if (!(c?.data?.[ih] || c?.data?.[ih.toUpperCase()])) return null;
    const cuerpo = new URLSearchParams({ magnet: `magnet:?xt=urn:btih:${ih}` });
    const alta = await f(`${api}/torrents/createtorrent`, { method: 'POST', headers: h, body: cuerpo, signal: AbortSignal.timeout(20000) }).then(json);
    const tid = alta?.data?.torrent_id;
    if (!alta?.success || !tid) return null;
    // mylist tarda unos segundos en traer los archivos aunque esté en caché.
    const fin = Date.now() + (o.esperaMs ?? 12000);
    let t: any = null;
    for (;;) {
      o.signal?.throwIfAborted();
      const ml = await f(`${api}/torrents/mylist?id=${tid}&bypass_cache=true`, { headers: h, signal: AbortSignal.timeout(10000) }).then(json).catch(e => {
        if (o.signal?.aborted || (o.identidad && e?.message === 'TorBox HTTP 429')) throw e;
        return null;
      });
      t = Array.isArray(ml?.data) ? ml.data[0] : ml?.data;
      if (t?.files?.length || Date.now() >= fin) break;
      await new Promise((r) => setTimeout(r, o.intervaloMs ?? 2000));
    }
    if (!t?.files?.length) return null;
    const firma = (x: ArchivoTorbox) => JSON.stringify([x.name || x.short_name, x.size]);
    const previa = o.identidad?.archivo;
    const fid = previa ? t.files.find((x: ArchivoTorbox) => firma(x) === previa)?.id
      : elegirArchivo(t.files, archivo, temporada, episodio);
    const elegido = t.files.find((x: ArchivoTorbox) => x.id === fid);
    if (!elegido) return null;
    if (o.identidad && !previa && archivo && VIDEO.test(archivo) &&
      archivo.split('/').pop() !== (elegido.short_name || elegido.name || '').split('/').pop()) return null;
    if (o.identidad) o.identidad.archivo = firma(elegido);
    const dl = await f(`${api}/torrents/requestdl?token=${encodeURIComponent(llave)}&torrent_id=${tid}&file_id=${fid}&redirect=false`,
      { signal: AbortSignal.timeout(15000) }).then(json);
    return typeof dl?.data === 'string' ? dl.data : null;
  });
}

/** Consulta sin encolar descargas. Un fallo de red no equivale a un torrent sin caché. */
export async function cacheTorbox(llave: string, hashes: string[], o: OpcionesTorbox = {}) {
  const resultado: Record<string, boolean | null> = {};
  const lotes: string[][] = [];
  for (let i=0; i<hashes.length; i+=25) lotes.push(hashes.slice(i,i+25));
  await Promise.all(lotes.map(async lote => {
    try {
      const r = await (o.fetch ?? fetch)(`${o.api ?? API}/torrents/checkcached?format=object&hash=${lote.join(',')}`,
        {headers:{authorization:'Bearer '+llave},redirect:'error',signal:AbortSignal.timeout(10000)});
      const d = r.ok && await r.json() as any;
      if (!d?.success || !d.data || typeof d.data !== 'object' || (Array.isArray(d.data) && d.data.length)) throw Error('TorBox');
      for (const h of lote) resultado[h] = !!(d.data[h] || d.data[h.toUpperCase()]);
    } catch { for (const h of lote) resultado[h] = null; }
  }));
  return resultado;
}
