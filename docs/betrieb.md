# Betrieb

## 1. Schlüsselpaar für Lizenzen (einmal)

```
npm ci
npm run lizenz -- schluesselpaar
```

- Der **private** Schlüssel landet in `~/.ziffernlotse/lizenz-privat.pem`. Wer ihn hat, kann Lizenzen ausstellen: sichern (Passwortmanager), nie ins Repository, nie in eine E-Mail oder einen Chat.
- Der **öffentliche** Schlüssel wird in `kern/produkt/lizenzschluessel.ts` eingetragen. Diese Datei committen und pushen. Programm und Dienst prüfen Lizenzen damit.

Solange die Liste leer ist, läuft das Programm nur im Testzeitraum und nimmt keine Lizenz an.

**Schlüsselwechsel:** `npm run lizenz -- schluesselpaar --schluessel <neue Datei>`. Der neue öffentliche Schlüssel kommt vorn in die Liste, der alte bleibt, bis alle Lizenzen damit abgelaufen sind.

## 2. Produktdienst bei Vercel

Neues Projekt aus diesem Repository (Framework: Next.js, Wurzelverzeichnis: das Repository). Variablen — als „Sensitive", nur Production:

| Variable | Wozu |
|---|---|
| `PROGRAMM_GITHUB_TOKEN` | Fein abgestufter Zugangsschlüssel von GitHub, nur dieses Repository, „Contents: Read". Damit findet der Dienst die Installationsdateien. |
| `ANTHROPIC_API_KEY` | Für die KI-Frage. In der Claude Console ein monatliches Ausgabenlimit setzen. |
| `LIZENZ_GESPERRT` | Optional: gesperrte Lizenznummern, durch Komma getrennt. |
| `ANBIETER_NAME`, `ANBIETER_ANSCHRIFT`, `KONTAKT_EMAIL` … | Impressum, Datenschutz, Kontakt (siehe `.env.example`). |
| `SEITE_OEFFENTLICH` | `1`, sobald die Rechtstexte geprüft sind. Bis dahin steht „Vorschau" auf der Seite, und Suchmaschinen werden gebeten, sie nicht aufzunehmen. |

Nach einer Änderung der Variablen neu ausrollen — Startseite und Rechtsseiten werden beim Bau erzeugt.

## 3. Adresse ins Programm

Im Repository unter Settings → Secrets and variables → Actions → **Variables**: `ZIFFERNLOTSE_DIENST` = Adresse des Dienstes (`https://…`, ohne Pfad). Dann unter Actions „Ziffernlotse bauen" starten.

Die Adresse steckt danach fest im Programm. **Programme, die ohne Adresse gebaut wurden, finden kein Update** — wer eine solche Fassung hat, lädt die neue einmal von der Website. Die Adresse später zu ändern heißt: Die alte muss so lange weiterleiten, bis alle Programme aktualisiert sind.

## 4. Lizenz ausstellen

```
npm run lizenz -- ausstellen --nr ZL-2027-0001 --kunde "Praxis Beispiel" --bis 2027-12-31 --tarif basis
npm run lizenz -- ausstellen --nr ZL-2027-0002 --kunde "Praxis Beispiel" --bis 2027-12-31 --tarif pro
```

Die Tarife stehen in `kern/produkt/tarife.ts`: **Basis** 50 € und **Pro** 80 € je Praxis und Monat (netto). Pro ist Basis mit der KI-Frage — im Schlüssel steht dafür der Zusatz `ki`. Website, AGB und Programm lesen Namen und Preise von dort.

Ausgegeben wird der Schlüssel (`ZL1-…`). Die Praxis fügt ihn unter Einstellungen → Lizenz ein.

- **Nummer:** frei wählbar, aber je Lizenz eindeutig — über sie wird gesperrt.
- **Verlängern:** neuen Schlüssel mit neuem Datum ausstellen; die Praxis trägt ihn ein.
- **Tarif wechseln:** neuen Schlüssel mit dem anderen Tarif und einer neuen Nummer ausstellen; die Praxis trägt ihn ein. Beim Wechsel von Pro zu Basis die alte Pro-Nummer in `LIZENZ_GESPERRT` aufnehmen, sonst kann der alte Schlüssel die KI-Frage bis zu seinem Datum weiter nutzen.
- **Ablauf:** Nach dem Datum bleibt das Programm 14 Tage nutzbar, dann sind Prüfung und Zifferneingabe gesperrt. Die KI-Frage endet mit dem Datum.
- **Sperren:** Nummer in `LIZENZ_GESPERRT` aufnehmen. Das wirkt auf die KI-Frage. Die lokale Prüfung fragt bewusst nirgends nach — eine ausgestellte Lizenz gilt dort bis zu ihrem Datum.

`npm run lizenz -- pruefen "<Schlüssel>"` zeigt, was in einem Schlüssel steht.

## 5. Was das Programm nach außen sendet

| Wann | Wohin | Was |
|---|---|---|
| Start, zweimal täglich, „Nach Updates suchen" | `/api/programm/version` | nichts — keine Kennung, keine Lizenz |
| Update laden | `/api/programm/laden/…`, dann GitHub | nichts |
| KI-Frage, „KI-Verbindung prüfen" (nur Tarif Pro, nur auf Knopfdruck) | `/api/programm/ki` | der getippte Text und der Lizenzschlüssel |

Die Lizenz selbst wird ohne Verbindung geprüft. Der Dienst speichert nichts; in seinen Logs stehen Statuscodes und Zahlen.

## 6. EBM

`.github/workflows/ebm-aktualisieren.yml` prüft montags die Fassung der KBV, erzeugt die Daten neu und stößt den Bau an. Programme mit älterem EBM laden das Update beim nächsten Start von selbst. Die regionalen Ziffern der KVWL (`kern/ziffernvorschlag/regional.ts`) werden von Hand gepflegt.
