import { $, h, show, hour, dayLong, field, form, dialog, confirmBox } from './ui.js';
import * as db from './db.js';
import * as face from './face.js';
import { bestMatch } from './match.js';
import { buildShifts, nextAction, orphanOut, startOfDay, fmt } from './hours.js';
import { checkPin, hashPin, normalizeCode } from './crypto.js';
import { autoBackup, download, refreshViewer, resolveCode } from './backup.js';
import { showLink } from './link.js';
import { admin } from './admin.js';
import { installHelp, offerInstall } from './install.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const WORD = { in: 'Ingreso', out: 'Salida' }, DONE = { in: 'Ingreso registrado', out: 'Salida registrada' };
let turn = 0; // cambia al salir de la pantalla y detiene la cámara
let lock;
const keepAwake = async () => { try { if (!lock || lock.released) lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => { if (!document.hidden) { keepAwake(); if ($('.kiosk')) kiosk(); } else face.stopCamera(); });

/** Limita intentos: 5 fallos bloquean un minuto. */
async function guarded(key, value, saved, wrong) {
  const name = `tries:${key}`, t = await db.getSetting(name) ?? { n: 0, until: 0 };
  if (Date.now() < t.until) throw new Error(`Demasiados intentos. Espera ${Math.ceil((t.until - Date.now()) / 1000)} segundos.`);
  if (await checkPin(value, saved)) { await db.setSetting(name, { n: 0, until: 0 }); return; }
  const n = t.n + 1; await db.setSetting(name, n >= 5 ? { n: 0, until: Date.now() + 60000 } : { n, until: 0 });
  throw new Error(wrong);
}
const pinInput = (extra = {}) => h('input', { type: 'password', inputMode: 'numeric', autocomplete: 'off', maxLength: 12, ...extra });

// ---------- Primera vez ----------
function welcome() {
  show(h('section', { class: 'sheet' }, h('h1', {}, 'Control de asistencia'),
    h('p', { class: 'lead' }, 'Los empleados marcan con la cara y las horas se calculan solas.'),
    h('div', { class: 'stack' },
      h('button', { class: 'main', onclick: create }, 'Configurar mi tienda'),
      h('button', { class: 'plain', onclick: () => recover('viewer') }, 'Solo ver las horas en este equipo'),
      h('button', { class: 'plain', onclick: () => recover('kiosk') }, 'Pasar la tienda a este equipo'),
      h('button', { class: 'quiet', onclick: installHelp }, 'Instalar la app en este equipo'))));
}
function readKey(a, b) {
  if (!/^\d{6,12}$/.test(a.value)) throw new Error('La clave debe tener entre 6 y 12 números.');
  if (a.value !== b.value) throw new Error('Las dos claves no son iguales.');
  return hashPin(a.value);
}
function create() {
  const shop = h('input', { maxLength: 60, autocomplete: 'organization' }), a = pinInput(), b = pinInput();
  show(h('section', { class: 'sheet' }, h('h1', {}, 'Tu tienda'), form([
    field('Nombre de la perfumería', shop), field('Clave de administrador', a, 'De 6 a 12 números. Con ella ves las horas y corriges marcaciones.'), field('Repite la clave', b),
  ], 'Continuar', async () => {
    if (!shop.value.trim()) throw new Error('Escribe el nombre de la perfumería.');
    const key = await readKey(a, b);
    navigator.storage?.persist?.();
    await db.setup({ shop: shop.value.trim(), admin: key }); autoBackup(); connectPhone();
  }, [h('button', { type: 'button', class: 'plain', onclick: welcome }, 'Atrás')])));
}
function connectPhone() {
  show(h('section', { class: 'sheet' }, h('h1', {}, 'Conecta tu celular'),
    h('p', { class: 'lead' }, 'Verás las horas desde el celular, y será tu respaldo: si este equipo se daña, con él recuperas todo.'),
    h('div', { class: 'stack' },
      h('button', { class: 'main', onclick: async () => { if (await showLink()) openAdmin('empleados'); } }, 'Mostrar clave dinámica'),
      h('button', { class: 'plain', onclick: () => openAdmin('empleados') }, 'Lo hago después'))));
}
function recover(role) {
  const code = h('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: '123 456' });
  show(h('section', { class: 'sheet' }, h('h1', {}, role === 'viewer' ? 'Ver las horas aquí' : 'Pasar la tienda aquí'),
    h('p', { class: 'lead' }, role === 'viewer' ? 'Este equipo mostrará las horas, pero no podrá marcar ni corregir.' : 'Desde ahora se marca solo en este equipo. Deja de usar el anterior para que las copias no se mezclen.'),
    form([field('Clave dinámica', code, 'Son 6 números. En el equipo que ya funciona: Administrar, Ajustes, Mostrar clave dinámica. En un celular conectado, está en la pantalla de la clave.')], role === 'viewer' ? 'Ver las horas' : 'Recuperar datos', async () => {
      const full = await resolveCode(code.value); await db.restore(await download(full), full, role);
      navigator.storage?.persist?.(); start();
    }, [h('button', { type: 'button', class: 'plain', onclick: welcome }, 'Atrás')])));
}

// ---------- Marcar ----------
async function kiosk() {
  const me = ++turn, alive = () => me === turn;
  const video = h('video', { muted: true, playsInline: true, 'aria-label': 'Cámara' });
  const liquid = h('div', { class: 'liquid' }), bottle = h('div', { class: 'body' }, video, liquid);
  const panel = h('div', { class: 'panel', 'aria-live': 'polite' }), clock = h('p', { class: 'clock' }), date = h('p', { class: 'date' }), board = h('section', { class: 'board', 'aria-label': 'Ingresos y salidas de hoy' });
  const fill = n => liquid.style.setProperty('height', `${n}%`);
  const shop = await db.getSetting('shop'), people = (await db.employees()).filter(e => e.active);
  if (!alive()) return;
  show(h('section', { class: 'kiosk' },
    h('header', {}, h('strong', {}, shop), h('button', { class: 'quiet', onclick: () => { stop(); openAdmin(); } }, 'Administrar')),
    h('div', { class: 'flacon' }, h('div', { class: 'cap' }), h('div', { class: 'neck' }), bottle),
    h('div', { class: 'side' }, clock, date, panel, board)));
  let minute;
  const tick = () => {
    if (!alive()) return;
    const now = Date.now(); clock.textContent = hour(now); date.textContent = dayLong(now);
    if (minute !== Math.floor(now / 60000)) { minute = Math.floor(now / 60000); fillBoard(board); }
    setTimeout(tick, 1000);
  };
  tick(); keepAwake();
  let hint;
  const pinButton = () => h('button', { class: 'plain', onclick: () => { stop(); pinScreen(people); } }, 'Marcar con PIN');
  const say = t => { if (hint && hint.textContent !== t) hint.textContent = t; };
  const idle = () => { hint = h('p', { class: 'hint' }); panel.replaceChildren(hint, pinButton()); fill(0); };
  const paused = (text, button) => { face.stopCamera(); fill(0); bottle.classList.add('off'); hint = null;
    panel.replaceChildren(h('p', { class: 'hint' }, text), h('button', { class: 'main', onclick: () => kiosk() }, button), pinButton()); };

  if (!people.length) { panel.append(h('p', { class: 'hint' }, 'Aún no hay empleados. Entra a Administrar para agregarlos.')); bottle.classList.add('off'); return; }
  idle();
  if (!people.some(e => e.descriptors?.length)) { bottle.classList.add('off'); say('Marca tu ingreso o salida con tu PIN.'); return; }
  say('Preparando la cámara');
  try { await face.startCamera(video); if (!alive()) return; await face.load(); }
  catch (e) { if (alive()) paused(e instanceof TypeError ? 'No se pudo cargar el reconocimiento. Conéctate a internet e inténtalo de nuevo.' : e.message, 'Reintentar'); return; }

  let who = null, count = 0, unknown = 0, lastFace = Date.now(), recent = null;
  while (alive()) {
    if (!face.cameraOn()) return paused('La cámara se detuvo.', 'Encender cámara');
    let r; try { r = await face.read(video); } catch { r = 'none'; }
    if (!alive()) return;
    if (r !== 'none') lastFace = Date.now();
    if (typeof r === 'string') {
      who = null; count = 0; unknown = 0; fill(0);
      say({ none: 'Acércate y mira la cámara', many: 'Una sola persona a la vez', far: 'Acércate un poco más' }[r]);
      if (Date.now() - lastFace > 120000) return paused('Cámara en pausa.', 'Marcar ingreso o salida');
    } else {
      const m = bestMatch(r.descriptor, people);
      if (!m) { count = 0; who = null; fill(0); say(++unknown > 5 ? 'No te reconozco. Busca más luz, quítate gafas o gorra, o usa tu PIN.' : 'Mira de frente a la cámara'); }
      else if (recent && recent.id === m.employee.id && Date.now() < recent.until) { say(`Listo, ${m.employee.name}`); fill(0); }
      else {
        unknown = 0; count = who === m.employee.id ? count + 1 : 1; who = m.employee.id; fill(count * 28); say('Reconociendo');
        if (count >= 3) {
          const done = await ask(m.employee, 'face', face.snap(video), panel, alive);
          if (!alive()) return;
          recent = { id: who, until: Date.now() + (done ? 15000 : 4000) }; who = null; count = 0; lastFace = Date.now(); idle();
        }
      }
    }
    await sleep(220);
  }
}
/** Ingresos y salidas de hoy, más los turnos de anoche que siguen abiertos. */
async function fillBoard(board) {
  const [es, ps] = [await db.employees(), await db.punches()], now = Date.now(), day = startOfDay(now);
  const rows = buildShifts(ps, now).filter(s => s.day >= day || s.status === 'open').reverse();
  const cell = p => h('td', {}, p ? hour(p.at) : '');
  board.replaceChildren(h('h2', {}, 'Ingresos y salidas de hoy'), rows.length
    ? h('table', {}, h('thead', {}, h('tr', {}, ['Empleado', 'Ingreso', 'Salida', 'Horas'].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, rows.map(s => h('tr', {}, h('th', { scope: 'row' }, es.find(e => e.id === s.employeeId)?.name ?? ''), cell(s.in),
        s.status === 'open' ? h('td', { class: 'now' }, 'Trabajando') : cell(s.out), h('td', {}, s.status.startsWith('missing') ? 'Incompleto' : fmt(s.ms))))))
    : h('p', { class: 'empty' }, 'Nadie ha marcado hoy.'));
}
function stop() { turn++; face.stopCamera(); }

/** Muestra nombre y botones. Resuelve true si marcó. */
function ask(e, method, src, panel, alive) {
  return new Promise(async ok => {
    const list = await db.punchesOf(e.id), now = Date.now(), next = nextAction(list, now);
    const last = list.filter(p => !p.voided).sort((a, b) => b.at - a.at)[0];
    if (!alive()) return ok(false);
    const timer = setTimeout(() => ok(false), 15000);
    const mark = type => async () => {
      clearTimeout(timer); panel.querySelectorAll('button').forEach(b => { b.disabled = true; });
      const at = Date.now();
      if (last && Math.abs(at - last.at) < 60000) { message(panel, 'Ya quedó registrado', `${WORD[last.type]} a las ${hour(last.at)}`); return setTimeout(() => ok(true), 3000); }
      const why = [];
      if (method === 'pin') why.push('Marcó con PIN');
      if (orphanOut(await db.punchesOf(e.id), { employeeId: e.id, type, at })) {
        message(panel, 'No puedes marcar salida', 'Primero debes tener un ingreso. Si olvidaste marcarlo, pide al administrador que lo agregue.');
        return setTimeout(() => ok(false), 5000);
      }
      if (type !== next) {
        if (!await confirmBox('¿Marcar otro ingreso?', `Ya tienes un ingreso sin salida, de las ${hour(last.at)}. Ese turno quedará incompleto hasta que el administrador lo corrija.`, 'Marcar ingreso')) return ok(false);
        why.push('Ingreso sin salida anterior');
      }
      if (last && last.at > at + 120000) why.push('La hora del equipo parece atrasada');
      try {
        await db.addPunch({ employeeId: e.id, type, at, method, reason: why.join('. '), src });
        let extra = '';
        if (type === 'out') {
          const today = buildShifts(await db.punchesOf(e.id), at).filter(s => s.status === 'ok' && s.day >= startOfDay(at));
          if (today.length) extra = `Hoy llevas ${fmt(today.reduce((n, s) => n + s.ms, 0))} horas`;
        }
        const board = document.querySelector('.board'); if (board) fillBoard(board);
        message(panel, `${DONE[type]} a las ${hour(at)}`, `${e.name}${extra ? `. ${extra}` : ''}`, type);
        setTimeout(() => ok(true), 3500);
      } catch { message(panel, 'No se guardó la marcación', 'Revisa si el equipo tiene espacio libre y vuelve a intentar.'); setTimeout(() => ok(false), 5000); }
    };
    const btn = t => h('button', { class: `mark ${t}${t === next ? '' : ' second'}`, onclick: mark(t) }, WORD[t]);
    panel.replaceChildren(h('h1', { class: 'name' }, e.name), h('div', { class: 'marks' }, btn(next), next === 'out' && btn('in')),
      next === 'in' && h('p', { class: 'rule' }, 'Para marcar salida, primero marca tu ingreso.'),
      h('button', { class: 'quiet', onclick: () => { clearTimeout(timer); ok(false); } }, 'No soy yo'));
  });
}
const message = (panel, title, text, type = '') => panel.replaceChildren(h('div', { class: `done ${type}` }, h('h1', {}, title), h('p', {}, text)));

function pinScreen(people) {
  const me = ++turn, alive = () => me === turn;
  const who = h('select', {}, h('option', { value: '' }, 'Elige tu nombre'), people.map(e => h('option', { value: e.id }, e.name)));
  const pin = pinInput({ maxLength: 6 }), panel = h('div', { class: 'panel' }), video = h('video', { muted: true, playsInline: true, class: 'tiny', 'aria-label': 'Cámara' });
  face.startCamera(video).then(() => { if (!alive()) face.stopCamera(); }, () => { video.hidden = true; });
  panel.append(form([field('Nombre', who), field('PIN', pin)], 'Continuar', async () => {
    const e = people.find(x => x.id === who.value);
    if (!e) throw new Error('Elige tu nombre.');
    await guarded(e.id, pin.value, e.pin, 'El PIN no es correcto.');
    await ask(e, 'pin', face.snap(video), panel, alive);
    if (alive()) { stop(); kiosk(); }
  }, [h('button', { type: 'button', class: 'plain', onclick: () => { stop(); kiosk(); } }, 'Volver')]));
  show(h('section', { class: 'sheet' }, h('h1', {}, 'Marcar con PIN'), video, panel));
  setTimeout(() => { if (alive() && !panel.querySelector('.name, .done')) { stop(); kiosk(); } }, 90000);
}

// ---------- Administrador ----------
async function openAdmin(tab) {
  const viewer = await db.getSetting('role') === 'viewer';
  if (!tab) {
    const me = ++turn;
    const key = pinInput();
    show(h('section', { class: 'sheet' }, h('h1', {}, 'Administrar'), form([field('Clave de administrador', key)], 'Entrar', async () => {
      await guarded('admin', key.value, await db.getSetting('admin'), 'La clave no es correcta.'); openAdmin(viewer ? 'horas' : 'hoy');
    }, viewer ? [] : [h('button', { type: 'button', class: 'plain', onclick: () => kiosk() }, 'Volver')]),
    viewer ? h('button', { class: 'quiet', onclick: () => showLink() }, 'Mostrar clave dinámica') : h('button', { class: 'quiet', onclick: forgot }, 'Olvidé la clave')));
    key.focus();
    if (!viewer) setTimeout(() => { if (me === turn) kiosk(); }, 90000);
    return;
  }
  turn++;
  if (viewer) await refreshViewer().catch(() => {});
  admin({ tab, viewer, leave: () => { stop(); viewer ? openAdmin() : kiosk(); }, install: installHelp, reset: changeKey });
}
async function changeKey() {
  return dialog('Cambiar la clave', close => { const a = pinInput(), b = pinInput(); return form([field('Clave nueva', a, 'De 6 a 12 números.'), field('Repite la clave', b)], 'Cambiar clave', async () => {
    await db.setSetting('admin', await readKey(a, b)); await db.setSetting('changes', (await db.getSetting('changes') ?? 0) + 1); dispatchEvent(new Event('datos')); close(true);
  }, [h('button', { type: 'button', class: 'plain', onclick: () => close(false) }, 'Cancelar')]); });
}
function forgot() {
  turn++;
  const code = h('input', { autocomplete: 'off', autocapitalize: 'characters' });
  show(h('section', { class: 'sheet' }, h('h1', {}, 'Recuperar acceso'), form([field('Clave dinámica', code, 'Son 6 números. En tu celular conectado, abre la app y toca Mostrar clave dinámica.')], 'Continuar', async () => {
    if (normalizeCode(await resolveCode(code.value)) !== normalizeCode(await db.getSetting('code'))) throw new Error('El código no es correcto.');
    if (await changeKey()) openAdmin();
  }, [h('button', { type: 'button', class: 'plain', onclick: () => openAdmin() }, 'Atrás')])));
}

async function start() {
  const role = await db.getSetting('role');
  if (!role) return welcome();
  if (role === 'viewer') return openAdmin();
  db.cleanPhotos(); setInterval(db.cleanPhotos, 864e5); autoBackup(); kiosk();
}
offerInstall();
// Al llegar una versión nueva, recarga solo si nadie está marcando.
let updated = false;
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { updated = true; });
setInterval(() => { if (updated && $('.kiosk') && !$('.name, .done, dialog')) location.reload(); }, 5000);
if ('serviceWorker' in navigator) setInterval(() => navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {}), 36e5);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
start().catch(() => show(h('section', { class: 'sheet' }, h('h1', {}, 'No se pudieron abrir los datos'), h('p', {}, 'Cierra la navegación privada o libera espacio en el equipo, y abre la app de nuevo.'))));
