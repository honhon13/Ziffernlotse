# Neu in Ziffernlotse: Reiter „Dateiupload“ mit CON-Versionen

**Kurz:** Die Probeabrechnung laden Sie jetzt im neuen Reiter „Dateiupload“ hoch. Jeder Upload ist eine eigene Version. Geprüft wird immer genau eine, die aktive. Ältere Versionen bleiben erhalten, damit Sie eine korrigierte Abrechnung mit einer schon abgearbeiteten vergleichen können.

## Was sich ändert

- **Neuer Reiter „Dateiupload“.** Dort laden Sie die .con-Dateien der letzten 4 Quartale auf einmal hoch. Jeder Upload wird eine Version mit eindeutigem Namen, zum Beispiel `CON_2025Q4-2026Q3_v03_2026-12-05`. Einen Kommentar können Sie dazuschreiben, etwa „nach Korrektur Liste vom 05.12.“.
- **Prüfung vor dem Speichern.** Angenommen werden nur .con-Dateien im KVDT-Format, genau 4 aufeinanderfolgende Quartale, keines doppelt. Passt etwas nicht, sagt eine Meldung genau, was fehlt oder doppelt ist.
- **Versionsliste.** Bezeichnung, Quartalszeitraum, Uploaddatum, Status und Kommentar, mit Filtern (Quartalszeitraum, Uploadzeitraum, Status, Freitext) und Sortierung. Ein Klick auf die Bezeichnung zeigt die Dateien mit Quartal, BSNR, Größe und Prüfsumme.
- **„Zur Prüfung aktivieren“.** Genau eine Version ist aktiv. Wenn Sie eine andere aktivieren, wird die bisherige automatisch archiviert. Gelöscht wird nichts.
- **Reiter „Prüfung“.** Der Upload ist hier weg. Oben steht fest, gegen welche Version geprüft wird, mit einem Link „Version wechseln“. Ist keine Version aktiv, führt ein Hinweis zum Upload.
- **Haken „erledigt“ je Version.** Was Sie in einer Version abhaken, gehört zu dieser Version.
- **„Vergleichen“.** Wählen Sie eine abgearbeitete Basis-Version und eine neue. Oben steht, wie viele Befunde **behoben**, **weiterhin offen** und **neu** sind, darunter die filterbare Liste. Bei „weiterhin offen“ wird Ihr Haken aus der Basis-Version übernommen.

## Beim ersten Start nach dem Update

Ihre bisher gespeicherten Probeabrechnungen werden automatisch zur Version **v01** und sind aktiv. Ihre Haken „erledigt“ bleiben erhalten. Sie müssen nichts tun.

## Gut zu wissen

- Die Daten bleiben wie bisher nur auf diesem Rechner. Ist in den Einstellungen „Probeabrechnungen speichern“ ausgeschaltet, gelten die Versionen nur, bis das Programm schließt.
- Eine Quartalsdatei, die in mehreren Versionen gleich ist, liegt nur einmal auf der Platte.
- Alle Versionen auf einmal entfernen geht weiterhin unter Einstellungen → Daten (mit Rückfrage).
