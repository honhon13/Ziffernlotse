import { quartalAlsText, quartalsbeginn } from './quartal'
import type { Quartal } from './typen'

/**
 * Der Prüfrhythmus der KV-Abrechnung als Termine.
 *
 * Empfohlen sind fünf Prüfläufe je Quartal: in Woche 4 und 8, dann wöchentlich
 * in Woche 10, 11 und 12. Früh, weil ein fehlender Nachtrag in Woche 4 noch
 * aus dem Gedächtnis zu klären ist; dicht am Ende, weil dort die Abgabe naht.
 *
 * Diese Datei rechnet nur — sie kennt weder Datenbank noch Aufgabenmodul.
 */

export const PRUEFWOCHEN = [4, 8, 10, 11, 12] as const

export interface Prueftermin {
  woche: number
  /** `JJJJ-MM-TT`. */
  datum: string
  titel: string
}

/** Woche des Quartals, in der `datum` liegt; die erste Woche ist 1. */
export function quartalswoche(quartal: Quartal, datum: string): number {
  return Math.floor((Date.parse(datum) - Date.parse(quartalsbeginn(quartal))) / (7 * 86_400_000)) + 1
}

/**
 * Der Titel ist zugleich das Erkennungszeichen: An ihm sieht das Modul, dass
 * ein Termin schon als Aufgabe angelegt ist. Er darf sich deshalb nicht
 * ändern — sonst entstehen beim nächsten Anlegen Doppel.
 */
export function terminTitel(quartal: Quartal, woche: number): string {
  return `KV-Abrechnung ${quartalAlsText(quartal)}: Prüflauf Woche ${woche}`
}

/**
 * Die fünf Termine eines Quartals. Jeder liegt am dritten Tag seiner
 * Quartalswoche; fällt der auf ein Wochenende, rückt er auf den Montag.
 *
 * In UTC gerechnet: Es geht um Kalendertage, und ein `Date` in Ortszeit
 * würde an der Sommerzeitgrenze einen Tag verschieben.
 */
export function prueftermine(quartal: Quartal): Prueftermin[] {
  const beginn = Date.parse(quartalsbeginn(quartal))
  return PRUEFWOCHEN.map((woche) => {
    const tag = new Date(beginn + ((woche - 1) * 7 + 2) * 86_400_000)
    const wochentag = tag.getUTCDay()
    if (wochentag === 6) tag.setUTCDate(tag.getUTCDate() + 2)
    if (wochentag === 0) tag.setUTCDate(tag.getUTCDate() + 1)
    return { woche, datum: tag.toISOString().slice(0, 10), titel: terminTitel(quartal, woche) }
  })
}
