#!/bin/sh
# Rollt ein Bild des Dienstes auf Prod oder Staging aus — und zurück, wenn es nicht hochkommt.
#
#   ./ausrollen.sh staging ghcr.io/honhon13/ziffernlotse-dienst:sha-<commit>
#   ./ausrollen.sh prod    ghcr.io/honhon13/ziffernlotse-dienst:sha-<commit>
#
# Der Bau bei GitHub (.github/workflows/dienst.yml) ruft das über SSH auf. Sein
# Schlüssel steht beim Benutzer „deploy" mit erzwungenem Befehl:
#   command="/opt/ziffernlotse/ausrollen.sh",restrict ssh-ed25519 AAAA… github-ausrollen
# Er kann damit NUR dieses Skript starten; die Argumente kommen dann aus
# SSH_ORIGINAL_COMMAND und werden streng geprüft.
#
# Ablauf: Bild laden → in .env eintragen → Dienst neu starten → bis zu 90 s auf
# /api/gesund warten (Dienst UND Datenbank). Kommt keine 200: vorheriges Bild
# wieder eintragen und starten, Fehler melden.
set -eu
set -f
umask 077

ORDNER=/opt/ziffernlotse
cd "$ORDNER"

if [ $# -eq 0 ] && [ -n "${SSH_ORIGINAL_COMMAND:-}" ]; then
  # shellcheck disable=SC2086
  set -- $SSH_ORIGINAL_COMMAND
fi
if [ $# -ne 2 ]; then
  echo "Aufruf: ausrollen.sh prod|staging ghcr.io/<besitzer>/ziffernlotse-dienst:<tag>" >&2
  exit 2
fi
ziel=$1
bild=$2

case "$ziel" in
  prod) variable=ZL_BILD_PROD ;;
  staging) variable=ZL_BILD_STAGING ;;
  *) echo "Ziel muss prod oder staging sein, nicht „$ziel\"." >&2; exit 2 ;;
esac
if ! printf '%s' "$bild" | grep -Eq '^ghcr\.io/[a-z0-9._-]+/ziffernlotse-dienst(:[A-Za-z0-9._-]{1,128}|@sha256:[0-9a-f]{64})$'; then
  echo "Unzulässiges Bild: $bild" >&2
  exit 2
fi

# Nie zwei Ausrollungen gleichzeitig.
exec 9>"$ORDNER/.ausrollen.sperre"
flock 9

vorher=$(sed -n "s/^$variable=//p" .env)
setze() {
  sed -i "s#^$variable=.*#$variable=$1#" .env
}

echo "→ $ziel: $bild (vorher: ${vorher:-keins})"
docker pull --quiet "$bild"
setze "$bild"
docker compose up -d --no-deps "$ziel"

gesund() {
  docker compose exec -T "$ziel" wget -q -O /dev/null http://127.0.0.1:3000/api/gesund 2>/dev/null
}
i=0
while [ $i -lt 45 ]; do
  if gesund; then
    echo "✓ $ziel läuft mit $bild"
    # Alte, nicht mehr benutzte Bilder nach einer Woche wegräumen (das vorige bleibt so für ein Zurück).
    docker image prune -af --filter "until=168h" >/dev/null 2>&1 || true
    exit 0
  fi
  i=$((i + 1))
  sleep 2
done

echo "✗ $ziel ist nach 90 s nicht gesund. Letzte Zeilen:" >&2
docker compose logs --tail 40 "$ziel" >&2 || true
if [ -n "$vorher" ] && [ "$vorher" != "$bild" ]; then
  echo "↩ zurück auf $vorher" >&2
  setze "$vorher"
  docker compose up -d --no-deps "$ziel"
fi
exit 1
