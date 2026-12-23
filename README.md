# Biométrico de asistencia
App web instalable: un equipo con cámara reconoce a cada empleado y calcula sus horas.

- Pruebas: `npm test` · Probar en este PC: `npm install`, `npm run dev` y abrir http://localhost:3000 (las copias en línea quedan en memoria)
- Publicar en Vercel: conecta un almacén Blob **privado** al proyecto. La cámara exige HTTPS.
- En cada publicación cambia `VERSION` en `public/sw.js`.
- Caras: `@vladmandic/face-api` (MIT). Ajuste de exigencia: `public/js/match.js`.

## Copias en un servidor propio
`servidor/instalar.sh` (Linux con systemd, como root) descarga la copia cifrada cada 15 minutos y conserva una por día durante 400 días en `/var/lib/biometrico-copias`. No abre puertos. Para quitarlo: `bash servidor/instalar.sh quitar` (conserva las copias).

## La app en un servidor propio (Nginx + Docker)
`servidor/instalar-app.sh` instala o actualiza la app junto a otros sitios, sin modificarlos. Las copias cifradas quedan en `/var/lib/biometrico` (una por día, 400 días). Con esto no hace falta `servidor/instalar.sh`.
