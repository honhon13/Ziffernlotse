/**
 * Name und Kennungen des Produkts — an EINER Stelle.
 *
 * Programm, Website und Bau lesen von hier. Wer das Produkt umbenennt, ändert
 * diese Datei und `programm/package.json` (dort stehen die Namen, die das
 * Betriebssystem sieht: Programmname, Kennung, Dateinamen der Installation).
 */

export const PRODUKTNAME = 'Ziffernlotse'
/** Ein Satz, der unter dem Namen steht. */
export const PRODUKTZEILE = 'Abrechnung sicher prüfen'
/** So heißen Programmdatei und Installationsdateien (ohne Umlaute, ohne Leerzeichen). */
export const DATEINAME = 'Ziffernlotse'
/** Vorsatz der Veröffentlichungen im Repository: `programm-v1.2611.3`. */
export const VEROEFFENTLICHUNG = 'programm-v'
/**
 * Vorsatz der Staging-Bauten: `programm-beta-v1.2612.8`. Sie beginnen bewusst
 * NICHT mit `programm-v` — so bietet ein Produktdienst sie nie an, auch einer,
 * der älter ist als diese Unterscheidung.
 */
export const VEROEFFENTLICHUNG_BETA = 'programm-beta-v'
