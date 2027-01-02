import { ajena, origen } from './local.js';
import { tr, porIdioma, idiomaPanel, conIdioma, elegirIdioma, numeroPanel } from '@aionexus/ui';
/**
 * Panel web de administración (/panel). Páginas armadas en el servidor con @aionexus/ui.
 * Acceso con la contraseña PANEL_CLAVE; sesión en cookie firmada (HMAC), SameSite=Lax (los enlaces abiertos desde otra app conservan la sesión; los POST de otros sitios siguen sin cookie).
 */
import { IDIOMAS, IDIOMAS_FICHAS, idiomaDelNavegador, listaDeAudio, nombreDeIdioma } from '@aionexus/modelo';
import { inicioDeMes, formatoFecha, ponerFormato, ponerZona, zona, zonas } from './zona.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGOS, catalogosDisponibles, ORIGEN, TIPO, claveCatalogo, alternar, mover } from './catalogos.js';
import { addonsDisponibles, alternarAddon } from './fuentes.js';
import { Directorio, vistaDirectorio } from './directorio.js';
import { panelCloudstream } from './panel-cloudstream.js';
import type { AjustesCloudstream } from './cloudstream.js';
import { admitePortada } from './portadas.js';
import { muestraPortada, vistaPortadas } from './panel-portadas.js';
import { estadoTv, filtroExterno, guardarListasTv, leerListaExterna, listaValida, traerListasTv, tvConfigurada } from './tv.js';
import { usaTvIncluida } from './tv-incluida.js';
import { nombresPropios, FORMATO_CASA, vistaPreviaFormato, importarAIOStreams, catalogosDeAddons, leerGenerales, leerSalidas, proxyValido, servidorDe, probarSalida, pedirPorSalida, pedirAddonNuevo, releerSalidas, DIRECTA, cambiarLlaveTorbox, generalesDesdePerfil, SERVICIOS as DESCARGA, claveServicio, escribirServicio, leerServicio, servicioDe, servicioEnEnlace, enlaceConServicio, type DatosServicio, recursosDeManifiesto, tiempoValido, RECURSOS, TIPOS_MEDIO, ADDONS_INTEGRADOS, type AddonGeneral, type Recurso, type TipoMedio } from '@aionexus/streams';
import { ANIME_DOBLADO, hayFuenteAudio, importarAIOMetadata, catalogosDerivados, configDePerfil, valoresFichas, CAMPOS_FICHAS, type ValorFicha, traktDisponible, traktPedirCodigo, traktSondear, traktDesconectar, simklDisponible, simklPedirCodigo, simklSondear, simklDesconectar, anilistDisponible, anilistUrl, anilistGuardar, malDisponible, malIniciar, malTerminar, olvidarToken, mdblistUsuario, type CodigoDispositivo, type EstadoDispositivo } from '@aionexus/metadatos';
import type { Perfiles } from '@aionexus/perfiles';
import type { Salud, ResumenFuente } from '@aionexus/salud';
import type { Registro, TipoEvento, Evento } from '@aionexus/registro';
import { diferenciaCatalogos, sinCambios, type CatPerfil, type Perfil } from '@aionexus/modelo';
import { dispositivoDe, type Sesiones } from '@aionexus/sesiones';
import type { Cuentas, Cuenta } from '@aionexus/cuentas';
import { FUENTES_NOTA, pesosDe, SECCIONES_ARTE, aplicarArte, paresArte, PLANTILLA_BASE, PASTILLA, ordenPastilla } from './posteres.js';
import { IDIOMAS_SUBTITULOS } from '@aionexus/medios';
import { ETIQUETAS_NUVIO, OPCIONES_NUVIO, esSecretoNuvio } from './nuvio-etiquetas.js';
import { estadoAnime, regionActual, paisTop, leerBiblioteca, unirDefs, claveDef, claseDe, formDescubrir, paramsDescubrir, nuevoDescubrir, nuevaListaMdblist, nuevoTop, partesMdblist, GENEROS_TMDB, PLATAFORMAS_TMDB, ORDENES, PERIODOS, IDIOMAS_ORIGINALES, PAISES_ORIGEN, TOP_PLATAFORMAS, TOP_PAISES, PREDEFINIDOS, esEspecial, defDeAddon, type DefCatalogo, type FormDescubrir, type TipoCat } from '@aionexus/metadatos';
import { ClienteNuvio, entrarNuvio, emparejar, type CopiasNuvio, type PerfilNuvio, type BloqueAjustes, type AddonNuvio, type SesionNuvio } from '@aionexus/int-nuvio';
import {
  html, pagina, paginaSola, boton, avatar, estado, interruptor, tabla, listaDatos, copiable,
  campoTexto, opciones, aviso, barras, logoMarca, modal, abrir, abrirRemoto, selector, type Html, type Seccion,
} from '@aionexus/ui';

const COOKIE = 'ax_sesion';
/** Casilla de verificación visible (las .ax-opcion ocultan el control: son para grupos de radio). */
const casilla = (nombre: string, texto: string, marcada = false, valor = '1') => html`<label style="display:flex;gap:10px;align-items:center;cursor:pointer;color:var(--tinta-2);font-size:14px;line-height:1.4"><input type="checkbox" name="${nombre}" value="${valor}"${marcada ? html` checked` : ''} style="width:18px;height:18px;flex:0 0 18px;margin:0;accent-color:var(--tinta)"> ${texto}</label>`;

const SECCIONES = porIdioma((): Seccion[] => ([
  { id: 'perfiles', texto: tr("Perfiles"), href: '/panel/perfiles' },
  { id: 'catalogos', texto: tr("Catálogos"), href: '/panel/catalogos' },
  { id: 'fuentes', texto: tr("Fuentes"), href: '/panel/fuentes' },
  { id: 'registro', texto: tr("Registro"), href: '/panel/registro' },
  { id: 'ajustes', texto: tr("Ajustes"), href: '/panel/ajustes' },
]));

const idiomaAudio = (id: string) => idiomaPanel() === 'es' ? nombreDeIdioma(id)
  : id === 'Latino' ? 'Latin American Spanish' : id === 'Spanish' ? 'European Spanish' : id;
const fichasPanel = porIdioma(() => {
  if (idiomaPanel() === 'es') return IDIOMAS_FICHAS;
  const nombres = new Intl.DisplayNames(['en'], { type: 'language' });
  return IDIOMAS_FICHAS.map(([id, nombre]): [string,string] => [id, nombres.of(id) ?? nombre]);
});
const nombreIdioma = (lista: string[]) => (lista[0] ? idiomaAudio(lista[0]) : '—');
/** Opciones del idioma de audio de un perfil. */
const IDIOMAS_PERFIL = porIdioma((): [string, string][] => ([...IDIOMAS.map((i) => [i.id, idiomaAudio(i.id)] as [string, string]), ['Original', tr("Original (el del estreno)")]]));

const hace = (ms: number | null) => {
  if (!ms) return tr("Sin uso");
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 90) return tr("Hace un momento");
  if (s < 3600) return tr("Hace {0} min", Math.round(s / 60));
  if (s < 86400) return tr("Hace {0} h", Math.round(s / 3600));
  const d = Math.round(s / 86400);
  return d === 1 ? tr("Ayer") : tr("Hace {0} días", d);
};
const fecha = (ms: number) => new Intl.DateTimeFormat(idiomaPanel() === 'en' ? 'en' : formatoFecha(), { dateStyle: 'medium', timeZone: zona() }).format(ms);

export function registrarPanel(app: FastifyInstance, perfiles: Perfiles, salud: Salud, registro: Registro, o: { cloudstream?: AjustesCloudstream | null; clave?: string; secreto: string; baseUrl: string; sesiones: Sesiones; cuentas: Cuentas; copiasNuvio: CopiasNuvio; extensiones?: import('./extensiones.js').Extension[]; portadas?: import('@aionexus/portadas').Portadas; tv?: { motor: import('@aionexus/tv').MotorTv; manifiesto: string; publica: string }; precalentamiento?: () => import('./precalentamiento.js').Precalentamiento | undefined; llavesAddons?: import('./llaves-addons.js').LlavesAddons; alCambiarServicio?: (id: string, cuenta?: string) => void; vistaPoster?: (perfilId: string, pedido: { type: 'movie' | 'series'; tmdbId: string; imdbId: string }, arte?: string) => Promise<Response | null> }) {
  const seguro = o.baseUrl.startsWith('https://');
  const { cuentas } = o;
  // Cuenta de cada petición (AsyncLocalStorage: así las listas de perfiles salen filtradas sin pasar `req` a todo).
  const contexto = new AsyncLocalStorage<{ cuenta: Cuenta | null }>();
  const yo = () => contexto.getStore()?.cuenta ?? null;
  const esAdmin = () => yo()?.rol === 'admin';
  /** Perfiles que ve la cuenta actual: el administrador, todos; las demás, solo los suyos. */
  const visibles = (): Perfil[] => { const c = yo(); return !c ? [] : c.rol === 'admin' ? perfiles.listar() : perfiles.listar(c.id); };
  const puedeVer = (id: string) => { const c = yo(); return !!c && (c.rol === 'admin' || perfiles.cuentaDe(id) === c.id); };
  /** Dónde se guardan las llaves de la cuenta actual: el administrador, generales; las demás, de su cuenta. */
  const ambitoLlaves = () => (esAdmin() ? null : `cuenta:${yo()!.id}`);
  const llavesDe = () => (esAdmin() ? perfiles.credencialesCasa() : perfiles.credencialesCuenta(yo()!.id));
  const enlaceDe = (token: string) => `${o.baseUrl}/p/${token}/manifest.json`;
  /** Addons de Nuvio que AIONexus sustituye (hace lo de los dos) y cómo reconocer el propio. */
  const REEMPLAZA_AIONEXUS = /aiostreams|aiometadata|aio-?proxy/i;
  const esAIONexus = (url: string) => url.startsWith(`${o.baseUrl}/p/`);

  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 5 * 1024 * 1024 }, (_req, cuerpo, listo) =>
    listo(null, [...new URLSearchParams(cuerpo as string)].reduce((o: Record<string, string | string[]>, [k, v]) => {
      // «nombre[]» junta todos los valores (grupos de casillas); lo demás: gana el último (casilla después de su oculto en 0).
      if (k.endsWith('[]')) { const n = k.slice(0, -2); o[n] = [...((o[n] as string[] | undefined) ?? []), v]; } else o[k] = v;
      return o;
    }, {})));

  const cookies = (req: FastifyRequest) => Object.fromEntries((req.headers.cookie ?? '').split(';')
    .map((c) => c.trim().split('=')).filter((p) => p.length === 2).map(([k, v]) => [k, decodeURIComponent(v)]));
  const tokenDe = (req: FastifyRequest) => cookies(req)[COOKIE] ?? '';
  // La huella es el sello de la contraseña de la cuenta: al cambiarla, sus sesiones dejan de valer (como AIOStreams).
  const sesionValida = (req: FastifyRequest) => o.sesiones.validar(tokenDe(req), (c) => cuentas.sello(c));
  /** edad en segundos; null = cookie de sesión del navegador (se borra al cerrarlo). */
  const ponerCookie = (rep: FastifyReply, valor: string, edad: number | null) =>
    rep.header('set-cookie', `${COOKIE}=${valor}; Path=/panel; HttpOnly; SameSite=Lax${edad == null ? '' : `; Max-Age=${edad}`}${seguro ? '; Secure' : ''}`);

  const cambio_ = (nombre: string, que: string, perfilId?: string, detalle?: string) => cambio(`${que} · ${nombre}`, perfilId, detalle);
  const cambio = (que: string, perfilId?: string, detalle?: string) => registro.anotar({ tipo: 'cambio', quien: yo()?.nombre ?? tr("Administrador"), perfilId, que, detalle });
  const horaCorta = (t: number) => new Intl.DateTimeFormat(idiomaPanel() === 'en' ? 'en' : formatoFecha(), { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zona() }).format(t);
  const responder = (rep: FastifyReply, h: Html, codigo = 200) =>
    rep.code(codigo).header('content-type', 'text/html; charset=utf-8').header('cache-control', 'no-store')
      .header('x-frame-options', 'DENY').header('referrer-policy', 'same-origin').send(h.s);

  // Intentos fallidos por origen y por cuenta (ventana de 15 min).
  const TOPE_CUENTA = 40;
  const fallos = new Map<string, { n: number; hasta: number }>();
  const bloqueado = (k: string, tope = 8) => { const f = fallos.get(k); return !!f && f.hasta > Date.now() && f.n >= tope; };
  const fallo = (ip: string) => {
    if (fallos.size > 5000) for (const [k, x] of fallos) if (x.hasta <= Date.now()) fallos.delete(k);
    const f = fallos.get(ip);
    fallos.set(ip, f && f.hasta > Date.now() ? { n: f.n + 1, hasta: f.hasta } : { n: 1, hasta: Date.now() + 15 * 60_000 });
  };

  /** Solo rutas propias del panel, para no abrir redirecciones a otros sitios. */
  const volverSeguro = (v: unknown) => (typeof v === 'string' && /^\/panel\/[^\\]*$/.test(v) && !v.startsWith('/panel/entrar') && !v.startsWith('/panel//')) ? v : '/panel/perfiles';
  const pantallaEntrar = (msg?: Html, usuario = '', volver = '') => paginaSola(tr("Entrar"), html`<form method="post" action="/panel/entrar${volver ? `?volver=${encodeURIComponent(volver)}` : ''}">
<a class="ax-logo" href="/panel" style="padding:0">${logoMarca()}AIONexus</a>
<div><h1 class="ax-titulo">${tr("Bienvenido de nuevo")}</h1><p class="ax-sub" style="margin-bottom:0">${tr("Entra con tu cuenta de AIONexus.")}</p></div>
${msg ?? ''}${campoTexto({ nombre: 'usuario', etiqueta: tr("Usuario"), valor: usuario, requerido: true, auto: 'username' })}
${campoTexto({ nombre: 'clave', etiqueta: tr("Contraseña"), tipo: 'password', requerido: true, auto: 'current-password' })}
${casilla('recordar', tr("Mantener la sesión iniciada en este dispositivo"), true)}
${boton(tr("Entrar"), { variante: 'principal', tipo: 'submit' })}</form>`);
  /** Primera vez: la contraseña actual del panel (PANEL_CLAVE) pasa a ser la de la cuenta de administrador. */
  const pantallaPrimera = (msg?: Html, v: Record<string, string> = {}) => paginaSola(tr("Crear tu cuenta"), html`<form method="post" action="/panel/entrar">
<a class="ax-logo" href="/panel" style="padding:0">${logoMarca()}AIONexus</a>
<div><h1 class="ax-titulo">${tr("Crea tu cuenta")}</h1><p class="ax-sub" style="margin-bottom:0">${tr("AIONexus ahora usa cuentas. La tuya será la de administrador, con la contraseña actual del panel, y tendrá todos los perfiles que ya existen.")}</p></div>
${msg ?? ''}${campoTexto({ nombre: 'usuario', etiqueta: tr("Usuario"), valor: v.usuario ?? '', requerido: true, auto: 'username', ayuda: tr("De 3 a 32 letras, números, punto o guion, sin espacios.") })}
${campoTexto({ nombre: 'clave', etiqueta: tr("Contraseña actual del panel"), tipo: 'password', requerido: true, auto: 'current-password' })}
${casilla('recordar', tr("Mantener la sesión iniciada en este dispositivo"), true)}
${boton(tr("Crear cuenta y entrar"), { variante: 'principal', tipo: 'submit' })}</form>`);

  const abrirSesion = (req: FastifyRequest, rep: FastifyReply, c: Cuenta, recordar: boolean) => {
    // Como AIOStreams: sin «mantener», 1 día y cookie de navegador; con él, 30 días renovables hasta 90.
    const disp = dispositivoDe(String(req.headers['user-agent'] ?? ''));
    const s = o.sesiones.abrir(c.id, cuentas.sello(c.id), recordar, disp);
    cuentas.tocar(c.id);
    ponerCookie(rep, s.token, recordar ? Math.ceil((s.vence - Date.now()) / 1000) + 60 * 86400 : null);
    contexto.run({ cuenta: c }, () => cambio(tr("Entró al panel desde {0}", nombreDispositivo(disp))));
  };

  // Las bases anteriores conservan el idioma de la interfaz incluso con un navegador en inglés.
  const preferencia = () => perfiles.credencialDe('idioma-panel', '') ?? (cuentas.hay() ? 'es' : 'auto');
  app.addHook('onRequest', (req, rep, done) => {
    if (!/^\/panel(?:[/?]|$)/.test(req.url)) return done();
    const idioma = elegirIdioma(preferencia(), req.headers['accept-language']);
    rep.header('Content-Language', idioma).header('Vary', 'Accept-Language');
    conIdioma(idioma, done);
  });
  const SOLO_ADMIN = /^\/panel\/(cuentas(?!\/mal$)|ajustes\/(idioma|revocar-todos|respaldo|extension))(\/|$)/;
  // Todo /panel pasa por aquí: sin sesión, a entrar. Las invitaciones se abren sin sesión.
  // Gancho con `done` (no async) para que la cuenta quede en el contexto de toda la petición.
  app.addHook('onRequest', (req, rep, done) => {
    const url = req.url.split('?')[0];
    if (url !== '/panel' && !url.startsWith('/panel/')) return done();
    if (req.method !== 'GET' && req.method !== 'HEAD' && ajena(req, o.baseUrl)) { rep.code(403).send(tr("El formulario se envió desde otra página.")); return; }
    if (!cuentas.hay() && !o.clave) { rep.code(404).send(tr("Panel desactivado: falta PANEL_CLAVE para crear la primera cuenta.")); return; }
    if (url === '/panel/entrar' || url.startsWith('/panel/invitacion/')) return contexto.run({ cuenta: null }, done);
    const s = sesionValida(req);
    const c = s ? cuentas.obtener(s.cuenta) : null;
    if (!c) { if (req.method === 'GET') rep.redirect(url === '/panel' ? '/panel/entrar' : `/panel/entrar?volver=${encodeURIComponent(req.url)}`); else rep.code(401).send({ error: tr("sesión vencida") }); return; }
    // Renueva la cookie en cada página: así las sesiones abiertas con la cookie vieja (SameSite=Strict) pasan a Lax solas.
    if (req.method === 'GET' && s) ponerCookie(rep, tokenDe(req), s.recordada ? Math.ceil((s.vence - Date.now()) / 1000) + 60 * 86400 : null);
    if (SOLO_ADMIN.test(url) && c.rol !== 'admin') { rep.code(404).send(tr("No encontrado")); return; }
    contexto.run({ cuenta: c }, done);
  });
  // Ningún perfil ajeno: se revisa todo id de perfil que llegue por ruta, consulta o formulario.
  app.addHook('preHandler', async (req, rep) => {
    if (!req.url.startsWith('/panel/') || !yo()) return;
    const p = req.params as any, q = req.query as any, b = (req.body && typeof req.body === 'object' ? req.body : {}) as any;
    const ids = [p?.id, q?.id, q?.perfil, b.destino, b.padre].filter((x) => typeof x === 'string' && x && x !== 'nuevo');
    if (ids.some((id) => perfiles.obtener(id) && !puedeVer(id))) return rep.code(404).send(tr("No encontrado"));
  });

  // La dirección sola lleva al panel.
  app.get('/', async (_req, rep) => rep.redirect('/panel'));
  // Páginas del panel que no existen (o con «/» al final): al inicio del panel en vez del error en JSON.
  app.setNotFoundHandler((req, rep) => {
    const url = req.url.split('?')[0];
    if (req.method === 'GET' && (url === '/panel/' || url.startsWith('/panel/'))) return rep.redirect('/panel/perfiles');
    return rep.code(404).send({ message: `Route ${req.method}:${url} not found`, error: 'Not Found', statusCode: 404 });
  });
  app.get('/panel/entrar', async (req, rep) => {
    const volver = volverSeguro((req.query as any)?.volver);
    if (sesionValida(req)) return rep.redirect(volver);
    return responder(rep, cuentas.hay() ? pantallaEntrar(undefined, '', volver === '/panel/perfiles' ? '' : volver) : pantallaPrimera());
  });
  app.post<{ Body: { usuario?: string; nombre?: string; clave?: string; recordar?: string } }>('/panel/entrar', async (req, rep) => {
    if (bloqueado(origen(req))) return responder(rep, (cuentas.hay() ? pantallaEntrar : pantallaPrimera)(aviso(tr("Demasiados intentos. Espera unos minutos."), true)), 429);
    const v = req.body ?? {};
    const recordar = v.recordar === '1';
    if (!cuentas.hay()) {
      const h = (x: string) => createHash('sha256').update(x).digest();
      if (!o.clave || !timingSafeEqual(h((v.clave ?? '').trim()), h(o.clave.trim()))) {
        fallo(origen(req));
        return responder(rep, pantallaPrimera(aviso(tr("Esa no es la contraseña actual del panel."), true), v as any), 401);
      }
      let c: Cuenta;
      try { c = cuentas.crear(v.usuario ?? '', '', (v.clave ?? '').trim(), 'admin'); }
      catch (e: any) { return responder(rep, pantallaPrimera(aviso(tr(String(e?.message ?? e)), true), v as any), 400); }
      perfiles.guardarCredencial('idioma-panel', 'auto', null);
      const n = perfiles.asignarSinCuenta(c.id);
      fallos.delete(origen(req));
      abrirSesion(req, rep, c, recordar);
      contexto.run({ cuenta: c }, () => cambio(tr("Creó la cuenta de administrador «{0}» ({1} perfiles)", c.usuario, n)));
      return rep.redirect('/panel/perfiles', 303);
    }
    const deCuenta = `cuenta:${String(v.usuario ?? '').trim().toLowerCase().slice(0, 64)}`;
    if (bloqueado(deCuenta, TOPE_CUENTA)) return responder(rep, pantallaEntrar(aviso(tr("Demasiados intentos. Espera unos minutos."), true)), 429);
    const c = cuentas.entrar(v.usuario ?? '', v.clave ?? '');
    if (!c) {
      fallo(origen(req)); fallo(deCuenta);
      req.log.warn({ ip: origen(req) }, 'panel: usuario o contraseña incorrectos');
      const vv = volverSeguro((req.query as any)?.volver);
      return responder(rep, pantallaEntrar(aviso(tr("Usuario o contraseña incorrectos."), true), v.usuario ?? '', vv === '/panel/perfiles' ? '' : vv), 401);
    }
    fallos.delete(origen(req)); fallos.delete(deCuenta);
    abrirSesion(req, rep, c, recordar);
    return rep.redirect(volverSeguro((req.query as any)?.volver), 303);
  });

  // Invitaciones: enlace de un solo uso para que alguien cree su cuenta.
  const pantallaInvitacion = (token: string, nombre: string, msg?: Html, v: Record<string, string> = {}) => paginaSola(tr("Crear tu cuenta"), html`<form method="post" action="/panel/invitacion/${token}">
<a class="ax-logo" href="/panel" style="padding:0">${logoMarca()}AIONexus</a>
<div><h1 class="ax-titulo">${tr("Hola,")} ${nombre}</h1><p class="ax-sub" style="margin-bottom:0">${tr("Te invitaron a AIONexus. Elige tu usuario y contraseña.")}</p></div>
${msg ?? ''}${campoTexto({ nombre: 'usuario', etiqueta: tr("Usuario"), valor: v.usuario ?? '', requerido: true, auto: 'username', ayuda: tr("De 3 a 32 letras, números, punto o guion, sin espacios.") })}
${campoTexto({ nombre: 'clave', etiqueta: tr("Contraseña"), tipo: 'password', requerido: true, auto: 'new-password', ayuda: tr("Al menos 8 caracteres.") })}
${casilla('recordar', tr("Mantener la sesión iniciada en este dispositivo"), true)}
${boton(tr("Crear cuenta"), { variante: 'principal', tipo: 'submit' })}</form>`);
  const invitacionVencida = () => paginaSola(tr("Invitación"), html`<div style="display:flex;flex-direction:column;gap:16px"><a class="ax-logo" href="/panel" style="padding:0">${logoMarca()}AIONexus</a>
<h1 class="ax-titulo">${tr("Invitación no válida")}</h1><p class="ax-sub">${tr("Ya se usó o venció. Pide otra a quien te invitó.")}</p>${boton(tr("Ir a entrar"), { href: '/panel/entrar' })}</div>`);
  app.get<{ Params: { token: string } }>('/panel/invitacion/:token', async (req, rep) => {
    const inv = cuentas.invitacion(req.params.token);
    return responder(rep, inv ? pantallaInvitacion(req.params.token, inv.nombre) : invitacionVencida(), inv ? 200 : 404);
  });
  app.post<{ Params: { token: string }; Body: Record<string, string> }>('/panel/invitacion/:token', async (req, rep) => {
    if (bloqueado(origen(req))) return responder(rep, invitacionVencida(), 429);
    const inv = cuentas.invitacion(req.params.token);
    if (!inv) { fallo(origen(req)); return responder(rep, invitacionVencida(), 404); }
    const v = req.body ?? {};
    let c: Cuenta;
    try { c = cuentas.aceptar(req.params.token, v.usuario ?? '', v.clave ?? '', v.usuario ?? ''); }
    catch (e: any) { return responder(rep, pantallaInvitacion(req.params.token, inv.nombre, aviso(tr(String(e?.message ?? e)), true), v), 400); }
    abrirSesion(req, rep, c, v.recordar === '1');
    contexto.run({ cuenta: c }, () => cambio(tr("Creó su cuenta «{0}» con una invitación", c.usuario)));
    return rep.redirect('/panel/perfiles', 303);
  });
  app.post('/panel/salir', async (req, rep) => { o.sesiones.cerrar(tokenDe(req)); ponerCookie(rep, '', 0); return rep.redirect('/panel/entrar', 303); });
  app.get('/panel', async (_req, rep) => rep.redirect('/panel/perfiles'));

  const lateral = (lista: Perfil[], actual?: string) => html`<div class="ax-nav"><p class="ax-rotulo" style="margin:0 10px 6px">${tr("Perfiles")}</p>
${lista.map((p) => html`<a class="ax-menu" href="/panel/perfiles?id=${encodeURIComponent(p.id)}"${p.id === actual ? html` aria-current="true"` : ''}>${avatar(p.nombre, { tamano: 'chico', activo: p.id === actual })}${p.nombre}</a>`)}</div>`;
  const nombreFuente = (f: string) => { const n = f.replace(/^Addon · /, ''); return n.charAt(0).toUpperCase() + n.slice(1); };
  /** Pie de la barra lateral con el estado real de las fuentes. */
  const estadoGeneral = () => {
    const pausa = o.llavesAddons?.enPausa() ?? [];
    const rechazados = o.llavesAddons?.serviciosRechazados() ?? [];
    if (rechazados.length) return html`<a href="/panel/fuentes?ver=servicios" style="text-decoration:none">${estado(rechazados.length === 1 ? tr("{0} rechazado", rechazados[0].nombre) : tr("{0} servicios rechazados", rechazados.length), 'error')}</a>`;
    if (pausa.length) return html`<a href="/panel/fuentes?ver=addons" style="text-decoration:none">${estado(pausa.length === 1 ? tr("{0} en pausa", pausa[0].nombre) : tr("{0} addons en pausa", pausa.length), 'error')}</a>`;
    const malas = salud.resumen().filter((f) => f.estado === 'con-errores');
    return malas.length
      ? html`<a href="/panel/fuentes" style="text-decoration:none">${estado(malas.length === 1 ? tr("{0} con errores", nombreFuente(malas[0].fuente)) : tr("{0} fuentes con errores", malas.length), 'error')}</a>`
      : estado(tr("Todo funcionando"));
  };
  const pieSalir = porIdioma(() => (html`<form method="post" action="/panel/salir">${boton(tr("Salir"), { variante: 'texto', tipo: 'submit', chico: true })}</form>`));
  const marco = (titulo: string, actual: string, contenido: Html, extra: { lista?: Perfil[]; elegido?: string; accion?: Html } = {}) =>
    pagina({ titulo, actual, secciones: SECCIONES(), contenido, pieExtra: pieSalir(), estadoPie: estadoGeneral(),
      lateral: lateral(extra.lista ?? visibles(), extra.elegido),
      accion: extra.accion ?? boton(tr("Nuevo perfil"), { variante: 'principal', href: '/panel/perfiles/nuevo' }) });

  // ── Perfiles ──────────────────────────────────────────────────────────────
  app.get<{ Querystring: { id?: string; nuevo?: string } }>('/panel/perfiles', async (req, rep) => {
    await sincronizarNombres();
    const lista = visibles();
    const elegido = lista.find((p) => p.id === req.query.id) ?? lista[0];
    const ultimas = registro.ultimaReproduccion();
    const inicioMes = inicioDeMes(Date.now());
    const delMes = registro.conteoReproducciones(inicioMes);
    const filas = lista.map((p) => ({ p, ef: perfiles.efectivo(p.id)!.efectivas, uso: perfiles.ultimoUso(p.id), ultima: ultimas.get(p.id), mes: delMes.get(p.id) ?? 0 }));
    // «Ahora»: lo último que abrió si fue hace menos de 3 h; si no, hace cuánto usó su enlace.
    const ahora = (f: (typeof filas)[number]) => f.ultima && Date.now() - f.ultima.t < 3 * 3600e3
      ? html`<span style="color:var(--tinta-2)">${f.ultima.que}</span>` : html`<span style="color:var(--tinta-3)">${hace(f.ultima?.t ?? f.uso)}</span>`;
    const cuerpoTabla = lista.length
      ? tabla({
          seleccionada: (f) => f.p.id === elegido?.id,
          filas,
          columnas: [
            { titulo: tr("Nombre"), celda: (f) => html`<a class="ax-nombre" href="/panel/perfiles?id=${encodeURIComponent(f.p.id)}#detalle">${avatar(f.p.nombre, { activo: f.p.id === elegido?.id })}${f.p.nombre}</a>` },
            { titulo: tr("Idioma"), celda: (f) => nombreIdioma(f.ef.idiomas) },
            { titulo: tr("Modo"), secundaria: true, celda: (f) => (f.ef.modo === 'auto' ? 'Auto' : tr("Versiones")) },
            { titulo: tr("Ahora"), secundaria: true, celda: ahora },
            { titulo: tr("Este mes"), celda: (f) => numeroPanel(f.mes), num: true },
          ],
        })
      : html`<p class="ax-vacio">${tr("Aún no hay perfiles. Crea el primero con «Nuevo perfil».")}</p>`;

    const seccion = html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Perfiles")}</h1>
<p class="ax-sub">${tr("Idioma, modo de reproducción y enlace de Nuvio de cada perfil.")}</p>${cuerpoTabla}
${actividad(registro.listar({ tipo: 'reproduccion', limite: 6, perfilIds: esAdmin() ? undefined : visibles().map((p) => p.id) }))}</section>`;
    const nuvioLista = elegido ? await perfilesNuvio(perfiles.cuentaDe(elegido.id)) : null;
    const contenido = html`<div class="ax-cuerpo">${seccion}${elegido ? detalle(elegido, lista, req.query.nuevo === '1', nuvioLista) : ''}</div>`;
    return responder(rep, marco(tr("Perfiles"), 'perfiles', contenido, { lista, elegido: elegido?.id }));
  });

  const actividad = (ev: Evento[]) => ev.length ? html`<h2 style="margin:40px 0 12px;font-size:14px;font-weight:600">${tr("Actividad reciente")}</h2>
<div class="ax-actividad">${ev.map((e) => html`<span class="ax-mono" style="color:var(--tinta-4)">${horaCorta(e.t)}</span><b>${e.tipo === 'sistema' && e.quien === 'Sistema' ? tr('Sistema') : e.quien}</b><span class="ax-que">${textoEvento(e.que)}</span>`)}</div>
<p style="margin:12px 0 0"><a href="/panel/registro" style="font-size:13px;color:var(--tinta-3)">${tr("Ver todo el registro")}</a></p>` : '';

  function detalle(p: Perfil, lista: Perfil[], recienCreado: boolean, nuvio: PerfilNuvio[] | null): Html {
    const vinculado = perfiles.nuvioDe(p.id);
    const ef = perfiles.efectivo(p.id)!.efectivas;
    const enlaces = perfiles.enlaces(p.id);
    const visibles = enlaces.filter((e) => e.token);
    const padre = p.padreId ? lista.find((x) => x.id === p.padreId) : undefined;
    const accion = `/panel/perfiles/${encodeURIComponent(p.id)}/preferencia`;
    const base = `/panel/perfiles/${encodeURIComponent(p.id)}`;
    return html`<aside class="ax-detalle" id="detalle" aria-label="Detalle de ${p.nombre}">
<div style="display:flex;align-items:center;gap:14px">${avatar(p.nombre, { activo: true, tamano: 'grande' })}
<div style="flex:1;min-width:0"><h2 class="ax-titulo-2">${p.nombre}</h2><p style="margin:3px 0 0;font-size:13px;color:var(--tinta-3)">${nombreIdioma(ef.idiomas)} · ${ef.modo === 'auto' ? 'Auto' : tr("Versiones")}</p></div>
${boton(tr("Editar"), { chico: true, href: `${base}/editar` })}</div>
${recienCreado ? aviso(tr("Perfil creado. Copia su enlace y agrégalo en Nuvio como addon.")) : ''}
<div class="ax-campo"><span class="ax-rotulo">${tr("Enlace para Nuvio")}</span>
${visibles.length ? visibles.map((e) => html`${copiable(enlaceDe(e.token!))}<span class="ax-ayuda">${tr("Creado")} ${fecha(e.creado)} · ${hace(e.ultimoUso).toLowerCase()}</span>`) : html`<span class="ax-ayuda">${enlaces.length ? tr("Enlace activo. No se puede mostrar porque es de una versión anterior.") : tr("Sin enlace activo.")}</span>`}
<form method="post" action="${base}/enlaces">${boton(enlaces.length ? tr("Crear otro enlace") : tr("Crear enlace"), { chico: true, tipo: 'submit' })}</form></div>
${listaDatos([
  [tr("Idioma"), ef.idiomas.map(idiomaAudio).join(', ')],
  [tr("Resultados"), ef.modo === 'auto' ? tr("El mejor, directo") : tr("Hasta {0} versiones", ef.maxResultados)],
  [tr("Catálogos"), (() => { const n = ef.catalogos.map(nombreCatalogo).filter((v, i, a) => a.indexOf(v) === i); return n.length > 6 ? tr("{0} y {1} más", n.slice(0, 6).join(', '), n.length - 6) : n.join(', ') || '—'; })()],
  [tr("Pósters"), ef.arte ? tr("Con diseño") : tr("Originales")],
  [tr("Basado en"), padre?.nombre ?? '—'],
])}
<div class="ax-campo"><span class="ax-rotulo">${tr("Personalizar")} ${p.nombre}</span>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${[
  boton(tr("Idioma y versiones"), { chico: true, href: `${base}/editar` }),
  boton(tr("Pósters"), { chico: true, href: `${base}/posteres` }),
  boton(tr("Catálogos"), { chico: true, href: `/panel/catalogos?perfil=${encodeURIComponent(p.id)}` }),
  boton(tr("Formato"), { chico: true, href: `/panel/fuentes/formato?perfil=${encodeURIComponent(p.id)}` }),
  boton(tr("Cuentas"), { chico: true, href: `${base}/cuentas` }),
  ...(vinculado != null ? [boton(tr("Ajustes de Nuvio"), { chico: true, href: `${base}/nuvio` })] : []),
]}</div><span class="ax-ayuda">${tr("Los ajustes sin cambiar se toman")} ${padre ? tr("de {0}", padre.nombre) : tr("de los predeterminados")}.</span></div>
${nuvio ? html`<div class="ax-campo"><span class="ax-rotulo">${tr("Perfil de Nuvio")}</span>
<form method="post" action="${base}/nuvio/vincular" style="display:flex;gap:8px;flex-wrap:wrap"><select class="ax-entrada" name="indice" aria-label="${tr("Perfil de Nuvio")}" style="flex:1;min-width:150px">
<option value="">${tr("Sin vincular")}</option>${nuvio.map((n) => html`<option value="${n.indice}"${n.indice === vinculado ? html` selected` : ''}>${n.nombre}</option>`)}</select>${boton(tr("Vincular"), { chico: true, tipo: 'submit' })}</form>
${vinculado != null ? '' : html`<span class="ax-ayuda">${tr("Usa el nombre de Nuvio y permite cambiar sus ajustes desde el panel.")}</span>`}</div>` : ''}
<div class="ax-ajustes">
${interruptor({ etiqueta: tr("Solo audio en su idioma"), ayuda: tr("Si no hay, muestra todo ordenado"), activo: ef.idiomaEstricto, accion, clave: 'idiomaEstricto' })}
${interruptor({ etiqueta: tr("Modo Auto"), ayuda: tr("Reproduce la mejor versión al instante"), activo: ef.modo === 'auto', accion, clave: 'auto' })}
</div>
${enlaces.length ? html`<div style="margin-top:auto;display:flex;flex-direction:column;gap:6px">${enlaces.map((e, i) => html`<form method="post" action="${base}/enlaces/${e.id}/revocar" data-confirmar="${tr("¿Revocar este enlace? Nuvio dejará de mostrar el addon de {0} hasta que pongas uno nuevo.", p.nombre)}">${boton(enlaces.length > 1 ? tr("Revocar enlace {0}", i + 1) : tr("Revocar enlace"), { variante: 'peligro', tipo: 'submit' })}</form>`)}</div>` : ''}
</aside>`;
  }

  app.post<{ Params: { id: string }; Body: { clave?: string; valor?: unknown } }>('/panel/perfiles/:id/preferencia', async (req, rep) => {
    const { clave, valor } = req.body ?? {};
    if (typeof valor !== 'boolean') return rep.code(400).send({ error: tr("valor inválido") });
    const cambio = clave === 'idiomaEstricto' ? { idiomaEstricto: valor } : clave === 'auto' ? { modo: valor ? 'auto' : 'manual' } : null;
    if (!cambio) return rep.code(400).send({ error: tr("clave desconocida") });
    const r = perfiles.actualizar(req.params.id, { preferencias: cambio });
    if (!r) return rep.code(404).send({ error: tr("perfil no existe") });
    req.log.info({ perfil: req.params.id, cambio }, 'panel: preferencia');
    cambio_(r.nombre, clave === 'auto' ? (valor ? tr("Activó Modo Auto") : tr("Apagó Modo Auto")) : (valor ? tr("Activó «Solo audio en su idioma»") : tr("Apagó «Solo audio en su idioma»")), r.id);
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/enlaces', async (req, rep) => {
    if (!perfiles.obtener(req.params.id)) return rep.code(404).send(tr("Perfil no existe"));
    perfiles.crearEnlace(req.params.id);
    req.log.info({ perfil: req.params.id }, 'panel: enlace creado');
    cambio_(perfiles.obtener(req.params.id)!.nombre, tr("Creó un enlace para Nuvio"), req.params.id);
    return rep.redirect(`/panel/perfiles?id=${encodeURIComponent(req.params.id)}`, 303);
  });

  app.post<{ Params: { id: string; enlace: string } }>('/panel/perfiles/:id/enlaces/:enlace/revocar', async (req, rep) => {
    if (perfiles.revocarPorId(req.params.enlace, req.params.id)) cambio_(perfiles.obtener(req.params.id)?.nombre ?? '?', tr("Revocó un enlace"), req.params.id);
    req.log.info({ perfil: req.params.id }, 'panel: enlace revocado');
    return rep.redirect(`/panel/perfiles?id=${encodeURIComponent(req.params.id)}`, 303);
  });

  // ── Nuevo perfil ──────────────────────────────────────────────────────────
  type ValoresForm = { nombre?: string; idioma?: string; modo?: string; padre?: string; estricto?: string; max?: string; res?: string | string[]; fichas?: string; conSubs?: string; subs?: string | string[]; subsMax?: string };
  const RESOLUCIONES = ['2160p', '1440p', '1080p', '720p', '576p', '480p'];
  const MAXIMOS = ['10', '20', '30', '50'];
  const SUBS_MAXIMOS = ['1', '2', '3', '5'];
  const formNuevo = (v: ValoresForm = {}, error?: string, editar?: Perfil) => {
    const lista = visibles();
    const idioma = v.idioma ?? 'Original', fichas = v.fichas ?? 'en-US', marcados = [v.subs ?? []].flat();
    // A la vista, los que usa el perfil; los demás, plegados.
    const cercanos = new Set([...listaDeAudio(idioma, fichas), 'English', ...marcados]);
    const sub = (x: string) => casilla('subs[]', idiomaAudio(x), marcados.includes(x), x);
    const rejilla = (l: string[]) => html`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">${l.map(sub)}</div>`;
    const prohibidos = editar ? [editar.id, ...perfiles.descendientes(editar.id)] : [];
    const bases = lista.filter((p) => !prohibidos.includes(p.id));
    const destino = editar ? `/panel/perfiles/${encodeURIComponent(editar.id)}/editar` : '/panel/perfiles/nuevo';
    const hijos = editar ? perfiles.hijos(editar.id) : [];
    const contenido = html`<div class="ax-cuerpo"><section class="ax-seccion">
<form method="post" action="${destino}" style="display:flex;flex-direction:column;gap:26px;max-width:640px">
<div><p class="ax-rotulo"><a href="/panel/perfiles${editar ? `?id=${encodeURIComponent(editar.id)}` : ''}" style="text-decoration:none">${tr("Perfiles")}</a> / ${editar ? editar.nombre : tr("Nuevo")}</p><h1 class="ax-titulo" style="margin-top:8px">${editar ? tr("Editar perfil") : tr("Nuevo perfil")}</h1></div>
${error ? aviso(error, true) : ''}
${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre"), valor: v.nombre, requerido: true, ayuda: tr("Así aparece en Nuvio."), auto: 'off' })}
${selector({ nombre: 'idioma', etiqueta: tr("Idioma del audio"), items: IDIOMAS_PERFIL(), valor: idioma })}
${opciones({ nombre: 'modo', etiqueta: tr("Al elegir un título"), columnas: 2, items: [
  { valor: 'manual', titulo: tr("Mostrar versiones"), ayuda: tr("Eliges entre las mejores"), elegido: v.modo !== 'auto' },
  { valor: 'auto', titulo: 'Auto', ayuda: tr("Reproduce la mejor al instante"), elegido: v.modo === 'auto' }] })}
${opciones({ nombre: 'max', etiqueta: tr("Cuántas versiones mostrar"), columnas: 4, items: MAXIMOS.map((m) => ({ valor: m, titulo: m, ayuda: m === '30' ? tr("Recomendado") : '', elegido: (v.max ?? '30') === m })) })}
<div class="ax-campo"><span class="ax-rotulo">${tr("Resoluciones que acepta")}</span><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">${RESOLUCIONES.map((x) => casilla('res[]', x === '2160p' ? '4K (2160p)' : x, (Array.isArray(v.res) ? v.res : v.res ? [v.res] : ['2160p', '1080p', '720p']).includes(x), x))}<input type="hidden" name="res[]" value=""></div><span class="ax-ayuda">${tr("Las versiones en otras resoluciones se ocultan.")}</span></div>
<div class="ax-campo"><span class="ax-rotulo">${tr("Subtítulos de addons")}</span><input type="hidden" name="conSubs" value="1">
${rejilla(IDIOMAS_SUBTITULOS.filter((x) => cercanos.has(x)))}<details style="margin-top:4px"><summary style="cursor:pointer;color:var(--tinta-2);min-height:32px;display:flex;align-items:center">${tr("Más idiomas")}</summary>${rejilla(IDIOMAS_SUBTITULOS.filter((x) => !cercanos.has(x)))}</details>
<span class="ax-ayuda">${tr("Idiomas de los subtítulos de addons. No afecta a los integrados en el video.")}</span></div>
${opciones({ nombre: 'subsMax', etiqueta: tr("Cuántos subtítulos por idioma"), columnas: 4, items: SUBS_MAXIMOS.map((m) => ({ valor: m, titulo: m, ayuda: m === '2' ? tr("Recomendado") : '', elegido: (v.subsMax ?? '2') === m })) })}
${selector({ nombre: 'fichas', etiqueta: tr("Idioma de fichas y catálogos"), items: fichasPanel().some(([k]) => k === fichas) ? fichasPanel() : [[fichas, fichas], ...fichasPanel()], valor: fichas })}
${bases.length ? html`<div class="ax-campo"><label for="c-padre">${tr("Copiar el resto de ajustes de")}</label>
<select class="ax-entrada" id="c-padre" name="padre"><option value="">${tr("Ninguno (valores predeterminados)")}</option>${bases.map((p) => html`<option value="${p.id}"${p.id === v.padre ? html` selected` : ''}>${p.nombre}</option>`)}</select>
<span class="ax-ayuda">${tr("Catálogos, pósters y fuentes se heredan de ese perfil y siguen sus cambios.")}</span></div>` : ''}
<div class="ax-ajustes">${interruptor({ etiqueta: tr("Solo audio en su idioma"), ayuda: tr("Si no hay, muestra todo ordenado"), activo: v.estricto !== '0', campo: 'estricto' })}</div>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));max-width:340px;gap:8px">${boton(editar ? tr("Guardar cambios") : tr("Crear perfil"), { variante: 'principal', tipo: 'submit' })}${boton(tr("Cancelar"), { variante: 'texto', href: editar ? `/panel/perfiles?id=${encodeURIComponent(editar.id)}` : '/panel/perfiles' })}</div>
</form></section>
${editar ? html`<aside class="ax-detalle"><p class="ax-rotulo">${tr("Al guardar")}</p>
<p style="margin:0;color:var(--tinta-3);line-height:21px">${tr("Su enlace de Nuvio sigue siendo el mismo. Los cambios se ven la próxima vez que abra un título.")}</p>
<div style="margin-top:auto;display:flex;flex-direction:column;gap:8px"><p class="ax-rotulo" style="margin:0">${tr("Borrar perfil")}</p>
${hijos.length ? html`<p class="ax-ayuda" style="margin:0">${tr("No se puede borrar:")} ${hijos.map((h) => h.nombre).join(', ')} ${hijos.length > 1 ? tr("se basan") : tr("se basa")} ${tr("en este perfil. Cámbiales el perfil base primero.")}</p>`
  : html`<p class="ax-ayuda" style="margin:0">${tr("Se borran su enlace de Nuvio y sus ajustes. Su historial queda en el Registro.")}</p>
<form method="post" action="/panel/perfiles/${encodeURIComponent(editar.id)}/borrar" data-confirmar="${tr("¿Borrar el perfil {0}? Nuvio dejará de mostrar su addon y no se puede deshacer.", editar.nombre)}">${boton(tr("Borrar perfil"), { variante: 'peligro', tipo: 'submit' })}</form>`}</div></aside>`
  : html`<aside class="ax-detalle"><p class="ax-rotulo">${tr("Qué pasa al crearlo")}</p>
<p style="margin:0;color:var(--tinta-3);line-height:21px">${tr("Se genera su enlace para Nuvio. Usa las llaves y fuentes generales; sus catálogos y demás ajustes los puedes cambiar después.")}</p></aside>`}</div>`;
    return marco(editar ? tr("Editar perfil") : tr("Nuevo perfil"), 'perfiles', contenido, { lista, elegido: editar?.id, accion: html`` });
  };

  /** Valida el formulario; devuelve error o los valores listos. */
  const leerForm = (v: ValoresForm, mismo?: string) => {
    const nombre = (v.nombre ?? '').trim();
    if (!nombre || nombre.length > 40) return { error: tr("Escribe un nombre de hasta 40 letras.") } as const;
    if (visibles().some((p) => p.id !== mismo && p.nombre.toLowerCase() === nombre.toLowerCase())) return { error: tr("Ya hay un perfil con ese nombre.") } as const;
    const actual = mismo ? perfiles.efectivo(mismo)?.efectivas : undefined;
    const idioma = IDIOMAS_PERFIL().some(([k]) => k === v.idioma) ? v.idioma! : actual?.idiomas[0] ?? 'Original';
    const fichas = v.fichas && /^[a-z]{2}-[A-Z]{2}$/.test(v.fichas) ? v.fichas : undefined;
    // Si el principal no cambia, se conserva el orden que ya tenía el perfil.
    const audio = actual?.idiomas[0] === idioma ? actual.idiomas : listaDeAudio(idioma, fichas ?? actual?.idiomaMetadatos ?? 'en-US');
    const padre = v.padre && perfiles.obtener(v.padre) ? v.padre : null;
    const preferencias = { idiomas: [...audio], modo: v.modo === 'auto' ? 'auto' as const : 'manual' as const,
      idiomaEstricto: v.estricto !== '0', maxResultados: MAXIMOS.includes(v.max ?? '') ? Number(v.max) : 30,
      ...(v.res !== undefined ? { resoluciones: RESOLUCIONES.filter((x) => (Array.isArray(v.res) ? v.res : [v.res]).includes(x)) } : {}),
      // El idioma del audio va primero también en los subtítulos.
      ...(v.conSubs ? { subtitulos: { maximo: SUBS_MAXIMOS.includes(v.subsMax ?? '') ? Number(v.subsMax) : 2,
        idiomas: [...new Set([...audio, ...IDIOMAS_SUBTITULOS])].filter((x) => IDIOMAS_SUBTITULOS.includes(x) && [v.subs ?? []].flat().includes(x)) } } : {}),
      ...(fichas ? { idiomaMetadatos: fichas } : {}) };
    if (v.res !== undefined && !preferencias.resoluciones?.length) return { error: tr("Elige al menos una resolución.") } as const;
    return { nombre, idioma, padre, preferencias } as const;
  };

  app.get<{ Params: { id: string } }>('/panel/perfiles/:id/editar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p) return rep.redirect('/panel/perfiles', 303);
    const ef = perfiles.efectivo(p.id)!.efectivas;
    return responder(rep, formNuevo({ nombre: p.nombre, idioma: ef.idiomas[0], modo: ef.modo, padre: p.padreId ?? '',
      estricto: ef.idiomaEstricto ? '1' : '0', max: String(ef.maxResultados), res: ef.resoluciones, fichas: ef.idiomaMetadatos,
      conSubs: '1', subs: ef.subtitulos.idiomas, subsMax: String(ef.subtitulos.maximo) }, undefined, p));
  });
  app.post<{ Params: { id: string }; Body: ValoresForm }>('/panel/perfiles/:id/editar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p) return rep.redirect('/panel/perfiles', 303);
    const v = req.body ?? {};
    const f = leerForm(v, p.id);
    if ('error' in f) return responder(rep, formNuevo(v, f.error, p), 400);
    const antes = perfiles.efectivo(p.id)!.efectivas;
    try { perfiles.actualizar(p.id, { nombre: f.nombre, preferencias: f.preferencias, padreId: f.padre }); }
    catch (e: any) { return responder(rep, formNuevo(v, tr(String(e?.message ?? e)), p), 400); }
    const cambios = [
      f.nombre !== p.nombre && tr("nombre «{0}» → «{1}»", p.nombre, f.nombre),
      antes.idiomas[0] !== f.idioma && tr("idioma {0}", idiomaAudio(f.idioma)),
      antes.modo !== f.preferencias.modo && (f.preferencias.modo === 'auto' ? tr("modo Auto") : tr("modo Versiones")),
      antes.idiomaEstricto !== f.preferencias.idiomaEstricto && (f.preferencias.idiomaEstricto ? tr("solo audio en su idioma") : tr("todos los audios")),
      antes.maxResultados !== f.preferencias.maxResultados && tr("{0} versiones", f.preferencias.maxResultados),
      !!f.preferencias.subtitulos && JSON.stringify(antes.subtitulos.idiomas) + antes.subtitulos.maximo !== JSON.stringify(f.preferencias.subtitulos.idiomas) + f.preferencias.subtitulos.maximo && tr("subtítulos"),
      (p.padreId ?? null) !== f.padre && tr("base {0}", f.padre ? perfiles.obtener(f.padre)!.nombre : 'ninguna'),
    ].filter(Boolean) as string[];
    if (cambios.length) cambio_(f.nombre, tr("Editó el perfil"), p.id, cambios.join(' · '));
    return rep.redirect(`/panel/perfiles?id=${encodeURIComponent(p.id)}`, 303);
  });
  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/borrar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p) return rep.redirect('/panel/perfiles', 303);
    try { perfiles.borrar(p.id); }
    catch (e: any) { return responder(rep, formNuevo({}, tr(String(e?.message ?? e)), p), 400); }
    o.portadas?.borrarPerfil(p.id);
    cambio_(p.nombre, tr("Borró el perfil"));
    return rep.redirect('/panel/perfiles', 303);
  });

  /** Un perfil nuevo empieza con los idiomas del primero que haya; en una instalación vacía, con el del navegador. */
  const iniciales = (req: { headers: Record<string, unknown> }): ValoresForm => {
    const p = visibles()[0], ef = p && perfiles.efectivo(p.id)?.efectivas;
    if (ef) return { idioma: ef.idiomas[0], fichas: ef.idiomaMetadatos, conSubs: '1', subs: ef.subtitulos.idiomas, subsMax: String(ef.subtitulos.maximo) };
    const n = idiomaDelNavegador(req.headers['accept-language']) ?? IDIOMAS.find((i) => i.id === 'English')!;
    return { idioma: n.id, fichas: n.ficha, conSubs: '1', subs: [...listaDeAudio(n.id, n.ficha).filter((x) => x !== 'Original'), 'English'] };
  };
  app.get('/panel/perfiles/nuevo', async (req, rep) => responder(rep, formNuevo(iniciales(req))));
  app.post<{ Body: Record<string, string> }>('/panel/perfiles/nuevo', async (req, rep) => {
    const v = req.body ?? {};
    const f = leerForm(v);
    if ('error' in f) return responder(rep, formNuevo(v, f.error), 400);
    const { idioma, padre } = f;
    const p = perfiles.crear(f.nombre, f.preferencias, padre, padre ? null : yo()!.id);
    perfiles.crearEnlace(p.id);
    req.log.info({ perfil: p.id, padre }, 'panel: perfil creado');
    cambio_(p.nombre, tr("Creó el perfil"), p.id, `${idiomaAudio(idioma)} · ${v.modo === 'auto' ? 'Auto' : tr("Versiones")}`);
    return rep.redirect(`/panel/perfiles?id=${encodeURIComponent(p.id)}&nuevo=1`, 303);
  });

  // ── Fuentes ──────────────────────────────────────────────────────────────
  const QUE_HACE = porIdioma((): [RegExp, string][] => ([
    [/^(Addon|CloudStream) · /, tr("Busca versiones disponibles")],
    [/^Metadatos$/, tr("Fichas, catálogos y episodios")],
    [/^Arte de pósters$/, tr("Pósters con insignias")],
    [/^Verificador de audio$/, tr("Confirma el idioma real de cada archivo")],
    [/^Reproducción$/, tr("Abre el archivo elegido en el reproductor")],
    [/^Sondeo de archivos$/, tr("Lee capítulos y pistas del archivo reproducido")],
    ...(o.extensiones ?? []).flatMap((x) => x.descripciones?.() ?? []),
    [/^Subtítulos$/, tr("Subtítulos de addons, con etiquetas")],
  ]));
  const ESTADO = porIdioma((): Record<ResumenFuente['estado'], [string, 'apagado' | 'error' | undefined]> => ({
    'en-linea': [tr("En línea"), undefined], lento: [tr("Lento"), 'apagado'], 'con-errores': [tr("Con errores"), 'error'], 'sin-uso': [tr("Sin uso hoy"), 'apagado'],
  }));
  const ms = (v: number | null) => (v == null ? '—' : v < 1000 ? `${v} ms` : `${numeroPanel(v / 1000, 1)} s`);
  const hora = (t: number) => new Intl.DateTimeFormat(idiomaPanel() === 'en' ? 'en' : formatoFecha(), { timeStyle: 'short', dateStyle: 'short', timeZone: zona() }).format(t);

  // ── Addons generales (una lista para toda la instalación, como AIOStreams) ──
  /** Lista guardada o, la primera vez, la del perfil principal (y se guarda para que todos la usen). */
  const generales = (): AddonGeneral[] => {
    const g = leerGenerales(perfiles.credencialDe('addons-generales', '') ?? undefined);
    if (g) return g;
    const raiz = perfiles.listar().find((p) => !p.padreId && Array.isArray(p.preferencias.addons)) ?? perfiles.listar().find((p) => !p.padreId);
    const ef = raiz ? perfiles.efectivo(raiz.id)!.efectivas : null;
    const nueva = generalesDesdePerfil(ef?.addons ?? [], ef?.addonsSubtitulos ?? [], perfiles.addonsCasa());
    perfiles.guardarCredencial('addons-generales', JSON.stringify(nueva), null);
    return nueva;
  };
  const guardarGenerales = (g: AddonGeneral[]) => {
    // La TV en vivo usa los canales de los addons: si cambia cuáles están activos, se vuelve a armar.
    const activos = (l: AddonGeneral[]) => l.filter((a) => a.activo && a.id !== 'custom:tv-en-vivo').map((a) => a.id).sort().join();
    const antes = activos(leerGenerales(perfiles.credencialDe('addons-generales', '') ?? undefined) ?? []);
    perfiles.guardarCredencial('addons-generales', JSON.stringify(g), null);
    releerSalidas();
    if (o.tv?.motor.config.paises.length && activos(g) !== antes) void o.tv.motor.recargar().catch(() => {});
  };
  generales();
  // Lo que ofrece cada addon personalizado (una vez, leyendo su manifiesto) para mostrar solo esas casillas.
  void (async () => {
    const g = generales();
    let cambio_g = false;
    for (const a of g) {
      const casa = a.id.match(/^custom:(.+)$/)?.[1];
      if (!casa || a.ofrece?.length) continue;
      const dato = perfiles.credencialDe(`addon:${casa}`, '');
      if (!dato) continue;
      try {
        const r = await pedirPorSalida(JSON.parse(dato).url, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) continue;
        const ofrece = recursosDeManifiesto(await r.json());
        if (ofrece.length) { a.ofrece = ofrece; if (a.recursos?.length) a.recursos = a.recursos.filter((x) => ofrece.includes(x)); cambio_g = true; }
      } catch { /* sin respuesta: se intenta en el próximo arranque */ }
    }
    if (cambio_g) {
      // Se vuelve a leer por si alguien guardó mientras tanto; solo se agrega «ofrece».
      const actual = generales();
      for (const a of actual) { const n = g.find((x) => x.id === a.id); if (n?.ofrece && !a.ofrece) { a.ofrece = n.ofrece; if (a.recursos?.length) a.recursos = a.recursos.filter((x) => n.ofrece!.includes(x)); } }
      guardarGenerales(actual);
    }
  })();
  const origenAddon = (a: AddonGeneral) => (a.id.startsWith('custom:') ? perfiles.addonsCasa().find((c) => `custom:${c.id}` === a.id)?.servidor ?? tr("sin enlace") : tr("Integrado"));
  const usoAddon = (a: AddonGeneral) => {
    const r = a.recursos?.length ? a.recursos : a.ofrece ?? [];
    return r.length ? RECURSOS.filter(([k]) => r.includes(k)).map(([, t]) => t).join(' · ') : tr("Todo lo que ofrece");
  };
  const nombrePais = porIdioma(() => (new Intl.DisplayNames([idiomaPanel()], { type: 'region' })));
  /** Países con código ISO asignado, por nombre. */
  const PAISES = porIdioma(() => ((() => {
    const out: [string, string][] = [];
    for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b), n = nombrePais().of(c); if (n && n !== c && new Intl.Locale(`und-${c}`).region === c && !['EU', 'EZ', 'UN', 'ZZ', 'XA', 'XB', 'QO', 'UK', 'AC', 'CP', 'CQ', 'DG', 'EA', 'IC', 'TA'].includes(c)) out.push([c, n]); }
    return out.sort((x, y) => x[1].localeCompare(y[1], idiomaPanel()));
  })()));
  /** Fuentes › TV en vivo. AIONexus no trae listas: las agrega cada instalación. */
  const seccionTvIncluida = async (msg?: string) => {
    const m = o.tv!.motor; await m.detectar().catch(() => {});
    const c = m.config, paises = c.paises.map((p) => nombrePais().of(p) ?? p), g = 'display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--linea)';
    const quitar = (accion: string, campo: string, valor: string, que: string) => html`<form method="post" action="/panel/tv/${accion}" style="margin:0"><input type="hidden" name="${campo}" value="${valor}">${boton(tr("Quitar"), { tipo: 'submit', chico: true, atributos: { 'aria-label': tr("Quitar {0}", que) } })}</form>`;
    const h = (t: string) => html`<h2 style="margin:32px 0 8px;font-size:14px;font-weight:600">${t}</h2>`;
    return html`${msg ? aviso(msg) : ''}<p class="ax-sub" style="margin-bottom:6px">${m.activa ? (m.cargando && !m.canales.size ? tr("Leyendo las listas…") : tr("{0} canales disponibles de {1}.", m.visibles().length, m.canales.size)) : tr("Canales de TV de listas M3U y addons.")}</p>
<p class="ax-ayuda" style="margin:0 0 8px">${m.activa ? tr("Se activa en cada perfil: Catálogos › Por perfil › TV.") : tr("Requiere un país y al menos una lista o un addon con canales.")}</p>
${h(tr("Países"))}
${c.paises.map((p, i) => html`<div style="${g}"><span style="flex:1;color:var(--tinta)">${paises[i]}</span>${quitar('pais/quitar', 'pais', p, paises[i])}</div>`)}
<form method="post" action="/panel/tv/pais" style="display:flex;gap:12px;align-items:flex-end;margin-top:12px"><div class="ax-campo" style="flex:1;min-width:0"><label for="tv-pais">${tr("Agregar país")}</label><select class="ax-entrada" id="tv-pais" name="pais" required><option value="">${tr("Elegir…")}</option>${PAISES().filter(([k]) => !c.paises.includes(k)).map(([k, n]) => html`<option value="${k}">${n}</option>`)}</select></div>${boton(tr("Agregar"), { tipo: 'submit' })}</form>
${m.detectados.length ? html`${h(tr("Addons con canales"))}
${m.detectados.map((a, i) => { const aj = m.ajuste(a.id), st = m.estadoAddons[a.id], us = m.catalogosUsados(a), cats = a.catalogos.filter((x) => !x.soloBuscar); return html`<div style="${g}"><div style="flex:1;min-width:0"><div style="color:${aj.activo ? 'var(--tinta)' : 'var(--tinta-3)'};font-weight:500">${a.nombre}</div>
<div style="color:var(--tinta-3);font-size:13px;margin-top:4px">${!aj.activo ? tr("Desactivado") : !c.paises.length ? tr("Falta elegir un país") : st?.error ? html`<span style="color:var(--peligro)">${tr("No responde")}</span>` : st?.entradas != null ? tr("{0} canales", st.entradas) : tr("Pendiente")}</div></div>${abrir(tr("Editar"), `m-tv-${i}`, { chico: true })}</div>
${modal(`m-tv-${i}`, a.nombre, html`<form method="post" action="/panel/tv/addon" style="display:flex;flex-direction:column;gap:14px"><input type="hidden" name="id" value="${a.id}">${casilla('activo', tr("Usar sus canales"), aj.activo)}
${cats.length ? html`<div class="ax-campo"><span class="ax-rotulo">${tr("Catálogos")}</span><div style="display:flex;flex-direction:column;gap:10px;margin-top:6px">${cats.map((x) => casilla('catalogos[]', x.nombre, us.includes(x.id), x.id))}</div></div>` : ''}
${casilla('sinDeportes', tr("Omitir canales de deportes"), !!aj.sinDeportes)}
${a.catalogos.some((x) => x.buscar) ? html`<div>${casilla('buscar', tr("Buscar canal por canal"), !!aj.buscar)}<span class="ax-ayuda" style="display:block;margin-top:6px">${tr("Encuentra canales fuera de sus catálogos. Hace más peticiones al addon.")}</span></div>` : ''}
<div style="display:grid">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>`)}`; })}` : ''}
${h(tr("Listas M3U"))}
${c.listas.length ? c.listas.map((l) => { const st = m.listas[l.url]; return html`<div style="${g}"><div style="flex:1;min-width:0"><div class="ax-mono" style="color:var(--tinta);word-break:break-all;font-size:13px">${l.url}</div>
<div style="color:var(--tinta-3);font-size:13px;margin-top:4px">${l.filtrar ? tr("Solo los países elegidos · ") : ''}${st?.error ? html`<span style="color:var(--peligro)">${tr("No se pudo leer")}</span>` : st?.entradas != null ? tr("{0} canales", st.entradas) : tr("Pendiente")}</div></div>${quitar('lista/quitar', 'lista', l.url, tr("la lista"))}</div>`; }) : html`<p class="ax-vacio">${tr("Sin listas.")}</p>`}
<form method="post" action="/panel/tv/lista" style="display:flex;flex-direction:column;gap:12px;margin:12px 0 0">
${campoTexto({ nombre: 'url', etiqueta: tr("Agregar lista"), tipo: 'url', auto: 'off', requerido: true, ayuda: tr("Enlace .m3u o .m3u8.") })}
${casilla('filtrar', tr("Incluye varios países: usar solo los elegidos"))}
<div>${boton(tr("Agregar"), { tipo: 'submit', variante: 'principal' })}</div></form>
${h(tr("Opciones"))}
<form method="post" action="/panel/tv/opciones" style="display:flex;flex-direction:column;gap:12px">${casilla('locales', tr("Ocultar canales locales"), c.ocultarLocales)}<span class="ax-ayuda">${tr("Canales que solo cubren una ciudad o un estado.")}</span><div>${boton(tr("Guardar"), { tipo: 'submit' })}</div></form>
${m.activa ? html`${h(tr("Aplicaciones de IPTV"))}<p class="ax-ayuda" style="margin:0 0 8px">${tr("Lista M3U con guía de programación. El enlace es privado.")}</p><input class="ax-entrada ax-mono" readonly aria-label="${tr("Lista para aplicaciones de IPTV")}" value="${o.tv!.publica}/lista.m3u" style="width:100%">` : ''}`;
  };
  /** Motor de TV externo (TVMX_URL), mientras exista. */
  const huellaTv = (plan: ReturnType<typeof traerListasTv>) =>
    createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  const cantidadTv = (n: number) => n === 1 ? tr("1 lista") : tr("{0} listas", n);
  const seccionTv = async () => {
    const e = await estadoTv();
    if (!e) return html`<p class="ax-vacio">${tr("El servicio externo no responde.")}</p>`;
    const filtro = filtroExterno(e.listas);
    const plan = o.tv && traerListasTv(o.tv.motor.config, e.listas);
    const paises = plan?.paises.filter(p => !o.tv!.motor.config.paises.includes(p)) ?? [];
    const extra = paises.length ? tr(" Se agregará {0}.", paises.map(p => nombrePais().of(p)).join(', ')) : '';
    const fila = (l: string) => {
      const { url, pais } = leerListaExterna(l), st = e.estado?.[l];
      return html`<div style="display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--linea)">
<div style="flex:1;min-width:0"><div class="ax-mono" style="color:var(--tinta);word-break:break-all;font-size:13px">${url}</div>
<div style="color:var(--tinta-3);font-size:13px;margin-top:4px">${pais ? tr("Solo {0} · ", nombrePais().of(pais)) : ''}${st?.error ? html`<span style="color:var(--peligro)">${tr("No se pudo leer")}</span>` : st?.entradas != null ? tr("{0} canales", st.entradas) : tr("Pendiente")}</div></div>
<form method="post" action="/panel/tv/quitar" style="margin:0"><input type="hidden" name="lista" value="${l}">${boton(tr("Quitar"), { tipo: 'submit', chico: true })}</form></div>`;
    };
    return html`<p class="ax-sub" style="margin:12px 0">${e.canales} ${tr("canales ·")} ${e.fuentes} ${tr("fuentes ·")} ${cantidadTv(e.listas.length)}</p>
${plan?.cantidad ? html`<form method="post" action="/panel/tv/traer" style="margin:0 0 24px" data-confirmar="${tr("¿Copiar {0} {1}{2} El servicio externo seguirá igual.", cantidadTv(plan.cantidad), tr("a TV en vivo?"), extra)}">
<input type="hidden" name="huella" value="${huellaTv(plan)}">
${boton(tr("Traer sus listas"), { tipo: 'submit', variante: 'principal' })}
<p class="ax-ayuda" style="margin:8px 0">${tr("Se copiarán solo las listas nuevas.")}${extra}</p></form>` : plan ? html`<p class="ax-ayuda">${tr("No hay listas nuevas.")}</p>` : ''}
<form method="post" action="/panel/tv/agregar" style="display:flex;flex-direction:column;gap:12px;margin:0 0 24px">
${campoTexto({ nombre: 'externa', etiqueta: tr("Agregar al servicio externo"), ayuda: tr("Enlace de lista M3U."), requerido: true })}
${filtro ? casilla('filtro', tr("Solo canales de {0}", nombrePais().of(filtro))) : ''}
<div>${boton(tr("Agregar"), { tipo: 'submit', variante: 'principal' })}</div></form>
${e.listas.map(fila)}`;
  };
  /** Servicio cuya llave lleva el enlace de un addon (si está configurado) y si debe seguir a la de Servicios. */
  const llaveDeAddon = (a: AddonGeneral) => {
    const dato = a.id.startsWith('custom:') ? perfiles.credencialDe(`addon:${a.id.slice(7)}`, '') : null;
    if (!dato) return null;
    const v = JSON.parse(dato) as { url: string; opciones?: { llaveServicios?: boolean } }, servicio = servicioEnEnlace(v.url, credGenerales());
    return servicio && perfiles.credencialDe(claveServicio(servicio.id), '') ? { servicio, url: v.url, sigue: !!v.opciones?.llaveServicios } : null;
  };
  const credGenerales = () => Object.fromEntries(DESCARGA.flatMap((s) => { const v = perfiles.credencialDe(claveServicio(s.id), ''); return v ? [[claveServicio(s.id), v]] : []; }));
  /** Pone la llave de Servicios en los enlaces de los addons que la siguen. Devuelve los que no se pudieron cambiar. */
  const seguirServicio = (id: string, nuevo: DatosServicio, viejo: DatosServicio | null) => {
    const fallos: string[] = [];
    for (const c of perfiles.addonsCasa().filter((x) => x.opciones.llaveServicios)) {
      const antes = String(JSON.parse(perfiles.credencialDe(`addon:${c.id}`, '')!).url);
      if (servicioEnEnlace(antes, viejo ? { [claveServicio(id)]: escribirServicio(id, viejo) } : {})?.id !== id) continue;
      const url = enlaceConServicio(antes, id, nuevo, viejo);
      if (!url) { fallos.push(c.nombre); continue; }
      if (url !== antes) { perfiles.actualizarAddonCasa(c.id, { url }); o.llavesAddons?.enlaceCambiado(url); }
    }
    return fallos;
  };
  const salidas = () => leerSalidas(perfiles.credencialDe('salidas', ''));
  const guardarSalidas = (s: ReturnType<typeof salidas>) => { perfiles.guardarCredencial('salidas', JSON.stringify(s), null); releerSalidas(); };
  const nombreSalida = (id?: string) => salidas().lista.find((x) => x.id === id)?.nombre ?? tr("Directa");
  /** Lista de salidas; con `general` incluye la opción de seguir el valor general. */
  const selectorSalida = (nombre: string, id: string, valor?: string, general?: string) => html`<select class="ax-entrada" id="${id}" name="${nombre}">${[...(general ? [['', tr("General ({0})", general)]] : []), [DIRECTA, tr("Directa")], ...salidas().lista.map((x) => [x.id, x.nombre])]
    .map(([k, t]) => html`<option value="${k}"${(valor ?? (general ? '' : DIRECTA)) === k ? html` selected` : ''}>${t}</option>`)}</select>`;
  const camposProxy = (x?: { nombre: string; respaldo?: boolean }) => html`${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre"), valor: x?.nombre ?? '', requerido: true })}
${campoTexto({ nombre: 'url', etiqueta: x ? tr("Reemplazar dirección (opcional)") : tr("Dirección"), auto: 'off', requerido: !x, ayuda: x ? tr("La dirección actual está oculta porque puede contener una contraseña.") : tr("http://, https:// o socks5://, con usuario y contraseña si los pide.") })}
<input type="hidden" name="respaldo" value="0">${casilla('respaldo', tr("Usar la conexión directa si el proxy no responde"), x ? !!x.respaldo : true)}`;
  const plugins = panelCloudstream(app, o.cloudstream ?? null, {
    esAdmin, cambio, resumen: () => salud.resumen(), estadoFuente: (e) => ESTADO()[e], casilla, selectorSalida, salidas, nombreSalida,
    proxyDe: (id) => salidas().lista.find((x) => x.id === id)?.url,
    idioma: () => { const p = visibles().find((x) => !x.padreId) ?? visibles()[0]; return p && perfiles.efectivo(p.id)?.efectivas.idiomas[0]; },
  });
  const seccionProxy = (msg?: string) => {
    const s = salidas(), g = generales();
    return html`${msg ? aviso(msg) : ''}<p class="ax-sub" style="margin-bottom:16px">${tr("Para servicios que rechazan la IP de tu servidor. Elige cuáles se piden por un proxy.")}</p>
<div style="display:grid;max-width:420px;margin-bottom:20px">${abrir(tr("Agregar proxy"), 'm-proxy')}</div>
${modal('m-proxy', tr("Agregar proxy"), html`<form method="post" action="/panel/fuentes/proxy/guardar" style="display:flex;flex-direction:column;gap:14px">${camposProxy()}<div style="display:grid">${boton(tr("Agregar"), { variante: 'principal', tipo: 'submit' })}</div></form>`)}
${s.lista.length ? html`<div style="border-top:1px solid var(--linea)">${s.lista.map((x, i) => { const usan = [...g.filter((a) => a.salida === x.id).map((a) => a.nombre), ...plugins.usan(x.id)]; return html`<div class="ax-fila-lista"><div style="flex:1;min-width:0"><span style="display:block;color:var(--tinta);font-weight:500">${x.nombre}</span><span class="ax-ayuda" style="display:block;overflow-wrap:anywhere">${servidorDe(x)}${usan.length ? ` · ${usan.join(', ')}` : ''}</span></div>${abrir(tr("Editar"), `m-px-${i}`, { chico: true })}</div>
${modal(`m-px-${i}`, x.nombre, html`<form method="post" action="/panel/fuentes/proxy/guardar" style="display:flex;flex-direction:column;gap:14px"><input type="hidden" name="id" value="${x.id}">${camposProxy(x)}<div style="display:grid">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px"><form method="post" action="/panel/fuentes/proxy/probar" style="display:grid"><input type="hidden" name="id" value="${x.id}">${boton(tr("Probar"), { tipo: 'submit' })}</form>
<form method="post" action="/panel/fuentes/proxy/quitar" style="display:grid" data-confirmar="${tr("¿Quitar {0}?", x.nombre)}"><input type="hidden" name="id" value="${x.id}">${boton(tr("Quitar"), { tipo: 'submit', variante: 'peligro' })}</form></div>`)}`; })}</div>
<form method="post" action="/panel/fuentes/proxy/general" style="display:flex;flex-direction:column;gap:14px;max-width:420px;margin-top:28px"><div class="ax-campo"><label for="px-addons">${tr("Conexión general de los addons")}</label>${selectorSalida('addons', 'px-addons', s.addons)}<span class="ax-ayuda">${tr("Cada addon puede usar otra: Addons › Editar › Conexión. Los de la red local salen directo salvo que elijas un proxy en ellos.")}</span></div>${o.cloudstream ? html`<div class="ax-campo"><label for="px-repos">${tr("Conexión general de los repos de CloudStream")}</label>${selectorSalida('repos', 'px-repos', s.repos)}<span class="ax-ayuda">${tr("Cada repo y cada plugin puede usar otra.")}</span></div>` : ''}<div style="display:grid">${boton(tr("Guardar"), { tipo: 'submit' })}</div></form>
<p class="ax-ayuda" style="margin-top:16px">${tr("El video de los addons va directo del servidor de origen al reproductor. El de CloudStream pasa por el proxy del plugin.")}</p>` : html`<p class="ax-vacio">${tr("Sin proxies. Todo sale por la conexión directa.")}</p>`}`;
  };
  const volverProxy = (rep: FastifyReply, m?: string) => rep.redirect(`/panel/fuentes?ver=proxy${m ? `&aviso=${encodeURIComponent(m)}` : ''}`, 303);
  app.post<{ Body: Record<string, string> }>('/panel/fuentes/proxy/guardar', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const s = salidas(), b = req.body ?? {}, x = s.lista.find((y) => y.id === b.id), escrita = String(b.url ?? '').trim();
    const url = escrita ? proxyValido(escrita) : x?.url;
    if (!url) return volverProxy(rep, tr("Dirección no válida. Ejemplo: socks5://servidor:1080"));
    const nombre = String(b.nombre || x?.nombre || 'Proxy').trim().slice(0, 40) || 'Proxy';
    if (x) Object.assign(x, { nombre, url, respaldo: b.respaldo === '1' }); else s.lista.push({ id: `p${randomBytes(4).toString('hex')}`, nombre, url, respaldo: b.respaldo === '1' });
    guardarSalidas(s); cambio(x ? tr("Cambió el proxy {0}", nombre) : tr("Agregó el proxy {0}", nombre));
    return volverProxy(rep);
  });
  app.post<{ Body: Record<string, string> }>('/panel/fuentes/proxy/general', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const s = salidas(), v = req.body?.addons;
    s.addons = s.lista.some((x) => x.id === v) ? v : undefined;
    const w = req.body?.repos; if (w !== undefined) s.repos = s.lista.some((x) => x.id === w) ? w : undefined;
    guardarSalidas(s); cambio(tr("Cambió la conexión general"));
    return volverProxy(rep, tr("Guardado."));
  });
  app.post<{ Body: { id?: string } }>('/panel/fuentes/proxy/probar', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const x = salidas().lista.find((y) => y.id === req.body?.id);
    if (!x) return volverProxy(rep);
    try {
      const r = await probarSalida(x);
      return volverProxy(rep, r.pais ? tr("{0} responde en {1} ms. País de salida: {2}.", x.nombre, r.ms, nombrePais().of(r.pais) ?? r.pais) : tr("{0} responde en {1} ms.", x.nombre, r.ms));
    } catch (e: any) { req.log.warn({ err: e?.cause?.code ?? e?.name }, 'proxy'); return volverProxy(rep, tr("{0} no responde.", x.nombre)); }
  });
  app.post<{ Body: { id?: string } }>('/panel/fuentes/proxy/quitar', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const s = salidas(), x = s.lista.find((y) => y.id === req.body?.id);
    if (!x) return volverProxy(rep);
    if (s.addons === x.id || s.repos === x.id || generales().some((a) => a.salida === x.id) || plugins.usan(x.id).length) return volverProxy(rep, tr("{0} está en uso. Cambia primero la conexión de lo que lo usa.", x.nombre));
    s.lista = s.lista.filter((y) => y !== x);
    guardarSalidas(s); cambio(tr("Quitó el proxy {0}", x.nombre));
    return volverProxy(rep);
  });
  const seccionGenerales = () => {
    const g = generales(), admin = esAdmin();
    const enPausa = o.llavesAddons?.enPausa() ?? [];
    const llaveActual = enPausa.length > 0 && !!perfiles.credencialDe('torbox', '') && !o.llavesAddons?.generalRechazada();
    const faltan = ADDONS_INTEGRADOS.filter((x) => !g.some((a) => a.id === x.id));
    const fila = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;min-height:44px;border-bottom:1px solid var(--linea-suave);padding:6px 0';
    const casillas = (nombre: string, items: [string, string][], marcados: string[]) => html`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:6px 0 4px">${items.map(([k, t]) => casilla(`${nombre}[]`, t, marcados.includes(k), k))}</div><input type="hidden" name="${nombre}[]" value="">`;
    return html`<p class="ax-sub" style="margin-bottom:16px">${tr("Lista compartida por todos los perfiles.")}</p>
${admin ? html`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;max-width:420px;margin-bottom:20px"><div style="grid-column:1/-1;display:grid">${boton(tr("Explorar addons"), { href: '/panel/fuentes/explorar', variante: 'principal' })}</div>${abrir(tr("Agregar por enlace"), 'm-agregar')}${faltan.length ? abrir(tr("Agregar integrado"), 'm-integrado') : ''}</div>
${modal('m-agregar', tr("Agregar addon"), html`<form method="post" action="/panel/fuentes/addons/agregar" style="display:flex;flex-direction:column;gap:14px">${campoTexto({ nombre: 'url', etiqueta: tr("Enlace del addon"), tipo: 'url', auto: 'off', requerido: true, ayuda: tr("Enlace que termina en /manifest.json.") })}<div style="display:grid">${boton(tr("Agregar"), { variante: 'principal', tipo: 'submit' })}</div></form>`)}
${faltan.length ? modal('m-integrado', tr("Agregar integrado"), html`<form method="post" action="/panel/fuentes/addons/integrado" style="display:flex;flex-direction:column;gap:14px"><div class="ax-campo"><label for="c-integ">Addon</label><select class="ax-entrada" id="c-integ" name="id">${faltan.map((x) => html`<option value="${x.id}">${x.nombre}</option>`)}</select><span class="ax-ayuda">${tr("Integrados en AIONexus. No necesitan enlace.")}</span></div><div style="display:grid">${boton(tr("Agregar"), { variante: 'principal', tipo: 'submit' })}</div></form>`) : ''}` : aviso(tr("Solo el administrador cambia los addons."))}
${enPausa.map((a) => html`<div style="margin-bottom:14px">${aviso(tr("{0}: TorBox no acepta la llave de su enlace. En pausa hasta cambiarla.", a.nombre), true)}
${admin && llaveActual ? html`<form method="post" action="/panel/fuentes/addons/llave" style="display:grid;max-width:420px;margin-top:8px" data-confirmar="${origenAddon({ id: `custom:${a.id}` } as AddonGeneral)} ${tr("recibirá la llave de TorBox de Servicios, ahora y cuando la cambies. ¿Usarla en")} ${a.nombre}?"><input type="hidden" name="id" value="${a.id}">${boton(tr("Usar la llave de Servicios"), { tipo: 'submit' })}</form>` : ''}</div>`)}
<div style="border-top:1px solid var(--linea)">${g.map((a, i) => html`<div class="ax-fila-lista">
${admin ? html`<div style="display:flex;flex-direction:column">${[[-1, '↑', tr("Subir")], [1, '↓', tr("Bajar")]].map(([d, f, t]) => html`<form method="post" action="/panel/fuentes/addons/mover"><input type="hidden" name="id" value="${a.id}"><input type="hidden" name="dir" value="${d}">${boton(String(f), { variante: 'texto', chico: true, tipo: 'submit', atributos: { 'aria-label': `${t} ${a.nombre}`, disabled: (d === -1 && i === 0) || (d === 1 && i === g.length - 1) } })}</form>`)}</div>` : ''}
<div style="flex:1;min-width:0"><span style="display:block;color:${a.activo ? 'var(--tinta)' : 'var(--tinta-3)'};font-weight:500">${a.nombre}${!a.activo ? tr(" · apagado") : enPausa.some((x) => `custom:${x.id}` === a.id) ? tr(" · en pausa") : ''}</span><span class="ax-ayuda" style="display:block;white-space:normal">${usoAddon(a)}${a.tipos?.length ? tr(" · solo {0}", TIPOS_MEDIO.filter(([k]) => a.tipos!.includes(k)).map(([, t]) => t.toLowerCase()).join(' y ')) : ''} · ${Math.round(a.timeout / 1000)} s</span></div>
${admin ? abrir(tr("Editar"), `m-ad-${i}`, { chico: true }) : ''}</div>
${admin ? modal(`m-ad-${i}`, a.nombre, html`<p class="ax-ayuda" style="margin:0 0 12px">${origenAddon(a)}</p><form method="post" action="/panel/fuentes/addons/guardar" style="display:flex;flex-direction:column;gap:4px"><input type="hidden" name="id" value="${a.id}">
<div style="${fila}"><label style="flex:1;color:var(--tinta-2)" for="act-${i}">${tr("Activo")}</label><input type="hidden" name="activo" value="0"><input id="act-${i}" type="checkbox" name="activo" value="1"${a.activo ? html` checked` : ''} style="width:20px;height:20px;margin:0;accent-color:var(--tinta)"></div>
${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre"), valor: a.nombre, requerido: true })}
<div class="ax-campo" style="margin-top:10px"><span class="ax-rotulo">${tr("Qué se trae de este addon")}</span>${casillas('recursos', RECURSOS.filter(([k]) => !a.ofrece?.length || a.ofrece.includes(k)), a.recursos?.length ? a.recursos : a.ofrece ?? RECURSOS.map(([k]) => k))}</div>
<div class="ax-campo" style="margin-top:10px"><span class="ax-rotulo">${tr("Solo para")}</span>${casillas('tipos', TIPOS_MEDIO, a.tipos ?? [])}<span class="ax-ayuda">${tr("Sin marcar = todo.")}</span></div>
<div class="ax-campo" style="margin-top:10px"><label for="fij-${i}">${tr("Lugar en la lista de versiones")}</label><select class="ax-entrada" id="fij-${i}" name="fijar">${[['', tr("Orden normal (por idioma, calidad…)")], ['top', tr("Siempre arriba")], ['bottom', tr("Siempre al final")]].map(([k, t]) => html`<option value="${k}"${(a.fijar ?? '') === k ? html` selected` : ''}>${t}</option>`)}</select><span class="ax-ayuda">${tr("Posición de sus versiones en la lista de Nuvio.")}</span></div>
<div style="display:flex;flex-direction:column;gap:12px;margin:12px 0">
<input type="hidden" name="biblioteca" value="0">${casilla('biblioteca', tr("Es de biblioteca (sus versiones se marcan como tuyas)"), !!a.biblioteca)}
<input type="hidden" name="formatoPropio" value="0">${casilla('formatoPropio', tr("Usar el formato del propio addon"), !!a.formatoPropio)}
<input type="hidden" name="mostrarTodo" value="0">${casilla('mostrarTodo', tr("Mostrar todos sus resultados (sin filtros)"), !!a.mostrarTodo)}</div>
${salidas().lista.length ? html`<div class="ax-campo" style="margin-bottom:12px"><label for="sal-${i}">${tr("Conexión")}</label>${selectorSalida('salida', `sal-${i}`, a.salida, nombreSalida(salidas().addons))}<span class="ax-ayuda">${tr("Por dónde se piden sus datos.")}</span></div>` : ''}
${campoTexto({ nombre: 'segundos', etiqueta: tr("Tiempo máximo de espera (segundos)"), tipo: 'number', valor: String(Math.round(a.timeout / 1000)), requerido: true, ayuda: tr("De 2 a 60.") })}
${a.id.startsWith('custom:') ? campoTexto({ nombre: 'url', etiqueta: tr("Reemplazar enlace (opcional)"), tipo: 'url', auto: 'off', ayuda: tr("El enlace actual está oculto porque puede contener llaves.") }) : ''}
${(() => { const x = llaveDeAddon(a); return x ? html`<div style="margin-top:12px"><input type="hidden" name="llaveServicios" value="0">${casilla('llaveServicios', tr("Usar la llave de {0} guardada en Servicios", x.servicio.nombre), x.sigue)}<span class="ax-ayuda" style="display:block;margin-top:4px">${origenAddon(a)} ${tr("la recibe, también cuando la cambies.")}</span></div>` : ''; })()}
<div style="display:grid;margin-top:12px">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>
<form method="post" action="/panel/fuentes/addons/quitar" style="display:grid;margin-top:8px" data-confirmar="${tr("¿Quitar {0}?", a.nombre)}"><input type="hidden" name="id" value="${a.id}">${boton(tr("Quitar addon"), { tipo: 'submit', variante: 'peligro' })}</form>`) : ''}`)}</div>`;
  };
  const volverAddons = (rep: FastifyReply) => rep.redirect('/panel/fuentes?ver=addons', 303);
  const lista_ = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []).map(String).filter(Boolean);
  app.post<{ Body: Record<string, any> }>('/panel/fuentes/addons/guardar', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const b = req.body ?? {}, g = generales(), a = g.find((x) => x.id === b.id);
    if (!a) return volverAddons(rep);
    a.activo = b.activo === '1';
    a.nombre = String(b.nombre || a.nombre).trim().slice(0, 60);
    const rec = lista_(b.recursos).filter((x) => RECURSOS.some(([k]) => k === x)) as Recurso[];
    a.recursos = rec.length && !(a.ofrece?.length && rec.length === a.ofrece.length) ? rec : a.ofrece?.length ? undefined : rec;
    if (!rec.length) a.activo = false;
    a.tipos = lista_(b.tipos).filter((x) => TIPOS_MEDIO.some(([k]) => k === x)) as TipoMedio[];
    a.fijar = b.fijar === 'top' || b.fijar === 'bottom' ? b.fijar : undefined;
    a.biblioteca = b.biblioteca === '1'; a.formatoPropio = b.formatoPropio === '1'; a.mostrarTodo = b.mostrarTodo === '1';
    a.timeout = tiempoValido(Number(b.segundos) * 1000, a.timeout);
    if (b.salida !== undefined) a.salida = b.salida === DIRECTA || salidas().lista.some((x) => x.id === b.salida) ? String(b.salida) : undefined;
    const casa = a.id.match(/^custom:(.+)$/)?.[1];
    try {
      if (casa) perfiles.actualizarAddonCasa(casa, { nombre: a.nombre, timeout: a.timeout, url: String(b.url || '').trim() || undefined,
        opciones: { formatPassthrough: !!a.formatoPropio, resultPassthrough: !!a.mostrarTodo } });
    } catch (e: any) { req.log.warn({ err: e?.message }, 'addon'); }
    if (casa && b.llaveServicios !== undefined) {
      perfiles.actualizarAddonCasa(casa, { opciones: { llaveServicios: b.llaveServicios === '1' } });
      const x = b.llaveServicios === '1' ? llaveDeAddon(a) : null, d = x && leerServicio(x.servicio.id, perfiles.credencialDe(claveServicio(x.servicio.id), ''));
      if (x && d) seguirServicio(x.servicio.id, d, d);
    }
    guardarGenerales(g); cambio(tr("Cambió el addon {0}", a.nombre));
    if (b.url || b.llaveServicios === '1') void o.llavesAddons?.revisar().catch(() => {});
    return volverAddons(rep);
  });
  app.post<{ Body: { id?: string } }>('/panel/fuentes/addons/llave', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const a = o.llavesAddons?.enPausa().find((x) => x.id === req.body?.id), llave = perfiles.credencialDe('torbox', '')?.trim();
    const url = a && llave && !o.llavesAddons!.generalRechazada() ? cambiarLlaveTorbox(a.url, llave) : null;
    if (a && url) { perfiles.actualizarAddonCasa(a.id, { url, opciones: { llaveServicios: true } }); cambio(tr("Cambió la llave de TorBox de {0}", a.nombre)); await o.llavesAddons!.revisar(); }
    return volverAddons(rep);
  });
  app.post<{ Body: { id?: string; dir?: string } }>('/panel/fuentes/addons/mover', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const g = generales(), i = g.findIndex((x) => x.id === req.body?.id), j = i + (req.body?.dir === '-1' ? -1 : 1);
    if (i >= 0 && j >= 0 && j < g.length) { [g[i], g[j]] = [g[j], g[i]]; guardarGenerales(g); }
    return volverAddons(rep);
  });
  app.post<{ Body: { id?: string } }>('/panel/fuentes/addons/quitar', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const g = generales(), a = g.find((x) => x.id === req.body?.id);
    if (!a) return volverAddons(rep);
    guardarGenerales(g.filter((x) => x !== a));
    const casa = a.id.match(/^custom:(.+)$/)?.[1];
    if (casa) perfiles.quitarCredencial(`addon:${casa}`, null);
    cambio(tr("Quitó el addon {0}", a.nombre));
    return volverAddons(rep);
  });
  app.post<{ Body: { id?: string } }>('/panel/fuentes/addons/integrado', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const x = ADDONS_INTEGRADOS.find((y) => y.id === req.body?.id), g = generales();
    if (x && !g.some((a) => a.id === x.id)) { g.push({ id: x.id, nombre: x.nombre, activo: true, timeout: 15000, ofrece: x.ofrece }); guardarGenerales(g); cambio(tr("Agregó el addon {0}", x.nombre)); }
    return volverAddons(rep);
  });
  app.post<{ Body: { url?: string } }>('/panel/fuentes/addons/agregar', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const url = String(req.body?.url ?? '').trim().replace(/^stremio:\/\//, 'https://');
    const error = (m: string) => responder(rep, marco(tr("Fuentes"), 'fuentes', html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Agregar addon")}</h1>${aviso(m, true)}${boton(tr("Volver"), { href: '/panel/fuentes?ver=addons' })}</section>`), 400);
    if (!/^https?:\/\/.+\/manifest\.json(\?.*)?$/.test(url)) return error(tr("El enlace debe terminar en /manifest.json."));
    let m: any;
    try { const r = await pedirAddonNuevo(url, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } }); if (!r.ok) throw new Error(tr("respondió {0}", r.status)); m = await r.json(); }
    catch (e: any) { return error(tr("No se pudo leer su manifiesto: {0}", e?.message ?? e)); }
    const nombre = String(m?.name ?? 'Addon').trim().slice(0, 60) || 'Addon';
    const ofrece = recursosDeManifiesto(m);
    const ids = new Set(perfiles.addonsCasa().map((c) => c.id));
    let id = nombre.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'addon';
    while (ids.has(id)) id = `${id.slice(0, 36)}-2`;
    try { perfiles.guardarAddonCasa(id, nombre, url, 15000, {}); } catch (e: any) { return error(tr(String(e?.message ?? e))); }
    const g = generales();
    g.push({ id: `custom:${id}`, nombre, activo: true, timeout: 15000, ofrece });
    guardarGenerales(g); cambio(tr("Agregó el addon {0}", nombre));
    void o.llavesAddons?.revisar().catch(() => {});
    return volverAddons(rep);
  });

  if (o.tv) {
    const { motor, manifiesto } = o.tv, volver = (rep: FastifyReply, m: string) => rep.redirect(`/panel/fuentes?ver=tv&aviso=${encodeURIComponent(m)}`, 303);
    const guardarTv = async (c: Parameters<typeof motor.configurar>[0], que: string) => {
      await motor.configurar(c); cambio(que);
      // Con la TV lista entra en los addons generales, solo por sus catálogos.
      const g = generales(), id = 'tv-en-vivo', i = g.findIndex((a) => a.id === `custom:${id}`);
      if (motor.activa && i < 0 && !usaTvIncluida(perfiles, g)) { perfiles.guardarAddonCasa(id, 'TV en vivo', manifiesto, 15000, {}); g.push({ id: `custom:${id}`, nombre: 'TV en vivo', activo: true, timeout: 15000, ofrece: ['catalog'], recursos: ['catalog'] }); guardarGenerales(g); }
    };
    const LISTO = () => tr("Los canales se actualizan en unos minutos.");
    app.post<{ Body: { huella?: string } }>('/panel/tv/traer', async (req, rep) => {
      if (!esAdmin() || !tvConfigurada()) return rep.code(403).send();
      const e = await estadoTv();
      if (!e) return volver(rep, tr("El servicio externo no responde."));
      const plan = traerListasTv(motor.config, e.listas);
      if (!plan.cantidad) return volver(rep, tr("No hay listas nuevas."));
      if (req.body?.huella !== huellaTv(plan)) return volver(rep, tr("Las listas cambiaron. Revisa y confirma de nuevo."));
      await guardarTv({ listas: plan.listas, paises: plan.paises }, tr("Copió {0} del servicio externo", cantidadTv(plan.cantidad)));
      return volver(rep, `${plan.cantidad === 1 ? tr("Se copió") : tr("Se copiaron")} ${cantidadTv(plan.cantidad)}. ${motor.activa ? LISTO() : tr("Elige un país para activar los canales.")}`);
    });
    app.post<{ Body: { pais?: string } }>('/panel/tv/pais', async (req, rep) => {
      if (!esAdmin()) return rep.code(403).send();
      const p = String(req.body?.pais ?? '');
      if (!PAISES().some(([k]) => k === p)) return volver(rep, tr("País no válido."));
      if (!motor.config.paises.includes(p)) await guardarTv({ paises: [...motor.config.paises, p] }, tr("Agregó un país a TV en vivo"));
      return volver(rep, motor.activa ? tr("País agregado. {0}", LISTO()) : tr("País agregado."));
    });
    app.post<{ Body: { pais?: string } }>('/panel/tv/pais/quitar', async (req, rep) => {
      if (!esAdmin()) return rep.code(403).send();
      await guardarTv({ paises: motor.config.paises.filter((p) => p !== req.body?.pais) }, tr("Quitó un país de TV en vivo"));
      return volver(rep, tr("País quitado."));
    });
    app.post<{ Body: { url?: string; filtrar?: string } }>('/panel/tv/lista', async (req, rep) => {
      if (!esAdmin()) return rep.code(403).send();
      const url = String(req.body?.url ?? '').trim();
      if (!/^https?:\/\/\S+$/i.test(url)) return volver(rep, tr("El enlace debe empezar con http:// o https://."));
      if (motor.config.listas.some((l) => l.url === url)) return volver(rep, tr("Esa lista ya está agregada."));
      await guardarTv({ listas: [...motor.config.listas, { url, ...(req.body?.filtrar === '1' ? { filtrar: true } : {}) }] }, tr("Agregó una lista de TV en vivo"));
      return volver(rep, motor.activa ? tr("Lista agregada. {0}", LISTO()) : tr("Lista agregada."));
    });
    app.post<{ Body: { lista?: string } }>('/panel/tv/lista/quitar', async (req, rep) => {
      if (!esAdmin()) return rep.code(403).send();
      await guardarTv({ listas: motor.config.listas.filter((l) => l.url !== req.body?.lista) }, tr("Quitó una lista de TV en vivo"));
      return volver(rep, tr("Lista quitada."));
    });
    app.post<{ Body: Record<string, any> }>('/panel/tv/addon', async (req, rep) => {
      if (!esAdmin()) return rep.code(403).send();
      const b = req.body ?? {}, a = motor.detectados.find((x) => x.id === b.id);
      if (!a) return volver(rep, tr("Addon no encontrado."));
      const marcados = lista_(b['catalogos[]'] ?? b.catalogos).filter((x) => a.catalogos.some((y) => y.id === x)), igual = [...marcados].sort().join() === [...motor.catalogosUsados(a)].sort().join();
      // Si no se tocaron los catálogos, siguen en automático y cambian con el país.
      const catalogos = igual ? motor.ajuste(a.id).catalogos : marcados;
      await guardarTv({ addons: { ...motor.config.addons, [a.id]: { activo: b.activo === '1', ...(catalogos ? { catalogos } : {}), ...(b.sinDeportes === '1' ? { sinDeportes: true } : {}), ...(b.buscar === '1' ? { buscar: true } : {}) } } }, tr("Cambió los canales de {0}", a.nombre));
      return volver(rep, tr("Guardado. {0}", LISTO()));
    });
    app.post<{ Body: { locales?: string } }>('/panel/tv/opciones', async (req, rep) => {
      if (!esAdmin()) return rep.code(403).send();
      await guardarTv({ ocultarLocales: req.body?.locales === '1' }, tr("Cambió las opciones de TV en vivo"));
      return volver(rep, tr("Opciones guardadas."));
    });
  }
  app.post<{ Body: { externa?: string; filtro?: string } }>('/panel/tv/agregar', async (req, rep) => {
    if (!esAdmin()) return rep.code(403).send();
    const e = await estadoTv();
    const volver = (m: string) => rep.redirect(`/panel/fuentes?ver=tv&aviso=${encodeURIComponent(m)}`, 303);
    if (!e) return volver(tr("El servicio externo no responde."));
    const filtro = req.body?.filtro === '1' ? filtroExterno(e.listas) : undefined;
    if (req.body?.filtro === '1' && !filtro) return volver(tr("El filtro ya no está disponible."));
    const l = listaValida(String(req.body?.externa ?? ''));
    if (!l) return volver(tr("Ese enlace no parece una lista (debe empezar con http:// o https://)."));
    const sin = (x: string) => leerListaExterna(x).url;
    if (e.listas.some((x) => sin(x) === sin(l))) return volver(tr("Esa lista ya está."));
    if (!(await guardarListasTv([...e.listas, filtro ? `${filtro}|${sin(l)}` : l]))) return volver(tr("No se pudo guardar."));
    cambio(tr("Agregó una lista de TV en vivo"));
    return volver(tr("Lista agregada. Los canales se actualizan en uno o dos minutos."));
  });
  app.post<{ Body: { lista?: string } }>('/panel/tv/quitar', async (req, rep) => {
    if (!esAdmin()) return rep.code(403).send();
    const e = await estadoTv();
    const volver = (m: string) => rep.redirect(`/panel/fuentes?ver=tv&aviso=${encodeURIComponent(m)}`, 303);
    if (!e) return volver(tr("El servicio externo no responde."));
    const resto = e.listas.filter((x) => x !== req.body?.lista);
    if (!resto.length) return volver(tr("Tiene que quedar al menos una lista."));
    if (resto.length === e.listas.length || !(await guardarListasTv(resto))) return volver(tr("No se pudo quitar."));
    cambio(tr("Quitó una lista de TV en vivo"));
    return volver(tr("Lista quitada. Los canales se actualizan en uno o dos minutos."));
  });
  const pestanasFuentes = () => [['estado', tr("Estado")], ['servicios', tr("Servicios")], ['addons', 'Addons'], ['formato', tr("Formato")], ...(esAdmin() ? [['cloudstream', 'CloudStream'], ['proxy', 'Proxy']] : []), ...(esAdmin() && (o.tv || tvConfigurada()) ? [['tv', tr("TV en vivo")]] : [])] as [string, string][];
  const cabezaFuentes = (ver: string, perfil?: string) => { const P = pestanasFuentes(); return html`<h1 class="ax-titulo">${tr("Fuentes")}</h1>
<p class="ax-sub">${tr("Origen de los videos, el arte y los datos.")}</p>
<nav aria-label="${tr("Secciones de Fuentes")}" class="ax-pestanas${P.length > 4 ? ' ax-pestanas--filas' : ''}" style="--n:${P.length}">${P.map(([k, t]) => html`<a href="/panel/fuentes?ver=${k}${perfil ? `&perfil=${encodeURIComponent(perfil)}` : ''}"${k === ver ? html` aria-current="page"` : ''}>${t}</a>`)}</nav>`; };
  app.get<{ Querystring: { perfil?: string; ver?: string; aviso?: string; repo?: string; q?: string; idioma?: string } }>('/panel/fuentes', async (req, rep) => {
    if (req.query.ver === 'tv-externa') return rep.redirect('/panel/fuentes?ver=tv', 303);
    const PEST = pestanasFuentes();
    const ver = PEST.some(([k]) => k === req.query.ver) ? req.query.ver! : 'estado';
    if (ver === 'servicios') return responder(rep, pantallaServicios());
    const lista = salud.resumen().sort((a, b) => b.llamadas - a.llamadas);
    const perfilesL = visibles();
    const pa = perfilesL.find((x) => x.id === req.query.perfil) ?? perfilesL[0];
    const errores = lista.filter((f) => f.ultimoError && Date.now() - f.ultimoError.t < 24 * 3600e3);
    const contenido = html`<section class="ax-seccion">${cabezaFuentes(ver, pa?.id)}
${ver === 'estado' ? html`<p class="ax-ayuda" style="margin:0 0 12px">${tr("Uso de las últimas 24 horas.")}</p>` : ''}
${ver === 'estado' && estadoAnime().length ? html`<details style="margin-bottom:18px"><summary>${tr('Anime · última actualización')}</summary>
${estadoAnime().map(x => html`<div class="ax-ayuda" style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:8px"><span>${tr(x.id)}</span><span>${x.fecha ? hora(x.fecha) : tr('Pendiente')}${x.fallo ? tr(' · se reintentará') : ''}</span></div>`)}</details>` : ''}
${ver === 'estado' ? html`${lista.length ? tabla({
  filas: lista,
  columnas: [
    { titulo: tr("Fuente"), celda: (f) => html`<span style="color:var(--tinta);font-weight:500">${nombreFuente(f.fuente)}</span>` },
    { titulo: tr("Qué hace"), secundaria: true, celda: (f) => html`<span style="color:var(--tinta-3)">${QUE_HACE().find(([re]) => re.test(f.fuente))?.[1] ?? '—'}</span>` },
    { titulo: tr("Respuesta"), num: true, celda: (f) => ms(f.promedioMs) },
    { titulo: tr("Llamadas"), num: true, secundaria: true, celda: (f) => (f.errores ? html`${numeroPanel(f.llamadas)} <span style="color:var(--peligro)">· ${numeroPanel(f.errores)} ${tr("con error")}</span>` : numeroPanel(f.llamadas)) },
    { titulo: tr("Últimas 24 h"), secundaria: true, celda: (f) => barras(f.porHora, tr("{0} llamadas en 24 horas", numeroPanel(f.llamadas))) },
    { titulo: tr("Estado"), celda: (f) => estado(ESTADO()[f.estado][0], ESTADO()[f.estado][1]) },
  ],
}) : html`<p class="ax-vacio">${tr("Aún no hay mediciones. Aparecen en cuanto alguien abre un catálogo o un título en Nuvio.")}</p>`}
${errores.length ? html`<h2 style="margin:40px 0 12px;font-size:14px;font-weight:600">${tr("Últimos errores")}</h2>
${errores.map((f) => html`<div style="display:flex;gap:12px;min-height:36px;align-items:center;color:var(--tinta-2)"><span class="ax-mono" style="color:var(--tinta-4);width:120px">${hora(f.ultimoError!.t)}</span><span style="color:var(--tinta);font-weight:500;width:180px">${nombreFuente(f.fuente)}</span><span class="ax-mono">${f.ultimoError!.texto}</span></div>`)}` : ''}` : ''}
${ver === 'addons' ? seccionGenerales() : ''}
${ver === 'cloudstream' ? await plugins.seccion(req.query) : ''}
${ver === 'proxy' ? seccionProxy(req.query.aviso) : ''}
${ver === 'tv' && o.tv ? await seccionTvIncluida(req.query.aviso) : ''}
${ver === 'tv' && esAdmin() && tvConfigurada() ? html`${!o.tv && req.query.aviso ? aviso(req.query.aviso) : ''}
<details style="margin-top:28px;border-top:1px solid var(--linea)"><summary style="cursor:pointer;min-height:48px;padding:16px 0;font-weight:600">${tr("Servicio externo")}</summary>
${await seccionTv()}</details>` : ''}
${ver === 'formato' && pa ? html`${pestanasPerfil(perfilesL, pa.id, (id) => `/panel/fuentes?ver=formato&perfil=${encodeURIComponent(id)}`)}<p class="ax-sub" style="margin-bottom:16px">${tr("Texto de cada versión en Nuvio, general o por addon.")}</p>
${boton(tr("Editar el formato de {0}", pa.nombre), { href: `/panel/fuentes/formato?perfil=${encodeURIComponent(pa.id)}` })}` : ''}
</section>`;
    return responder(rep, marco(tr("Fuentes"), 'fuentes', contenido, { accion: boton(tr("Actualizar"), { href: ver === 'estado' ? '/panel/fuentes' : `/panel/fuentes?ver=${ver}` }) }));
  });

  const directorio = new Directorio();
  app.get<{ Querystring: { q?: string; categoria?: string; orden?: string; pagina?: string } }>('/panel/fuentes/explorar', async (req, rep) => {
    if (!esAdmin()) return rep.redirect('/panel/fuentes?ver=addons', 303);
    const uno = (v: unknown) => String(Array.isArray(v) ? v[0] : v ?? '');
    const c = { buscar: uno(req.query.q).slice(0, 60), categoria: uno(req.query.categoria), orden: uno(req.query.orden), pagina: Number(uno(req.query.pagina)) || 1 };
    const r = await directorio.consultar(c).catch((e: any) => { req.log.warn({ err: e?.message }, 'directorio de addons'); return null; });
    const casa = perfiles.addonsCasa(), servidores = new Set(casa.map((x) => x.servidor)), nombres = new Set(generales().map((x) => x.nombre.toLowerCase()));
    return responder(rep, marco(tr("Fuentes"), 'fuentes', html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Explorar addons")}</h1>
<p class="ax-sub">${tr("Los addons agregados quedan disponibles para todos los perfiles.")}</p>
${vistaDirectorio(r, c, (x) => servidores.has(new URL(x.manifiesto).hostname) || nombres.has(x.nombre.toLowerCase()))}</section>`, { accion: boton(tr("Volver"), { href: '/panel/fuentes?ver=addons' }) }));
  });

  app.post<{ Body: Record<string, string> }>('/panel/fuentes/predeterminado', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const b = req.body ?? {}, a = perfiles.addonsCasa().find((x) => x.id === b.id);
    if (!a) return rep.redirect('/panel/fuentes?ver=predeterminados', 303);
    const seg = Math.max(2, Math.min(60, Math.round(Number(b.segundos) || a.timeout / 1000)));
    try {
      perfiles.actualizarAddonCasa(a.id, { nombre: b.nombre, timeout: seg * 1000, url: b.url || undefined,
        opciones: { formatPassthrough: b.formatPassthrough === '1', resultPassthrough: b.resultPassthrough === '1' } });
    } catch (e: any) { req.log.warn({ err: e?.message }, tr("addon predeterminado")); return rep.redirect('/panel/fuentes?ver=predeterminados', 303); }
    cambio(tr("Cambió el addon {0} ({1} s)", b.nombre || a.nombre, seg));
    return rep.redirect('/panel/fuentes?ver=predeterminados', 303);
  });
  app.post<{ Params: { id: string }; Body: { clave?: string; valor?: unknown } }>('/panel/perfiles/:id/addons', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    const { clave, valor } = req.body ?? {};
    if (!p || typeof clave !== 'string' || typeof valor !== 'boolean') return rep.code(400).send({ error: tr("pedido inválido") });
    const disponibles = addonsDisponibles(perfiles.addonsCasa());
    const a = disponibles.find((d) => d.id === clave);
    if (!a && valor) return rep.code(400).send({ error: tr("addon desconocido") });
    const nueva = alternarAddon(perfiles.efectivo(p.id)!.efectivas.addons, clave, valor, disponibles);
    if (!nueva.length) return rep.code(400).send({ error: tr("el perfil necesita al menos un addon") });
    perfiles.actualizar(p.id, { preferencias: { addons: nueva } });
    cambio_(p.nombre, tr("{0} el addon {1}", valor ? tr("Activó") : tr("Quitó"), a?.nombre ?? clave), p.id);
    return { ok: true };
  });
  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/addons/heredar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p) return rep.code(404).send();
    perfiles.actualizar(p.id, { preferencias: { addons: null } });
    cambio_(p.nombre, tr("Volvió a usar los addons heredados"), p.id);
    return rep.redirect(`/panel/fuentes?ver=addons&perfil=${encodeURIComponent(p.id)}`, 303);
  });

  // ── Formato (general y por addon) ────────────────────────────────────────
  /** Nombres de addon tal como los ve core: los medidos (salud), los generales y los propios. */
  const nombresAddon = () => [...new Set([
    ...nombresPropios(),
    ...perfiles.addonsCasa().map((a) => a.nombre),
    ...salud.resumen().map((f) => f.fuente).filter((f) => f.startsWith('Addon · ')).map((f) => f.slice(8)),
  ])].sort((a, b) => a.localeCompare(b, 'es'));
  const area = (nombre: string, etiqueta: string, valor: string, filas: number) =>
    html`<div class="ax-campo"><label for="c-${nombre}">${etiqueta}</label><textarea class="ax-entrada ax-mono" id="c-${nombre}" name="${nombre}" rows="${filas}" spellcheck="false" style="height:auto;padding:10px 12px;line-height:1.5;white-space:pre;overflow:auto">${valor}</textarea></div>`;

  app.get<{ Querystring: { perfil?: string; addon?: string } }>('/panel/fuentes/formato', async (req, rep) => {
    const lista = visibles();
    const pa = lista.find((x) => x.id === req.query.perfil) ?? lista[0];
    if (!pa) return rep.redirect('/panel/fuentes', 303);
    const ef = perfiles.efectivo(pa.id)!.efectivas;
    const destino = req.query.addon ?? '';
    const nombres = nombresAddon();
    const actual = destino ? ef.formatosAddon[destino] : ef.formato;
    const plantilla = typeof actual === 'object' ? actual : ef.formato ?? FORMATO_CASA;
    const modo = destino ? (actual === 'propio' ? 'propio' : actual ? 'plantilla' : 'general') : (actual ? 'plantilla' : 'casa');
    const propios = destino ? pa.preferencias.formatosAddon !== undefined : pa.preferencias.formato !== undefined;
    const enlace = (a: string) => `/panel/fuentes/formato?perfil=${encodeURIComponent(pa.id)}${a ? `&addon=${encodeURIComponent(a)}` : ''}`;
    const conFormato = Object.keys(ef.formatosAddon);
    const base = `/panel/perfiles/${encodeURIComponent(pa.id)}/formato`;
    const contenido = html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Formato")}</h1>
<p class="ax-sub">${tr("Texto de cada versión en Nuvio, general o por addon. Usa la sintaxis de plantillas (")}<span class="ax-mono">{stream.resolution}</span>, <span class="ax-mono">{service.cached::istrue["⚡"||""]}</span>…).</p>
${pestanasPerfil(lista, pa.id, (id) => `/panel/fuentes/formato?perfil=${encodeURIComponent(id)}`)}
<form method="get" action="/panel/fuentes/formato" class="ax-campo" style="max-width:420px">
<input type="hidden" name="perfil" value="${pa.id}">
<label for="c-addon">${tr("Aplicar a")}</label>
<select class="ax-entrada" id="c-addon" name="addon" onchange="this.form.submit()">
<option value=""${destino ? '' : html` selected`}>${tr("Formato general")}</option>
${nombres.map((n) => html`<option value="${n}"${n === destino ? html` selected` : ''}>${n}${conFormato.includes(n) ? (ef.formatosAddon[n] === 'propio' ? tr(" · su texto") : tr(" · plantilla propia")) : ''}</option>`)}
</select></form>
${!propios && (destino ? conFormato.length : ef.formato) ? aviso(html`${pa.nombre} usa ${destino ? tr("los formatos por addon") : tr("el formato general")} ${pa.padreId ? tr("de su perfil base") : destino ? 'predeterminados' : 'predeterminado'}. Al guardar, pasa a tener los suyos.`) : ''}
<form method="post" action="${base}" style="display:flex;flex-direction:column;gap:20px;margin-top:22px">
<input type="hidden" name="addon" value="${destino}">
${opciones({ nombre: 'modo', etiqueta: destino ? tr("Formato de {0}", destino) : tr("Formato general"), columnas: destino ? 3 : 2, items: destino ? [
  { valor: 'general', titulo: tr("El general"), ayuda: tr("Mismo formato general"), elegido: modo === 'general' },
  { valor: 'propio', titulo: tr("Su texto"), ayuda: tr("Texto original del addon"), elegido: modo === 'propio' },
  { valor: 'plantilla', titulo: tr("Plantilla propia"), ayuda: tr("Plantilla propia"), elegido: modo === 'plantilla' },
] : [
  { valor: 'casa', titulo: tr("Predeterminado"), ayuda: tr("El que trae AIONexus"), elegido: modo === 'casa' },
  { valor: 'plantilla', titulo: tr("Plantilla propia"), ayuda: tr("Plantilla propia"), elegido: modo === 'plantilla' },
] })}
${area('name', tr("Nombre (columna izquierda)"), plantilla.name, 4)}
${area('description', tr("Descripción"), plantilla.description, 10)}
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;max-width:420px">
${boton(tr("Vista previa"), { tipo: 'button', atributos: { 'data-vista': '/panel/fuentes/formato/vista' } })}
${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}
</div>
<div id="vista" hidden style="border:1px solid var(--linea);border-radius:12px;padding:16px;max-width:520px;background:var(--superficie)">
<div id="vista-nombre" style="font-weight:600;white-space:pre-wrap;margin-bottom:8px"></div>
<div id="vista-desc" style="color:var(--tinta-2);white-space:pre-wrap;line-height:1.6"></div>
</div>
</form>
${propios ? html`<form method="post" action="${base}/heredar" style="margin-top:18px" data-confirmar="${tr("¿Volver a {0} {1}?", destino ? tr("los formatos por addon") : tr("el formato general"), pa.padreId ? tr("del perfil base") : destino ? tr('predeterminados') : tr('predeterminado'))}"><input type="hidden" name="addon" value="${destino}">${boton(pa.padreId ? tr("Usar los del perfil base") : tr("Usar los predeterminados"), { variante: 'texto', tipo: 'submit' })}</form>` : ''}
</section>`;
    return responder(rep, marco(tr("Formato"), 'fuentes', contenido, { accion: boton(tr("Volver a Fuentes"), { href: `/panel/fuentes?ver=formato&perfil=${encodeURIComponent(pa.id)}` }) }));
  });

  app.post<{ Body: { name?: string; description?: string } }>('/panel/fuentes/formato/vista', async (req, rep) => {
    const { name, description } = req.body ?? {};
    if (typeof name !== 'string' || typeof description !== 'string') return rep.code(400).send({ error: tr("pedido inválido") });
    try { return await vistaPreviaFormato({ name, description }); } catch (e: any) { return rep.code(400).send({ error: tr(String(e?.message ?? e)).slice(0, 300) }); }
  });

  app.post<{ Params: { id: string }; Body: { addon?: string; modo?: string; name?: string; description?: string } }>('/panel/perfiles/:id/formato', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    const { addon = '', modo, name = '', description = '' } = req.body ?? {};
    if (!p || !modo) return rep.code(400).send({ error: tr("pedido inválido") });
    const plantilla = { name: name.replace(/\r\n/g, '\n'), description: description.replace(/\r\n/g, '\n') };
    if (modo === 'plantilla') {
      try { await vistaPreviaFormato(plantilla); } catch (e: any) { return rep.code(400).send({ error: tr("La plantilla tiene un error: {0}", tr(String(e?.message ?? e)).slice(0, 200)) }); }
    }
    if (!addon) {
      perfiles.actualizar(p.id, { preferencias: { formato: modo === 'plantilla' ? plantilla : null } });
      cambio_(p.nombre, modo === 'plantilla' ? tr("Cambió el formato general") : tr("Volvió al formato predeterminado"), p.id);
    } else {
      const mapa = { ...perfiles.efectivo(p.id)!.efectivas.formatosAddon };
      if (modo === 'general') delete mapa[addon]; else mapa[addon] = modo === 'propio' ? 'propio' : plantilla;
      perfiles.actualizar(p.id, { preferencias: { formatosAddon: mapa } });
      cambio_(p.nombre, modo === 'general' ? tr("{0} vuelve al formato general", addon) : modo === 'propio' ? tr("{0} muestra su propio texto", addon) : tr("Plantilla propia para {0}", addon), p.id);
    }
    return rep.redirect(`/panel/fuentes/formato?perfil=${encodeURIComponent(p.id)}${addon ? `&addon=${encodeURIComponent(addon)}` : ''}`, 303);
  });
  app.post<{ Params: { id: string }; Body: { addon?: string } }>('/panel/perfiles/:id/formato/heredar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p) return rep.code(404).send();
    const addon = req.body?.addon ?? '';
    perfiles.actualizar(p.id, { preferencias: addon ? { formatosAddon: null } : { formato: null } });
    cambio_(p.nombre, addon ? tr("Volvió a los formatos por addon heredados") : tr("Volvió al formato general heredado"), p.id);
    return rep.redirect(`/panel/fuentes/formato?perfil=${encodeURIComponent(p.id)}${addon ? `&addon=${encodeURIComponent(addon)}` : ''}`, 303);
  });

  // ── Registro ─────────────────────────────────────────────────────────────
  const FILTROS = porIdioma((): { id: TipoEvento | ''; texto: string }[] => ([
    { id: '', texto: tr("Todo") }, { id: 'reproduccion', texto: tr("Reproducciones") }, { id: 'cambio', texto: tr("Cambios") }, { id: 'error', texto: tr("Errores") }, { id: 'sistema', texto: tr("Sistema") },
  ]));
  const fechaHora = (t: number) => new Intl.DateTimeFormat(idiomaPanel() === 'en' ? 'en' : formatoFecha(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zona() }).format(t);
  app.get<{ Querystring: { tipo?: string; antes?: string; perfil?: string } }>('/panel/registro', async (req, rep) => {
    const tipo = (FILTROS().find((f) => f.id && f.id === req.query.tipo)?.id || undefined) as TipoEvento | undefined;
    const lista = visibles();
    const perfil = lista.find((p) => p.id === req.query.perfil);
    const eventos = registro.listar({ tipo, perfilId: perfil?.id, perfilIds: esAdmin() ? undefined : lista.map((p) => p.id), antesDe: Number(req.query.antes) || undefined, limite: 100 });
    const q = (extra: Record<string, string | undefined>) => '/panel/registro?' + new URLSearchParams(Object.entries({ tipo, perfil: perfil?.id, ...extra }).filter(([, v]) => v) as [string, string][]).toString();
    const pestanas = html`<nav aria-label="${tr("Filtrar")}" style="display:flex;gap:22px;margin:22px 0 18px;border-bottom:1px solid var(--linea);overflow-x:auto">${FILTROS().map((f) => {
      const activo = (f.id || undefined) === tipo;
      return html`<a href="${q({ tipo: f.id || undefined, antes: undefined })}"${activo ? html` aria-current="page"` : ''} style="padding:0 0 12px;text-decoration:none;font-size:13px;font-weight:500;white-space:nowrap;color:${activo ? 'var(--tinta)' : 'var(--tinta-3)'};box-shadow:${activo ? 'inset 0 -2px 0 var(--tinta)' : 'none'}">${f.texto}</a>`;
    })}</nav>`;
    const color = (e: Evento) => (e.tipo === 'error' ? 'var(--peligro)' : 'var(--tinta-2)');
    const contenido = html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Registro")}</h1>
${perfil ? html`<p class="ax-sub" style="margin-bottom:0">${tr("Solo")} ${perfil.nombre} · <a href="${q({ perfil: undefined })}" style="color:var(--tinta-3)">${tr("ver todos")}</a></p>` : ''}
${pestanas}
${eventos.length ? tabla({
  filas: eventos,
  columnas: [
    { titulo: tr("Hora"), celda: (e) => html`<span class="ax-mono" style="color:var(--tinta-4)">${fechaHora(e.t)}</span>` },
    { titulo: tr("Quién"), celda: (e) => e.perfilId && lista.some((p) => p.id === e.perfilId) && e.tipo === 'reproduccion'
      ? html`<a href="${q({ perfil: e.perfilId, antes: undefined })}" style="color:var(--tinta);font-weight:500;text-decoration:none">${e.quien}</a>` : html`<span style="color:var(--tinta);font-weight:500">${e.tipo === 'sistema' && e.quien === 'Sistema' ? tr('Sistema') : e.quien}</span>` },
    { titulo: tr("Qué pasó"), celda: (e) => html`<span style="color:${color(e)};white-space:normal">${textoEvento(e.que)}</span>` },
    { titulo: tr("Detalle"), secundaria: true, celda: (e) => html`<span class="ax-mono" style="color:var(--tinta-3);display:inline-block;max-width:320px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle">${e.detalle ?? ''}</span>` },
  ],
}) : html`<p class="ax-vacio">${tr("Nada por aquí todavía.")}</p>`}
${eventos.length === 100 ? html`<p style="margin-top:18px">${boton(tr("Más antiguos"), { href: q({ antes: String(eventos[eventos.length - 1].id) }) })}</p>` : ''}
</section>`;
    return responder(rep, marco(tr("Registro"), 'registro', contenido, { accion: boton(tr("Actualizar"), { href: q({}) }) }));
  });

  // ── Catálogos ────────────────────────────────────────────────────────────
  const pestanasPerfil = (lista: Perfil[], actual: string, href: (id: string) => string) =>
    html`<nav aria-label="${tr("Perfil")}" style="display:flex;gap:22px;margin:22px 0 18px;border-bottom:1px solid var(--linea);overflow-x:auto">${lista.map((p) => {
      const a = p.id === actual;
      return html`<a href="${href(p.id)}"${a ? html` aria-current="page"` : ''} style="display:flex;align-items:center;gap:8px;padding:0 0 12px;text-decoration:none;font-size:13px;font-weight:500;white-space:nowrap;color:${a ? 'var(--tinta)' : 'var(--tinta-3)'};box-shadow:${a ? 'inset 0 -2px 0 var(--tinta)' : 'none'}">${avatar(p.nombre, { tamano: 'chico', activo: a })}${p.nombre}</a>`;
    })}</nav>`;

  // ── Biblioteca general de catálogos (crear y editar, como el configurador de fichas) ──
  const biblioteca = (): DefCatalogo[] => {
    const dato = perfiles.credencialDe('catalogos-biblioteca', '');
    if (dato) {
      const b = leerBiblioteca(dato);
      // Una vez: los especiales que arma el motor (recomendados, temporada, similares, búsquedas).
      if (!perfiles.credencialDe('catalogos-especiales', '')) {
        const ya = new Set(b.map(claveDef));
        b.push(...PREDEFINIDOS.filter((d) => d.enabled !== false && esEspecial(d.id) && !ya.has(claveDef(d))).map((d) => ({ ...d, enabled: true })));
        perfiles.guardarCredencial('catalogos-biblioteca', JSON.stringify(b), null);
        perfiles.guardarCredencial('catalogos-especiales', '1', null);
      }
      return b;
    }
    // Primera vez: las definiciones importadas de todos los perfiles (sin repetir).
    const todas = unirDefs([], perfiles.listar().flatMap((p) => ((p.preferencias.metadatos as any)?.catalogs ?? []) as DefCatalogo[]));
    perfiles.guardarCredencial('catalogos-biblioteca', JSON.stringify(todas), null);
    return todas;
  };
  /** Credenciales `addon:<id>` de los addons generales (para leer sus manifiestos). */
  /** Catálogos de los addons y listas de los plugins de CloudStream. */
  const catalogosOfrecidos = async () => [...await catalogosDeAddons(credAddons(), generales()), ...(o.cloudstream?.cs.catalogos() ?? [])];
  const credAddons = (): Record<string, string | undefined> => Object.fromEntries(generales().flatMap((a) => {
    const casa = a.id.match(/^custom:(.+)$/)?.[1];
    return casa ? [[`addon:${casa}`, perfiles.credencialDe(`addon:${casa}`, '') ?? undefined]] : [];
  }));
  const guardarBiblioteca = (b: DefCatalogo[]) => perfiles.guardarCredencial('catalogos-biblioteca', JSON.stringify(b), null);
  const pestanasCatalogos = (actual: 'perfil' | 'fichas' | 'portadas' | 'biblioteca', perfil?: string) => html`<nav class="ax-pestanas" aria-label="${tr("Vista")}" style="--n:${(esAdmin() ? 3 : 2) + (o.portadas ? 1 : 0)};margin-top:18px">${([['perfil', tr("Por perfil"), `/panel/catalogos${perfil ? `?perfil=${encodeURIComponent(perfil)}` : ''}`], ['fichas', tr("Fichas"), `/panel/catalogos?ver=fichas${perfil ? `&perfil=${encodeURIComponent(perfil)}` : ''}`], ...(o.portadas ? [['portadas',tr("Portadas"),`/panel/portadas${perfil ? `?perfil=${encodeURIComponent(perfil)}` : ''}`]] : []), ...(esAdmin() ? [['biblioteca', tr("Biblioteca"), '/panel/catalogos?ver=biblioteca']] : [])] as string[][]).map(([k, t, h]) => html`<a href="${h}"${k === actual ? html` aria-current="page"` : ''}>${t}</a>`)}</nav>`;

  if (o.portadas) {
    const motor = o.portadas;
    const mostrar = async (rep: FastifyReply, perfil?: string, id = '', datos?: Record<string,string>) => {
      const lista = visibles();
      const p = perfil ? lista.find(x=>x.id===perfil) : lista[0];
      if (!p) return perfil ? rep.code(404).send() : rep.redirect('/panel/catalogos',303);
      const disponibles = perfiles.efectivo(p.id)!.efectivas.catalogos.filter(admitePortada);
      const vista = await vistaPortadas(motor,o.baseUrl,p.id,disponibles,id,datos);
      if (vista.error) return rep.code(404).send();
      if (vista.volver) { cambio(vista.cambio!,p.id); return rep.redirect(vista.volver,303); }
      const contenido = html`<section class="ax-seccion" style="overflow:visible"><h1 class="ax-titulo">${tr("Catálogos")}</h1>
        ${pestanasCatalogos('portadas',p.id)}
        ${pestanasPerfil(lista,p.id,id=>'/panel/portadas?perfil='+encodeURIComponent(id))}
        ${vista.contenido}</section>`;
      return responder(rep,marco(tr("Portadas"),'catalogos',contenido,{accion:html``}));
    };
    app.get<{Querystring:{perfil?:string;editar?:string}}>('/panel/portadas',async(req,rep)=>
      mostrar(rep,req.query.perfil,req.query.editar));
    app.post<{Params:{id:string};Body:Record<string,string>}>('/panel/portadas/:id',async(req,rep)=>
      mostrar(rep,req.params.id,req.body?.portada,req.body ?? {}));
    app.post<{Params:{id:string};Body:Record<string,string>}>('/panel/portadas/:id/vista',async(req,rep)=>{
      const p = visibles().find(x=>x.id===req.params.id);
      if (!p) return rep.code(404).send();
      // Al seguir ajustando, el navegador cancela la muestra anterior: no se termina de dibujar.
      const corte = new AbortController();
      rep.raw.on('close',()=>{ if (!rep.raw.writableEnded) corte.abort(); });
      const r = await muestraPortada(motor,p.id,perfiles.efectivo(p.id)!.efectivas.catalogos.filter(admitePortada),req.body ?? {},corte.signal);
      rep.header('cache-control','no-store');
      return 'motivo' in r ? rep.code(422).type('text/plain; charset=utf-8').send(r.motivo) : rep.type(r.tipo).send(r.datos);
    });
  }

  const TIPOS_CAT = porIdioma((): [string, string][] => ([['movie', tr("Películas")], ['series', 'Series'], ['anime', 'Anime'], ['tv', 'TV'], ['all', tr("Todo")]]));
  const usoCatalogo = () => {
    const m = new Map<string, number>();
    for (const p of perfiles.listar()) for (const c of perfiles.efectivo(p.id)!.efectivas.catalogos) m.set(claveDef(c), (m.get(claveDef(c)) ?? 0) + 1);
    return m;
  };
  const paginaBiblioteca = (tipo?: string, msg?: string) => {
    const b = biblioteca(), uso = usoCatalogo();
    const t = TIPOS_CAT().some(([k]) => k === tipo) ? tipo! : 'movie';
    const filas = b.filter((d) => d.type === t);
    return html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Catálogos")}</h1>
<p class="ax-sub" style="margin-bottom:0">${tr("Catálogos disponibles. La selección y el orden se eligen en «Por perfil».")}</p>
${pestanasCatalogos('biblioteca')}
${msg ? aviso(msg) : ''}
<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:8px;max-width:420px;margin:18px 0">${abrir(tr("Nuevo catálogo"), 'm-nuevo-cat', { variante: 'principal' })}</div>
${modal('m-nuevo-cat', tr("Nuevo catálogo"), html`<div style="display:grid;gap:8px">${[
  ['descubrir', tr("Descubrir de TMDB"), tr("Por género, años, idioma, plataforma en tu región, orden y calificación.")],
  ['mdblist', tr("Lista de MDBList"), tr("Pegando el enlace de cualquier lista pública.")],
  ['top', tr("Top 10 por país"), tr("Lo más visto de una plataforma en un país.")],
  ['predefinido', tr("Uno ya hecho"), tr("Recomendado para ti, tendencias, populares, temporada, similares, por año…")],
  ['addon', tr("De un addon"), tr("Catálogos disponibles en tus addons.")],
].map(([k, n, a]) => html`<button type="button" class="ax-boton" data-abrir-url="/panel/catalogos/ventana?nuevo=${k}" style="height:auto;padding:12px 14px;display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left"><span style="font-weight:600">${n}</span><span class="ax-ayuda" style="white-space:normal">${a}</span></button>`)}
<p class="ax-ayuda" style="margin:6px 0 0">${tr("Las listas de Trakt, Simkl y AniList requieren conectar la cuenta del perfil.")}</p></div>`)}
<nav class="ax-pestanas" aria-label="${tr("Tipo")}" style="--n:${TIPOS_CAT().length};margin:0 0 4px">${TIPOS_CAT().map(([k, n]) => html`<a href="/panel/catalogos?ver=biblioteca&tipo=${k}"${k === t ? html` aria-current="page"` : ''}>${n}&nbsp;<span style="color:var(--tinta-4)">${b.filter((d) => d.type === k).length}</span></a>`)}</nav>
<div style="border-top:1px solid var(--linea);margin-top:12px">${filas.length ? filas.map((d) => html`<div class="ax-fila-lista">
<div style="flex:1;min-width:0"><span style="display:block;font-weight:500">${nombreCatalogo(d)}</span><span class="ax-ayuda" style="display:block;white-space:normal">${tr(claseDe(d))}${d.showInHome ? tr(" · en inicio") : ''} · ${(uso.get(claveDef(d)) ?? 0) ? tr("{0} perfil{1}", uso.get(claveDef(d)), uso.get(claveDef(d)) === 1 ? '' : 'es') : tr("ningún perfil")}</span></div>
${abrirRemoto(tr("Editar"), `/panel/catalogos/ventana?clave=${encodeURIComponent(claveDef(d))}`, { chico: true })}</div>`) : html`<p class="ax-vacio">${tr("No hay catálogos de este tipo.")}</p>`}</div>
</section>`;
  };

  /** Campos de Descubrir de TMDB (crear o editar). */
  const camposDescubrir = (f: FormDescubrir, conTipo: boolean) => {
    const casillasG = (nombre: string, marcados: number[]) => (['movie', 'series'] as const).map((tp) => html`<div data-si="tipo=${tp}" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:6px 0 4px">${GENEROS_TMDB[tp].map(([id, n]) => casilla(`${nombre}[]`, n, marcados.includes(id), String(id)))}</div>`);
    return html`${conTipo ? selector({ nombre: 'tipo', etiqueta: tr("Tipo"), items: [['movie', tr("Películas")], ['series', 'Series']], valor: f.tipo }) : html`<input type="hidden" name="tipo" value="${f.tipo}">`}
<input type="hidden" name="generos[]" value=""><input type="hidden" name="sinGeneros[]" value="">
<details style="margin:12px 0 4px"${f.generos.length ? html` open` : ''}><summary class="ax-rotulo" style="cursor:pointer">${tr("Solo estos géneros")}${f.generos.length ? ` (${f.generos.length})` : ''}</summary>${casillasG('generos', f.generos)}<span class="ax-ayuda">${tr("Sin marcar = todos.")}</span></details>
<details style="margin:8px 0 12px"${f.sinGeneros.length ? html` open` : ''}><summary class="ax-rotulo" style="cursor:pointer">${tr("Sin estos géneros")}${f.sinGeneros.length ? ` (${f.sinGeneros.length})` : ''}</summary>${casillasG('sinGeneros', f.sinGeneros)}</details>
<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px">
${selector({ nombre: 'plataforma', etiqueta: tr("Disponible en ({0})", regionActual()), items: [['', tr("Cualquier lado")], ...PLATAFORMAS_TMDB], valor: f.plataforma })}
${selector({ nombre: 'orden', etiqueta: tr("Orden"), items: ORDENES, valor: f.orden })}
${selector({ nombre: 'periodo', etiqueta: tr("Estrenadas"), items: PERIODOS, valor: f.periodo })}
<div data-si="periodo=anios" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">${campoTexto({ nombre: 'desde', etiqueta: tr("Desde el año"), tipo: 'number', valor: f.desde ? String(f.desde) : '' })}${campoTexto({ nombre: 'hasta', etiqueta: tr("Hasta el año"), tipo: 'number', valor: f.hasta ? String(f.hasta) : '' })}</div>
<input type="hidden" name="soloEstrenadas" value="0">${casilla('soloEstrenadas', tr("Solo lo que ya se estrenó"), f.soloEstrenadas)}
${selector({ nombre: 'idioma', etiqueta: tr("Idioma original"), items: IDIOMAS_ORIGINALES, valor: f.idioma })}
${selector({ nombre: 'pais', etiqueta: tr("País de origen"), items: PAISES_ORIGEN, valor: f.pais })}
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">${campoTexto({ nombre: 'calificacion', etiqueta: tr("Calificación mínima"), tipo: 'number', valor: f.calificacion ? String(f.calificacion) : '', ayuda: tr("De 0 a 10.") })}${campoTexto({ nombre: 'votos', etiqueta: tr("Votos mínimos"), tipo: 'number', valor: f.votos ? String(f.votos) : '', ayuda: tr("Evita títulos raros.") })}</div></div>`;
  };
  const camposGenerales = (d: Partial<DefCatalogo>) => html`<div style="display:flex;flex-direction:column;gap:12px;margin-top:14px">
<input type="hidden" name="inicio" value="0">${casilla('inicio', tr("Mostrar en inicio (si el perfil no dice otra cosa)"), !!d.showInHome)}
<input type="hidden" name="calif" value="0">${casilla('calif', tr("Pósters con calificación"), d.enableRatingPosters !== false)}
${selector({ nombre: 'cache', etiqueta: tr("Actualizar cada"), items: [['', tr("Lo normal")], ['3600', tr("1 hora")], ['21600', tr("6 horas")], ['43200', tr("12 horas")], ['86400', tr("1 día")], ['604800', tr("1 semana")]], valor: d.cacheTTL ? String(d.cacheTTL) : '' })}</div>`;
  const leerDescubrir = (b: Record<string, any>): FormDescubrir => {
    const nums = (v: unknown) => (Array.isArray(v) ? v : [v]).map(Number).filter((n) => n > 0);
    const tipo = b.tipo === 'series' ? 'series' : 'movie';
    const validos = new Set(GENEROS_TMDB[tipo].map(([id]) => id));
    const n = (v: unknown, max: number) => { const x = Number(v); return x > 0 && x <= max ? x : undefined; };
    return { tipo, generos: nums(b.generos).filter((g) => validos.has(g)), sinGeneros: nums(b.sinGeneros).filter((g) => validos.has(g)),
      periodo: PERIODOS.some(([k]) => k === b.periodo) ? String(b.periodo) : '', desde: n(b.desde, 2100), hasta: n(b.hasta, 2100), soloEstrenadas: b.soloEstrenadas === '1',
      idioma: IDIOMAS_ORIGINALES.some(([k]) => k === b.idioma) ? String(b.idioma) : '', pais: PAISES_ORIGEN.some(([k]) => k === b.pais) ? String(b.pais) : '',
      plataforma: PLATAFORMAS_TMDB.some(([k]) => k === b.plataforma) ? String(b.plataforma) : '', orden: ORDENES.some(([k]) => k === b.orden) ? String(b.orden) : 'popularity',
      calificacion: n(b.calificacion, 10), votos: n(b.votos, 100000) };
  };
  const aplicarGenerales = (d: DefCatalogo, b: Record<string, any>) => {
    d.name = String(b.nombre || d.name).trim().slice(0, 80);
    d.showInHome = b.inicio === '1'; d.enableRatingPosters = b.calif === '1';
    const c = Number(b.cache); if (c > 0) d.cacheTTL = c; else delete d.cacheTTL;
  };
  const volverBiblioteca = (rep: FastifyReply, tipo: string, msg?: string) => rep.redirect(`/panel/catalogos?ver=biblioteca&tipo=${encodeURIComponent(tipo)}${msg ? `&aviso=${encodeURIComponent(msg)}` : ''}`, 303);

  app.get<{ Querystring: { clave?: string; nuevo?: string } }>('/panel/catalogos/ventana', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const v = (titulo: string, cuerpo: Html) => rep.type('text/html; charset=utf-8').send(String(modal('ax-remoto', titulo, cuerpo)));
    const pie = (texto: string) => html`<div style="display:grid;margin-top:16px">${boton(texto, { variante: 'principal', tipo: 'submit' })}</div>`;
    const nuevo = req.query.nuevo;
    if (nuevo === 'descubrir') return v(tr("Descubrir de TMDB"), html`<form method="post" action="/panel/catalogos/biblioteca/nuevo" style="display:flex;flex-direction:column;gap:4px"><input type="hidden" name="clase" value="descubrir">
${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre"), requerido: true, ayuda: tr("Así aparece la fila en Nuvio.") })}${camposDescubrir(formDescubrir('movie', { 'vote_count.gte': 10 }), true)}${camposGenerales({ enableRatingPosters: true })}${pie(tr("Crear"))}</form>`);
    if (nuevo === 'mdblist') return v(tr("Lista de MDBList"), html`<form method="post" action="/panel/catalogos/biblioteca/nuevo" style="display:flex;flex-direction:column;gap:12px"><input type="hidden" name="clase" value="mdblist">
${campoTexto({ nombre: 'url', etiqueta: tr("Enlace de la lista"), tipo: 'url', requerido: true, auto: 'off', ayuda: tr("Por ejemplo https://mdblist.com/lists/usuario/nombre-de-la-lista") })}
${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre (opcional)"), ayuda: 'Vacío = nombre de la lista.' })}
${selector({ nombre: 'tipo', etiqueta: tr("Tipo"), items: [['movie', tr("Películas")], ['series', 'Series'], ['anime', 'Anime']] })}${camposGenerales({ enableRatingPosters: true, cacheTTL: 86400 })}${pie(tr("Agregar"))}</form>`);
    if (nuevo === 'top') return v(tr("Top 10 por país"), html`<form method="post" action="/panel/catalogos/biblioteca/nuevo" style="display:flex;flex-direction:column;gap:12px"><input type="hidden" name="clase" value="top">
${selector({ nombre: 'plataforma', etiqueta: tr("Plataforma"), items: TOP_PLATAFORMAS })}${selector({ nombre: 'tipo', etiqueta: tr("Tipo"), items: [['movie', tr("Películas")], ['series', 'Series']] })}
${selector({ nombre: 'pais', etiqueta: tr("País"), items: TOP_PAISES, valor: paisTop() })}${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre (opcional)"), ayuda: 'Vacío = «Top 10 Netflix Películas».' })}${camposGenerales({ enableRatingPosters: true })}${pie(tr("Agregar"))}</form>`);
    if (nuevo === 'predefinido') {
      const ya = new Set(biblioteca().map(claveDef));
      const faltan = PREDEFINIDOS.filter((d) => !ya.has(claveDef(d)) && (d.id !== ANIME_DOBLADO || perfiles.listar().some((x) => hayFuenteAudio(perfiles.efectivo(x.id)?.efectivas.idiomas[0] ?? ''))));
      return v(tr("Uno ya hecho"), faltan.length ? html`<form method="post" action="/panel/catalogos/biblioteca/nuevo" style="display:flex;flex-direction:column;gap:12px"><input type="hidden" name="clase" value="predefinido">
${selector({ nombre: 'clave', etiqueta: tr("Catálogo"), items: faltan.map((d) => [claveDef(d), `${nombreCatalogo(d)} · ${tr(TIPO[d.type])}`]) })}${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre (opcional)") })}${camposGenerales({ enableRatingPosters: true })}${pie(tr("Agregar"))}</form>` : html`<p class="ax-vacio">${tr("Ya están todos en la biblioteca.")}</p>`);
    }
    if (nuevo === 'addon') {
      const ya = new Set(biblioteca().map(claveDef));
      const lista = (await catalogosOfrecidos()).filter((c) => ['movie', 'series', 'anime', 'tv'].includes(c.type));
      const grupos = [...new Set(lista.map((c) => c.addonNombre))];
      return v(tr("De un addon"), lista.length ? html`<form method="post" action="/panel/catalogos/biblioteca/nuevo" style="display:flex;flex-direction:column;gap:12px"><input type="hidden" name="clase" value="addon"><input type="hidden" name="cat[]" value="">
${grupos.map((g) => html`<div class="ax-campo"><span class="ax-rotulo">${g}</span><div style="display:flex;flex-direction:column;gap:10px;margin-top:6px">${lista.filter((c) => c.addonNombre === g).map((c) => {
  const d = defDeAddon({ addon: c.addon, catalogo: c.id, type: c.type, name: c.name });
  const esta = d ? ya.has(claveDef(d)) : true;
  return esta ? html`<span class="ax-ayuda">${c.name} · ${TIPO[c.type] ? tr(TIPO[c.type]) : c.type} ${tr("· ya está")}</span>` : casilla('cat[]', `${c.name} · ${TIPO[c.type] ? tr(TIPO[c.type]) : c.type}`, false, `${c.addon}|${c.type}|${c.id}`);
})}</div></div>`)}
<input type="hidden" name="inicio" value="0">${casilla('inicio', tr("Mostrar en inicio (si no, solo en Descubrir)"), false)}
<div style="display:grid;margin-top:8px">${boton(tr("Agregar"), { variante: 'principal', tipo: 'submit' })}</div></form>` : html`<p class="ax-vacio">${tr("Ningún addon activo ofrece catálogos. En Fuentes → Addons marca «Catálogos» en el addon que quieras.")}</p>`);
    }
    const d = biblioteca().find((x) => claveDef(x) === req.query.clave);
    if (!d) return rep.code(404).send();
    const disc = d.id.startsWith('tmdb.discover.') && (d.type === 'movie' || d.type === 'series');
    const uso = usoCatalogo().get(claveDef(d)) ?? 0;
    return v(d.name, html`<p class="ax-ayuda" style="margin:0 0 12px">${tr(claseDe(d))} · ${tr(TIPO[d.type])}${d.metadata?.url ? html` · <a href="${String(d.metadata.url)}" target="_blank" rel="noopener">${tr("ver la lista")}</a>` : ''}</p>
<form method="post" action="/panel/catalogos/biblioteca/guardar" style="display:flex;flex-direction:column;gap:4px"><input type="hidden" name="clave" value="${claveDef(d)}">
${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre"), valor: d.name, requerido: true })}
${disc ? camposDescubrir(formDescubrir(d.type as 'movie' | 'series', d.metadata?.discover?.params ?? {}), false) : ''}
${d.id.startsWith('flixpatrol.') ? html`<div style="margin-top:12px">${selector({ nombre: 'pais', etiqueta: tr("País"), items: TOP_PAISES, valor: String(d.metadata?.countrySlug ?? paisTop()) })}</div>` : ''}
${camposGenerales(d)}${pie(tr("Guardar"))}</form>
<form method="post" action="/panel/catalogos/biblioteca/quitar" style="display:grid;margin-top:8px" data-confirmar="${tr("¿Quitar «{0}{1}{2}", d.name, tr("» de la biblioteca?"), uso ? tr(" Lo usan {0} perfil(es) y dejarán de verlo.", uso) : '')}"><input type="hidden" name="clave" value="${claveDef(d)}">${boton(tr("Quitar de la biblioteca"), { tipo: 'submit', variante: 'peligro' })}</form>`);
  });

  app.post<{ Body: Record<string, any> }>('/panel/catalogos/biblioteca/guardar', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const b = req.body ?? {}, lista = biblioteca(), d = lista.find((x) => claveDef(x) === b.clave);
    if (!d) return volverBiblioteca(rep, 'movie');
    aplicarGenerales(d, b);
    if (d.id.startsWith('tmdb.discover.') && (d.type === 'movie' || d.type === 'series')) {
      const f = leerDescubrir({ ...b, tipo: d.type });
      const prev = d.metadata?.discover?.params ?? {};
      d.metadata = { ...(d.metadata ?? {}), discover: { ...(d.metadata?.discover ?? {}), version: 2, source: 'tmdb', mediaType: d.type, params: paramsDescubrir(f, prev) } };
      delete d.metadata.discover.formState; // lo guardaba el configurador anterior; ya no corresponde
    }
    if (d.id.startsWith('flixpatrol.') && TOP_PAISES.some(([k]) => k === b.pais)) d.metadata = { ...(d.metadata ?? {}), countrySlug: b.pais };
    guardarBiblioteca(lista); cambio(tr("Editó el catálogo {0}", d.name));
    return volverBiblioteca(rep, d.type, tr("Se guardó «{0}».", d.name));
  });
  app.post<{ Body: { clave?: string } }>('/panel/catalogos/biblioteca/quitar', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const lista = biblioteca(), d = lista.find((x) => claveDef(x) === req.body?.clave);
    if (!d) return volverBiblioteca(rep, 'movie');
    guardarBiblioteca(lista.filter((x) => x !== d));
    // Fuera también de los perfiles que lo tenían elegido.
    for (const p of perfiles.listar()) if (Array.isArray(p.preferencias.catalogos) && p.preferencias.catalogos.some((c) => claveDef(c) === claveDef(d)))
      perfiles.actualizar(p.id, { preferencias: { catalogos: p.preferencias.catalogos.filter((c) => claveDef(c) !== claveDef(d)) } });
    for (const p of perfiles.listar()) { const cc = p.preferencias.catalogosCambios; if (cc?.agregados?.some((c) => claveDef(c) === claveDef(d)))
      perfiles.actualizar(p.id, { preferencias: { catalogosCambios: { ...cc, agregados: cc.agregados.filter((c) => claveDef(c) !== claveDef(d)) } } }); }
    cambio(tr("Quitó el catálogo {0}", d.name));
    return volverBiblioteca(rep, d.type, tr("Se quitó «{0}».", d.name));
  });
  app.post<{ Body: Record<string, any> }>('/panel/catalogos/biblioteca/nuevo', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    const b = req.body ?? {}, lista = biblioteca();
    const error = (m: string) => responder(rep, marco(tr("Catálogos"), 'catalogos', html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Nuevo catálogo")}</h1>${aviso(m, true)}${boton(tr("Volver"), { href: '/panel/catalogos?ver=biblioteca' })}</section>`), 400);
    let d: DefCatalogo | undefined;
    if (b.clase === 'descubrir') {
      if (!String(b.nombre ?? '').trim()) return error(tr("Ponle nombre al catálogo."));
      d = nuevoDescubrir(String(b.nombre).trim().slice(0, 80), leerDescubrir(b));
    } else if (b.clase === 'top') {
      const pl = TOP_PLATAFORMAS.find(([k]) => k === b.plataforma), tipo = b.tipo === 'series' ? 'series' : 'movie';
      if (!pl) return error(tr("Elige la plataforma."));
      d = nuevoTop(String(b.nombre || '').trim() || `Top 10 ${pl[1]} ${tipo === 'movie' ? 'Películas' : 'Series'}`, pl[0], TOP_PAISES.some(([k]) => k === b.pais) ? b.pais : paisTop(), tipo);
    } else if (b.clase === 'predefinido') {
      const x = PREDEFINIDOS.find((y) => claveDef(y) === b.clave);
      if (!x) return error(tr("Elige un catálogo."));
      d = { ...x, enabled: true, showInHome: false, ...(String(b.nombre || '').trim() ? { name: String(b.nombre).trim().slice(0, 80) } : {}) };
    } else if (b.clase === 'mdblist') {
      const partes = partesMdblist(String(b.url ?? ''));
      if (!partes) return error(tr("El enlace debe ser de una lista de mdblist.com (…/lists/usuario/lista)."));
      const llave = perfiles.credencialDe('mdblist', '');
      if (!llave) return error(tr("Falta la llave de MDBList en Ajustes → Llaves."));
      try {
        const r = await fetch(`https://api.mdblist.com/lists/${encodeURIComponent(partes.usuario)}/${encodeURIComponent(partes.lista)}?apikey=${encodeURIComponent(llave)}`, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error(tr("MDBList respondió {0}", r.status));
        const j: any = await r.json(); const l = Array.isArray(j) ? j[0] : j;
        if (!l?.id) throw new Error(tr("no encontró la lista"));
        const tipo = (['movie', 'series', 'anime'].includes(b.tipo) ? b.tipo : l.mediatype === 'show' ? 'series' : 'movie') as TipoCat;
        d = nuevaListaMdblist(String(b.nombre || '').trim() || String(l.name ?? partes.lista), tipo, { id: l.id, url: String(b.url).trim(), items: l.items, autor: partes.usuario });
      } catch (e: any) { return error(tr("No se pudo leer la lista: {0}", e?.message ?? e)); }
    }
    if (b.clase === 'addon') {
      const elegidos = lista_(b.cat);
      if (!elegidos.length) return error(tr("Marca al menos un catálogo."));
      const ofrecidos = await catalogosOfrecidos();
      const ya = new Set(lista.map(claveDef));
      const nuevos = elegidos.flatMap((v: string) => {
        const [addon, type, id] = v.split('|');
        const c = ofrecidos.find((x) => x.addon === addon && x.type === type && x.id === id);
        const def = c ? defDeAddon({ addon: c.addon, catalogo: c.id, type: c.type, name: c.name, extra: c.extra }, b.inicio === '1') : null;
        return def && !ya.has(claveDef(def)) ? [def] : [];
      });
      if (!nuevos.length) return error(tr("Esos catálogos ya están en la biblioteca o el addon no respondió."));
      guardarBiblioteca([...lista, ...nuevos]); cambio(tr("Agregó {0} catálogo(s) de addons", nuevos.length));
      return volverBiblioteca(rep, nuevos[0].type, tr("Se agregaron {0}: {1}. Actívalos en «Por perfil».", nuevos.length, nuevos.map((x: DefCatalogo) => x.name).join(', ')));
    }
    if (!d) return error(tr("Elige qué tipo de catálogo crear."));
    if (lista.some((x) => claveDef(x) === claveDef(d!))) return error(tr("«{0}» ya está en la biblioteca.", d.name));
    aplicarGenerales(d, { ...b, nombre: d.name });
    guardarBiblioteca([...lista, d]); cambio(tr("Creó el catálogo {0}", d.name));
    return volverBiblioteca(rep, d.type, tr("Se creó «{0}». Actívalo en «Por perfil» para quien lo quiera ver.", d.name));
  });

  app.get<{ Querystring: { perfil?: string; ver?: string; tipo?: string; aviso?: string } }>('/panel/catalogos', async (req, rep) => {
    if (req.query.ver === 'biblioteca' && esAdmin()) return responder(rep, marco(tr("Catálogos"), 'catalogos', paginaBiblioteca(req.query.tipo, req.query.aviso), { accion: html`` }));
    const lista = visibles();
    const p = lista.find((x) => x.id === req.query.perfil) ?? lista[0];
    if (p && req.query.ver === 'fichas') return responder(rep, marco(tr("Catálogos"), 'catalogos', paginaFichas(lista, p, req.query.aviso), { accion: html`` }));
    if (!p) return responder(rep, marco(tr("Catálogos"), 'catalogos', html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Catálogos")}</h1><p class="ax-vacio">${tr("Primero crea un perfil.")}</p></section>`));
    const efectivos = perfiles.efectivo(p.id)!.efectivas.catalogos;
    const CATALOGOS = catalogosDisponibles(perfiles.efectivo(p.id)!.efectivas.metadatos, biblioteca());
    const propios = Array.isArray(p.preferencias.catalogos) || !sinCambios(p.preferencias.catalogosCambios);
    const activos = efectivos.map(claveCatalogo);
    // Quién tiene cada catálogo (para la columna Perfiles).
    const deQuien = new Map<string, Perfil[]>();
    for (const x of lista) for (const c of perfiles.efectivo(x.id)!.efectivas.catalogos) {
      const k = claveCatalogo(c); deQuien.set(k, [...(deQuien.get(k) ?? []), x]);
    }
    const filas = [
      ...efectivos.map((c) => ({ ...c, origen: CATALOGOS.find((x) => claveCatalogo(x) === claveCatalogo(c))?.origen ?? '—', activo: true })),
      ...CATALOGOS.filter((c) => !activos.includes(claveCatalogo(c))).map((c) => ({ ...c, activo: false })),
    ];
    const base = `/panel/perfiles/${encodeURIComponent(p.id)}/catalogos`;
    const enInicio = (c: { type: string; id: string; inicio?: boolean }) => typeof c.inicio === 'boolean' ? c.inicio : inicioBase(p.id, c);
    const flecha = (k: string, dir: -1 | 1, ok: boolean) => html`<form method="post" action="${base}/mover" style="display:inline">
<input type="hidden" name="clave" value="${k}"><input type="hidden" name="dir" value="${dir}">${boton(dir < 0 ? '↑' : '↓', { variante: 'texto', chico: true, tipo: 'submit', atributos: { 'aria-label': dir < 0 ? tr("Subir") : tr("Bajar"), disabled: !ok } })}</form>`;
    const contenido = html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Catálogos")}</h1>
<p class="ax-sub" style="margin-bottom:0">${tr("Filas de Nuvio y su orden. Toca un nombre para editarlo. Los cambios se aplican al reabrir Nuvio.")}</p>
${pestanasCatalogos('perfil', p.id)}
${pestanasPerfil(lista, p.id, (id) => `/panel/catalogos?perfil=${encodeURIComponent(id)}`)}
${p.padreId ? aviso(propios ? html`${p.nombre} ${tr("sigue los catálogos de")} ${perfiles.obtener(p.padreId)?.nombre ?? tr("su perfil base")} ${tr("con sus propios cambios. Lo que agregues allá también le aparece aquí.")}` : html`${p.nombre} ${tr("usa los catálogos de")} ${perfiles.obtener(p.padreId)?.nombre ?? tr("su perfil base")}. Lo que cambies aquí se guarda solo para este perfil; lo demás sigue al base.`) : propios ? '' : aviso(html`${p.nombre} ${tr("usa los catálogos predeterminados. Al cambiar algo, pasa a tener los suyos.")}`)}
${tabla({
  filas,
  columnas: [
    { titulo: tr("Orden"), celda: (c) => (c.activo ? html`${flecha(claveCatalogo(c), -1, activos.indexOf(claveCatalogo(c)) > 0)}${flecha(claveCatalogo(c), 1, activos.indexOf(claveCatalogo(c)) < activos.length - 1)}` : '') },
    // Nombre con el tipo debajo y en varias líneas: así el interruptor «Activo» cabe en el celular.
    { titulo: tr("Nombre"), celda: (c) => {
      const texto = html`<span style="display:block;white-space:normal;padding:8px 0;color:${c.activo ? 'var(--tinta)' : 'var(--tinta-3)'};font-weight:500">${nombreCatalogo(c)}<span style="display:block;font-size:12px;font-weight:400;color:var(--tinta-4)">${TIPO[c.type] ? tr(TIPO[c.type]) : c.type}${c.activo ? (enInicio(c) ? tr(" · En inicio") : tr(" · Solo en Descubrir")) : ''}</span></span>`;
      return c.activo ? html`<button type="button" data-abrir-url="${base}/ventana?clave=${encodeURIComponent(claveCatalogo(c))}" title="${tr("Cambiar nombre o inicio")}" style="all:unset;cursor:pointer;display:block;width:100%">${texto}</button>` : texto;
    } },
    { titulo: tr("Origen"), secundaria: true, celda: (c) => Object.values(ORIGEN).includes(c.origen) ? tr(c.origen) : c.origen },
    { titulo: tr("Perfiles"), secundaria: true, celda: (c) => html`<span style="display:flex;gap:4px">${(deQuien.get(claveCatalogo(c)) ?? []).map((x) => html`<span title="${x.nombre}">${avatar(x.nombre, { tamano: 'chico' })}</span>`)}</span>` },
    { titulo: tr("Activo"), celda: (c) => html`<button type="button" class="ax-interruptor" role="switch" aria-checked="${String(c.activo)}" aria-label="${c.name} (${TIPO[c.type]})" data-accion="${base}" data-clave="${claveCatalogo(c)}" data-recargar="1"></button>` },
  ],
})}
${propios ? html`<form method="post" action="${base}/heredar" style="margin-top:18px" data-confirmar="${tr("¿Volver a los catálogos {0}?", p.padreId ? tr("del perfil base") : tr('predeterminados'))}">${boton(p.padreId ? tr("Usar los del perfil base") : tr("Usar los predeterminados"), { variante: 'texto', tipo: 'submit' })}</form>` : ''}
</section>`;
    return responder(rep, marco(tr("Catálogos"), 'catalogos', contenido, { accion: html`` }));
  });

  const catalogosPropios = (id: string) => perfiles.efectivo(id)!.efectivas.catalogos;
  /** Raíz: lista completa. Derivado: solo los cambios sobre su perfil base (lo demás lo sigue). */
  const guardarCatalogos = (p: Perfil, nueva: CatPerfil[]) => {
    if (!p.padreId) return perfiles.actualizar(p.id, { preferencias: { catalogos: nueva } });
    const c = diferenciaCatalogos(perfiles.efectivo(p.padreId)!.efectivas.catalogos, nueva);
    perfiles.actualizar(p.id, { preferencias: { catalogos: null, catalogosCambios: sinCambios(c) ? null : c } as any });
  };
  app.post<{ Params: { id: string }; Body: { clave?: string; valor?: unknown } }>('/panel/perfiles/:id/catalogos', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    const { clave, valor } = req.body ?? {};
    if (!p || typeof clave !== 'string' || typeof valor !== 'boolean') return rep.code(400).send({ error: tr("pedido inválido") });
    const CATALOGOS = catalogosDisponibles(perfiles.efectivo(p.id)!.efectivas.metadatos, biblioteca());
    const c = CATALOGOS.find((x) => claveCatalogo(x) === clave);
    if (!c && valor) return rep.code(400).send({ error: tr("catálogo desconocido") });
    guardarCatalogos(p, alternar(catalogosPropios(p.id), clave, valor, CATALOGOS));
    cambio_(p.nombre, tr("{0} el catálogo {1} ({2})", valor ? tr("Agregó") : tr("Quitó"), c?.name ?? clave, TIPO[c?.type ?? ''] ?? ''), p.id);
    return { ok: true };
  });
  app.post<{ Params: { id: string }; Body: { clave?: string; dir?: string } }>('/panel/perfiles/:id/catalogos/mover', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p || !req.body?.clave) return rep.code(400).send(tr("Pedido inválido"));
    guardarCatalogos(p, mover(catalogosPropios(p.id), req.body.clave, req.body.dir === '-1' ? -1 : 1));
    return rep.redirect(`/panel/catalogos?perfil=${encodeURIComponent(p.id)}`, 303);
  });
  /** Definición general de un catálogo para un perfil (biblioteca + su configuración importada). */
  const defPara = (id: string, clave: string) => {
    const md = perfiles.efectivo(id)!.efectivas.metadatos as Record<string, any> | undefined;
    return [...biblioteca(), ...((md?.catalogs ?? []) as any[])].find((d) => claveCatalogo(d) === clave);
  };
  const inicioBase = (id: string, c: { type: string; id: string }) => !!(defPara(id, claveCatalogo(c))?.showInHome ?? true);
  app.get<{ Params: { id: string }; Querystring: { clave?: string } }>('/panel/perfiles/:id/catalogos/ventana', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    const c = p && catalogosPropios(p.id).find((x) => claveCatalogo(x) === req.query.clave);
    if (!p || !c) return rep.code(404).send();
    const d = defPara(p.id, claveCatalogo(c));
    const general = d?.name ?? c.name;
    const ini = typeof (c as any).inicio === 'boolean' ? ((c as any).inicio ? 'si' : 'no') : 'igual';
    return rep.type('text/html; charset=utf-8').send(String(modal('ax-remoto', c.name, html`<p class="ax-ayuda" style="margin:0 0 12px">${TIPO[c.type] ? tr(TIPO[c.type]) : c.type} ${tr("· solo para")} ${p.nombre}</p>
<form method="post" action="/panel/perfiles/${encodeURIComponent(p.id)}/catalogos/editar" style="display:flex;flex-direction:column;gap:12px"><input type="hidden" name="clave" value="${claveCatalogo(c)}">
${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre en este perfil"), valor: c.name === general ? '' : c.name, ayuda: `Vacío = el general («${general}»).` })}
${selector({ nombre: 'inicio', etiqueta: tr("Dónde sale"), valor: ini, items: [['igual', tr("Como el general ({0})", inicioBase(p.id, c) ? tr("en inicio") : tr("solo en Descubrir"))], ['si', tr("En inicio")], ['no', tr("Solo en Descubrir")]] })}
<div style="display:grid;margin-top:4px">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>`)));
  });
  app.post<{ Params: { id: string }; Body: { clave?: string; nombre?: string; inicio?: string } }>('/panel/perfiles/:id/catalogos/editar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    const clave = req.body?.clave;
    if (!p || !clave) return rep.code(400).send(tr("Pedido inválido"));
    const general = defPara(p.id, clave)?.name;
    const lista = catalogosPropios(p.id).map((c) => {
      if (claveCatalogo(c) !== clave) return c;
      const { inicio: _i, ...resto } = c as typeof c & { inicio?: boolean };
      const nombre = (req.body.nombre ?? '').trim().slice(0, 80);
      const i = req.body.inicio;
      return { ...resto, name: nombre || general || c.name, ...(i === 'si' ? { inicio: true } : i === 'no' ? { inicio: false } : {}) };
    });
    guardarCatalogos(p, lista);
    cambio_(p.nombre, tr("Editó el catálogo {0}", lista.find((c) => claveCatalogo(c) === clave)?.name ?? clave), p.id);
    return rep.redirect(`/panel/catalogos?perfil=${encodeURIComponent(p.id)}`, 303);
  });
  // ── Fichas por perfil (heredan del perfil base clave por clave) ──
  const fichasDe = (id: string, sinPropias = false) => valoresFichas(configDePerfil(perfiles.efectivo(id)!, perfiles.credenciales(id), sinPropias));
  /** Contra qué se compara al guardar: el perfil base, o (en la raíz) su configuración sin ajustes propios. */
  const referenciaFichas = (p: Perfil): Record<string, ValorFicha> => p.padreId ? { ...fichasDe(p.padreId), idioma: perfiles.efectivo(p.padreId)!.efectivas.idiomaMetadatos } : { ...fichasDe(p.id, true), idioma: p.preferencias.idiomaMetadatos ?? 'en-US' };
  const paginaFichas = (lista: Perfil[], p: Perfil, msg?: string) => {
    const v: Record<string, ValorFicha> = { ...fichasDe(p.id), idioma: perfiles.efectivo(p.id)!.efectivas.idiomaMetadatos };
    const propias = Object.keys(p.preferencias.fichas ?? {}).length + (p.preferencias.idiomaMetadatos ? 1 : 0);
    const base = p.padreId ? perfiles.obtener(p.padreId)?.nombre ?? tr("su perfil base") : '';
    const audio = perfiles.efectivo(p.id)!.efectivas.idiomas[0];
    const grupos = [...new Set(CAMPOS_FICHAS.map((f) => f.grupo))];
    const campo = (f: (typeof CAMPOS_FICHAS)[number]) => f.opciones
      ? selector({ nombre: f.clave, etiqueta: tr(f.etiqueta), items: f.opciones.map(([id, nombre]) => [id, tr(nombre)] as [string,string]), valor: String(v[f.clave]), ayuda: f.ayuda && tr(f.ayuda) })
      : html`<div><input type="hidden" name="${f.clave}" value="0">${casilla(f.clave, f.clave === 'soloLatino' ? tr(f.etiqueta, idiomaAudio(audio)) : tr(f.etiqueta), v[f.clave] === true)}${f.ayuda ? html`<p class="ax-ayuda" style="margin:4px 0 0 28px">${tr(f.ayuda)}</p>` : ''}</div>`;
    return html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Catálogos")}</h1>
<p class="ax-sub" style="margin-bottom:0">${tr("Datos, arte, contenido oculto y búsqueda. Los cambios se aplican al reabrir Nuvio.")}</p>
${pestanasCatalogos('fichas', p.id)}
${pestanasPerfil(lista, p.id, (id) => `/panel/catalogos?ver=fichas&perfil=${encodeURIComponent(id)}`)}
${msg ? aviso(msg) : ''}
${p.padreId ? aviso(propias ? html`${p.nombre} ${tr("usa los ajustes de")} ${base} con ${propias} ${tr("cambio(s) propio(s). Lo demás sigue a")} ${base}.` : html`${p.nombre} ${tr("usa los ajustes de")} ${base}. ${tr("Lo que cambies aquí se guarda solo para este perfil.")}`) : ''}
<form method="post" action="/panel/perfiles/${encodeURIComponent(p.id)}/fichas" style="display:flex;flex-direction:column;gap:22px;max-width:640px;margin-top:18px">
<fieldset class="ax-grupo" style="border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:12px"><legend class="ax-rotulo" style="margin-bottom:8px">${tr("Idioma")}</legend>
${selector({ nombre: 'idioma', etiqueta: tr("Idioma de las fichas"), items: fichasPanel(), valor: String(v.idioma), ayuda: tr("Títulos, sinopsis y nombres de catálogos.") })}</fieldset>
${grupos.map((g) => html`<fieldset style="border:0;padding:0;margin:0;display:grid;grid-template-columns:${g.startsWith('Arte de') ? 'repeat(auto-fit,minmax(min(100%,184px),1fr))' : 'minmax(0,1fr)'};gap:12px"><legend class="ax-rotulo" style="margin-bottom:8px">${tr(g)}</legend>${CAMPOS_FICHAS.filter((f) => f.grupo === g && (f.clave !== 'soloLatino' || hayFuenteAudio(audio))).map(campo)}</fieldset>`)}
<div style="display:grid;gap:10px">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>
${p.padreId && propias ? html`<form method="post" action="/panel/perfiles/${encodeURIComponent(p.id)}/fichas/heredar" style="margin-top:12px;display:grid;max-width:640px" data-confirmar="${tr("¿Volver a los ajustes de {0}?", base)}">${boton(tr("Volver a los ajustes de {0}", base), { tipo: 'submit' })}</form>` : ''}
</section>`;
  };
  app.post<{ Params: { id: string }; Body: Record<string, string> }>('/panel/perfiles/:id/fichas', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p) return rep.redirect('/panel/catalogos', 303);
    const b = req.body ?? {}, ref = referenciaFichas(p), fichas: Record<string, ValorFicha> = {};
    for (const f of CAMPOS_FICHAS) {
      if (f.clave === 'soloLatino' && !hayFuenteAudio(perfiles.efectivo(p.id)!.efectivas.idiomas[0])) {
        const anterior = p.preferencias.fichas?.soloLatino;
        if (typeof anterior === 'boolean') fichas[f.clave] = anterior;
        continue;
      }
      const raw = b[f.clave]; if (raw === undefined) continue;
      const val: ValorFicha = f.opciones ? String(raw) : raw === '1';
      if (f.opciones && !f.opciones.some(([k]) => k === val)) continue;
      if (val !== ref[f.clave]) fichas[f.clave] = val;
    }
    const idioma = fichasPanel().some(([k]) => k === b.idioma) ? b.idioma : undefined;
    perfiles.actualizar(p.id, { preferencias: { fichas: Object.keys(fichas).length ? fichas : null, idiomaMetadatos: idioma && (p.padreId ? idioma !== ref.idioma : true) ? idioma : null } as any });
    cambio_(p.nombre, tr("Cambió los ajustes de fichas"), p.id);
    return rep.redirect(`/panel/catalogos?ver=fichas&perfil=${encodeURIComponent(p.id)}&aviso=${encodeURIComponent(tr("Guardado."))}`, 303);
  });
  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/fichas/heredar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p) return rep.redirect('/panel/catalogos', 303);
    perfiles.actualizar(p.id, { preferencias: { fichas: null, idiomaMetadatos: null } as any });
    cambio_(p.nombre, tr("Volvió a los ajustes de fichas del perfil base"), p.id);
    return rep.redirect(`/panel/catalogos?ver=fichas&perfil=${encodeURIComponent(p.id)}`, 303);
  });
  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/catalogos/heredar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p) return rep.code(404).send();
    perfiles.actualizar(p.id, { preferencias: { catalogos: null, catalogosCambios: null } as any });
    cambio_(p.nombre, tr("Volvió a usar los catálogos heredados"), p.id);
    return rep.redirect(`/panel/catalogos?perfil=${encodeURIComponent(p.id)}`, 303);
  });

  // ── Importar (AIOStreams / AIOMetadata) ─────────────────────────────────
  type FormImp = { origen?: string; json?: string; revision?: string; destino?: string; nombre?: string; formato?: string };
  const ORIGENES: Record<string, string> = { aiostreams: 'AIOStreams', aiometadata: 'AIOMetadata' };
  // Entre revisar y confirmar, el contenido (lleva llaves) se queda en el servidor: el formulario solo tiene su número.
  const enRevision = new Map<string, { json: string; cuenta: string; hasta: number }>();
  const apartar = (json: string) => {
    for (const [k, x] of enRevision) if (x.hasta <= Date.now() || enRevision.size >= 20) enRevision.delete(k);
    const k = randomBytes(16).toString('hex');
    enRevision.set(k, { json, cuenta: yo()!.id, hasta: Date.now() + 30 * 60_000 });
    return k;
  };
  const leerJson = (t?: string) => { try { const j = JSON.parse(t ?? ''); return j && typeof j === 'object' ? j : null; } catch { return null; } };
  const selectorDestino = (elegido?: string, soloExistentes = false) => html`<div class="ax-campo"><label for="destino-importar">${soloExistentes ? tr("Hereda de") : tr("Guardar en")}</label>
<select class="ax-entrada" id="destino-importar" name="destino">${soloExistentes ? '' : html`<option value="nuevo">${tr("Un perfil nuevo")}</option>`}
${visibles().map((p) => html`<option value="${p.id}"${p.id === elegido ? html` selected` : ''}>${p.nombre}</option>`)}</select></div>`;
  const pantallaImportar = (msg?: Html, v: FormImp = {}) => marco(tr("Importar"), 'ajustes', html`<section class="ax-seccion" style="max-width:820px;display:flex;flex-direction:column;gap:20px">
<div><h1 class="ax-titulo">${tr("Importar configuración")}</h1><p class="ax-sub" style="margin-bottom:0">${tr("Importa la configuración de AIOStreams o AIOMetadata, con revisión antes de guardar.")}</p></div>
${msg ?? ''}
<form method="post" action="/panel/importar/revisar" style="display:flex;flex-direction:column;gap:14px">
${opciones({ nombre: 'origen', etiqueta: tr("De dónde viene"), columnas: 2, items: [
  { valor: 'aiostreams', titulo: 'AIOStreams', ayuda: tr("Addons, idiomas y calidad"), elegido: (v.origen ?? 'aiostreams') === 'aiostreams' },
  { valor: 'aiometadata', titulo: 'AIOMetadata', ayuda: tr("Catálogos y fichas"), elegido: v.origen === 'aiometadata' }] })}
<div class="ax-campo"><label for="archivo-importar">${tr("Archivo exportado (.json)")}</label><input class="ax-entrada" id="archivo-importar" type="file" accept=".json,application/json" data-archivo="json-importar"></div>
<div class="ax-campo"><label for="json-importar">${tr("O pega el contenido")}</label><textarea class="ax-entrada ax-mono" id="json-importar" name="json" rows="8" required spellcheck="false" style="font-size:12px;min-height:180px;height:auto;padding-top:10px;resize:vertical">${v.json ?? ''}</textarea></div>
${selectorDestino(v.destino)}
${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre del perfil nuevo"), valor: v.nombre ?? '', ayuda: tr("Solo para perfiles nuevos. Las configuraciones derivadas de AIOMetadata conservan su nombre.") })}
${boton(tr("Revisar"), { variante: 'principal', tipo: 'submit' })}</form></section>`);

  app.get('/panel/importar', async (_req, rep) => responder(rep, pantallaImportar()));
  app.post<{ Body: FormImp }>('/panel/importar/revisar', async (req, rep) => {
    const v = req.body ?? {};
    const cfg = leerJson(v.json);
    if (!cfg || !ORIGENES[v.origen ?? '']) return responder(rep, pantallaImportar(aviso(tr("El contenido no es un JSON válido."), true), v), 400);
    const revision = apartar(v.json!);
    const lista = (titulo: string, items: Html[]) => items.length ? html`<div><h2 style="margin:0 0 6px;font-size:14px;font-weight:600">${titulo}</h2><ul style="margin:0;padding-left:18px;color:var(--tinta-2);font-size:13px;line-height:1.7">${items.map((i) => html`<li>${i}</li>`)}</ul></div>` : '';
    const ocultos = html`<input type="hidden" name="origen" value="${v.origen}"><input type="hidden" name="revision" value="${revision}"><input type="hidden" name="nombre" value="${v.nombre ?? ''}">`;
    let cuerpo: Html;
    try {
      if (v.origen === 'aiostreams') {
        const r = importarAIOStreams(cfg, perfiles.addonsCasa());
        const casa = new Map(perfiles.addonsCasa().map((a) => [`casa:${a.id}`, a.nombre]));
        for (const n of r.nuevos) casa.set(`casa:${n.id}`, tr("{0} (nuevo)", n.nombre));
        const nombreAddon = (id: string) => casa.get(id) ?? addonsDisponibles([]).find((d) => d.id === id)?.nombre ?? id;
        cuerpo = html`${lista(tr("Preferencias"), [html`${tr("Idiomas:")} ${r.preferencias.idiomas.map((l) => idiomaAudio(l)).join(', ')}`, html`${tr("Resoluciones:")} ${r.preferencias.resoluciones.join(', ')}`, html`${tr("Idioma estricto:")} ${r.preferencias.idiomaEstricto ? tr("sí (se exige {0}, salvo en anime)", nombreIdioma(r.preferencias.idiomas)) : 'no'}`, html`${tr("Subtítulos:")} ${r.preferencias.addonsSubtitulos.join(', ') || 'ninguno'}`, ])}
${lista(tr("Servicios"), r.servicios.map((x) => html`${x.nombre}: ${llavesDe().some((c) => c.proveedor === claveServicio(x.id)) ? tr("ya está configurado, se conserva") : tr("se guardará cifrado")}`))}
${lista(tr("Addons generales ({0}), con qué se trae de cada uno", r.generales.length), r.generales.map((g) => html`${g.nombre}: ${usoAddon(g)}${g.tipos?.length ? tr(" · solo {0}", g.tipos.join(', ')) : ''}${g.fijar ? ` · ${g.fijar === 'top' ? 'arriba' : tr("al final")}` : ''}`))}
${r.catalogosAddons.length ? lista(tr("Catálogos de addons editados"), [html`${r.catalogosAddons.length} ${tr("(nombres, apagados, solo en Descubrir): se usan en Catálogos")}`]) : ''}
${lista(tr("No se importan"), r.omitidos.map((x) => html`${x.nombre}: ${x.motivo}`))}
${lista(tr("Llaves que se guardan en Ajustes → Llaves"), Object.keys(r.valoresLlaves).filter((k) => !llavesDe().some((c) => c.proveedor === k)).map((k) => html`${LLAVES().find((l) => l.id === k)?.nombre ?? k}`))}
${lista(tr("AIONexus lo resuelve a su manera"), r.notas.map((n) => html`${n}`))}
${r.formato ? casilla('formato', tr("Usar también el formato de AIOStreams (si no, el predeterminado de AIONexus)")) : ''}
${ocultos}${selectorDestino(v.destino)}`;
      } else {
        const r = importarAIOMetadata(cfg);
        if (r.derivada) {
          cuerpo = html`${lista(tr("Configuración derivada"), [html`${tr("Perfil:")} ${r.derivada.nombre ?? tr("sin nombre")}`, html`${tr("Hereda de otra configuración: elige abajo el perfil de AIONexus equivalente")}`, html`${tr("Catálogos que cambia:")} ${Object.keys(r.toggles ?? {}).length ? Object.entries(r.toggles!).map(([k, x]) => `${k} ${x ? 'activado' : 'desactivado'}`).join(', ') : tr("ninguno, usa los mismos")}`])}
<input type="hidden" name="origen" value="${v.origen}"><input type="hidden" name="revision" value="${revision}"><input type="hidden" name="nombre" value="${v.nombre || r.derivada.nombre || ''}">${selectorDestino(v.destino, true)}`;
        } else {
          const porOrigen = new Map<string, number>();
          for (const c of (r.preferencias.metadatos?.catalogs as any[]) ?? []) porOrigen.set(String(c.source ?? c.id.split('.')[0]), (porOrigen.get(String(c.source ?? c.id.split('.')[0])) ?? 0) + 1);
          const faltan = Object.entries(r.llaves).filter(([k]) => !llavesDe().some((c) => c.proveedor === k) && !perfiles.credencialesCasa().some((c) => c.proveedor === k));
          cuerpo = html`${lista(tr("Catálogos ({0})", r.preferencias.catalogos.length), [...porOrigen].map(([o, n]) => html`${ORIGEN[o] ?? o}: ${n}`))}
${lista(tr("Preferencias"), [html`${tr("Idioma de fichas:")} ${r.preferencias.idiomaMetadatos ?? tr("sin cambio")}`, html`${tr("Proveedores de fichas, búsqueda y arte: los de tu configuración")}`])}
${lista(tr("No se importan"), r.omitidos.map((x) => html`${x.name}: ${x.motivo}`))}
${lista(tr("Llaves que se guardan en Ajustes → Llaves"), Object.keys(r.valoresLlaves ?? {}).filter((k) => !llavesDe().some((c) => c.proveedor === k)).map((k) => html`${LLAVES().find((l) => l.id === k)?.nombre ?? k}`))}
${lista(tr("Llaves que faltan en Ajustes (hasta agregarlas se usa TMDB en su lugar)"), faltan.filter(([k]) => !(r.valoresLlaves ?? {})[k]).map(([k, para]) => html`${LLAVES().find((l) => l.id === k)?.nombre ?? k}: ${para}`))}
${ocultos}${selectorDestino(v.destino)}`;
        }
      }
    } catch (e: any) { return responder(rep, pantallaImportar(aviso(tr("No se pudo leer: {0}", e?.message ?? e), true), v), 400); }
    return responder(rep, marco(tr("Importar"), 'ajustes', html`<section class="ax-seccion" style="max-width:820px;display:flex;flex-direction:column;gap:20px">
<div><h1 class="ax-titulo">${tr("Revisar antes de importar")}</h1><p class="ax-sub" style="margin-bottom:0">${tr("Desde")} ${ORIGENES[v.origen!]}. ${tr("Pendiente de guardar.")}</p></div>
<form method="post" action="/panel/importar/guardar" style="display:flex;flex-direction:column;gap:18px">${cuerpo}
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));max-width:340px;gap:8px">${boton(tr("Importar"), { variante: 'principal', tipo: 'submit' })}${boton(tr("Cancelar"), { href: '/panel/importar' })}</div></form></section>`));
  });
  app.post<{ Body: FormImp }>('/panel/importar/guardar', async (req, rep) => {
    const r0 = enRevision.get(req.body?.revision ?? '');
    if (!r0 || r0.cuenta !== yo()!.id || r0.hasta <= Date.now()) return responder(rep, pantallaImportar(aviso(tr("La revisión venció. Vuelve a cargar el archivo."), true)), 400);
    const v: FormImp = { ...req.body, json: r0.json };
    const cfg = leerJson(v.json);
    if (!cfg || !ORIGENES[v.origen ?? '']) return responder(rep, pantallaImportar(aviso(tr("El contenido no es un JSON válido."), true), v), 400);
    const destino = v.destino && v.destino !== 'nuevo' ? perfiles.obtener(v.destino) : null;
    const nombre = (v.nombre ?? '').trim().slice(0, 40);
    try {
      let id: string;
      if (v.origen === 'aiostreams') {
        const r = importarAIOStreams(cfg, perfiles.addonsCasa());
        // Los addons nuevos son de toda la instalación: solo el administrador los agrega.
        if (esAdmin()) for (const n of r.nuevos) perfiles.guardarAddonCasa(n.id, n.nombre, n.url, n.timeout, n.opciones);
        // Los que ya existían toman el tiempo de espera de la configuración importada.
        if (esAdmin()) for (const t of r.tiempos) perfiles.actualizarAddonCasa(t.id, { timeout: t.timeout });
        guardarLlavesImportadas(r.valoresLlaves);
        const ya = new Set(llavesDe().map((c) => c.proveedor));
        for (const x of r.servicios) if (!ya.has(claveServicio(x.id))) perfiles.guardarCredencial(claveServicio(x.id), escribirServicio(x.id, x.datos), ambitoLlaves());
        if (r.servicios.length) void o.llavesAddons?.revisar().catch(() => {});
        if (esAdmin()) {
          // Lista general: la importada en su orden + las que ya había y no venían (al final, como estaban).
          const antes = generales();
          guardarGenerales([...r.generales, ...antes.filter((x) => !r.generales.some((y) => y.id === x.id))]);
          // Para Catálogos (catálogos de addons editados) y subtítulos preferidos.
          perfiles.guardarCredencial('catalogos-addons', JSON.stringify(r.catalogosAddons), null);
          // Los activos entran a la biblioteca con su nombre y «solo en Descubrir» (los extras se leen del addon).
          const activos = r.catalogosAddons.filter((c) => c.enabled);
          if (activos.length) {
            const ofrecidos = await catalogosOfrecidos().catch(() => []);
            const bib = biblioteca(), ya = new Set(bib.map(claveDef));
            for (const c of activos) {
              const o = ofrecidos.find((x) => x.addon === c.addon && x.id === c.catalogo && x.type === c.type);
              const def = defDeAddon({ addon: c.addon, catalogo: c.catalogo, type: c.type, name: c.name, extra: o?.extra }, c.enInicio);
              if (def && !ya.has(claveDef(def))) { bib.push(def); ya.add(claveDef(def)); }
            }
            guardarBiblioteca(bib);
          }
          if (r.subtitulosPreferidos.length) perfiles.guardarCredencial('subtitulos-preferidos', JSON.stringify(r.subtitulosPreferidos), null);
        }
        const prefs = { ...r.preferencias, ...(v.formato === '1' && r.formato ? { formato: r.formato } : {}) };
        id = destino ? (perfiles.actualizar(destino.id, { preferencias: prefs }), destino.id) : perfiles.crear(nombre || 'Importado de AIOStreams', prefs, null, yo()!.id).id;
      } else {
        const r = importarAIOMetadata(cfg);
        guardarLlavesImportadas(r.valoresLlaves ?? {});
        if (r.derivada) {
          if (!destino) throw new Error(tr("elige de qué perfil hereda"));
          const base = perfiles.efectivo(destino.id)!.efectivas;
          const catalogos = catalogosDerivados(base.catalogos, r.toggles ?? {}, (base.metadatos?.catalogs as any[]) ?? []);
          // Si no cambia nada, hereda (así los cambios del perfil base le llegan); si cambia algo, lista propia.
          const igual = catalogos.length === base.catalogos.length && catalogos.every((c, i) => c.id === base.catalogos[i].id && c.type === base.catalogos[i].type);
          id = perfiles.crear(nombre || r.derivada.nombre || 'Perfil', igual ? {} : { catalogosCambios: diferenciaCatalogos(base.catalogos, catalogos) } as any, destino.id).id;
        } else {
          id = destino ? (perfiles.actualizar(destino.id, { preferencias: r.preferencias }), destino.id) : perfiles.crear(nombre || 'Importado de AIOMetadata', r.preferencias, null, yo()!.id).id;
        }
      }
      const p = perfiles.obtener(id)!;
      cambio_(p.nombre, tr("Importó la configuración de {0}", ORIGENES[v.origen!]), p.id);
      return rep.redirect(`/panel/perfiles?id=${encodeURIComponent(id)}`, 303);
    } catch (e: any) { return responder(rep, pantallaImportar(aviso(tr("No se pudo importar: {0}", e?.message ?? e), true), v), 400); }
  });

  /** Guarda en Ajustes → Llaves las que trae una configuración importada; las que ya tienes no se reemplazan. */
  function guardarLlavesImportadas(valores: Record<string, string>) {
    const ya = new Set(llavesDe().map((c) => c.proveedor));
    for (const [prov, v] of Object.entries(valores)) if (LLAVES().some((l) => l.id === prov) && !ya.has(prov)) perfiles.guardarCredencial(prov, v, ambitoLlaves());
  }

  // ── Pósters de un perfil ───────────────────────────────────────────────
  const MUESTRAS = [{ type: 'movie' as const, tmdbId: '98', imdbId: 'tt0172495', nombre: 'Gladiador' }, { type: 'series' as const, tmdbId: '1396', imdbId: 'tt0903747', nombre: 'Breaking Bad' }];
  const campoArte = (o: (typeof SECCIONES_ARTE)[number]['opciones'][number], q: URLSearchParams) => {
    const id = 'a-' + o.p, v = q.get(o.p) ?? o.defecto ?? '';
    const caja = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;min-height:44px;border-bottom:1px solid var(--linea-suave);padding:6px 0';
    const lbl = html`<label for="${id}" style="flex:1;min-width:150px;color:var(--tinta-2)">${tr(o.etiqueta)}${o.ayuda ? html`<span class="ax-ayuda" style="display:block">${o.ayuda && tr(o.ayuda)}</span>` : ''}</label>`;
    if (o.tipo === 'orden') return html`<div style="border-bottom:1px solid var(--linea-suave);padding:10px 0"><input type="hidden" name="a|${o.p}" value="x">${lbl}<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:10px">${ordenPastilla(q.get(o.p)).map(([k, act]) => html`<input type="hidden" name="pr|${k}" value="0">${casilla(`pr|${k}`, tr(PASTILLA.find(([x]) => x === k)?.[1] ?? k), act)}`)}</div></div>`;
    if (o.tipo === 'pesos') { const m = pesosDe(q.get(o.p));
      return html`<div style="border-bottom:1px solid var(--linea-suave);padding:12px 0"><input type="hidden" name="a|${o.p}" value="x"><span style="color:var(--tinta-2)">${tr(o.etiqueta)}<span class="ax-ayuda" style="display:block">${o.ayuda && tr(o.ayuda)}</span></span>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 20px;margin-top:10px">${FUENTES_NOTA.map(([k, n]) => html`<label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--tinta-2)"><span style="flex:1;min-width:0">${tr(n)}</span><input class="ax-entrada" type="number" inputmode="decimal" min="0" max="100" step="any" name="pe|${o.p}|${k}" value="${String(Number(((m.get(k) ?? 0) * 100).toFixed(2)))}" style="width:62px;flex:0 0 62px;padding:0 8px;text-align:right"><span class="ax-ayuda">%</span></label>`)}</div></div>`; }
    if (o.tipo === 'casilla') return html`<div style="${caja}">${lbl}<input type="hidden" name="a|${o.p}" value="0"><input id="${id}" type="checkbox" name="a|${o.p}" value="1"${v === 'true' ? html` checked` : ''} style="width:20px;height:20px;margin:0;accent-color:var(--tinta)"></div>`;
    if (o.tipo === 'lista') { const ops = o.opciones!.some(([x]) => x === v) ? o.opciones! : [[v, v] as [string, string], ...o.opciones!];
      return html`<div style="${caja}">${lbl}<select id="${id}" class="ax-entrada" name="a|${o.p}" style="flex:2;min-width:min(100%,340px)">${ops.map(([x, n]) => html`<option value="${x}"${x === v ? html` selected` : ''}>${x === n ? n : tr(n)}</option>`)}</select></div>`; }
    return html`<div style="${caja}">${lbl}<input id="${id}" class="ax-entrada" name="a|${o.p}" value="${v}" style="flex:2;min-width:min(100%,340px)"${o.tipo === 'numero' ? html` type="number" step="any"` : ''}></div>`;
  };
  const pantallaPosteres = (id: string, msg?: Html) => {
    const p = perfiles.obtener(id); if (!p || !puedeVer(id)) return null;
    const ef = perfiles.efectivo(id)!.efectivas, propio = typeof p.preferencias.arte === 'string';
    const q = new URLSearchParams(ef.arte || PLANTILLA_BASE), base = `/panel/perfiles/${encodeURIComponent(id)}/posteres`;
    const t = Date.now();
    return marco(tr("Pósters · {0}", p.nombre), 'perfiles', html`<section class="ax-seccion" style="max-width:820px;overflow:visible">
<h1 class="ax-titulo">${tr("Pósters")}</h1><p class="ax-sub">${tr("Diseño de los pósters de")} ${p.nombre} ${tr("en Nuvio.")} ${propio ? '' : p.padreId ? tr("Diseño heredado del perfil base; al guardar se crea uno propio.") : ''}</p>
${msg ?? ''}
${ef.arte ? '' : aviso(tr("Este perfil usa los pósters originales, sin diseño. Guarda abajo para activar el diseño."))}
<div class="ax-muestras" id="muestras"><div>${MUESTRAS.map((m) => html`<img${ef.arte ? html` src="${`${base}/vista/${m.type}/${m.tmdbId}/${m.imdbId}.jpg?t=${t}`}"` : ''} data-muestra="${base}/vista/${m.type}/${m.tmdbId}/${m.imdbId}.jpg" alt="Póster de ${m.nombre}">`)}</div>
<p class="ax-ayuda" role="status" data-estado>${tr("Vista previa. Los cambios se aplican al guardar.")}</p></div>
<form method="post" action="${base}" data-muestras="muestras" style="display:flex;flex-direction:column">
${SECCIONES_ARTE.map((sec) => html`<div${sec.clasico ? html` data-si="a|layout=default"` : ''}><h2 style="margin:28px 0 2px;font-size:14px;font-weight:600">${tr(sec.titulo)}</h2><p class="ax-ayuda" style="margin:0 0 6px">${tr(sec.ayuda)}</p>${sec.opciones.map((o) => (o.clasico ? html`<div data-si="a|layout=default">${campoArte(o, q)}</div>` : campoArte(o, q)))}</div>`)}
<details style="margin-top:28px"><summary style="cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600">${tr("Avanzado: todos los parámetros")}</summary>
<p class="ax-ayuda">${tr("Uno por línea,")} <span class="ax-mono">${tr("nombre=valor")}</span>. ${tr("Aquí van también los que no tienen campo arriba (tamaños, márgenes, colores…). Lo de los campos de arriba manda sobre esto.")}</p>
<textarea class="ax-entrada" name="avanzado" rows="14" spellcheck="false" style="font:12px/18px var(--mono);height:auto;padding-top:8px;width:100%">${paresArte(ef.arte || PLANTILLA_BASE).map(([k, v]) => `${k}=${v}`).join('\n')}</textarea></details>
<div style="margin-top:18px;display:grid">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px">
<form method="post" action="${base}/originales" style="display:grid" data-confirmar="${tr("¿Usar los pósters originales, sin diseño?")}">${boton(tr("Pósters originales"), { tipo: 'submit' })}</form>
${propio && p.padreId ? html`<form method="post" action="${base}/heredar" style="display:grid">${boton(tr("Usar los del perfil base"), { tipo: 'submit' })}</form>` : boton(tr("Volver al perfil"), { href: `/panel/perfiles?id=${encodeURIComponent(id)}` })}</div>
</section>`, { accion: boton(tr("Volver al perfil"), { href: `/panel/perfiles?id=${encodeURIComponent(id)}` }) });
  };
  // ---------- Cuentas personales (Trakt, Simkl, MDBList). No se heredan: son de cada persona. ----------
  // Trakt y Simkl usan el mismo método: código en pantalla que se aprueba en su página (flujo de dispositivo).
  type ServicioDispositivo = { nombre: string; ayuda: string; disponible: () => boolean; pedir: () => Promise<CodigoDispositivo>;
    sondear: (perfilId: string, deviceCode: string) => Promise<EstadoDispositivo>; desconectar: (tokenId: string) => Promise<void>; token: 'trakt-token' | 'simkl-token'; usuario: 'trakt-usuario' | 'simkl-usuario' };
  const SERVICIOS = porIdioma((): Record<string, ServicioDispositivo> => ({
    trakt: { nombre: 'Trakt', ayuda: tr("Su lista, recomendaciones, siguiente episodio y estrenos de sus series."), disponible: traktDisponible, pedir: traktPedirCodigo, sondear: traktSondear, desconectar: traktDesconectar, token: 'trakt-token', usuario: 'trakt-usuario' },
    simkl: { nombre: 'Simkl', ayuda: tr("Su historial y listas de Simkl (películas, series y anime)."), disponible: simklDisponible, pedir: simklPedirCodigo, sondear: simklSondear, desconectar: simklDesconectar, token: 'simkl-token', usuario: 'simkl-usuario' },
  }));
  const codigos = new Map<string, CodigoDispositivo>();   // `${servicio}:${perfil}`
  const pantallaCuentasPerfil = (id: string, msg?: Html) => {
    const p = perfiles.obtener(id); if (!p || !puedeVer(id)) return null;
    const base = `/panel/perfiles/${encodeURIComponent(id)}/cuentas`;
    const mPropia = perfiles.credencialDe('mdblist', id), mUsuario = perfiles.credencialDe('mdblist-usuario', id);
    const bloque = (titulo: string, ayuda: string, cuerpo: Html) => html`<div style="border-top:1px solid var(--linea);padding:18px 0;display:flex;flex-direction:column;gap:10px">
<div><span style="display:block;font-weight:500">${titulo}</span><span class="ax-ayuda" style="display:block;white-space:normal">${ayuda}</span></div>${cuerpo}</div>`;
    const dispositivo = (clave: string) => {
      const sv = SERVICIOS()[clave];
      const usuario = perfiles.credencialDe(sv.usuario, id), token = perfiles.credencialDe(sv.token, id);
      const pendiente = codigos.get(`${clave}:${id}`);
      const vigente = pendiente && pendiente.vence > Date.now() ? pendiente : null;
      return !sv.disponible() ? html`<span class="ax-ayuda">${tr("Falta la aplicación de")} ${sv.nombre} ${tr("en el servidor.")}</span>`
        : token ? html`<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span>${tr("Conectado como")} <b>${usuario || tr("tu cuenta")}</b></span>
<form method="post" action="${base}/${clave}/desconectar" data-confirmar="${tr("¿Desconectar {0} de {1}?", sv.nombre, p.nombre)}">${boton(tr("Desconectar"), { chico: true, tipo: 'submit' })}</form></div>`
        : vigente ? html`<div style="display:flex;flex-direction:column;gap:8px"><span>${tr("1. Abre")} <a href="${vigente.url}" target="_blank" rel="noopener">${vigente.url.replace(/^https?:\/\//, '').replace(/[?#].*$/, '')}</a> ${tr("en el celular o la tele.")}</span>
<span>${tr("2. Si te lo pide, escribe este código:")}</span><span style="font-family:var(--mono,monospace);font-size:28px;letter-spacing:4px;font-weight:600">${vigente.codigo}</span>
<span class="ax-ayuda" data-sondear="${base}/${clave}/estado" data-cada="${vigente.cada}">${tr("Esperando autorización…")}</span></div>`
        : html`<form method="post" action="${base}/${clave}/conectar">${boton(tr("Conectar {0}", sv.nombre), { chico: true, tipo: 'submit', variante: 'principal' })}</form>`;
    };
    const mdb = html`${mPropia ? html`<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span>${tr("Llave propia")}${mUsuario ? html` de <b>${mUsuario}</b>` : ''}</span>
<form method="post" action="${base}/mdblist/quitar" data-confirmar="${tr("¿Quitar la llave de MDBList de {0}? Volverá a usar la general.", p.nombre)}">${boton(tr("Quitar"), { chico: true, tipo: 'submit' })}</form></div>`
      : html`<form method="post" action="${base}/mdblist" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end"><div style="flex:1;min-width:200px">${campoTexto({ nombre: 'llave', etiqueta: tr("Llave de MDBList"), tipo: 'password', requerido: true, auto: 'off', ayuda: tr("En mdblist.com → Preferences → API key. Sin llave propia usa la general.") })}</div>${boton(tr("Guardar"), { chico: true, tipo: 'submit' })}</form>`}`;
    const conectado = (nombre: string, usuario: string | null | undefined, accion: string) => html`<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span>${tr("Conectado como")} <b>${usuario || tr("tu cuenta")}</b></span>
<form method="post" action="${base}/${accion}" data-confirmar="${tr("¿Desconectar {0} de {1}?", nombre, p.nombre)}">${boton(tr("Desconectar"), { chico: true, tipo: 'submit' })}</form></div>`;
    const anilist = !anilistDisponible() ? html`<span class="ax-ayuda">${tr("Falta la aplicación de AniList en el servidor.")}</span>`
      : perfiles.credencialDe('anilist-token', id) ? conectado('AniList', perfiles.credencialDe('anilist-usuario', id), 'anilist/quitar')
      : html`<div style="display:flex;flex-direction:column;gap:10px"><span>1. ${boton(tr("Abrir AniList"), { chico: true, href: anilistUrl(), variante: 'principal', atributos: { target: '_blank', rel: 'noopener' } })} ${tr("y toca")} <b>Authorize</b>.</span>
<span>${tr("2. AniList te muestra un texto largo: cópialo y pégalo aquí.")}</span>
<form method="post" action="${base}/anilist" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end"><div style="flex:1;min-width:200px">${campoTexto({ nombre: 'codigo', etiqueta: tr("Código de AniList"), tipo: 'password', requerido: true, auto: 'off' })}</div>${boton(tr("Conectar"), { chico: true, tipo: 'submit' })}</form></div>`;
    const mal = !malDisponible() ? html`<span class="ax-ayuda">${tr("Falta la aplicación de MyAnimeList en el servidor.")}</span>`
      : perfiles.credencialDe('mal-token', id) ? conectado('MyAnimeList', perfiles.credencialDe('mal-usuario', id), 'mal/quitar')
      : html`<div>${boton(tr("Conectar MyAnimeList"), { chico: true, href: `${base}/mal/conectar`, variante: 'principal' })}<span class="ax-ayuda" style="display:block;margin-top:6px">${tr("Se abre MyAnimeList para autorizar la conexión.")}</span></div>`;
    return marco(tr("Cuentas · {0}", p.nombre), 'perfiles', html`<section class="ax-seccion" style="max-width:720px">
<h1 class="ax-titulo">${tr("Cuentas")}</h1><p class="ax-sub">${tr("Las cuentas personales de")} ${p.nombre}. ${tr("No se heredan. Necesarias para los catálogos personales.")}</p>
${msg ?? ''}
${Object.keys(SERVICIOS()).map((k) => bloque(SERVICIOS()[k].nombre, SERVICIOS()[k].ayuda, dispositivo(k)))}
${bloque('MDBList', tr("Recomendado de MDBList y sus listas personales (1000 consultas al día por cuenta)."), mdb)}
${bloque('AniList', tr("Su lista de anime de AniList."), anilist)}
${bloque('MyAnimeList', tr("Su lista de anime de MyAnimeList."), mal)}
<div style="margin-top:8px">${boton(tr("Volver al perfil"), { chico: true, href: `/panel/perfiles?id=${encodeURIComponent(id)}` })}</div></section>`);
  };
  app.get<{ Params: { id: string } }>('/panel/perfiles/:id/cuentas', async (req, rep) => {
    const h = pantallaCuentasPerfil(req.params.id); return h ? responder(rep, h) : rep.redirect('/panel/perfiles', 303);
  });
  app.post<{ Params: { id: string; sv: string } }>('/panel/perfiles/:id/cuentas/:sv/conectar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id), sv = SERVICIOS()[req.params.sv]; if (!p || !sv || !puedeVer(p.id)) return rep.redirect('/panel/perfiles', 303);
    try { codigos.set(`${req.params.sv}:${p.id}`, await sv.pedir()); return responder(rep, pantallaCuentasPerfil(p.id)!); }
    catch (e: any) { return responder(rep, pantallaCuentasPerfil(p.id, aviso(tr("No se pudo pedir el código a {0} ({1}).", sv.nombre, e?.message ?? 'error'), true))!); }
  });
  app.get<{ Params: { id: string; sv: string } }>('/panel/perfiles/:id/cuentas/:sv/estado', async (req, rep) => {
    const p = perfiles.obtener(req.params.id), sv = SERVICIOS()[req.params.sv]; if (!p || !sv || !puedeVer(p.id)) return rep.code(404).send({ fin: true });
    const k = `${req.params.sv}:${p.id}`, c = codigos.get(k);
    if (!c) return { listo: !!perfiles.credencialDe(sv.token, p.id) };
    if (c.vence < Date.now()) { codigos.delete(k); return { fin: true, mensaje: tr("El código venció. Recarga la página y pide otro.") }; }
    const r = await sv.sondear(p.id, c.deviceCode).catch(() => ({ estado: 'error' as const }));
    if (r.estado === 'listo') {
      codigos.delete(k);
      perfiles.guardarCredencial(sv.token, r.tokenId, p.id);
      if (r.usuario) perfiles.guardarCredencial(sv.usuario, r.usuario, p.id);
      cambio_(p.nombre, tr("Conectó su cuenta de {0}", sv.nombre), p.id);
      return { listo: true };
    }
    if (r.estado === 'rechazado') { codigos.delete(k); return { fin: true, mensaje: tr("Se rechazó en {0}. Recarga la página para intentarlo de nuevo.", sv.nombre) }; }
    if (r.estado === 'vencido') { codigos.delete(k); return { fin: true, mensaje: tr("El código venció. Recarga la página y pide otro.") }; }
    return { lento: r.estado === 'lento', mensaje: tr("Esperando autorización…") };
  });
  app.post<{ Params: { id: string; sv: string } }>('/panel/perfiles/:id/cuentas/:sv/desconectar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id), sv = SERVICIOS()[req.params.sv]; if (!p || !sv || !puedeVer(p.id)) return rep.redirect('/panel/perfiles', 303);
    const t = perfiles.credencialDe(sv.token, p.id);
    if (t) await sv.desconectar(t).catch(() => {});
    perfiles.quitarCredencial(sv.token, p.id); perfiles.quitarCredencial(sv.usuario, p.id);
    cambio_(p.nombre, tr("Desconectó su cuenta de {0}", sv.nombre), p.id);
    return responder(rep, pantallaCuentasPerfil(p.id, aviso(tr("{0} desconectado.", sv.nombre)))!);
  });
  // AniList: se pega el código que muestra su página.
  app.post<{ Params: { id: string }; Body: { codigo?: string } }>('/panel/perfiles/:id/cuentas/anilist', async (req, rep) => {
    const p = perfiles.obtener(req.params.id); if (!p || !puedeVer(p.id)) return rep.redirect('/panel/perfiles', 303);
    const codigo = String(req.body?.codigo ?? '').trim();
    const r = /^[A-Za-z0-9._-]{20,4000}$/.test(codigo) ? await anilistGuardar(p.id, codigo).catch(() => null) : null;
    if (!r) return responder(rep, pantallaCuentasPerfil(p.id, aviso(tr("AniList no aceptó ese código. Vuelve a abrir AniList y copia el texto completo."), true))!, 400);
    perfiles.guardarCredencial('anilist-token', r.tokenId, p.id); perfiles.guardarCredencial('anilist-usuario', r.usuario, p.id);
    cambio_(p.nombre, tr("Conectó su cuenta de AniList"), p.id);
    return responder(rep, pantallaCuentasPerfil(p.id, aviso(tr("AniList conectado como {0}.", r.usuario)))!);
  });
  // MyAnimeList: ida a MAL y vuelta a /panel/cuentas/mal (dirección registrada en su aplicación).
  const estadosMal = new Map<string, { perfil: string; verifier: string; vence: number }>();
  app.get<{ Params: { id: string } }>('/panel/perfiles/:id/cuentas/mal/conectar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id); if (!p || !puedeVer(p.id) || !malDisponible()) return rep.redirect('/panel/perfiles', 303);
    for (const [k, v] of estadosMal) if (v.vence < Date.now()) estadosMal.delete(k);
    const state = randomBytes(18).toString('base64url');
    const { url, verifier } = malIniciar(state);
    estadosMal.set(state, { perfil: p.id, verifier, vence: Date.now() + 15 * 60e3 });
    return rep.redirect(url, 303);
  });
  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/panel/cuentas/mal', async (req, rep) => {
    const e = estadosMal.get(String(req.query.state ?? '')); if (e) estadosMal.delete(String(req.query.state));
    if (!e || e.vence < Date.now() || !puedeVer(e.perfil)) return rep.redirect('/panel/perfiles', 303);
    const p = perfiles.obtener(e.perfil)!;
    const r = req.query.code && !req.query.error ? await malTerminar(p.id, String(req.query.code), e.verifier).catch(() => null) : null;
    if (!r) return responder(rep, pantallaCuentasPerfil(p.id, aviso(req.query.error ? tr("Se canceló en MyAnimeList.") : tr("MyAnimeList no completó la conexión. Inténtalo de nuevo."), true))!);
    perfiles.guardarCredencial('mal-token', r.tokenId, p.id); if (r.usuario) perfiles.guardarCredencial('mal-usuario', r.usuario, p.id);
    cambio_(p.nombre, tr("Conectó su cuenta de MyAnimeList"), p.id);
    return rep.redirect(`/panel/perfiles/${encodeURIComponent(p.id)}/cuentas`, 303);
  });
  for (const [sv, nombre] of [['anilist', 'AniList'], ['mal', 'MyAnimeList']] as const) {
    app.post<{ Params: { id: string } }>(`/panel/perfiles/:id/cuentas/${sv}/quitar`, async (req, rep) => {
      const p = perfiles.obtener(req.params.id); if (!p || !puedeVer(p.id)) return rep.redirect('/panel/perfiles', 303);
      const t = perfiles.credencialDe(`${sv}-token`, p.id); if (t) await olvidarToken(t);
      perfiles.quitarCredencial(`${sv}-token`, p.id); perfiles.quitarCredencial(`${sv}-usuario`, p.id);
      cambio_(p.nombre, tr("Desconectó su cuenta de {0}", nombre), p.id);
      return responder(rep, pantallaCuentasPerfil(p.id, aviso(tr("{0} desconectado.", nombre)))!);
    });
  }
  app.post<{ Params: { id: string }; Body: { llave?: string } }>('/panel/perfiles/:id/cuentas/mdblist', async (req, rep) => {
    const p = perfiles.obtener(req.params.id); if (!p || !puedeVer(p.id)) return rep.redirect('/panel/perfiles', 303);
    const llave = String(req.body?.llave ?? '').trim();
    if (!/^[A-Za-z0-9]{10,64}$/.test(llave)) return responder(rep, pantallaCuentasPerfil(p.id, aviso(tr("Esa no parece una llave de MDBList."), true))!);
    const usuario = await mdblistUsuario(llave);
    if (!usuario) return responder(rep, pantallaCuentasPerfil(p.id, aviso(tr("MDBList no aceptó esa llave."), true))!);
    perfiles.guardarCredencial('mdblist', llave, p.id); perfiles.guardarCredencial('mdblist-usuario', usuario, p.id);
    cambio_(p.nombre, tr("Puso su llave de MDBList"), p.id);
    return responder(rep, pantallaCuentasPerfil(p.id, aviso(tr("Llave de MDBList guardada.")))!);
  });
  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/cuentas/mdblist/quitar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id); if (!p || !puedeVer(p.id)) return rep.redirect('/panel/perfiles', 303);
    perfiles.quitarCredencial('mdblist', p.id); perfiles.quitarCredencial('mdblist-usuario', p.id);
    cambio_(p.nombre, tr("Quitó su llave de MDBList"), p.id);
    return responder(rep, pantallaCuentasPerfil(p.id, aviso(tr("Quitada. Usa la llave general.")))!);
  });

  app.get<{ Params: { id: string } }>('/panel/perfiles/:id/posteres', async (req, rep) => {
    const h = pantallaPosteres(req.params.id); return h ? responder(rep, h) : rep.redirect('/panel/perfiles', 303);
  });
  app.post<{ Params: { id: string }; Body: Record<string, string> }>('/panel/perfiles/:id/posteres', async (req, rep) => {
    const p = perfiles.obtener(req.params.id); if (!p) return rep.redirect('/panel/perfiles', 303);
    const arte = aplicarArte(perfiles.efectivo(p.id)!.efectivas.arte || PLANTILLA_BASE, req.body ?? {});
    perfiles.actualizar(p.id, { preferencias: { arte } });
    cambio_(p.nombre, tr("Cambió el diseño de los pósters"), p.id);
    return responder(rep, pantallaPosteres(p.id, aviso(tr("Guardado. Nuvio guarda pósters un rato: los cambios se ven al refrescar o en unas horas.")))!);
  });
  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/posteres/originales', async (req, rep) => {
    const p = perfiles.obtener(req.params.id); if (!p) return rep.redirect('/panel/perfiles', 303);
    perfiles.actualizar(p.id, { preferencias: { arte: '' } }); cambio_(p.nombre, tr("Pasó a pósters originales"), p.id);
    return rep.redirect(`/panel/perfiles/${encodeURIComponent(p.id)}/posteres`, 303);
  });
  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/posteres/heredar', async (req, rep) => {
    const p = perfiles.obtener(req.params.id); if (!p) return rep.redirect('/panel/perfiles', 303);
    perfiles.actualizar(p.id, { preferencias: { arte: null } }); cambio_(p.nombre, tr("Usa los pósters del perfil base"), p.id);
    return rep.redirect(`/panel/perfiles/${encodeURIComponent(p.id)}/posteres`, 303);
  });
  // GET: el diseño guardado. POST: el del formulario, sin guardarlo (muestra al ir cambiando).
  app.route<{ Params: { id: string; type: string; tmdb: string; imdb: string }; Body?: Record<string, string> }>({ method: ['GET', 'POST'], url: '/panel/perfiles/:id/posteres/vista/:type/:tmdb/:imdb.jpg', handler: async (req, rep) => {
    const { id, type, tmdb, imdb } = req.params;
    if (!o.vistaPoster || !perfiles.obtener(id) || (type !== 'movie' && type !== 'series') || !/^\d+$/.test(tmdb)) return rep.code(404).send();
    const arte = req.method === 'POST' ? aplicarArte(perfiles.efectivo(id)!.efectivas.arte || PLANTILLA_BASE, req.body ?? {}) : undefined;
    const r = await o.vistaPoster(id, { type, tmdbId: tmdb, imdbId: imdb }, arte).catch(() => null);
    if (!r || !r.ok) return rep.code(502).send();
    return rep.header('content-type', r.headers.get('content-type') || 'image/jpeg').header('cache-control', 'no-store').send(Buffer.from(await r.arrayBuffer()));
  } });

  // ── Nuvio (cuenta de Nuvio por cuenta de AIONexus) ───────────────────────
  // La sesión se guarda cifrada como credencial `nuvio-sesion` del ámbito `cuenta:<id>`; la contraseña nunca.
  const ambitoCuenta = (cuentaId: string) => `cuenta:${cuentaId}`;
  const sesionNuvio = (cuentaId: string): SesionNuvio | null => { const v = perfiles.credencialDe('nuvio-sesion', ambitoCuenta(cuentaId)); return v ? JSON.parse(v) : null; };
  const clienteNuvio = (cuentaId: string | null) => cuentaId && sesionNuvio(cuentaId)
    ? new ClienteNuvio(cuentaId, () => sesionNuvio(cuentaId), (x) => perfiles.guardarCredencial('nuvio-sesion', JSON.stringify(x), ambitoCuenta(cuentaId))) : null;
  const cacheNuvio = new Map<string, { t: number; lista: PerfilNuvio[] }>();
  /** Perfiles de Nuvio de una cuenta (caché 2 min); null si no está conectada o falla. */
  const perfilesNuvio = async (cuentaId: string | null, fresco = false): Promise<PerfilNuvio[] | null> => {
    const c = clienteNuvio(cuentaId);
    if (!c || !cuentaId) return null;
    const h = cacheNuvio.get(cuentaId);
    if (!fresco && h && Date.now() - h.t < 120e3) return h.lista;
    try { const lista = await c.perfiles(); cacheNuvio.set(cuentaId, { t: Date.now(), lista }); return lista; }
    catch (e: any) { app.log.warn({ err: e?.message }, 'nuvio: perfiles'); return h?.lista ?? null; }
  };
  /** Los perfiles vinculados usan el nombre que tienen en Nuvio. */
  const sincronizarNombres = async () => {
    const c = yo();
    if (!c) return;
    const lista = await Promise.race([perfilesNuvio(c.id), new Promise<null>((ok) => setTimeout(() => ok(null), 4000))]);
    if (!lista) return;
    for (const p of perfiles.listar(c.id)) {
      const i = perfiles.nuvioDe(p.id), n = lista.find((x) => x.indice === i);
      if (n && n.nombre.trim() && n.nombre.trim() !== p.nombre) { cambio(tr("Renombró el perfil «{0}» → «{1}» (nombre de Nuvio)", p.nombre, n.nombre.trim()), p.id); perfiles.actualizar(p.id, { nombre: n.nombre.trim() }); }
    }
  };

  app.post<{ Body: { correo?: string; clave?: string } }>('/panel/ajustes/nuvio/conectar', async (req, rep) => {
    const c = yo()!;
    let s: SesionNuvio;
    try { s = await entrarNuvio(req.body?.correo ?? '', req.body?.clave ?? ''); }
    catch (e: any) { return responder(rep, pantallaAjustes(aviso(tr(String(e?.message ?? e)), true), sesionValida(req)?.id), 400); }
    perfiles.guardarCredencial('nuvio-sesion', JSON.stringify(s), ambitoCuenta(c.id));
    cacheNuvio.delete(c.id);
    const lista = await perfilesNuvio(c.id, true);
    const sinVincular = perfiles.listar(c.id).filter((p) => perfiles.nuvioDe(p.id) == null);
    const pares = lista ? emparejar(sinVincular, lista) : new Map<string, number>();
    for (const [id, i] of pares) perfiles.vincularNuvio(id, i);
    cambio(tr("Conectó la cuenta de Nuvio ({0} perfiles; vinculó {1})", lista?.length ?? 0, pares.size));
    await sincronizarNombres();
    return responder(rep, pantallaAjustes(aviso(tr("Cuenta de Nuvio conectada: {0} perfiles. {1}", lista?.length ?? 0, pares.size ? tr("Vinculé {0} y les puse su nombre de Nuvio.", pares.size) : tr("Vincula cada perfil desde Perfiles."))), sesionValida(req)?.id));
  });
  app.post('/panel/ajustes/nuvio/desconectar', async (req, rep) => {
    const c = yo()!;
    perfiles.quitarCredencial('nuvio-sesion', ambitoCuenta(c.id));
    cacheNuvio.delete(c.id);
    cambio(tr("Desconectó la cuenta de Nuvio"));
    return rep.redirect('/panel/ajustes', 303);
  });
  app.post<{ Params: { id: string }; Body: { indice?: string } }>('/panel/perfiles/:id/nuvio/vincular', async (req, rep) => {
    const p = perfiles.obtener(req.params.id);
    if (!p) return rep.redirect('/panel/perfiles', 303);
    const i = req.body?.indice ? Number(req.body.indice) : null;
    perfiles.vincularNuvio(p.id, Number.isInteger(i) ? i : null);
    cambio_(p.nombre, i == null ? tr("Desvinculó el perfil de Nuvio") : `Vinculó el perfil con Nuvio`, p.id);
    await sincronizarNombres();
    return rep.redirect(`/panel/perfiles?id=${encodeURIComponent(p.id)}`, 303);
  });

  // Secciones del bloque de ajustes de Nuvio (claves de `features`, ver ProfileSettingsSync.kt de NuvioMobile).
  const SECCIONES_NUVIO = porIdioma((): { id: string; titulo: string; ayuda: string; claves: string[] }[] => ([
    { id: 'reproductor', titulo: tr("Reproductor"), ayuda: tr("Subtítulos, audio y cómo se reproduce"), claves: ['player_settings'] },
    { id: 'apariencia', titulo: tr("Apariencia"), ayuda: tr("Tema y barra de navegación"), claves: ['theme_settings'] },
    { id: 'tarjetas', titulo: tr("Tarjetas"), ayuda: tr("Estilo de pósters y profundidad"), claves: ['poster_card_style_settings_payload', 'card_depth_style_settings_payload'] },
    { id: 'posters', titulo: tr("Pósters propios"), ayuda: tr("Patrón de pósters y en qué pantallas se usa"), claves: ['custom_poster_url_pattern', 'custom_poster_enabled_screens'] },
    { id: 'ficha', titulo: tr("Pantalla de ficha"), ayuda: tr("Qué se ve al abrir un título"), claves: ['meta_screen_settings_payload'] },
    { id: 'continuar', titulo: tr("Continuar viendo"), ayuda: tr("Fila de títulos en curso"), claves: ['continue_watching_settings_payload'] },
    { id: 'insignias', titulo: tr("Insignias de streams"), ayuda: tr("Insignias configuradas en Nuvio"), claves: ['stream_badge_settings'] },
    { id: 'colecciones', titulo: tr("Colecciones"), ayuda: tr("Colecciones en el celular"), claves: ['collection_mobile_settings_payload'] },
    { id: 'avisos', titulo: tr("Avisos"), ayuda: tr("Avisos de episodios nuevos"), claves: ['notifications_settings'] },
    { id: 'tmdb', titulo: 'TMDB', ayuda: tr("Sin llaves"), claves: ['tmdb_settings'] },
    { id: 'mdblist', titulo: 'MDBList', ayuda: tr("Sin llaves"), claves: ['mdblist_settings'] },
    { id: 'trakt', titulo: 'Trakt', ayuda: tr("Sin cuenta"), claves: ['trakt_settings_payload', 'trakt_comments_settings'] },
    { id: 'debrid', titulo: 'Debrid', ayuda: tr("Sin llaves"), claves: ['debrid_settings'] },
  ]));
  const TIPOS_NUVIO = new Set(['string', 'boolean', 'int', 'float', 'string_set']);
  const tipado = (v: unknown): v is { type: string; value: unknown } =>
    !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 2 && 'value' in v && TIPOS_NUVIO.has((v as any).type);
  /** Algunos valores llegan como texto JSON («…_payload»): se editan como objeto y se guardan igual. */
  const comoObjeto = (v: unknown): { obj: Record<string, unknown> | null; texto: boolean } => {
    if (v && typeof v === 'object' && !Array.isArray(v)) return { obj: v as Record<string, unknown>, texto: false };
    if (typeof v === 'string' && v.trim().startsWith('{')) { try { return { obj: JSON.parse(v), texto: true }; } catch { /* texto normal */ } }
    return { obj: null, texto: false };
  };
  const etiqueta = (k: string) => ETIQUETAS_NUVIO[k] ?? k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (x) => x.toUpperCase());
  /** Campo de formulario según el tipo del valor actual. Nombre: c|<clave>|<subclave>. */
  const campoNuvio = (nombre: string, k: string, v: unknown): ReturnType<typeof html> | '' => {
    if (esSecretoNuvio(k)) return '';
    // Nuvio guarda cada preferencia envuelta con su tipo: {"type":"boolean","value":true}.
    if (tipado(v)) {
      const t = v.type, val = v.value;
      if (t === 'string' && OPCIONES_NUVIO[k]) {
        const ops = OPCIONES_NUVIO[k].some(([o]) => o === val) ? OPCIONES_NUVIO[k] : [[String(val), String(val)] as [string, string], ...OPCIONES_NUVIO[k]];
        const id = 'n-' + nombre.replace(/[^a-zA-Z0-9]/g, '-');
        return html`<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;min-height:44px;border-bottom:1px solid var(--linea-suave);padding:6px 0"><label for="${id}" style="flex:1;min-width:150px;color:var(--tinta-2)">${etiqueta(k)}</label><select id="${id}" class="ax-entrada" name="${nombre}" style="flex:2;min-width:180px">${ops.map(([o, n]) => html`<option value="${o}"${o === val ? html` selected` : ''}>${n}</option>`)}</select></div>`;
      }
      if (t === 'string_set') return campoNuvio(nombre, k, Array.isArray(val) ? val.join(', ') : '');
      return campoNuvio(nombre, k, val);
    }
    const id = 'n-' + nombre.replace(/[^a-zA-Z0-9]/g, '-');
    const lbl = html`<label for="${id}" style="flex:1;min-width:150px;color:var(--tinta-2)">${etiqueta(k)}</label>`;
    const caja = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;min-height:44px;border-bottom:1px solid var(--linea-suave);padding:6px 0';
    if (typeof v === 'boolean') return html`<div style="${caja}">${lbl}<input type="hidden" name="${nombre}" value="0"><input id="${id}" type="checkbox" name="${nombre}" value="1"${v ? html` checked` : ''} style="width:20px;height:20px;margin:0;accent-color:var(--tinta)"></div>`;
    if (typeof v === 'number') return html`<div style="${caja}">${lbl}<input id="${id}" class="ax-entrada" type="number" step="any" name="${nombre}" value="${String(v)}" style="width:120px"></div>`;
    if (v == null || typeof v === 'string') return html`<div style="${caja}">${lbl}<input id="${id}" class="ax-entrada" name="${nombre}" value="${v ?? ''}" style="flex:2;min-width:180px"></div>`;
    return html`<div style="${caja}">${lbl}<textarea id="${id}" class="ax-entrada" name="${nombre}" rows="3" spellcheck="false" style="flex:2;min-width:180px;font:12px var(--mono);height:auto;padding-top:8px">${JSON.stringify(v)}</textarea></div>`;
  };
  const leerCampo = (viejo: unknown, crudo: string | undefined): unknown => {
    if (crudo === undefined) return viejo;
    if (tipado(viejo)) {
      const t = viejo.type;
      if (t === 'string_set') return { type: t, value: crudo.split(',').map((x) => x.trim()).filter(Boolean) };
      if (t === 'int' || t === 'float') { const n = Number(crudo); if (!Number.isFinite(n)) throw new Error(tr("Un número no es válido.")); return { type: t, value: t === 'int' ? Math.round(n) : n }; }
      return { type: t, value: leerCampo(viejo.value, crudo) };
    }
    if (typeof viejo === 'boolean') return crudo === '1';
    if (typeof viejo === 'number') { const n = Number(crudo); if (!Number.isFinite(n)) throw new Error(tr("Un número no es válido.")); return n; }
    if (viejo == null) return crudo === '' ? viejo : crudo;
    if (typeof viejo === 'string') return crudo;
    try { return JSON.parse(crudo); } catch { throw new Error(tr("Un valor avanzado no es JSON válido.")); }
  };
  /** Aplica el formulario de una sección sobre `features` (devuelve copia). */
  const aplicarSeccion = (features: Record<string, unknown>, sec: ReturnType<typeof SECCIONES_NUVIO>[number], cuerpo: Record<string, string>) => {
    const out = { ...features };
    for (const clave of sec.claves) {
      if (!(clave in features)) continue;
      const { obj, texto } = comoObjeto(features[clave]);
      if (obj) {
        const nuevo: Record<string, unknown> = { ...obj };
        for (const [k, v] of Object.entries(obj)) nuevo[k] = leerCampo(v, cuerpo[`c|${clave}|${k}`]);
        out[clave] = texto ? JSON.stringify(nuevo) : nuevo;
      } else out[clave] = leerCampo(features[clave], cuerpo[`c|${clave}`]);
    }
    return out;
  };

  /** Contexto de la página de Nuvio de un perfil: cliente de su cuenta, su índice y los perfiles de Nuvio. */
  const ctxNuvio = async (perfilId: string) => {
    const p = perfiles.obtener(perfilId), cuentaId = p ? perfiles.cuentaDe(p.id) : null, indice = p ? perfiles.nuvioDe(p.id) : null;
    const cliente = clienteNuvio(cuentaId);
    if (!p || !cuentaId || indice == null || !cliente) return null;
    return { p, cuentaId, indice, cliente, lista: (await perfilesNuvio(cuentaId)) ?? [] };
  };
  const pantallaNuvio = async (perfilId: string, msg?: Html) => {
    const x = await ctxNuvio(perfilId);
    if (!x) return null;
    const base = `/panel/perfiles/${encodeURIComponent(x.p.id)}/nuvio`;
    let datos: Awaited<ReturnType<ClienteNuvio['ajustes']>>;
    try { datos = await x.cliente.ajustes(x.indice); }
    catch (e: any) { return marco(tr("Nuvio · {0}", x.p.nombre), 'perfiles', html`<section class="ax-seccion"><h1 class="ax-titulo">${tr("Ajustes de Nuvio")}</h1>${aviso(tr("No se pudo leer Nuvio: {0}", e?.message ?? e), true)}</section>`); }
    const features = (datos.bloque?.features ?? {}) as Record<string, unknown>;
    const otros = x.lista.filter((n) => n.indice !== x.indice);
    let addonsN: AddonNuvio[] | null = null, errAddons = '';
    try { addonsN = await x.cliente.addons(x.indice); } catch (e: any) { errAddons = tr(String(e?.message ?? e)); }
    const propioN = x.lista.find((n) => n.indice === x.indice);
    const reemplazables = (addonsN ?? []).filter((a) => REEMPLAZA_AIONEXUS.test(`${a.nombre} ${a.url}`));
    const yaTiene = (addonsN ?? []).some((a) => esAIONexus(a.url));
    const seccionAddons = html`<div style="margin:0 0 22px;padding:14px 0;border-bottom:1px solid var(--linea)">
<h2 style="margin:0 0 6px;font-size:14px;font-weight:600">${tr("Addons en Nuvio")}</h2>
${propioN?.addonsDelPrincipal ? html`<p class="ax-ayuda">${tr("Este perfil usa los addons del perfil principal. Los cambios no se verán mientras esa opción siga activa en Nuvio.")}</p>` : ''}
${errAddons ? aviso(tr("No se pudieron leer: {0}", errAddons), true) : (addonsN ?? []).length ? html`<ol style="margin:6px 0 12px;padding-left:22px;display:flex;flex-direction:column;gap:4px">${(addonsN ?? []).map((a) => html`<li><span style="color:var(--tinta)">${a.nombre || tr("Sin nombre")}</span>${a.activo ? '' : html` <span class="ax-ayuda">(apagado)</span>`}${esAIONexus(a.url) ? html` <span class="ax-ayuda">· AIONexus</span>` : REEMPLAZA_AIONEXUS.test(`${a.nombre} ${a.url}`) ? html` <span class="ax-ayuda">${tr("· se reemplaza")}</span>` : ''}</li>`)}</ol>` : html`<p class="ax-vacio">${tr("Sin addons.")}</p>`}
${addonsN && (!yaTiene || reemplazables.length) ? html`<form method="post" action="${base}/addons/aionexus" data-confirmar="${tr("¿Poner AIONexus en este perfil de Nuvio{0}? Se guarda una copia para deshacer.", reemplazables.length ? tr(" y quitar {0}", reemplazables.map((a) => a.nombre || 'addon').join(', ')) : '')}" style="display:grid">${boton(reemplazables.length ? tr("Reemplazar por AIONexus") : tr("Agregar AIONexus"), { variante: 'principal', tipo: 'submit' })}</form>
<p class="ax-ayuda" style="margin-top:8px">${tr("Reemplaza AIOStreams, AIOProxy y AIOMetadata; los demás addons no cambian. Se aplica al abrir Nuvio o cambiar de perfil.")}</p>` : ''}
</div>`;
    const copia = o.copiasNuvio.ultima(x.cuentaId, x.indice);
    const secciones = SECCIONES_NUVIO().filter((sec) => sec.claves.some((k) => k in features)).map((sec) => {
      const campos = sec.claves.filter((k) => k in features).flatMap((clave) => {
        const { obj } = comoObjeto(features[clave]);
        // Primero los que tienen nombre en español; sin las llaves.
        return obj ? Object.entries(obj).sort(([a], [b]) => Number(!(b in ETIQUETAS_NUVIO)) - Number(!(a in ETIQUETAS_NUVIO)) || etiqueta(a).localeCompare(etiqueta(b), 'es'))
          .map(([k, v]) => campoNuvio(`c|${clave}|${k}`, k, v)) : [campoNuvio(`c|${clave}`, clave, features[clave])];
      }).filter((c) => c !== '');
      return html`<details class="ax-nuvio" style="border-bottom:1px solid var(--linea);padding:4px 0"><summary style="cursor:pointer;min-height:52px;display:flex;flex-direction:column;justify-content:center"><span style="color:var(--tinta);font-weight:500">${sec.titulo}</span><span class="ax-ayuda">${sec.ayuda}</span></summary>
<form method="post" action="${base}/guardar" style="display:flex;flex-direction:column;gap:0;margin:6px 0 14px"><input type="hidden" name="seccion" value="${sec.id}">
${campos.length ? campos : html`<p class="ax-ayuda">${tr("Sin valores en esta sección.")}</p>`}
<div style="margin-top:12px;display:grid">${boton(tr("Guardar en Nuvio"), { variante: 'principal', tipo: 'submit' })}</div></form>
${otros.length ? html`<form method="post" action="${base}/copiar" style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px" data-confirmar="${tr("¿Copiar «{0}» a ese perfil de Nuvio? Se guarda una copia para deshacer.", sec.titulo)}"><input type="hidden" name="seccion" value="${sec.id}">
<select class="ax-entrada" name="destino" aria-label="${tr("Copiar a")}" style="flex:1;min-width:150px">${otros.map((n) => html`<option value="${n.indice}">${tr("Copiar a")} ${n.nombre}</option>`)}</select>${boton(tr("Copiar"), { tipo: 'submit' })}</form>` : ''}</details>`;
    });
    const nombreN = x.lista.find((n) => n.indice === x.indice)?.nombre ?? x.p.nombre;
    const contenido = html`<section class="ax-seccion" style="max-width:820px">
<h1 class="ax-titulo">${tr("Ajustes de Nuvio")}</h1><p class="ax-sub">${tr("Perfil «")}${nombreN}${tr("» de Nuvio (celular): sus addons y sus ajustes. Nuvio los aplica al abrir la app o cambiar de perfil.")}</p>${msg ?? ''}
${seccionAddons}
${copia ? html`<form method="post" action="${base}/deshacer" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:0 0 16px" data-confirmar="${tr("¿Deshacer «{0}»?", copia.que)}"><span class="ax-ayuda" style="flex:1">${tr("Último cambio:")} ${copia.que} · ${fecha(copia.t)} ${horaCorta(copia.t)}</span>${boton(tr("Deshacer"), { tipo: 'submit' })}</form>` : ''}
${datos.bloque ? secciones : html`<p class="ax-vacio">${tr("Este perfil todavía no ha subido sus ajustes a Nuvio. Ábrelo una vez en la app de Nuvio del celular y vuelve aquí.")}</p>`}
${datos.actualizado ? html`<p class="ax-ayuda" style="margin-top:14px">${tr("Nuvio los guardó por última vez el")} ${fecha(Date.parse(datos.actualizado))} ${horaCorta(Date.parse(datos.actualizado))}.</p>` : ''}
</section>`;
    return marco(tr("Nuvio · {0}", x.p.nombre), 'perfiles', contenido, { elegido: x.p.id, accion: boton(tr("Volver al perfil"), { href: `/panel/perfiles?id=${encodeURIComponent(x.p.id)}` }) });
  };
  app.get<{ Params: { id: string } }>('/panel/perfiles/:id/nuvio', async (req, rep) => {
    const h = await pantallaNuvio(req.params.id);
    return h ? responder(rep, h) : rep.redirect(`/panel/perfiles?id=${encodeURIComponent(req.params.id)}`, 303);
  });
  /** Lee el bloque fresco de un perfil, guarda copia, aplica `cambiar` y lo sube. */
  const escribirNuvio = async (x: NonNullable<Awaited<ReturnType<typeof ctxNuvio>>>, indice: number, que: string, cambiar: (f: Record<string, unknown>) => Record<string, unknown>) => {
    const { bloque } = await x.cliente.ajustes(indice);
    if (!bloque) throw new Error(tr("Ese perfil todavía no ha subido sus ajustes a Nuvio."));
    o.copiasNuvio.guardar(x.cuentaId, indice, que, bloque);
    const nuevo: BloqueAjustes = { ...bloque, features: cambiar({ ...(bloque.features ?? {}) }) };
    await x.cliente.guardarAjustes(indice, nuevo);
  };
  app.post<{ Params: { id: string }; Body: Record<string, string> }>('/panel/perfiles/:id/nuvio/guardar', async (req, rep) => {
    const x = await ctxNuvio(req.params.id), sec = SECCIONES_NUVIO().find((s) => s.id === req.body?.seccion);
    if (!x || !sec) return rep.redirect('/panel/perfiles', 303);
    try { await escribirNuvio(x, x.indice, tr("Cambió {0}", sec.titulo), (f) => aplicarSeccion(f, sec, req.body)); }
    catch (e: any) { return responder(rep, (await pantallaNuvio(x.p.id, aviso(tr(String(e?.message ?? e)), true)))!, 400); }
    cambio_(x.p.nombre, tr("Cambió «{0}» en Nuvio", sec.titulo), x.p.id);
    return responder(rep, (await pantallaNuvio(x.p.id, aviso(tr("«{0}» guardado en Nuvio.", sec.titulo))))!);
  });
  app.post<{ Params: { id: string }; Body: { seccion?: string; destino?: string } }>('/panel/perfiles/:id/nuvio/copiar', async (req, rep) => {
    const x = await ctxNuvio(req.params.id), sec = SECCIONES_NUVIO().find((s) => s.id === req.body?.seccion);
    const destino = x?.lista.find((n) => n.indice === Number(req.body?.destino));
    if (!x || !sec || !destino || destino.indice === x.indice) return rep.redirect('/panel/perfiles', 303);
    const origen = (await x.cliente.ajustes(x.indice)).bloque?.features ?? {};
    const nombreO = x.lista.find((n) => n.indice === x.indice)?.nombre ?? x.p.nombre;
    try {
      await escribirNuvio(x, destino.indice, tr("Copió {0} de {1}", sec.titulo, nombreO), (f) => {
        for (const k of sec.claves) {
          if (!(k in origen)) continue;
          const o = comoObjeto((origen as Record<string, unknown>)[k]), d = comoObjeto(f[k]);
          if (o.obj) {
            // Las llaves (TMDB, MDBList, debrid…) no viajan entre perfiles: se queda la del destino.
            const nuevo: Record<string, unknown> = Object.fromEntries(Object.entries(o.obj).filter(([sk]) => !esSecretoNuvio(sk)));
            for (const [sk, sv] of Object.entries(d.obj ?? {})) if (esSecretoNuvio(sk)) nuevo[sk] = sv;
            f[k] = o.texto ? JSON.stringify(nuevo) : nuevo;
          } else if (!esSecretoNuvio(k)) f[k] = (origen as Record<string, unknown>)[k];
        }
        return f;
      });
    } catch (e: any) { return responder(rep, (await pantallaNuvio(x.p.id, aviso(tr(String(e?.message ?? e)), true)))!, 400); }
    cambio_(destino.nombre, tr("Copió «{0}» de {1} en Nuvio", sec.titulo, nombreO), x.p.id);
    return responder(rep, (await pantallaNuvio(x.p.id, aviso(tr("«{0}» copiado a {1}. Para deshacerlo, abre los ajustes de Nuvio de {2}.", sec.titulo, destino.nombre, destino.nombre))))!);
  });
  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/nuvio/addons/aionexus', async (req, rep) => {
    const x = await ctxNuvio(req.params.id);
    if (!x) return rep.redirect('/panel/perfiles', 303);
    let quitados: string[] = [];
    try {
      const actuales = await x.cliente.addons(x.indice);
      // Enlace propio del perfil: el más reciente sin revocar, o uno nuevo.
      const token = perfiles.enlaces(x.p.id).find((e) => e.token)?.token ?? perfiles.crearEnlace(x.p.id);
      const nuevo: AddonNuvio = { url: enlaceDe(token), nombre: `AIONexus · ${x.p.nombre}`, activo: true };
      const pos = actuales.findIndex((a) => esAIONexus(a.url) || REEMPLAZA_AIONEXUS.test(`${a.nombre} ${a.url}`));
      quitados = actuales.filter((a) => !esAIONexus(a.url) && REEMPLAZA_AIONEXUS.test(`${a.nombre} ${a.url}`)).map((a) => a.nombre || a.url);
      const resto = actuales.filter((a) => !esAIONexus(a.url) && !REEMPLAZA_AIONEXUS.test(`${a.nombre} ${a.url}`));
      // AIONexus va donde estaba el primero que reemplaza (o arriba de todo si no había ninguno).
      const antes = pos < 0 ? 0 : actuales.slice(0, pos).filter((a) => resto.includes(a)).length;
      const lista = [...resto.slice(0, antes), nuevo, ...resto.slice(antes)];
      o.copiasNuvio.guardar(x.cuentaId, x.indice, tr("Addons: puso AIONexus"), { features: {}, addonsNuvio: actuales });
      await x.cliente.guardarAddons(x.indice, lista);
    } catch (e: any) { return responder(rep, (await pantallaNuvio(x.p.id, aviso(tr(String(e?.message ?? e)), true)))!, 400); }
    cambio_(x.p.nombre, tr("Puso AIONexus en Nuvio{0}", quitados.length ? tr(" (quitó {0})", quitados.join(', ')) : ''), x.p.id);
    return responder(rep, (await pantallaNuvio(x.p.id, aviso(tr("AIONexus quedó en Nuvio{0}.", quitados.length ? tr(" en lugar de {0}", quitados.join(', ')) : ''))))!);
  });
  app.post<{ Params: { id: string } }>('/panel/perfiles/:id/nuvio/deshacer', async (req, rep) => {
    const x = await ctxNuvio(req.params.id);
    if (!x) return rep.redirect('/panel/perfiles', 303);
    const c = o.copiasNuvio.ultima(x.cuentaId, x.indice);
    if (c) {
      try {
        if (Array.isArray((c.bloque as any).addonsNuvio)) await x.cliente.guardarAddons(x.indice, (c.bloque as any).addonsNuvio);
        else await x.cliente.guardarAjustes(x.indice, c.bloque);
        o.copiasNuvio.quitar(c.id);
      }
      catch (e: any) { return responder(rep, (await pantallaNuvio(x.p.id, aviso(tr(String(e?.message ?? e)), true)))!, 400); }
      cambio_(x.p.nombre, tr("Deshizo «{0}» en Nuvio", c.que), x.p.id);
    }
    return responder(rep, (await pantallaNuvio(x.p.id, aviso(c ? tr("Se deshizo «{0}».", c.que) : tr("No hay nada que deshacer."))))!);
  });

  // ── Cuentas (solo administrador) ─────────────────────────────────────────
  const pantallaCuentas = (msg?: Html) => {
    const lista = cuentas.listar(), todos = perfiles.listar(), invs = cuentas.invitaciones();
    const nombreCuenta = (id: string | null) => lista.find((c) => c.id === id)?.nombre ?? tr("Sin cuenta");
    const h2 = (t: string) => html`<h2 style="margin:0 0 6px;font-size:14px;font-weight:600">${t}</h2>`;
    const contenido = html`<section class="ax-seccion" style="max-width:820px;display:flex;flex-direction:column;gap:30px">
<div><h1 class="ax-titulo">${tr("Cuentas")}</h1><p class="ax-sub" style="margin-bottom:0">${tr("Cada cuenta ve solo sus perfiles. El administrador ve todos.")}</p></div>${msg ?? ''}
<div>${lista.map((c) => {
  const suyos = todos.filter((p) => perfiles.cuentaDe(p.id) === c.id);
  return html`<div style="border-bottom:1px solid var(--linea-suave);padding:12px 0;display:flex;gap:14px;align-items:center;flex-wrap:wrap">
${avatar(c.nombre, { tamano: 'chico' })}<span style="flex:1;min-width:180px"><span style="display:block;color:var(--tinta);font-weight:500">${c.nombre}${c.rol === 'admin' ? html` <span class="ax-ayuda">${tr("· Administrador")}</span>` : ''}</span>
<span class="ax-ayuda"><span class="ax-mono">${c.usuario}</span> · ${suyos.length ? suyos.map((p) => p.nombre).join(', ') : tr("sin perfiles")} · ${c.ultimaEntrada ? tr("entró {0}", hace(c.ultimaEntrada).toLowerCase()) : tr("nunca ha entrado")}</span></span>
${c.id === yo()!.id || c.rol === 'admin' ? '' : html`<form method="post" action="/panel/cuentas/borrar" data-confirmar="${tr("¿Borrar la cuenta de {0}? Sus perfiles pasan a tu cuenta y sus sesiones se cierran.", c.nombre)}"><input type="hidden" name="id" value="${c.id}">${boton(tr("Borrar"), { variante: 'texto', tipo: 'submit', chico: true })}</form>`}</div>`;
})}</div>
<div>${h2(tr("Invitar"))}
<p class="ax-ayuda" style="margin:0 0 10px">${tr("Genera un enlace de un solo uso (vence en 7 días). La persona elige su usuario y contraseña.")}</p>
<form method="post" action="/panel/cuentas/invitar" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
<div style="flex:1;min-width:220px">${campoTexto({ nombre: 'nombre', etiqueta: tr("Nombre de quien invitas"), requerido: true })}</div>${boton(tr("Crear invitación"), { variante: 'principal', tipo: 'submit' })}</form>
${invs.map((i) => fila(i.nombre, tr("Pendiente · vence {0}", fecha(i.vence)), html`<form method="post" action="/panel/cuentas/invitacion/anular"><input type="hidden" name="id" value="${i.id}">${boton(tr("Anular"), { variante: 'texto', tipo: 'submit', chico: true })}</form>`))}</div>
<div>${h2(tr("Crear cuenta directamente"))}
<form method="post" action="/panel/cuentas/crear" style="display:flex;flex-direction:column;gap:12px;max-width:420px">
${campoTexto({ nombre: 'usuario', etiqueta: tr("Usuario"), requerido: true, auto: 'off', ayuda: tr("De 3 a 32 letras, números, punto o guion, sin espacios.") })}
${campoTexto({ nombre: 'clave', etiqueta: tr("Contraseña inicial"), tipo: 'password', requerido: true, auto: 'new-password', ayuda: tr("Al menos 8 caracteres. Puede cambiarla en Ajustes.") })}
${boton(tr("Crear cuenta"), { variante: 'principal', tipo: 'submit' })}</form></div>
<div>${h2(tr("Mover un perfil"))}
<p class="ax-ayuda" style="margin:0 0 10px">${tr("Los perfiles que heredan de él se mueven también.")}</p>
<form method="post" action="/panel/cuentas/mover" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
<div class="ax-campo" style="flex:1;min-width:160px"><label for="c-perfil">${tr("Perfil")}</label><select class="ax-entrada" id="c-perfil" name="perfil">${todos.map((p) => html`<option value="${p.id}">${p.nombre} (${nombreCuenta(perfiles.cuentaDe(p.id))})</option>`)}</select></div>
<div class="ax-campo" style="flex:1;min-width:160px"><label for="c-cuenta">${tr("Pasa a")}</label><select class="ax-entrada" id="c-cuenta" name="cuenta">${lista.map((c) => html`<option value="${c.id}">${c.nombre}</option>`)}</select></div>
${boton(tr("Mover"), { tipo: 'submit' })}</form></div>
</section>`;
    return marco(tr("Cuentas"), 'ajustes', contenido, { accion: boton(tr("Ajustes"), { href: '/panel/ajustes' }) });
  };
  app.get('/panel/cuentas', async (_req, rep) => responder(rep, pantallaCuentas()));
  app.post<{ Body: { nombre?: string } }>('/panel/cuentas/invitar', async (req, rep) => {
    const nombre = (req.body?.nombre ?? '').trim();
    if (!nombre) return responder(rep, pantallaCuentas(aviso(tr("Escribe un nombre."), true)), 400);
    const { token, vence } = cuentas.invitar(nombre, yo()!.id);
    const enlace = `${o.baseUrl}/panel/invitacion/${token}`;
    cambio(tr("Invitó a {0}", nombre));
    return responder(rep, pantallaCuentas(html`<div class="ax-aviso" role="status" style="display:flex;flex-direction:column;gap:8px">${tr("Enlace para")} ${nombre} (vence ${fecha(vence)}${tr("). Solo se muestra esta vez:")}
<input class="ax-entrada ax-mono" readonly value="${enlace}" onclick="this.select()" style="font-size:12px"></div>`));
  });
  app.post<{ Body: { id?: string } }>('/panel/cuentas/invitacion/anular', async (req, rep) => {
    if (req.body?.id) { cuentas.anularInvitacion(req.body.id); cambio(tr("Anuló una invitación")); }
    return rep.redirect('/panel/cuentas', 303);
  });
  app.post<{ Body: { nombre?: string; usuario?: string; clave?: string } }>('/panel/cuentas/crear', async (req, rep) => {
    try { const c = cuentas.crear(req.body?.usuario ?? '', '', req.body?.clave ?? ''); cambio(tr("Creó la cuenta «{0}»", c.usuario)); }
    catch (e: any) { return responder(rep, pantallaCuentas(aviso(tr(String(e?.message ?? e)), true)), 400); }
    return rep.redirect('/panel/cuentas', 303);
  });
  app.post<{ Body: { perfil?: string; cuenta?: string } }>('/panel/cuentas/mover', async (req, rep) => {
    const p = perfiles.obtener(req.body?.perfil ?? ''), c = cuentas.obtener(req.body?.cuenta ?? '');
    if (!p || !c) return rep.redirect('/panel/cuentas', 303);
    // Si su perfil base es de otra cuenta, deja de heredar (cada cuenta solo hereda de lo suyo).
    if (p.padreId && perfiles.cuentaDe(p.padreId) !== c.id) perfiles.actualizar(p.id, { padreId: null });
    perfiles.asignarCuenta(p.id, c.id);
    cambio(tr("Pasó el perfil {0} a {1}", p.nombre, c.nombre), p.id);
    return rep.redirect('/panel/cuentas', 303);
  });
  app.post<{ Body: { id?: string } }>('/panel/cuentas/borrar', async (req, rep) => {
    const c = cuentas.obtener(req.body?.id ?? '');
    if (!c || c.rol === 'admin') return rep.redirect('/panel/cuentas', 303);
    for (const p of perfiles.listar(c.id)) perfiles.asignarCuenta(p.id, yo()!.id);
    o.sesiones.cerrarTodas(c.id);
    cuentas.borrar(c.id);
    cambio(tr("Borró la cuenta «{0}»; sus perfiles pasaron a tu cuenta", c.usuario));
    return rep.redirect('/panel/cuentas', 303);
  });

  // ── Ajustes ──────────────────────────────────────────────────────────────
  const LLAVES = porIdioma((): { id: string; nombre: string; ayuda: string }[] => ([
    { id: 'tmdb', nombre: 'TMDB', ayuda: tr("Fichas, catálogos y pósters") },
    { id: 'mdblist', nombre: 'MDBList', ayuda: tr("Calificaciones y listas (1000 consultas al día)") },
    { id: 'tvdb', nombre: 'TVDB', ayuda: tr("Fichas de series y sus catálogos (si la configuración importada los usa)") },
    { id: 'fanart', nombre: 'Fanart.tv', ayuda: tr("Logos y fondos de mejor calidad") },
    { id: 'gemini', nombre: 'Gemini', ayuda: tr("Búsqueda con IA (opcional)") },
    { id: 'openrouter', nombre: 'OpenRouter', ayuda: tr("Búsqueda con IA, en lugar de Gemini (opcional)") },
    { id: 'publicmetadb', nombre: 'PublicMetaDB', ayuda: tr("Sus catálogos (si la configuración importada los usa)") },
  ]));
  const arranque = Date.now();
  const fila = (k: string, v: Html | string, accion?: Html) => html`<div style="display:flex;align-items:center;gap:16px;min-height:52px;border-bottom:1px solid var(--linea-suave);flex-wrap:wrap"><span style="flex:0 0 200px;color:var(--tinta-3)">${k}</span><span style="flex:1;min-width:160px;color:var(--tinta-2);font-size:13px">${v}</span>${accion ?? ''}</div>`;
  const pantallaAjustes = (msg?: Html, actual?: string) => {
    const casa = new Map(llavesDe().map((c) => [c.proveedor, c.final]));
    const generales = new Set(perfiles.credencialesCasa().map((c) => c.proveedor));
    const c = yo()!, admin = c.rol === 'admin';
    const misSesiones = o.sesiones.listar(c.id);
    const llaves = LLAVES().map((l) => {
      const final = casa.get(l.id);
      return html`<div style="border-bottom:1px solid var(--linea-suave);padding:10px 0">
<div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><span style="flex:0 0 200px"><span style="display:block">${l.nombre}</span><span class="ax-ayuda">${l.ayuda}</span></span>
<span class="ax-mono" style="flex:1;min-width:160px;color:var(--tinta-2)">${final ? `••••••••••••${final}` : html`<span style="font-family:var(--sans);color:var(--tinta-3)">${!admin && generales.has(l.id) ? tr("Usa la general") : tr("Sin configurar")}</span>`}</span>
<details style="flex:0 0 auto"><summary class="ax-boton ax-boton--texto" style="list-style:none">${final ? tr("Cambiar") : tr("Agregar")}</summary></details>
${final ? html`<form method="post" action="/panel/ajustes/llave/quitar" data-confirmar="${tr("¿Quitar la llave de {0}? Lo que depende de ella dejará de funcionar.", l.nombre)}"><input type="hidden" name="proveedor" value="${l.id}">${boton(tr("Quitar"), { variante: 'peligro', tipo: 'submit' })}</form>` : ''}</div>
<form method="post" action="/panel/ajustes/llave" class="ax-llave" style="display:none;gap:8px;margin-top:10px;flex-wrap:wrap">
<input type="hidden" name="proveedor" value="${l.id}"><input class="ax-entrada" style="flex:1;min-width:220px" type="password" name="valor" autocomplete="off" aria-label="Nueva llave de ${l.nombre}" placeholder="${tr("Pega la llave nueva")}" required>
${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</form></div>`;
    });
    const h2 = (t: string) => html`<h2 style="margin:0 0 6px;font-size:14px;font-weight:600">${t}</h2>`;
    const contenido = html`<section class="ax-seccion" style="max-width:820px;display:flex;flex-direction:column;gap:30px">
<h1 class="ax-titulo">${tr("Ajustes")}</h1>${msg ?? ''}
<div>${h2(tr("Tu cuenta"))}
${fila(tr("Usuario"), html`<span class="ax-mono">${c.usuario}</span>`, admin ? html`<span class="ax-ayuda">${tr("Administrador")}</span>` : undefined)}
<details style="border-bottom:1px solid var(--linea-suave);padding:10px 0"><summary style="cursor:pointer;color:var(--tinta-2);min-height:32px;display:flex;align-items:center">${tr("Cambiar contraseña")}</summary>
<form method="post" action="/panel/ajustes/clave" style="display:flex;flex-direction:column;gap:12px;margin-top:10px;max-width:420px">
${campoTexto({ nombre: 'actual', etiqueta: tr("Contraseña actual"), tipo: 'password', requerido: true, auto: 'current-password' })}
${campoTexto({ nombre: 'nueva', etiqueta: tr("Contraseña nueva"), tipo: 'password', requerido: true, auto: 'new-password', ayuda: tr("Al menos 8 caracteres. Se cierran tus sesiones en los demás dispositivos.") })}
${boton(tr("Cambiar contraseña"), { variante: 'principal', tipo: 'submit' })}</form></details></div>
<div>${h2('Nuvio')}
${sesionNuvio(c.id) ? html`${fila(tr("Cuenta de Nuvio"), html`<span class="ax-mono">${sesionNuvio(c.id)!.correo ?? tr("Conectada")}</span>`, html`<form method="post" action="/panel/ajustes/nuvio/desconectar" data-confirmar="${tr("¿Desconectar la cuenta de Nuvio? Los perfiles se quedan vinculados, pero no podrás cambiar sus ajustes de Nuvio hasta conectarla otra vez.")}">${boton(tr("Desconectar"), { variante: 'texto', tipo: 'submit', chico: true })}</form>`)}
<p class="ax-ayuda" style="margin:8px 0 0">${tr("Los perfiles vinculados usan su nombre de Nuvio. Sus ajustes de Nuvio se cambian desde cada perfil.")}</p>`
  : html`<p class="ax-ayuda" style="margin:0 0 10px">${tr("Permite usar los nombres de los perfiles de Nuvio y cambiar sus ajustes. Se guarda la sesión cifrada, no la contraseña.")}</p>
<form method="post" action="/panel/ajustes/nuvio/conectar" style="display:flex;flex-direction:column;gap:12px;max-width:420px">
${campoTexto({ nombre: 'correo', etiqueta: tr("Correo de Nuvio"), tipo: 'email', requerido: true, auto: 'off' })}
${campoTexto({ nombre: 'clave', etiqueta: tr("Contraseña de Nuvio"), tipo: 'password', requerido: true, auto: 'off' })}
${boton(tr("Conectar Nuvio"), { variante: 'principal', tipo: 'submit' })}</form>`}</div>
${admin ? html`<div>${h2(tr("Cuentas"))}
${fila(tr("Cuentas"), tr("{0} · {1} invitaciones pendientes", cuentas.listar().length, cuentas.invitaciones().length), boton(tr("Administrar"), { href: '/panel/cuentas' }))}</div>` : ''}
<div>${h2(admin ? tr("Llaves generales") : tr("Tus llaves"))}
<p class="ax-ayuda" style="margin:0 0 6px">${admin ? tr("Cifradas. Las usan todos los perfiles, salvo las cuentas con llaves propias.") : tr("Cifradas y exclusivas de tus perfiles. Sin llave propia se usa la general.")}</p>${llaves}</div>
<div>${h2(tr("Sesiones abiertas"))}
<p class="ax-ayuda" style="margin:0 0 6px">${tr("Dispositivos con tu cuenta abierta. Al cambiar tu contraseña se cierran las demás.")}</p>
${misSesiones.map((x) => fila(x.dispositivo ? nombreDispositivo(x.dispositivo) : tr("Dispositivo"), html`${x.id === actual ? html`<b style="color:var(--tinta)">${tr("Este dispositivo")}</b> · ` : ''}${tr("Usado")} ${fecha(x.usada)} ${horaCorta(x.usada)} · ${x.recordada ? tr("vence {0}", fecha(x.vence)) : tr("hasta cerrar el navegador")}`,
  x.id === actual ? undefined : html`<form method="post" action="/panel/ajustes/sesion/cerrar"><input type="hidden" name="id" value="${x.id}">${boton(tr("Cerrar"), { variante: 'texto', tipo: 'submit', chico: true })}</form>`))}
${misSesiones.length > 1 ? html`<form method="post" action="/panel/ajustes/sesion/cerrar-demas" style="margin-top:10px" data-confirmar="${tr("¿Cerrar la sesión en todos los demás dispositivos?")}">${boton(tr("Cerrar las demás"), { tipo: 'submit' })}</form>` : ''}</div>
<div>${h2(tr("Migrar"))}
${fila(tr("Importar configuración"), tr("Desde AIOStreams o AIOMetadata, con revisión antes de guardar"), boton(tr("Importar"), { href: '/panel/importar' }))}</div>
${admin ? html`<div>${h2(tr("Servidor"))}
${fila(tr("Dirección pública"), html`<span class="ax-mono">${o.baseUrl}</span>`)}
${fila(tr("Encendido desde"), fecha(arranque) + ' · ' + horaCorta(arranque))}
<form method="post" action="/panel/ajustes/idioma" style="display:grid;gap:12px;margin-top:12px;max-width:420px">
${selector({ nombre: 'idioma', etiqueta: tr('Idioma de la interfaz'), items: [['auto',tr('Automático (navegador)')],['es','Español'],['en','English']], valor: preferencia() })}
${boton(tr('Guardar idioma'), { tipo: 'submit' })}</form>
<form method="post" action="/panel/ajustes/zona" style="display:flex;flex-direction:column;gap:12px;margin-top:12px;max-width:420px">${selector({ nombre: 'zona', etiqueta: tr("Zona horaria"), items: zonas().map((z) => [z, z.replaceAll('_', ' ')] as [string, string]), valor: zona(), ayuda: tr("Para las horas del panel y las tareas nocturnas.") })}
${campoTexto({ nombre: 'formato', etiqueta: tr("Formato de fecha y hora"), valor: formatoFecha(), ayuda: tr("Código de idioma y región, por ejemplo es-ES o fr-FR.") })}
<div style="display:grid">${boton(tr("Guardar zona horaria"), { tipo: 'submit' })}</div></form></div>
${o.precalentamiento?.() ? html`<div>${h2(tr("Precalentamiento"))}
${fila(tr("Precalentamiento nocturno"), o.precalentamiento()!.ajustes.activo ? tr("Activo · {0}:00 a {1}:00", o.precalentamiento()!.ajustes.desde, o.precalentamiento()!.ajustes.hasta) : tr("Desactivado"), boton(tr("Configurar"), { href: '/panel/ajustes/precalentamiento' }))}</div>` : ''}
${(o.extensiones ?? []).map((x) => x.ajustes?.({ fecha, hora: horaCorta, fila }) ?? '')}
<div>${h2(tr("Zona delicada"))}
${fila(tr("Enlaces de Nuvio"), tr("{0} activos", perfiles.enlacesActivos()), html`<form method="post" action="/panel/ajustes/revocar-todos" data-confirmar="${tr("¿Revocar TODOS los enlaces? Ningún perfil podrá usar Nuvio hasta que le crees uno nuevo.")}">${boton(tr("Revocar todos"), { variante: 'peligro', tipo: 'submit' })}</form>`)}
${fila(tr("Respaldo"), tr("Base de perfiles, enlaces y llaves (cifradas)"), boton(tr("Descargar respaldo"), { href: '/panel/ajustes/respaldo' }))}</div>` : ''}
</section>`;
    return marco(tr("Ajustes"), 'ajustes', contenido);
  };
  /** Precalentamiento: qué se prepara de madrugada. */
  const pantallaPrecalentamiento = (msg?: Html) => {
    const c = o.precalentamiento!()!, a = c.ajustes;
    const h2 = (t: string, ayuda: string) => html`<h2 style="margin:0 0 2px;font-size:14px;font-weight:600">${t}</h2><p class="ax-ayuda" style="margin:0 0 6px">${ayuda}</p>`;
    const si = (campo: string, etiqueta: string, ayuda: string, activo: boolean) => interruptor({ etiqueta, ayuda, activo, campo });
    const horas = (n: string, etiqueta: string, v: number, de: number, a_: number) => selector({ nombre: n, etiqueta, valor: String(v), items: Array.from({ length: a_ - de + 1 }, (_, i) => [String(de + i), `${de + i}:00`] as [string, string]) });
    return marco(tr("Precalentamiento"), 'ajustes', html`<section class="ax-seccion" style="max-width:640px">
<h1 class="ax-titulo">${tr("Precalentamiento")}</h1><p class="ax-sub">${tr("Prepara catálogos y versiones por la noche.")}</p>${msg ?? ''}
<form method="post" action="/panel/ajustes/precalentamiento" style="display:flex;flex-direction:column;gap:28px;margin-top:20px">
<div><div class="ax-ajustes">${si('activo', tr("Precalentamiento nocturno"), '', a.activo)}</div>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px">${horas('desde', tr("Empieza"), a.desde, 0, 8)}${horas('hasta', tr("Termina"), a.hasta, 1, 9)}</div></div>
<div>${h2(tr("Perfiles"), tr("Se aplica a todos los perfiles."))}<div class="ax-ajustes">
${si('catalogos', tr("Catálogos"), tr("Actualiza los catálogos una vez por noche"), a.catalogos)}
${si('siguientes', tr("Siguiente episodio"), tr("Prepara las versiones de las series en curso. Usa TorBox"), a.siguientes)}</div></div>
${(o.extensiones ?? []).map((x) => x.noche?.formulario() ?? '')}
<div style="display:grid">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>
${(o.extensiones ?? []).map((x) => x.noche?.avance({ fecha, hora, fila }) ?? '')}
</section>`, { accion: boton(tr("Ajustes"), { href: '/panel/ajustes' }) });
  };
  const puedePrecalentar = () => esAdmin() && !!o.precalentamiento?.();
  app.get('/panel/ajustes/precalentamiento', async (_req, rep) => (puedePrecalentar() ? responder(rep, pantallaPrecalentamiento()) : rep.redirect('/panel/ajustes', 303)));
  app.post<{ Body: Record<string, string> }>('/panel/ajustes/precalentamiento', async (req, rep) => {
    if (!puedePrecalentar()) return rep.redirect('/panel/ajustes', 303);
    const c = o.precalentamiento!()!, b = req.body ?? {}, n = (k: string, min: number, max: number, v: number) => (b[k] === undefined || !Number.isFinite(Number(b[k])) ? v : Math.round(Math.min(max, Math.max(min, Number(b[k])))));
    const a = c.ajustes, si = (k: 'activo' | 'catalogos' | 'siguientes') => (b[k] === undefined ? a[k] : b[k] === '1');
    const desde = n('desde', 0, 8, a.desde), hasta = n('hasta', 1, 9, a.hasta);
    if (hasta <= desde) return responder(rep, pantallaPrecalentamiento(aviso(tr("La hora de término debe ser posterior a la de inicio."), true)), 400);
    c.cambiar({ activo: si('activo'), desde, hasta, catalogos: si('catalogos'), siguientes: si('siguientes') });
    for (const x of o.extensiones ?? []) x.noche?.cambiar(b);
    cambio(tr("Cambió el precalentamiento"));
    return responder(rep, pantallaPrecalentamiento(aviso(tr("Guardado."))));
  });
  app.post<{ Body: { idioma?: string } }>('/panel/ajustes/idioma', async (req, rep) => {
    const idioma = req.body?.idioma;
    if (typeof idioma !== 'string' || !['auto','es','en'].includes(idioma))
      return responder(rep, pantallaAjustes(aviso(tr('Idioma no válido.'), true), sesionValida(req)?.id), 400);
    perfiles.guardarCredencial('idioma-panel', idioma, null);
    return rep.redirect('/panel/ajustes', 303);
  });
  app.get('/panel/ajustes', async (req, rep) => responder(rep, pantallaAjustes(undefined, sesionValida(req)?.id)));
  app.post<{ Body: { id?: string } }>('/panel/ajustes/sesion/cerrar', async (req, rep) => {
    if (req.body?.id && o.sesiones.cerrarPorId(req.body.id, yo()!.id)) cambio(tr("Cerró una sesión del panel"));
    return rep.redirect('/panel/ajustes', 303);
  });
  app.post('/panel/ajustes/sesion/cerrar-demas', async (req, rep) => {
    const n = o.sesiones.cerrarTodas(yo()!.id, tokenDe(req));
    cambio(tr("Cerró {0} sesiones del panel", n));
    return rep.redirect('/panel/ajustes', 303);
  });
  app.post<{ Body: { zona?: string; formato?: string } }>('/panel/ajustes/zona', async (req, rep) => {
    if (!esAdmin()) return rep.code(404).send();
    if (req.body?.zona && zonas().includes(req.body.zona) && req.body.formato !== undefined) {
      if (!ponerFormato(req.body.formato)) return responder(rep, pantallaAjustes(aviso(tr("Formato de fecha no válido."), true), sesionValida(req)?.id), 400);
      perfiles.guardarCredencial('formato-fecha', formatoFecha(), null);
    }
    if (!ponerZona(req.body?.zona)) return responder(rep, pantallaAjustes(aviso(tr("Zona horaria no válida."), true), sesionValida(req)?.id), 400);
    process.env.ZONA_HORARIA = zona();
    perfiles.guardarCredencial('zona-horaria', zona(), null);
    cambio(tr("Cambió la zona horaria a {0}", zona()));
    return responder(rep, pantallaAjustes(aviso(tr("Zona horaria guardada.")), sesionValida(req)?.id));
  });
  app.post<{ Body: { actual?: string; nueva?: string } }>('/panel/ajustes/clave', async (req, rep) => {
    const c = yo()!;
    if (!cuentas.comprobar(c.id, req.body?.actual ?? '')) return responder(rep, pantallaAjustes(aviso(tr("La contraseña actual no es correcta."), true), sesionValida(req)?.id), 400);
    try { cuentas.cambiarClave(c.id, req.body?.nueva ?? ''); }
    catch (e: any) { return responder(rep, pantallaAjustes(aviso(tr(String(e?.message ?? e)), true), sesionValida(req)?.id), 400); }
    // El sello cambió: todas sus sesiones (esta también) dejaron de valer; se abre una nueva aquí.
    const recordada = true;
    abrirSesion(req, rep, c, recordada);
    cambio(tr("Cambió su contraseña"));
    return rep.redirect('/panel/ajustes', 303);
  });
  // ── Servicios de descarga (debrid) ───────────────────────────────────────
  const pantallaServicios = (msg?: Html) => {
    const admin = esAdmin(), ambito = ambitoLlaves() ?? '';
    const filas = DESCARGA.map((s) => {
      const propio = leerServicio(s.id, perfiles.credencialDe(claveServicio(s.id), ambito));
      const general = !admin && !propio && !!leerServicio(s.id, perfiles.credencialDe(claveServicio(s.id), ''));
      const ok = propio ? o.llavesAddons?.estadoServicio(s.id, propio) ?? null : null;
      const m = `m-sv-${s.id}`;
      return html`<div class="ax-fila-lista"><div style="flex:1;min-width:0"><span style="display:block;font-weight:500;color:${propio || general ? 'var(--tinta)' : 'var(--tinta-2)'}">${s.nombre}</span>
<span class="ax-ayuda"${ok === false ? html` style="color:var(--peligro)"` : ''}>${propio ? (ok ? tr("Activo") : ok === false ? tr("Rechazado: actualiza sus datos") : tr("Guardado, sin comprobar")) : general ? tr("Usa el general") : tr("Sin configurar")}</span></div>
${abrir(propio ? tr("Editar") : tr("Configurar"), m, { chico: true })}</div>
${modal(m, s.nombre, html`<form method="post" action="/panel/fuentes/servicios/guardar" style="display:flex;flex-direction:column;gap:14px"><input type="hidden" name="id" value="${s.id}">
${s.campos.map((c) => html`<div class="ax-campo"><label for="${m}-${c.id}">${c.nombre}</label><input class="ax-entrada" id="${m}-${c.id}" name="${c.id}" type="${c.secreto ? 'password' : 'email'}" autocomplete="off" required maxlength="500"${propio && c.secreto ? html` placeholder="••••••••${propio[c.id].length >= 16 ? propio[c.id].slice(-4) : ''}"` : ''}></div>`)}
${s.ayuda ? html`<a class="ax-ayuda" href="${s.ayuda}" target="_blank" rel="noopener noreferrer">${tr("Obtener en")} ${new URL(s.ayuda).hostname}</a>` : ''}
<div style="display:grid">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>
${propio ? html`<div style="display:grid;grid-template-columns:repeat(${s.comprobable ? 2 : 1},minmax(0,1fr));gap:8px;margin-top:8px">
${s.comprobable ? html`<form method="post" action="/panel/fuentes/servicios/comprobar" style="display:grid"><input type="hidden" name="id" value="${s.id}">${boton(tr("Comprobar"), { tipo: 'submit' })}</form>` : ''}
<form method="post" action="/panel/fuentes/servicios/quitar" style="display:grid" data-confirmar="${tr("¿Quitar {0}? Sus versiones dejarán de aparecer.", s.nombre)}"><input type="hidden" name="id" value="${s.id}">${boton(tr("Quitar"), { variante: 'peligro', tipo: 'submit' })}</form></div>` : ''}`)}`;
    });
    return marco(tr("Fuentes"), 'fuentes', html`<section class="ax-seccion">${cabezaFuentes('servicios')}
<p class="ax-sub" style="margin-bottom:16px">${admin ? tr("Cuentas de descarga que usan los addons integrados en todos los perfiles.") : tr("Cuentas de descarga de tus perfiles. Sin una propia se usa la general.")} ${tr("Se guardan cifradas.")}</p>
${msg ?? ''}<div style="border-top:1px solid var(--linea);margin-top:12px">${filas}</div></section>`);
  };
  const resultadoServicio = (nombre: string, ok: boolean | null) => ok ? aviso(tr("{0} funciona.", nombre)) : ok === false ? aviso(tr("{0} rechaza esos datos.", nombre), true) : aviso(tr("{0} no se pudo comprobar.", nombre));
  app.post<{ Body: Record<string, string> }>('/panel/fuentes/servicios/guardar', async (req, rep) => {
    const b = req.body ?? {}, s = servicioDe(b.id);
    const datos = s && s.campos.every((c) => String(b[c.id] ?? '').length <= 500) ? leerServicio(s.id, escribirServicio(s.id, Object.fromEntries(s.campos.map((c) => [c.id, String(b[c.id] ?? '').trim()])))) : null;
    if (!s || !datos) return responder(rep, pantallaServicios(aviso(tr("Faltan datos o no son válidos."), true)), 400);
    const ok = o.llavesAddons ? await o.llavesAddons.comprobar(s.id, datos) : null;
    if (ok === false) return responder(rep, pantallaServicios(aviso(tr("{0} rechaza esos datos. No se guardaron.", s.nombre), true)), 400);
    const ambito = ambitoLlaves(), viejo = leerServicio(s.id, perfiles.credencialDe(claveServicio(s.id), ambito ?? ''));
    perfiles.guardarCredencial(claveServicio(s.id), escribirServicio(s.id, datos), ambito);
    if (viejo) o.alCambiarServicio?.(s.id, esAdmin() ? undefined : yo()!.id);
    // Los enlaces de addons son de toda la instalación: solo siguen a los servicios generales.
    const fallos = esAdmin() ? seguirServicio(s.id, datos, viejo) : [];
    cambio(tr("{0} el servicio {1}", viejo ? tr("Cambió") : tr("Agregó"), s.nombre));
    void o.llavesAddons?.revisar().catch(() => {});
    return responder(rep, pantallaServicios(html`${aviso(ok ? tr("{0} guardado. Funciona.", s.nombre) : tr("{0} guardado, sin comprobar.", s.nombre))}${fallos.length ? aviso(tr("No se pudo cambiar la llave en: {0}. Reemplaza su enlace en Fuentes › Addons.", fallos.join(', ')), true) : ''}`));
  });
  app.post<{ Body: { id?: string } }>('/panel/fuentes/servicios/comprobar', async (req, rep) => {
    const s = servicioDe(req.body?.id), d = s && leerServicio(s.id, perfiles.credencialDe(claveServicio(s.id), ambitoLlaves() ?? ''));
    if (!s || !d) return rep.redirect('/panel/fuentes?ver=servicios', 303);
    return responder(rep, pantallaServicios(resultadoServicio(s.nombre, o.llavesAddons ? await o.llavesAddons.comprobar(s.id, d) : null)));
  });
  app.post<{ Body: { id?: string } }>('/panel/fuentes/servicios/quitar', async (req, rep) => {
    const s = servicioDe(req.body?.id);
    if (s && perfiles.quitarCredencial(claveServicio(s.id), ambitoLlaves())) {
      o.alCambiarServicio?.(s.id, esAdmin() ? undefined : yo()!.id);
      cambio(tr("Quitó el servicio {0}", s.nombre));
    }
    return rep.redirect('/panel/fuentes?ver=servicios', 303);
  });
  app.post<{ Body: { proveedor?: string; valor?: string } }>('/panel/ajustes/llave', async (req, rep) => {
    const l = LLAVES().find((x) => x.id === req.body?.proveedor);
    const valor = (req.body?.valor ?? '').trim();
    if (!l || valor.length < 8 || valor.length > 300) return responder(rep, pantallaAjustes(aviso(tr("La llave no parece válida."), true)), 400);
    perfiles.guardarCredencial(l.id, valor, ambitoLlaves());
    cambio(tr("Cambió la llave de {0}", l.nombre));
    return responder(rep, pantallaAjustes(aviso(tr("Llave de {0} guardada.", l.nombre))));
  });
  app.post<{ Body: { proveedor?: string } }>('/panel/ajustes/llave/quitar', async (req, rep) => {
    const l = LLAVES().find((x) => x.id === req.body?.proveedor);
    if (l && perfiles.quitarCredencial(l.id, ambitoLlaves())) cambio(tr("Quitó la llave de {0}", l.nombre));
    return rep.redirect('/panel/ajustes', 303);
  });
  app.post('/panel/ajustes/revocar-todos', async (_req, rep) => {
    const n = perfiles.revocarTodos();
    cambio(tr("Revocó todos los enlaces ({0})", n));
    return responder(rep, pantallaAjustes(aviso(tr("Se revocaron {0} enlaces. Crea uno nuevo por perfil desde Perfiles.", n))));
  });
  app.get('/panel/ajustes/respaldo', async (_req, rep) => {
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'respaldo-')), 'aionexus.db');
    await perfiles.respaldar(tmp);
    const datos = fs.readFileSync(tmp);
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
    cambio(tr("Descargó un respaldo"));
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: zona() }).format(Date.now());
    return rep.header('content-type', 'application/vnd.sqlite3').header('cache-control', 'no-store')
      .header('content-disposition', `attachment; filename="aionexus-respaldo-${dia}.db"`).send(datos);
  });
}

function nombreCatalogo(c: { type: string; id: string; name: string }) {
  return [...CATALOGOS, ...PREDEFINIDOS].some(x => x.id === c.id && x.type === c.type && x.name === c.name) ? tr(c.name) : c.name;
}

function textoEvento(texto: string) {
  if (texto === 'Enlace renovado') return tr('Enlace renovado');
  const fallo = /^Falló el enlace · (HTTP \d{3}|NET|TIME|MIME|FILE|API)$/.exec(texto);
  if (fallo) return tr('Falló el enlace · {0}', fallo[1]);
  const cambio = /^Cambio de fuente · (#\d+ · \d+p → \d+p)$/.exec(texto);
  if (cambio) return tr('Cambio de fuente · {0}', cambio[1]);
  if (texto === 'Servidor iniciado') return tr(texto);
  if (texto.startsWith('Creó el perfil · ')) return tr('Creó el perfil · {0}', texto.slice('Creó el perfil · '.length));
  const cuenta = /^Creó la cuenta de administrador «(.+)» \((\d+) perfiles\)$/.exec(texto);
  if (cuenta) return tr('Creó la cuenta de administrador «{0}» ({1} perfiles)', cuenta[1], cuenta[2]);
  const navegador = /^Entró al panel desde (.+) en (.+)$/.exec(texto);
  return navegador ? tr('Entró al panel desde {0} en {1}', navegador[1], navegador[2]) : texto;
}

function nombreDispositivo(nombre: string) {
  const partes = /^(.+) en (.+)$/.exec(nombre);
  return partes ? tr('{0} en {1}', partes[1], partes[2]) : nombre;
}
