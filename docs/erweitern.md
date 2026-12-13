# Erweitern

## Ein weiterer KV-Bezirk

Verfügbar sind alle 17 KVen; was je KV hinterlegt ist und was fehlt, steht in `docs/kv-stand.md`. Grundsatz: Die Regeln des EBM gelten bundesweit und damit in jedem Bezirk gleich; was eine KV darüber hinaus regelt, gilt nur in ihrem Bezirk. Eine regionale Regel gehört genau einem Bezirk (`REGIONSREGELN`), ein Test (`kern/kvabrechnung/bayern.test.ts`) hält das fest.

1. `kern/produkt/regionen.ts`: beim Bezirk `verfuegbar: true`. `kontaktkennzeichen` (Nummer für einen Arzt-Patienten-Kontakt ohne abrechenbare Leistung) und `chronikerkennzeichen` (Buchstaben über das bundesweite „H“ hinaus) nur mit Fundstelle der KV eintragen.
2. Regionale Ziffern (Impfungen) als `kern/ziffernvorschlag/regional.<bezirk>.ts` anlegen (gemeinsamer Katalog und Bausteine in `regional.impfung.ts`: `ausKatalog` mit den Beträgen der KV je Preisgruppe) und in `regional.ts` eintragen. DMP-Ziffern mit eigener Quelle hängen am Verzeichnis (so die KVWL: `regional.dmp.ts`). Gibt es kein verlässliches, aktuelles Verzeichnis, bleibt es leer — dann bietet die Suche keine Impfziffern an, und die KI nennt keine.
3. Regeln, die nur dort gelten, in `kern/kvabrechnung/regeln.ts` schreiben und in `REGIONSREGELN` dem Bezirk zuordnen. Die Regeln der KVWL (Impfungen nach ihrem Verzeichnis, DMP-Dokumentation 90241 ff.) gelten nirgends sonst.
4. Der aktive Bezirk: Das Programm setzt ihn nach dem Profil (`setzeRegion`), die Prüfung für ihre Dauer (`mitRegion`). Auf dem Server (KI-Frage) wird er aus der Lizenz gelesen und ausdrücklich übergeben.
5. Lizenzen gelten je Bezirk: im Adminbereich und im Werkzeug (`--region`) ist der Bezirk Pflicht, beim Kauf auf der Website wird er vor dem Öffnen der Kasse gewählt.
6. `programm/probe-ziffern.cjs` prüft, welche Bezirke wählbar sind, und zählt die als „nur …“ markierten Regeln.

### Stand Nordrhein, Niedersachsen, Hessen

- Alle bundeseinheitlichen Regeln gelten. Die Regeln der KVWL (Impfprüfungen nach ihrem Verzeichnis, DMP) gelten dort nicht.
- Impfziffern mit Vergütung, von Hand übertragen (COVID-19 ausgenommen):
  - Nordrhein: Anlage 2 zur Impfvereinbarung, Version 1.0 vom 01.07.2026; Impfberatung 89090 und Reiseaufschlag 89080 aus der „Übersicht der Einzelleistungen“ (Stand 26.10.2026).
  - Niedersachsen: „KV-interne GOP“ 3/2026, Stand 21.10.2026 (die KVN stellt sie je Quartal neu ein).
  - Hessen: „Hessenspezifische GOP“ 3/2026, Stand 30.09.2026 (je Quartal neu).
- Kontaktkennzeichen: In keinem der drei Verzeichnisse steht eine Nummer wie 91215 (KVWL) oder 99215 (KVB). Hessen 99980 gilt nur in HZV-Verträgen und belegt hier nichts.
- Noch nicht im Regelwerk: die DMP-Ziffern dieser KVen (Nordrhein z. B. 90324/90325, Hessen 92131/92132, Niedersachsen Kennzeichnung 99097/99098) und Prüfregeln zu den Impfziffern. Beides braucht je KV eigene Fundstellen.

### Stand Bayern (KVB)

- Alle bundeseinheitlichen Regeln gelten.
- Kontaktkennzeichen 99215 (KVB, Übersicht Kennzeichnungsnummern / Pseudo-Nummern, Stand 28.10.2026). Das „B“ an der Chronikerpauschale gibt es nur in Westfalen-Lippe.
- DMP: Die KVB erzeugt die Dokumentationsnummern selbst (DMP-Plattformvertrag, Anlage 11) — sie stehen nicht in der Probeabrechnung, deshalb keine DMP-Regeln.
- Impfungen: Die aktuelle Liste „Abrechnungsnummern Schutzimpfungen“ der KVB liegt nur im Mitgliederbereich. Bis sie übertragen ist, ist `regional.kvb.ts` leer und es gibt keine Impfregeln für Bayern.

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

## Bezahlung

Paddle ist angeschlossen (`docs/betrieb.md`, Abschnitt 2a). Der Kauf wird zur Lizenz in `src/lib/paddle.ts` (rechnet nur, getestet) und `src/lib/lizenzdienst.ts` (Paddle-API, E-Mail). Ein anderer Zahlungsanbieter bräuchte dasselbe: eine Route, die nach bestätigter Zahlung `stelleAus` aufruft.

## Name und Farben

Name: `kern/produkt/marke.ts` und `programm/package.json`. Farben: die Variablen am Anfang von `programm/app/stil.css` und `src/app/globals.css`. Symbol: `programm/build/icon.svg` (daraus `icon.png` in `programm/build`, `programm/app`, `public`) und die helle Fassung `programm/build/icon-hell.svg` (daraus `programm/app/icon-hell.png`, für ultramarine Flächen: Seitenleiste, Willkommensmaske).
