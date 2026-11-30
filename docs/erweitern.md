# Erweitern

## Ein weiterer KV-Bezirk

1. `kern/produkt/regionen.ts`: beim Bezirk `verfuegbar: true`.
2. Regionale Ziffern hinterlegen. Vorbild ist `kern/ziffernvorschlag/regional.ts` (Impfziffern der KVWL). **Diese Datei wird heute noch direkt benutzt** — von der Ziffernsuche, der Auswahlprüfung und den Impfregeln. Für den zweiten Bezirk ist sie hinter eine Auswahl nach `profil.region` zu legen; das ist die eigentliche Arbeit.
3. Regeln, die nur dort gelten, in `kern/kvabrechnung/regeln.ts` schreiben und in `REGIONSREGELN` dem Bezirk zuordnen. Ein Test hält die Zuordnung für die KVWL gegen die Fundstellen.
4. Bundesweite Regeln prüfen, die eine Nummer der KVWL kennen: `KONTAKTKENNZEICHEN` (91215) in `regeln.ts` zählt als Beleg für einen weiteren Kontakt.
5. Der KI-Auftrag (`kern/ziffernvorschlag/auftrag.ts`) nennt Westfalen-Lippe.
6. Lizenzen gelten je Bezirk (`--region`).

## Eine weitere Fachgruppe

Das Regelwerk ist hausärztlich (Kapitel 3 des EBM, Sperre der Kapitel 4–27 in der Zifferneingabe). `REGELWERK_FACHGRUPPEN` in `regionen.ts` sagt, wofür es gilt. Für eine weitere Fachgruppe: Regeln je Fachgruppe kennzeichnen (analog `REGIONSREGELN`), `FREMDE_KAPITEL` in `auswahlpruefung.ts` und den KI-Auftrag nach `profil.fachgruppe` richten.

## Eine weitere Praxissoftware

Die Probeabrechnung ist überall KVDT. `PRAXISSOFTWARE` in `regionen.ts` führt, woran der Leser (`kern/kvabrechnung/kvdt.ts`) erprobt ist. Nach Tests mit Dateien eines Systems: dort eintragen, `geprueft: true`. Echte Dateien enthalten Patientendaten und gehören nicht ins Repository — für Tests erfundene Scheine bauen (`testhilfe.ts`).

## Ein neuer Reiter

`PROGRAMMREITER` in `kern/kvabrechnung/programmoberflaeche.ts`, dann `ANSICHTEN` in `programm/src/oberflaeche.ts` und das Symbol in `seitenleiste.ts`. Seitenleiste und Einstellungen nehmen ihn von selbst auf.

## Ein neuer Zusatz zur Lizenz

`MERKMALE` in `kern/produkt/lizenzstand.ts` erweitern, in `bewerte` auswerten, im Werkzeug steht er dann als Schalter `--<name>` bereit. Ältere Programme übergehen Zusätze, die sie nicht kennen. Gehört er zu einem Tarif, ihn in `kern/produkt/tarife.ts` dort unter `merkmale` eintragen (und `tarifVon` anpassen).

## Preise und Tarife

`kern/produkt/tarife.ts`: Name, Preis je Monat, enthaltene Zusätze und die Leistungsliste. Website (Abschnitt „Preise"), AGB und Programm lesen von dort. Die Datenschutzerklärung (`src/app/datenschutz/page.tsx`) beschreibt, was je Tarif den Rechner verlässt — bei einem neuen Zusatz mit Verbindung nach außen dort ergänzen.

## Bezahlung anschließen

Eine Lizenz ist ein unterschriebener Text; `stelleAus` in `kern/produkt/lizenz.ts` erzeugt ihn. Ein Zahlungsanbieter braucht eine Route im Dienst, die nach bestätigter Zahlung `stelleAus` aufruft und den Schlüssel zustellt. Der private Schlüssel müsste dann beim Dienst liegen (als geschützte Variable) — bis dahin bleibt er auf dem Rechner des Anbieters.

## Name und Farben

Name: `kern/produkt/marke.ts` und `programm/package.json`. Farben: die Variablen am Anfang von `programm/app/stil.css` und `src/app/globals.css`. Symbol: `programm/build/icon.svg` (daraus `icon.png` in `programm/build`, `programm/app`, `public`).
