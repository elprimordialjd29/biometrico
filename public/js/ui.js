export const $ = s => document.querySelector(s);
/** Crea elementos; los textos siempre entran como texto, nunca como HTML. */
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && !['list', 'form', 'role'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false)); return e;
}
export const show = (...kids) => { const m = $('#app'); m.replaceChildren(...kids.flat()); m.scrollTop = 0; scrollTo(0, 0); };
const F = o => { const f = new Intl.DateTimeFormat('es', o); return t => f.format(t); };
export const hour = F({ hour: 'numeric', minute: '2-digit' });
export const dayLong = F({ weekday: 'long', day: 'numeric', month: 'long' });
export const dayShort = F({ weekday: 'short', day: 'numeric', month: 'short' });
export const localInput = t => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));

/** Diálogo: fn(cerrar) devuelve el contenido. Resuelve con el valor de cerrar(valor). */
export function dialog(title, fn) {
  return new Promise(ok => {
    const d = h('dialog', {}); let val;
    const close = v => { val = v; d.close(); };
    d.append(h('h2', {}, title), ...[fn(close)].flat()); d.addEventListener('close', () => { d.remove(); ok(val); });
    document.body.append(d); d.showModal();
  });
}
export const confirmBox = (title, text, yes) => dialog(title, c => [h('p', {}, text), h('div', { class: 'row' },
  h('button', { class: 'plain', onclick: () => c(false) }, 'Cancelar'), h('button', { class: 'main', onclick: () => c(true) }, yes))]);

/** Formulario con error visible y botón bloqueado mientras guarda. */
export function form(kids, label, submit, extra = []) {
  const err = h('p', { class: 'error', role: 'alert', hidden: true }), b = h('button', { class: 'main' }, label);
  return h('form', { novalidate: true, onsubmit: async ev => {
    ev.preventDefault(); err.hidden = true; b.disabled = true;
    try { await submit(); } catch (e) { err.textContent = e.message; err.hidden = false; } finally { b.disabled = false; }
  } }, kids, err, h('div', { class: 'row' }, extra, b));
}
