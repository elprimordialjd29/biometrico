import { accountKeys, backupId, checkAccount, cleanUser, hashPin, linkId, newCode, newDevice, newLink, normalizeCode, seal, unseal } from './crypto.js';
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
    const mine = await device();
    if (!await pending()) { if ((await point('GET', mine)).status === 409) await replaced(); return true; }
    const changes = await db.getSetting('changes'), code = await db.getSetting('code');
    const body = await seal(await db.snapshot(), code);
    const r = await fetch(url, { method: 'PUT', body, headers: { 'x-copia': await backupId(code), 'x-punto': mine, 'content-type': 'application/octet-stream' } });
    if (r.status === 409) { await replaced(); return false; }
    if (!r.ok) return false;
    await db.setSetting('saved', changes); await db.setSetting('savedAt', Date.now());
    return true;
  })().catch(() => false).finally(() => { running = null; });
}
async function device() { let d = await db.getSetting('device'); if (!d) await db.setSetting('device', d = newDevice()); return d; }
const point = async (method, dev) => fetch('/api/punto', { method, headers: { 'x-copia': await backupId(await db.getSetting('code')), 'x-punto': dev } });
async function replaced() { await db.setSetting('role', 'replaced'); dispatchEvent(new Event('reemplazado')); }

// ---------- Usuario y clave ----------
const NET = 'No hay conexión a internet. Conéctate e inténtalo de nuevo.';
/** Comprueba usuario y clave en el servidor y devuelve el código de la tienda. */
export async function login(user, pass) {
  const k = await accountKeys(user, pass);
  const r = await fetch('/api/cuenta', { headers: { 'x-cuenta': k.id, 'x-acceso': k.access } }).catch(() => { throw new Error(NET); });
  if (r.status === 401) throw new Error('El usuario o la clave no son correctos.');
  if (r.status === 429) throw new Error('Demasiados intentos. Espera 15 minutos.');
  if (!r.ok) throw new Error('El servidor no responde. Inténtalo más tarde.');
  return (await unseal(new Uint8Array(await r.arrayBuffer()), k.secret)).code;
}
/** Crea la cuenta de esta tienda o le cambia el usuario y la clave. */
export async function saveAccount(user, pass) {
  checkAccount(user, pass);
  if (await db.getSetting('role') === 'kiosk') {
    // Tienda anterior a las cuentas: estrena código, porque el viejo se mostraba en pantalla.
    if (!await db.getSetting('user') && !await db.getSetting('fresh')) { await db.setSetting('code', newCode()); await db.setSetting('fresh', true); await touch(); }
    if (!await upload()) throw new Error('No se pudo guardar en el servidor. Revisa la conexión a internet e inténtalo de nuevo.');
  }
  const code = await db.getSetting('code'), k = await accountKeys(user, pass);
  const r = await fetch('/api/cuenta', { method: 'PUT', body: await seal({ code }, k.secret), headers: { 'x-cuenta': k.id, 'x-acceso': k.access, 'x-copia': await backupId(code) } }).catch(() => { throw new Error(NET); });
  if (r.status === 409) throw new Error('Ese usuario ya está ocupado. Escribe otro.');
  if (!r.ok) throw new Error('No se pudo guardar el usuario. Inténtalo más tarde.');
  await db.setSetting('user', cleanUser(user)); await db.setSetting('admin', await hashPin(pass)); await touch();
}
const touch = async () => { await db.setSetting('changes', (await db.getSetting('changes') ?? 0) + 1); dispatchEvent(new Event('datos')); };

// ---------- Uso de este equipo ----------
export async function otherPoint() {
  const r = await point('GET', await device()).catch(() => { throw new Error(NET); });
  if (r.status !== 200 && r.status !== 409) throw new Error('El servidor no responde. Inténtalo más tarde.');
  return r.status === 409;
}
/** Marcaciones de este equipo que no alcanzaron a subir. */
export async function unsent() {
  const there = new Set((await download(await db.getSetting('code'))).punches.map(p => p.id));
  return (await db.punches()).filter(p => !there.has(p.id));
}
export async function becomePoint(keep = []) {
  const code = await db.getSetting('code'), dev = await device(), extra = { device: dev, admin: await db.getSetting('admin'), user: await db.getSetting('user') };
  await download(code); // antes de quitarle el puesto al otro equipo, confirma que hay copia
  if (!(await point('PUT', dev).catch(() => null))?.ok) throw new Error(NET);
  const data = await download(code); data.punches.push(...keep);
  await db.restore(data, code, 'kiosk', { ...extra, changes: 1 });
}
export async function becomeViewer() {
  if (await db.getSetting('role') === 'kiosk' && !await upload()) throw new Error('Faltan datos por copiar. Revisa la conexión a internet e inténtalo de nuevo.');
  await refreshViewer();
}
export async function refreshViewer() {
  const code = await db.getSetting('code');
  const data = await download(code), admin = await db.getSetting('admin'), device = await db.getSetting('device');
  await db.restore(data, code, 'viewer', { admin, device, user: data.user ?? await db.getSetting('user') });
}
let auto = false;
export function autoBackup() {
  if (auto) return; auto = true;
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
