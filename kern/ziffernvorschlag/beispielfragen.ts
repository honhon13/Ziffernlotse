import { normalisiere } from './ebmsuche'
import type { Lotsenkontext } from './lotse'
import { ausgeschlosseneZiffern } from './lotsenwissen'
import type { Praxisthema } from './praxisfragen'

/**
 * Beispielfragen zum Anklicken — passend zur Lage.
 *
 * Am Anfang eines Gesprächs stehen Fragen zum gewählten Patienten (seine
 * Vorschläge, seine Auswahl, sein Alter) und zur eigenen Praxis; nach jeder
 * Antwort zwei oder drei, die an sie anschließen. Jede dieser Fragen kann das
 * Programm aus seinen Daten beantworten — ein Test hält das fest. Fragen, die
 * das Sprachmodell brauchen, stehen nur da, wenn es geladen ist.
 */

export const PRAXISBEISPIELE = {
  pruefzeit: 'Wie viele Prüfzeit-Stunden habe ich noch?',
  vorsorge: 'Wer ist für die Vorsorge fällig?',
  impfung: 'Wer ist für eine Impfung fällig?',
  bilanz: 'Was hat die Prüfung in diesem Quartal gebracht?',
} as const

export interface Fragenlage {
  /** Das Sprachmodell ist geladen. */
  mitModell: boolean
  /** Der Lotse ist mit den Reitern verbunden (Prüfzeiten, Fällig-Liste, Bilanz). */
  mitPraxis: boolean
}

/** So viele Beispiele stehen am Anfang, so viele nach einer Antwort. */
export const MAX_BEISPIELE = 5
export const MAX_ANSCHLUSS = 3

const PATIENT = 'Welche Ziffern kann ich bei diesem Patienten noch setzen?'
const akte = (gop: string) => `Was gehört für die ${gop} in die Akte?`
/** Die Fragen hinter den Einstiegen „Was geht bei diesem Patienten?“ und „Was gehört in die Akte?“. */
export const PATIENTENFRAGE = PATIENT
export const aktenfrage = akte
const ausschluss = (gop: string) => `Was schließt die ${gop} aus?`
const neben = (a: string, b: string) => `Geht die ${a} neben der ${b}?`
/** Ziffern des EBM — die Ausschlusstabelle kennt keine regionalen Nummern. */
const imEbm = (gop: string) => !/^[89]/.test(gop)

/** Die Beispiele am Anfang eines Gesprächs. */
export function beispielfragen(kontext: Lotsenkontext, lage: Fragenlage): string[] {
  const praxis = lage.mitPraxis
  if (kontext.ort === 'pruefung') {
    return [...(praxis ? [PRAXISBEISPIELE.bilanz, PRAXISBEISPIELE.pruefzeit] : []), 'Wie viele Minuten braucht das problemorientierte Gespräch?', 'Geht die 03230 neben der 35110?', akte('03220')].slice(0, MAX_BEISPIELE)
  }
  const fragen: string[] = []
  const p = kontext.patient
  if (p) {
    fragen.push(PATIENT)
    const auswahl = kontext.auswahl.map((a) => a.gop)
    const ebm = auswahl.filter(imEbm)
    if (ebm.length >= 2) fragen.push(neben(ebm[0], ebm[1]))
    if (auswahl.length > 0) fragen.push(akte(auswahl[0]))
    else if (kontext.vorschlaege.length > 0) fragen.push(akte(kontext.vorschlaege[0].gop))
    if (lage.mitModell && kontext.vorschlaege.length > 1) fragen.push('Welcher Vorschlag ist heute am wichtigsten?')
    // Was heute schon dasteht: wozu passt es nicht?
    const heute = p.heute.find((g) => imEbm(g) && !/^0300/.test(g) && ausgeschlosseneZiffern(g, kontext.region).length > 0)
    if (heute) fragen.push(ausschluss(heute))
  } else {
    if (kontext.auswahl.length > 0) fragen.push(akte(kontext.auswahl[0].gop))
    fragen.push('Wie viele Minuten braucht das problemorientierte Gespräch?', 'Welche Ziffern gibt es ab 35 Jahren?')
  }
  const eigene = fragen.slice(0, p ? 3 : 2)
  return [...eigene, ...(praxis ? [PRAXISBEISPIELE.pruefzeit, PRAXISBEISPIELE.vorsorge, PRAXISBEISPIELE.bilanz] : [])].slice(0, MAX_BEISPIELE)
}

/** Worum es in der letzten Antwort ging — daraus ergeben sich die Anschlussfragen. */
export interface Antwortthema {
  /** Die Ziffern der Antwort, die wichtigste zuerst. */
  ziffern: string[]
  praxis: Praxisthema | null
  /** Die Antwort war eine Dokumentationshilfe. */
  doku: boolean
  /** Die Antwort war die Liste der Regelprüfung für den Patienten. */
  patientenliste: boolean
}

/** Zwei oder drei Fragen, die an die letzte Antwort anschließen — ohne die, die schon gestellt sind. */
export function anschlussfragen(kontext: Lotsenkontext, thema: Antwortthema, gestellt: readonly string[], lage: Fragenlage): string[] {
  const fragen: string[] = []
  const [erste, zweite] = thema.ziffern
  if (thema.praxis) {
    if (lage.mitPraxis) {
      if (thema.praxis === 'pruefzeit') fragen.push(PRAXISBEISPIELE.vorsorge, PRAXISBEISPIELE.bilanz)
      else if (thema.praxis === 'faellig') fragen.push(PRAXISBEISPIELE.impfung, PRAXISBEISPIELE.vorsorge, PRAXISBEISPIELE.pruefzeit)
      else fragen.push(PRAXISBEISPIELE.pruefzeit, PRAXISBEISPIELE.vorsorge, PRAXISBEISPIELE.bilanz)
    }
  } else if (erste) {
    if (!thema.doku) fragen.push(akte(erste))
    if (zweite && imEbm(erste) && imEbm(zweite)) fragen.push(neben(erste, zweite))
    if (imEbm(erste) && ausgeschlosseneZiffern(erste, kontext.region).length > 0) fragen.push(ausschluss(erste))
    if (zweite && !thema.doku) fragen.push(akte(zweite))
    if (kontext.patient && kontext.ort !== 'pruefung' && !thema.patientenliste) fragen.push(PATIENT)
  } else {
    fragen.push(...beispielfragen(kontext, lage))
  }
  const schon = new Set(gestellt.map(normalisiere))
  return [...new Set(fragen)].filter((f) => !schon.has(normalisiere(f))).slice(0, MAX_ANSCHLUSS)
}
