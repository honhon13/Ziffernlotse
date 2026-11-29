import { alterAm, jahrVon, quartalsbeginn } from './quartal'
import type { Quartal } from './typen'

/**
 * Bewertungen aus dem Online-EBM der KBV — von Hand gepflegt.
 *
 * ── Warum eine Tabelle im Quelltext ─────────────────────────────────────────
 * Die Praxis hat entschieden, ohne die Stammdateien der KBV zu arbeiten. Was
 * hier steht, ist deshalb abgeschrieben und bei jedem Quartalswechsel zu
 * prüfen (docs/kv-abrechnung.md, Abschnitt „Pflege"). Es sind bewusst nur die
 * Ziffern, die eine Regel braucht — eine Tabelle, die nach Vollständigkeit
 * aussieht und es nicht ist, wäre die gefährlichere.
 *
 * Die Euro-Beträge sind eine NÄHERUNG: Punkte mal Orientierungswert. Regionale
 * Zu- und Abschläge der KV Westfalen-Lippe stecken nicht darin.
 */

/** Orientierungswert in Cent je Punkt, je Kalenderjahr. */
const ORIENTIERUNGSWERT: Record<number, number> = {
  2025: 12.3934,
  2026: 12.7404,
  2027: 13.0207,
}

/** Der Orientierungswert des Jahres; für unbekannte Jahre der jüngste bekannte. */
export function orientierungswert(jahr: number): number {
  if (ORIENTIERUNGSWERT[jahr] !== undefined) return ORIENTIERUNGSWERT[jahr]
  const bekannt = Object.keys(ORIENTIERUNGSWERT).map(Number).sort((a, b) => a - b)
  const frueher = bekannt.filter((j) => j <= jahr)
  return ORIENTIERUNGSWERT[frueher.length > 0 ? frueher[frueher.length - 1] : bekannt[0]]
}

/** Punkte → Cent, kaufmännisch gerundet. */
export function centVon(punkte: number, quartal: Quartal): number {
  return Math.round(punkte * orientierungswert(jahrVon(quartal)))
}

/** Die Versichertenpauschale steht als 03000 oder als Altersklasse 03001–03005 in der Datei. */
export const VERSICHERTENPAUSCHALEN = ['03000', '03001', '03002', '03003', '03004', '03005'] as const

export const CHRONIKER = '03220'
export const CHRONIKER_INTENSIV = '03221'
export const VERSORGUNGSPAUSCHALE = '03100'
export const VERSORGUNG_ZUSCHLAG = '03110'
export const GESPRAECH = '03230'

/** Ab diesem Quartal gibt es die Versorgungspauschale (EBM-Änderung zum 1.7.2026). */
export const VERSORGUNGSPAUSCHALE_AB: Quartal = '2026-3'

/** Punkte des Gesprächsbudgets je Behandlungsfall (Abschnitt 3.2.2 EBM). */
export const GESPRAECHSBUDGET_JE_FALL = 64

/** Höchstanteil der Zuschläge 03110 an den Fällen mit 03100 im Vorquartal. */
export const VERSORGUNG_ZUSCHLAG_ANTEIL = 0.08

const FEST: Record<string, number> = {
  // Mitbesuch — seit 10/2013 unverändert 106 Punkte.
  '01413': 106,
  // Medikationsplan als Einzelleistung — KBV-Praxisinformation eMP.
  '01630': 39,
  // Bauchaortenaneurysma: Aufklärung und Ultraschall — Beschluss BA 410.
  '01747': 57,
  '01748': 148,
  // Krebsfrüherkennung beim Mann — 18,35 EUR laut hinterlegtem EBM 4/2026.
  '01731': 144,
  // Gesundheitsuntersuchung — EBM 4/2026.
  '01732': 326,
  // Hautkrebs-Screening — Stand 2024, vor der Freigabe im Online-EBM prüfen.
  '01745': 253,
  '01746': 209,
  // Vermittlung eines dringenden Facharzttermins — EBM 4/2026.
  '03008': 131,
  '03220': 130,
  // Für die Regeln der Stufe 4 — EBM 4/2026.
  '01410': 212,
  '01480': 65,
  '01734': 41,
  '01737': 57,
  '01740': 116,
  '01820': 11,
  '02300': 68,
  '02301': 133,
  '33042': 143,
  '03221': 40,
  '03230': 128,
  // Geriatrie — EBM 4/2026.
  '03360': 113,
  '03362': 174,
}

/**
 * Alter am Quartalsbeginn, oder `null` ohne Geburtsdatum.
 *
 * Der EBM stellt auf den Tag der ersten Inanspruchnahme ab. Der Quartalsbeginn
 * weicht davon nur für Menschen ab, die im Quartal Geburtstag haben UND dabei
 * eine Altersgrenze überschreiten — für eine Näherung in Euro genau genug.
 */
export function alterImQuartal(geburtsdatum: string | null, quartal: Quartal): number | null {
  return geburtsdatum ? alterAm(geburtsdatum, quartalsbeginn(quartal)) : null
}

/**
 * Bewertung einer Ziffer in Punkten. 0, wenn sie hier nicht geführt wird.
 *
 * Altersklassen: „bis zum vollendeten 4. Lebensjahr" heißt Alter unter 4,
 * „ab Beginn des 76. Lebensjahres" heißt Alter ab 75.
 */
export function punkteVon(gop: string, alter: number | null): number {
  if ((VERSICHERTENPAUSCHALEN as readonly string[]).includes(gop)) {
    if (alter === null) return 114
    if (alter < 4) return 225
    if (alter < 18) return 142
    if (alter < 54) return 114
    if (alter < 75) return 148
    return 200
  }
  if (gop === VERSORGUNGSPAUSCHALE) return alter !== null && alter >= 54 ? 403 : 356
  if (gop === VERSORGUNG_ZUSCHLAG) return alter !== null && alter >= 54 ? 173 : 152
  return FEST[gop] ?? 0
}

/**
 * Ein Eurobetrag als Punkte — für Leistungen, die nicht in Punkten bewertet
 * sind (Impfungen nach der Impfvereinbarung der KV). So lässt sich ihr Wert in
 * derselben Spalte führen; `centVon` rechnet ihn wieder zurück.
 */
export function punkteAusCent(cent: number, quartal: Quartal): number {
  return Math.round(cent / orientierungswert(jahrVon(quartal)))
}

/** Obergrenze, gegen die der Server gemeldete Punkte prüft. */
export const PUNKTE_MAXIMUM = 100_000
