#!/usr/bin/env bash
# Guarda en este servidor las copias cifradas de la app de asistencia.
# Crea solo: /opt/biometrico-copias, /etc/biometrico-copias, /var/lib/biometrico-copias,
# el usuario "biometrico-copias" y su tarea de systemd. No abre puertos ni toca otros servicios.
set -euo pipefail
N=biometrico-copias; APP=/opt/$N; CONF=/etc/$N; DATA=/var/lib/$N; UNIT=/etc/systemd/system/$N
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ "$(id -u)" = 0 ] || { echo "Ejecútalo como root."; exit 1; }
if [ "${1:-}" = quitar ]; then
  systemctl disable --now $N.timer 2>/dev/null || true
  rm -f $UNIT.service $UNIT.timer $APP/copiar.sh $CONF/id; rmdir $APP $CONF $DATA 2>/dev/null || true
  systemctl daemon-reload; echo "Tarea quitada. Si había copias, siguen en $DATA."; exit 0
fi
for c in curl systemctl sha256sum useradd; do command -v $c >/dev/null || { echo "Falta el programa $c."; exit 1; }; done
if [ ! -f $CONF/id ] && { [ -e $APP ] || [ -e $DATA ] && [ ! -f $DATA/actual.bin ]; }; then
  echo "Ya existe $APP o $DATA y no lo creó este instalador. No cambié nada."; exit 1
fi
read -rsp "Código de recuperación (no se verá al escribir): " code </dev/tty; echo
code="$(printf %s "$code" | tr a-z A-Z | tr -cd A-Z0-9)"
[ ${#code} = 20 ] || { echo "El código tiene 20 letras y números. No cambié nada."; exit 1; }
# Se guarda solo el identificador: con él no se pueden leer los datos.
id="$(printf 'biometrico:id:%s' "$code" | sha256sum | cut -d' ' -f1)"; unset code
id -u $N >/dev/null 2>&1 || useradd --system --no-create-home --shell "$(command -v nologin || echo /bin/false)" $N
install -d -m 755 $APP; install -d -m 700 $CONF; install -d -m 700 -o $N -g $N $DATA
install -m 755 "$here/copiar.sh" $APP/copiar.sh
(umask 077; echo "ID=$id" > $CONF/id)
cat > $UNIT.service <<U
[Unit]
Description=Copias de la app de asistencia
Wants=network-online.target
After=network-online.target
[Service]
Type=oneshot
User=$N
EnvironmentFile=$CONF/id
ExecStart=$APP/copiar.sh
SuccessExitStatus=3
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=$DATA
U
cat > $UNIT.timer <<U
[Unit]
Description=Copias de la app de asistencia cada 15 minutos
[Timer]
OnCalendar=*:0/15
RandomizedDelaySec=60
Persistent=true
[Install]
WantedBy=timers.target
U
systemctl daemon-reload; systemctl enable --now $N.timer
systemctl start $N.service || true
journalctl -u $N.service -n 5 --no-pager -o cat | grep -E 'Copia|Sin cambios|Todavía|No se pudo' | tail -1 || true
echo "Instalado. Las copias quedan en $DATA."
