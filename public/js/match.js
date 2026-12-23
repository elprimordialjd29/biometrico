// Más bajo = más estricto. MARGIN evita elegir entre dos personas parecidas.
export const THRESHOLD = 0.5, MARGIN = 0.05;
export const distance = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); };
export function bestMatch(descriptor, employees) {
  const ranked = employees.filter(e => e.active && e.descriptors?.length)
    .map(employee => ({ employee, distance: Math.min(...employee.descriptors.map(d => distance(descriptor, d))) }))
    .sort((a, b) => a.distance - b.distance);
  const [one, two] = ranked;
  if (!one || one.distance > THRESHOLD || (two && two.distance - one.distance < MARGIN)) return null;
  return one;
}
