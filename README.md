# Ziffernlotse

Prüft die Probeabrechnung (.CON) einer Arztpraxis auf dem Rechner der Praxis: was zu streichen, nachzutragen oder zu prüfen ist. Die Abrechnungsdaten verlassen den Rechner nicht.

Dieses Repository enthält das ganze Produkt:

| Ordner | Was |
|---|---|
| `kern/` | Leser, Regelwerk, Zifferneingabe — der fachliche Kern, ohne Fenster und ohne Server |
| `kern/produkt/` | Name, Regionen und Fachgruppen, Lizenz |
| `programm/` | Das Programm für Windows und Mac (Electron) |
| `src/` | Der Produktdienst: Website, Download, Update-Auskunft, Kundenkonto, Fehlermeldungen aus dem Programm, Adminbereich unter `/admin` (Next.js) |
| `deploy/`, `Dockerfile` | Betrieb des Dienstes auf dem eigenen Server (Hetzner): Prod und Staging mit Caddy und Postgres |
| `werkzeuge/` | Lizenzen ausstellen, EBM aktualisieren |
| `docs/` | Betrieb und Erweiterung |

## Stand

- Regelwerk für **hausärztliche Praxen im Bezirk der KV Westfalen-Lippe**. Andere Bezirke und Fachgruppen stehen im Programm als „in Vorbereitung" — die Stellen dafür sind angelegt (`docs/erweitern.md`).
- **7 Tage Test** (Standard, `TESTTAGE` in `kern/produkt/lizenzstand.ts`; im Admin je Praxis änderbar) ohne Lizenz, danach signierter Lizenzschlüssel. Geprüft wird er ohne Verbindung.
- **Eine Lizenz mit allem:** 99 €/Monat netto je Praxis, jährlich abgerechnet über Paddle (1.188 €/Jahr) — `kern/produkt/tarife.ts`.
- Updates und neue EBM-Fassungen kommen über den Produktdienst von selbst.

## Neuerungen je Update

Was eine neue Fassung bringt, steht in `kern/produkt/neuerungen.ts`: je Änderung ein Eintrag mit höchstens zwei Sätzen, bei neuen Funktionen dazu die Schritte einer Tour durch das Programm. Das Programm zeigt nach einem Update alle Einträge, die die Praxis noch nicht gesehen hat (auch über mehrere übersprungene Fassungen). Jede Änderung, die eine Praxis bemerkt, bekommt dort einen Eintrag; `npm test` prüft Länge, Art und Ziele der Tour.

## In Betrieb nehmen

Die Schritte stehen in `docs/betrieb.md`. Kurz:

1. `npm run lizenz -- schluesselpaar` — Schlüsselpaar für Lizenzen erzeugen, die geänderte Datei pushen.
2. Server bei Hetzner einrichten (`deploy/einrichten.sh`), Variablen in `prod.env`/`staging.env` eintragen, GitHub-Secrets für das Ausrollen setzen — `docs/betrieb.md`, Abschnitt 2.
3. Die Adressen des Dienstes als Repository-Variablen `ZIFFERNLOTSE_DIENST` und `ZIFFERNLOTSE_DIENST_STAGING` eintragen und den Bau anstoßen.
4. Adminbereich unter `/admin`: `ADMIN_EMAIL` setzen, die Datenbank läuft auf dem Server mit — `docs/betrieb.md`, Abschnitt 2b.
5. Lizenzen ausstellen: im Adminbereich oder `npm run lizenz -- ausstellen --nr … --kunde … --bis … --tarif basis|pro --region kvwl|kvno|…  (Kennungen in kern/produkt/regionen.ts)`.

## Entwickeln

```
npm ci
npm test                 # Regelwerk, Lizenz, Dienst
npm run dev              # Website und Dienst unter http://localhost:3000

cd programm
npm install
npm start                # baut und startet das Programm
```

Proben im echten Fenster (unter Linux mit `xvfb-run -a` davor): `npx electron probe.cjs`, `probe-ziffern.cjs`, `probe-speicher.cjs`, `probe-meldung.cjs`, `probe-pakete.cjs` (mit `ZL_PROBE_PHASE=1|2|3`), `probe-vorhalte.cjs`, `probe-pruefzeiten.cjs`, `probe-faellig.cjs`, `probe-neuerungen.cjs`. Der Bau bei GitHub lässt sie auf Windows und macOS laufen.

## Was vor dem Verkauf noch offen ist

Nicht Teil dieses Repositorys und nicht durch Code zu lösen:

- **Rechtliches:** AGB, Datenschutzerklärung und Impressum sind Entwürfe. Haftung, Nutzungsrechte am EBM (KBV) und die Frage einer Zertifizierung sind zu klären.
- **Signierte Installationsdateien:** Der Bau signiert und notarisiert, sobald Apple Developer ID und Azure Artifact Signing hinterlegt sind (docs/betrieb.md, Abschnitt 8). Bis dahin warnen Windows und macOS beim ersten Start.
- **Bezahlung:** Paddle ist angeschlossen (jährliches Abo, Lizenz automatisch). Konto bei Paddle und Resend einrichten: `docs/betrieb.md`, Abschnitt 2a.
- **Fachliche Abnahme** des Regelwerks und Erprobung des Lesers an Dateien anderer Praxissoftware.
