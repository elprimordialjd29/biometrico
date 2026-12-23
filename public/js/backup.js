import { backupId, normalizeCode, seal, unseal } from './crypto.js';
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
