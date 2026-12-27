import { STANDARDPROFIL, giltFuer, mitRegion, type Profil } from '../produkt/regionen'
import { mitAltersklasse } from '../ziffernvorschlag/abrechnung'
import { regionalvarianten, regionalziffer } from '../ziffernvorschlag/regional'
import { pruefeAuswahl, type Auswahlposten, type Person } from './auswahlpruefung'
import { hinweistext } from './konfiguration'
import { quartalAlsText, quartalVonDatum, verschiebeQuartal } from './quartal'
import { REGELN, giltIm, grundziffer, type Bestand, type Treffer } from './regeln'
import type { Fall, Quartal } from './typen'

/**
 * Vorschläge beim Eintragen: Was könnte bei DIESER Person heute zusätzlich
 * abgerechnet werden — eine fällige Impfung, eine Vorsorge, deren Frist
 * abgelaufen ist, eine Pauschale, die ihre Vorgeschichte hergibt?
 *
 * ── Keine zweite Regelquelle ────────────────────────────────────────────────
 * Geurteilt wird mit genau den Regeln der Prüfung (`regeln.ts`, Kategorie
 * „Potenzial" und „Fehlt"), über einen gedachten Fall: ihr Quartal aus der
 * aktiven CON-Datei, ihre eigenen Einträge und die Auswahl, die gerade für den
 * gewählten Tag entsteht. Die Vorquartale kommen aus dem aktiven Paket. Damit
 * gilt, was die Regeln belegen (EBM, Richtlinien, KV-Verzeichnis), auch hier —
 * und nur für den eingestellten KV-Bezirk.
 *
 * ── Was die Datei nicht weiß ────────────────────────────────────────────────
 * Die CON-Datei zeigt, was DIESE Praxis abgerechnet hat. Eine Impfung im
 * Impfzentrum oder eine Vorsorge beim Facharzt steht nicht darin. Jeder
 * Vorschlag ist deshalb ein „könnte", nie ein „fehlt".
 */

export type Vorschlagsgruppe = 'vorsorge' | 'impfung' | 'weitere'

export const GRUPPENTITEL: Record<Vorschlagsgruppe, string> = { vorsorge: 'Vorsorge', impfung: 'Impfung', weitere: 'Pauschalen' }

/**
 * Die Regeln, die beim Kontakt etwas vorschlagen — bewusst von Hand: nur, was
 * sich bei einem Besuch dieser Person zusätzlich ansetzen lässt. Praxisweite
 * Regeln und Korrekturen an schon abgerechneten Ziffern gehören in die Prüfung.
 */
export const VORSCHLAGSREGELN: Readonly<Record<string, Vorschlagsgruppe>> = {
  VORSORGE_GESUNDHEITSUNTERSUCHUNG: 'vorsorge',
  VORSORGE_HEPATITIS: 'vorsorge',
  GU_LABOR_FEHLT: 'vorsorge',
  VORSORGE_HAUTKREBS: 'vorsorge',
  VORSORGE_HAUTKREBS_ZUSCHLAG: 'vorsorge',
  VORSORGE_BAUCHAORTA: 'vorsorge',
  VORSORGE_DARMKREBS_BERATUNG: 'vorsorge',
  KREBSVORSORGE_MANN_MOEGLICH: 'vorsorge',
  IMPFUNG_GRIPPE_MOEGLICH: 'impfung',
  IMPFUNG_STANDARD_AB_60: 'impfung',
  IMPFSERIE_OFFEN: 'impfung',
  CHRONIKER_FEHLT: 'weitere',
  CHRONIKER_432_ERFUELLT: 'weitere',
  CHRONIKER_MOEGLICH: 'weitere',
  INTENSIV_FEHLT: 'weitere',
  VSP_MOEGLICH: 'weitere',
  GERIATRIE_ASSESSMENT_MOEGLICH: 'weitere',
  GERIATRIE_BETREUUNG_MOEGLICH: 'weitere',
  DMP_FOLGEDOKU_FAELLIG: 'weitere',
  DMP_DIABETES_MOEGLICH: 'weitere',
  DMP_BETREUUNG_FEHLT: 'weitere',
}

/**
 * Vorsorge mit einer Frist über mehrere Jahre. In der Prüfung schweigen diese
 * Regeln, solange nicht der ganze Zeitraum geladen ist — sonst stünde fast
 * jede Person über 35 auf der Liste. Beim einzelnen Kontakt ist der Hinweis
 * nützlich, auch wenn nur die letzten Quartale vorliegen: Er sagt dann
 * ausdrücklich, ab welchem Quartal geprüft ist.
 */
const KURZE_VORGESCHICHTE: Readonly<Record<string, { was: string; anspruch: string }>> = {
  VORSORGE_GESUNDHEITSUNTERSUCHUNG: { was: 'keine Gesundheitsuntersuchung', anspruch: 'Anspruch ab 35 alle drei Jahre' },
  VORSORGE_HAUTKREBS: { was: 'kein Hautkrebs-Screening', anspruch: 'Anspruch ab 35 jedes zweite Kalenderjahr' },
  KREBSVORSORGE_MANN_MOEGLICH: { was: 'keine Krebsfrüherkennung', anspruch: 'Anspruch für Männer ab 45 einmal im Kalenderjahr' },
}

/** So viele Vorquartale am Stück braucht der Hinweis mit kurzer Vorgeschichte. */
const MINDESTENS_VORQUARTALE = 3

export interface Patientenvorschlag {
  regel: string
  gruppe: Vorschlagsgruppe
  titel: string
  /** Die Ziffer, wie sie in die Auswahl kommt — bei Impfungen mit dem Buchstaben der Dosis. */
  gop: string
  text: string
  fundstelle: string
  /** Bewertung in Punkten, wie die Regel sie nennt — 0, wo sie keine führt. */
  punkte: number
  /** Nur aus kurzer Vorgeschichte geschlossen (Vorsorge mit Frist über Jahre): Ältere Quartale sind nicht geladen. */
  unsicher: boolean
  /** Der Tag, auf den die Regel die Ziffer legt — nur, wo der EBM ihn festlegt (`leistungstage.ts`). Sonst gilt der gewählte Tag. */
  eintragstag?: string
}

export interface Vorschlagsergebnis {
  vorschlaege: Patientenvorschlag[]
  /** Kein Geburtsdatum bekannt (neuer Patient, nicht in der CON-Datei): Die Regeln können nicht urteilen. */
  ohneDaten: boolean
  /** Ältestes Quartal, das in die Vorschläge eingeht — `null`: nur das laufende. */
  seit: Quartal | null
}

/** Versichertenpauschale (jede Altersklasse) oder Versorgungspauschale. */
const PAUSCHALE = /^(0300[0-5]|03100)/

const LEER: Bestand = { fall: () => undefined, istGeladen: () => false, faelleIm: () => [] }

const alterAm = (geburtsdatum: string, tag: string) => {
  const jahre = Number(tag.slice(0, 4)) - Number(geburtsdatum.slice(0, 4))
  return tag.slice(5) < geburtsdatum.slice(5) ? jahre - 1 : jahre
}

/**
 * Was bei der Person zusätzlich in Frage kommt — für die Auswahl am `tag`.
 *
 * `praxis`: das aktive CON-Paket (alle Fälle, für „rechnet die Praxis das
 * überhaupt ab?"); `null` ohne Paket. `person`: ihre Fälle je Quartal, aus der
 * Datei und den eigenen Einträgen (`personenfall`).
 */
export function vorschlaegeFuerPatient(
  patient: string,
  person: Person,
  praxis: Bestand | null,
  auswahl: readonly Auswahlposten[],
  tag: string,
  profil: Profil = STANDARDPROFIL
): Vorschlagsergebnis {
  const quartal = quartalVonDatum(tag)
  const leer: Vorschlagsergebnis = { vorschlaege: [], ohneDaten: true, seit: null }
  if (!quartal) return leer
  const p = praxis ?? LEER

  // Stammdaten: aus dem Quartal, sonst aus dem jüngsten Vorquartal — beim ersten Kontakt im Quartal steht sie noch in keiner Datei des Quartals.
  const jetzt = person.fall(quartal)
  const frueher = [1, 2, 3, 4].map((zurueck) => person.fall(verschiebeQuartal(quartal, -zurueck))).find((f) => f?.geburtsdatum)
  const geburtsdatum = jetzt?.geburtsdatum ?? frueher?.geburtsdatum ?? null
  if (!geburtsdatum) return leer

  const alter = alterAm(geburtsdatum, tag)
  const heute = auswahl.map((a) => ({ datum: tag, gop: mitAltersklasse(a.gop, alter), anzahl: a.anzahl }))
  const basis: Fall = jetzt ?? {
    patientennummer: patient,
    quartal,
    geburtsdatum,
    geschlecht: null,
    kostentraeger: [],
    scheine: 1,
    leistungen: [],
    // Dauerdiagnosen gelten weiter, bis die Praxis sie beendet — die übrigen nur in ihrem Quartal.
    diagnosen: frueher?.diagnosen.filter((d) => d.dauerdiagnose) ?? [],
  }
  const leistungen = [...basis.leistungen, ...heute]
  // Die Person ist heute da: Ohne Pauschale im Quartal und in der Auswahl zählt der Tag für die Regeln wie mit Versichertenpauschale.
  if (!leistungen.some((l) => PAUSCHALE.test(l.gop))) leistungen.push({ datum: tag, gop: mitAltersklasse('03000', alter), anzahl: 1 })
  const fall: Fall = { ...basis, patientennummer: patient, geburtsdatum, geschlecht: basis.geschlecht ?? frueher?.geschlecht ?? null, leistungen }

  const bestand: Bestand = {
    fall: (nummer, q) => (nummer !== patient ? p.fall(nummer, q) : q === quartal ? fall : person.fall(q)),
    istGeladen: (q) => q === quartal || p.istGeladen(q),
    faelleIm: (q) => (q === quartal ? [...p.faelleIm(q).filter((f) => f.patientennummer !== patient), fall] : p.faelleIm(q)),
  }

  // Wie weit die Vorgeschichte am Stück reicht.
  let vorquartale = 0
  while (vorquartale < 40 && p.istGeladen(verschiebeQuartal(quartal, -(vorquartale + 1)))) vorquartale++
  const seit = vorquartale > 0 ? verschiebeQuartal(quartal, -vorquartale) : p.istGeladen(quartal) ? quartal : null
  // Für die Vorsorge mit langer Frist: Was vor `seit` liegt, gilt als geprüft und leer — der Text sagt es.
  const kurz: Bestand = { ...bestand, istGeladen: () => true }

  const vorher = new Set(pruefeAuswahl(auswahl, tag, person).sperren.map((s) => s.text))
  const zulaessig = (gop: string) => pruefeAuswahl([...auswahl, { gop, anzahl: 1 }], tag, person).sperren.every((s) => vorher.has(s.text))
  const inAuswahl = new Set(auswahl.map((a) => grundziffer(a.gop)))

  const vorschlaege = mitRegion(profil.region, () => {
    const ergebnis = new Map<string, Patientenvorschlag>()
    for (const regel of REGELN) {
      const gruppe = VORSCHLAGSREGELN[regel.id]
      if (!gruppe || !regel.pruefe || !giltIm(regel, quartal) || !giltFuer(regel.id, profil)) continue
      let treffer: Treffer[] = regel.pruefe(fall, bestand)
      let text = (t: Treffer) => hinweistext(regel.id, t.gop, t.angaben ?? {})
      const lang = KURZE_VORGESCHICHTE[regel.id]
      let unsicher = false
      if (treffer.length === 0 && lang && seit && vorquartale >= MINDESTENS_VORQUARTALE) {
        treffer = regel.pruefe(fall, kurz)
        unsicher = true
        text = () => `In den Quartalen ab ${quartalAlsText(seit!)} ${lang.was} abgerechnet; ältere Quartale sind nicht geladen. ${lang.anspruch} — ob sie davor oder andernorts stattfand, zeigt die Akte.`
      }
      for (const t of treffer) {
        const gop = eintragsziffer(regel.id, t.gop, fall, bestand)
        if (inAuswahl.has(grundziffer(gop)) || ergebnis.has(gop) || !zulaessig(gop)) continue
        ergebnis.set(gop, { regel: regel.id, gruppe, titel: regel.titel, gop, text: text(t), fundstelle: regel.fundstelle, punkte: Math.max(0, Math.round(t.punkte)), unsicher, ...(t.eintragstag ? { eintragstag: t.eintragstag } : {}) })
      }
    }
    const reihenfolge: Vorschlagsgruppe[] = ['impfung', 'vorsorge', 'weitere']
    return [...ergebnis.values()].sort((a, b) => reihenfolge.indexOf(a.gruppe) - reihenfolge.indexOf(b.gruppe))
  })
  return { vorschlaege, ohneDaten: false, seit }
}

/**
 * Die Ziffer, die in die Auswahl kommt. Regeln nennen Impfungen fünfstellig;
 * eingetragen wird mit dem Buchstaben der Dosis: die abschließende (B/W) bei
 * einer offenen Serie, sonst die erste (A), wo die Nummer nur mit Buchstaben
 * im Verzeichnis des Bezirks steht.
 */
function eintragsziffer(regelId: string, gop: string, fall: Fall, bestand: Bestand): string {
  if (!/^8\d{4}$/.test(gop)) return gop
  if (regelId === 'IMPFSERIE_OFFEN') {
    const dosen = [2, 1, 0]
      .flatMap((zurueck) => (zurueck === 0 ? fall : bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck)))?.leistungen ?? [])
      .filter((l) => grundziffer(l.gop) === gop && /[AV]$/.test(l.gop))
    const letzte = dosen.at(-1)
    if (letzte) return `${gop}${letzte.gop.endsWith('A') ? 'B' : 'W'}`
  }
  if (regionalvarianten(gop).some((v) => v.gop === gop) || !regionalziffer(gop)) return gop
  const varianten = regionalvarianten(gop)
  return (varianten.find((v) => v.gop.endsWith('A')) ?? varianten[0]).gop
}
