import { ebmStandFuer, gestrichen, istEbmZiffer } from '../ziffernvorschlag/ebmzeiten'
import { regionalvarianten, regionalziffer, verzeichnis } from '../ziffernvorschlag/regional'
import { aktiveRegion, region } from '../produkt/regionen'
import { hinweistext } from './konfiguration'
import { quartalAlsText, quartalVonDatum, verschiebeQuartal } from './quartal'
import { REGELN, hoechstzahl, zaehlzifferVon, type Bestand, type Hoechstzahl } from './regeln'
import type { Fall, Quartal } from './typen'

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
 * was im Quartal sonst abgerechnet ist und was in den Vorquartalen stand —
 * es sei denn, die Praxis wählt die Person aus der CON-Datei (`Person`): Dann
 * zählt `pruefeAuswahl` zusätzlich, wie oft Ziffern mit Höchstzahl bei ihr im
 * Quartal (am Tag, im Krankheitsfall) schon stehen, und sperrt, was darüber
 * hinausginge. Ausschlüsse über das Quartal prüft weiter die Probeabrechnung. Ein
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
 * `hinweis`: ja, aber nicht nachprüfbar. Mit `quartal`: nach dem EBM, der an
 * dem Tag galt — eine zum Jahreswechsel gestrichene Ziffer bleibt für einen
 * Tag im alten Quartal eintragbar und ist für einen im neuen gesperrt.
 */
export function pruefeZiffer(gop: string, quartal?: Quartal | null): { sperre?: string; hinweis?: string } {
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
  if (!istEbmZiffer(ziffer, quartal)) {
    const weg = gestrichen(ziffer, quartal)
    return { sperre: weg ? `Die ${ziffer} (${weg.bezeichnung}) ist gestrichen — sie stand zuletzt im EBM ${weg.letzterStand} und ist seither nicht mehr berechnungsfähig.` : `Die ${ziffer} gibt es im EBM ${ebmStandFuer(quartal)} nicht.` }
  }
  return {}
}

/** Ein Bestand ohne Vorgeschichte: Die Auswahl steht für sich. */
const LEER: Bestand = { fall: () => undefined, istGeladen: () => false, faelleIm: () => [] }

/**
 * Prüft die ganze Auswahl für einen Tag. Versichertenpauschalen ohne gewählte
 * Altersklasse (`03000`) werden für die Prüfung wie eine mit Altersklasse
 * behandelt — für Ausschlüsse ist die Klasse gleich.
 */
export function pruefeAuswahl(posten: readonly Auswahlposten[], tag: string, person: Person | null = null): Auswahlurteil {
  const urteil: Auswahlurteil = { sperren: [], hinweise: [] }
  const quartal = quartalVonDatum(tag)
  const gesehen = new Set<string>()
  const merke = (liste: Einwand[], gop: string, text: string) => {
    if (gesehen.has(text)) return
    gesehen.add(text)
    liste.push({ gop, text })
  }

  for (const p of posten) {
    const einzeln = pruefeZiffer(p.gop, quartal)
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
      .filter((p) => !pruefeZiffer(p.gop, quartal).sperre)
      .map((p) => ({ datum: tag, gop: /^0[34]000$/.test(p.gop) ? `${p.gop.slice(0, 4)}3` : p.gop, anzahl: p.anzahl })),
  }
  const erlaubt = new Set<string>(AUSWAHLREGELN)
  for (const regel of REGELN) {
    if (!erlaubt.has(regel.id) || !regel.pruefe) continue
    for (const treffer of regel.pruefe(fall, LEER)) {
      merke(urteil.sperren, treffer.gop, `${regel.titel}: ${auswahltext(regel.id, treffer.gop, hinweistext(regel.id, treffer.gop, treffer.angaben ?? {}))}`)
    }
  }
  if (person) {
    for (const e of zaehleBeiPerson(fall.leistungen, tag, quartal, person)) {
      // Was die Auswahl schon für sich überschreitet, ist oben gemeldet.
      if (e.bisher.length === 0) continue
      merke(e.danach > e.grenze.hoechstens ? urteil.sperren : urteil.hinweise, e.gop, e.text)
    }
  }
  return urteil
}

/** Die Person, für die eingetragen wird — aus der CON-Datei, ergänzt um eigene Einträge. */
export interface Person {
  /** Wie die Meldung sie nennt: „Müller, Anna" oder „Nr. 1234". */
  bezeichnung: string
  /** Ihr Fall in einem Quartal: Leistungen der CON-Datei und eigene Einträge, die noch nicht in ihr stehen. */
  fall(quartal: Quartal): Fall | undefined
}

/**
 * Dieselbe Person, aber nur mit den Leistungen dieser Arztnummern — so zählen
 * die Höchstzahlen je Arzt (ein Login, ein Arzt) statt über die ganze
 * Praxisdatei. Leistungen ohne Arztnummer (eigene Einträge, Dateien ohne
 * Feld 5099) bleiben: Sie lassen sich keinem anderen zuordnen.
 * Ohne Arztnummern bleibt die Person, wie sie ist.
 */
export function nurVonArzt(person: Person, lanr: readonly string[]): Person {
  if (lanr.length === 0) return person
  const eigene = new Set(lanr)
  return {
    bezeichnung: person.bezeichnung,
    fall: (quartal) => {
      const fall = person.fall(quartal)
      return fall && { ...fall, leistungen: fall.leistungen.filter((l) => !l.lanr || eigene.has(l.lanr)) }
    },
  }
}

export interface Zaehlung {
  gop: string
  grenze: Hoechstzahl
  /** Wo die Ziffer bei der Person im maßgeblichen Zeitraum schon steht. */
  bisher: { tag: string; anzahl: number }[]
  /** Mit der Auswahl. */
  danach: number
  text: string
}

const ZAHLWORT = ['', 'einmal', 'zweimal', 'dreimal', 'viermal', 'fünfmal', 'sechsmal']
const mal = (n: number) => ZAHLWORT[n] ?? `${n}-mal`
const kurzdatum = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}`

/**
 * Zählt für jede Ziffer der Auswahl mit Höchstzahl, wie oft sie bei der Person
 * schon steht: im Quartal (Behandlungsfall), am gewählten Tag oder im
 * Krankheitsfall (dieses und die drei Quartale davor). Bei einem
 * Kassenwechsel im Quartal sind es zwei Behandlungsfälle — dann wird nicht im
 * Quartal gezählt, wie in der Prüfung der Probeabrechnung.
 */
export function zaehleBeiPerson(auswahl: readonly { gop: string; anzahl: number }[], tag: string, quartal: Quartal, person: Person): Zaehlung[] {
  const jetzt = person.fall(quartal)
  const ergebnis: Zaehlung[] = []
  const gesehen = new Set<string>()
  for (const a of auswahl) {
    const grenze = hoechstzahl(a.gop, quartal)
    if (!grenze || gesehen.has(grenze.zaehlziffer)) continue
    gesehen.add(grenze.zaehlziffer)
    if (grenze.bezug !== 't' && (jetzt?.kostentraeger.length ?? 0) > 1) continue
    const neu = auswahl.filter((x) => zaehlzifferVon(x.gop) === grenze.zaehlziffer).reduce((s, x) => s + x.anzahl, 0)

    const faelle = grenze.bezug === 'k' ? [0, 1, 2, 3].map((z) => person.fall(verschiebeQuartal(quartal, -z))) : [jetzt]
    const jeTag = new Map<string, number>()
    for (const f of faelle) {
      for (const l of f?.leistungen ?? []) {
        if (zaehlzifferVon(l.gop) !== grenze.zaehlziffer) continue
        if (grenze.bezug === 't' && l.datum !== tag) continue
        jeTag.set(l.datum, (jeTag.get(l.datum) ?? 0) + l.anzahl)
      }
    }
    const bisher = [...jeTag].map(([t, anzahl]) => ({ tag: t, anzahl })).sort((x, y) => x.tag.localeCompare(y.tag))
    const schon = bisher.reduce((s, b) => s + b.anzahl, 0)
    const danach = schon + neu

    const wo = grenze.bezug === 'f' ? `im Quartal ${quartalAlsText(quartal)}` : grenze.bezug === 't' ? `am ${kurzdatum(tag)}` : `im Krankheitsfall (${quartalAlsText(verschiebeQuartal(quartal, -3))} bis ${quartalAlsText(quartal)})`
    const regel = `höchstens ${mal(grenze.hoechstens)} ${grenze.bezug === 'f' ? 'im Behandlungsfall' : grenze.bezug === 't' ? 'am Behandlungstag' : 'im Krankheitsfall'}`
    const tage = bisher.map((b) => (b.anzahl > 1 ? `${kurzdatum(b.tag)} ${b.anzahl}×` : kurzdatum(b.tag))).join(', ')
    const ziffer = grenze.zaehlziffer === '03000' || grenze.zaehlziffer === '04000' ? `Versichertenpauschale ${grenze.zaehlziffer}` : zaehlzifferVon(a.gop)
    const stand = `Bei ${person.bezeichnung} steht die ${ziffer} ${wo} schon ${schon}-mal${tage ? ` (${tage})` : ''}`
    const text =
      danach > grenze.hoechstens
        ? `Höchstzahl erreicht: ${stand}. Sie ist ${regel} berechnungsfähig — mit dieser Auswahl wären es ${danach}.`
        : `${stand}; mit dieser Auswahl ${danach} von ${grenze.hoechstens} (${regel}).`
    ergebnis.push({ gop: grenze.zaehlziffer, grenze, bisher, danach, text })
  }
  return ergebnis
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
