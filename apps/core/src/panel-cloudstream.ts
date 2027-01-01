/** Fuentes › CloudStream: repos, plugins, su conexión y su estado. */
import type { FastifyInstance, FastifyReply } from 'fastify';
import { enlaceRepo, idRepo, idiomaPlugin, ofreceVideo, type Oferta, type Plugin } from '@aionexus/int-cloudstream';
import { nombreDeIdioma } from '@aionexus/modelo';
import type { ResumenFuente } from '@aionexus/salud';
import { html, tr, boton, abrir, modal, estado, aviso, selector, campoTexto, type Html } from '@aionexus/ui';
import type { AjustesCloudstream } from './cloudstream.js';

const RUTA = '/panel/fuentes?ver=cloudstream';
export interface AyudasPanel {
  esAdmin: () => boolean; cambio: (texto: string) => void; resumen: () => ResumenFuente[]; estadoFuente: (e: ResumenFuente['estado']) => [string, 'apagado' | 'error' | undefined];
  casilla: (nombre: string, texto: string, marcada?: boolean, valor?: string) => Html;
  selectorSalida: (nombre: string, id: string, valor?: string, general?: string) => Html;
  salidas: () => { lista: { id: string }[]; repos?: string }; nombreSalida: (id?: string) => string; proxyDe: (id?: string) => string | undefined;
  idioma: () => string | undefined;
}
const motivos = (): Record<string, string> => ({ recursos: tr("Necesita recursos de Android."), clase: tr("Usa funciones que solo existen en Android."), webview: tr("Necesita un navegador.") });
const oculto = (n: string, v: string) => html`<input type="hidden" name="${n}" value="${v}">`;

export function panelCloudstream(app: FastifyInstance, a: AjustesCloudstream | null, h: AyudasPanel) {
  const repos = new Map<string, { t: number; v: Promise<{ nombre: string; plugins: Oferta[] }> }>();
  const leer = (url: string, salida?: string, fresco = false) => {
    let g = repos.get(url);
    if (!g || fresco || Date.now() - g.t > 3600e3) {
      g = { t: Date.now(), v: a!.cs.repo(url, h.proxyDe(salida || h.salidas().repos)) };
      repos.set(url, g); g.v.catch(() => repos.delete(url));
    }
    return g.v;
  };
  const volver = (rep: FastifyReply, m?: string, extra = '') => rep.redirect(`${RUTA}${extra}${m ? `&aviso=${encodeURIComponent(m)}` : ''}`, 303);
  const nombreIdioma = (c: string) => { const i = idiomaPlugin(c); return i ? tr(nombreDeIdioma(i)) : c.toUpperCase(); };
  const conexion = (id: string, valor: string | undefined, general: string) => (h.salidas().lista.length ? html`<div class="ax-campo"><label for="${id}">${tr("Conexión")}</label>${h.selectorSalida('salida', id, valor, general)}</div>` : '');
  const salidaValida = (v?: string) => (v === 'directa' || h.salidas().lista.some((x) => x.id === v) ? v : undefined);

  const estadoPlugin = (p: Plugin): Html => {
    if (p.motivo) return estado(tr("No compatible"), 'error');
    if (!p.activo) return estado(tr("Apagado"), 'apagado');
    if (a!.cs.enPausa(p.id)) return estado(tr("En pausa"), 'error');
    const r = h.resumen().find((x) => x.fuente === `CloudStream · ${p.nombre}`), [t, tono] = h.estadoFuente(r?.estado ?? 'sin-uso');
    return estado(t, tono);
  };

  async function vistaRepo(id: string, q: { q?: string; idioma?: string }): Promise<Html> {
    const g = a!.guardado(), repo = g.repos.find((r) => r.id === id);
    if (!repo) return html`<p class="ax-vacio">${tr("Ese repo ya no está.")}</p>`;
    let lista: Oferta[]; try { lista = (await leer(repo.url, repo.salida)).plugins.filter((p) => ofreceVideo(p.tipos)); }
    catch { return html`${aviso(tr("No se pudo leer el repo."), true)}${boton(tr("Volver"), { href: RUTA })}`; }
    const idiomas = [...new Set(lista.map((p) => p.idioma))].filter(Boolean).sort(), suyo = h.idioma(), mio = suyo && idiomas.find((c) => idiomaPlugin(c) === suyo);
    const elegido = q.idioma ?? mio ?? '', texto = (q.q ?? '').trim().toLowerCase();
    const visibles = lista.filter((p) => (!elegido || p.idioma === elegido) && (!texto || `${p.nombre} ${p.descripcion}`.toLowerCase().includes(texto))).sort((x, y) => x.nombre.localeCompare(y.nombre));
    return html`<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:4px"><h2 style="margin:0;font-size:16px;font-weight:600;min-width:0;overflow-wrap:anywhere">${repo.nombre}</h2>${boton(tr("Volver"), { href: RUTA, chico: true })}</div>
<form method="get" action="/panel/fuentes" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;align-items:end;margin:16px 0">${oculto('ver', 'cloudstream')}${oculto('repo', id)}
<div class="ax-campo"><label for="cs-q">${tr("Buscar")}</label><input class="ax-entrada" id="cs-q" name="q" type="search" maxlength="60" value="${q.q ?? ''}"></div>
${selector({ nombre: 'idioma', etiqueta: tr("Idioma"), items: [['', tr("Todos")], ...idiomas.map((c): [string, string] => [c, nombreIdioma(c)])], valor: elegido })}
<div style="display:grid;grid-column:1/-1">${boton(tr("Buscar"), { tipo: 'submit' })}</div></form>
${visibles.length ? html`<div style="border-top:1px solid var(--linea)">${visibles.map((p) => { const y = g.plugins.find((x) => x.id === p.id); return html`<div class="ax-fila-lista"><div style="flex:1;min-width:0"><span style="display:block;color:var(--tinta);font-weight:500">${p.nombre}</span><span class="ax-ayuda" style="display:block;white-space:normal">${[nombreIdioma(p.idioma), p.caido ? tr("fuera de servicio") : '', p.descripcion].filter(Boolean).join(' · ')}</span></div>
${y && y.version >= p.version ? (y.motivo ? estado(tr("No compatible"), 'error') : estado(tr("Instalado"))) : html`<form method="post" action="/panel/fuentes/cloudstream/instalar" style="margin:0">${oculto('repo', id)}${oculto('plugin', p.id)}${oculto('q', q.q ?? '')}${oculto('idioma', elegido)}${boton(y ? tr("Actualizar") : tr("Instalar"), { tipo: 'submit', chico: true, atributos: { 'aria-label': `${y ? tr("Actualizar") : tr("Instalar")} ${p.nombre}` } })}</form>`}</div>`; })}</div>` : html`<p class="ax-vacio">${tr("Sin resultados.")}</p>`}`;
  }

  async function seccion(q: { aviso?: string; repo?: string; q?: string; idioma?: string }): Promise<Html> {
    if (!a) return html`<p class="ax-vacio">${tr("Los plugins se ejecutan en un servicio aparte. Define CLOUDSTREAM_URL y CLOUDSTREAM_TOKEN y arranca el perfil «cloudstream» de Docker Compose.")}</p>`;
    const mensaje = q.aviso ? aviso(q.aviso) : '';
    if (q.repo) return html`${mensaje}${await vistaRepo(q.repo, q)}`;
    const g = a.guardado(), vivo = await a.cs.vivo(), general = h.nombreSalida(h.salidas().repos);
    const titulo = (t: string) => html`<h2 style="margin:32px 0 8px;font-size:14px;font-weight:600">${t}</h2>`;
    return html`${mensaje}${vivo ? '' : aviso(tr("El servicio de plugins no responde."), true)}<p class="ax-sub" style="margin-bottom:16px">${tr("Plugins de repos de CloudStream. Sus videos aparecen después de las demás fuentes.")}</p>
<div style="display:grid;max-width:420px">${abrir(tr("Agregar repo"), 'm-cs-repo', { variante: 'principal' })}</div>
${modal('m-cs-repo', tr("Agregar repo"), html`<form method="post" action="/panel/fuentes/cloudstream/repo" style="display:flex;flex-direction:column;gap:14px">${campoTexto({ nombre: 'url', etiqueta: tr("Enlace del repo"), auto: 'off', requerido: true, ayuda: tr("Enlace https:// o cloudstreamrepo://") })}${conexion('cs-nuevo', undefined, general)}<span class="ax-ayuda">${tr("Los plugins son programas de terceros. Se ejecutan aislados, sin acceso a tus datos.")}</span><div style="display:grid">${boton(tr("Agregar"), { variante: 'principal', tipo: 'submit' })}</div></form>`)}
${g.repos.length ? html`${titulo(tr("Repos"))}<div style="border-top:1px solid var(--linea)">${g.repos.map((r, i) => { const n = g.plugins.filter((p) => p.repo === r.id).length; return html`<div class="ax-fila-lista"><div style="flex:1;min-width:0"><span style="display:block;color:var(--tinta);font-weight:500;overflow-wrap:anywhere">${r.nombre}</span><span class="ax-ayuda" style="display:block">${n === 1 ? tr("1 plugin instalado") : tr("{0} plugins instalados", n)}</span></div>
<div style="display:grid;grid-template-columns:repeat(2,minmax(76px,1fr));gap:8px">${boton(tr("Plugins"), { href: `${RUTA}&repo=${r.id}`, chico: true })}${abrir(tr("Editar"), `m-csr-${i}`, { chico: true })}</div></div>
${modal(`m-csr-${i}`, r.nombre, html`<p class="ax-ayuda" style="margin:0 0 12px;overflow-wrap:anywhere">${r.url}</p>${h.salidas().lista.length ? html`<form method="post" action="/panel/fuentes/cloudstream/repo" style="display:flex;flex-direction:column;gap:14px;margin-bottom:8px">${oculto('id', r.id)}${conexion(`cs-r-${i}`, r.salida, general)}<div style="display:grid">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>` : ''}
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px"><form method="post" action="/panel/fuentes/cloudstream/actualizar" style="display:grid">${oculto('repo', r.id)}${boton(tr("Actualizar plugins"), { tipo: 'submit' })}</form>
<form method="post" action="/panel/fuentes/cloudstream/quitar-repo" style="display:grid" data-confirmar="${tr("¿Quitar {0} y sus plugins?", r.nombre)}">${oculto('repo', r.id)}${boton(tr("Quitar"), { tipo: 'submit', variante: 'peligro' })}</form></div>`)}`; })}</div>` : ''}
${g.plugins.length ? html`${titulo(tr("Plugins instalados"))}<div style="border-top:1px solid var(--linea)">${g.plugins.map((p, i) => { const repo = g.repos.find((r) => r.id === p.repo); return html`<div class="ax-fila-lista"><div style="flex:1;min-width:0"><span style="display:block;color:${p.activo ? 'var(--tinta)' : 'var(--tinta-3)'};font-weight:500">${p.nombre}</span><span class="ax-ayuda" style="display:block;white-space:normal">${nombreIdioma(p.idioma)} · v${p.version}${p.motivo ? html` · ${motivos()[p.motivo] ?? tr("No se pudo ejecutar.")}` : ''}</span></div>${estadoPlugin(p)}${abrir(tr("Editar"), `m-csp-${i}`, { chico: true })}</div>
${modal(`m-csp-${i}`, p.nombre, html`<form method="post" action="/panel/fuentes/cloudstream/guardar" style="display:flex;flex-direction:column;gap:14px">${oculto('id', p.id)}${oculto('activo', '0')}${h.casilla('activo', tr("Activo"), p.activo)}${conexion(`cs-p-${i}`, p.salida, repo?.salida ? h.nombreSalida(repo.salida) : general)}<div style="display:grid">${boton(tr("Guardar"), { variante: 'principal', tipo: 'submit' })}</div></form>
<form method="post" action="/panel/fuentes/cloudstream/quitar" style="display:grid;margin-top:8px" data-confirmar="${tr("¿Quitar {0}?", p.nombre)}">${oculto('id', p.id)}${boton(tr("Quitar"), { tipo: 'submit', variante: 'peligro' })}</form>`)}`; })}</div>
<p class="ax-ayuda" style="margin-top:12px">${tr("Sus listas se agregan en Catálogos › Biblioteca › De un addon.")}</p>` : g.repos.length ? html`<p class="ax-vacio">${tr("Abre un repo para elegir sus plugins.")}</p>` : html`<p class="ax-vacio">${tr("Sin repos.")}</p>`}`;
  }
  if (!a) return { seccion, usan: () => [] as string[] };

  /** Instala una oferta conservando lo elegido antes. */
  const instalar = async (repo: string, x: Oferta) => {
    const previo = a.guardado().plugins.find((p) => p.id === x.id);
    const p: Plugin = { id: x.id, repo, interno: x.interno, nombre: x.nombre, url: x.url, hash: x.hash, version: x.version, idioma: x.idioma, tipos: x.tipos, activo: previo?.activo ?? true, salida: previo?.salida };
    const sinSalida = !a.guardado().repos.some((r) => r.id === repo); if (sinSalida) throw new Error('repo');
    const r = await a.cs.instalar(p), g = a.guardado(), final = { ...p, ...r }, i = g.plugins.findIndex((y) => y.id === p.id);
    if (i >= 0) g.plugins[i] = final; else g.plugins.push(final);
    a.guardar(g);
    return final;
  };
  const ruta = (nombre: string, fn: (b: Record<string, string>, rep: FastifyReply) => Promise<unknown>) =>
    app.post<{ Body: Record<string, string> }>(`/panel/fuentes/cloudstream/${nombre}`, async (req, rep) => {
      if (!h.esAdmin()) return rep.code(404).send();
      try { return await fn(req.body ?? {}, rep); } catch (e: any) { req.log.warn({ err: e?.message }, `cloudstream: ${nombre}`); return volver(rep, tr("No se pudo completar. Intenta de nuevo.")); }
    });
  ruta('repo', async (b, rep) => {
    const g = a.guardado(), previo = g.repos.find((r) => r.id === b.id), salida = salidaValida(b.salida);
    if (previo) { previo.salida = salida; a.guardar(g); repos.delete(previo.url); g.plugins.filter((p) => p.repo === previo.id).forEach((p) => a.cs.olvidarFallos(p.id)); h.cambio(tr("Cambió el repo {0}", previo.nombre)); return volver(rep); }
    const url = enlaceRepo(b.url ?? '');
    if (!url) return volver(rep, tr("El enlace debe empezar con https:// o cloudstreamrepo://"));
    const id = idRepo(url);
    if (g.repos.some((r) => r.id === id)) return volver(rep, undefined, `&repo=${id}`);
    let r; try { r = await leer(url, salida, true); } catch { return volver(rep, tr("Ese enlace no es de un repo de CloudStream o no responde.")); }
    const actual = a.guardado(); actual.repos.push({ id, nombre: r.nombre, url, salida }); a.guardar(actual);
    h.cambio(tr("Agregó el repo {0}", r.nombre));
    return volver(rep, undefined, `&repo=${id}`);
  });
  ruta('instalar', async (b, rep) => {
    const repo = a.guardado().repos.find((r) => r.id === b.repo), x = repo && (await leer(repo.url, repo.salida)).plugins.find((p) => p.id === b.plugin);
    if (!repo || !x) return volver(rep);
    const p = await instalar(repo.id, x); h.cambio(tr("Instaló el plugin {0}", p.nombre));
    return volver(rep, p.motivo ? tr("{0} no es compatible. {1}", p.nombre, motivos()[p.motivo] ?? tr("No se pudo ejecutar.")) : tr("{0} instalado.", p.nombre), `&repo=${repo.id}&q=${encodeURIComponent(b.q ?? '')}&idioma=${encodeURIComponent(b.idioma ?? '')}`);
  });
  ruta('actualizar', async (b, rep) => {
    const repo = a.guardado().repos.find((r) => r.id === b.repo); if (!repo) return volver(rep);
    const oferta = (await leer(repo.url, repo.salida, true)).plugins; let n = 0;
    for (const p of a.guardado().plugins.filter((y) => y.repo === repo.id)) { const x = oferta.find((y) => y.id === p.id); if (x && (x.version > p.version || x.hash !== p.hash)) { await instalar(repo.id, x); n++; } }
    if (n) h.cambio(tr("Actualizó los plugins de {0}", repo.nombre));
    return volver(rep, n ? (n === 1 ? tr("1 plugin actualizado.") : tr("{0} plugins actualizados.", n)) : tr("Todo está al día."));
  });
  ruta('guardar', async (b, rep) => {
    const g = a.guardado(), p = g.plugins.find((x) => x.id === b.id); if (!p) return volver(rep);
    p.activo = b.activo === '1'; if (b.salida !== undefined) p.salida = salidaValida(b.salida);
    a.guardar(g); a.cs.olvidarFallos(p.id); h.cambio(tr("Cambió el plugin {0}", p.nombre));
    return volver(rep);
  });
  ruta('quitar', async (b, rep) => {
    const g = a.guardado(), p = g.plugins.find((x) => x.id === b.id); if (!p) return volver(rep);
    g.plugins = g.plugins.filter((x) => x !== p); a.guardar(g); await a.cs.quitar(p.id); h.cambio(tr("Quitó el plugin {0}", p.nombre));
    return volver(rep);
  });
  ruta('quitar-repo', async (b, rep) => {
    const g = a.guardado(), r = g.repos.find((x) => x.id === b.repo); if (!r) return volver(rep);
    const suyos = g.plugins.filter((p) => p.repo === r.id);
    g.repos = g.repos.filter((x) => x !== r); g.plugins = g.plugins.filter((p) => p.repo !== r.id); a.guardar(g);
    for (const p of suyos) await a.cs.quitar(p.id);
    h.cambio(tr("Quitó el repo {0}", r.nombre));
    return volver(rep);
  });
  /** Qué usa una salida, para no quitarla sin cambiar antes lo que depende de ella. */
  const usan = (id: string) => { const g = a.guardado(); return [...g.repos, ...g.plugins].filter((x) => x.salida === id).map((x) => x.nombre); };
  return { seccion, usan };
}
