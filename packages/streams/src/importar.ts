import { IDIOMAS } from '@aionexus/modelo';
import { serviciosImportados, type DatosServicio } from './servicios.js';
import { ADDONS_INTEGRADOS, tiempoValido, type AddonGeneral, type Recurso, type TipoMedio } from './addons.js';

/**
 * Importa una configuración exportada de AIOStreams a preferencias de perfil de AIONexus.
 * - Addons incluidos → su id; personalizados → addon predeterminado existente con el mismo servidor, o uno nuevo.
 * - Los que no tiene quedan en «omitidos».
 * - Filtros y orden: AIONexus usa los suyos (idioma estricto, latino primero, 4K…); se informan, no se copian.
 * Las llaves no se devuelven en las preferencias: los servicios van aparte, para guardarlos cifrados si faltan.
 */
export interface AddonPropioImportado { id: string; nombre: string; url: string; timeout: number; opciones: Record<string, boolean> }
export interface ResultadoImportarStreams {
  preferencias: { addons: string[]; addonsSubtitulos: string[]; idiomas: string[]; resoluciones: string[]; idiomaEstricto: boolean };
  /** Addons personalizados que no existen todavía (se crean como predeterminados). */
  nuevos: AddonPropioImportado[];
  /** Addons predeterminados que ya existían, con el tiempo de espera que traía la configuración. */
  tiempos: { id: string; nombre: string; timeout: number }[];
  omitidos: { nombre: string; motivo: string }[];
  /** Lo que AIONexus resuelve a su manera (para mostrarlo en la revisión). */
  notas: string[];
  /** Plantilla de formato de AIOStreams (se ofrece aparte; por defecto no se usa). */
  formato?: { name: string; description: string };
  servicios: { id: string; nombre: string; datos: DatosServicio }[];
  /** Llaves que trae la configuración (proveedor → valor), además de TorBox. */
  valoresLlaves: Record<string, string>;
  /** Lista general de addons en el orden de AIOStreams, con qué se usa de cada uno. */
  generales: AddonGeneral[];
  /** Ediciones de catálogos de addons (renombrar, apagar, solo en Descubrir…), tal cual las guarda AIOStreams. */
  /** Catálogos de addons editados en AIOStreams, ya emparejados con su addon general. */
  catalogosAddons: { addon: string; catalogo: string; type: string; name: string; enabled: boolean; enInicio: boolean; revolver: boolean; posteres: boolean }[];
  /** Idiomas de subtítulos preferidos. */
  subtitulosPreferidos: string[];
}

const INCLUIDOS: Record<string, string> = { torrentio: 'torrentio', comet: 'comet', stremthruStore: 'stremthruStore', knaben: 'knaben', seadex: 'seadex', eztv: 'eztv', 'torrent-galaxy': 'torrent-galaxy', therarbg: 'therarbg' };
const SUBTITULOS = new Set(['opensubtitles', 'opensubtitles-v3-plus', 'subdl', 'subsource', 'aiosubtitle']);
const NO_DISPONIBLES: Record<string, string> = {
  zilean: 'necesita su propia instancia de Zilean', 'neko-bt': 'necesita llave de nekoBT', library: 'biblioteca de AIOStreams',
  prowlarr: 'necesita un Prowlarr propio', 'anime-kitsu': 'catálogos de anime (ya los da Metadatos)', 'the-pirate-bay': 'bloquea al servidor',
};
const IDIOMAS_VALIDOS = new Set(IDIOMAS.map((i) => i.id));

/** Tiempo máximo de espera de un addon (ms): el de la configuración, entre 2 s y 60 s. */
export const tiempoAddon = (v: unknown, defecto = 7000) => Math.max(2000, Math.min(Number(v) || defecto, 60000));
const slug = (t: string) => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'addon';
const servidorDe = (u: string) => { try { return new URL(u).hostname; } catch { return ''; } };

export function importarAIOStreams(cfg: Record<string, any>, existentes: { id: string; nombre: string; servidor: string }[]): ResultadoImportarStreams {
  if (!cfg || !Array.isArray(cfg.presets)) throw new Error('No es una configuración exportada de AIOStreams');
  const addons: string[] = [], subs: string[] = [], nuevos: AddonPropioImportado[] = [], omitidos: { nombre: string; motivo: string }[] = [];
  /** Tiempos de los addons predeterminados que ya existían (para igualarlos a la configuración importada). */
  const tiempos: { id: string; nombre: string; timeout: number }[] = [];
  const generales: AddonGeneral[] = [];
  /** Lo que se usa de cada addon (opciones de AIOStreams → AIONexus). */
  // instanceId del preset que se está leyendo → id general (para emparejar sus catálogos editados).
  let instancia = '';
  const porInstancia: Record<string, string> = {};
  const general = (id: string, nombre: string, o: any, defecto: number): AddonGeneral => {
    if (instancia) porInstancia[instancia] = id;
    const recursos = (Array.isArray(o.resources) ? o.resources : []).filter((x: string) => ['stream', 'catalog', 'meta', 'subtitles'].includes(x)) as Recurso[];
    const tipos = (Array.isArray(o.mediaTypes) ? o.mediaTypes : []).filter((x: string) => ['movie', 'series', 'anime'].includes(x)) as TipoMedio[];
    const integ = ADDONS_INTEGRADOS.find((x) => x.id === id);
    return { id, nombre, activo: true, timeout: tiempoValido(o.timeout, defecto),
      ...(integ ? { ofrece: integ.ofrece } : {}), ...(recursos.length ? { recursos } : {}), ...(tipos.length ? { tipos } : {}),
      ...(o.pinPosition === 'top' || o.pinPosition === 'bottom' ? { fijar: o.pinPosition } : {}),
      ...(o.libraryAddon ? { biblioteca: true } : {}), ...(o.formatPassthrough ? { formatoPropio: true } : {}), ...(o.resultPassthrough ? { mostrarTodo: true } : {}) };
  };
  const ids = new Set(existentes.map((e) => e.id));
  for (const p of cfg.presets) {
    if (!p?.enabled) continue;
    const o = p.options ?? {};
    const nombre = String(o.name ?? p.type).trim();
    instancia = String(p.instanceId ?? '');
    if (SUBTITULOS.has(p.type)) { subs.push(p.type); if (ADDONS_INTEGRADOS.some((x) => x.id === p.type)) generales.push(general(p.type, nombre, { ...o, resources: ['subtitles'] }, 8000)); continue; }
    if (INCLUIDOS[p.type]) { addons.push(INCLUIDOS[p.type]); generales.push(general(INCLUIDOS[p.type], nombre, o, 15000)); continue; }
    if (p.type === 'library' || p.type === 'anime-kitsu') { generales.push(general(p.type, nombre, o, 15000)); continue; }
    if (p.type === 'custom' || p.type === 'penguplay') {
      const url = String(o.manifestUrl ?? '');
      const host = servidorDe(url) || (p.type === 'penguplay' ? 'pengu.uk' : '');
      const ya = existentes.find((e) => e.servidor === host) ?? existentes.find((e) => slug(e.nombre) === slug(nombre));
      if (ya) { addons.push(`casa:${ya.id}`); if (o.timeout) tiempos.push({ id: ya.id, nombre: ya.nombre, timeout: tiempoAddon(o.timeout) }); generales.push(general(`custom:${ya.id}`, ya.nombre, o, 7000)); continue; }
      if (!url.startsWith('http')) { omitidos.push({ nombre, motivo: 'sin enlace de manifest' }); continue; }
      let id = slug(nombre); while (ids.has(id)) id += '-2';
      ids.add(id);
      const opciones = Object.fromEntries(['formatPassthrough', 'resultPassthrough'].filter((k) => o[k] === true).map((k) => [k, true]));
      nuevos.push({ id, nombre, url, timeout: tiempoAddon(o.timeout), opciones });
      addons.push(`casa:${id}`);
      generales.push(general(`custom:${id}`, nombre, o, 7000));
      continue;
    }
    omitidos.push({ nombre, motivo: NO_DISPONIBLES[p.type] ?? 'no disponible en AIONexus' });
  }
  const idiomas = (cfg.preferredLanguages ?? []).filter((l: string) => IDIOMAS_VALIDOS.has(l));
  if (!idiomas.includes('Original')) idiomas.push('Original');
  const resoluciones = (cfg.preferredResolutions ?? []).filter((r: string) => /^\d{3,4}p$/.test(r));
  // «Latino obligatorio salvo anime» (expresión requerida) = idioma estricto de AIONexus.
  const estricto = (cfg.requiredStreamExpressions ?? []).some((e: any) => e?.enabled && /language\([^)]*Latino/.test(String(e.expression)));
  const notas: string[] = [];
  if ((cfg.excludedQualities ?? []).length) notas.push(`Calidades excluidas (${cfg.excludedQualities.join(', ')}): AIONexus las manda al final en vez de ocultarlas.`);
  if (cfg.sortCriteria) notas.push('Orden: AIONexus usa el suyo (idioma verificado, latino en 4K primero, listo en TorBox, tamaño).');
  if ((cfg.preferredStreamExpressions ?? []).length) notas.push('Expresiones preferidas: equivalen al orden por idioma de AIONexus.');
  if (cfg.size) notas.push('Límites de tamaño: no se copian (AIONexus no oculta por tamaño).');
  const fid = cfg.formatter?.id, ov = cfg.formatter?.definitions?.overrides?.[fid] ?? (fid === 'custom' ? cfg.formatter?.definitions?.custom : undefined);
  return {
    preferencias: { addons: [...new Set(addons)], addonsSubtitulos: [...new Set(subs)], idiomas: idiomas.length ? idiomas : ['Original'], resoluciones: resoluciones.length ? resoluciones : ['2160p', '1080p', '720p'], idiomaEstricto: estricto },
    nuevos, tiempos, omitidos, notas, generales,
    catalogosAddons: (Array.isArray(cfg.catalogModifications) ? cfg.catalogModifications : []).flatMap((m: any) => {
      const id = String(m?.id ?? ''), punto = id.indexOf('.');
      const inst = Object.keys(porInstancia).find((k) => id.startsWith(k));
      if (punto < 0 || !inst) return [];
      return [{ addon: porInstancia[inst], catalogo: id.slice(punto + 1), type: String(m.type), name: String(m.name ?? id), enabled: m.enabled !== false,
        enInicio: m.onlyOnDiscover !== true, revolver: m.shuffle === true, posteres: m.usePosterService === true }];
    }),
    subtitulosPreferidos: Array.isArray(cfg.preferredSubtitles) ? cfg.preferredSubtitles : [],
    valoresLlaves: Object.fromEntries(([['tmdb', cfg.tmdbApiKey], ['tvdb', cfg.tvdbApiKey]] as [string, unknown][]).filter(([, v]) => typeof v === 'string' && v.trim().length >= 8).map(([k, v]) => [k, String(v).trim()])),
    ...(ov?.name || ov?.description ? { formato: { name: String(ov.name ?? '').slice(0, 4000), description: String(ov.description ?? '').slice(0, 8000) } } : {}),
    servicios: serviciosImportados(cfg),
  };
}
