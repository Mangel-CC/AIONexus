/**
 * Enlaces web directos (no debrid ni torrent): se comprueban antes de ofrecerlos, porque muchos orígenes aceptan la
 * conexión y nunca mandan el video. También se detecta HLS, que a veces llega con nombre de .mkv o .txt.
 */
export interface EstadoDirecto { vivo: boolean; hls: boolean }

const cache = new Map<string, { t: number; v: EstadoDirecto }>();
const VIDA = 5 * 60e3;

export const esDirecto = (s: any) => /^https?:\/\//.test(s?.url ?? '') && !s.infoHash && /▶️\s*Directo|🌐/.test(String(s.name ?? ''));

export async function comprobarDirecto(url: string, cabeceras: Record<string, string> = {}, o: { fetch?: typeof fetch; esperaMs?: number } = {}): Promise<EstadoDirecto> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < VIDA) return hit.v;
  let v: EstadoDirecto = { vivo: false, hls: false };
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), o.esperaMs ?? 4000);
  try {
    const r = await (o.fetch ?? fetch)(url, { headers: { ...cabeceras, range: 'bytes=0-1023' }, redirect: 'follow', signal: corte.signal });
    // 401/403/429 pueden ser solo contra este servidor (enlaces atados a la IP): esos se dejan pasar.
    const vivo = r.status < 400 || [401, 403, 429].includes(r.status);
    let hls = /mpegurl/i.test(r.headers.get('content-type') ?? '') || /\.m3u8(\?|$)|\/hls\d*\/.*\.txt(\?|$)/i.test(r.url || url);
    const lector = r.body?.getReader();
    if (r.ok && lector) {
      const { value } = await lector.read();
      if (!value?.length) { v = { vivo: false, hls }; return v; }
      hls ||= new TextDecoder().decode(value.slice(0, 16)).trimStart().startsWith('#EXTM3U');
    }
    void lector?.cancel().catch(() => {});
    v = { vivo, hls };
    return v;
  } catch { return v; } finally {
    clearTimeout(reloj);
    cache.set(url, { t: Date.now(), v });
    if (cache.size > 1000) cache.delete(cache.keys().next().value!);
  }
}

/** Quita los directos que no responden y marca (`esHls`) los que son listas HLS. Lo demás pasa igual y en su orden. */
export async function depurarDirectos(streams: any[], o: Parameters<typeof comprobarDirecto>[2] = {}): Promise<any[]> {
  const res = await Promise.all(streams.map(async (s) => {
    if (!esDirecto(s)) return s;
    const e = await comprobarDirecto(s.url, s.behaviorHints?.proxyHeaders?.request, o);
    return !e.vivo ? null : e.hls ? { ...s, esHls: true } : s;
  }));
  return res.filter(Boolean);
}

/** Addons propios cuyos enlaces ya se revisan al entregarlos. Las extensiones agregan los suyos. */
export const ENLACES_PROPIOS: string[] = [];
/** Addons cuyos enlaces se piden de nuevo al reproducir, así que no vencen. */
export const ENLACES_AL_MOMENTO = ['cloudstream'];
const esPropio = (s: any) => { const n = String(s.addon?.name ?? '').toLowerCase(); return ENLACES_PROPIOS.some((x) => n.startsWith(x)); };
/** Versión de core (antes de formatear) que es un enlace web de un addon externo. */
export const esDirectoCore = (s: any) => s?.type === 'http' && /^https?:\/\//.test(s.url ?? '') && !s.service && !s.torrent?.infoHash
  && !esPropio(s) && !ENLACES_AL_MOMENTO.some((x) => String(s.addon?.name ?? '').toLowerCase().startsWith(x));

/** Los que se comprueban antes de elegir: también las listas HLS («live» en core) y los que se piden al momento, cuyo enlace no vence pero su página sí puede dejar de tener el video. */
export const seCompruebaCore = (s: any) => esDirectoCore(s) || (['http', 'live'].includes(s?.type) && /^https?:\/\//.test(s.url ?? '') && !s.service && !s.torrent?.infoHash
  && !esPropio(s));

/**
 * `todos` sin los enlaces web caídos que hay entre los `elegidos` (solo se comprueban esos, hasta 12 a la vez:
 * los demás no se le van a mostrar a nadie).
 */
export async function sinDirectosCaidos(todos: any[], elegidos: any[], o: Parameters<typeof comprobarDirecto>[2] = {}): Promise<any[]> {
  const caidas = new Set<string>();
  await Promise.all(elegidos.filter(seCompruebaCore).slice(0, 12).map(async (s) => {
    if (!(await comprobarDirecto(s.url, s.requestHeaders, o)).vivo) caidas.add(s.url);
  }));
  return caidas.size ? todos.filter((s) => !caidas.has(s?.url)) : todos;
}
