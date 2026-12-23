#!/usr/bin/env bash
# Pone la app de asistencia junto a lo que ya hay en el servidor (Nginx + Docker).
# Agrega solo: el contenedor "biometrico-app", /var/lib/biometrico, /var/lib/biometrico-acme,
# /etc/nginx/conf.d/zz-biometrico.conf y su certificado. No modifica otros sitios.
# Si algo falla, quita lo que agregó a Nginx y deja la versión anterior funcionando.
set -Eeuo pipefail
NAME="${NAME:-asistencia.207-180-243-127.sslip.io}" PORT=3850 C=biometrico-app IMG=biometrico
DATA=/var/lib/biometrico ACME=/var/lib/biometrico-acme CONF=/etc/nginx/conf.d/zz-biometrico.conf
OLD="${OLD:-https://asistencia-perfumeria.vercel.app/api/backup}" LOCAL="http://127.0.0.1:$PORT"
V6=""; [ -e /proc/net/if_inet6 ] && V6=1
src="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
say() { printf '\n%s\n' "$*"; }
stop() { say "$* No cambié nada."; exit 1; }
[ "$(id -u)" = 0 ] || stop "Ejecútalo como root."
[[ "$NAME" =~ ^[a-z0-9.-]+$ ]] || stop "La dirección no es válida."
for c in nginx docker curl systemctl sha256sum; do command -v $c >/dev/null || stop "Falta el programa $c."; done
nginx -t >/dev/null 2>&1 || stop "La configuración actual de Nginx ya tiene un error; hay que arreglarlo primero."
if grep -RlsF "$NAME" /etc/nginx/conf.d /etc/nginx/sites-enabled | grep -qvxF "$CONF"; then stop "Otro sitio ya usa la dirección $NAME."; fi
had=no; if docker container inspect $C >/dev/null 2>&1; then
  [ "$(docker container inspect -f '{{index .Config.Labels "app"}}' $C)" = biometrico ] || stop "Ya hay un contenedor $C que no es de esta app."
  had=yes
elif curl -s -o /dev/null --max-time 3 $LOCAL/; then stop "Otro programa ya usa el puerto $PORT."; fi

backup="$(mktemp)"; hadconf=no; [ -f $CONF ] && { cp $CONF "$backup"; hadconf=yes; }
run() { docker run -d --name $C --label app=biometrico --restart unless-stopped --user 3850:3850 --read-only --cap-drop ALL \
  --security-opt no-new-privileges --memory 256m --log-opt max-size=5m --log-opt max-file=2 -p 127.0.0.1:$PORT:3000 -v $DATA:/datos "$1" >/dev/null; }
undo() {
  trap - ERR INT TERM; set +e; say "Algo falló. Dejo todo como estaba."
  if [ $hadconf = yes ]; then cp "$backup" $CONF; else rm -f $CONF; fi
  nginx -t >/dev/null 2>&1 && systemctl reload nginx
  docker rm -f $C >/dev/null 2>&1
  [ $had = yes ] && docker image inspect $IMG:previa >/dev/null 2>&1 && run $IMG:previa
  rm -f "$backup"; echo "Tus otras páginas no se tocaron. Envía una captura de esta pantalla."; exit 1
}
trap undo ERR INT TERM

say "1 de 4. Preparando la app"
if [ $had = yes ]; then docker tag $IMG:actual $IMG:previa; fi
docker build -q -t $IMG:actual -f "$src/servidor/Dockerfile" "$src" >/dev/null
install -d -m 700 -o 3850 -g 3850 $DATA; install -d -m 755 $ACME
[ $had = no ] || docker rm -f $C >/dev/null
run $IMG:actual
ok=no; for _ in $(seq 20); do curl -fs -o /dev/null --max-time 2 $LOCAL/ && { ok=yes; break; }; sleep 1; done
[ $ok = yes ] || { docker logs --tail 20 $C; false; }

say "2 de 4. Certificado seguro para $NAME"
http_block() { cat <<N
# App de asistencia (biometrico). Creado por servidor/instalar-app.sh
server {
  listen 80;
  ${V6:+listen [::]:80;}
  server_name $NAME;
  location /.well-known/acme-challenge/ { root $ACME; }
  location / { return 301 https://\$host\$request_uri; }
}
N
}
if [ ! -f /etc/letsencrypt/live/$NAME/fullchain.pem ]; then
  command -v certbot >/dev/null || { export DEBIAN_FRONTEND=noninteractive; apt-get update -qq; apt-get install -y -qq certbot >/dev/null; }
  http_block > $CONF; nginx -t 2>/dev/null; systemctl reload nginx; sleep 1
  certbot certonly --webroot -w $ACME -d "$NAME" --cert-name "$NAME" --non-interactive --agree-tos --register-unsafely-without-email --deploy-hook "systemctl reload nginx"
fi

say "3 de 4. Publicando la dirección"
{ http_block; cat <<N
server {
  listen 443 ssl;
  ${V6:+listen [::]:443 ssl;}
  server_name $NAME;
  ssl_certificate /etc/letsencrypt/live/$NAME/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/$NAME/privkey.pem;
  client_max_body_size 5m;
  location / {
    proxy_pass $LOCAL;
    proxy_set_header Host \$host;
  }
}
N
} > $CONF
nginx -t 2>/dev/null; systemctl reload nginx
ok=no; for _ in $(seq 10); do curl -fs --max-time 4 --resolve "$NAME:443:127.0.0.1" "https://$NAME/manifest.webmanifest" 2>/dev/null | grep -q Asistencia && { ok=yes; break; }; sleep 1; done
[ $ok = yes ]
trap - ERR INT TERM; rm -f "$backup"

say "4 de 4. Traer los datos que ya registraste"
code=""; if [ -r /dev/tty ]; then read -rsp "Código de recuperación (no se verá; Enter para omitir): " code </dev/tty || true; echo; fi
code="$(printf %s "$code" | tr a-z A-Z | tr -cd A-Z0-9)"
if [ -z "$code" ]; then echo "Omitido. Puedes repetir este comando cuando quieras."
elif [ ${#code} != 20 ]; then echo "El código tiene 20 letras y números. Repite el comando para intentarlo otra vez."
else
  id="$(printf 'biometrico:id:%s' "$code" | sha256sum | cut -d' ' -f1)"; unset code; t="$(mktemp)"; h="$(mktemp)"; echo "x-copia: $id" > "$h"
  if [ "$(curl -s -o /dev/null -w '%{http_code}' -H @"$h" $LOCAL/api/backup)" = 200 ]; then echo "Los datos ya están en este servidor. No los reemplacé."
  elif [ "$(curl -s --max-time 60 -o "$t" -w '%{http_code}' -H @"$h" "$OLD")" != 200 ]; then echo "No encontré una copia con ese código. En la app: Ajustes, Copiar ahora. Después repite el comando."
  elif [ "$(curl -s -o /dev/null -w '%{http_code}' -X PUT --data-binary @"$t" -H 'content-type: application/octet-stream' -H @"$h" $LOCAL/api/backup)" = 200 ]; then echo "Datos guardados en tu servidor."
  else echo "No se pudieron guardar los datos. Repite el comando."; fi
  rm -f "$t" "$h"
fi
say "Listo: https://$NAME"
