# Biométrico de asistencia
App web instalable: un equipo con cámara reconoce a cada empleado y calcula sus horas.

- Pruebas: `npm test` · Probar en este PC: `npm install`, `npm run dev` y abrir http://localhost:3000 (las copias en línea quedan en memoria)
- Publicar en Vercel: conecta un almacén Blob **privado** al proyecto. La cámara exige HTTPS.
- En cada publicación cambia `VERSION` en `public/sw.js`.
- Caras: `@vladmandic/face-api` (MIT). Ajuste de exigencia: `public/js/match.js`.
