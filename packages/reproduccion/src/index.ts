/**
 * Reproducción: ordena los streams de AIOStreams core según las reglas del perfil y,
 * si hay un Verificador, según las pistas reales de cada archivo.
 * Orden portado de aioproxy (stream_group, lat_res_bucket, _src, _vtier, process_streams).
 */
import type { Especificacion, Verificador, Preferencias } from '@aionexus/modelo';
import { idiomaDePista, nombreDiceIdioma, nombreDiceLatino, LATINO_EXPLICITO } from './idioma.js';
import { hermano, idiomaPropio } from '@aionexus/modelo';
export * from './idioma.js';
import { REGLAS_ADDON, reglaDe, type ReglaAddon } from './reglas.js';
export * from './reglas.js';
import { idiomasDeSubtitulos, soloSubtitulos } from './aviso.js';
export * from './aviso.js';

/** Datos que Reproducción agrega a cada stream (no se envían al cliente). */
export interface Analisis {
  /** Idiomas de audio verificados (null = sin verificar). */
  audio: string[] | null;
  /** Subtítulos verificados para mostrar («Latino», «Latino (forzados)», «English»…); null = sin verificar. */
  subs: string[] | null;
  /** Subtítulos completos (no forzados) verificados en el idioma principal. */
  subsPrincipal: boolean;
  forzadosPrincipal: boolean;
  capitulos: 0 | 1 | 2; // 2 = con intro/outro marcadas
  sospechoso: boolean;  // ejecutables junto al video
  grupo: number;
}

type PS = any; // ParsedStream de core (se tipa débil para no acoplar a su esquema interno)

const hashDe = (s: PS): string | undefined => s?.torrent?.infoHash?.toLowerCase();
const nombreDe = (s: PS): string => [s?.filename, s?.folderName, s?.parsedFile?.title].filter(Boolean).join(' ');

/** Más de 4K (8K): casi ningún equipo lo reproduce, y al leer el nombre se redondea a 2160p. */
export const masDe4K = (nombre: string): boolean => /(?<![a-z\d])(4320[pi]?|7680 ?x ?4320|8k)(?![a-z\d])/i.test(nombre) && !/(?<![a-z\d])(2160p?|1440p|1080p|4k)(?![a-z\d])/i.test(nombre);

export interface Contexto { anime?: boolean; origenEspana?: boolean; reglas?: ReglaAddon[] }

export function analizar(s: PS, spec: Especificacion | undefined, principal: string, cx: Contexto = {}): Analisis {
  const porNombre = nombreDiceLatino(nombreDe(s));
  let subs: string[] | null = null;
  let audio: string[] | null = null, subsPrincipal = false, forzadosPrincipal = false, capitulos: 0 | 1 | 2 = 0, sospechoso = false;
  if (spec) {
    audio = [...new Set((spec.audio ?? []).map((t) => idiomaDePista(t, porNombre)).filter(Boolean) as string[])];
    const completos = new Set<string>(), forzados = new Set<string>();
    for (const t of spec.subs ?? []) {
      const l = idiomaDePista(t);
      if (l) (t.forced ? forzados : completos).add(l);
    }
    subs = [...completos, ...[...forzados].filter((l) => !completos.has(l)).map((l) => `${l} (forzados)`)];
    for (const t of spec.subs ?? []) {
      if (idiomaDePista(t, porNombre) !== principal) continue;
      if (t.forced) forzadosPrincipal = true; else subsPrincipal = true;
    }
    capitulos = spec.chapters?.intro || spec.chapters?.outro ? 2 : (spec.chapters?.n ?? 0) > 0 ? 1 : 0;
    sospechoso = (spec.exec?.length ?? 0) > 0;
  }
  // Core separa «Portuguese (Brazil)»; las pistas solo dicen portugués.
  const declarado: string[] = (s?.parsedFile?.languages ?? []).map((l: string) => (l === 'Portuguese (Brazil)' ? 'Portuguese' : l));
  let declaraPrincipal = declarado.includes(principal) || (principal === 'Latino' && (porNombre || LATINO_EXPLICITO.test(nombreDe(s))));
  // Reglas del addon (solo sin verificar: lo verificado manda).
  const regla = reglaDe(s, cx.reglas ?? REGLAS_ADDON);
  let dudoso = false;
  if (regla && principal === 'Latino') {
    if (regla.idiomasEnIndexador && LATINO_EXPLICITO.test(String(s?.indexer ?? ''))) declaraPrincipal = true;
    if (regla.latinoSiDice) declaraPrincipal = new RegExp(regla.latinoSiDice, 'i').test(nombreDe(s));
    if (regla.siempreLatino) { declaraPrincipal = !soloSubtitulos(nombreDe(s)); dudoso = !declaraPrincipal; }
    if (regla.latinoSoloSiArchivo && declaraPrincipal && !LATINO_EXPLICITO.test(String(s?.filename ?? ''))) { declaraPrincipal = false; dudoso = true; }
  }
  if (cx.anime && principal !== 'Japanese' && !porNombre && (s?.parsedFile?.idiomasDeSubs || (declaraPrincipal && declarado.includes(principal) && idiomasDeSubtitulos(nombreDe(s), declarado)))) {
    declaraPrincipal = false; dudoso = true;
  }
  // Grupos (menor = antes): 0 verificado con audio principal; 1 declara audio principal;
  // 2 verificado japonés + subtítulos completos en el idioma principal; 3 el resto. Ejecutables: +0.5.
  let grupo = 3;
  if (audio) grupo = audio.includes(principal) ? 0 : audio.includes('Japanese') && subsPrincipal ? 2 : 3;
  else if (declaraPrincipal) grupo = 1;
  else if (dudoso) grupo = 2.6; // anuncia latino sin confirmarlo: debajo de japonés+subs verificado
  const idiomas = audio ?? declarado;
  // Título de España: su castellano es el audio original → después de lo latino, antes del resto.
  if (grupo >= 2 && cx.origenEspana && idiomas.includes('Spanish')) grupo = 1.5;
  // Anime con japonés declarado (sin verificar subtítulos): debajo de lo verificado.
  else if (grupo === 3 && cx.anime && !audio && declarado.includes('Japanese')) grupo = 2.5;
  if (sospechoso) grupo += 0.5;
  if (masDe4K(String(s?.filename || nombreDe(s)))) grupo = 8.5; // solo si no hay otra cosa
  // «Agarrar» y similares: no reproducen, piden la descarga; siempre al final.
  if (regla?.alFinalSiUrl && new RegExp(regla.alFinalSiUrl, 'i').test(String(s?.url ?? ''))) grupo = 9;
  return { audio, subs, subsPrincipal, forzadosPrincipal, capitulos, sospechoso, grupo };
}

/** 0 = 1080p/4K, 1 = 720p, 1.5 = sin dato, 2 = menor. Entre fuentes en el idioma principal, la resolución pesa más que la verificación. */
/** Grabación de cine u otra fuente pobre (CAM, TS, telesync, screener). */
export function fuentePobre(s: PS): boolean {
  return /\b(cam|hdcam|ts|hdts|telesync|tc|telecine|scr|screener)\b/i.test(String(s?.parsedFile?.quality || ''));
}

const DE_CINE = /\b(hd|hq)?(cam|ts|tc)(rip)?\b|\b(hd)?ts? ?scr\b|telesync|telecine/i;
/** Imagen o sonido grabados en una sala (CAM, TS, TC) o audio de micrófono (MIC). */
export function grabadaEnCine(s: PS, titulo = ''): boolean {
  const limpio = (x: unknown) => String(x ?? '').replace(/[._\-\[\]()]+/g, ' ');
  const texto = [s?.filename, s?.folderName, s?.parsedFile?.title, s?.parsedFile?.quality].map(limpio).join(' ');
  return DE_CINE.test(texto) || (/\bmic\b/i.test(texto) && !/\bmic\b/i.test(limpio(titulo)));
}

/** Dentro de 1080p+: 4K primero. */
export function rangoResolucion(s: PS): number {
  const r = String(s?.parsedFile?.resolution || '').toLowerCase();
  return /2160|4k/.test(r) ? 0 : /1440/.test(r) ? 1 : 2;
}

export function cubetaResolucion(s: PS): number {
  if (fuentePobre(s)) return 1.8; // debajo de un 720p de verdad
  const r = String(s?.parsedFile?.resolution || '').toLowerCase();
  if (/2160|1440|1080|4k/.test(r)) return 0;
  if (/720/.test(r)) return 1;
  if (!r || r === 'unknown') return 1.5;
  return 2;
}

/** 0 Remux, 1 Blu-ray (1080p+), 2 lo demás. */
export function nivelFuente(s: PS): number {
  const q = String(s?.parsedFile?.quality || '');
  if (/remux/i.test(q)) return 0;
  if (/blu-?ray|bdrip|brrip/i.test(q) && cubetaResolucion(s) === 0) return 1;
  return 2;
}

/** Riqueza de la verificación: forzados en el idioma principal > intro/outro > capítulos > verificado > sin verificar. */
export function nivelVerificacion(a: Analisis): number {
  if (a.forzadosPrincipal) return { 2: 0, 1: 1, 0: 2 }[a.capitulos];
  if (a.capitulos === 2) return 3;
  if (a.capitulos === 1) return 4;
  return a.audio ? 5 : 6;
}

export function clave(s: PS, a: Analisis): (number)[] {
  const g = a.grupo;
  // Latino: resolución (1080p+ juntos frente a 720p, y dentro 4K antes), luego verificado vs declarado;
  // a igual resolución, Remux > Blu-ray > WEB.
  const idioma = g < 2 ? [0, cubetaResolucion(s), rangoResolucion(s), g] : [g, 0, rangoResolucion(s), g];
  return [...idioma, nivelFuente(s), nivelVerificacion(a), s?.service?.cached ? 0 : 1, -(s?.size || 0)];
}

const comparar = (x: number[], y: number[]) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };

/**
 * Ordena (y enriquece) los ParsedStream de core. Si hay verificador, las pistas verificadas
 * reemplazan los idiomas declarados en parsedFile.languages para que el formateador muestre lo real.
 */
/**
 * Películas: descarta archivos que declaran un año a más de `tolerancia` del pedido
 * (respaldo del filtro de año de core). Sin año declarado se conservan.
 */
/** Último año de un rango «2017-2021» (o el único). */
const finS = (m: RegExpMatchArray) => Number(m[2] ?? m[1]);

export function filtrarAnio(streams: PS[], tipo: string, anio?: number, tolerancia = 1, anioFin?: number): PS[] {
  if (!anio || (tipo !== 'movie' && tipo !== 'series')) return streams;
  // Series: el año del archivo debe caer entre el estreno y el final (o hoy si sigue en emisión).
  const fin = tipo === 'series' ? (anioFin ?? new Date().getFullYear()) : anio;
  return streams.filter((s) => {
    const y = String(s?.parsedFile?.year ?? '');
    const m = y.match(/^(\d{4})(?:-(\d{4}))?$/);
    if (!m) return true;
    const ini = Number(m[1]);
    return ini <= fin + tolerancia && finS(m) >= anio - tolerancia;
  });
}

/** Temporada declarada en español («T4», «Temporada 4») que core no interpreta. Rango o varias → null. */
const TEMP_ES = /(?<![A-Za-z0-9])(?:T|Temporada[\s._-]*)0*(\d{1,2})(?![0-9A-Za-z])/gi;
export function temporadaEspanol(nombre: string): number | null {
  if (/(?<![A-Za-z0-9])T\d{1,2}\s*(?:-|a|al)\s*T?\d{1,2}(?![0-9])/i.test(nombre)) return null;
  const vistas = new Set([...nombre.matchAll(TEMP_ES)].map((m) => Number(m[1])));
  return vistas.size === 1 ? [...vistas][0] : null;
}

/** Series: descarta archivos/carpetas que declaran en español otra temporada. */
export function filtrarTemporada(streams: PS[], temporada?: number, alternas: number[] = []): PS[] {
  if (temporada == null) return streams;
  const validas = new Set([temporada, ...alternas]);
  return streams.filter((s) => {
    const t = temporadaEspanol([s?.folderName, s?.filename].filter(Boolean).join(' / '));
    return t == null || validas.has(t);
  });
}

/** Rango de episodios («E01-11») ofrecido para un episodio puntual. */
const RANGO_EP = /\bE\d{1,3}\s*-\s*\d{1,3}\b/i;
const ANIO_RE = /(?<![0-9])(?:19|20)\d\d(?![0-9])/;
const MARCA_SERIE = /(?<![a-z0-9])(?:s\d{1,2}(?:e\d{1,3})?|e\d{1,4}|ep\d{1,4}|\d{1,2}x\d{1,3}|seasons?|temporadas?|complete|completa|batch|vol(?:ume)?s?)(?![a-z0-9])|\s-\s\d{1,4}(?:\D|$)/i;
const SXXEYY = /\bS0*(\d{1,3})E0*(\d{1,4})\b/i;

/** Archivo que parece película suelta (año y ningún marcador de episodio/temporada/pack). */
export function pareceArchivoDePelicula(nombreArchivo: string): boolean {
  const fn = nombreArchivo.replace(/[._]/g, ' ');
  return !!fn && ANIO_RE.test(fn) && !MARCA_SERIE.test(fn);
}

/** Material adicional de una temporada (no es un episodio). */
const EXTRA = /(?<![a-z0-9])(?:extras?|featurettes?|bonus|behind[ ._-]the[ ._-]scenes|making[ ._-]of|deleted[ ._-]scenes|ncop|nced|S00E\d{1,3})(?![a-z0-9])/i;
export function esExtra(nombre: string, titulo = ''): boolean {
  return EXTRA.test(nombre) && !EXTRA.test(titulo); // la serie «Extras» no cuenta
}

/** Temporadas que declara un pack («… S01 (BD 1080p)»); rangos «S01-S03» y episodios sueltos no cuentan. */
const PACK_T = /(?<![A-Za-z0-9])(?<!-\s*)S0*(\d{1,2})(?![0-9Ee]|\s*-\s*S?\d)/gi;
export function temporadasDePack(nombre: string): number[] {
  if (SXXEYY.test(nombre)) return [];
  return [...new Set([...nombre.matchAll(PACK_T)].map((m) => Number(m[1])))];
}

export interface Pedido { temporada?: number; episodio?: number; titulo?: string; /** Temporadas del mismo episodio en otras numeraciones. */ temporadasAlternas?: number[]; /** Temporada que deben declarar los packs (numeración IMDb/TVDB), si se conoce. */ temporadaPacks?: number | null }

/** Descartes por forma del archivo (portado de is_movie_ambiguous_reject y declared_wrong_season_pack). */
export function descartarPorForma(s: PS, tipo: string, pedido: Pedido = {}): boolean {
  const archivo = String(s?.filename || '');
  const todo = [s?.folderName, archivo].filter(Boolean).join(' / ');
  if (tipo === 'movie') return SXXEYY.test(todo);                 // pidió película y es un episodio
  if (tipo === 'series') {
    if (RANGO_EP.test(todo) || (!!archivo && pareceArchivoDePelicula(archivo))) return true;
    const { temporada, episodio } = pedido;
    if (temporada != null && temporada !== 0 && esExtra(todo, pedido.titulo)) return true;
    // Pack de otra temporada (en anime largo la numeración de temporadas cambia según la fuente: no aplica).
    if (temporada != null && !(episodio != null && episodio >= 100)) {
      const ts = temporadasDePack(todo);
      if (ts.length && !ts.includes(pedido.temporadaPacks ?? temporada)) return true;
    }
  }
  return false;
}

/** Servidores que nunca reproducen (aioproxy BLOCKED_STREAM_HOSTS). Ampliable con AIONEXUS_HOSTS_BLOQUEADOS=a,b. */
export const HOSTS_BLOQUEADOS = ['player.zilla-networks.com', ...String(process.env.AIONEXUS_HOSTS_BLOQUEADOS ?? '').split(',').map((h) => h.trim()).filter(Boolean)];
const hostBloqueado = (s: PS, hosts: string[]) => { let u = String(s?.url ?? ''); try { u = decodeURIComponent(u); } catch { /* tal cual */ } return hosts.some((h) => u.includes(h)); };

export interface OpcionesOrden { /** Película que sigue en cines: solo versiones con el audio comprobado y sin grabaciones de sala. */ enCines?: boolean; /** Pistas ya leídas de versiones sin hash. */ specsPorStream?: Map<PS, Especificacion>; tipo?: string; anio?: number; anioFin?: number; temporada?: number; temporadasAlternas?: number[]; temporadaPacks?: number | null; episodio?: number; titulo?: string; anime?: boolean; origenEspana?: boolean; reglas?: ReglaAddon[]; hostsBloqueados?: string[] }

export async function ordenar(entrada: PS[], prefs: Preferencias, verificador?: Verificador, op: OpcionesOrden = {}): Promise<{ streams: PS[]; analisis: Map<PS, Analisis> }> {
  let streams = filtrarTemporada(filtrarAnio(entrada, op.tipo ?? '', op.anio, 1, op.anioFin), op.tipo === 'series' ? op.temporada : undefined, op.temporadasAlternas)
    .filter((s) => !descartarPorForma(s, op.tipo ?? '', { temporada: op.temporada, episodio: op.episodio, titulo: op.titulo, temporadasAlternas: op.temporadasAlternas, temporadaPacks: op.temporadaPacks }))
    .filter((s) => !reglaDe(s, op.reglas ?? REGLAS_ADDON)?.excluir)
    .filter((s) => !hostBloqueado(s, op.hostsBloqueados ?? HOSTS_BLOQUEADOS));
  const principal = prefs.idiomas[0] || 'Original', propio = idiomaPropio(prefs.idiomas), otro = hermano(propio);
  let specs: Record<string, Especificacion> = {};
  if (verificador) {
    const hashes = [...new Set(streams.map(hashDe).filter(Boolean) as string[])];
    const nombres = Object.fromEntries(streams.filter(hashDe).map((s) => [hashDe(s)!, nombreDe(s)]));
    specs = await verificador.especificaciones(hashes, nombres).catch(() => ({}));
  }
  const analisis = new Map<PS, Analisis>();
  for (const s of streams) {
    const spec = specs[hashDe(s) ?? ''] ?? op.specsPorStream?.get(s);
    const a = analizar(s, spec, principal, { anime: op.anime, origenEspana: op.origenEspana, reglas: op.reglas });
    analisis.set(s, a);
    // Idiomas que en realidad son de los subtítulos: que no se muestren como audio.
    if (!a.audio && a.grupo === 2.6 && op.anime && s.parsedFile && !s.parsedFile.idiomasDeSubs && idiomasDeSubtitulos(nombreDe(s), s.parsedFile.languages ?? []))
      s.parsedFile = { ...s.parsedFile, languages: [], subtitles: [propio], idiomasDeSubs: true };
    // Solo lo que importa. Audio: el idioma de la persona y japonés (o su otra variante, o el primero); subtítulos:
    // solo los de su idioma, con «forzados» si es el caso. Sin lista de 10 idiomas.
    if (a.audio?.length && s.parsedFile) {
      const ver = [...new Set([propio, 'Japanese'])].filter((l) => a.audio!.includes(l));
      s.parsedFile = { ...s.parsedFile, languages: ver.length ? ver : otro && a.audio.includes(otro) ? [otro] : [a.audio[0]] };
    }
    if (a.subs && s.parsedFile) {
      const suyos = [propio, ...(otro ? [otro] : [])].map((l) => a.subs!.includes(l) ? l : a.subs!.includes(`${l} (forzados)`) ? `${l} (forzados)` : null).filter(Boolean) as string[];
      s.parsedFile = { ...s.parsedFile, subtitles: suyos.slice(0, 1) };
    }
  }
  // Antes que el idioma: si no, las que solo anuncian el idioma quitan a las comprobadas y luego no queda ninguna.
  if (op.enCines) streams = streams.filter((s) => analisis.get(s)!.audio != null && !grabadaEnCine(s, op.titulo));
  // Idioma estricto: solo grupos útiles (principal, japonés+subs, castellano de España, anime japonés).
  if (prefs.idiomaEstricto) {
    const utiles = streams.filter((s) => analisis.get(s)!.grupo < 3 || analisis.get(s)!.grupo === 9);
    if (utiles.length) streams = utiles;
  }
  // «Agarrar» (regla de aioproxy): se ocultan si ya hay audio principal verificado o una
  // copia local (regla `local`); en anime con subtítulos verificados en el idioma principal, solo quedan las de audio principal.
  const hayVerificado = streams.some((s) => analisis.get(s)!.audio?.includes(principal));
  const hayLocal = streams.some((s) => !!reglaDe(s, op.reglas ?? REGLAS_ADDON)?.local);
  const subsVerificados = op.anime && streams.some((s) => analisis.get(s)!.subsPrincipal);
  streams = streams.filter((s) => {
    if (analisis.get(s)!.grupo !== 9) return true;
    if (hayVerificado || hayLocal) return false;
    return !subsVerificados || (principal === 'Latino' ? LATINO_EXPLICITO.test(nombreDe(s)) : nombreDiceIdioma(nombreDe(s), principal));
  });
  // Último recurso: fuera si otro addon ya trae algo en el idioma principal.
  const ultimo = (s: PS) => !!reglaDe(s, op.reglas ?? REGLAS_ADDON)?.ultimoRecurso;
  if (streams.some((s) => !ultimo(s) && analisis.get(s)!.grupo < 2)) streams = streams.filter((s) => !ultimo(s));
  // Auto nunca elige «Agarrar» (pide una descarga, no reproduce).
  if (prefs.modo === 'auto') streams = streams.filter((s) => analisis.get(s)!.grupo !== 9);
  const orden = streams.map((s, i) => ({ s, k: [...clave(s, analisis.get(s)!), i] }));
  orden.sort((x, y) => comparar(x.k, y.k));
  return { streams: orden.map((o) => o.s), analisis };
}
