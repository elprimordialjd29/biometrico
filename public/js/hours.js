// Cálculo de horas. Todo se trunca al minuto: lo que se ve es lo que suma.
export const MIN = 60000, H = 60 * MIN;
export const MAX_SHIFT = 16 * H;
export const floorMin = t => Math.floor(t / MIN) * MIN;
export const startOfDay = t => new Date(t).setHours(0, 0, 0, 0);
export const fmt = ms => { const m = Math.floor(ms / MIN); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

export function buildShifts(punches, now) {
  const by = new Map();
  for (const p of punches) if (!p.voided) by.has(p.employeeId) ? by.get(p.employeeId).push(p) : by.set(p.employeeId, [p]);
  const shifts = [];
  for (const [employeeId, list] of by) {
    list.sort((a, b) => a.at - b.at);
    let open = null;
    const add = (i, o, status, ms = 0) => shifts.push({ employeeId, in: i, out: o, status, ms, day: startOfDay((i ?? o).at) });
    for (const p of list) {
      if (p.type === 'in') { if (open) add(open, null, 'missing-out'); open = p; continue; }
      if (open && p.at - open.at <= MAX_SHIFT) add(open, p, 'ok', floorMin(p.at) - floorMin(open.at));
      else { if (open) add(open, null, 'missing-out'); add(null, p, 'missing-in'); }
      open = null;
    }
    if (open) {
      const live = now - open.at <= MAX_SHIFT;
      add(open, null, live ? 'open' : 'missing-out', live ? Math.max(0, floorMin(now) - floorMin(open.at)) : 0);
    }
  }
  return shifts.sort((a, b) => (a.in ?? a.out).at - (b.in ?? b.out).at);
}

export function nextAction(punches, now) {
  return buildShifts(punches, now).some(s => s.status === 'open') ? 'out' : 'in';
}

export function period(kind, date, offset = 0) {
  const d = new Date(date), y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
  let a, b;
  if (kind === 'semana') {
    const mon = day - (d.getDay() + 6) % 7 + offset * 7;
    a = new Date(y, m, mon); b = new Date(y, m, mon + 7);
  } else if (kind === 'quincena') {
    const i = m * 2 + (day > 15 ? 1 : 0) + offset, mm = Math.floor(i / 2), second = i - mm * 2;
    a = new Date(y, mm, second ? 16 : 1); b = second ? new Date(y, mm + 1, 1) : new Date(y, mm, 16);
  } else { a = new Date(y, m, day + offset); b = new Date(y, m, day + offset + 1); }
  return { from: a.getTime(), to: b.getTime() };
}

export function summarize(shifts, employees, { from, to }) {
  return employees.map(e => {
    const mine = shifts.filter(s => s.employeeId === e.id && s.day >= from && s.day < to);
    const done = mine.filter(s => s.status === 'ok');
    return {
      employee: e, shifts: mine, ms: done.reduce((n, s) => n + s.ms, 0), days: new Set(done.map(s => s.day)).size,
      open: mine.some(s => s.status === 'open'), issues: mine.filter(s => s.status.startsWith('missing')).length,
    };
  });
}

/** true si `punch` es una salida que quedaría sin un ingreso abierto antes. */
export function orphanOut(punches, punch) {
  if (punch.type !== 'out') return false;
  const mine = punches.filter(p => p.employeeId === punch.employeeId && p.id !== punch.id);
  return buildShifts([...mine, punch], punch.at).some(s => s.status === 'missing-in' && s.out === punch);
}
