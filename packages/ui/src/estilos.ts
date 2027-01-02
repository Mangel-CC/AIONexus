/** Hoja de estilos del sistema de diseño (docs/diseno/tokens.json). Monocromo, un acento de estado. */
export const FUENTES = '/fuentes/panel.css';

export const ESTILOS = `
:root{--fondo:#070708;--superficie:rgba(255,255,255,.04);--activo:rgba(255,255,255,.07);--hover:rgba(255,255,255,.04);
--linea:rgba(255,255,255,.07);--linea-suave:rgba(255,255,255,.05);--tecla:rgba(255,255,255,.08);
--tinta:#ededee;--tinta-2:#b9b9bf;--tinta-3:#8f8f96;--tinta-4:#7d7d85;--invertido:#ededee;--en-invertido:#070708;
--estado:#ffb25c;--peligro:#ff6b5e;--luz:rgba(255,170,90,.12);
--marca:Unbounded,Geist,system-ui,sans-serif;--sans:Geist,system-ui,sans-serif;--mono:"Geist Mono",ui-monospace,monospace;color-scheme:dark}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:var(--fondo);color:var(--tinta);font:14px/20px var(--sans);-webkit-font-smoothing:antialiased}
a{color:inherit}
/* Sin el cuadro azul que Chrome pinta al tocar; en su lugar, lo tocado se atenúa un instante. */
a,button,summary,label,tr{-webkit-tap-highlight-color:transparent}
a:active,button:active{opacity:.7}
.ax-actividad{display:grid;grid-template-columns:44px auto minmax(0,1fr);gap:0 12px;align-items:baseline;color:var(--tinta-2)}
.ax-actividad>*{padding:8px 0}
.ax-actividad b{color:var(--tinta);font-weight:500}
#detalle{scroll-margin-top:12px}
:where(a,button,input,select,label.ax-opcion):focus-visible{outline:2px solid var(--tinta);outline-offset:2px}
.ax-app{position:relative;display:flex;min-height:100vh;overflow-x:hidden;overflow-x:clip}
.ax-muestras{position:sticky;top:0;z-index:2;background:var(--fondo);border-bottom:1px solid var(--linea);padding:12px 0 10px;margin:8px 0 0}
.ax-muestras div{display:flex;gap:12px}
.ax-muestras img{width:min(150px,44%);aspect-ratio:2/3;object-fit:cover;border-radius:8px;background:var(--superficie);transition:opacity .15s}
.ax-muestras img.ax-espera{opacity:.45}
.ax-muestras p{margin:8px 0 0}
.ax-muestras .ax-muestra-ancha{width:100%;aspect-ratio:16/9;max-height:34dvh;object-fit:contain}
.ax-luz{position:absolute;left:40%;top:-420px;width:1100px;height:700px;border-radius:50%;background:radial-gradient(closest-side,var(--luz),transparent);pointer-events:none}
.ax-lateral{position:sticky;top:0;align-self:flex-start;height:100vh;flex:0 0 248px;padding:20px 12px;border-right:1px solid var(--linea);display:flex;flex-direction:column;gap:22px}
.ax-logo{display:flex;align-items:center;gap:10px;padding:0 10px;font:700 15px/20px var(--marca);letter-spacing:-.02em;text-decoration:none}
.ax-logo img{width:22px;height:22px;flex:0 0 22px;display:block}
.ax-nav{display:flex;flex-direction:column;gap:2px}
.ax-menu{display:flex;align-items:center;gap:10px;height:34px;padding:0 10px;border-radius:8px;text-decoration:none;color:#9a9aa1;transition:background .12s}
.ax-menu:hover{background:var(--hover);color:var(--tinta)}
.ax-menu[aria-current=page]{background:var(--activo);color:var(--tinta)}
.ax-rotulo{margin:0;font-size:12px;line-height:16px;font-weight:500;color:var(--tinta-4)}
.ax-pie{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px;border-radius:10px;border:1px solid var(--linea)}
.ax-principal{position:relative;flex:1;min-width:0;display:flex;flex-direction:column}
.ax-barra{display:flex;align-items:center;gap:16px;height:60px;padding:0 32px;border-bottom:1px solid var(--linea)}
.ax-barra .ax-hueco{flex:1}
/* Sin acción, la barra solo hace falta en celular (ahí lleva el logo). */
.ax-barra--sola{display:none}
.ax-buscador{flex:1;max-width:520px;display:flex;align-items:center;gap:10px;height:36px;padding:0 12px;border-radius:9px;background:var(--superficie);border:1px solid var(--linea);color:var(--tinta-3)}
.ax-buscador input{all:unset;flex:1;font-size:13px;color:var(--tinta)}
.ax-buscador input::placeholder{color:var(--tinta-3)}
.ax-cuerpo{flex:1;display:flex;min-height:0}
.ax-seccion{flex:1;min-width:0;padding:32px}
.ax-detalle{flex:0 0 380px;min-width:0;padding:32px;border-left:1px solid var(--linea);display:flex;flex-direction:column;gap:22px}
.ax-titulo{margin:0;font:700 28px/34px var(--marca);letter-spacing:-.045em}
.ax-titulo-2{margin:0;font:600 20px/26px var(--marca);letter-spacing:-.035em}
.ax-sub{margin:6px 0 24px;color:var(--tinta-3)}
.ax-ayuda{font-size:12px;line-height:16px;color:var(--tinta-3)}
.ax-mono{font-family:var(--mono);font-size:12px}
.ax-boton{all:unset;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-align:center;gap:8px;height:34px;padding:0 14px;border-radius:8px;font-size:13px;font-weight:500;color:var(--tinta);background:var(--tecla);transition:background .12s;white-space:nowrap}
.ax-boton:hover{background:var(--activo)}
.ax-boton--principal{background:var(--invertido);color:var(--en-invertido);font-weight:600}
.ax-boton--principal:hover{background:var(--invertido);opacity:.9}
.ax-boton--texto{background:transparent;color:var(--tinta-2);padding:0 4px}
.ax-boton--peligro{background:transparent;color:var(--peligro);padding:0 4px}
.ax-boton--chico{height:28px;padding:0 10px;font-size:12px}
.ax-boton[disabled]{opacity:.4;cursor:not-allowed}
.ax-interruptor{all:unset;cursor:pointer;position:relative;flex:0 0 36px;width:36px;height:20px;border-radius:999px;background:rgba(255,255,255,.14);transition:background .12s}
.ax-interruptor::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--tinta-3);transition:transform .12s}
.ax-interruptor[aria-checked=true]{background:var(--invertido)}
.ax-interruptor[aria-checked=true]::after{transform:translateX(16px);background:var(--en-invertido)}
.ax-ajuste{display:flex;justify-content:space-between;align-items:center;gap:16px}
.ax-ajuste>span{display:flex;flex-direction:column;gap:2px}
.ax-ajustes{display:flex;flex-direction:column;gap:12px;padding-top:18px;border-top:1px solid var(--linea)}
.ax-avatar{display:grid;place-items:center;flex:0 0 auto;width:30px;height:30px;border-radius:9px;font:700 12px/1 var(--marca);background:var(--tecla);color:#cfcfd4}
.ax-avatar--activo{background:var(--invertido);color:var(--en-invertido)}
.ax-avatar--chico{width:18px;height:18px;border-radius:6px;font-size:10px}
.ax-avatar--grande{width:48px;height:48px;border-radius:14px;font-size:20px}
.ax-estado{display:inline-flex;align-items:center;gap:8px;font-size:12px;color:var(--tinta-3)}
.ax-estado::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--estado)}
.ax-estado--apagado::before{background:var(--tinta-4)}
.ax-estado--error{color:var(--peligro)}.ax-estado--error::before{background:var(--peligro)}
.ax-tabla{width:100%;border-collapse:collapse}
.ax-tabla th{text-align:left;font-size:12px;font-weight:500;color:var(--tinta-4);padding:10px 12px;border-top:1px solid var(--linea);border-bottom:1px solid var(--linea)}
.ax-tabla td{height:58px;padding:0 12px;white-space:nowrap;border-bottom:1px solid var(--linea-suave);color:var(--tinta-2)}
.ax-tabla tbody tr:hover td{background:var(--hover)}
.ax-tabla tbody tr:has(a.ax-nombre){cursor:pointer}
.ax-tabla tr[aria-selected=true] td{background:var(--superficie)}
.ax-tabla .ax-nombre{display:flex;align-items:center;gap:12px;color:var(--tinta);font-weight:500;text-decoration:none}
.ax-tabla td.ax-num{text-align:right;font-family:var(--mono);font-size:13px}
.ax-barras{display:flex;align-items:flex-end;gap:3px;height:22px;width:100%;max-width:220px}
.ax-barras i{flex:1;border-radius:2px;background:rgba(255,255,255,.28)}
.ax-barras i.ax-barra-vacia{background:var(--linea)}
.ax-barras i.ax-barra-error{background:var(--peligro)}
.ax-datos{margin:0;display:grid;grid-template-columns:110px minmax(0,1fr);gap:12px}
.ax-datos dt{color:var(--tinta-3)}.ax-datos dd{margin:0}
/* Ningún campo ensancha su rejilla por un texto largo. */
[style*="display:grid"]>*,fieldset{min-width:0}
.ax-campo{display:flex;flex-direction:column;gap:8px;min-width:0}
.ax-campo>label,.ax-campo>legend{padding:0;font-size:13px;font-weight:500}
fieldset.ax-campo{border:0;margin:0;padding:0}
.ax-entrada{all:unset;box-sizing:border-box;min-width:0;max-width:100%;height:36px;padding:0 12px;border-radius:9px;background:var(--superficie);border:1px solid var(--linea);font-size:14px;color:var(--tinta)}
select.ax-entrada{appearance:none;text-overflow:ellipsis;cursor:pointer;line-height:34px;padding-right:36px;background:var(--superficie) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238f8f96' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 12px center}
select.ax-entrada option{background:#141416;color:var(--tinta)}
.ax-opciones{display:grid;gap:8px}
.ax-opcion{cursor:pointer;display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:9px;border:1px solid var(--linea)}
.ax-opcion input{position:absolute;opacity:0;pointer-events:none}
.ax-opcion:has(input:checked){border-color:var(--tinta);background:var(--linea-suave)}
.ax-opcion:has(input:focus-visible){outline:2px solid var(--tinta);outline-offset:2px}
.ax-opcion b{font-weight:500}.ax-opcion small{font-size:12px;color:var(--tinta-3)}
.ax-copiable{min-width:0;display:flex;align-items:center;gap:8px;padding:8px 8px 8px 12px;border-radius:9px;background:var(--superficie);border:1px solid var(--linea)}
.ax-copiable span{flex:1;min-width:0;color:var(--tinta-2);white-space:normal;overflow-wrap:anywhere}
.ax-aviso{padding:10px 12px;border-radius:9px;border:1px solid var(--linea);color:var(--tinta-2);font-size:13px}
.ax-aviso--error{border-color:rgba(255,107,94,.4);color:var(--peligro)}
.ax-vacio{padding:48px 0;color:var(--tinta-3)}
.ax-entrar{min-height:100vh;display:grid;place-items:center;position:relative;overflow:hidden}
.ax-entrar .ax-boton{justify-content:center}
.ax-nav-movil{display:none}
[hidden]{display:none!important}
.ax-pie-movil{display:none}
.ax-modal{border:1px solid var(--linea);border-radius:14px;background:var(--fondo);color:var(--tinta);padding:0;width:min(560px,calc(100vw - 24px));max-height:calc(100dvh - 48px)}
.ax-modal::backdrop{background:rgba(0,0,0,.65)}
.ax-modal-cab{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid var(--linea);background:var(--fondo)}
.ax-modal-cab h2{margin:0;font-size:15px;font-weight:600}
.ax-modal-cuerpo{padding:16px 18px 20px}
.ax-fila-lista{display:flex;align-items:center;gap:12px;min-height:60px;border-bottom:1px solid var(--linea-suave);padding:6px 0}
.ax-pestanas{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:4px;padding:4px;margin:20px 0 24px;border:1px solid var(--linea);border-radius:10px;max-width:640px}
.ax-pestanas a{display:flex;align-items:center;justify-content:center;text-align:center;min-height:36px;padding:4px 6px;border-radius:7px;font-size:13px;line-height:16px;font-weight:500;color:var(--tinta-3);text-decoration:none}
@media(max-width:560px){.ax-pestanas--filas{grid-template-columns:repeat(3,minmax(0,1fr))}}
.ax-pestanas a[aria-current=page]{background:var(--activo);color:var(--tinta)}
.ax-logo-movil{display:none}
.ax-entrar form{position:relative;width:340px;display:flex;flex-direction:column;gap:18px}
/* Con barra lateral + detalle, la tabla se quedaba sin espacio y se montaba sobre el detalle (celular en horizontal). */
.ax-seccion{overflow-x:auto}
@media (max-width:1360px){.ax-cuerpo .ax-tabla .ax-sec{display:none}}
@media (max-width:1000px){.ax-tabla .ax-sec{display:none}}
@media (max-width:1100px){.ax-cuerpo{flex-direction:column}.ax-detalle{flex-basis:auto;border-left:0;border-top:1px solid var(--linea)}}
@media (max-width:860px){.ax-lateral{display:none}
.ax-barra,.ax-barra--sola{display:flex;height:56px;flex:0 0 56px}
.ax-actividad{grid-template-columns:44px minmax(0,1fr)}.ax-actividad b{padding-bottom:0}.ax-actividad .ax-que{grid-column:2;padding-top:0}
.ax-pie-movil{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:32px 20px 24px;padding:12px 14px;border:1px solid var(--linea);border-radius:10px}
.ax-logo-movil{display:flex;align-items:center;gap:10px;padding:8px 0;white-space:nowrap;font:700 15px/20px var(--marca);letter-spacing:-.02em;color:var(--tinta);text-decoration:none}
.ax-nav-movil{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:4px;padding:8px 12px calc(8px + env(safe-area-inset-bottom));border-top:1px solid var(--linea);position:fixed;left:0;right:0;bottom:0;z-index:20;background:rgba(10,10,11,.92);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.ax-principal{padding-bottom:calc(76px + env(safe-area-inset-bottom))}
.ax-nav-movil a{display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 0;border-radius:8px;font-size:11px;line-height:14px;color:#9a9aa1;text-decoration:none}
.ax-nav-movil a[aria-current=page]{background:var(--activo);color:var(--tinta)}
.ax-tabla .ax-sec{display:none}
.ax-opciones{grid-template-columns:repeat(2,minmax(0,1fr))!important}.ax-cuerpo{flex-direction:column}.ax-detalle{border-left:0;border-top:1px solid var(--linea)}.ax-barra,.ax-seccion,.ax-detalle{padding-left:16px;padding-right:16px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;
