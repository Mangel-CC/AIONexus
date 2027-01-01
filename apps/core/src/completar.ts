/** Los catálogos de addons suelen traer solo nombre y póster: lo demás sale de la ficha propia, igual que en el resto de listas. */
const CON_FICHA = /^(tt\d+$|(tmdb|tvdb|mal|kitsu|anilist):\d+$)/;
const CAMPOS = ['background', 'logo', 'description', 'releaseInfo', 'year', 'imdbRating', 'runtime', 'genres'] as const;

export async function completar(metas: any[], ficha: (type: string, id: string) => Promise<any>, o: { aLaVez?: number; limite?: number; espera?: number; buscar?: (type: string, nombre: string, anio?: number) => Promise<string | undefined> } = {}): Promise<any[]> {
  const salida = [...metas], fin = Date.now() + (o.espera ?? 20_000);
  let i = 0;
  const tope = Math.min(metas.length, o.limite ?? 40);
  await Promise.all(Array.from({ length: o.aLaVez ?? 3 }, async () => {
    while (i < tope && Date.now() < fin) {
      const n = i++, m = metas[n];
      if (!/^(movie|series|anime)$/.test(m?.type)) continue;
      const conocido = CON_FICHA.test(String(m.id ?? ''));
      if (!conocido && !(o.buscar && m.name)) continue;
      let reloj: NodeJS.Timeout | undefined;
      const f = await Promise.race([
        (async () => {
          const id = conocido ? m.id : await o.buscar!(m.type, m.name, Number(m.year) || undefined);
          return id ? { ...(await ficha(m.type, id)), id } : null;
        })().catch(() => null),
        new Promise<null>((ok) => { reloj = setTimeout(() => ok(null), Math.max(0, fin - Date.now())); }),
      ]).finally(() => clearTimeout(reloj));
      // Con un id propio del addon no hay ficha ni fuentes: se cambia por el de TMDB si el título coincide.
      // El nombre y el póster del addon se conservan: pueden llevar el episodio.
      if (f?.name) salida[n] = { ...m, id: f.id, ...(!m.poster && f.poster ? { poster: f.poster } : {}), ...Object.fromEntries(CAMPOS.filter((c) => f[c]?.length || typeof f[c] === 'number').map((c) => [c, f[c]])) };
    }
  }));
  return salida;
}
