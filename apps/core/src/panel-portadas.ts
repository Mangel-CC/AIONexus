import { tr, porIdioma } from '@aionexus/ui';
import { claveCatalogo as clave } from './catalogos.js';
import { html, aviso, boton, campoTexto, selector, copiable } from '@aionexus/ui';
import { configurar, estilos, fuentes, genero, importar, limites, type Catalogo, type Portada, type Portadas } from '@aionexus/portadas';

type Opcion = Catalogo & { name: string };
type Datos = Record<string,string>;
const ruta = '/panel/portadas';

const campos = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:14px';
const fila = 'display:flex;gap:10px;flex-wrap:wrap;align-items:center';
const acciones = (texto: string, accion: string, principal = false) => boton(texto,{
  tipo:'submit', variante:principal ? 'principal' : 'normal', atributos:{ name:'accion',value:accion },
});

export function formularioPortada(b: Datos, disponibles: Opcion[]) {
  if (b.accion === 'importar') return importar(b.enlace,disponibles);
  const catalogos: Catalogo[] = [];
  for (let i=0; i<12; i++) {
    const valor = b['catalogo'+i];
    if (!valor) continue;
    const c = disponibles.find(x=>clave(x) === valor);
    if (!c) throw Error(tr("Revisa los catálogos del perfil."));
    catalogos.push({type:c.type,id:c.id,...genero(b['genero'+i] ?? '')});
  }
  const q = new URLSearchParams();
  for (const [k,v] of Object.entries(b)) if (k.startsWith('op_') && typeof v === 'string' && v.trim())
    q.set(k.slice(3), k.endsWith('color') || k === 'op_bg' ? v.trim().replace(/^#/, '') : v.trim());
  const modo = b.estilo === 'cover' ? 'cover' : 'render';
  if (modo === 'render') {
    q.set('preset',b.estilo);
    for (const k of ['pick','notext','plate','bgscale','platecolor','plateopacity','platesize','plateslant','platefade','plateblur','logo','logoscale','logox','logoy','logoangle']) q.delete(k);
  } else for (const k of ['cols','gap','rot','radius','stagger','scale','limit','exclude']) q.delete(k);
  const avisos: string[] = [];
  return { portada:configurar(modo,catalogos,q,avisos), avisos };
}

const nombres = porIdioma((): Record<string,string> => ({
  w:tr("Ancho"),h:tr("Alto"),ow:tr("Ancho de salida"),pick:tr("Posición"),limit:tr("Máximo de imágenes"),cols:tr("Columnas"),
  gap:tr("Separación"),rot:tr("Giro"),radius:tr("Radio"),stagger:tr("Desfase"),scale:tr("Zoom del mosaico"),
  darken:tr("Oscurecer"),vignette:tr("Viñeta"),fade:tr("Degradado"),bgscale:tr("Zoom de fondo"),
  textsize:tr("Tamaño del título"),textx:tr("Posición horizontal"),texty:tr("Posición vertical"),textangle:tr("Giro del texto"),
  textshadow:tr("Sombra"),plateopacity:tr("Opacidad"),platesize:tr("Grosor"),plateslant:tr("Inclinación"),platefade:tr("Difuminado"),
  plateblur:tr("Desenfoque"),logoscale:tr("Tamaño del logo"),logox:tr("Logo horizontal"),logoy:tr("Logo vertical"),logoangle:tr("Giro del logo"),
}));

function editor(perfil:string, opciones:Opcion[], p:Portada, id:string, foto:string, pedir:boolean) {
  const o = p.opciones;
  const numero = (k:string, inicial = '') => {
    const [min,max] = limites[k];
    return html`<label class="ax-campo">${nombres()[k]}<input class="ax-entrada" type="number" name="op_${k}" value="${o[k] ?? inicial}" min="${min}" max="${max}" placeholder="${min} – ${max}" step="${['w','h','ow','limit','pick','cols'].includes(k)?'1':'any'}"></label>`;
  };
  const varios = (s:string) => s.split(' ').map(k=>numero(k));
  const elegir = (k:string, etiqueta:string, items:[string,string][]) => selector({nombre:'op_'+k, etiqueta, items,valor:o[k]});
  const texto = (k:string,etiqueta:string) => campoTexto({nombre:'op_'+k,etiqueta,valor:o[k]});
  const opcionesCat: [string,string][] = opciones.map(x=>[clave(x),x.name+' · '+(x.type === 'movie' ? tr("Películas") : x.type === 'series' ? 'Series' : x.type)]);
  const lista = (i:number,c?:Catalogo) => html`<div style="${campos}">
    ${selector({nombre:'catalogo'+i,etiqueta:i?tr("Otro catálogo"):tr("Catálogo"),items:[['',i?tr("Ninguno"):tr("Elegir…")],...opcionesCat],valor:c ? clave(c):''})}
    ${campoTexto({nombre:'genero'+i,etiqueta:tr("Género opcional"),valor:c?.genre})}</div>`;
  const detalle = (titulo:string,contenido:ReturnType<typeof html>) => html`<details><summary style="cursor:pointer;font-weight:500;padding:10px 0">${titulo}</summary><div style="${campos};margin:8px 0">${contenido}</div></details>`;
  return html`<div class="ax-muestras" id="muestra-portada" style="margin-bottom:16px"><img class="ax-muestra-ancha"${foto ? html` src="${foto}"` : ''} data-muestra="${ruta}/${encodeURIComponent(perfil)}/vista" alt="">
    <p class="ax-ayuda" role="status" data-estado>${p.catalogos.length || o.imgs ? tr("Vista previa. Los cambios se aplican al guardar.") : tr("Elige un catálogo para ver la portada.")}</p></div>
  <form action="${ruta}/${encodeURIComponent(perfil)}" method="post" data-muestras="muestra-portada"${pedir ? html` data-pedir` : ''} style="display:grid;gap:16px;min-width:0">
    <input type="hidden" name="portada" value="${id}">
    ${lista(0,p.catalogos[0])}
    ${p.catalogos.slice(1).map((c,i)=>lista(i+1,c))}
    ${p.catalogos.length < 12 ? html`<details><summary style="cursor:pointer">${tr("Combinar catálogos")}</summary>${lista(Math.max(1,p.catalogos.length))}</details>` : ''}
    <div style="${campos}">
      ${selector({nombre:'estilo',etiqueta:tr("Estilo"),items:Object.entries(estilos),valor:p.modo==='cover'?'cover':o.preset})}
      ${texto('text',tr("Título opcional"))}
      ${numero('w','1920')}${numero('h','1080')}
      ${elegir('type',tr("Imágenes"),[['',tr("Según el estilo")],['poster',tr("Pósteres")],['backdrop',tr("Fondos")]])}
      ${elegir('ofmt',tr("Formato"),[['webp','WebP'],['jpeg','JPEG'],['jpg','JPG'],['png','PNG']])}
    </div>
    ${detalle(tr("Composición"),html`${varios('ow darken vignette fade')}${texto('bg',tr("Fondo (hex)"))}`)}
    ${detalle(tr("Mosaico"),html`${varios('limit cols gap rot radius stagger scale')}${texto('exclude',tr("Excluir por ID"))}${texto('imgs',tr("Imágenes fijas (rutas de TMDB)"))}`)}
    ${detalle(tr("Imagen única"),html`${varios('pick bgscale')}${elegir('notext',tr("Fondo sin texto"),[['0',tr("Preferir original")],['1',tr("Preferir sin texto")]])}
      ${elegir('plate',tr("Franja"),[['none',tr("Ninguna")],['top',tr("Arriba")],['bottom',tr("Abajo")],['left',tr("Izquierda")],['right',tr("Derecha")]])}
      ${texto('platecolor',tr("Color de franja (hex)"))}${varios('plateopacity platesize plateslant platefade plateblur')}
      ${texto('logo',tr("Logo (ruta de TMDB o enlace de ImageKit)"))}${varios('logoscale logox logoy logoangle')}`)}
    ${detalle(tr("Tipografía"),html`${elegir('font',tr("Fuente"),fuentes.map(f=>[f,f]))}${elegir('textbold',tr("Peso"),[['1',tr("Negrita")],['0','Normal']])}
      ${texto('textcolor',tr("Color del título (hex)"))}${varios('textsize textx texty textangle textshadow')}`)}
    <div style="${fila}">${acciones(id?tr("Guardar cambios"):tr("Crear portada"),'guardar',true)}</div>
  </form>`;
}

/** Muestra de la portada con lo que hay en el formulario, sin guardar. */
export async function muestraPortada(motor:Portadas, perfil:string, disponibles:Opcion[], b:Datos, corte:AbortSignal) {
  if (!b.op_imgs?.trim() && !Object.keys(b).some(k=>/^catalogo\d+$/.test(k) && b[k])) return { motivo:tr("Elige un catálogo para ver la portada.") };
  let p: Portada;
  try { p = formularioPortada({ ...b, accion:'previa' },disponibles).portada; }
  catch (e) { return { motivo:e instanceof Error && e.name === 'Error' && !('code' in e) ? tr(e.message).replace(/\((\w+)\)/,(t,k)=>nombres()[k] ? '('+nombres()[k]+')' : t) : tr("Revisa el enlace y los campos.") }; }
  return await motor.previa(perfil,p,corte).catch(()=>null) ?? { motivo:tr("No se pudo generar la vista previa. Revisa el catálogo.") };
}

export async function vistaPortadas(motor:Portadas, base:string, perfil:string, disponibles:Opcion[], id:string, b?:Datos) {
  const guardadas = motor.listar(perfil);
  const actual = guardadas.find(f=>f.id===id);
  const volver = ruta+'?perfil='+encodeURIComponent(perfil);
  const accion = ruta+'/'+encodeURIComponent(perfil);
  if (id && !actual) return { error:404 as const };
  if (b?.accion === 'borrar' && actual) {
    motor.borrar(perfil,id);
    return { volver, cambio:tr("Eliminó una portada") };
  }
  let p: Portada = actual?.portada ?? {modo:'render',catalogos:[],opciones:{}};
  let mensaje = '', error = false;
  if (b) {
    try {
      const r = formularioPortada(b,disponibles);
      p = r.portada;
      if (r.avisos.length) mensaje = tr("Se omitieron estos parámetros · ")+r.avisos.join(', ');
      else if (b.accion === 'guardar') {
        motor.guardar(perfil,p,id);
        return { volver, cambio:id?tr("Editó una portada"):tr("Creó una portada") };
      }
      if (b.accion === 'importar' && !mensaje) mensaje = tr("Opciones importadas. Revisa y guarda la portada.");
    } catch (e) {
      mensaje = e instanceof Error && e.name === 'Error' && !('code' in e) ? e.message : tr("Revisa el enlace y los campos.");
      error = true;
    }
  }
  const contenido = html`<div style="max-width:760px">
    ${mensaje ? aviso(mensaje,error):''}
    <div style="${fila};justify-content:space-between;margin:20px 0">
      <h2 style="font-size:18px;margin:0">${id?tr("Editar portada"):tr("Portadas")}</h2>
      ${id || b ? boton(tr("Volver"),{href:volver,chico:true}):boton(tr("Nueva portada"),{href:'#editor-portada',chico:true})}
    </div>
    ${!id && !b ? html`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:18px">
    ${guardadas.map(f=>{
      const url = base+'/portadas/'+f.id;
      const cat = f.portada.catalogos[0];
      const titulo = f.portada.opciones.text || (cat && disponibles.find(x=>clave(x)===clave(cat))?.name) || tr("Portada");
      return html`<article style="min-width:0;border:1px solid var(--linea);padding:14px;border-radius:14px">
      <img src="/portadas/${f.id}?v=${f.revision}" loading="lazy" alt="${titulo}" style="width:100%;aspect-ratio:16/9;object-fit:contain;background:var(--activo);border-radius:8px">
      <h3 style="font-size:15px;overflow-wrap:anywhere">${titulo}</h3>${copiable(url)}
      <form action="${accion}" method="post" style="${fila};margin:12px 0 0" data-confirmar="${tr("¿Eliminar la portada y desactivar su enlace?")}">
      <input type="hidden" name="portada" value="${f.id}">${boton(tr("Editar"),{href:volver+'&editar='+f.id,chico:true})}
      ${boton(tr("Eliminar"),{tipo:'submit',chico:true,atributos:{name:'accion',value:'borrar'}})}</form></article>`;
    })}</div>`:''}
    <div id="editor-portada" style="margin:30px 0;scroll-margin-top:20px">
    ${disponibles.length ? html`<details style="margin-bottom:20px"><summary style="cursor:pointer;font-weight:500;padding:12px 0">${tr("Importar desde Mosaiq")}</summary>
      <form action="${accion}" method="post" style="display:grid;gap:12px">
      <input type="hidden" name="portada" value="${id}">${campoTexto({nombre:'enlace',etiqueta:tr("Enlace completo de Mosaiq"),tipo:'url',auto:'off',requerido:true,ayuda:tr("Solo se leen las opciones del enlace.")})}
      <div>${acciones(tr("Importar"),'importar')}</div></form></details>
      ${editor(perfil,disponibles,p,id,actual ? '/portadas/'+id+'?v='+actual.revision : '',!!b && !!(p.catalogos.length || p.opciones.imgs))}` : aviso(tr("Activa un catálogo de películas o series para empezar."))}
    </div></div>`;
  return { contenido };
}
