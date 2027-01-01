// Escalas de las fuentes y ponderaciones según ratings.py y config.py.
const escalas = new Map(
  Object.entries({
    imdb: 10,
    letterboxd: 20,
    trakt: 1,
    tomatoes: 1,
    popcorn: 1,
    metacritic: 1,
    metacriticuser: 10,
    tmdb: 1,
    rogerebert: 25,
    myanimelist: 10,
  }),
);
export interface Voto extends Record<string, unknown> {
  source: string;
  value: number;
}
export function ponderar(votos: Voto[], pesos: string, usarImdb: boolean) {
  const mapa = new Map(
    pesos.split(',').map((par) => {
      const [k, v] = par.split(':');
      return [k.trim(), Number(v)] as const;
    }),
  );
  let total = 0,
    suma = 0,
    imdb: number | undefined;
  for (const v of votos) {
    const k = v.source?.toLowerCase(),
      escala = escalas.get(k);
    if (!escala || v.value == null || !Number.isFinite(Number(v.value))) continue;
    const n = ['vote_count', 'votes', 'count', 'rating_count', 'ratings_count']
      .map((a) => Number(String(v[a]).replaceAll(',', '')))
      .find(Number.isFinite);
    if (k !== 'rogerebert' && n !== undefined && n < 10) continue;
    const valor = Math.max(0, Math.min(100, v.value * escala));
    if (k === 'imdb') imdb = valor;
    const peso = mapa.get(k);
    if (peso && Number.isFinite(peso) && peso > 0) {
      suma += valor * peso;
      total += peso;
    }
  }
  const x = total ? suma / total : usarImdb ? imdb : undefined;
  if (x === undefined) return undefined;
  return x % 2 === 0.5 ? Math.floor(x) : Math.round(x);
}

export interface Resenas {
  votos: Voto[];
  keywords: string[];
}
export async function valoraciones(tipo: 'movie' | 'tv', imdb: string, clave: string): Promise<Resenas> {
  if (!/^tt\d{5,12}$/.test(imdb)) return { votos: [], keywords: [] };
  const url = new URL('https://api.mdblist.com/imdb/' + (tipo === 'tv' ? 'show' : 'movie') + '/' + imdb);
  url.searchParams.set('apikey', clave);
  url.searchParams.set('append_to_response', 'keyword');
  const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(4500) });
  if (r.status === 404) return { votos: [], keywords: [] };
  if (!r.ok) throw Error('Valoraciones HTTP ' + r.status);
  const data = (await r.json()) as { ratings?: Voto[]; keywords?: { name: string }[] };
  return {
    votos: Array.isArray(data.ratings) ? data.ratings : [],
    keywords: (data.keywords || []).map((k) => String(k.name).toLowerCase().trim()),
  };
}

const DIA = 86400e3;
interface Almacen {
  obtener(clave: string): { valor: Resenas; t: number } | undefined;
  guardar(clave: string, valor: Resenas): void;
}
/**
 * `valoraciones` con memoria por título, común a todos los perfiles: cada póster la necesita y la cuota diaria es corta.
 * Lo guardado se usa 7 días (1 si aún no tiene votos); después se sirve igual y se renueva por detrás. Si el servicio
 * dice que no quedan peticiones, no se le insiste en media hora.
 */
export function valoracionesGuardadas(almacen: Almacen, pedir = valoraciones, ahora = Date.now) {
  const enCurso = new Map<string, Promise<Resenas>>();
  let pausa = 0;
  return async (tipo: 'movie' | 'tv', imdb: string, clave: string): Promise<Resenas> => {
    const k = `${tipo}|${imdb}`;
    const g = almacen.obtener(k);
    if (g && ahora() - g.t < (g.valor.votos.length ? 7 : 1) * DIA) return g.valor;
    let p = enCurso.get(k);
    if (!p && ahora() >= pausa) {
      p = pedir(tipo, imdb, clave)
        .then((v) => { almacen.guardar(k, v); return v; })
        .catch((e) => { if (/HTTP 429/.test(e?.message)) pausa = ahora() + 30 * 60e3; throw e; })
        .finally(() => enCurso.delete(k));
      enCurso.set(k, p);
    }
    if (g) { p?.catch(() => undefined); return g.valor; }
    if (!p) throw Error('Valoraciones en pausa');
    return p;
  };
}
