import { tr } from './i18n.js';
/** Script mínimo del navegador: copiar, interruptores, confirmaciones y buscador de la tabla. */
export const CLIENTE = () => `
document.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-copiar]');
  if (c) { try { await navigator.clipboard.writeText(c.dataset.copiar); const t = c.textContent; c.textContent = ${JSON.stringify(tr("Copiado"))}; setTimeout(() => c.textContent = t, 1500); } catch { prompt(${JSON.stringify(tr("Copia el enlace:"))}, c.dataset.copiar); } return; }
  const f = e.target.closest('.ax-interruptor:not([data-accion])');
  if (f) { const v = f.getAttribute('aria-checked') !== 'true'; f.setAttribute('aria-checked', v); const h = f.nextElementSibling; if (h && h.type === 'hidden') h.value = v ? '1' : '0'; return; }
  const s = e.target.closest('.ax-interruptor[data-accion]');
  if (s) {
    const valor = s.getAttribute('aria-checked') !== 'true';
    s.setAttribute('aria-checked', valor); s.disabled = true;
    const r = await fetch(s.dataset.accion, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clave: s.dataset.clave, valor }) }).catch(() => null);
    s.disabled = false;
    if (!r || !r.ok) { s.setAttribute('aria-checked', !valor); alert(${JSON.stringify(tr("No se pudo guardar el cambio."))}); }
    else if (s.dataset.recargar) location.reload();
  }
});
document.addEventListener('toggle', (e) => { const d = e.target; if (d.tagName === 'DETAILS') { const f = d.closest('div').parentElement.querySelector('form.ax-llave'); if (f) { f.style.display = d.open ? 'flex' : 'none'; if (d.open) f.querySelector('input[type=password]')?.focus(); } } }, true);
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-vista]'); if (!b) return;
  const f = b.closest('form'); const v = document.getElementById('vista');
  const r = await fetch(b.dataset.vista, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: f.elements.name.value, description: f.elements.description.value }) });
  const d = await r.json().catch(() => ({ error: ${JSON.stringify(tr("Sin respuesta"))} }));
  v.hidden = false;
  document.getElementById('vista-nombre').textContent = d.error ? ${JSON.stringify(tr("La plantilla tiene un error"))} : d.name;
  document.getElementById('vista-desc').textContent = d.error || d.description;
});
document.addEventListener('change', async (e) => { const i = e.target.closest('[data-archivo]'); if (!i || !i.files[0]) return; const t = document.getElementById(i.dataset.archivo); if (t) t.value = await i.files[0].text(); });
// Toda la fila de una tabla abre lo mismo que su enlace principal (no solo el nombre).
document.addEventListener('click', (e) => { if (e.defaultPrevented || e.button !== 0 || getSelection().toString()) return; const tr = e.target.closest('.ax-tabla tbody tr'); if (!tr || e.target.closest('a,button,input,select,textarea,label,summary')) return; const a = tr.querySelector('a.ax-nombre[href]'); if (!a) return; if (e.ctrlKey || e.metaKey) window.open(a.href); else location.href = a.href; });
// Campos que solo se ven con cierta opción: data-si="nombre=valor".
const condicionales = (raiz) => raiz.querySelectorAll('[data-si]').forEach((el) => {
  const [n, v] = el.dataset.si.split('='); const f = el.closest('form'); const c = f && f.elements[n];
  el.hidden = !c || c.value !== v;
  el.querySelectorAll('input,select,textarea').forEach((i) => { i.disabled = el.hidden; }); // lo oculto no se envía
});
document.addEventListener('change', (e) => { const f = e.target.closest('form'); if (f) condicionales(f); });
new MutationObserver(() => condicionales(document)).observe(document.body, { childList: true });
condicionales(document);
// Muestras que siguen al formulario sin guardarlo: form[data-muestras=id] y dentro de ese id, img[data-muestra=url].
const muestras = new WeakMap();
const pedirMuestras = (f, espera) => {
  const m = muestras.get(f) || {}; muestras.set(f, m);
  clearTimeout(m.reloj); if (m.corte) m.corte.abort();
  const caja = document.getElementById(f.dataset.muestras), estado = caja.querySelector('[data-estado]');
  m.reloj = setTimeout(async () => {
    const corte = m.corte = new AbortController(), cuerpo = new URLSearchParams(new FormData(f)), imgs = [...caja.querySelectorAll('[data-muestra]')];
    estado.textContent = ${JSON.stringify(tr("Actualizando la muestra…"))}; imgs.forEach((i) => i.classList.add('ax-espera')); let motivo = '';
    const bien = await Promise.all(imgs.map((i) => fetch(i.dataset.muestra, { method: 'POST', body: cuerpo, signal: corte.signal }).then((r) => (r.ok ? r.blob() : r.text().then((t) => { if (r.status === 422) motivo = t; throw 0; }))).then((b) => {
      if (corte.signal.aborted) return false;
      const u = URL.createObjectURL(b), viejo = i.src; i.src = u; if (viejo.startsWith('blob:')) URL.revokeObjectURL(viejo);
      return true;
    }).catch(() => false)));
    if (corte.signal.aborted) return;
    imgs.forEach((i) => i.classList.remove('ax-espera'));
    estado.textContent = bien.every(Boolean) ? ${JSON.stringify(tr("Así quedaría. Falta guardar."))} : motivo || ${JSON.stringify(tr("No se pudo dibujar la muestra con estos ajustes."))};
  }, espera);
};
document.addEventListener('change', (e) => { const f = e.target.closest('form[data-muestras]'); if (f) pedirMuestras(f, 150); });
document.addEventListener('input', (e) => { const f = e.target.closest('form[data-muestras]'); if (f && !e.target.matches('select,[type=checkbox]')) pedirMuestras(f, 700); });
document.querySelectorAll('form[data-muestras][data-pedir]').forEach((f) => pedirMuestras(f, 0));
// Ventanas emergentes: abrir, cerrar con ✕ o tocando fuera.
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-abrir]'); if (a) { e.preventDefault(); a.closest('dialog')?.close(); document.getElementById(a.dataset.abrir)?.showModal(); return; }
  const u = e.target.closest('[data-abrir-url]');
  if (u) {
    e.preventDefault(); u.disabled = true;
    fetch(u.dataset.abrirUrl, { headers: { accept: 'text/html' } }).then((r) => (r.ok ? r.text() : Promise.reject())).then((t) => {
      u.closest('dialog')?.close();
      document.getElementById('ax-remoto')?.remove();
      document.body.insertAdjacentHTML('beforeend', t);
      const d = document.getElementById('ax-remoto'); if (d) { condicionales(d); d.showModal(); }
    }).catch(() => alert(${JSON.stringify(tr("No se pudo abrir."))})).finally(() => { u.disabled = false; });
    return;
  }
  if (e.target.closest('[data-cerrar]')) { e.target.closest('dialog')?.close(); return; }
  if (e.target.tagName === 'DIALOG') e.target.close();
});
// [data-sondear]: pregunta cada data-cada segundos; {listo} recarga la página, {fin, mensaje} lo muestra y para.
document.querySelectorAll('[data-sondear]').forEach((el) => {
  const cada = Math.max(3, Number(el.dataset.cada) || 5) * 1000;
  const paso = () => fetch(el.dataset.sondear, { headers: { accept: 'application/json' } }).then((r) => r.json()).then((d) => {
    if (d.listo) { location.reload(); return; }
    if (d.fin) { el.textContent = d.mensaje || ${JSON.stringify(tr("Terminó."))}; return; }
    if (d.mensaje) el.textContent = d.mensaje;
    setTimeout(paso, d.lento ? cada * 2 : cada);
  }).catch(() => setTimeout(paso, cada * 2));
  setTimeout(paso, cada);
});
document.addEventListener('submit', (e) => { const m = e.target.dataset.confirmar; if (m && !confirm(m)) e.preventDefault(); });
const q = document.querySelector('.ax-buscador input');
q && q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); document.querySelectorAll('.ax-tabla tbody tr').forEach((tr) => { tr.hidden = !!t && !tr.textContent.toLowerCase().includes(t); }); });
`;
