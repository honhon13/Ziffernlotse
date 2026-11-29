import { centVon } from './ebm'
import type { Kennzahlen, Quartal } from './typen'

/**
 * Vergleich der praxisweiten Zählwerte eines Quartals mit einem anderen —
 * dem Vorquartal oder dem gleichen Quartal des Vorjahres.
 *
 * ── Warum „je 100 Fälle" und nicht die bloße Anzahl ─────────────────────────
 * Die Übersicht wird mitten im Quartal gelesen. Dann liegen 600 Fälle neben
 * den 2.500 des Vorquartals, und jede Anzahl sieht nach Einbruch aus. Der
 * Anteil an den Behandlungsfällen ist schon nach wenigen Wochen vergleichbar:
 * Wer im Vorquartal bei 31 von 100 Fällen die Chronikerpauschale abgerechnet
 * hat und jetzt bei 22 steht, hat etwas zu prüfen — gleich wie weit das
 * Quartal ist. Verglichen wird deshalb der Wert je 100 Fälle; die Anzahl
 * steht daneben, damit niemand aus drei Leistungen einen Trend liest.
 *
 * Nur die Zahl der Fälle selbst wird als Anzahl verglichen.
 *
 * ── Was der Vergleich nicht sagt ────────────────────────────────────────────
 * Ob eine Veränderung gut oder schlecht ist. Mehr Chronikerpauschalen können
 * bessere Abrechnung sein oder eine andere Patientenschaft; weniger Impfungen
 * im Frühjahr sind Jahreszeit. Die Spalte nennt die Differenz und wertet
 * nicht — dafür gibt es das Vorjahresquartal als zweite Spalte.
 */

export type Vergleichsart = 'anzahl' | 'je100' | 'euroJeFall'

export interface Vergleichswert {
  /** Was in der Abrechnung gezählt wurde. Bei `euroJeFall` leer. */
  anzahl: number | null
  /** Der verglichene Wert: Anzahl, Leistungen je 100 Fälle oder Cent je Fall. */
  wert: number
}

export interface Vergleichszeile {
  schluessel: keyof Kennzahlen
  titel: string
  ziffern: string
  art: Vergleichsart
  jetzt: Vergleichswert
  /** `null`, wenn das Vergleichsquartal fehlt oder dort kein Fall liegt. */
  frueher: Vergleichswert | null
  /** `jetzt.wert − frueher.wert`. */
  differenz: number | null
}

const ZEILEN: readonly { schluessel: keyof Kennzahlen; titel: string; ziffern: string; art: Vergleichsart }[] = [
  { schluessel: 'faelle', titel: 'Behandlungsfälle', ziffern: 'mit mindestens einem Kontakt', art: 'anzahl' },
  { schluessel: 'chroniker', titel: 'Chronikerpauschale', ziffern: '03220', art: 'je100' },
  { schluessel: 'versorgungspauschalen', titel: 'Versorgungspauschale', ziffern: '03100', art: 'je100' },
  { schluessel: 'gespraeche', titel: 'Gespräche', ziffern: '03230', art: 'je100' },
  { schluessel: 'besuche', titel: 'Haus- und Pflegeheimbesuche', ziffern: 'Kriterium 1', art: 'je100' },
  { schluessel: 'geriatrie', titel: 'Geriatrie und Palliativ', ziffern: 'Kriterium 2', art: 'je100' },
  { schluessel: 'pflegeheim', titel: 'Kooperation Pflegeheim', ziffern: 'Kriterium 3', art: 'je100' },
  { schluessel: 'impfungen', titel: 'Schutzimpfungen', ziffern: 'Kriterium 4', art: 'je100' },
  { schluessel: 'kleinchirurgie', titel: 'Kleinchirurgie und Wundversorgung', ziffern: 'Kriterium 5', art: 'je100' },
  { schluessel: 'ultraschall', titel: 'Ultraschall', ziffern: 'Kriterium 6', art: 'je100' },
  { schluessel: 'basisdiagnostik', titel: 'Hausärztliche Basisdiagnostik', ziffern: 'Kriterium 7', art: 'je100' },
  { schluessel: 'video', titel: 'Videosprechstunde', ziffern: 'Kriterium 8', art: 'je100' },
  { schluessel: 'pauschalenPunkte', titel: 'Pauschalen und Gespräche je Fall', ziffern: 'Teilsumme, Näherung', art: 'euroJeFall' },
]

function wertVon(k: Kennzahlen, quartal: Quartal, schluessel: keyof Kennzahlen, art: Vergleichsart): Vergleichswert | null {
  const anzahl = k[schluessel]
  if (art === 'anzahl') return { anzahl, wert: anzahl }
  // Ohne Fälle gibt es keinen Anteil — und eine Null wäre eine Behauptung.
  if (k.faelle <= 0) return null
  // Jedes Quartal mit SEINEM Orientierungswert: Verglichen wird, was je Fall
  // ankommt, und dazu gehört die jährliche Anhebung.
  if (art === 'euroJeFall') return { anzahl: null, wert: centVon(anzahl, quartal) / k.faelle }
  return { anzahl, wert: (anzahl / k.faelle) * 100 }
}

export function vergleiche(
  jetzt: { quartal: Quartal; kennzahlen: Kennzahlen },
  frueher: { quartal: Quartal; kennzahlen: Kennzahlen } | null
): Vergleichszeile[] {
  const zeilen: Vergleichszeile[] = []
  for (const z of ZEILEN) {
    const a = wertVon(jetzt.kennzahlen, jetzt.quartal, z.schluessel, z.art)
    if (!a) continue
    const b = frueher ? wertVon(frueher.kennzahlen, frueher.quartal, z.schluessel, z.art) : null
    zeilen.push({ ...z, jetzt: a, frueher: b, differenz: b ? a.wert - b.wert : null })
  }
  return zeilen
}

const zahl = (wert: number, stellen: number) =>
  wert.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen })

/** Der verglichene Wert als Text: „2.431", „31,4" oder „18,20 €". */
export function wertAlsText(art: Vergleichsart, wert: number): string {
  if (art === 'anzahl') return zahl(wert, 0)
  if (art === 'euroJeFall') return `${zahl(wert / 100, 2)} €`
  return zahl(wert, 1)
}

/**
 * Die Differenz mit Vorzeichen. Was auf die gezeigte Stelle gerundet null
 * ergibt, heißt „unverändert" — „+0,0" sähe nach einer Bewegung aus.
 */
export function differenzAlsText(art: Vergleichsart, differenz: number): string {
  const stellen = art === 'anzahl' ? 0 : art === 'euroJeFall' ? 2 : 1
  const gerundet = Number((art === 'euroJeFall' ? differenz / 100 : differenz).toFixed(stellen))
  if (gerundet === 0) return 'unverändert'
  const text = zahl(Math.abs(gerundet), stellen)
  return `${gerundet > 0 ? '+' : '−'}${text}${art === 'euroJeFall' ? ' €' : ''}`
}
