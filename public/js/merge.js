// Une los datos de varios equipos. No depende del orden: todos llegan al mismo resultado.
const J = JSON.stringify;
function onePunch(a, b) {
  if (J(a) === J(b)) return a;
  const last = p => p.history.at(-1)?.when ?? 0;
  const win = last(a) !== last(b) ? (last(a) > last(b) ? a : b) : a.history.length !== b.history.length ? (a.history.length > b.history.length ? a : b) : (J(a) > J(b) ? a : b);
  const all = new Map([...a.history, ...b.history].map(x => [J(x), x]));
  return { ...win, history: [...all.values()].sort((x, y) => x.when - y.when || (J(x) > J(y) ? 1 : -1)) };
}
function oneEmployee(a, b) {
  if (J(a) === J(b)) return a;
  if (!a.active !== !b.active) return a.active ? b : a; // el retiro es definitivo
  const t = e => e.updatedAt ?? e.createdAt ?? 0;
  return t(a) !== t(b) ? (t(a) > t(b) ? a : b) : J(a) > J(b) ? a : b;
}
function join(a, b, one) {
  const m = new Map(a.map(x => [x.id, x]));
  for (const x of b) m.set(x.id, m.has(x.id) ? one(m.get(x.id), x) : x);
  return [...m.values()];
}
const differs = (from, to) => { const m = new Map(from.map(x => [x.id, J(x)])); return to.some(x => m.get(x.id) !== J(x)); };
/** push: el servidor necesita lo unido. pull: este equipo lo necesita. */
export function merge(local, remote) {
  const employees = join(local.employees, remote.employees, oneEmployee), punches = join(local.punches, remote.punches, onePunch);
  const l = local.accountAt ?? 0, r = remote.accountAt ?? 0;
  const lb = local.brand?.at ?? 0, rb = remote.brand?.at ?? 0;
  return { employees, punches, brand: rb > lb ? 'remote' : 'local', account: r > l ? 'remote' : 'local',
    push: l > r || lb > rb || differs(remote.employees, employees) || differs(remote.punches, punches),
    pull: r > l || rb > lb || differs(local.employees, employees) || differs(local.punches, punches) };
}
