import { h } from './ui.js';
import * as db from './db.js';
/** Logo de la tienda, o nada si no hay. */
export async function logo(cls = 'logo') {
  const b = await db.getSetting('brand');
  return b?.logo ? h('img', { class: cls, src: b.logo, alt: await db.getSetting('shop') ?? '' }) : null;
}
/** Reduce la imagen elegida para que cargue rápido y quepa en la copia. */
export async function readLogo(file) {
  if (!file.type.startsWith('image/')) throw new Error('Ese archivo no es una imagen. Usa una foto o un PNG.');
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('No se pudo abrir esa imagen. Prueba con un PNG o un JPG.')); img.src = url; });
    const w = img.naturalWidth || 480, t = img.naturalHeight || 240;
    for (let k = Math.min(1, 640 / w, 320 / t); ; k *= 0.75) {
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(t * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL('image/png'); if (out.length < 250000 || c.width < 80) return out;
    }
  } finally { URL.revokeObjectURL(url); }
}
