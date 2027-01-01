import { registrarImagenes, enviarImagen } from './arte-anterior.js';
import { CacheDisco } from '@aionexus/cache';
import { createHash, randomBytes } from 'node:crypto';
import { DATA, SECRET_KEY, PUERTO, BASE_URL, PANEL_CLAVE, CLAVE_INTEGRADOS } from './config.js';
import { directa } from './local.js';
import { Portadas } from '@aionexus/portadas';
import { completar } from './completar.js';
import { admitePortada, registrarPortadas } from './portadas.js';
import { registrarPanel } from './panel.js';
import { Sesiones } from '@aionexus/sesiones';
import { Cuentas } from '@aionexus/cuentas';
import { CopiasNuvio, ClienteNuvio, type SesionNuvio } from '@aionexus/int-nuvio';
import { cerrarBases } from '@aionexus/sqlite';
import Fastify, { type FastifyRequest, type FastifyReply } from 'fastify';
import { Readable } from 'node:stream';
import path from 'node:path';
import fs from 'node:fs';
import { Perfiles } from '@aionexus/perfiles';
import { SERVICIOS, claveServicio, leerServicio, leerGenerales, usarAddonsEnPausa, catalogoDeAddon, pedirAddon, pedirPorSalida, usarSalidas, iniciarStreams, leerSalidas, enlaceAddon, iniciarAnimeStreams, adelantarDatos, cerrarStreams, streamsDePerfil, subtitulosDePerfil, registrarAddonPropio, manifestIntegrado, streamsIntegrado } from '@aionexus/streams';
import { ANIME_NUEVO, titulosRomaji, configurarDescripciones, CALENDARIO, COLECCIONES, calendario, ponerRegion, soloLatino, ocultarVisto, filtrarLatino, usarNuvio, defsDePerfil, tituloLocal, recursosArte, ficha, idPorTitulo, catalogo, catalogosManifest, limpiar, idParaStreams, episodiosEmitidos, edadEstreno, especialComoPelicula, equivalentesEpisodio, siguienteEpisodio, iniciarMapeosAnime, configurarAnime, usaAnime, renovarFuente, titulosDe, enCines, CATALOGO_BUSQUEDA } from '@aionexus/metadatos';
import { registrarPistasArte, reescribir, miniaturas, fotograma, valoracionesGuardadas, type Resenas, respuestaPoster } from '@aionexus/arte';
import { ordenar, cargarReglas, reglaDe, masDe4K } from '@aionexus/reproduccion';
import { registrarCloudstream } from './cloudstream.js';
import { enlaceTorbox } from '@aionexus/int-torbox';
import { Salud } from '@aionexus/salud';
import { Medios, reservas, Fallo, depurarDirectos, esDirecto, esDirectoCore, seCompruebaCore, sinDirectosCaidos, elegirSubtitulos, lectorDeTextos, idiomasIntegrados, sondear, Relevo, atadoALaRed, esPublica } from '@aionexus/medios';
import type { TextoSub } from '@aionexus/medios';
import { Registro } from '@aionexus/registro';
import { Cifrador } from '@aionexus/cifrado';
import { agregarTextos } from '@aionexus/ui';
import { cargarExtensiones, unirPatrones, type PedidoCombinado } from './extensiones.js';
import { limpiarSalida, registroHttp } from './registros.js';
import { ponerFormato, ponerZona, zona } from './zona.js';
import { addonsInstalados, claveTv, registrarTv } from './tv-incluida.js';
import { MotorTv } from '@aionexus/tv';
import { Precalentamiento } from './precalentamiento.js';
import { LlavesAddons } from './llaves-addons.js';
import { ListasFinales, VIDA_DIRECTOS, VIDA_FINAL, renovarCada, repartir, horaLocal } from './listas-finales.js';
import type { Especificacion, Verificador } from '@aionexus/modelo';

const extensiones = await cargarExtensiones();
for (const x of extensiones) agregarTextos(x.textos ?? {});
/** Identifica a las peticiones que se hace el propio servidor; cambia en cada arranque. */
const CLAVE_INTERNA = randomBytes(24).toString('hex');
/** Lo que aportan las extensiones. Sin ninguna, estas funciones no hacen nada. */
const disponibilidadPropia = extensiones.find((x) => x.disponibilidad)?.disponibilidad;
const disponibilidad = disponibilidadPropia ?? (async () => ({}));
const versionPropia = (url: string) => { for (const x of extensiones) { const v = x.resolver?.(url); if (v) return v; } return null; };
const tienenVersiones = async (id: string) => (await Promise.all(extensiones.map((x) => x.tieneVersiones?.(id).catch(() => false)))).some(Boolean);
const avisarRecibidas = async (id: string, versiones: any[]) => (await Promise.all(extensiones.map((x) => x.recibidas?.(id, versiones) ?? 0))).reduce((a, b) => a + b, 0);
const combinar = async (o: PedidoCombinado) => { for (const x of extensiones) { const r = await x.combinar?.(o).catch(() => null); if (r) return r; } return null; };
async function pistasPropias(ss: any[]): Promise<Map<any, Especificacion>> {
  return new Map((await Promise.all(extensiones.map((x) => x.pistas?.(ss)))).flatMap((m) => [...(m ?? [])]));
}
/** Salud de fuentes medida con el tráfico real (ver panel → Fuentes). */
const salud = new Salud(path.join(DATA, 'salud.db'));
setInterval(() => salud.podar(7), 6 * 3600e3).unref();
/** Últimas pistas verificadas de cada archivo: si el verificador no contesta a tiempo, se usan estas (y sobreviven a reinicios). */
const pistasGuardadas = new CacheDisco<any>(path.join(DATA, 'pistas.db'), { vida: 30 * 86400e3, maximo: 60000 });
const medirVerificador = (v?: Verificador): Verificador | undefined => v && {
  ...v, especificaciones: async (h, n) => {
    const out = { ...await salud.medir('Verificador de audio', () => v.especificaciones(h, n)) };
    for (const x of h) {
      if (out[x]) { if (Date.now() - (pistasGuardadas.momento(x) ?? 0) > 86400e3) pistasGuardadas.guardar(x, out[x]); }
      else { const g = pistasGuardadas.obtener(x)?.valor; if (g) out[x] = g; }
    }
    return out;
  },
};
const verificador = medirVerificador(extensiones.find((x) => x.verificador)?.verificador);
/** Reproducción propia (URL opaca), sondeo de archivos y subtítulos de reemplazo. */
usarSalidas(() => ({
  salidas: leerSalidas(perfiles.credencialDe('salidas', '')),
  generales: leerGenerales(perfiles.credencialDe('addons-generales', '') ?? undefined) ?? [],
  enlace: (id) => enlaceAddon({ [`addon:${id.slice(7)}`]: perfiles.credencialDe(`addon:${id.slice(7)}`, '') ?? undefined }, id),
}), iniciarStreams);
const medios = new Medios({
  fetch: pedirPorSalida,
  ruta: path.join(DATA, 'medios.db'), cifrador: new Cifrador(SECRET_KEY, 'aionexus/medios'),
  dirReemplazos: process.env.SUBS_REEMPLAZO_DIR || path.join(DATA, 'sub-overrides'),
  medir: (f, fn) => salud.medir(f, fn),
  // Versiones de una extensión: se resuelven con TorBox (solo si siguen en caché) y la llave del perfil.
  resolverPropio: async (url, perfilId, identidad, signal) => {
    const x = versionPropia(url);
    if (!x) return undefined;
    const llave = perfiles.credenciales(perfilId).torbox;
    return llave ? salud.medir('TorBox', () => enlaceTorbox(llave, x.hash, x.archivo, x.temporada, x.episodio, { identidad, signal })) : null;
  },
  // «Agarrar» pide una descarga: se manda tal cual, sin sondearlo ni combinarlo.
  noEnvolver: unirPatrones(/\/[a-z]+\/grab\b/i, extensiones),
  alError: (msg, e: any) => app.log.warn({ err: e?.message ?? String(e) }, msg),
});
setInterval(() => medios.podar(), 6 * 3600e3).unref();
const relevo = new Relevo({ cifrador: new Cifrador(SECRET_KEY, 'aionexus/relevo') });
/** Bitácora (panel → Registro). */
const registro = new Registro(path.join(DATA, 'registro.db'));
setInterval(() => registro.podar(90), 24 * 3600e3).unref();
const anotarError = (p: { id: string } | null, que: string, e: any) =>
  registro.anotar({ tipo: 'error', quien: 'Sistema', perfilId: p?.id, que, detalle: String(e?.message ?? e) }, 10 * 60e3);
const baseDe = (token: string) => `${BASE_URL}/p/${token}`;
/** Título producido en España (para aceptar su castellano original). Usa la ficha de AIOMetadata (en caché). */
async function origenEspana(p: any, type: string, id: string): Promise<boolean> {
  const base = id.split(':').slice(0, id.startsWith('tmdb:') ? 2 : 1).join(':');
  const r = await ficha(p, perfiles.credenciales(p.id), type, base).catch(() => null);
  const paises = [r?.meta?.country, ...(r?.meta?.countries ?? [])].join(' ');
  const ok = /espa[ñn]a|spain|\bES\b/i.test(paises);
  app.log.info({ id, ok, paises }, 'origen España');
  return ok;
}
/** Temporada pedida en ids «tt…:S:E» o «tmdb:…:S:E». */
const episodioDeId = (id: string) => { const p = id.split(':'); const n = Number(p[p.length - 1]); return p.length >= 3 && Number.isFinite(n) ? n : undefined; };
/** Reglas por addon (las predeterminadas + data/reglas-addon.json si existe). */
const REGLAS = cargarReglas(path.join(DATA, 'reglas-addon.json'), extensiones.flatMap((x) => x.reglas ?? []));
const temporadaDeId = (id: string) => { const p = id.split(':'); const n = Number(p[p.length - 2]); return p.length >= 3 && Number.isFinite(n) ? n : undefined; };

const perfiles = new Perfiles(path.join(DATA, 'aionexus.db'), SECRET_KEY);
// «Recomendado para ti»: la cuenta de Nuvio conectada en el panel y el perfil de Nuvio de cada perfil.
/** Cliente de la cuenta de Nuvio del perfil y su perfil de Nuvio (null si no está conectado). */
const nuvioDePerfil = (perfilId: string): { cliente: ClienteNuvio; indice: number } | null => {
  const cuenta = perfiles.cuentaDe(perfilId), indice = perfiles.nuvioDe(perfilId);
  if (!cuenta || !indice) return null;
  const ambito = `cuenta:${cuenta}`;
  const leer = (): SesionNuvio | null => { const v = perfiles.credencialDe('nuvio-sesion', ambito); return v ? JSON.parse(v) : null; };
  if (!leer()) return null;
  return { cliente: new ClienteNuvio(cuenta, leer, (x) => perfiles.guardarCredencial('nuvio-sesion', JSON.stringify(x), ambito)), indice };
};
usarNuvio(async (perfilId) => {
  const n = nuvioDePerfil(perfilId);
  if (!n) return null;
  const s = await n.cliente.sesionVigente();
  return { indice: n.indice, acceso: s.access_token, expira: s.expires_at };
});

/**
 * «Ocultar lo que ya vi» con el historial de Nuvio del perfil: películas marcadas como vistas y series
 * con algún episodio visto o a medias. Se lee como mucho cada 15 min por perfil; si Nuvio falla se usa
 * lo último que hubo (o nada).
 */
const vistosCache = new Map<string, { t: number; ids: Set<string>; pr?: Promise<Set<string>> }>();
async function vistosDe(perfilId: string): Promise<Set<string>> {
  const v = vistosCache.get(perfilId);
  if (v && Date.now() - v.t < 15 * 60e3) return v.ids;
  if (v?.pr) return v.ids.size ? v.ids : v.pr;
  const n = nuvioDePerfil(perfilId);
  if (!n) return new Set();
  const pr = Promise.all([n.cliente.vistos(n.indice), n.cliente.progreso(n.indice)]).then(([vis, prog]) => {
    const ids = new Set<string>();
    for (const x of vis) if (x.tipo === 'movie' || x.tipo === 'series' || x.tipo === 'anime') ids.add(x.id.split(':').length > 2 ? x.id.split(':').slice(0, 2).join(':') : x.id);
    for (const x of prog) if (x.tipo !== 'movie') ids.add(x.id.replace(/^(tt\d+):.*$/, '$1'));
    vistosCache.set(perfilId, { t: Date.now(), ids });
    return ids;
  }).catch((e) => { app.log.warn({ err: String(e?.message ?? e) }, 'vistos de Nuvio'); const ids = v?.ids ?? new Set<string>(); vistosCache.set(perfilId, { t: Date.now() - 10 * 60e3, ids }); return ids; });
  vistosCache.set(perfilId, { t: v?.t ?? 0, ids: v?.ids ?? new Set(), pr });
  return v?.ids.size ? v.ids : pr;
}
/** Catálogos donde no se oculta lo visto: recomendaciones (ya lo hacen), novedades de lo que se sigue y catálogos de addons. */
const sinOcultarVisto = (id: string) => /^(ax\.|nuvio\.|search|gemini\.|aiom\.similar)|latest|calendar|upnext|seasonal|upcoming|mal\.seasons/.test(id);
const yaVisto = (ids: Set<string>, m: any) => [m?.id, m?.imdb_id, m?._imdbId].some((x) => typeof x === 'string' && ids.has(x));
// maxParamLength: la configuración de los addons integrados va codificada en la ruta (/builtins/<nombre>/<config>/…).
limpiarSalida();
const app = Fastify({ logger: registroHttp(process.env.LOG_LEVEL || 'info'), maxParamLength: 8192 });

// Los clientes web leen el addon desde otro origen; el panel solo desde el suyo.
app.addHook('onSend', async (req, rep) => {
  if (/^\/panel(?:[/?]|$)/.test(req.url)) return;
  rep.header('access-control-allow-origin', '*').header('referrer-policy', 'no-referrer');
  // Las respuestas de un perfil llevan direcciones con permiso: no se guardan en intermediarios.
  if (!rep.hasHeader('cache-control')) rep.header('cache-control', 'private, no-store');
});

const perfilDe = (token: string) => perfiles.resolverToken(token);
/**
 * Consulta de todos los addons por detrás, solo para renovar lo guardado. Una vez cada 6 h por título y como mucho 2 a la vez.
 */
const poblados = new Map<string, number>();
let poblando = 0;
/**
 * Última búsqueda completa de cada perfil y título (versiones de core sin ordenar). Al responder desde
 * una extensión se suman a lo suyo; se renueva por detrás cada 30 min.
 */
const VIDA_GUARDADAS = VIDA_FINAL, RENOVAR_GUARDADAS = 30 * 60e3;
// En disco (data/guardadas.db): sobreviven a reinicios y despliegues.
/** Las versiones llevan enlaces y llaves de los addons. */
const CIFRADO_CACHE = new Cifrador(SECRET_KEY, 'aionexus/cache');
const guardadas = new CacheDisco<any[]>(path.join(DATA, 'guardadas.db'), { vida: VIDA_GUARDADAS, maximo: 1500, cifrador: CIFRADO_CACHE });
/** Lista final por perfil y título: se entrega al instante y se renueva por detrás (ver listas-finales.ts). */
const finales = new ListasFinales<any>(path.join(DATA, 'finales.db'), { cifrador: CIFRADO_CACHE });
/** Con algo guardado, cuánto se espera a lo recién calculado (así lo que contesta pronto sale en vivo). */
const ESPERA_NUEVO = Number(process.env.FUENTES_ESPERA_MS) || 400;
/** Llaves que los addons llevan en su enlace: con la llave rechazada el addon queda en pausa y el panel lo avisa. */
const llavesAddons = new LlavesAddons({
  archivo: path.join(DATA, 'llaves-addons.json'), log: (o, m) => app.log.warn(o, m),
  addons: () => {
    const activos = new Map((leerGenerales(perfiles.credencialDe('addons-generales', '') ?? undefined) ?? []).filter((a) => a.activo).map((a) => [a.id, a.nombre]));
    return [...activos].flatMap(([id, nombre]) => {
      const dato = id.startsWith('custom:') ? perfiles.credencialDe(`addon:${id.slice(7)}`, '') : null;
      return dato ? [{ id: id.slice(7), nombre, url: String(JSON.parse(dato).url) }] : [];
    });
  },
  general: () => perfiles.credencialDe('torbox', '')?.trim() || undefined,
  servicios: () => SERVICIOS.flatMap((s) => perfiles.credencialEnAmbitos(claveServicio(s.id)).flatMap((c) => { const datos = leerServicio(s.id, c.valor); return datos ? [{ id: s.id, nombre: s.nombre, datos, general: c.ambito === '' }] : []; })),
  // Los enlaces guardados llevan la llave anterior: se quitan y su búsqueda se repite al abrir el título.
  alCambiar: (servidor) => {
    const sirve = (s: any) => { try { return new URL(String(s?.url ?? '')).hostname.toLowerCase() !== servidor; } catch { return true; } };
    guardadas.depurar(sirve, 6 * 3600e3 + 1); finales.depurar(sirve); poblados.clear();
  },
});
usarAddonsEnPausa((id) => llavesAddons.pausado(id));
finales.filtro = () => llavesAddons.filtro();
finales.depurar((s) => !masDe4K(String(s?.behaviorHints?.filename ?? '')));
{
  const revisar = () => void llavesAddons.revisar().catch((e) => app.log.warn({ err: e?.message }, 'llaves de addons'));
  setTimeout(revisar, 60e3).unref();
  setInterval(revisar, 30 * 60e3).unref();
}
/** Conversión de ids y numeraciones alternas de cada episodio (consultan TMDB y Cinemeta). */
const numeraciones = new CacheDisco<any>(path.join(DATA, 'numeraciones.db'), { vida: 86400e3, maximo: 20000 });
/** Enlaces que caducan: no se entregan ni se mezclan desde lo guardado. */
const caducaCore = (s: any) => s?.type === 'live' || esDirectoCore(s);
function guardar(clave: string, streams: any[]) {
  try { guardadas.guardar(clave, streams); } catch (e: any) { app.log.warn({ err: e?.message }, 'no se pudo guardar la búsqueda'); }
}
/**
 * Precarga del siguiente episodio: al abrir el E19 se hace por detrás la
 * búsqueda completa del E20 y queda guardada; al pasar de episodio la lista sale al instante. Solo si ya
 * salió (o sale en ≤ 8 días), una vez cada 20 min por episodio y si no hay ya una búsqueda reciente.
 */
const precargados = new Map<string, number>();
function precargarSiguiente(token: string, perfilId: string, id: string, ua: string, log: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void }) {
  const [imdb, s, e] = id.split(':');
  if (!s || !e) return;
  void siguienteEpisodio(imdb, Number(s), Number(e)).then(async (sig) => {
    if (!sig) return;
    const sigId = `${imdb}:${sig.s}:${sig.e}`, clave = `${perfilId}|series/${sigId}`;
    if (Date.now() - (guardadas.momento(clave) ?? 0) < RENOVAR_GUARDADAS || Date.now() - (precargados.get(clave) ?? 0) < 20 * 60e3) return;
    precargados.set(clave, Date.now());
    if (precargados.size > 2000) precargados.delete(precargados.keys().next().value!);
    const r = await app.inject({ method: 'GET', url: `/p/${token}/stream/series/${encodeURIComponent(sigId)}.json`, headers: { 'user-agent': ua, 'x-aionexus-precarga': '1', 'x-aionexus-siguiente': '1' } });
    log.info({ id: sigId, estado: r.statusCode }, 'precarga del siguiente episodio');
  }).catch((err) => log.warn({ err: err?.message }, 'precarga del siguiente episodio'));
}

/** Perfil principal con enlace: el que usan las tareas internas. */
const perfilInterno = () => perfiles.listar().find((x) => !x.padreId && perfiles.enlaces(x.id).some((e) => e.token));
function poblarEnFondo(clave: string, fn: () => Promise<unknown>, log: { warn: (o: object, m: string) => void }, cada = RENOVAR_GUARDADAS) {
  const ahora = Date.now();
  if (ahora - (poblados.get(clave) ?? 0) < cada || ahora - (guardadas.momento(clave) ?? 0) < cada || poblando >= 2) return;
  poblados.set(clave, ahora);
  if (poblados.size > 20000) poblados.delete(poblados.keys().next().value!);
  poblando++;
  fn().catch((e) => log.warn({ err: e?.message, clave }, 'renovar versiones')).finally(() => { poblando--; });
}

for (const x of extensiones) x.registrar?.({ app, perfiles, registro, salud, medios, reglas: REGLAS, datos: DATA, clave: SECRET_KEY, claveInterna: CLAVE_INTERNA, baseUrl: BASE_URL, puerto: PUERTO, baseDe, principal: perfilInterno, nuvioDe: nuvioDePerfil,
  guardadas: (titulo) => { const sirve = llavesAddons.filtro(); return perfiles.listar().map((p) => guardadas.obtener(`${p.id}|${titulo}`)?.valor.filter(sirve)).filter((x): x is any[] => !!x); } });

/** Títulos y año con los que se busca en los sitios: los del idioma de cada perfil, el inglés y el original. */
const titulosBusqueda = new Map<string, { t: number; v: Promise<{ titulos: string[]; anio: number; anime: boolean; alias: string[] } | null> }>();
function tituloDeBusqueda(tipo: string, id: string) {
  const base = id.startsWith('tmdb:') ? id.split(':').slice(0, 2).join(':') : id.split(':')[0], k = `${tipo}|${base}`, g = titulosBusqueda.get(k);
  if (g && Date.now() - g.t < 86400e3) return g.v;
  const v = (async () => {
    const idiomas = new Set<string>(), titulos = new Set<string>(); let anio = 0, anime = false, alias: string[] = [];
    for (const x of perfiles.listar()) {
      const p = perfiles.efectivo(x.id)!;
      if (idiomas.has(p.efectivas.idiomaMetadatos) || idiomas.size >= 2) continue;
      idiomas.add(p.efectivas.idiomaMetadatos);
      const r = await titulosDe(p, perfiles.credenciales(p.id), tipo, base);
      r.titulos.forEach((t) => titulos.add(t)); anio ||= r.anio ?? 0; 
      if (r.anime && !anime && r.tmdbId) { anime = true; alias = await titulosRomaji(p, perfiles.credenciales(p.id), tipo, r.tmdbId); }
    }
    return titulos.size && anio ? { titulos: [...titulos], anio, anime, alias } : null;
  })().catch(() => null);
  titulosBusqueda.set(k, { t: Date.now(), v });
  void v.then((x) => { if (!x) titulosBusqueda.delete(k); });
  if (titulosBusqueda.size > 2000) titulosBusqueda.delete(titulosBusqueda.keys().next().value!);
  return v;
}
const cloudstream = registrarCloudstream(app, {
  perfiles, salud, secreto: SECRET_KEY, datos: DATA, baseUrl: BASE_URL, puerto: Number(PUERTO), titulo: tituloDeBusqueda,
  alTorrents: (id, plugin, magnets) => {
    const filas = magnets.flatMap((u) => {
      const h = u.match(/btih:([A-Za-z0-9]{32,40})/)?.[1], dn = new URLSearchParams(u.slice(u.indexOf('?') + 1)).get('dn') ?? undefined;
      return h ? [{ torrent: { infoHash: h.toLowerCase() }, filename: dn, folderName: dn, indexer: `CloudStream ${plugin.nombre}`, addon: { name: 'CloudStream' } }] : [];
    });
    if (filas.length) void avisarRecibidas(id, filas).catch(() => {});
  },
});

/**
 * Addons integrados del núcleo (Knaben, EZTV, SeaDex, TorrentGalaxy, TheRARBG): sus presets apuntan
 * a INTERNAL_URL/builtins/<nombre>/<config>/…, que es este servidor. Solo desde el propio contenedor (la config
 * lleva la llave de TorBox del perfil).
 */
{
  const propia = (req: { ip: string; headers: any; params: { clave: string } }) => req.params.clave === CLAVE_INTEGRADOS && directa(req as any);
  app.get<{ Params: { clave: string; nombre: string; cfg: string } }>('/interno/:clave/builtins/:nombre/:cfg/manifest.json', async (req, rep) => {
    if (!propia(req)) return rep.code(404).send();
    const m = (() => { try { return manifestIntegrado(req.params.nombre, req.params.cfg); } catch { return null; } })();
    return m ?? rep.code(404).send();
  });
  app.get<{ Params: { clave: string; nombre: string; cfg: string; type: string; id: string } }>('/interno/:clave/builtins/:nombre/:cfg/stream/:type/:id.json', async (req, rep) => {
    if (!propia(req)) return rep.code(404).send();
    try {
      const streams = await streamsIntegrado(req.params.nombre, req.params.cfg, req.params.type, decodeURIComponent(req.params.id));
      return streams ? { streams } : rep.code(404).send();
    } catch (e: any) { req.log.warn({ addon: req.params.nombre, err: e?.message }, 'addon integrado'); return { streams: [] }; }
  });
}

/**
 * TV en vivo: si el perfil tiene activo un catálogo de tipo «tv» de un addon (TV México), la ficha y los canales de
 * ese tipo van directo a ese addon (sin el ordenado de versiones). Sus prefijos de id salen de su manifiesto (1 h).
 */
const prefijosTv = new Map<string, { t: number; v: string[] }>();
async function addonTv(p: NonNullable<ReturnType<typeof perfiles.efectivo>>): Promise<{ addon: string; prefijos: string[] } | null> {
  const elegidos = new Set(p.efectivas.catalogos.filter((c) => c.type === 'tv').map((c) => c.id));
  if (!elegidos.size) return null;
  const cred = perfiles.credenciales(p.id) as Record<string, string | undefined>;
  const d = defsDePerfil(p, perfiles.credenciales(p.id)).find((x: any) => x.type === 'tv' && elegidos.has(x.id) && x.metadata?.addon);
  if (!d) return null;
  const addon = String(d.metadata!.addon);
  let hit = prefijosTv.get(addon);
  if (!hit || Date.now() - hit.t > 3600e3) {
    const m = await pedirAddon(cred, addon, '/manifest.json', 8000);
    hit = { t: Date.now(), v: Array.isArray(m?.idPrefixes) ? m.idPrefixes.map(String) : hit?.v ?? [] };
    prefijosTv.set(addon, hit);
  }
  return { addon, prefijos: hit.v };
}

app.get<{ Params: { token: string } }>('/p/:token/manifest.json', async (req, rep) => {
  const p = perfilDe(req.params.token);
  if (!p) return rep.code(404).send({ error: 'enlace inválido o revocado' });
  const importado = !!p.efectivas.metadatos;
  const filas = await catalogosManifest(p, perfiles.credenciales(p.id));
  const colecciones = filas.some(c => c.id === COLECCIONES);
  const tv = await addonTv(p).catch(() => null);
  return {
    id: `dev.aionexus.${p.id.slice(0, 8)}`,
    version: '0.0.1',
    name: `AIONexus · ${p.nombre}`,
    logo: `${BASE_URL}/marca/AN-play-cuadrado.png`,
    description: `Addon personal del perfil ${p.nombre} (${p.efectivas.modo === 'auto' ? 'Auto' : 'manual'})`,
    resources: ['catalog', { name: 'meta', types: ['movie', 'series', 'anime', ...(tv ? ['tv'] : [])], idPrefixes: ['tt', 'tmdb:', ...(importado ? ['tvdb:', 'kitsu:', 'mal:', 'anilist:'] : []), ...(colecciones ? ['tvdbc:'] : []), ...(tv?.prefijos ?? [])] }, 'stream', 'subtitles'],
    types: ['movie', 'series', ...(importado ? ['anime'] : []), ...(colecciones ? ['collection'] : []), ...(tv ? ['tv'] : [])],
    idPrefixes: ['tt', 'tmdb:', 'kitsu:', ...(colecciones ? ['tvdbc:'] : []), ...(tv?.prefijos ?? [])],
    catalogs: [
      ...filas,
      // Búsqueda: solo aparece al buscar (isRequired), no como fila en la pantalla de inicio.
      ...(['movie', 'series'] as const).map((type) => ({ type, id: CATALOGO_BUSQUEDA, name: 'Buscar', extra: [{ name: 'search', isRequired: true }, { name: 'skip' }] })),
    ],
    behaviorHints: { configurable: false, newEpisodeNotifications: true },
  };
});

/** Si cambian los ajustes, los addons o el enlace del perfil, la lista se arma de nuevo (sin sesiones: esas rotan solas). */
const huellaFuentes = (p: NonNullable<ReturnType<typeof perfilDe>>, cred: object, token: string) => createHash('sha1').update(JSON.stringify([
  token, p.efectivas, Object.entries(cred).filter(([k]) => !/sesion|trakt|simkl|anilist|mal-/i.test(k)).sort(([a], [b]) => a.localeCompare(b)),
])).digest('hex').slice(0, 16);

app.get<{ Params: { token: string; type: string; id: string } }>('/p/:token/stream/:type/:id.json', async (req, rep) => {
  const p = perfilDe(req.params.token);
  if (!p) return rep.code(404).send({ streams: [] });
  if (req.params.type === 'tv') {
    const tv = await addonTv(p).catch(() => null);
    const r = tv && await pedirAddon(perfiles.credenciales(p.id) as Record<string, string | undefined>, tv.addon, `/stream/tv/${encodeURIComponent(decodeURIComponent(req.params.id))}.json`, 20000);
    req.log.info({ perfil: p.nombre, canal: req.params.id, total: r?.streams?.length ?? 0 }, 'tv en vivo');
    return { streams: Array.isArray(r?.streams) ? r.streams : [] };
  }
  const pedido = decodeURIComponent(req.params.id);
  const t0 = Date.now(), tiempos: Record<string, number> = {};
  const marca = (k: string) => { tiempos[k] = Date.now() - t0; };
  try {
    const cred = perfiles.credenciales(p.id);
    // Precarga (pedido interno): siempre búsqueda completa para dejarla guardada.
    const precarga = req.headers['x-aionexus-precarga'] === '1' && /^(127\.|::1$|::ffff:127\.)/.test(req.ip);
    // El reproductor web necesita alternativas para codecs incompatibles y fallos de origen.
    const compartir = req.headers['x-aionexus-compartir'] === CLAVE_INTERNA && directa(req);
    const claveId = `id|${req.params.type}|${pedido}`;
    let id = numeraciones.obtener(claveId)?.valor as string | undefined;
    if (!id) {
      id = await idParaStreams(p, cred, req.params.type, pedido).catch(() => pedido);
      if (id !== pedido) numeraciones.guardar(claveId, id);
    }
    marca('id');
    const claveFinal = `${p.id}|${huellaFuentes(p, cred, req.params.token)}|${compartir ? 'web|' : ''}${req.params.type}/${id}`;
    const idBase = id;
    const calcular = async (): Promise<any[]> => {
    let id = idBase;
    // Especial (T0) que en realidad es una película: se pide como película.
    let tipo = req.params.type;
    const esp = tipo === 'series' ? id.match(/^(tt\d+):0:(\d+)$/) : null;
    const comoPelicula = esp ? await especialComoPelicula(p, cred, esp[1], Number(esp[2])).catch(() => null) : null;
    if (comoPelicula) { tipo = 'movie'; id = comoPelicula; }
    if (id !== pedido) req.log.info({ pedido, id, tipo }, 'id convertido para streams');
    for (const x of extensiones) x.alPedir?.(id, String(req.headers['user-agent'] ?? ''));
    adelantarDatos(cred, tipo, id);
    // Si una extensión ya tiene versiones, se responde solo con ella y los demás addons se consultan por
    // detrás. Si no tiene nada, en vivo.
    // Mismo episodio en la otra numeración (TMDB ↔ IMDb/Cinemeta): se pide con ambas (máx. 4 s para calcularlo).
    const [imdb, sT, eT] = id.split(':');
    const sinEq = { pares: [] as [number, number][], temporadaPacks: null };
    const claveEq = `eq|${id}`, eqGuardada = numeraciones.obtener(claveEq)?.valor as typeof sinEq | undefined;
    const eq = eqGuardada ? eqGuardada : tipo === 'series' && sT && eT
      ? await Promise.race([equivalentesEpisodio(p, cred, imdb, Number(sT), Number(eT)).catch(() => sinEq), new Promise<typeof sinEq>((r) => setTimeout(() => r(sinEq), 4000))])
      : sinEq;
    const pares = eq.pares;
    if (!eqGuardada && pares.length) numeraciones.guardar(claveEq, eq);
    marca('numeracion');
    if (pares.length) req.log.info({ id, alternos: pares.map(([a, b]) => `${a}:${b}`) }, 'numeraciones alternas');
    const conPropias = !!cred.torbox && await tienenVersiones(id);
    marca('propias');
    const claveG = `${p.id}|${tipo}/${id}`;
    const guardada = guardadas.obtener(claveG);
    const previas = guardada && { ...guardada, valor: guardada.valor.filter(llavesAddons.filtro()) };
    const vigentes = previas && Date.now() - previas.t > VIDA_DIRECTOS ? previas.valor.filter((x) => !caducaCore(x)) : previas?.valor;
    const vencidas = previas && vigentes !== previas.valor ? previas.valor.filter((x) => !vigentes!.includes(x)) : [];
    // Al instante si una extensión tiene algo o si hay una búsqueda completa guardada (caché de respuestas);
    // en ambos casos la búsqueda completa se renueva por detrás.
    const rapido = !precarga && (conPropias || !!vigentes?.length);
    const perfilBusqueda = compartir ? { ...p, efectivas: { ...p.efectivas, modo: 'manual' as const, maxResultados: 16 } } : p;
    const pistas = new Map<string, { audio: string[]; resolucion: string }>();
    const buscar = (soloPropios: boolean) => streamsDePerfil(perfilBusqueda, cred, tipo, id, {
      soloPropios, precarga, idsAlternos: soloPropios ? [] : pares.map(([a, b]) => `${imdb}:${a}:${b}`),
      ...(soloPropios ? { guardados: vigentes } : { alObtener: (ss: any[]) => {
        guardar(claveG, ss);
        void avisarRecibidas(id, ss).then((n) => n && req.log.info({ id, guardados: n }, 'versiones a las extensiones'))
          .catch((e) => req.log.warn({ err: e?.message }, 'versiones a las extensiones'));
      } }),
      titulo: tituloLocal(p, cred, tipo, comoPelicula ?? pedido).catch(() => null),
      medirAddon: (m) => salud.registrar(`Addon · ${m.addon}`, m.ms, m.ok, m.error),
      alElegir: (todos, visibles) => {
        for (const s of todos) delete s._reservas;
        if (!compartir) reservas(todos, visibles, pistas);
      },
      postproceso: async (ss, info) => { req.log.debug({ info }, 'info del pedido'); const specsPorStream = await pistasPropias(ss); const elegir = async (lista: any[]) => ordenar(lista, p.efectivas, verificador, { specsPorStream,
        tipo: info.tipo, anio: info.anio, anioFin: info.anioFin, temporada: info.temporada ?? temporadaDeId(id), temporadasAlternas: pares.map(([a]) => a), temporadaPacks: eq.temporadaPacks, anime: info.anime,
        episodio: info.episodio ?? episodioDeId(id), titulo: info.titulo, reglas: REGLAS,
        origenEspana: (!info.idiomaOriginal || /^(es|spa|spanish)$/i.test(info.idiomaOriginal)) && (await origenEspana(p, tipo, comoPelicula ?? pedido)),
      });
      let o = await elegir(ss);
      // Un enlace web caído que se anuncia en latino no debe tapar a las versiones que sí abren: se quita y se elige otra vez.
      for (let i = 0; !precarga && i < 3; i++) {
        if (!seCompruebaCore(o.streams[0])) break; // si lo primero no es un enlace web, no hay nada que esperar
        const vivos = await sinDirectosCaidos(ss, o.streams);
        if (vivos.length === ss.length) break;
        req.log.info({ id, caidos: ss.length - vivos.length }, 'directos caídos fuera antes de elegir');
        // Tres caídos seguidos: se deja de probar páginas y se elige entre lo demás, para no contestar con una lista vacía.
        const resto = i === 2 ? vivos.filter((s) => !seCompruebaCore(s)) : vivos;
        ss = resto.length ? resto : vivos;
        o = await elegir(ss);
      }
      registrarPistasArte(p, id, o.analisis.values());
      for (const x of extensiones) x.analizadas?.({ id, clave: claveG, perfil: p, analisis: o.analisis, paginas: info.paginas ?? [], vencidas: soloPropios ? vencidas : [], parcial: soloPropios, t: soloPropios ? previas?.t ?? 0 : Date.now() });
      // Película que sigue solo en cines: solo lo verificado (pistas leídas) y sin marca de grabación de cine (CAM/TS/TC).
      if (tipo === 'movie' && (await enCines(p, cred, id).catch(() => false))) {
        const antes = o.streams.length;
        const deCine = /\b(hd)?(cam|ts|tc)(rip)?\b|telesync|telecine/i;
        o.streams = o.streams.filter((x: any) => o.analisis.get(x)?.audio != null && !deCine.test([x?.filename, x?.folderName, x?.parsedFile?.title, x?.parsedFile?.quality].filter(Boolean).join(' ')));
        if (antes !== o.streams.length) req.log.info({ id, escondidas: antes - o.streams.length }, 'en cines: versiones sin verificar escondidas');
      }
      const etq = (info.temporada ?? temporadaDeId(id)) != null && (info.episodio ?? episodioDeId(id)) != null ? ` T${info.temporada ?? temporadaDeId(id)}E${info.episodio ?? episodioDeId(id)}` : '';
      pistas.clear();
      for (const x of o.streams) {
        const a = o.analisis.get(x);
        if (a?.audio?.length && x.url && !a.sospechoso && !reglaDe(x, REGLAS)?.sinReserva)
          pistas.set(x.url, { audio: a.audio, resolucion: String(x.parsedFile?.resolution ?? '') });
      }
      const op = { token: req.params.token, perfilId: p.id, titulo: `${info.titulo ?? pedido}${etq}` };
      return extensiones.reduce((v, x) => x.entregar?.(v, op) ?? v, o.streams); },
    });
    const r = await buscar(rapido);
    marca('versiones');
    // Enlaces web directos: fuera los que no responden, y HLS con su extensión.
    if (!precarga && esDirecto(r.streams[0])) {
      const antes = r.streams.length;
      r.streams = await depurarDirectos(r.streams);
      if (antes !== r.streams.length) req.log.info({ id, escondidas: antes - r.streams.length }, 'directos que no responden escondidos');
      marca('directos');
    }
    // La búsqueda completa también deja lista la respuesta final para la próxima vez.
    if (rapido) void edadEstreno(tipo, id).catch(() => null).then((edad) => poblarEnFondo(claveG, async () => {
      const c = await buscar(false);
      finales.guardar(claveFinal, esDirecto(c.streams[0]) ? await depurarDirectos(c.streams) : c.streams);
      if (!compartir) void combinar({ perfil: p, cred, tipo: req.params.type, id, elegida: c.streams[0], cuando: 'siguiente' });
    }, req.log, renovarCada(tipo, edad)));
    if (!precarga && !compartir && tipo === 'series') precargarSiguiente(req.params.token, p.id, id, String(req.headers['user-agent'] ?? ''), req.log);
    req.log.info({ perfil: p.nombre, id: pedido, total: r.total, enviados: r.streams.length, ms: r.ms, origen: precarga ? 'precarga' : rapido ? [conPropias && 'propias', vigentes && 'guardadas'].filter(Boolean).join(' + ') : 'en vivo' }, 'streams');
    return r.streams;
    };
    // Con una lista guardada se contesta con ella si lo nuevo no llega enseguida; lo nuevo queda para la próxima.
    const entrega = precarga
      ? { streams: await calcular().then((x) => { finales.guardar(claveFinal, x); return x; }), origen: 'precarga', edad: undefined }
      : await finales.entregar(claveFinal, calcular, { esperaMs: process.uptime() < 180 ? 0 : ESPERA_NUEVO, caduca: esDirecto, alError: (e) => req.log.warn({ err: e?.message, id: pedido }, 'fuentes: no se pudo renovar') });
    marca('entrega');
    const elegidas = entrega.streams.map(({ _reservas, ...s }: any) => s);
    const lista = medios.envolver(entrega.streams, { base: baseDe(req.params.token), perfilId: p.id, videoId: pedido, reglas: huellaFuentes(p, cred, req.params.token) });
    const verId = String(lista[0]?.url ?? '').match(/\/ver\/([^/]+)\//)?.[1];
    const anotarTiempos = () => { marca('total'); req.log.info({ id: pedido, origen: entrega.origen, edadMin: entrega.edad == null ? undefined : Math.round(entrega.edad / 60e3), n: lista.length, tiempos: { ...tiempos } }, 'tiempos de streams'); };
    const combinado = { perfil: p, cred, tipo: req.params.type, id, elegida: elegidas[0], verId };
    const siguiente = req.headers['x-aionexus-siguiente'];
    if (precarga && (siguiente === '1' || siguiente === 'adelanto')) void combinar({ ...combinado, cuando: siguiente === '1' ? 'siguiente' : 'adelanto' });
    if (precarga || compartir) { anotarTiempos(); return { streams: lista }; }
    // Modo Auto: una extensión puede entregar una versión mejor en lugar de la elegida.
    const mejor = p.efectivas.modo === 'auto' && lista.length ? await combinar({ ...combinado, cuando: 'entrega' }) : null;
    if (mejor) lista[0] = { ...lista[0], url: mejor.url, description: mejor.description, behaviorHints: mejor.behaviorHints };
    anotarTiempos();
    return { streams: lista };
  } catch (e: any) {
    req.log.error({ err: e?.message }, 'error en streams');
    anotarError(perfilDe(req.params.token), 'No se pudieron traer las versiones', e);
    return { streams: [] };
  }
});

/** Texto de los subtítulos de addons ya leídos y limpios: se sirven desde aquí (30 días). */
const textosSub = new CacheDisco<TextoSub>(path.join(DATA, 'subtitulos.db'), { vida: 30 * 86400e3, maximo: 4000 });
const leerSubtitulo = lectorDeTextos(textosSub);
/** Subtítulos de addons ya elegidos, 6 h por perfil + video + archivo (máx. 500). */
const cacheSubs = new Map<string, { t: number; v: any[] }>();
const extraDe = (s?: string) => Object.fromEntries(new URLSearchParams((s || '').replace(/\.json$/, '')));

/**
 * Respuestas de catálogo ya armadas (antes de poner pósters), en disco: Nuvio deja de esperar a los ~10 s y armar un
 * catálogo cuesta 8-25 s (las recomendaciones, minutos). Se responde lo guardado al instante y, si ya está viejo, se
 * renueva en segundo plano. La clave lleva una huella de los ajustes del perfil: si cambian, se arma de nuevo.
 */
const cacheCatalogos = new CacheDisco<{ metas: any[] }>(path.join(DATA, 'catalogos-cache.db'), { vida: 7 * 86400e3, maximo: 20000 });
const enCurso = new Map<string, Promise<{ metas: any[] }>>();
const frescura = (id: string) => id.startsWith('nuvio.recommended') ? 3 * 3600e3 : /trending|flixpatrol|seasonal|latest/.test(id) ? 3600e3 : 6 * 3600e3;
const huellaPerfil = (p: NonNullable<ReturnType<typeof perfiles.efectivo>>) => createHash('sha1').update(JSON.stringify(['títulos-2', p.efectivas.idiomaMetadatos, (p.efectivas as any).fichas, p.efectivas.catalogos, p.efectivas.metadatos])).digest('hex').slice(0, 12);
async function metasCatalogo(p: NonNullable<ReturnType<typeof perfiles.efectivo>>, type: string, id: string, extra: Record<string, string>, esperar = false): Promise<{ metas: any[] }> {
  const cred = perfiles.credenciales(p.id);
  let armar = async () => {
    const deAddon = id.startsWith('ax.') ? defsDePerfil(p, cred).find((d) => d.id === id && d.type === type) : undefined;
    if (deAddon?.metadata?.addon === 'cloudstream') {
      const metas = await cloudstream?.cs.catalogo(deAddon.type, String(deAddon.metadata.catalogo ?? ''), extra) ?? [];
      // Solo lo que se reconoció: con el id del sitio no habría ficha ni versiones.
      return { metas: (await completar(metas, async (t, i) => (await ficha(p, cred, t, i)).meta, { buscar: (t, nombre, anio) => idPorTitulo(p, cred, t, nombre, anio) })).filter((m) => !String(m.id).startsWith('cs:')) };
    }
    return deAddon?.metadata?.addon
      ? { metas: await completar(await salud.medir(`Addon · ${String(deAddon.metadata.addon).replace(/^custom:/, '')}`, () => catalogoDeAddon(cred as Record<string, string | undefined>, String(deAddon.metadata!.addon), deAddon.type, String(deAddon.metadata!.catalogo ?? ''),
          Object.fromEntries(Object.entries(extra).filter(([k, v]) => !(k === 'genre' && v === 'Todo'))))), async (t, i) => (await ficha(p, cred, t, i)).meta,
          { buscar: (t, nombre) => idPorTitulo(p, cred, t, nombre) }) }
      : await salud.medir('Metadatos', () => catalogo(p, cred, type, id, extra));
  };
  if (extra.search) return armar();
  const armarBase = armar;
  // Filtro de audio: los Top ya vienen filtrados y rellenados desde el motor.
  if (id !== ANIME_NUEVO && soloLatino(p) && !/trending/.test(id)) armar = async () => { const r = await armarBase(); return { metas: await filtrarLatino(r.metas, cred.tmdb, p.efectivas.idiomas[0]) }; };
  const audio = soloLatino(p) ? p.efectivas.idiomas[0] : '-';
  const resto = `audio=${audio}|${type}|${id}|${JSON.stringify(Object.entries(extra).sort())}`;
  const clave = `${p.id}|${huellaPerfil(p)}|${resto}`, ultima = `${p.id}|*|${resto}`;   // «ultima»: aunque hayan cambiado los ajustes
  const renovar = () => {
    let pr = enCurso.get(clave);
    if (!pr) {
      pr = armar().then((r) => { if (r?.metas?.length) { cacheCatalogos.guardar(clave, { metas: r.metas }); cacheCatalogos.guardar(ultima, { metas: r.metas }); } return r; }).finally(() => enCurso.delete(clave));
      enCurso.set(clave, pr);
    }
    return pr;
  };
  const g = cacheCatalogos.obtener(clave);
  if (g) { if (Date.now() - g.t > frescura(id)) { const pr = renovar(); if (esperar) return pr; pr.catch(() => undefined); } return g.valor; }
  // Ajustes recién cambiados: se responde lo último que hubo mientras se arma lo nuevo (Nuvio no espera).
  const u = esperar ? undefined : cacheCatalogos.obtener(ultima);
  if (u) { renovar().catch(() => undefined); return u.valor; }
  return renovar();
}

app.get<{ Params: { token: string; type: string; id: string; extra?: string } }>(
  '/p/:token/catalog/:type/:id/:extra?', async (req, rep) => {
  const p = perfilDe(req.params.token);
  if (!p) return rep.code(404).send({ metas: [] });
  const id = req.params.id.replace(/\.json$/, '');
  const t0 = Date.now();
  try {
    const extra = extraDe(req.params.extra);
    if (id === CALENDARIO) {
      if (req.params.type !== 'series' || !p.efectivas.catalogos.some(c => c.id === id)) return { metasDetailed: [] };
      const cred = perfiles.credenciales(p.id);
      const proximas = await calendario(extra.calendarVideosIds ?? '', async clave => (await ficha(p, cred, 'series', clave)).meta);
      return { metasDetailed: reescribir(BASE_URL, req.params.token, p, proximas).map(limpiar) };
    }
    let r = await metasCatalogo(p, req.params.type, id, extra);
    if (ocultarVisto(p) && !extra.search && !sinOcultarVisto(id)) {
      const ids = await vistosDe(p.id);
      if (ids.size) r = { ...r, metas: r.metas.filter((m: any) => !yaVisto(ids, m)) };
    }
    req.log.info({ perfil: p.nombre, catalogo: id, total: r.metas.length, ms: Date.now() - t0 }, 'catalogo');
    // Catálogos Top: el puesto real (lo trae el motor en _catalogRank) va al póster como rank=N → diseño Top («#N Hoy»).
    const conArte = reescribir(BASE_URL, req.params.token, p, r.metas).map((m: any, i: number) => {
      const puesto = Number(r.metas[i]?._catalogRank);
      return puesto >= 1 && puesto <= 25 && typeof m.poster === 'string' && m.poster.startsWith(`${BASE_URL}/p/`) && !/[?&]rank=/.test(m.poster)
        ? { ...m, poster: `${m.poster}${m.poster.includes('?') ? '&' : '?'}rank=${puesto}` } : m;
    });
    calentarPosters(conArte.map((m: any) => m.poster), req.log);
    return { metas: conArte.map(limpiar) };
  } catch (e: any) { req.log.error({ err: e?.message }, 'error en catalogo'); anotarError(p, `No se pudo abrir el catálogo ${id}`, e); return { metas: [] }; }
});

app.get<{ Params: { token: string; type: string; id: string } }>('/p/:token/meta/:type/:id.json', async (req, rep) => {
  const p = perfilDe(req.params.token);
  if (!p) return rep.code(404).send({ meta: null });
  if (req.params.type === 'tv') {
    const tv = await addonTv(p).catch(() => null);
    const r = tv && await pedirAddon(perfiles.credenciales(p.id) as Record<string, string | undefined>, tv.addon, `/meta/tv/${encodeURIComponent(decodeURIComponent(req.params.id))}.json`);
    return r?.meta ? { meta: r.meta } : { meta: null };
  }
  try {
    const r = await salud.medir('Metadatos', () => ficha(p, perfiles.credenciales(p.id), req.params.type, decodeURIComponent(req.params.id)));
    if (!r.meta) return r;
    const arte = new URLSearchParams(p.efectivas.arte);
    const fotos = arte.get('layout') === 'pill' && arte.get('lat') !== '0' && process.env.ARTE_MOTOR !== 'python'
      && (p.efectivas.idiomas[0] !== 'Latino' || disponibilidadPropia);
    const meta = fotos ? miniaturas(BASE_URL, req.params.token, r.meta, p) : r.meta;
    return { meta: limpiar(reescribir(BASE_URL, req.params.token, p, [meta])[0]) };
  }
  catch (e: any) { req.log.error({ err: e?.message }, 'error en ficha'); anotarError(p, 'No se pudo abrir una ficha', e); return { meta: null }; }
});

app.get<{ Params: { token: string; tmdb: string; s: string; e: string; foto: string } }>(
  '/p/:token/fotograma/:tmdb/:s/:e/:foto', async (req, rep) => {
  const { token, tmdb, s, e, foto } = req.params;
  const p = perfilDe(token);
  if (!p) return rep.code(404).send();
  const r = await salud.medir('Arte de pósters', () => fotograma(tmdb, Number(s), Number(e), foto, disponibilidad, p));
  return enviarImagen(rep,r);
});

/** Póster de un título con el diseño del perfil (lo usan Nuvio y la vista previa del panel). */
function posterDe(p: NonNullable<ReturnType<typeof perfiles.efectivo>>, pedido: { type: 'movie' | 'series'; tmdbId: string; imdbId: string; rank?: number }) {
  return salud.medir('Arte de pósters', () => respuestaPoster(p, pedido, () => recursosDelPerfil(p)), (x) => (x.ok ? false : 'HTTP ' + x.status));
}

const votosDe = valoracionesGuardadas(new CacheDisco<Resenas>(path.join(DATA, 'valoraciones.db'), { vida: 60 * 86400e3, maximo: 30000 }));
function recursosDelPerfil(p: NonNullable<ReturnType<typeof perfiles.efectivo>>) {
  const cred = perfiles.credenciales(p.id);
  const clave = cred.mdblist || process.env.MDBLIST_API_KEY;
  return { ...recursosArte(p, cred), lat: disponibilidad,
    votos: clave ? (tipo: 'movie' | 'tv', imdb:string) => votosDe(tipo, imdb, clave) : undefined };
}
registrarImagenes(app, {
  host: process.env.ARTE_HOST_ANTERIOR, perfil: perfilDe, recursos: recursosDelPerfil, lat: disponibilidad,
  raiz: () => { const p = perfilInterno(); return p && perfiles.efectivo(p.id); },
});


/**
 * Pósters de un catálogo dibujados por detrás en cuanto Nuvio pide la lista (la primera vez tarda 1–5 s cada uno; luego
 * sale de la caché en ~0.1 s). Uno por uno o de a 3, sin repetir en 6 h; si hay mucha fila, se descarta lo nuevo.
 */
const posterCalentado = new Map<string, number>();
const filaPosters: string[] = [];
let calentando = 0;
function calentarPosters(urls: unknown[], log: { warn: (o: object, m: string) => void }) {
  const ahora = Date.now();
  for (const u of urls.slice(0, 40)) {
    if (typeof u !== 'string' || !u.startsWith(`${BASE_URL}/p/`) || !u.includes('/arte/')) continue;
    const ruta = u.slice(BASE_URL.length);
    if (ahora - (posterCalentado.get(ruta) ?? 0) < 6 * 3600e3 || filaPosters.length > 400) continue;
    posterCalentado.set(ruta, ahora);
    filaPosters.push(ruta);
  }
  if (posterCalentado.size > 20000) for (const k of [...posterCalentado.keys()].slice(0, 5000)) posterCalentado.delete(k);
  while (calentando < 3 && filaPosters.length) {
    calentando++;
    (async () => {
      try { for (let r; (r = filaPosters.shift()); ) await app.inject({ method: 'GET', url: r }).catch((e) => log.warn({ err: e?.message }, 'calentar póster')); }
      finally { calentando--; }
    })();
  }
}

app.get<{ Params: { token: string; type: string; tmdb: string; imdb: string }; Querystring: { rank?: string } }>(
  '/p/:token/arte/:type/:tmdb/:imdb.jpg', async (req, rep) => {
  const p = perfilDe(req.params.token);
  if (!p) return rep.code(404).send();
  const { type, tmdb, imdb } = req.params;
  if (type !== 'movie' && type !== 'series') return rep.code(404).send();
  const pedido = { tmdbId: tmdb, imdbId: imdb === 'none' ? '' : imdb, rank: req.query.rank === undefined ? undefined : Number(req.query.rank) };
  const r = await posterDe(p, { type, ...pedido }).catch(() => null);
  if (!r || !r.ok) return rep.code(r?.status === 404 ? 404 : 502).send();
  rep.header('content-type', r.headers.get('content-type') || 'image/jpeg')
    .header('cache-control', r.headers.get('cache-control') || 'private, max-age=86400')
    .header('x-arte-motor', r.headers.get('x-arte-motor') || 'python');
  return rep.send(Buffer.from(await r.arrayBuffer()));
});

app.get<{ Params: { token: string; id: string; archivo: string } }>('/p/:token/ver/:id/:archivo', async (req, rep) => {
  const p = perfilDe(req.params.token);
  if (!p) return rep.code(404).send();
  const r = await medios.abrirReproduccion(req.params.id, p.id, {
    reglas: huellaFuentes(p, perfiles.credenciales(p.id), req.params.token),
    range: req.headers.range,
    anotar: que => registro.anotar({ tipo: 'reproduccion', quien: p.nombre, perfilId: p.id, que }),
    lista: /\.m3u8$/i.test(req.params.archivo) ? async (url, signal) => {
      if (esProxyPropio(url)) return;
      const v = await relevo.pedir(url, baseDe(req.params.token), { ...req.headers, range: undefined }, signal);
      if (typeof v.cuerpo === 'string' && v.cuerpo.trimStart().startsWith('#EXTM3U')) return v.cuerpo;
      if (v.cuerpo instanceof ReadableStream) await v.cuerpo.cancel();
      throw new Fallo(v.estado >= 400 ? `HTTP ${v.estado}` : 'MIME');
    } : undefined,
  });
  if (!r) return rep.header('cache-control', 'no-store').code(404).send();
  req.log.info({ perfil: p.nombre, archivo: req.params.archivo }, 'reproducción');
  registro.anotar({ tipo: 'reproduccion', quien: p.nombre, perfilId: p.id, que: r.titulo ?? req.params.archivo, detalle: req.params.archivo }, 30 * 60e3);
  // Las listas de páginas web pasan por aquí: se adelantan los pedazos siguientes (la página se traba y no se nota) y
  // las atadas a la red del servidor, que al reproductor le darían 403, funcionan. Lo que ya sale de un proxy propio, no.
  if (r.lista) return rep.header('cache-control', 'no-store').type('application/vnd.apple.mpegurl').send(r.lista);
  return rep.header('cache-control', 'no-store').redirect(r.destino, 302);
});

const esProxyPropio = (url: string) => extensiones.some((x) => x.esProxyPropio?.(url));
async function relevar(req: FastifyRequest, rep: FastifyReply, url: string, token: string) {
  const corte = new AbortController();
  rep.raw.once('close', () => corte.abort());
  const r = await relevo.pedir(url, baseDe(token), req.headers, corte.signal).catch((e) => {
    if (!corte.signal.aborted) req.log.warn({ err: e?.message }, 'relevo de video');
    return null;
  });
  // Si la página no le contesta al servidor, que el reproductor lo intente directo (salvo lo atado a esta red).
  if ((!r || r.estado >= 400) && r?.estado !== 416 && !corte.signal.aborted && !atadoALaRed(url) && await esPublica(url)) return rep.header('cache-control', 'no-store').redirect(url, 302);
  if (!r) return rep.code(502).send();
  rep.code(r.estado).headers(r.cabeceras).header('cache-control', 'no-store');
  if (r.cuerpo instanceof Uint8Array) return rep.send(Buffer.from(r.cuerpo.buffer, r.cuerpo.byteOffset, r.cuerpo.length));
  if (!r.cuerpo || typeof r.cuerpo === 'string') return rep.send(r.cuerpo ?? '');
  if (req.method === 'HEAD') { corte.abort(); return rep.send(); }
  return rep.send(Readable.fromWeb(r.cuerpo as any));
}

app.get<{ Params: { token: string; nombre: string }; Querystring: { d?: string } }>('/p/:token/relevo/:nombre', { logLevel: 'warn' }, async (req, rep) => {
  const url = perfilDe(req.params.token) && relevo.leer(req.query.d);
  if (!url) return rep.code(404).send();
  return relevar(req, rep, url, req.params.token);
});

app.get<{ Params: { token: string; nombre: string }; Querystring: { simple?: string } }>('/p/:token/sub/:nombre', async (req, rep) => {
  if (!perfilDe(req.params.token)) return rep.code(404).send();
  const c = medios.reemplazos?.contenido(req.params.nombre, req.query.simple === '1');
  if (!c) return rep.code(404).send('sin subtítulo');
  return rep.header('content-type', c.tipo).header('cache-control', 'no-store').send(c.datos);
});

app.get<{ Params: { token: string; nombre: string } }>('/p/:token/subtexto/:nombre', async (req, rep) => {
  if (!perfilDe(req.params.token)) return rep.code(404).send();
  const t = textosSub.obtener(req.params.nombre.replace(/\.(srt|ass)$/, ''))?.valor;
  if (!t) return rep.code(404).send('sin subtítulo');
  return rep.header('content-type', t.ext === 'ass' ? 'text/x-ssa; charset=utf-8' : 'application/x-subrip; charset=utf-8').header('cache-control', 'private, max-age=86400').send(t.texto);
});
app.get<{ Params: { token: string; type: string; id: string; extra?: string } }>('/p/:token/subtitles/:type/:id/:extra?', async (req, rep) => {
  const p = perfilDe(req.params.token);
  if (!p) return rep.code(404).send({ subtitles: [] });
  const id = decodeURIComponent(req.params.id.replace(/\.json$/, ''));
  const extra = extraDe(req.params.extra), archivo = extra.filename;
  const propios = medios.subtitulosDeVideo({ base: baseDe(req.params.token), perfilId: p.id, videoId: id }, archivo);
  // De los addons, solo los elegidos (idiomas y cantidad del perfil), ya comprobados y servidos desde aquí.
  const pref = p.efectivas.subtitulos;
  const k = `${p.id}|${req.params.type}|${id}|${req.params.extra ?? ''}|${pref.idiomas}|${pref.maximo}`;
  const hit = cacheSubs.get(k);
  const deAddons = hit && Date.now() - hit.t < 6 * 3600e3 ? hit.v : !pref.idiomas.length ? [] : await salud.medir('Subtítulos', async () => {
    const cred = perfiles.credenciales(p.id);
    const idAddon = await idParaStreams(p, cred, req.params.type, id).catch(() => id);
    const pistas = archivo ? medios.info(`${archivo}|${extra.videoSize ?? ''}`)?.pistas ?? [] : [];
    return elegirSubtitulos(await subtitulosDePerfil(p, cred, req.params.type, idAddon, req.params.extra?.replace(/\.json$/, '')), leerSubtitulo, {
      idiomas: pref.idiomas, maximo: pref.maximo, archivo, integrados: idiomasIntegrados(pistas),
      urlDe: (n) => `${baseDe(req.params.token)}/subtexto/${n}`, limiteMs: 3000, alCompletar: (v) => { if (v.length) cacheSubs.set(k, { t: Date.now(), v }); } });
  }).then((v) => { if (v.length) { cacheSubs.set(k, { t: Date.now(), v }); if (cacheSubs.size > 500) cacheSubs.delete(cacheSubs.keys().next().value!); } return v; })
    .catch((e) => { req.log.warn({ err: e?.message }, 'subtítulos de addons'); return []; });
  return { subtitles: [...propios, ...deAddons] };
});

app.get('/salud', async () => ({ ok: true }));

app.get<{ Params: { archivo: string } }>('/fuentes/:archivo', async (req, rep) => {
  const { archivo } = req.params;
  if (!/^(?:panel\.css|Geist-(?:400|500|600)\.ttf|GeistMono-(?:400|500)\.ttf|Unbounded-(?:600|700)\.ttf)$/.test(archivo)) return rep.code(404).send();
  return rep.type(archivo === 'panel.css' ? 'text/css' : 'font/ttf').header('cache-control', 'public, max-age=86400')
    .send(await fs.promises.readFile(path.resolve('packages/ui/fonts', archivo)));
});

// Marca (logo e ícono): archivos fijos de marca/AN-play-*.
const MARCA = path.resolve('marca');
const TIPO_MARCA: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png' };
app.get<{ Params: { archivo: string } }>('/marca/:archivo', async (req, rep) => {
  const m = req.params.archivo.match(/^(AN-play-(?:cuadrado|transparente))\.(svg|png)$/);
  if (!m) return rep.code(404).send();
  return rep.header('content-type', TIPO_MARCA[m[2]]).header('cache-control', 'public, max-age=86400').send(fs.readFileSync(path.join(MARCA, req.params.archivo)));
});

/** Precalentamiento nocturno (se arma al final, cuando ya existe todo lo que usa). */
let precalentamiento: Precalentamiento | undefined;
ponerFormato(perfiles.credencialDe('formato-fecha', '') || process.env.AIONEXUS_FORMATO_FECHA);
{ const z = perfiles.credencialDe('zona-horaria', ''); if (ponerZona(z)) process.env.ZONA_HORARIA = z!; else process.env.ZONA_HORARIA ??= zona(); }
// TV en vivo incluida: sin países ni listas no hace nada.
const tv = new MotorTv(path.join(DATA, 'tv'), (m) => app.log.info(`tv: ${m}`), () => addonsInstalados(perfiles), pedirPorSalida);
registrarTv(app, tv, { clave: claveTv(SECRET_KEY), baseUrl: BASE_URL });
await tv.iniciar();
// Misma caché por perfil y mismas peticiones en curso que las filas del catálogo.
const portadas = new Portadas({
  ruta: path.join(DATA, 'portadas.db'),
  cifrador: new Cifrador(SECRET_KEY, 'aionexus/portadas'),
  origen(id) {
    const p = perfiles.efectivo(id);
    if (!p) return;
    const recursos = recursosDelPerfil(p);
    return {
      idioma: p.efectivas.idiomaMetadatos,
      detalle: recursos.detalle,
      async catalogo(c) {
        if (!admitePortada(c) || !p.efectivas.catalogos.some(x => x.type === c.type && x.id === c.id)) return [];
        return (await metasCatalogo(p, c.type, c.id, c.genre ? { genre: c.genre } : {}, true)).metas;
      },
    };
  },
});
portadas.depurar(id => !!perfiles.obtener(id));
registrarPortadas(app, portadas);
registrarPanel(app, perfiles, salud, registro, { portadas, clave: PANEL_CLAVE, secreto: SECRET_KEY, baseUrl: BASE_URL, sesiones: new Sesiones(path.join(DATA, 'sesiones.db')),
  // Cuentas en la misma base que los perfiles: el respaldo del panel las incluye.
  cuentas: new Cuentas(path.join(DATA, 'aionexus.db')),
  copiasNuvio: new CopiasNuvio(path.join(DATA, 'nuvio-copias.db')),
  extensiones, precalentamiento: () => precalentamiento, llavesAddons, cloudstream,
  // Las versiones guardadas de un servicio llevan sus datos anteriores. Las de una extensión no: su enlace se pide al reproducir.
  alCambiarServicio: (id, cuenta) => {
    const suyos = new Set(perfiles.listar(cuenta).map((p) => p.id));
    guardadas.depurar((s) => s?.service?.id !== id || !!versionPropia(String(s?.url ?? '')), 6 * 3600e3 + 1, (c) => suyos.has(c.split('|')[0]));
    poblados.clear();
  },
  tv: { motor: tv, manifiesto: `http://127.0.0.1:${PUERTO}/tv/${claveTv(SECRET_KEY)}/manifest.json`, publica: `${BASE_URL}/tv/${claveTv(SECRET_KEY)}` },
  vistaPoster: async (id, pedido, arte) => { const p = perfiles.efectivo(id); return p ? posterDe(arte === undefined ? p : { ...p, efectivas: { ...p.efectivas, arte } }, pedido) : null; } });

app.log.info(`verificador: ${verificador?.nombre ?? 'ninguno'}`);
configurarDescripciones(new CacheDisco(path.join(DATA, 'descripciones.db'), { vida: 180 * 86400e3, maximo: 10000 }));
configurarAnime(DATA, () => {
  if (process.env.AIONEXUS_PREPARAR_ANIME === '1')
    void iniciarAnimeStreams(renovarFuente).catch(() => app.log.warn('No se inició la base de anime de fuentes'));
});
await app.listen({ port: PUERTO, host: '0.0.0.0' });
// Precalentado de las filas de inicio más pesadas (recomendaciones, Top, temporada, últimos): uno a uno, al arrancar y
// cada 3 h, para que Nuvio siempre encuentre la respuesta guardada.
const PESADOS = /^nuvio\.recommended|trending|^seasonal\.|latest/;
const precalentar = async () => {
  for (const x of perfiles.listar()) {
    const p = perfiles.efectivo(x.id); if (!p) continue;
    for (const c of p.efectivas.catalogos.filter((c) => PESADOS.test(c.id))) {
      const t = Date.now();
      const r = await metasCatalogo(p, c.type, c.id, {}, true).catch(() => null);
      app.log.info({ perfil: p.nombre, catalogo: c.id, total: r?.metas?.length ?? 0, ms: Date.now() - t }, 'precalentado');
    }
  }
};
setTimeout(() => { void precalentar(); setInterval(() => void precalentar(), 3 * 3600e3).unref(); }, 20000).unref();
/**
 * Preparación nocturna (corta): el siguiente episodio de lo que sigue cada perfil y
 * unas pocas películas recomendadas. Poca cantidad a propósito: TorBox no permite revisar su caché en masa (aviso del 
 * 2026-12-15) y va como precarga. PREPARACION_NOCTURNA = tope por noche (0 = apagada).
 */
const TOPE_NOCHE = Number(process.env.PREPARACION_NOCTURNA ?? 40);
const noches = new CacheDisco<string>(path.join(DATA, 'nocturna.db'), { vida: 3 * 86400e3 });
const objetivosPerfil = async (x: { id: string }): Promise<{ type: string; id: string }[]> => {
  const p = perfiles.efectivo(x.id), n = nuvioDePerfil(x.id);
  if (!p || !n) return [];
  const cred = perfiles.credenciales(p.id), out: { type: string; id: string }[] = [], desde = Date.now() - 21 * 86400e3;
  const filas = await Promise.all([n.cliente.vistos(n.indice), n.cliente.progreso(n.indice)]).then(([a, b]) => [...a, ...b]);
  const ultimas = new Map<string, { s: number; e: number; at: number }>();
  for (const f of filas) {
    if (f.tipo === 'movie' || !f.at || f.at < desde || !f.season || !f.episode) continue;
    const base = f.id.split(':').slice(0, f.id.startsWith('tmdb:') ? 2 : 1).join(':');
    if (f.at > (ultimas.get(base)?.at ?? 0)) ultimas.set(base, { s: f.season, e: f.episode, at: f.at });
  }
  for (const [base, u] of [...ultimas].sort((a, b) => b[1].at - a[1].at).slice(0, 8)) {
    const [imdb, s, e] = (await idParaStreams(p, cred, 'series', `${base}:${u.s}:${u.e}`).catch(() => '')).split(':');
    const sig = imdb && s && e ? await siguienteEpisodio(imdb, Number(s), Number(e)).catch(() => null) : null;
    if (sig) out.push({ type: 'series', id: `${imdb}:${sig.s}:${sig.e}` });
  }
  const rec = p.efectivas.catalogos.find((c) => c.type === 'movie' && c.id.startsWith('nuvio.recommended'));
  const metas = rec ? (await metasCatalogo(p, rec.type, rec.id, {}).catch(() => ({ metas: [] }))).metas : [];
  for (const m of metas.slice(0, 4)) if (m?.id) out.push({ type: 'movie', id: String(m.imdb_id || m.id) });
  return out;
};
const prepararNoche = async (hasta: number) => {
  const { dia } = horaLocal(Date.now(), zona());
  if (!(TOPE_NOCHE > 0) || noches.obtener(dia)?.valor === 'completa') return;
  try {
    const listas: { token: string; perfil: string; type: string; id: string }[][] = [];
    let fallidos = 0;
    for (const x of perfiles.listar()) {
      const token = perfiles.enlaces(x.id).find((e) => e.token)?.token;
      if (!token) continue;
      try { listas.push((await objetivosPerfil(x)).map((o) => ({ ...o, token, perfil: x.id }))); }
      catch (e: any) { fallidos++; app.log.warn({ perfil: x.id, err: e?.message }, 'preparación nocturna: Nuvio no respondió'); }
    }
    let hechas = 0, listas12h = 0;
    const objetivos = repartir(listas, TOPE_NOCHE);
    for (const o of objetivos) {
      if (horaLocal(Date.now(), zona()).hora >= hasta) break;
      const id = await idParaStreams(perfiles.efectivo(o.perfil)!, perfiles.credenciales(o.perfil), o.type, o.id).catch(() => o.id);
      if (Date.now() - (guardadas.momento(`${o.perfil}|${o.type}/${id}`) ?? 0) < 12 * 3600e3) { listas12h++; continue; }
      await app.inject({ method: 'GET', url: `/p/${o.token}/stream/${o.type}/${encodeURIComponent(o.id)}.json`, headers: { 'x-aionexus-precarga': '1', 'x-aionexus-siguiente': 'adelanto', 'user-agent': 'okhttp/5.3.2' } });
      hechas++;
      await new Promise((ok) => setTimeout(ok, 30e3));
    }
    // Se marca al terminar: si un reinicio la corta, sigue donde iba (lo ya preparado hoy se salta).
    // Si Nuvio falló con algún perfil no se marca: se reintenta a los 10 minutos.
    if (!fallidos) noches.guardar(dia, 'completa');
    app.log.info({ hechas, yaListas: listas12h, porPerfil: listas.map((l) => l.length), fallidos, tope: TOPE_NOCHE }, 'preparación nocturna');
  } catch (e: any) { app.log.warn({ err: e?.message }, 'preparación nocturna'); }
};
ponerRegion(() => {
  const p = perfiles.listar().find((x) => !x.padreId);
  return p && perfiles.efectivo(p.id)?.efectivas.idiomaMetadatos.match(/-([A-Z]{2})$/)?.[1];
});
precalentamiento = new Precalentamiento({
  data: DATA, get zona() { return zona(); }, siguientes: prepararNoche,
  // Los de todos los perfiles, de a uno; `metasCatalogo` solo renueva lo que ya caducó.
  catalogos: async (seguir) => {
    let n = 0;
    for (const x of perfiles.listar()) {
      const p = perfiles.efectivo(x.id); if (!p) continue;
      for (const c of p.efectivas.catalogos) {
        if (!seguir()) return n;
        const t = Date.now(), r = await metasCatalogo(p, c.type, c.id, {}, true).catch(() => null);
        if (r?.metas?.length) n++;
        if (Date.now() - t > 300) await new Promise((ok) => setTimeout(ok, 2000)); // salió a la red: con calma
      }
    }
    app.log.info({ n }, 'precalentamiento: catálogos');
    return n;
  },
  despues: async (seguir) => { for (const x of extensiones) await x.noche?.turno(seguir); },
});
setInterval(() => void precalentamiento!.turno().catch((e) => app.log.warn({ err: e?.message }, 'precalentamiento')), 5 * 60e3).unref();
// Tablas de anime (Kitsu → IMDb) en segundo plano: el servidor ya atiende mientras bajan.
function comprobarAnime() {
  if (!perfiles.listar().some(x => {
    const p = perfiles.efectivo(x.id);
    return p && usaAnime(p);
  })) return;
  void iniciarMapeosAnime().catch(() => app.log.warn('No se iniciaron las tablas de anime'));
}
comprobarAnime();
setInterval(comprobarAnime, 15*60000).unref();
registro.anotar({ tipo: 'sistema', quien: 'Sistema', que: 'Servidor iniciado' });
app.log.info(`AIONexus escuchando en ${BASE_URL}`);

// Apagado ordenado (docker stop / despliegue): deja de aceptar peticiones, espera las que van (máx. 10 s)
// y cierra las bases con checkpoint, para que cada `.db` quede completo sin depender de su `-wal`.
let apagando = false;
for (const senal of ['SIGTERM', 'SIGINT'] as const) process.on(senal, async () => {
  tv.detener();
  if (apagando) return;
  apagando = true;
  app.log.info({ senal }, 'apagando');
  const limite = setTimeout(() => { cerrarBases(); process.exit(0); }, 10_000);
  try { registro.anotar({ tipo: 'sistema', quien: 'Sistema', que: 'Servidor apagado' }); await app.close(); } catch { /* seguir cerrando */ }
  await cerrarStreams();
  const n = cerrarBases();
  clearTimeout(limite);
  console.log(`bases cerradas: ${n}`);
  process.exit(0);
});
