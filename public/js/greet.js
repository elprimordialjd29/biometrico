import { h } from './ui.js';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const firstName = n => { const w = n.trim().split(/\s+/)[0] ?? ''; return w.charAt(0).toLocaleUpperCase('es') + w.slice(1).toLocaleLowerCase('es'); };
const svg = (tag, props) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); return e; };

/** Rocío de perfume: gotas que salen del atomizador, se frenan en el aire y se desvanecen. */
function mist(canvas, nozzle, color) {
  const g = canvas.getContext('2d'), d = Math.min(devicePixelRatio || 1, 2), W = innerWidth, Hh = innerHeight;
  canvas.width = W * d; canvas.height = Hh * d; g.scale(d, d);
  const box = nozzle.getBoundingClientRect(), x0 = box.left + box.width / 2, y0 = box.top + box.height / 2, power = Math.max(W, Hh) / 60;
  const drops = Array.from({ length: 150 }, (_, i) => {
    const side = i % 2 ? 1 : -1, a = (Math.random() - 0.62) * 1.5, v = power * (0.35 + Math.random());
    return { born: 380 + Math.floor(i / 50) * 260 + Math.random() * 120, x: x0, y: y0, vx: Math.cos(a) * v * side, vy: Math.sin(a) * v, r: 1.5 + Math.random() ** 2 * 7, life: 1300 + Math.random() * 1100, c: color[i % color.length] };
  });
  const t0 = performance.now(); let prev = t0;
  requestAnimationFrame(function frame(t) {
    if (!canvas.isConnected) return;
    const k = Math.min(3, (t - prev) / 16.7); prev = t; g.clearRect(0, 0, W, Hh);
    for (const p of drops) {
      const age = t - t0 - p.born; if (age < 0 || age > p.life) continue;
      p.vx *= 0.965 ** k; p.vy = p.vy * 0.965 ** k + 0.035 * k; p.x += p.vx * k; p.y += p.vy * k;
      g.globalAlpha = Math.min(1, age / 80) * (1 - age / p.life) * 0.9; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
    }
    requestAnimationFrame(frame);
  });
}

/** Saludo a pantalla completa al marcar. Se cierra solo o al tocarlo. */
export function greet({ type, name, detail, from }) {
  document.querySelector('.greet')?.remove();
  const isIn = type === 'in', who = firstName(name), canvas = h('canvas', { 'aria-hidden': 'true' }), nozzle = h('i', { class: 'g-neck' });
  const tick = svg('svg', { viewBox: '0 0 100 100', class: 'g-tick', 'aria-hidden': 'true' }); tick.append(svg('path', { d: 'M27 52 L44 69 L75 35', pathLength: 1 }));
  const el = h('div', { class: `greet ${isIn ? 'in' : 'out'}`, role: 'status', onclick: () => close() }, canvas,
    h('div', { class: 'g-in' },
      h('div', { class: 'g-bottle', 'aria-hidden': 'true' }, h('i', { class: 'g-cap' }), nozzle, h('div', { class: 'g-body' }, h('i', { class: 'g-fill' }), tick)),
      h('p', { class: 'g-hi' }, isIn ? 'Te damos la bienvenida' : 'Hasta luego'), h('p', { class: 'g-name' }, who),
      h('p', { class: 'g-more' }, isIn ? 'Que tengas un excelente día' : 'Gracias por tu trabajo'), h('p', { class: 'g-detail' }, detail)));
  const b = from?.getBoundingClientRect(); // el color nace del botón que se tocó
  el.style.setProperty('--x', `${b?.width ? b.left + b.width / 2 : innerWidth / 2}px`); el.style.setProperty('--y', `${b?.width ? b.top + b.height / 2 : innerHeight / 2}px`);
  const close = () => { if (el.classList.contains('bye')) return; el.classList.add('bye'); setTimeout(() => el.remove(), calm.matches ? 0 : 380); };
  document.body.append(el);
  if (!calm.matches) mist(canvas, nozzle, isIn ? ['#ffffff', '#ffd98a', '#e9a51f'] : ['#ffffff', '#f3c4da', '#ffd98a']);
  setTimeout(close, 3300);
}
