# Biométrico: plan de implementación
**Meta:** app web instalable de asistencia con reconocimiento de cara. **Spec:** ../specs/2026-12-23-biometrico-design.md
**Arquitectura:** lógica pura (`public/js/hours.js`, `xlsx.js`, `crypto.js`, `match.js`) separada de datos (`db.js`), cámara (`face.js`) y pantallas (`app.js`, `admin.js`). Función `api/backup.js` guarda solo datos cifrados.

## Reglas globales
- Las horas se calculan con marcaciones truncadas al minuto: lo que se ve es lo que suma.
- Nada de caras, nombres u horas sale del celular sin cifrar. Interfaz en español.

## Casos que vigilar
Doble toque; reloj atrasado; turno que cruza medianoche o quincena; dos caras en cámara; permiso de cámara negado.

## Tareas (prueba primero en 1-3)
- [x] 1. `hours.js`: `buildShifts(punches, now)`, `period(kind, date, offset)`, `summarize(shifts, employees, period)`, `nextAction(punches, now)`, `fmt(ms)`
- [x] 2. `match.js`: `bestMatch(descriptor, employees)`; `crypto.js`: PIN, código de recuperación, `seal`/`unseal`; `xlsx.js`: `workbook(sheets)`
- [x] 3. `lib/backup-core.js`: `handle({method,id,body}, store)`: id inválido 400, tamaño 413, máximo 5 copias, GET 404
- [x] 4. `db.js`, `face.js`, `backup.js`
- [x] 5. Pantallas: inicio, marcar, PIN, administrador; instalación y uso sin internet
- [x] 6. Prueba completa en navegador con video de una cara real
