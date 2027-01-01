/**
 * Catálogos de un perfil derivado guardados como CAMBIOS sobre los de su perfil base: lo que no toca sigue al base
 * (si el base agrega un catálogo, el derivado también lo ve).
 */
export type CatPerfil = { type: 'movie' | 'series' | 'anime' | 'all' | 'tv'; id: string; name: string; inicio?: boolean };
export interface CambiosCatalogos {
  /** Del base que este perfil no ve. */
  apagados?: string[];
  /** Que el base no tiene y este perfil sí. */
  agregados?: CatPerfil[];
  /** Nombre propio por catálogo. */
  nombres?: Record<string, string>;
  /** «En inicio» propio por catálogo. */
  inicio?: Record<string, boolean>;
  /** Orden propio (claves); lo que no esté aquí va al final en el orden del base. */
  orden?: string[];
}
const clave = (c: { type: string; id: string }) => `${c.type}:${c.id}`;

function sinOrden(base: CatPerfil[], c: CambiosCatalogos): CatPerfil[] {
  const ap = new Set(c.apagados ?? []);
  const lista = base.filter((x) => !ap.has(clave(x)));
  const ya = new Set(lista.map(clave));
  for (const a of c.agregados ?? []) if (!ya.has(clave(a))) { lista.push(a); ya.add(clave(a)); }
  return lista.map((x) => {
    const k = clave(x), n = c.nombres?.[k], i = c.inicio?.[k];
    return { ...x, ...(n ? { name: n } : {}), ...(typeof i === 'boolean' ? { inicio: i } : {}) };
  });
}

export function aplicarCambiosCatalogos(base: CatPerfil[], c: CambiosCatalogos): CatPerfil[] {
  const lista = sinOrden(base, c);
  if (!c.orden?.length) return lista;
  const pos = new Map(c.orden.map((k, i) => [k, i]));
  const con = lista.filter((x) => pos.has(clave(x))).sort((a, b) => pos.get(clave(a))! - pos.get(clave(b))!);
  return [...con, ...lista.filter((x) => !pos.has(clave(x)))];
}

/** Lo mínimo que hay que guardar para que `aplicarCambiosCatalogos(base, cambios)` dé `nueva`. */
export function diferenciaCatalogos(base: CatPerfil[], nueva: CatPerfil[]): CambiosCatalogos {
  const enBase = new Map(base.map((x) => [clave(x), x])), enNueva = new Set(nueva.map(clave));
  const c: CambiosCatalogos = {};
  const apagados = base.filter((x) => !enNueva.has(clave(x))).map(clave);
  if (apagados.length) c.apagados = apagados;
  const agregados = nueva.filter((x) => !enBase.has(clave(x)));
  if (agregados.length) c.agregados = agregados;
  for (const x of nueva) {
    const b = enBase.get(clave(x)); if (!b) continue;
    if (x.name !== b.name) (c.nombres ??= {})[clave(x)] = x.name;
    if (typeof x.inicio === 'boolean' && x.inicio !== b.inicio) (c.inicio ??= {})[clave(x)] = x.inicio;
  }
  const sin = sinOrden(base, c).map(clave), orden = nueva.map(clave);
  if (sin.join('|') !== orden.join('|')) c.orden = orden;
  return c;
}
export const sinCambios = (c?: CambiosCatalogos | null) => !c || !Object.keys(c).length;
