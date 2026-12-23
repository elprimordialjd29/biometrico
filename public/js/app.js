import { $, h, show, hour, dayLong, field, form, dialog, confirmBox } from './ui.js';
import * as db from './db.js';
import * as face from './face.js';
import { advice, bestMatch } from './match.js';
import { buildShifts, mostPunctual, nextAction, orphanOut, startOfDay, fmt } from './hours.js';
import { checkAccount, checkPin, cleanUser, hashPin, normalizeCode } from './crypto.js';
import { autoBackup, becomePoint, becomeViewer, download, login, refreshViewer, resolveCode, saveAccount, upload } from './backup.js';
import { showLink } from './link.js';
import { logo } from './brand.js';
import { greet } from './greet.js';
import { admin } from './admin.js';
import { installHelp, offerInstall } from './install.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const WORD = { in: 'Ingreso', out: 'Salida' }, DONE = { in: 'Ingreso exitoso', out: 'Salida exitosa' };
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

// ---------- Entrar ----------
const keyInput = (ac = 'current-password') => h('input', { type: 'password', autocomplete: ac, maxLength: 64 });
const userInput = (v = '') => h('input', { autocomplete: 'username', autocapitalize: 'none', spellcheck: false, maxLength: 40, value: v });
const back = (fn, t = 'Atrás') => h('button', { type: 'button', class: 'plain', onclick: fn }, t);
const same = (a, b) => { if (a.value !== b.value) throw new Error('Las dos claves no son iguales.'); };
function welcome() {
  const user = userInput(), pass = keyInput();
  show(h('section', { class: 'sheet' }, h('h1', {}, 'Control de asistencia'), form([field('Usuario', user), field('Clave', pass)], 'Entrar', async () => {
    if (!user.value.trim() || !pass.value) throw new Error('Escribe tu usuario y tu clave.');
    const code = await login(user.value, pass.value);
    await db.restore(await download(code), code, 'choose', { admin: await hashPin(pass.value), user: cleanUser(user.value) }); choose();
  }, [back(forgot, 'Olvidé la clave')]),
  h('div', { class: 'first' }, h('p', {}, '¿Es la primera vez que usas la app?'), h('button', { class: 'plain', onclick: create }, 'Crear mi tienda'))));
}
function create() {
  const shop = h('input', { maxLength: 60, autocomplete: 'organization' }), user = userInput(), a = keyInput('new-password'), b = keyInput('new-password');
  show(h('section', { class: 'sheet' }, h('h1', {}, 'Crear mi tienda'), form([field('Nombre de la tienda', shop), field('Usuario', user, 'Por ejemplo: salma'),
    field('Clave', a, 'Al menos 8 letras o números. Con ella entras desde cualquier equipo.'), field('Repite la clave', b)], 'Crear tienda', async () => {
    if (!shop.value.trim()) throw new Error('Escribe el nombre de la tienda.');
    checkAccount(user.value, a.value); same(a, b);
    await db.setup({ shop: shop.value.trim(), admin: await hashPin(a.value) }); await db.setSetting('fresh', true);
    try { await saveAccount(user.value, a.value); await upload(); } catch (e) { await db.wipe(); throw e; }
    await db.setSetting('role', 'choose'); choose();
  }, [back(welcome)])));
}
/** Registra este equipo: 'users' solo marca, 'both' marca y administra, y el de administrador solo consulta. */
async function choose() {
  stop();
  const role = await db.getSetting('role'), mode = await db.getSetting('mode') ?? 'both', now = role === 'kiosk' ? mode : role === 'viewer' ? 'admin' : '';
  const err = h('p', { class: 'error', role: 'alert', hidden: true });
  const pick = (id, title, text, go) => h('button', { class: 'choice', onclick: async () => {
    const all = [...document.querySelectorAll('.choice')]; all.forEach(x => { x.disabled = true; }); err.hidden = true;
    try { await go(); } catch (e) { err.textContent = e.message; err.hidden = false; } finally { all.forEach(x => { x.disabled = false; }); }
  } }, h('strong', {}, title), h('span', {}, text), id === now && h('em', {}, 'Así está registrado ahora'));
  show(h('section', { class: 'sheet' }, await logo(), h('h1', {}, 'Registrar este equipo'), h('p', { class: 'lead' }, `${await db.getSetting('shop')}. Elige para qué se va a usar.`),
    h('div', { class: 'stack' },
      pick('users', 'Equipo de usuarios', 'Los empleados marcan ingreso y salida. No se puede administrar.', () => toPoint('users')),
      pick('admin', 'Equipo de administrador', 'Tú consultas las horas y descargas el Excel. Aquí no se marca.', async () => {
        if (role === 'kiosk' && !await confirmBox('Equipo de administrador', 'Los empleados ya no podrán marcar en este equipo.', 'Continuar')) return;
        await becomeViewer(); navigator.storage?.persist?.(); openAdmin('horas'); }),
      pick('both', 'Equipo de usuarios y administrador', 'Los empleados marcan, y tú agregas empleados y corriges horas con tu clave.', () => toPoint('both'))), err,
    now ? h('button', { class: 'quiet', onclick: () => role === 'kiosk' ? kiosk() : openAdmin('horas') }, 'Volver sin cambiar') : h('button', { class: 'quiet', onclick: signOut }, 'Salir de esta cuenta')));
}
async function toPoint(mode) {
  if (mode === 'users' && !(await db.employees()).some(e => e.active)) throw new Error('Aún no hay empleados. Elige «Equipo de usuarios y administrador», agrégalos y después cambia el tipo de equipo.');
  if (await db.getSetting('role') !== 'kiosk') {
    await becomePoint(); navigator.storage?.persist?.(); autoBackup();
  }
  await db.setSetting('mode', mode);
  (await db.employees()).some(e => e.active) ? kiosk() : openAdmin('empleados');
}
async function signOut() { await db.wipe(); welcome(); }
/** Llegaron datos de otro equipo: actualiza la pantalla de marcar si nadie la está usando. */
let team = '';
const signature = async es => JSON.stringify([(await db.getSetting('brand'))?.at, es.filter(e => e.active).map(e => [e.id, e.name, e.updatedAt])]);
addEventListener('sincronizado', async () => {
  const board = $('.board'); if (!board) return;
  if (await signature(await db.employees()) !== team && !$('.name, .done, dialog')) kiosk(); else fillBoard(board);
});

// ---------- Marcar ----------
async function kiosk() {
  const me = ++turn, alive = () => me === turn;
  const video = h('video', { muted: true, playsInline: true, 'aria-label': 'Cámara' });
  const liquid = h('div', { class: 'liquid' }), bottle = h('div', { class: 'body' }, video, liquid);
  const panel = h('div', { class: 'panel', 'aria-live': 'polite' }), clock = h('p', { class: 'clock' }), date = h('p', { class: 'date' }), board = h('section', { class: 'board', 'aria-label': 'Ingresos y salidas de hoy' });
  const fill = n => liquid.style.setProperty('height', `${n}%`);
  const shop = await db.getSetting('shop'), people = (await db.employees()).filter(e => e.active), users = await db.getSetting('mode') === 'users';
  const mark = await logo(), sign = await signature(people);
  if (!alive()) return;
  team = sign;
  show(h('section', { class: 'kiosk' },
    h('header', {}, h('div', { class: 'shop' }, mark, h('strong', {}, shop)), h('button', { class: 'quiet', onclick: () => { stop(); openAdmin(); } }, users ? 'Tipo de equipo' : 'Administrar')),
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
  const say = t => { if (hint && hint.textContent !== t) { hint.classList.remove('alert'); hint.textContent = t; } };
  let alertUntil = 0;
  /** Alerta visible. Cada una dura al menos 1,8 s para que se alcance a leer. */
  const warn = ([title, text]) => {
    if (!hint || Date.now() < alertUntil || hint.textContent === title + text) return;
    alertUntil = Date.now() + 1800; hint.classList.add('alert'); hint.replaceChildren(h('strong', {}, title), h('span', {}, text));
  };
  // Primero la cara: el PIN solo se ofrece tras FACE_FIRST ms sin reconocer a quien está al frente o a quien pide ayuda.
  const FACE_FIRST = 8000;
  let trying = 0, asked = false, slot, lastFace = Date.now();
  const help = () => slot.replaceChildren(h('button', { class: 'quiet', onclick: () => { trying = Date.now(); asked = true; slot.replaceChildren(h('p', { class: 'rule' }, 'Mira de frente a la cámara, con buena luz.')); } }, '¿No te reconoce?'));
  const idle = () => { trying = 0; asked = false; hint = h('p', { class: 'hint' }); slot = h('div', { class: 'help' }); panel.replaceChildren(hint, slot); help(); fill(0); };
  const offerPin = () => {
    const now = Date.now();
    if (trying && !asked && now - lastFace > 5000) { trying = 0; help(); } // se fue
    else if (trying && now - trying > FACE_FIRST + 30000) { trying = 0; asked = false; help(); }
    else if (trying && now - trying > FACE_FIRST && !slot.querySelector('.plain')) slot.replaceChildren(pinButton());
  };
  const paused = (text, button) => { face.stopCamera(); fill(0); bottle.classList.add('off'); hint = null;
    panel.replaceChildren(h('p', { class: 'hint' }, text), h('button', { class: 'main', onclick: () => kiosk() }, button), pinButton()); };

  if (!people.length) { panel.append(h('p', { class: 'hint' }, users ? 'No hay empleados activos. Entra a Tipo de equipo para cambiarlo y agregarlos.' : 'Aún no hay empleados. Entra a Administrar para agregarlos.')); bottle.classList.add('off'); return; }
  idle();
  if (!people.some(e => e.descriptors?.length)) { bottle.classList.add('off'); slot.replaceChildren(pinButton()); say('Marca tu ingreso o salida con tu PIN.'); return; }
  say('Preparando la cámara');
  try { await face.startCamera(video); if (!alive()) return; await face.load(); }
  catch (e) { if (alive()) paused(e instanceof TypeError ? 'No se pudo cargar el reconocimiento. Conéctate a internet e inténtalo de nuevo.' : e.message, 'Reintentar'); return; }

  let who = null, count = 0, unknown = 0, far = 0, recent = null;
  lastFace = Date.now();
  while (alive()) {
    if (!face.cameraOn()) return paused('La cámara se detuvo.', 'Encender cámara');
    let r; try { r = await face.read(video); } catch { r = 'none'; }
    if (!alive()) return;
    if (r !== 'none') lastFace = Date.now();
    if (typeof r === 'string') {
      who = null; count = 0; if (Date.now() - lastFace > 1500) unknown = 0; fill(0);
      far = r === 'far' ? far + 1 : 0;
      if (r === 'many') warn(['Una sola persona a la vez', 'Los demás, un paso atrás.']);
      else if (far > 2) warn(['Acércate a la cámara', 'Tu cara se ve muy pequeña.']);
      else if (r === 'none' && face.light(video) < 30) warn(['Falta luz', 'La cámara no alcanza a ver.']);
      else if (Date.now() > alertUntil) say('Acércate y mira la cámara');
      if (Date.now() - lastFace > 120000) return paused('Cámara en pausa.', 'Marcar ingreso o salida');
    } else {
      const m = bestMatch(r.descriptor, people);
      if (!m) { count = 0; who = null; fill(0); trying ||= Date.now(); if (++unknown > 3) warn(advice(r, unknown)); else if (Date.now() > alertUntil) say('Mira de frente a la cámara'); }
      else if (recent && recent.id === m.employee.id && Date.now() < recent.until) {
        say(`Listo, ${m.employee.name}`); fill(0); trying = 0;
        if (!slot.querySelector('.again')) slot.replaceChildren(h('button', { class: 'plain again', onclick: () => { recent = null; } }, recent.next === 'out' ? 'Marcar salida' : 'Marcar ingreso'));
      }
      else {
        unknown = 0; count = who === m.employee.id ? count + 1 : 1; who = m.employee.id; fill(count * 28); say('Reconociendo');
        if (count >= 3) {
          const done = await ask(m.employee, 'face', face.snap(video), panel, alive);
          if (!alive()) return;
          const next = nextAction(await db.punchesOf(m.employee.id), Date.now());
          if (!alive()) return;
          recent = { id: who, next, until: Date.now() + (done ? 15000 : 4000) }; who = null; count = 0; lastFace = Date.now(); idle();
        }
      }
    }
    if (hint && slot.querySelector('.again') && (!recent || Date.now() > recent.until)) help();
    if (hint) offerPin();
    await sleep(220);
  }
}
/** Ingresos y salidas de hoy, más los turnos de anoche que siguen abiertos. */
async function fillBoard(board) {
  const [es, ps] = [await db.employees(), await db.punches()], now = Date.now(), day = startOfDay(now);
  const shifts = buildShifts(ps, now), best = mostPunctual(shifts, es, now);
  const rows = shifts.filter(s => s.day >= day || s.status === 'open').reverse();
  const cell = p => h('td', {}, p ? hour(p.at) : '');
  board.replaceChildren(h('h2', {}, 'Ingresos y salidas de hoy'), rows.length
    ? h('table', {}, h('thead', {}, h('tr', {}, ['Empleado', 'Ingreso', 'Salida', 'Horas'].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, rows.map(s => h('tr', {}, h('th', { scope: 'row' }, es.find(e => e.id === s.employeeId)?.name ?? ''), cell(s.in),
        s.status === 'open' ? h('td', { class: 'now' }, 'Trabajando') : cell(s.out), h('td', {}, s.status.startsWith('missing') ? 'Incompleto' : fmt(s.ms))))))
    : h('p', { class: 'empty' }, 'Nadie ha marcado hoy.'), best ? award(best) : '');
}
const monthName = new Intl.DateTimeFormat('es', { month: 'long' });
/** El más puntual del mes. La foto solo sale si la persona lo autorizó. */
function award({ employee: e, onTime, days, month }) {
  return h('figure', { class: 'award' }, e.praiseAt && e.photo ? h('img', { src: e.photo, alt: '' }) : h('span', { class: 'initial', 'aria-hidden': 'true' }, e.name[0].toUpperCase()),
    h('figcaption', {}, h('span', {}, `Más puntual de ${monthName.format(month)}`), h('strong', {}, e.name), h('span', {}, `A tiempo ${onTime} de ${days} días`)));
}
function stop() { turn++; face.stopCamera(); }

/** Muestra nombre y botones. Resuelve true si marcó. */
function ask(e, method, src, panel, alive) {
  return new Promise(async ok => {
    await Promise.race([upload(), sleep(2000)]); // por si marcó en otro equipo
    const list = await db.punchesOf(e.id), now = Date.now(), next = nextAction(list, now);
    const last = list.filter(p => !p.voided).sort((a, b) => b.at - a.at)[0];
    if (!alive()) return ok(false);
    const timer = setTimeout(() => ok(false), 15000);
    const mark = type => async ev => {
      const from = ev.currentTarget;
      clearTimeout(timer); panel.querySelectorAll('button').forEach(b => { b.disabled = true; });
      const at = Date.now();
      if (last && last.type === type && Math.abs(at - last.at) < 60000) { /* repetida; la contraria sí se guarda */ message(panel, 'Ya quedó registrado', `${WORD[last.type]} a las ${hour(last.at)}`); return setTimeout(() => ok(true), 3000); }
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
        greet({ type, name: e.name, from, detail: `${DONE[type]}, ${hour(at)}${extra ? `. ${extra}` : ''}` });
        message(panel, DONE[type], `${e.name}, ${hour(at)}${extra ? `. ${extra}` : ''}`, type);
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
  const viewer = await db.getSetting('role') === 'viewer', users = !viewer && await db.getSetting('mode') === 'users';
  if (users && tab) return choose(); // en un equipo de usuarios no se administra
  if (!tab) {
    const me = ++turn;
    const key = keyInput(), mark = await logo();
    show(h('section', { class: 'sheet' }, mark, h('h1', {}, users ? 'Tipo de equipo' : 'Administrar'), form([field('Clave de administrador', key)], 'Entrar', async () => {
      await adminKey(key.value); openAdmin(viewer ? 'horas' : 'hoy');
    }, viewer ? [] : [h('button', { type: 'button', class: 'plain', onclick: () => kiosk() }, 'Volver')]),
    h('button', { class: 'quiet', onclick: viewer ? () => showLink() : forgot }, 'Olvidé la clave'), viewer && h('button', { class: 'quiet', onclick: signOut }, 'Salir de esta cuenta')));
    key.focus();
    if (!viewer) setTimeout(() => { if (me === turn) kiosk(); }, 90000);
    return;
  }
  turn++;
  if (viewer) await refreshViewer().catch(() => {});
  admin({ tab, viewer, leave: () => { stop(); viewer ? openAdmin() : kiosk(); }, install: installHelp, account: async () => { if (await accountBox()) openAdmin(tab); }, change: choose });
}
/** Comprueba la clave en este equipo; si no coincide, en el servidor, por si se cambió desde otro. */
async function adminKey(value) {
  try { await guarded('admin', value, await db.getSetting('admin'), 'La clave no es correcta.'); } catch (e) {
    const user = await db.getSetting('user');
    if (!user || !e.message.startsWith('La clave')) throw e;
    if (await login(user, value).catch(() => null) !== await db.getSetting('code')) throw e;
    await db.setSetting('admin', await hashPin(value)); await db.setSetting('tries:admin', { n: 0, until: 0 });
  }
}
async function accountBox() {
  const saved = await db.getSetting('user');
  return dialog(saved ? 'Cambiar usuario o clave' : 'Crear usuario y clave', close => {
    const user = userInput(saved), a = keyInput('new-password'), b = keyInput('new-password');
    return form([field('Usuario', user, saved ? '' : 'Por ejemplo: salma'), field('Clave nueva', a, 'Al menos 8 letras o números.'), field('Repite la clave', b)], 'Guardar', async () => {
      same(a, b); await saveAccount(user.value, a.value); await upload(); close(true);
    }, [back(() => close(false), 'Cancelar')]);
  });
}
async function forgot() {
  turn++;
  const known = await db.getSetting('code'), code = h('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: false });
  show(h('section', { class: 'sheet' }, h('h1', {}, 'Olvidé la clave'), h('p', { class: 'lead' }, 'En tu celular o computador donde ves las horas, abre la app y toca Olvidé la clave. Te mostrará 6 números.'),
    form([field('Los 6 números', code, 'También sirve el código de respaldo de Ajustes.')], 'Continuar', async () => {
      const full = await resolveCode(code.value);
      if (known) { if (normalizeCode(full) !== normalizeCode(known)) throw new Error('Esos números son de otra tienda.'); if (await accountBox()) openAdmin('hoy'); return; }
      await db.restore(await download(full), full, 'choose');
      if (await accountBox()) choose(); else signOut();
    }, [back(() => known ? openAdmin() : welcome())])));
}

async function start() {
  const role = await db.getSetting('role');
  if (!role) return welcome();
  if (role === 'choose') return choose();
  if (role === 'replaced') await db.setSetting('role', 'kiosk'); // versión anterior: solo permitía un equipo
  if (role === 'viewer') return openAdmin();
  db.cleanPhotos(); setInterval(db.cleanPhotos, 864e5); autoBackup(); kiosk();
}
offerInstall();
// Al llegar una versión nueva, recarga en cualquier pantalla si nadie está marcando, escribiendo o corrigiendo.
const busy = () => !!$('.name, .done, .greet, dialog, .admin') || [...document.querySelectorAll('input')].some(i => i.value);
let updated = false;
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { updated = true; });
setInterval(() => { if (updated && !busy()) location.reload(); }, 1000);
const checkVersion = () => navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
setInterval(checkVersion, 10 * 60000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
start().catch(() => show(h('section', { class: 'sheet' }, h('h1', {}, 'No se pudieron abrir los datos'), h('p', {}, 'Cierra la navegación privada o libera espacio en el equipo, y abre la app de nuevo.'))));
