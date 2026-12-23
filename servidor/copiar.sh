#!/usr/bin/env bash
# Descarga la copia cifrada y conserva una por día. Solo escribe en DIR.
set -euo pipefail
umask 077
DIR="${DIR:-/var/lib/biometrico-copias}" URL="${URL:-https://asistencia-perfumeria.vercel.app/api/backup}" DAYS=400
: "${ID:?falta ID}"
tmp="$(mktemp "$DIR/.tmp.XXXXXX")"; trap 'rm -f "$tmp"' EXIT
# El ID va por la entrada estándar para que no aparezca en la lista de procesos.
status="$(printf 'header = "x-copia: %s"\n' "$ID" | curl -sS --max-time 60 --retry 3 -K - -o "$tmp" -w '%{http_code}' "$URL")" || status=000
if [ "$status" = 404 ]; then echo "Todavía no hay copia en línea con ese código."; exit 3; fi
if [ "$status" != 200 ] || [ ! -s "$tmp" ]; then echo "No se pudo descargar la copia (respuesta $status)." >&2; exit 1; fi
if [ -f "$DIR/actual.bin" ] && cmp -s "$tmp" "$DIR/actual.bin"; then echo "Sin cambios."; exit 0; fi
cp "$tmp" "$DIR/copia-$(date +%F).bin"
mv "$tmp" "$DIR/actual.bin"
find "$DIR" -maxdepth 1 -type f -name 'copia-*.bin' -mtime +"$DAYS" -delete
echo "Copia guardada."
