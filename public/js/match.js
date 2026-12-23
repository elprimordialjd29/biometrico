// Más bajo = más estricto. MARGIN evita elegir entre dos personas parecidas.
export const THRESHOLD = 0.5, MARGIN = 0.05;
/** Qué debe hacer la persona cuando su cara se ve pero no se reconoce. `n` son los intentos seguidos. */
export function advice({ light, turned, size }, n) {
  if (light < 55) return ['Falta luz', 'Ponte donde la luz te dé en la cara.'];
  if (turned) return ['Mira de frente', 'Pon la cara derecha hacia la cámara.'];
  if (size < 0.28 && Math.floor(n / 8) % 2 === 0) return ['Acércate a la cámara', 'Tu cara se ve muy pequeña.'];
  return Math.floor(n / 8) % 2 ? ['Quítate la gorra o el tapabocas', 'La cara debe verse completa.'] : ['Mueve la cara despacio', 'Un poco a un lado y al otro, sin alejarte.'];
}
export const distance = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); };
export function bestMatch(descriptor, employees) {
  const ranked = employees.filter(e => e.active && e.descriptors?.length)
    .map(employee => ({ employee, distance: Math.min(...employee.descriptors.map(d => distance(descriptor, d))) }))
    .sort((a, b) => a.distance - b.distance);
  const [one, two] = ranked;
  if (!one || one.distance > THRESHOLD || (two && two.distance - one.distance < MARGIN)) return null;
  return one;
}
