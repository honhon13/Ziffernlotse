#!/bin/sh
# Richtet einen frischen Hetzner-Server (Ubuntu 22.04 oder 24.04) für den Dienst ein. Einmal, als root:
#
#   scp -r deploy root@<server>:/root/ziffernlotse-deploy
#   ssh root@<server> sh /root/ziffernlotse-deploy/einrichten.sh
#
# Was es tut:
#   · Systemupdates, automatische Sicherheitsupdates, 2 GB Swap
#   · Docker (offizielles Paket)
#   · Firewall: nur SSH, 80, 443
#   · SSH: keine Passwörter mehr (nur, wenn für root schon ein Schlüssel hinterlegt ist)
#   · Benutzer „deploy" (darf Docker), Ordner /opt/ziffernlotse mit den Dateien aus deploy/
#   · tägliche Sicherung der Datenbanken um 03:30
#   · das Sprachmodell des KI-Lotsen nach /opt/ziffernlotse/modelle (modell-holen.sh)
#
# Läuft auch auf einem schon eingerichteten Server: Es ersetzt dann die Dateien
# aus deploy/ (Caddyfile, docker-compose.yml, Skripte), lässt .env, prod.env
# und staging.env aber stehen.
#
# Danach: .env, prod.env, staging.env ausfüllen und starten — docs/betrieb.md, Abschnitt 2.
set -eu

[ "$(id -u)" = 0 ] || { echo "Bitte als root ausführen." >&2; exit 1; }
quelle=$(cd "$(dirname "$0")" && pwd)
ORDNER=/opt/ziffernlotse

echo "── System"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -yq
apt-get install -yq ca-certificates curl ufw unattended-upgrades rsync
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "── Swap (2 GB — kleine Server fangen so Spitzen ab, statt Dienste zu beenden)"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/90-ziffernlotse.conf
  sysctl -p /etc/sysctl.d/90-ziffernlotse.conf
fi

echo "── Docker"
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

echo "── Firewall"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "── SSH"
if [ -s /root/.ssh/authorized_keys ]; then
  cat > /etc/ssh/sshd_config.d/10-ziffernlotse.conf <<'KONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
KONF
  systemctl reload ssh
else
  echo "   Für root ist kein SSH-Schlüssel hinterlegt — Passwort-Anmeldung bleibt an. Bitte nachholen!"
fi

echo "── Benutzer deploy und $ORDNER"
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos '' deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
touch /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

install -d -m 750 -o deploy -g deploy "$ORDNER" "$ORDNER/postgres"
for datei in docker-compose.yml Caddyfile ausrollen.sh sichern.sh modell-holen.sh; do
  install -m 640 -o deploy -g deploy "$quelle/$datei" "$ORDNER/$datei"
done
chmod 750 "$ORDNER/ausrollen.sh" "$ORDNER/sichern.sh" "$ORDNER/modell-holen.sh"
install -m 755 -o deploy -g deploy "$quelle/postgres/init.sh" "$ORDNER/postgres/init.sh"
for vorlage in env:.env prod.env:prod.env staging.env:staging.env; do
  von=${vorlage%%:*}; nach=${vorlage#*:}
  [ -e "$ORDNER/$nach" ] || install -m 600 -o deploy -g deploy "$quelle/$von.example" "$ORDNER/$nach"
done

echo "── Sprachmodell des KI-Lotsen (einmal rund 3,1 GB; danach nichts mehr)"
install -d -m 755 -o deploy -g deploy "$ORDNER/modelle"
su deploy -s /bin/sh -c "$ORDNER/modell-holen.sh" || echo "   Sprachmodell nicht geladen — später: sudo -iu deploy $ORDNER/modell-holen.sh"

# Läuft Caddy schon (Server war eingerichtet), neu erstellen — damit gelten neues Caddyfile und der Ordner modelle.
if su deploy -s /bin/sh -c "cd $ORDNER && docker compose ps -q caddy" 2>/dev/null | grep -q .; then
  echo "── Caddy mit neuer Einrichtung neu starten"
  su deploy -s /bin/sh -c "cd $ORDNER && docker compose up -d --force-recreate --no-deps caddy"
fi

echo "── Tägliche Sicherung"
cat > /etc/cron.d/ziffernlotse <<KONF
30 3 * * * deploy $ORDNER/sichern.sh >> $ORDNER/sicherung.log 2>&1
KONF

echo
echo "Fertig. Weiter mit docs/betrieb.md, Abschnitt 2:"
echo "  1. $ORDNER/.env, prod.env, staging.env ausfüllen (als deploy: sudo -iu deploy)"
echo "  2. docker login ghcr.io (als deploy)"
echo "  3. Schlüssel für GitHub in /home/deploy/.ssh/authorized_keys (mit command=…)"
