import { dialog, h } from './ui.js';
import { createLink, LINK_MS } from './backup.js';

/** Muestra la clave dinámica con cuenta regresiva. Resuelve true si otro equipo se conectó. */
export function showLink() {
  let on = true;
  return dialog('Recuperar la clave', close => {
    const digits = h('p', { class: 'digits', 'aria-live': 'polite' }, '······'), left = h('p', { class: 'left' }, 'Creando la clave');
    const again = h('button', { class: 'plain', hidden: true, onclick: () => make() }, 'Crear otra clave');
    const make = async () => {
      again.hidden = true; digits.textContent = '······'; left.textContent = 'Creando la clave';
      let link; try { link = await createLink(); } catch (e) { left.textContent = e.message; again.hidden = false; return; }
      const end = Date.now() + LINK_MS; digits.textContent = `${link.digits.slice(0, 3)} ${link.digits.slice(3)}`;
      for (let i = 1; on; i++) {
        const s = Math.ceil((end - Date.now()) / 1000);
        if (s <= 0) { digits.textContent = '······'; left.textContent = 'La clave venció.'; again.hidden = false; return; }
        left.textContent = `Vence en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        dispatchEvent(new Event('keydown')); // sigue en uso: evita el cierre por inactividad
        if (i % 3 === 0 && !await link.pending()) {
          if (Date.now() < end - 2000) { digits.textContent = 'Conectado'; left.textContent = 'Crea la clave nueva en el otro equipo.'; setTimeout(() => close(true), 2500); }
          else continue;
          return;
        }
        await new Promise(r => setTimeout(r, 1000));
      }
    };
    make();
    return [h('ol', {}, h('li', {}, 'En el equipo donde marcan, toca Administrar (o Tipo de equipo) y luego Olvidé la clave. Si es un equipo nuevo, toca Olvidé la clave en la primera pantalla.'),
      h('li', {}, 'Escribe estos 6 números y crea una clave nueva:')),
      digits, left, h('div', { class: 'row' }, again, h('button', { class: 'main', onclick: () => close(false) }, 'Cerrar'))];
  }).finally(() => { on = false; });
}
