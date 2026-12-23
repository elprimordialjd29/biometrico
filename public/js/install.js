import { dialog, h } from './ui.js';
let prompt;
export function offerInstall() { addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; }); }
export async function installHelp() {
  if (prompt) { const p = prompt; prompt = null; await p.prompt(); return; }
  const steps = {
    'Android': 'En Chrome, abre el menú ⋮ y toca Instalar app o Agregar a pantalla principal.',
    'iPhone y iPad': 'En Safari, toca Compartir y luego Agregar a inicio. Necesita iOS 16.4 o superior.',
    'Windows': 'En Edge o Chrome, haz clic en el ícono de instalar al final de la barra de direcciones.',
    'Mac': 'En Safari, abre Archivo y elige Agregar al Dock. En Chrome, usa el ícono de instalar de la barra de direcciones.',
  };
  dialog('Instalar la app', c => [h('dl', {}, Object.entries(steps).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    h('p', {}, 'En iPhone y Mac, instala la app antes de configurar la tienda: la app instalada guarda sus datos aparte del navegador.'),
    h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => c() }, 'Entendido'))]);
}
