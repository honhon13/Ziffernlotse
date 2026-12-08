#!/bin/sh
# Sichert beide Datenbanken. Läuft täglich über /etc/cron.d/ziffernlotse (einrichten.sh).
#
# Lokal: /opt/ziffernlotse/sicherungen, 14 Tage.
# Außer Haus (dringend empfohlen — ein lokaler Dump hilft nicht, wenn der Server
# weg ist): in .env SICHERUNG_ZIEL setzen, z. B. für eine Hetzner Storage Box
#   SICHERUNG_ZIEL=u123456@u123456.your-storagebox.de:ziffernlotse
# und den SSH-Schlüssel des Benutzers deploy dort hinterlegen (Port 23).
#
# Zurückspielen (Beispiel Prod):
#   docker compose exec -T postgres pg_restore -U postgres --clean --if-exists \
#     -d ziffernlotse_prod < sicherungen/ziffernlotse_prod-<datum>.dump
set -eu
umask 077

ORDNER=/opt/ziffernlotse
cd "$ORDNER"
ablage="$ORDNER/sicherungen"
mkdir -p "$ablage"
stempel=$(date +%Y-%m-%d_%H%M)

for db in ziffernlotse_prod ziffernlotse_staging; do
  datei="$ablage/$db-$stempel.dump"
  if ! docker compose exec -T postgres pg_dump -U postgres -Fc "$db" > "$datei.teil"; then
    rm -f "$datei.teil"
    echo "$(date -Is) Sicherung von $db FEHLGESCHLAGEN" >&2
    exit 1
  fi
  mv "$datei.teil" "$datei"
done
find "$ablage" -name '*.dump' -mtime +14 -delete

ziel=$(sed -n 's/^SICHERUNG_ZIEL=//p' .env)
if [ -n "$ziel" ]; then
  rsync -a --delete -e 'ssh -p 23 -o BatchMode=yes' "$ablage/" "$ziel/"
fi
echo "$(date -Is) Sicherung in Ordnung${ziel:+ (auch nach $ziel)}"
