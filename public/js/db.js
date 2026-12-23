// Datos del equipo (IndexedDB). Toda escritura marca que falta subir la copia.
import { newCode } from './crypto.js';
import { merge } from './merge.js';
const PHOTO_DAYS = 60;
let opening;
const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function open() {
  return opening ??= new Promise((ok, no) => {
    const r = indexedDB.open('biometrico', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('employees', { keyPath: 'id' });
      r.result.createObjectStore('punches', { keyPath: 'id' }).createIndex('employee', 'employeeId');
      r.result.createObjectStore('photos', { keyPath: 'punchId' });
      r.result.createObjectStore('settings');
    };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function tx(stores, mode, fn) {
  const t = (await open()).transaction(stores, mode);
  const done = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error ?? new Error('No se pudo guardar')); });
  done.catch(() => {});
  let out;
  try { out = await fn(name => t.objectStore(name)); } catch (e) { try { t.abort(); } catch {} throw e; }
  await done; return out;
}
const write = async (stores, fn) => {
  const r = await tx([...stores, 'settings'], 'readwrite', async s => {
    const out = await fn(s), n = await wait(s('settings').get('changes')) ?? 0;
    s('settings').put(n + 1, 'changes'); return out;
  });
  dispatchEvent(new Event('datos')); return r;
};
export const getSetting = k => tx(['settings'], 'readonly', s => wait(s('settings').get(k)));
export const setSetting = (k, v) => tx(['settings'], 'readwrite', s => { s('settings').put(v, k); });
export const employees = async () => (await tx(['employees'], 'readonly', s => wait(s('employees').getAll()))).sort((a, b) => a.name.localeCompare(b.name, 'es'));
export const punches = () => tx(['punches'], 'readonly', s => wait(s('punches').getAll()));
export const punchesOf = id => tx(['punches'], 'readonly', s => wait(s('punches').index('employee').getAll(id)));
export const photo = id => tx(['photos'], 'readonly', async s => (await wait(s('photos').get(id)))?.src);
export const saveLogo = logo => write([], s => { s('settings').put({ logo, at: Date.now() }, 'brand'); });
export const saveEmployee = e => write(['employees'], s => { s('employees').put({ ...e, updatedAt: Date.now() }); });

export async function addPunch({ employeeId, type, at = Date.now(), method, reason = '', src }) {
  const p = { id: crypto.randomUUID(), employeeId, type, at, method, reason, history: [] };
  await write(['punches', 'photos'], s => { s('punches').put(p); if (src) s('photos').put({ punchId: p.id, src, at }); });
  return p;
}
/** Cambia una marcación y deja constancia de cómo estaba antes. */
export const amendPunch = (id, changes, note) => write(['punches'], async s => {
  const p = await wait(s('punches').get(id)), from = {};
  for (const k of Object.keys(changes)) from[k] = p[k] ?? null;
  s('punches').put({ ...p, ...changes, history: [...p.history, { when: Date.now(), note, from, to: changes }] });
});
/** Retiro: borra cara, foto, PIN y fotos de marcaciones. Conserva nombre y horas. */
export const retire = id => write(['employees', 'punches', 'photos'], async s => {
  const e = await wait(s('employees').get(id));
  s('employees').put({ id, name: e.name, createdAt: e.createdAt, active: false, retiredAt: Date.now() });
  for (const k of await wait(s('punches').index('employee').getAllKeys(id))) s('photos').delete(k);
});
export const cleanPhotos = () => tx(['photos'], 'readwrite', async s => {
  for (const p of await wait(s('photos').getAll())) if (p.at < Date.now() - PHOTO_DAYS * 864e5) s('photos').delete(p.punchId);
});
export async function setup({ shop, admin }) {
  const code = newCode();
  await tx(['settings'], 'readwrite', s => { for (const [k, v] of Object.entries({ shop, admin, code, role: 'kiosk', changes: 1 })) s('settings').put(v, k); });
  return code;
}
export const wipe = () => tx(['employees', 'punches', 'photos', 'settings'], 'readwrite', s => { for (const n of ['employees', 'punches', 'photos', 'settings']) s(n).clear(); });
export async function snapshot() {
  const [brand, shop, admin, user, accountAt, es, ps] = await Promise.all([getSetting('brand'), getSetting('shop'), getSetting('admin'), getSetting('user'), getSetting('accountAt'), employees(), punches()]);
  return { version: 1, savedAt: Date.now(), shop, brand, admin, user, accountAt, employees: es, punches: ps };
}
/** Une lo que hay en el servidor con lo de este equipo, sin perder lo marcado mientras tanto. */
export const mergeIn = remote => tx(['employees', 'punches', 'photos', 'settings'], 'readwrite', async s => {
  const local = { employees: await wait(s('employees').getAll()), punches: await wait(s('punches').getAll()), accountAt: await wait(s('settings').get('accountAt')), brand: await wait(s('settings').get('brand')) };
  const m = merge(local, remote);
  if (!m.pull) return m;
  for (const e of m.employees) {
    s('employees').put(e);
    if (!e.active && local.employees.some(x => x.id === e.id && x.active)) for (const k of await wait(s('punches').index('employee').getAllKeys(e.id))) s('photos').delete(k);
  }
  for (const p of m.punches) s('punches').put(p);
  if (m.brand === 'remote') s('settings').put(remote.brand, 'brand');
  if (m.account === 'remote') for (const k of ['admin', 'user', 'accountAt']) s('settings').put(remote[k], k);
  return m;
});
export const restore = (data, code, role, extra = {}) => tx(['employees', 'punches', 'photos', 'settings'], 'readwrite', s => {
  for (const n of ['employees', 'punches', 'photos', 'settings']) s(n).clear();
  // En solo consulta no se guardan caras ni PIN en el equipo.
  for (const e of data.employees) s('employees').put(role === 'viewer' ? { id: e.id, name: e.name, active: e.active, createdAt: e.createdAt } : e);
  for (const p of data.punches) s('punches').put(p);
  for (const [k, v] of Object.entries({ shop: data.shop, brand: data.brand, admin: data.admin, user: data.user, accountAt: data.accountAt, code, role, changes: 0, saved: 0, savedAt: data.savedAt, ...extra })) s('settings').put(v, k);
});
