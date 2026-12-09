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
 * Quellen: KVWL, „Vorhaltepauschale"
 * (https://www.kvwl.de/mitglieder/abrechnung-honorar/vorhaltepauschale) und
 * KBV, „Vorhaltepauschale für Hausärzte"
 * (https://www.kbv.de/praxis/abrechnung/vorhaltepauschale), beide auf dem
 * Beschluss des Bewertungsausschusses in seiner 792. Sitzung vom 19.08.2025,
 * gültig ab 1. Januar 2026. Gelesen am 05.12.2026.
 *
 * ── Was die KVWL dazu sagt ──────────────────────────────────────────────────
 * - Kriterium 4 zählt „Leistungen gemäß der Anlage 1 der Schutzimpfungs-
 *   richtlinie" (Beschluss BA 792, Nr. 4 der achten Bestimmung zu 3.2.1.2),
 *   RSV eingeschlossen; „Satzungsimpfungen sind nicht enthalten", ein
 *   Kombinationsimpfstoff zählt einmal (eine Symbolnummer = eine Impfung).
 *   Anlage 1 der SI-RL (Fassung vom 04.09.2025, in Kraft 25.10.2025,
 *   g-ba.de/downloads/62-492-3963/) führt die berufliche Indikation und die
 *   „Reiseindikation" nach § 11 Abs. 3 (beruflich oder durch eine Ausbildung
 *   bedingter Auslandsaufenthalt) selbst auf; Anlage 2 gibt ihnen die
 *   Dokumentationsnummern mit V, W, X, Y. Sie zählen deshalb mit. Die Antwort
 *   der KVWL „Reiseimpfungen zählen nicht" begründet sie selbst mit „Es zählen
 *   nur Impfungen gemäß Anlage 1" — gemeint sind hier deshalb die privaten
 *   Reiseimpfungen als Satzungsleistung einzelner Kassen (89801–89814). Die COVID-19-Impfungen
 *   stehen in Anlage 1 und haben die Dokumentationsnummern 883… (Anlage 2).
 * - Kriterium 9 (Qualitätszirkel) weist die Praxis quartalsweise mit der
 *   Symbolnummer 99305 nach — am letzten Tag des Quartals bei einem beliebigen
 *   GKV-Patienten. Steht sie in der Probeabrechnung, gilt es hier als erfüllt.
 *   Eine fachgleiche (Teil-)BAG braucht sie nicht; das gibt die Praxis an.
 * - Kriterium 10 (Sprechzeiten) meldet die Praxis im Mitgliederportal der KVWL;
 *   es steht nicht in der Abrechnung.
 * - Die Fallzahl wirkt außerdem auf die 03040 selbst: über 1.200 Fälle je
 *   Hausarzt +9 Punkte, unter 400 −13 Punkte.
 * - Fälle aus Selektivverträgen (HzV) zählen nicht — sie stehen ohnehin nicht
 *   in der Probeabrechnung.
 * - Palliativvertrag der KVWL (FAQ der KVWL-Seite): Für Kriterium 2 zählen
 *   „die Leistungen der Anlage 6 (Ziffer 1-6) und Anlage 7"; für Kriterium 1
 *   die EBM-Hausbesuche (die 91502 ff. sind nur Zuschläge dazu) und die
 *   „Ersatzleistungen" der Anlage 7 (Ziffer 1 bis 3), also die
 *   Hausbesuchspauschalen der QPA. Symbolnummern aus Anlage 6 und Anlage 7,
 *   jeweils „gültig ab 01.01.2026" (kvwl.de → Rechtsquellen/Verträge →
 *   Palliativmedizinische Versorgung). Die Wegegelder 91523 der Anlage 7 sind
 *   Reisekostenersatz und zählen hier nicht. Zum 01.01.2027 gibt es neue
 *   Fassungen beider Anlagen — dann die Nummern gegenprüfen.
 *
 * Der Reiter gilt vorerst nur für die KVWL.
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
  /** Wie die gezählten Leistungen heißen — Einzahl, Mehrzahl —, für „es fehlen noch 3 Impfungen". */
  einheit: readonly [string, string]
  /** Was zählt — für die Anzeige. */
  ziffern: string
  /** Mindestanteil an den Behandlungsfällen; im 4. Quartal bei Impfungen höher. */
  schwelle: (quartal: Quartal) => number
  /** `gop` ist die fünfstellige Grundziffer. */
  zaehlt: (gop: string) => boolean
}

const eine = (...gops: string[]) => (gop: string) => gops.includes(gop)

/**
 * Keine Impfung im Sinn von Kriterium 4: Impfberatung (89999N) und
 * Vergütungsaufschlag (89900E) der KVWL — beide ohne Impfdosis.
 */
const KEINE_IMPFUNG = ['89999', '89900']
/**
 * Satzungsleistungen einzelner Kassen im Symbolnummernverzeichnis der KVWL
 * (HPV 18–26 Jahre, private Reiseimpfungen 89801–89814, Meningokokken B der
 * BARMER) — nicht in Anlage 1 der SI-RL, siehe `regional.ts`.
 */
const SATZUNG = ['89021', '89850']
const istSatzung = (gop: string) => SATZUNG.includes(gop) || /^898(0\d|1[0-4])$/.test(gop)
/** COVID-19: Dokumentationsnummern 88330–88359 (Anlage 2 SI-RL, z. B. 88345–88353). */
const istCovidImpfung = (gop: string) => /^883[3-5]\d$/.test(gop)

/** Eine Impfung nach Anlage 1 der Schutzimpfungs-Richtlinie (Kriterium 4 und Impfabschlag). */
export function istSchutzimpfung(gop: string): boolean {
  if (istCovidImpfung(gop)) return true
  return gop.startsWith('89') && !KEINE_IMPFUNG.includes(gop) && !istSatzung(gop)
}

/** Palliativvertrag der KVWL, Anlage 6 Ziffer 1–6: 91501, 91505, 91503, 91502(S/T), 91504(S/T). */
export const PALLIATIV_ANLAGE6 = ['91501', '91502', '91503', '91504', '91505']
/** Anlage 7 Teil 2 Ziffer 1–3: Hausbesuchspauschalen der QPA (mit S/T nach Dauer) — „Ersatzleistungen" für Kriterium 1. */
export const PALLIATIV_HAUSBESUCHE = ['91512', '91513', '91514', '91518', '91519']
/** Anlage 7 ohne Wegegeld: PKD (91511, 91516, 91517, 91520, 91524) und QPA (Hausbesuche, 91528, 91529). */
export const PALLIATIV_ANLAGE7 = ['91511', '91516', '91517', '91520', '91524', ...PALLIATIV_HAUSBESUCHE, '91528', '91529']

export const KRITERIEN: readonly Kriterium[] = [
  {
    nummer: 1,
    schluessel: 'besuche',
    titel: 'Haus- und Pflegeheimbesuche',
    einheit: ['Besuch', 'Besuche'],
    ziffern: '01410–01413, 01415, 01721, 03062, 03063, 38100, 38105; Palliativvertrag Anlage 7 Ziffer 1–3 (91512–91514, 91518, 91519)',
    schwelle: () => 0.05,
    zaehlt: eine('01410', '01411', '01412', '01413', '01415', '01721', '03062', '03063', '38100', '38105', ...PALLIATIV_HAUSBESUCHE),
  },
  {
    nummer: 2,
    schluessel: 'geriatrie',
    titel: 'Geriatrische und palliativmedizinische Versorgung',
    einheit: ['Leistung', 'Leistungen'],
    ziffern: 'Abschnitte 3.2.4, 3.2.5 und 37.3; 30980, 30984; Palliativvertrag Anlage 6 Ziffer 1–6 (91501–91505) und Anlage 7 (ohne Wegegeld)',
    schwelle: () => 0.12,
    zaehlt: (gop) =>
      ['03360', '03362', '03370', '03371', '03372', '03373', '30980', '30984', ...PALLIATIV_ANLAGE6, ...PALLIATIV_ANLAGE7].includes(gop) || gop.startsWith('373'),
  },
  {
    nummer: 3,
    schluessel: 'pflegeheim',
    titel: 'Kooperation mit Pflegeheimen',
    einheit: ['Leistung', 'Leistungen'],
    ziffern: 'Abschnitt 37.2',
    schwelle: () => 0.01,
    zaehlt: (gop) => gop.startsWith('371'),
  },
  {
    nummer: 4,
    schluessel: 'impfungen',
    titel: 'Schutzimpfungen',
    einheit: ['Impfung', 'Impfungen'],
    ziffern: 'Impfziffern 89… und COVID-19 883… nach Anlage 1 der Schutzimpfungs-Richtlinie, berufliche Indikation eingeschlossen (je Impfdosis; ohne Satzungsimpfungen wie private Reiseimpfungen 89801–89814)',
    schwelle: (quartal) => (quartal.endsWith('-4') ? 0.25 : 0.07),
    zaehlt: istSchutzimpfung,
  },
  {
    nummer: 5,
    schluessel: 'kleinchirurgie',
    titel: 'Kleinchirurgie, Wundversorgung, postoperative Behandlung',
    einheit: ['Leistung', 'Leistungen'],
    ziffern: '02300–02302, 02310–02313, 31600',
    schwelle: () => 0.03,
    zaehlt: eine('02300', '02301', '02302', '02310', '02311', '02312', '02313', '31600'),
  },
  {
    nummer: 6,
    schluessel: 'ultraschall',
    titel: 'Ultraschall Abdomen oder Schilddrüse',
    einheit: ['Ultraschall', 'Ultraschalle'],
    ziffern: '33012, 33042',
    schwelle: () => 0.02,
    zaehlt: eine('33012', '33042'),
  },
  {
    nummer: 7,
    schluessel: 'basisdiagnostik',
    titel: 'Hausärztliche Basisdiagnostik',
    einheit: ['Leistung', 'Leistungen'],
    ziffern: '03241, 03321, 03322, 03324, 03330',
    schwelle: () => 0.03,
    zaehlt: eine('03241', '03321', '03322', '03324', '03330'),
  },
  {
    nummer: 8,
    schluessel: 'video',
    titel: 'Videosprechstunde',
    einheit: ['Videosprechstunde', 'Videosprechstunden'],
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

/** KVWL-Symbolnummer „Teilnahme an Qualitätszirkeln" — Nachweis für Kriterium 9. */
export const QUALITAETSZIRKEL_KVWL = '99305'

/** Steht die 99305 im Quartal? */
export function qualitaetszirkelVermerkt(bestand: Bestand, quartal: Quartal): boolean {
  return bestand.faelleIm(quartal).some((f) => f.leistungen.some((l) => grundziffer(l.gop) === QUALITAETSZIRKEL_KVWL))
}

/** Ab wann die zehn Kriterien gelten. */
export const KRITERIEN_AB: Quartal = '2026-1'
export const giltKriterienregel = (quartal: Quartal) => quartal >= KRITERIEN_AB

/**
 * Wie weit ein Kriterium ist: erfüllt; knapp (mindestens zwei Drittel des
 * Ziels); weit entfernt (darunter).
 */
export type Einstufung = 'erfuellt' | 'knapp' | 'fern'
export function einstufung(s: { erfuellt: boolean; anzahl: number; noetig: number }): Einstufung {
  if (s.erfuellt) return 'erfuellt'
  return s.noetig > 0 && s.anzahl * 3 >= s.noetig * 2 ? 'knapp' : 'fern'
}

/** Praxisgrößenfaktor zur 03040: Fälle je Hausarzt über 1.200 → +9, unter 400 → −13 Punkte. */
export function praxisgroesse(faelle: number, hausaerzte: number): { jeArzt: number; punkte: number } {
  const jeArzt = hausaerzte > 0 ? Math.round(faelle / hausaerzte) : faelle
  return { jeArzt, punkte: jeArzt > 1200 ? 9 : jeArzt < 400 ? -13 : 0 }
}

/**
 * Wie viele Behandlungsfälle bis zur nächsten Stufe des Praxisgrößenfaktors
 * fehlen: unter 400 je Hausarzt bis zum Ende des Abschlags, sonst bis zum
 * Zuschlag über 1.200. `null` mit Zuschlag — höher geht es nicht.
 */
export function faelleBisNaechsterGroesse(faelle: number, hausaerzte: number): { fehlen: number; punkte: number } | null {
  const jetzt = praxisgroesse(faelle, hausaerzte).punkte
  if (jetzt > 0) return null
  const ziel = jetzt < 0 ? 0 : 9
  const grenze = jetzt < 0 ? 399.5 : 1200.5
  // Erste Schätzung aus der Rundung in `praxisgroesse`, dann genau an deren Grenze.
  let n = Math.max(faelle + 1, Math.ceil(grenze * Math.max(hausaerzte, 1)))
  while (n > faelle + 1 && praxisgroesse(n - 1, hausaerzte).punkte === ziel) n--
  while (praxisgroesse(n, hausaerzte).punkte !== ziel) n++
  return { fehlen: n - faelle, punkte: ziel }
}

export interface Kriteriumsstand {
  nummer: number
  titel: string
  ziffern: string
  einheit: readonly [string, string]
  anzahl: number
  /** Leistungen, die für die Schwelle nötig sind. */
  noetig: number
  /** Was bei der heutigen Fallzahl noch fehlt; 0, wenn erfüllt. */
  fehlt: number
  /** Was über das Ziel hinaus erbracht ist; 0, wenn nicht erfüllt. */
  ueber: number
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
      einheit: kriterium.einheit,
      anzahl,
      noetig,
      // Ohne Behandlungsfälle ist nichts erfüllt; dann fehlt mindestens eine.
      fehlt: k.faelle > 0 && anzahl >= noetig ? 0 : Math.max(1, noetig - anzahl),
      ueber: k.faelle > 0 && anzahl >= noetig ? anzahl - noetig : 0,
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
