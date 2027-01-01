/** Cliente del servicio externo de TV. */
export interface EstadoTv {
  listas: string[];
  propias: boolean;
  estado: Record<string, { entradas?: number; error?: string }>;
  at?: number;
  canales: number;
  fuentes: number;
}

const base = () => (process.env.TVMX_URL || '').replace(/\/+$/, '');
export const tvConfigurada = () => !!base() && !!process.env.TVMX_TOKEN;

async function pedir(cuerpo?: unknown): Promise<EstadoTv | null> {
  if (!tvConfigurada()) return null;
  const r = await fetch(`${base()}/interno/listas`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { 'x-internal-token': process.env.TVMX_TOKEN!, 'content-type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  return r?.ok ? ((await r.json().catch(() => null)) as EstadoTv | null) : null;
}

export async function estadoTv() {
  const estado = await pedir();
  return estado && Array.isArray(estado.listas) && estado.listas.every(l => typeof l === 'string') ? estado : null;
}

/** Solo ofrece el filtro si el servicio ya lo utiliza. */
export function filtroExterno(listas: string[]) {
  for (const lista of listas) {
    const { pais } = leerListaExterna(lista);
    if (pais) return pais;
  }
}
export const guardarListasTv = (listas: string[]) => pedir({ listas });

/** El prefijo heredado solo tiene sentido en el servicio externo. */
export function leerListaExterna(valor: string) {
  const texto = valor.trim();
  const pais = /^MX\|/i.test(texto) ? texto.slice(0, 2).toUpperCase() : undefined;
  return { url: pais ? texto.slice(3).trim() : texto, pais };
}

export function listaValida(valor: string): string | null {
  const { url, pais } = leerListaExterna(valor);
  if (!/^https?:\/\/\S+$/i.test(url) || !URL.canParse(url)) return null;
  return pais ? `${pais}|${url}` : url;
}

type SeleccionTv = { listas: { url: string; filtrar?: boolean }[]; paises: string[] };

/** Conserva las decisiones locales. Entre duplicados externos prima el filtro heredado. */
export function traerListasTv(actual: SeleccionTv, externas: readonly string[]) {
  const locales = new Set(actual.listas.map(l => l.url));
  const nuevas = new Map<string, string | undefined>();
  for (const valor of externas) {
    if (typeof valor !== 'string' || !listaValida(valor)) continue;
    const { url, pais } = leerListaExterna(valor);
    if (!locales.has(url)) nuevas.set(url, pais ?? nuevas.get(url));
  }
  const paises = new Set(actual.paises);
  const listas = [...actual.listas];
  for (const [url, pais] of nuevas) {
    if (pais) paises.add(pais);
    listas.push(pais ? { url, filtrar: true } : { url });
  }
  return { cantidad: nuevas.size, listas, paises: [...paises] };
}
