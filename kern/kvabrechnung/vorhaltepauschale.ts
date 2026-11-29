import {
  CHRONIKER,
  CHRONIKER_INTENSIV,
  GESPRAECH,
  VERSICHERTENPAUSCHALEN,
  VERSORGUNG_ZUSCHLAG,
  VERSORGUNGSPAUSCHALE,
  alterImQuartal,
  punkteVon,
} from './ebm'
import { anzahlVon, grundziffer, kontakttage, type Bestand } from './regeln'
import type { Fall, Kennzahlen, Quartal } from './typen'

/**
 * Praxisweite Kennzahlen und die Kriterien der Vorhaltepauschale (GOP 03040).
 *
 * ── Was die Vorhaltepauschale verlangt ──────────────────────────────────────
 * Seit 2026 hängt der Zuschlag zur Vorhaltepauschale an zehn Kriterien: Bei
 * zwei bis sieben erfüllten gibt es die 03041 (10 Punkte), ab acht die 03042
 * (30 Punkte) — je Behandlungsfall. Wer im Quartal weniger als zehn
 * Schutzimpfungen abrechnet, bekommt 40 % Abschlag auf die Pauschale selbst.
 * Quelle: KBV, „Vorhaltepauschale für Hausärzte".
 *
 * Acht Kriterien sind Anteile: gezählte Leistungen geteilt durch die
 * hausärztlichen Behandlungsfälle des laufenden Quartals. Gezählt wird jede
 * abgerechnete Leistung, nicht jede Person. Zwei Kriterien (Zusammenarbeit,
 * Sprechzeiten) stehen nicht in der Abrechnung — die Praxis gibt sie an.
 *
 * ── Eine Näherung ───────────────────────────────────────────────────────────
 * Die KV zählt die Behandlungsfälle nach Präambel 3.1 Nr. 10 EBM; hier sind es
 * die Fälle mit mindestens einem Kontakttag. Knapp über einer Schwelle heißt
 * deshalb: nachrechnen, nicht verlassen.
 */

type Zaehlwert = 'besuche' | 'geriatrie' | 'pflegeheim' | 'impfungen' | 'kleinchirurgie' | 'ultraschall' | 'basisdiagnostik' | 'video'

export interface Kriterium {
  nummer: number
  schluessel: Zaehlwert
  titel: string
  /** Was zählt — für die Anzeige. */
  ziffern: string
  /** Mindestanteil an den Behandlungsfällen; im 4. Quartal bei Impfungen höher. */
  schwelle: (quartal: Quartal) => number
  zaehlt: (gop: string) => boolean
}

const eine = (...gops: string[]) => (gop: string) => gops.includes(gop)

export const KRITERIEN: readonly Kriterium[] = [
  {
    nummer: 1,
    schluessel: 'besuche',
    titel: 'Haus- und Pflegeheimbesuche',
    ziffern: '01410–01413, 01415, 01721, 03062, 03063, 38100, 38105',
    schwelle: () => 0.05,
    zaehlt: eine('01410', '01411', '01412', '01413', '01415', '01721', '03062', '03063', '38100', '38105'),
  },
  {
    nummer: 2,
    schluessel: 'geriatrie',
    titel: 'Geriatrische und palliativmedizinische Versorgung',
    ziffern: 'Abschnitte 3.2.4, 3.2.5 und 37.3; 30980, 30984',
    schwelle: () => 0.12,
    zaehlt: (gop) =>
      ['03360', '03362', '03370', '03371', '03372', '03373', '30980', '30984'].includes(gop) || gop.startsWith('373'),
  },
  {
    nummer: 3,
    schluessel: 'pflegeheim',
    titel: 'Kooperation mit Pflegeheimen',
    ziffern: 'Abschnitt 37.2',
    schwelle: () => 0.01,
    zaehlt: (gop) => gop.startsWith('371'),
  },
  {
    nummer: 4,
    schluessel: 'impfungen',
    titel: 'Schutzimpfungen',
    ziffern: 'Kapitel 89 (je Impfdosis)',
    schwelle: (quartal) => (quartal.endsWith('-4') ? 0.25 : 0.07),
    zaehlt: (gop) => gop.startsWith('89'),
  },
  {
    nummer: 5,
    schluessel: 'kleinchirurgie',
    titel: 'Kleinchirurgie, Wundversorgung, postoperative Behandlung',
    ziffern: '02300–02302, 02310–02313, 31600',
    schwelle: () => 0.03,
    zaehlt: eine('02300', '02301', '02302', '02310', '02311', '02312', '02313', '31600'),
  },
  {
    nummer: 6,
    schluessel: 'ultraschall',
    titel: 'Ultraschall Abdomen oder Schilddrüse',
    ziffern: '33012, 33042',
    schwelle: () => 0.02,
    zaehlt: eine('33012', '33042'),
  },
  {
    nummer: 7,
    schluessel: 'basisdiagnostik',
    titel: 'Hausärztliche Basisdiagnostik',
    ziffern: '03241, 03321, 03322, 03324, 03330',
    schwelle: () => 0.03,
    zaehlt: eine('03241', '03321', '03322', '03324', '03330'),
  },
  {
    nummer: 8,
    schluessel: 'video',
    titel: 'Videosprechstunde',
    ziffern: '01450',
    schwelle: () => 0.01,
    zaehlt: eine('01450'),
  },
]

/** Die zwei Kriterien ohne Ziffer — die Praxis gibt sie unter *Übersicht* an. */
export const ANGABEKRITERIEN = [
  {
    nummer: 9,
    schluessel: 'zusammenarbeit',
    titel: 'Zusammenarbeit',
    erklaerung: 'Fachgleiche (Teil-)Berufsausübungsgemeinschaft oder regelmäßige Teilnahme an Qualitätszirkeln.',
  },
  {
    nummer: 10,
    schluessel: 'sprechzeiten',
    titel: 'Sprechstunden zu Randzeiten',
    erklaerung:
      'Mindestens 14-täglich Sprechstunde mittwochs oder freitags nach 15 Uhr, werktags nach 19 Uhr oder vor 8 Uhr.',
  },
] as const

export const IMPFUNGEN_MINDESTENS = 10
export const VORHALTEPAUSCHALE_ABSCHLAG = 0.4

/** Welche Pauschalen in `pauschalenPunkte` eingehen. */
const BEWERTET = [...VERSICHERTENPAUSCHALEN, CHRONIKER, CHRONIKER_INTENSIV, VERSORGUNGSPAUSCHALE, VERSORGUNG_ZUSCHLAG, GESPRAECH, '01745', '01746']

function leer(): Kennzahlen {
  return {
    faelle: 0, scheine: 0, gespraeche: 0, chroniker: 0, versorgungspauschalen: 0, pauschalenPunkte: 0,
    besuche: 0, geriatrie: 0, pflegeheim: 0, impfungen: 0, kleinchirurgie: 0, ultraschall: 0, basisdiagnostik: 0, video: 0,
  }
}

function zaehle(k: Kennzahlen, fall: Fall): void {
  k.scheine += fall.scheine
  if (kontakttage(fall) > 0) k.faelle++
  if (anzahlVon(fall, CHRONIKER) > 0) k.chroniker++
  if (anzahlVon(fall, VERSORGUNGSPAUSCHALE) > 0) k.versorgungspauschalen++

  const alter = alterImQuartal(fall.geburtsdatum, fall.quartal)
  for (const l of fall.leistungen) {
    const gop = grundziffer(l.gop)
    if (gop === GESPRAECH) k.gespraeche += l.anzahl
    if (BEWERTET.includes(gop)) k.pauschalenPunkte += l.anzahl * punkteVon(gop, alter)
    for (const kriterium of KRITERIEN) if (kriterium.zaehlt(gop)) k[kriterium.schluessel] += l.anzahl
  }
}

/** Die Kennzahlen eines geladenen Quartals. */
export function kennzahlenVon(bestand: Bestand, quartal: Quartal): Kennzahlen {
  const k = leer()
  for (const fall of bestand.faelleIm(quartal)) zaehle(k, fall)
  return k
}

export interface Kriteriumsstand {
  nummer: number
  titel: string
  ziffern: string
  anzahl: number
  /** Leistungen, die für die Schwelle nötig sind. */
  noetig: number
  anteil: number
  schwelle: number
  erfuellt: boolean
}

export interface Vorhaltestand {
  kriterien: Kriteriumsstand[]
  /** Erfüllte Kriterien, die beiden angegebenen eingerechnet. */
  erfuellt: number
  /** Die Ziffer des Zuschlags, oder `null` bei weniger als zwei Kriterien. */
  zuschlag: '03041' | '03042' | null
  zuschlagPunkte: number
  /** Wie viele Kriterien bis zur nächsten Stufe fehlen; 0 auf der höchsten. */
  bisNaechsteStufe: number
  impfungen: number
  abschlagDroht: boolean
}

export function bewerteVorhaltepauschale(
  k: Kennzahlen,
  quartal: Quartal,
  angaben: { zusammenarbeit: boolean; sprechzeiten: boolean }
): Vorhaltestand {
  const kriterien = KRITERIEN.map((kriterium) => {
    const schwelle = kriterium.schwelle(quartal)
    const anzahl = k[kriterium.schluessel]
    // Gleitkomma: 0,07 × 100 ergibt 7,000000000000001 — ohne den Abzug würden
    // aus sieben nötigen Leistungen acht.
    const noetig = Math.ceil(schwelle * k.faelle - 1e-9)
    return {
      nummer: kriterium.nummer,
      titel: kriterium.titel,
      ziffern: kriterium.ziffern,
      anzahl,
      noetig,
      anteil: k.faelle > 0 ? anzahl / k.faelle : 0,
      schwelle,
      erfuellt: k.faelle > 0 && anzahl >= noetig,
    }
  })

  const erfuellt =
    kriterien.filter((x) => x.erfuellt).length + (angaben.zusammenarbeit ? 1 : 0) + (angaben.sprechzeiten ? 1 : 0)
  const zuschlag = erfuellt >= 8 ? '03042' : erfuellt >= 2 ? '03041' : null

  return {
    kriterien,
    erfuellt,
    zuschlag,
    zuschlagPunkte: zuschlag === '03042' ? 30 : zuschlag === '03041' ? 10 : 0,
    bisNaechsteStufe: erfuellt >= 8 ? 0 : erfuellt >= 2 ? 8 - erfuellt : 2 - erfuellt,
    impfungen: k.impfungen,
    abschlagDroht: k.impfungen < IMPFUNGEN_MINDESTENS,
  }
}

export const KENNZAHLEN_FELDER = Object.keys(leer()) as (keyof Kennzahlen)[]

/** Prüft gemeldete Kennzahlen: nur bekannte Felder, nur ganze, nicht negative Zahlen. */
export function leseKennzahlen(roh: unknown): Kennzahlen | null {
  if (typeof roh !== 'object' || roh === null) return null
  const quelle = roh as Record<string, unknown>
  const k = leer()
  for (const feld of KENNZAHLEN_FELDER) {
    const wert = quelle[feld]
    if (typeof wert !== 'number' || !Number.isInteger(wert) || wert < 0 || wert > 100_000_000) return null
    k[feld] = wert
  }
  return k
}
