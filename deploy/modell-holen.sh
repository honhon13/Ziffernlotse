#!/bin/sh
# Holt das Sprachmodell des KI-Lotsen EINMAL auf den Server, damit Caddy es unter
# https://<domain>/modelle/ ausliefert (deploy/Caddyfile, Abschnitt „modelle“).
# So laden die Programme der Praxen das Modell aus der EU statt von Hugging Face.
#
#   sudo -iu deploy /opt/ziffernlotse/modell-holen.sh
#
# Läuft mehrfach gefahrlos: Liegt die Datei schon richtig da, tut es nichts.
# Ein abgebrochener Download macht beim nächsten Aufruf weiter. Die Datei wird
# erst freigegeben, wenn Größe und Prüfsumme stimmen — dieselben Werte wie in
# programm/ki-lokal.cjs (ein Test vergleicht beide).
set -eu

ORDNER=/opt/ziffernlotse/modelle
DATEI=gemma-4-E2B-it-Q4_K_M.gguf
QUELLE=https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/0314792d7f1f7e229411f620751375812bb9faf2/gemma-4-E2B-it-Q4_K_M.gguf
BYTES=3106738272
SHA256=740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8

mkdir -p "$ORDNER"
chmod 755 "$ORDNER"
ziel="$ORDNER/$DATEI"

if [ -f "$ziel" ] && [ "$(stat -c %s "$ziel")" = "$BYTES" ]; then
  echo "✓ $DATEI liegt schon da."
  exit 0
fi

frei=$(df -B1 --output=avail "$ORDNER" | tail -1)
if [ "$frei" -lt $((BYTES + 1073741824)) ]; then
  echo "✗ Zu wenig Platz in $ORDNER (frei: $((frei / 1073741824)) GB, gebraucht: gut 4 GB)." >&2
  exit 1
fi

echo "→ lade $DATEI (rund 3,1 GB) …"
curl -fL --retry 5 --retry-delay 5 -C - -o "$ziel.teil" "$QUELLE"

if [ "$(stat -c %s "$ziel.teil")" != "$BYTES" ]; then
  echo "✗ Größe stimmt nicht — die Datei wird nicht freigegeben. Noch einmal aufrufen." >&2
  exit 1
fi
echo "→ prüfe die Prüfsumme …"
if ! echo "$SHA256  $ziel.teil" | sha256sum -c --status; then
  rm -f "$ziel.teil"
  echo "✗ Prüfsumme stimmt nicht — Datei gelöscht." >&2
  exit 1
fi
chmod 644 "$ziel.teil"
mv "$ziel.teil" "$ziel"
echo "✓ $DATEI bereit: https://<domain>/modelle/$DATEI"
