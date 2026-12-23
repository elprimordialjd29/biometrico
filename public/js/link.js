import { dialog, h } from './ui.js';
import * as db from './db.js';
import { createLink, LINK_MS } from './backup.js';

/** Muestra la clave dinámica con cuenta regresiva. Resuelve true si otro equipo se conectó. */
export function showLink() {
  let on = true;
  return dialog('Clave dinámica', close => {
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
          if (Date.now() < end - 2000) { await db.setSetting('linked', true); digits.textContent = 'Conectado'; left.textContent = 'El otro equipo ya usó esta clave.'; setTimeout(() => close(true), 2500); }
          else continue;
          return;
        }
        await new Promise(r => setTimeout(r, 1000));
      }
    };
    make();
    return [h('ol', {}, h('li', {}, 'En el otro equipo, abre esta misma dirección:', h('strong', { class: 'addr' }, location.host)),
      h('li', {}, 'Toca «Solo ver las horas en este equipo», o «Pasar la tienda a este equipo» si va a reemplazar al de la tienda.'), h('li', {}, 'Escribe estos 6 números:')),
      digits, left, h('div', { class: 'row' }, again, h('button', { class: 'main', onclick: () => close(false) }, 'Cerrar'))];
  }).finally(() => { on = false; });
}
