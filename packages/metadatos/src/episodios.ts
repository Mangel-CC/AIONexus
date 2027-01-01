/**
 * Equivalencias de un episodio entre numeraciones (port de `_episode_equivalents` de aioproxy).
 * Nuestras fichas usan TMDB; Torrentio y casi todos los addons usan la de IMDb/Cinemeta (≈TVDB).
 * En anime largo difieren mucho (Dragon Ball Super: TMDB 1×131, Cinemeta 5 temporadas). Se cruza
 * por posición absoluta (sin especiales) y se valida con la fecha de emisión (±1 día) o el título
 * en inglés, para no ofrecer un episodio vecino.
 */
export interface EpisodioRef { s: number; e: number; fecha?: string; titulo?: string }
export interface DatosEquivalencia {
  /** Cinemeta/IMDb, sin temporada 0. */
  cinemeta: EpisodioRef[];
  /** Episodios por temporada de TMDB (sin la 0), en orden. */
  tmdbConteo: { s: number; n: number }[];
  /** Episodios de una temporada de TMDB en orden (número tal cual: algunas temporadas son absolutas). */
  tmdbTemporada: (s: number) => Promise<EpisodioRef[] | null>;
}

const norm = (t?: string) => (t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const dias = (a?: string, b?: string) => {
  if (!a || !b) return null;
  const x = Date.parse(a.slice(0, 10)), y = Date.parse(b.slice(0, 10));
  return Number.isFinite(x) && Number.isFinite(y) ? Math.abs(x - y) / 86400e3 : null;
};
/** Mismo episodio si el título coincide (y no es genérico) o la fecha es casi igual. */
export function mismoEpisodio(a: EpisodioRef, b: EpisodioRef): boolean {
  const n1 = norm(a.titulo), n2 = norm(b.titulo);
  if (n1 && n1 === n2 && !/^(episodio|episode)\d*$/.test(n1)) return true;
  const d = dias(a.fecha, b.fecha);
  return d != null && d <= 1;
}

export interface Equivalencias {
  /** Otros pares (temporada, episodio) del mismo episodio. */
  pares: [number, number][];
  /**
   * Temporada en la numeración de IMDb/Cinemeta (≈TVDB), la que usan los packs de temporada
   * («… S01 (BD)»). Re:Zero T1E57 de TMDB es la T3 aquí: un pack S01 no lo trae. null si no se sabe.
   */
  temporadaPacks: number | null;
}

/** Otros pares del mismo episodio y la temporada que deben declarar los packs. */
export async function equivalencias(s: number, e: number, d: DatosEquivalencia): Promise<Equivalencias> {
  if (s === 0) return { pares: [], temporadaPacks: null };
  const cin = d.cinemeta.filter((v) => v.s > 0).sort((a, b) => a.s - b.s || a.e - b.e);
  const conteo = d.tmdbConteo.filter((c) => c.s > 0).sort((a, b) => a.s - b.s);
  let absoluto: number | null = null, original: EpisodioRef | null = null;
  // Primero TMDB (la numeración de nuestras fichas, la que manda Nuvio).
  if (conteo.some((c) => c.s === s)) {
    const eps = await d.tmdbTemporada(s);
    const i = eps?.findIndex((x) => x.e === e) ?? -1;
    if (eps && i >= 0) { absoluto = conteo.filter((c) => c.s < s).reduce((t, c) => t + c.n, 0) + i + 1; original = eps[i]; }
  }
  if (absoluto == null) {
    const i = cin.findIndex((v) => v.s === s && v.e === e);
    if (i >= 0) { absoluto = i + 1; original = cin[i]; }
  }
  // No vale en ninguna: se toma como número absoluto (sin datos que validar).
  const validar = absoluto != null;
  absoluto ??= e;
  const ok = (x: EpisodioRef) => !validar || (original != null && mismoEpisodio(original, x));
  const out: [number, number][] = [];
  const c = cin[absoluto - 1];
  const enCinemeta = c && ok(c) ? c : null;
  if (enCinemeta) out.push([enCinemeta.s, enCinemeta.e]);
  let total = 0;
  for (const t of conteo) {
    if (absoluto > total && absoluto <= total + t.n) {
      const eps = await d.tmdbTemporada(t.s);
      const x = eps?.[absoluto - total - 1];
      if (x && ok(x)) out.push([t.s, x.e]);
      break;
    }
    total += t.n;
  }
  const vistos = new Set<string>([`${s}:${e}`]);
  const pares = out.filter(([a, b]) => { const k = `${a}:${b}`; if (vistos.has(k)) return false; vistos.add(k); return true; });
  return { pares, temporadaPacks: enCinemeta?.s ?? (cin.some((v) => v.s === s && v.e === e) ? s : null) };
}

/** Solo los pares (atajo). */
export async function equivalentes(s: number, e: number, d: DatosEquivalencia): Promise<[number, number][]> {
  return (await equivalencias(s, e, d)).pares;
}
