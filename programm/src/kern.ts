// Was der Hauptprozess aus `kern/` braucht — `bauen.mjs` bündelt es nach `erzeugt/kern.cjs`.
export { alsTag, bewerte, normalisiere, pruefeSchluessel, standtext } from '../../kern/produkt/lizenz'
export { LIZENZ_OEFFENTLICH } from '../../kern/produkt/lizenzschluessel'
export { leseProfil } from '../../kern/produkt/regionen'
// CON-Pakete (`pakete.cjs`): Dateien beschreiben, prüfen, Versionen führen und vergleichen.
export { aktiviere, aktivesPaket, beschreibeDatei, leerBestand, legeAn, leseBestand, migriere, pruefeDateien, setzeErledigt, setzeFaelligAus, setzeKommentar, vergleiche } from '../../kern/kvabrechnung/conpaket'
export { bilanz } from '../../kern/kvabrechnung/bilanz'
export { dekodiereKvdt, leseKvdt } from '../../kern/kvabrechnung/kvdt'
export { baueBestand, pruefe } from '../../kern/kvabrechnung/pruefung'
export { regel } from '../../kern/kvabrechnung/regeln'
export { hinweistext } from '../../kern/kvabrechnung/konfiguration'
export { personentext } from '../../kern/kvabrechnung/personensuche'
// Ärzte und LANR (`dienste.cjs`): dieselbe Prüfung wie im Fenster.
export { arztAusKonto, leseAerzte, pruefeAerzte } from '../../kern/kvabrechnung/arztnummer'
