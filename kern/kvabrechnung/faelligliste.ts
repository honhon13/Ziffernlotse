import { STANDARDPROFIL, type Profil } from '../produkt/regionen'
import type { Person } from './auswahlpruefung'
import { centVon } from './ebm'
import { vorschlaegeFuerPatient, type Patientenvorschlag, type Vorschlagsgruppe } from './patientenvorschlag'
import { alterAm, quartalVonDatum, verschiebeQuartal } from './quartal'
import type { Bestand } from './regeln'
import type { Fall, Quartal } from './typen'

/**
 * Die Fällig-Liste: Was steht bei welchem Patienten an, wenn er das nächste
 * Mal kommt — Impfung, Vorsorge, Chronikerpauschale, DMP, Geriatrie?
 *
 * ── Keine zweite Regelquelle ────────────────────────────────────────────────
 * Für jede Person der letzten Quartale wird ein Besuch am Stichtag gedacht und
 * gefragt, was die Zifferneingabe ihr dann vorschlüge (`patientenvorschlag.ts`,
 * also die Regeln der Prüfung). Die Liste zeigt damit dasselbe wie der Kasten
 * „Vorschläge aus der Vorgeschichte" — nur für alle auf einmal und vorab.
 *
 * ── Was die Liste nicht weiß ────────────────────────────────────────────────
 * Wer heute einen Termin hat: Das steht im Praxisprogramm, nicht in der
 * CON-Datei. Und was andernorts geschah (Impfzentrum, Facharzt). Darum lässt
 * sich jeder Vorschlag ausblenden (`faelligschluessel`), und Vorsorge, die nur
 * aus kurzer Vorgeschichte geschlossen ist, trägt das Kennzeichen `unsicher`.
 */

/** So viele Quartale vor dem des Stichtags zählt jemand noch als Patient der Praxis. */
export const FAELLIG_VORQUARTALE = 4

export interface Faelligposten extends Patientenvorschlag {
  /** `regel|patientennummer|gop` — unabhängig von Version und Quartal, damit „ausgeblendet" einen neuen Upload übersteht. */
  schluessel: string
  /** Näherung laut EBM in Cent (Punkte mal Orientierungswert). */
  cent: number
}

export interface Faelligperson {
  patientennummer: string
  /** Alter am Stichtag. */
  alter: number
  /** Jüngster Leistungstag in den geladenen Quartalen (`JJJJ-MM-TT`). */
  letzterKontakt: string | null
  /** Im Quartal des Stichtags schon mit einer Leistung in der Datei oder den eigenen Einträgen. */
  imQuartalDa: boolean
  posten: Faelligposten[]
}

export interface Faelligliste {
  /** Der gedachte Besuchstag. */
  tag: string
  quartal: Quartal
  /** Ältestes Quartal, das eingeht — `null` ohne geladene Vorgeschichte. */
  seit: Quartal | null
  /** Personen mit mindestens einem Posten, die wertvollsten zuerst. */
  personen: Faelligperson[]
  /** Wie viele Personen angesehen wurden (mit und ohne Posten). */
  geprueft: number
  /** Personen ohne Geburtsdatum in der Datei — über sie lässt sich nichts sagen. */
  ohneDaten: number
}

export const faelligschluessel = (regel: string, patientennummer: string, gop: string): string => `${regel}|${patientennummer}|${gop}`

/** Was die Liste vom Bestand braucht: die Fälle je Quartal und die geladenen Quartale. */
export type Faelligbestand = Bestand & { quartale: readonly Quartal[] }

/**
 * Die Liste in Schritten: erst die Personen sammeln, dann eine nach der
 * anderen ansehen. Eine große Praxis (einige tausend Personen) braucht dafür
 * Sekunden — das Fenster rechnet deshalb stückweise und zeigt den Fortschritt.
 *
 * `personVon` liefert die Person samt eigenen Einträgen der Zifferneingabe;
 * ohne sie zählt nur die Datei.
 */
export function faelliglauf(bestand: Faelligbestand, tag: string, profil: Profil = STANDARDPROFIL, personVon?: (patientennummer: string) => Person): { nummern: string[]; nimm(nummer: string): void; ergebnis(): Faelligliste } {
  const quartal = quartalVonDatum(tag)
  if (!quartal) return { nummern: [], nimm: () => {}, ergebnis: () => ({ tag, quartal: '', seit: null, personen: [], geprueft: 0, ohneDaten: 0 }) }
  const fenster = Array.from({ length: FAELLIG_VORQUARTALE + 1 }, (_, i) => verschiebeQuartal(quartal, -i)).filter((q) => bestand.istGeladen(q))

  // Je Quartal einmal lesen: `faelleIm` baut bei jedem Aufruf eine neue Liste.
  const jeQuartal = new Map<Quartal, readonly Fall[]>()
  const faelleIm = (q: Quartal) => {
    let liste = jeQuartal.get(q)
    if (!liste) jeQuartal.set(q, (liste = bestand.faelleIm(q)))
    return liste as Fall[]
  }
  const schnell: Bestand = { fall: bestand.fall, istGeladen: bestand.istGeladen, faelleIm }

  const menge = new Set<string>()
  for (const q of fenster) for (const f of faelleIm(q)) menge.add(f.patientennummer)

  const personen: Faelligperson[] = []
  let ohneDaten = 0
  let seit: Quartal | null = null
  const nimm = (nummer: string) => {
    const person = personVon?.(nummer) ?? { bezeichnung: `Nr. ${nummer}`, fall: (q: Quartal) => bestand.fall(nummer, q) }
    const ergebnis = vorschlaegeFuerPatient(nummer, person, schnell, [], tag, profil)
    if (ergebnis.ohneDaten) return void ohneDaten++
    seit = ergebnis.seit
    if (ergebnis.vorschlaege.length === 0) return
    const faelle = fenster.flatMap((q) => person.fall(q) ?? [])
    const geburtsdatum = faelle.find((f) => f.geburtsdatum)?.geburtsdatum
    if (!geburtsdatum) return
    let letzterKontakt: string | null = null
    for (const f of faelle) for (const l of f.leistungen) if (l.datum <= tag && (letzterKontakt === null || l.datum > letzterKontakt)) letzterKontakt = l.datum
    personen.push({
      patientennummer: nummer,
      alter: alterAm(geburtsdatum, tag),
      letzterKontakt,
      imQuartalDa: (person.fall(quartal)?.leistungen.length ?? 0) > 0,
      posten: ergebnis.vorschlaege.map((v) => ({ ...v, schluessel: faelligschluessel(v.regel, nummer, v.gop), cent: centVon(v.punkte, quartal) })),
    })
  }
  return {
    nummern: [...menge],
    nimm,
    ergebnis: () => ({
      tag,
      quartal,
      seit,
      personen: [...personen].sort((a, b) => summe(b.posten) - summe(a.posten) || a.patientennummer.localeCompare(b.patientennummer, 'de', { numeric: true })),
      geprueft: menge.size,
      ohneDaten,
    }),
  }
}

/** Die ganze Liste für den Stichtag `tag` in einem Zug (`faelliglauf`). */
export function faelligliste(bestand: Faelligbestand, tag: string, profil: Profil = STANDARDPROFIL, personVon?: (patientennummer: string) => Person): Faelligliste {
  const lauf = faelliglauf(bestand, tag, profil, personVon)
  for (const nummer of lauf.nummern) lauf.nimm(nummer)
  return lauf.ergebnis()
}

const summe = (posten: readonly Faelligposten[]) => posten.reduce((s, p) => s + p.cent, 0)

export interface Faelligfilter {
  /** Gewählte Gruppen; leer heißt alle. */
  gruppen?: ReadonlySet<Vorschlagsgruppe>
  /** Nur Personen, die im Quartal des Stichtags noch nicht da waren. */
  nurNichtDa?: boolean
  /** Auch Vorsorge zeigen, die nur aus kurzer Vorgeschichte geschlossen ist. */
  mitUnsicheren?: boolean
  /** Ausgeblendete Posten (`faelligschluessel`). */
  ausgeblendet?: ReadonlySet<string>
  /** Auch die ausgeblendeten zeigen. */
  mitAusgeblendeten?: boolean
}

/** Die Liste nach Filter: Personen ohne verbleibenden Posten fallen weg. */
export function filtereFaellig(personen: readonly Faelligperson[], filter: Faelligfilter): Faelligperson[] {
  const gruppen = filter.gruppen && filter.gruppen.size > 0 ? filter.gruppen : null
  return personen.flatMap((p) => {
    if (filter.nurNichtDa && p.imQuartalDa) return []
    const posten = p.posten.filter((x) => (!gruppen || gruppen.has(x.gruppe)) && (filter.mitUnsicheren || !x.unsicher) && (filter.mitAusgeblendeten || !filter.ausgeblendet?.has(x.schluessel)))
    return posten.length > 0 ? [{ ...p, posten }] : []
  })
}

/** Zahl der Posten und ihr Wert — für Kacheln und Kopfzeile. */
export function faelligsumme(personen: readonly Faelligperson[], gruppe?: Vorschlagsgruppe): { personen: number; posten: number; cent: number } {
  let anzahlPersonen = 0
  let posten = 0
  let cent = 0
  for (const p of personen) {
    const eigene = gruppe ? p.posten.filter((x) => x.gruppe === gruppe) : p.posten
    if (eigene.length === 0) continue
    anzahlPersonen++
    posten += eigene.length
    cent += summe(eigene)
  }
  return { personen: anzahlPersonen, posten, cent }
}
