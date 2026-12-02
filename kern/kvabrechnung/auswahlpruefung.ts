import { EBM_STAND, istEbmZiffer } from '../ziffernvorschlag/ebmzeiten'
import { regionalvarianten, regionalziffer, verzeichnis } from '../ziffernvorschlag/regional'
import { aktiveRegion, region } from '../produkt/regionen'
import { hinweistext } from './konfiguration'
import { quartalVonDatum } from './quartal'
import { REGELN, type Bestand } from './regeln'
import type { Fall } from './typen'

/**
 * Ist eine Auswahl in der Zifferneingabe zulässig?
 *
 * Die Zifferneingabe kennt keinen Patienten: Eine Auswahl ist das, was bei
 * EINEM Kontakt an EINEM Tag zusammen eingetragen wird. Geprüft wird deshalb,
 * was sich daran entscheiden lässt — und nur das:
 *
 *   1. Gibt es die Ziffer? Im hinterlegten EBM oder im Verzeichnis des
 *      eingestellten KV-Bezirks.
 *   2. Darf eine hausärztliche Praxis sie abrechnen? Die Kapitel 4 bis 27
 *      gehören anderen Fachgruppen.
 *   3. Verträgt sie sich mit den anderen Ziffern der Auswahl, und steht sie
 *      nicht öfter da, als ihre Legende erlaubt? Dafür läuft dasselbe
 *      Regelwerk wie in der Prüfung der Probeabrechnung — über einen
 *      gedachten Fall aus genau dieser Auswahl.
 *
 * ── Was hier NICHT geprüft werden kann ──────────────────────────────────────
 * Alles, wofür man die Person kennen müsste: Alter, Geschlecht, Diagnosen,
 * was im Quartal sonst abgerechnet ist und was in den Vorquartalen stand. Ein
 * Zuschlag ohne seine Grundleistung wird deshalb nicht gesperrt — die
 * Grundleistung kann an einem anderen Tag stehen. Das prüft die
 * Probeabrechnung.
 */

export interface Auswahlposten {
  gop: string
  anzahl: number
}

export interface Einwand {
  gop: string
  text: string
}

export interface Auswahlurteil {
  /** Verhindern die Auswahl. */
  sperren: Einwand[]
  /** Nur zur Kenntnis — die Auswahl bleibt möglich. */
  hinweise: Einwand[]
}

/**
 * Die Regeln, die sich an einer einzelnen Auswahl entscheiden lassen:
 * Ausschlüsse und Höchstzahlen. Bewusst eine Liste von Hand — jede Regel hier
 * muss ohne Alter, Diagnosen und Vorgeschichte richtig urteilen.
 */
export const AUSWAHLREGELN = [
  'VP_MEHRFACH',
  'EINMAL_IM_FALL',
  'EINMAL_AM_TAG',
  'EBM_AUSSCHLUSS',
  'EBM_AUSSCHLUSS_SITZUNG',
  'EBM_HAEUFIGKEIT',
  'CHRONIKER_AUSSCHLUSS',
  'INTENSIV_AUSSCHLUSS',
  'GESPRAECH_NEBEN_PSYCHOSOMATIK',
  'GESPRAECH_IM_NOTFALL',
  'GU_NEBEN_LABOR',
  'GU_NEBEN_HAUTKREBS',
  'GERIATRIE_NEBEN_DEMENZTEST',
  'MEDIKATIONSPLAN_AUSSCHLUSS',
  'REZEPT_NEBEN_LEISTUNG',
  'BESUCH_DOPPELT',
  'SONOGRAPHIE_HAEUFIGKEIT',
  'VSP_NEBEN_PAUSCHALEN',
] as const

/** Kapitel des EBM, die anderen Fachgruppen vorbehalten sind (Bereich III.b und Kapitel 4). */
const FREMDE_KAPITEL: Record<string, string> = {
  '04': 'Kinder- und Jugendmedizin',
  '05': 'Anästhesiologie',
  '06': 'Augenheilkunde',
  '07': 'Chirurgie',
  '08': 'Frauenheilkunde',
  '09': 'Hals-Nasen-Ohrenheilkunde',
  '10': 'Dermatologie',
  '11': 'Humangenetik',
  '12': 'Laboratoriumsmedizin',
  '13': 'fachärztliche Innere Medizin',
  '14': 'Kinder- und Jugendpsychiatrie',
  '15': 'Mund-, Kiefer- und Gesichtschirurgie',
  '16': 'Neurologie',
  '17': 'Nuklearmedizin',
  '18': 'Orthopädie',
  '19': 'Pathologie',
  '20': 'Phoniatrie und Pädaudiologie',
  '21': 'Psychiatrie',
  '22': 'Psychosomatische Medizin',
  '23': 'Psychotherapie',
  '24': 'Radiologie',
  '25': 'Strahlentherapie',
  '26': 'Urologie',
  '27': 'Physikalische und Rehabilitative Medizin',
}

const istRegional = (gop: string) => /^[89]/.test(gop)

/**
 * Darf die Ziffer überhaupt in eine Auswahl? `sperre`: nein, mit dem Grund.
 * `hinweis`: ja, aber nicht nachprüfbar.
 */
export function pruefeZiffer(gop: string): { sperre?: string; hinweis?: string } {
  const ziffer = gop.slice(0, 5)
  if (!/^\d{5}[A-Z]?$/.test(gop)) return { sperre: `„${gop}“ ist keine Ziffer — erwartet sind fünf Stellen, bei Impfungen mit einem Buchstaben dahinter.` }

  if (istRegional(ziffer)) {
    if (regionalziffer(gop) || regionalvarianten(ziffer).length > 0) return {}
    // Das hinterlegte Verzeichnis umfasst nur einen Teil der regionalen Nummern — Unbekanntes ist deshalb nicht falsch.
    const v = verzeichnis()
    const kv = region(aktiveRegion())?.kurz ?? 'KV'
    const satz = v.stand ? `Die ${gop} steht nicht im hinterlegten Verzeichnis der ${kv} (Stand ${v.stand}).` : `Die regionalen Nummern der ${kv} sind noch nicht hinterlegt — die ${gop} lässt sich nicht nachprüfen.`
    return { hinweis: `${satz} Bitte selbst prüfen, ob es sie gibt — Prüfzeit und Profil sind von Hand anzugeben.` }
  }

  const kapitel = FREMDE_KAPITEL[ziffer.slice(0, 2)]
  if (kapitel) return { sperre: `Die ${ziffer} gehört zum Kapitel ${Number(ziffer.slice(0, 2))} des EBM (${kapitel}) und ist in einer hausärztlichen Praxis nicht berechnungsfähig.` }
  if (!istEbmZiffer(ziffer)) return { sperre: `Die ${ziffer} gibt es im EBM ${EBM_STAND} nicht.` }
  return {}
}

/** Ein Bestand ohne Vorgeschichte: Die Auswahl steht für sich. */
const LEER: Bestand = { fall: () => undefined, istGeladen: () => false, faelleIm: () => [] }

/**
 * Prüft die ganze Auswahl für einen Tag. Versichertenpauschalen ohne gewählte
 * Altersklasse (`03000`) werden für die Prüfung wie eine mit Altersklasse
 * behandelt — für Ausschlüsse ist die Klasse gleich.
 */
export function pruefeAuswahl(posten: readonly Auswahlposten[], tag: string): Auswahlurteil {
  const urteil: Auswahlurteil = { sperren: [], hinweise: [] }
  const quartal = quartalVonDatum(tag)
  const gesehen = new Set<string>()
  const merke = (liste: Einwand[], gop: string, text: string) => {
    if (gesehen.has(text)) return
    gesehen.add(text)
    liste.push({ gop, text })
  }

  for (const p of posten) {
    const einzeln = pruefeZiffer(p.gop)
    if (einzeln.sperre) merke(urteil.sperren, p.gop, einzeln.sperre)
    if (einzeln.hinweis) merke(urteil.hinweise, p.gop, einzeln.hinweis)
  }
  if (!quartal) return urteil

  // Der gedachte Fall: eine Person, ein Tag, genau diese Ziffern.
  const fall: Fall = {
    patientennummer: 'auswahl',
    quartal,
    geburtsdatum: null,
    geschlecht: null,
    kostentraeger: [],
    scheine: 1,
    diagnosen: [],
    leistungen: posten
      .filter((p) => !pruefeZiffer(p.gop).sperre)
      .map((p) => ({ datum: tag, gop: /^0[34]000$/.test(p.gop) ? `${p.gop.slice(0, 4)}3` : p.gop, anzahl: p.anzahl })),
  }
  const erlaubt = new Set<string>(AUSWAHLREGELN)
  for (const regel of REGELN) {
    if (!erlaubt.has(regel.id) || !regel.pruefe) continue
    for (const treffer of regel.pruefe(fall, LEER)) {
      merke(urteil.sperren, treffer.gop, `${regel.titel}: ${auswahltext(regel.id, treffer.gop, hinweistext(regel.id, treffer.gop, treffer.angaben ?? {}))}`)
    }
  }
  return urteil
}

/**
 * Die Hinweistexte sprechen vom Quartal und vom Fall der Probeabrechnung. In
 * der Zifferneingabe geht es um eine Auswahl — und bei einem Ausschluss für
 * dieselbe Sitzung um den Weg, zwei getrennte Kontakte einzutragen.
 */
function auswahltext(regelId: string, gop: string, text: string): string {
  if (regelId === 'EBM_AUSSCHLUSS_SITZUNG') {
    return `${text.replace(/ steht an \d+ Tag\(en\) neben/, ' steht neben')} Bei zwei getrennten Kontakten am selben Tag bitte getrennt eintragen.`
  }
  return text.replace('im selben Quartal wie', 'zusammen mit')
}
