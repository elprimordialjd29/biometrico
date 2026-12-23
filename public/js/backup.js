import { backupId, linkId, newLink, normalizeCode, seal, unseal } from './crypto.js';
import * as db from './db.js';
let running = null, timer;
const url = '/api/backup';

export async function download(code) {
  if (normalizeCode(code).length !== 20) throw new Error('El código tiene 20 letras y números. Revisa que esté completo.');
  const r = await fetch(url, { headers: { 'x-copia': await backupId(code) } }).catch(() => { throw new Error('No hay conexión a internet. Conéctate e inténtalo de nuevo.'); });
  if (r.status === 404) throw new Error('No hay ninguna copia con ese código. Revisa que esté bien escrito.');
  if (!r.ok) throw new Error('La copia en línea no responde. Inténtalo más tarde.');
  return unseal(new Uint8Array(await r.arrayBuffer()), code);
}
export const pending = async () => (await db.getSetting('changes') ?? 0) !== (await db.getSetting('saved') ?? 0);

/** Sube la copia si hay cambios. Devuelve true si quedó al día. */
export function upload() {
  return running ??= (async () => {
    if (await db.getSetting('role') !== 'kiosk') return false;
    if (!await pending()) return true;
    const changes = await db.getSetting('changes'), code = await db.getSetting('code');
    const body = await seal(await db.snapshot(), code);
    const r = await fetch(url, { method: 'PUT', body, headers: { 'x-copia': await backupId(code), 'content-type': 'application/octet-stream' } });
    if (!r.ok) return false;
    await db.setSetting('saved', changes); await db.setSetting('savedAt', Date.now());
    return true;
  })().catch(() => false).finally(() => { running = null; });
}
export async function refreshViewer() {
  const code = await db.getSetting('code');
  await db.restore(await download(code), code, 'viewer');
}
export function autoBackup() {
  const soon = () => { clearTimeout(timer); timer = setTimeout(upload, 4000); };
  addEventListener('datos', soon); addEventListener('online', soon);
  setInterval(upload, 10 * 60000); soon();
}

// ---------- Clave dinámica: 6 números para conectar otro equipo ----------
export const LINK_MS = 5 * 60000;
export async function createLink() {
  const kiosk = await db.getSetting('role') === 'kiosk', code = await db.getSetting('code');
  if (kiosk && !await upload()) throw new Error('No se pudo guardar la copia en línea. Revisa la conexión a internet e inténtalo de nuevo.');
  const digits = newLink(), headers = { 'x-enlace': await linkId(digits), 'x-copia': await backupId(code) };
  const r = await fetch('/api/enlace', { method: 'PUT', headers, body: await seal({ code }, digits) }).catch(() => null);
  if (!r?.ok) throw new Error('No se pudo crear la clave. Revisa la conexión a internet e inténtalo de nuevo.');
  return { digits, pending: async () => { const s = await fetch('/api/enlace', { method: 'HEAD', headers }).catch(() => null); return !s || s.status !== 404; } };
}
/** Acepta la clave dinámica o el código de recuperación y devuelve el código. */
export async function resolveCode(text) {
  const v = normalizeCode(text);
  if (v.length === 20) return v;
  if (!/^\d{6}$/.test(v)) throw new Error('La clave dinámica tiene 6 números.');
  const r = await fetch('/api/enlace', { headers: { 'x-enlace': await linkId(v) } }).catch(() => { throw new Error('No hay conexión a internet. Conéctate e inténtalo de nuevo.'); });
  if (r.status === 429) throw new Error('Demasiados intentos. Espera 5 minutos y crea una clave nueva.');
  if (!r.ok) throw new Error('Esa clave no es correcta o ya venció. Crea una nueva en el otro equipo.');
  return (await unseal(new Uint8Array(await r.arrayBuffer()), v)).code;
}
