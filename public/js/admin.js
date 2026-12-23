import { $, h, show, hour, dayLong, dayShort, localInput, field, form, dialog, confirmBox } from './ui.js';
import * as db from './db.js';
import * as face from './face.js';
import { bestMatch, distance } from './match.js';
import { buildShifts, orphanOut, period, summarize, fmt, floorMin, startOfDay, H } from './hours.js';
import { hashPin } from './crypto.js';
import { upload, pending } from './backup.js';
import { workbook } from './xlsx.js';
import { logo, readLogo } from './brand.js';


const WORD = { in: 'Ingreso', out: 'Salida' }, METHOD = { face: 'Cara', pin: 'PIN', manual: 'Administrador' };
const STATUS = { ok: '', open: 'Trabajando ahora', 'missing-out': 'Falta la salida', 'missing-in': 'Falta el ingreso' };
const flagged = p => p.reason && !p.reviewed && !p.voided;
let ctx, view = { kind: 'quincena', offset: 0 }, session = 0, last = 0;
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { last = Date.now(); });

export function admin(options) {
  ctx = options; last = Date.now(); const me = ++session;
  const timer = setInterval(() => {
    if (me !== session || !$('.admin')) return clearInterval(timer);
    if (Date.now() - last > 180000) { clearInterval(timer); leave(); }
  }, 5000);
  go(ctx.tab);
}
function leave() { session++; document.querySelectorAll('dialog').forEach(d => d.close()); ctx.leave(); }
async function go(tab) {
  ctx.tab = tab;
  const tabs = ctx.viewer ? { hoy: 'Hoy', horas: 'Horas' } : { hoy: 'Hoy', horas: 'Horas', empleados: 'Empleados', ajustes: 'Ajustes' };
  const data = { es: await db.employees(), ps: await db.punches(), savedAt: await db.getSetting('savedAt'), user: await db.getSetting('user') };
  const content = await { hoy: today, horas: report, empleados: people, ajustes: settings }[tab](data);
  show(h('section', { class: 'admin' },
    h('nav', { 'aria-label': 'Secciones' }, Object.entries(tabs).map(([k, v]) => h('button', { 'aria-current': k === tab ? 'page' : null, onclick: () => go(k) }, v)), h('button', { class: 'exit', onclick: leave }, 'Salir')),
    ctx.viewer && h('p', { class: 'note' }, `Solo consulta. Datos del ${dayLong(data.savedAt)} a las ${hour(data.savedAt)}. `, h('button', { class: 'quiet', onclick: ctx.change }, 'Cambiar tipo de equipo')),
    h('div', { class: 'content' }, content)));
}
const refresh = () => go(ctx.tab);
const nameOf = (es, id) => es.find(e => e.id === id)?.name ?? 'Sin nombre';

// ---------- Hoy ----------
function today({ es, ps, user }) {
  const now = Date.now(), shifts = buildShifts(ps, now), day = startOfDay(now);
  const open = shifts.filter(s => s.status === 'open'), since = now - 62 * 864e5;
  const issues = shifts.filter(s => s.status.startsWith('missing') && s.day > since), flags = ps.filter(p => flagged(p)).sort((a, b) => b.at - a.at);
  const done = es.filter(e => e.active && !open.some(s => s.employeeId === e.id));
  return [h('h1', {}, dayLong(now)),
    !ctx.viewer && !user && h('div', { class: 'warn' }, h('p', {}, 'Crea tu usuario y clave. Con ellos entras desde cualquier equipo y recuperas todo si este se daña.'), h('button', { class: 'plain', onclick: ctx.account }, 'Crear usuario y clave')),
    h('h2', {}, 'Trabajando ahora'), open.length ? h('ul', { class: 'list' }, open.map(s => h('li', {}, h('strong', {}, nameOf(es, s.employeeId)), h('span', {}, `Desde las ${hour(s.in.at)}`), h('b', {}, fmt(s.ms))))) : h('p', { class: 'empty' }, 'Nadie tiene un ingreso abierto.'),
    done.length > 0 && [h('h2', {}, 'No están trabajando'), h('ul', { class: 'list' }, done.map(e => { const t = shifts.filter(s => s.employeeId === e.id && s.day === day && s.status === 'ok'); return h('li', {}, h('strong', {}, e.name), h('span', {}, t.length ? `Salió a las ${hour(t.at(-1).out.at)}` : 'Sin turnos hoy'), h('b', {}, t.length ? fmt(t.reduce((n, s) => n + s.ms, 0)) : '')); }))],
    issues.length > 0 && [h('h2', {}, 'Turnos incompletos'), h('p', {}, 'No suman horas hasta que agregues la marcación que falta.'), h('ul', { class: 'list' }, issues.map(s => shiftRow(s, nameOf(es, s.employeeId))))],
    flags.length > 0 && [h('h2', {}, 'Por revisar'), h('ul', { class: 'list' }, flags.map(p => h('li', {}, h('strong', {}, nameOf(es, p.employeeId)), h('span', {}, `${WORD[p.type]}, ${dayShort(p.at)}, ${hour(p.at)}. ${p.reason}.`), !ctx.viewer && h('button', { class: 'plain', onclick: () => punchDialog(p) }, 'Revisar'))))],
  ];
}
function shiftRow(s, title) {
  const p = s.in ?? s.out;
  return h('li', { class: s.status.startsWith('missing') ? 'bad' : '' }, h('strong', {}, title),
    h('span', { class: 'times' }, ['in', 'out'].map(k => s[k]
      ? h('button', { class: 'time', disabled: ctx.viewer, title: `Ver ${WORD[k].toLowerCase()}`, onclick: () => punchDialog(s[k]) }, `${WORD[k]} ${hour(s[k].at)}${k === 'out' && startOfDay(s.out.at) !== s.day ? ' (día siguiente)' : ''}`)
      : s.status === 'open' ? h('em', {}, STATUS.open)
        : ctx.viewer ? h('em', {}, STATUS[s.status]) : h('button', { class: 'plain', onclick: () => addDialog(p.employeeId, k, p.at + (k === 'out' ? 8 : -8) * H) }, `Agregar ${WORD[k].toLowerCase()}`))),
    h('b', {}, s.status === 'ok' || s.status === 'open' ? fmt(s.ms) : ''));
}
async function punchDialog(p) {
  const src = await db.photo(p.id);
  const at = h('input', { type: 'datetime-local', value: localInput(p.at) }), type = h('select', {}, Object.entries(WORD).map(([k, v]) => h('option', { value: k, selected: k === p.type }, v))), note = h('input', { maxLength: 120, placeholder: 'Por ejemplo: olvidó marcar' });
  const need = () => { if (!note.value.trim()) throw new Error('Escribe el motivo del cambio.'); return note.value.trim(); };
  const changed = await dialog('Marcación', close => [
    src && h('img', { class: 'shot', src, alt: 'Foto tomada al marcar' }),
    h('p', {}, `${METHOD[p.method]}. ${dayLong(p.at)}, ${hour(p.at)}.${p.reason ? ` ${p.reason}.` : ''}`),
    flagged(p) && h('button', { class: 'main wide', onclick: async () => { await db.amendPunch(p.id, { reviewed: true }, 'Revisada'); close(true); } }, 'Está bien'),
    form([field('Tipo', type), field('Fecha y hora', at), field('Motivo', note)], 'Guardar cambio', async () => {
      const t = new Date(at.value).getTime(), why = need();
      validTime(t); await needsIn({ ...p, type: type.value, at: t }); await db.amendPunch(p.id, { type: type.value, at: t === floorMin(p.at) ? p.at : t, reviewed: true }, why); close(true);
    }, [h('button', { type: 'button', class: 'plain', onclick: () => close(false) }, 'Cancelar'),
      h('button', { type: 'button', class: 'danger', onclick: async ev => {
        if (!note.value.trim()) { note.focus(); note.placeholder = 'Escribe el motivo para anularla'; return; }
        await db.amendPunch(p.id, { voided: true, reviewed: true }, need()); close(true);
      } }, 'Anular')]),
    p.history.length > 0 && h('details', {}, h('summary', {}, 'Cambios anteriores'), h('ul', {}, p.history.map(x => h('li', {}, `${dayShort(x.when)}, ${hour(x.when)}: ${x.note}.${x.from.at && x.from.at !== x.to.at ? ` Antes: ${dayShort(x.from.at)}, ${hour(x.from.at)}.` : ''}${x.from.type && x.from.type !== x.to.type ? ` Antes: ${WORD[x.from.type].toLowerCase()}.` : ''}`)))),
  ]);
  if (changed) refresh();
}
function validTime(t) {
  if (!t) throw new Error('Elige la fecha y la hora.');
  if (t > Date.now() + 60000) throw new Error('La hora no puede estar en el futuro.');
}
async function needsIn(punch) {
  if (orphanOut(await db.punchesOf(punch.employeeId), punch)) throw new Error('No hay un ingreso antes de esa salida. Agrega primero el ingreso.');
}
async function addDialog(employeeId, type, suggested) {
  const at = h('input', { type: 'datetime-local', value: localInput(Math.min(suggested, Date.now())) }), kind = h('select', {}, Object.entries(WORD).map(([k, v]) => h('option', { value: k, selected: k === type }, v))), note = h('input', { maxLength: 120, placeholder: 'Por ejemplo: olvidó marcar' });
  if (await dialog('Agregar marcación', close => form([field('Tipo', kind), field('Fecha y hora', at), field('Motivo', note)], 'Agregar', async () => {
    const t = new Date(at.value).getTime(); validTime(t);
    if (!note.value.trim()) throw new Error('Escribe el motivo.');
    await needsIn({ employeeId, type: kind.value, at: t });
    const p = await db.addPunch({ employeeId, type: kind.value, at: t, method: 'manual' });
    await db.amendPunch(p.id, { reviewed: true }, note.value.trim()); close(true);
  }, [h('button', { type: 'button', class: 'plain', onclick: () => close(false) }, 'Cancelar')]))) refresh();
}

// ---------- Horas ----------
function report({ es, ps }) {
  const now = Date.now(), p = period(view.kind, now, view.offset), rows = summarize(buildShifts(ps, now), es, p).filter(r => r.employee.active || r.shifts.length);
  const label = view.kind === 'dia' ? dayLong(p.from) : `${dayShort(p.from)} al ${dayShort(p.to - 1)}`;
  const issues = rows.reduce((n, r) => n + r.issues, 0);
  return [h('div', { class: 'seg', role: 'group', 'aria-label': 'Periodo' }, Object.entries({ dia: 'Día', semana: 'Semana', quincena: 'Quincena' }).map(([k, v]) => h('button', { 'aria-pressed': String(view.kind === k), onclick: () => { view = { kind: k, offset: 0 }; refresh(); } }, v))),
    h('div', { class: 'range' }, h('button', { class: 'plain', onclick: () => { view.offset--; refresh(); } }, 'Anterior'), h('h1', {}, label), h('button', { class: 'plain', disabled: view.offset >= 0, onclick: () => { view.offset++; refresh(); } }, 'Siguiente')),
    issues > 0 && h('p', { class: 'warn' }, `${issues === 1 ? 'Hay 1 turno incompleto que no suma' : `Hay ${issues} turnos incompletos que no suman`} horas. Corrígelo antes de pagar.`),
    rows.length ? rows.map(r => h('details', { class: 'person' }, h('summary', {}, h('strong', {}, r.employee.name), h('span', {}, `${r.days} ${r.days === 1 ? 'día' : 'días'}${r.issues ? `, ${r.issues} por corregir` : ''}${r.open ? ', trabajando ahora' : ''}`), h('b', {}, fmt(r.ms))),
      r.shifts.length ? h('ul', { class: 'list' }, r.shifts.map(s => shiftRow(s, dayShort(s.day)))) : h('p', { class: 'empty' }, 'Sin marcaciones en estas fechas.'),
      !ctx.viewer && h('button', { class: 'plain', onclick: () => addDialog(r.employee.id, 'in', Math.min(p.from + 8 * H, now)) }, 'Agregar marcación'))) : h('p', { class: 'empty' }, 'Agrega empleados para ver sus horas.'),
    rows.length > 0 && h('button', { class: 'main', onclick: () => excel(rows, p) }, 'Descargar para Excel')];
}
async function excel(rows, p) {
  // Excel guarda fechas como días desde 1899-12-30, en hora local.
  const serial = t => (floorMin(t) - new Date(t).getTimezoneOffset() * 60000) / 864e5 + 25569;
  const day = t => ({ n: Math.floor(serial(t)), style: 'date' }), time = x => x ? hour(x.at) : '', span = ms => ({ n: ms / 864e5, style: 'time' });
  const notes = s => [STATUS[s.status], ...[s.in, s.out].filter(Boolean).flatMap(x => [x.reason, ...x.history.map(y => y.note).filter(n => n !== 'Revisada')])].filter(Boolean).join('. ');
  const bytes = workbook([
    { name: 'Resumen', widths: [28, 10, 14, 16, 18], rows: [['Empleado', 'Días', 'Horas', 'Horas (decimal)', 'Turnos incompletos'], ...rows.map(r => [r.employee.name, { n: r.days, style: undefined }, span(r.ms), { n: r.ms / H }, { n: r.issues }])] },
    { name: 'Detalle', widths: [28, 13, 12, 12, 10, 16, 50], rows: [['Empleado', 'Fecha', 'Ingreso', 'Salida', 'Horas', 'Horas (decimal)', 'Observaciones'], ...rows.flatMap(r => r.shifts.map(s => [r.employee.name, day(s.day), time(s.in), time(s.out), s.status === 'ok' ? span(s.ms) : '', s.status === 'ok' ? { n: s.ms / H } : '', notes(s)]))] },
  ]);
  const name = `horas-${localInput(p.from).slice(0, 10)}-al-${localInput(p.to - 1).slice(0, 10)}.xlsx`, type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const file = new File([bytes], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = h('a', { href: URL.createObjectURL(file), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ---------- Empleados ----------
function people({ es }) {
  const active = es.filter(e => e.active), gone = es.filter(e => !e.active);
  return [h('h1', {}, 'Empleados'), active.length ? h('ul', { class: 'list' }, active.map(e => h('li', {}, e.photo && h('img', { class: 'avatar', src: e.photo, alt: '' }), h('strong', {}, e.name), h('span', {}, e.descriptors?.length ? 'Cara y PIN' : 'Solo PIN'), h('button', { class: 'plain', onclick: () => employeeForm(e, es) }, 'Editar')))) : h('p', { class: 'empty' }, 'Agrega a la primera persona del equipo.'),
    h('button', { class: 'main', onclick: () => employeeForm(null, es) }, 'Agregar empleado'),
    gone.length > 0 && [h('h2', {}, 'Retirados'), h('p', {}, 'Se borraron su cara, sus fotos y su PIN. Sus horas siguen en los reportes.'), h('ul', { class: 'list' }, gone.map(e => h('li', {}, h('strong', {}, e.name))))]];
}
function employeeForm(e, es) {
  const name = h('input', { maxLength: 60, value: e?.name ?? '', autocomplete: 'off' }), pin = h('input', { type: 'password', inputMode: 'numeric', maxLength: 6, autocomplete: 'new-password' });
  const agree = h('input', { type: 'checkbox' }), start = h('input', { type: 'time', value: e?.start ?? '' }), praise = h('input', { type: 'checkbox', checked: !!e?.praiseAt });
  let scan = null, dropFace = false;
  const state = h('p', {}, e?.descriptors?.length ? 'Cara registrada.' : 'Sin cara registrada. Podrá marcar con PIN.');
  const wipe = e?.descriptors?.length ? h('button', { type: 'button', class: 'plain', onclick: () => { scan = null; dropFace = true; state.textContent = 'La cara se borrará al guardar.'; } }, 'Borrar cara') : null;
  const take = h('button', { type: 'button', class: 'plain', onclick: async () => {
    if (!agree.checked && !e?.consentAt) { state.textContent = 'Primero, la persona debe leer y marcar la autorización.'; agree.focus(); return; }
    const r = await enroll(es.filter(x => x.id !== e?.id)); if (r) { scan = r; dropFace = false; state.textContent = 'Cara lista. Guarda para terminar.'; }
  } }, e?.descriptors?.length ? 'Registrar la cara de nuevo' : 'Registrar cara');
  $('.content').replaceChildren(h('h1', {}, e ? 'Editar empleado' : 'Nuevo empleado'), form([
    field('Nombre completo', name), field(e ? 'PIN nuevo' : 'PIN', pin, e ? 'Déjalo vacío para conservar el actual.' : 'De 4 a 6 números. Que lo escriba el empleado.'),
    field('Hora de ingreso', start, 'Opcional. Sirve para elegir al más puntual del mes, con 5 minutos de tolerancia.'),
    !e?.consentAt && h('label', { class: 'check' }, agree, h('span', {}, 'Autorizo que la tienda use mi cara y una foto en cada marcación solo para controlar mi asistencia. Puedo negarme y marcar con PIN. Mis datos de cara se borran cuando me retire o cuando lo pida.')),
    state, h('div', { class: 'row start' }, take, wipe),
    h('label', { class: 'check' }, praise, h('span', {}, 'Opcional: autorizo que mi foto se muestre en la pantalla de la tienda si soy el más puntual.')),
  ], 'Guardar empleado', async () => {
    const n = name.value.trim().replace(/\s+/g, ' ');
    if (!n) throw new Error('Escribe el nombre.');
    if (es.some(x => x.active && x.id !== e?.id && x.name.toLowerCase() === n.toLowerCase())) throw new Error('Ya hay un empleado con ese nombre. Agrega un apellido para distinguirlos.');
    if ((!e || pin.value) && !/^\d{4,6}$/.test(pin.value)) throw new Error('El PIN debe tener entre 4 y 6 números.');
    const next = { ...(e ?? { id: crypto.randomUUID(), active: true, createdAt: Date.now() }), name: n };
    if (pin.value) next.pin = await hashPin(pin.value);
    if (scan) Object.assign(next, scan, { consentAt: e?.consentAt ?? Date.now() });
    next.start = start.value; next.praiseAt = praise.checked ? e?.praiseAt ?? Date.now() : 0;
    if (dropFace) { delete next.descriptors; delete next.photo; delete next.consentAt; }
    await db.saveEmployee(next); refresh();
  }, [h('button', { type: 'button', class: 'plain', onclick: refresh }, 'Cancelar'),
    e && h('button', { type: 'button', class: 'danger', onclick: async () => {
      if (await confirmBox(`¿Retirar a ${e.name}?`, 'Se borrarán su cara, sus fotos y su PIN. No se puede deshacer. Sus horas se conservan.', 'Retirar')) { await db.retire(e.id); refresh(); }
    } }, 'Retirar')]));
}
/** Toma 5 lecturas de la misma cara. Devuelve {descriptors, photo} o undefined. */
function enroll(others) {
  const steps = ['Mira de frente', 'Gira un poco a la izquierda', 'Gira un poco a la derecha', 'Levanta un poco la cara', 'Mira de frente otra vez'];
  const video = h('video', { muted: true, playsInline: true, 'aria-label': 'Cámara' }), say = h('p', { class: 'hint', 'aria-live': 'polite' }, 'Preparando la cámara'), bar = h('progress', { max: steps.length, value: 0, 'aria-label': 'Avance' });
  let on = true;
  return dialog('Registrar cara', close => {
    (async () => {
      try {
        await face.startCamera(video); await face.load();
        const got = []; let photo, ready = Date.now() + 1200;
        while (on && got.length < steps.length) {
          last = Date.now(); say.textContent = steps[got.length];
          const r = await face.read(video);
          if (r === 'many') say.textContent = 'Solo debe verse una persona'; else if (r === 'far') say.textContent = 'Acércate un poco más';
          else if (r !== 'none' && Date.now() > ready) {
            if (!got.length) {
              const twin = bestMatch(r.descriptor, others);
              if (twin) throw new Error(`Esta cara ya está registrada como ${twin.employee.name}.`);
              photo = face.snap(video);
            }
            if (!got.length || distance(got[0], r.descriptor) < 0.55) { got.push(r.descriptor); bar.value = got.length; ready = Date.now() + 1300; }
          }
          await new Promise(f => setTimeout(f, 150));
        }
        if (on) close({ descriptors: got, photo });
      } catch (e) { if (on) say.textContent = e instanceof TypeError ? 'No se pudo cargar el reconocimiento. Conéctate a internet e inténtalo de nuevo.' : e.message; face.stopCamera(); }
    })();
    return [h('div', { class: 'enroll' }, video), bar, say, h('div', { class: 'row' }, h('button', { class: 'plain', onclick: () => close() }, 'Cancelar'))];
  }).finally(() => { on = false; face.stopCamera(); });
}

// ---------- Ajustes ----------
async function settings({ savedAt, user }) {
  const status = h('p', {}, await pending() ? `Hay cambios sin copiar. ${savedAt ? `Última copia: ${dayLong(savedAt)}, ${hour(savedAt)}.` : 'Aún no hay ninguna copia en línea.'}` : `Todo está copiado. Última copia: ${dayLong(savedAt)}, ${hour(savedAt)}.`);
  const code = h('p', { class: 'code', hidden: true }, await db.getSetting('code'));
  const mark = await logo('logo big'), logoErr = h('p', { class: 'error', role: 'alert', hidden: true });
  const file = h('input', { type: 'file', accept: 'image/*', class: 'file', 'aria-label': 'Elegir logo', onchange: async () => {
    if (!file.files[0]) return; logoErr.hidden = true;
    try { await db.saveLogo(await readLogo(file.files[0])); refresh(); } catch (e) { logoErr.textContent = e.message; logoErr.hidden = false; file.value = ''; }
  } });
  return [h('h1', {}, 'Ajustes'), h('h2', {}, 'Logo de la tienda'), mark ?? h('p', {}, 'Se verá en la pantalla donde marcan los empleados.'), file,
    h('div', { class: 'row start' }, h('button', { class: 'plain', onclick: () => file.click() }, mark ? 'Cambiar logo' : 'Subir logo'), mark && h('button', { class: 'quiet', onclick: async () => { await db.saveLogo(''); refresh(); } }, 'Quitar logo')), logoErr,
    h('h2', {}, 'Copia en línea'), status, h('p', {}, 'Va cifrada y no incluye las fotos de las marcaciones, que se borran a los 60 días.'),
    h('button', { class: 'plain', onclick: async ev => { ev.target.disabled = true; if (await upload()) refresh(); else { status.textContent = 'No se pudo copiar. Revisa la conexión a internet. Los datos siguen guardados en este equipo.'; ev.target.disabled = false; } } }, 'Copiar ahora'),
    h('h2', {}, 'Usuario y clave'), h('p', {}, user ? `Tu usuario es ${user}. Con él entras desde cualquier equipo.` : 'Aún no tienes usuario. Créalo para entrar desde otros equipos.'), h('button', { class: 'plain', onclick: ctx.account }, user ? 'Cambiar usuario o clave' : 'Crear usuario y clave'),
    h('h2', {}, 'Tipo de equipo'), h('p', {}, 'Registrado como equipo de usuarios y administrador.'), h('button', { class: 'plain', onclick: ctx.change }, 'Cambiar tipo de equipo'),
    h('h2', {}, 'Código de respaldo (opcional)'), h('p', {}, 'Sirve si olvidas la clave y no tienes otro equipo con la app. No lo compartas.'), code, h('button', { class: 'plain', onclick: ev => { code.hidden = !code.hidden; ev.target.textContent = code.hidden ? 'Mostrar código' : 'Ocultar código'; } }, 'Mostrar código'),
    h('h2', {}, 'Instalar en este equipo'), h('button', { class: 'plain', onclick: ctx.install }, 'Ver cómo se instala')];
}
