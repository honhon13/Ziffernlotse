import { imZeitraum } from './leistungstage'
import type { Gesamtbestand } from './pruefung'
import type { Hinweis, Personenname, Quartal } from './typen'

// ── Anzeige von Personen ──────────────────────────────────────────────────────
//
// Personen sind überall über die Patientennummer (Feld 3000) getrennt — Ziffern,
// Vorgeschichte, Höchstzahlen und Haken hängen nie am Namen. Damit Gleichnamige
// auch für das Auge unterscheidbar sind, steht neben dem Namen das Geburtsdatum.

/** „Müller, Anna" — leer, wenn die Datei keinen Namen nennt. */
export function namenstext(n: Personenname | undefined): string {
  return n ? [n.name, n.vorname].filter(Boolean).join(', ') : ''
}

/** „1960-02-01" → „01.02.1960"; leer ohne Datum. */
export function geburtstext(datum: string | null | undefined): string {
  return datum ? datum.split('-').reverse().join('.') : ''
}

/** „Müller, Anna (geb. 01.02.1960)" — Name mit Geburtsdatum, soweit die Datei sie nennt. */
export function personentext(n: Personenname | undefined): string {
  const name = namenstext(n)
  const geburt = geburtstext(n?.geburtsdatum)
  return name && geburt ? `${name} (geb. ${geburt})` : name
}

/**
 * Trifft die Suche Nummer, Name oder Geburtsdatum?
 *
 * Jedes Wort der Suche muss passen: „Müller 1960" findet die Anna Müller von
 * 1960, nicht die von 1985. Das Geburtsdatum zählt nur, wenn das Wort wie ein
 * Datum aussieht („01.02.1960", „02.1960", „1960-02-01") oder neben einem
 * Namen steht — sonst träfe eine gesuchte Patientennummer „19" jeden, der im
 * 20. Jahrhundert geboren ist.
 */
export function trifftPerson(nummer: string, n: Personenname | undefined, gesucht: string): boolean {
  const woerter = gesucht.trim().toLowerCase().split(/[\s,;]+/).filter(Boolean)
  if (woerter.length === 0) return true
  const name = namenstext(n).toLowerCase()
  const geburt = n?.geburtsdatum ? [geburtstext(n.geburtsdatum), n.geburtsdatum] : []
  const nr = nummer.toLowerCase()
  const ganz = gesucht.trim().toLowerCase()
  // Die ganze Eingabe als ein Stück — „Müller, Anna" passt so wie bisher.
  if (nr.includes(ganz) || (name && name.includes(ganz))) return true
  const mehrereWoerter = woerter.length > 1
  return woerter.every((w) => nr.includes(w) || name.includes(w) || ((/[.-]/.test(w) || mehrereWoerter) && geburt.some((g) => g.includes(w))))
}

/** Reihenfolge nach Name, bei gleichem Namen nach Geburtsdatum (ältere zuerst), dann nach Nummer. */
export function vergleichePersonen(a: { nummer: string; name: string; geburtsdatum?: string }, b: { nummer: string; name: string; geburtsdatum?: string }): number {
  return (
    (a.name || '\uffff').localeCompare(b.name || '\uffff', 'de') ||
    (a.geburtsdatum || '\uffff').localeCompare(b.geburtsdatum || '\uffff') ||
    a.nummer.localeCompare(b.nummer, 'de', { numeric: true })
  )
}

/**
 * Wie viele Personen je Name in den Dateien stehen — für den Hinweis
 * „gleicher Name“. Groß-/Kleinschreibung und Leerzeichen zählen nicht.
 */
export function zaehleNamen(namen: ReadonlyMap<string, Personenname>): Map<string, number> {
  const je = new Map<string, number>()
  for (const n of namen.values()) {
    const k = namensschluessel(n)
    if (k) je.set(k, (je.get(k) ?? 0) + 1)
  }
  return je
}

export function namensschluessel(n: Personenname | undefined): string {
  return namenstext(n).toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Personen, die die Suche trifft, die aber in der Liste der Vorschläge nicht
 * stehen — mit dem Grund dafür.
 *
 * Die Liste zeigt Vorschläge, keine Personen: Wer keinen Vorschlag hat, fehlt
 * dort. Ohne diese Auskunft ließe sich „geprüft und in Ordnung" nicht von
 * „steht gar nicht in der Datei" unterscheiden.
 *
 * Diese Datei rechnet nur; sie läuft im Programm und im Browser, nie auf dem
 * Server — Namen verlassen den Rechner nicht.
 */

export type Suchgrund =
  /** Schein im geprüften Quartal, die Prüfung hat nichts gefunden. */
  | 'ohne-vorschlag'
  /** Kein Schein im geprüften Quartal, nur in älteren. */
  | 'nur-vorgeschichte'
  /** Es gibt Vorschläge, aber alle sind abgehakt und ausgeblendet. */
  | 'alles-erledigt'
  /** Es gibt Vorschläge, aber keiner liegt im Datumsfilter. */
  | 'ausserhalb-datum'
  /** Steht in der Datei, aber kein Schein wurde geprüft (Notfalldienst, Vertretung, belegärztlich). */
  | 'nicht-geprueft'

export interface Suchperson {
  nummer: string
  /** „Nachname, Vorname" — leer, wenn die Datei keinen Namen nennt. */
  name: string
  /** Geburtsdatum (JJJJ-MM-TT), wenn die Datei es nennt. */
  geburtsdatum?: string
  /** Wie viele andere Personen denselben Namen tragen. */
  gleichnamige: number
  grund: Suchgrund
  /** Bei `nur-vorgeschichte`: die Quartale mit Schein, jüngstes zuerst. */
  quartale: Quartal[]
  /** Wie viele Vorschläge verborgen sind (`alles-erledigt`, `ausserhalb-datum`). */
  verborgen: number
}

export const SUCHGRUND_TEXT: Record<Suchgrund, string> = {
  'ohne-vorschlag': 'Geprüft — keine Vorschläge',
  'nur-vorgeschichte': 'Kein Schein im geprüften Quartal',
  'alles-erledigt': 'Alle Vorschläge erledigt',
  'ausserhalb-datum': 'Vorschläge außerhalb des Datumsfilters',
  'nicht-geprueft': 'Schein nicht geprüft (Notfalldienst, Vertretung oder belegärztlich)',
}

/** Ab so vielen Zeichen sucht die Auskunft — darunter träfe sie die halbe Kartei. */
export const SUCHE_AB = 2

export function suchePersonen({
  bestand,
  pruefquartal,
  suche,
  hinweise,
  istErledigt,
  erledigteSichtbar,
  von,
  bis,
}: {
  bestand: Gesamtbestand
  pruefquartal: Quartal
  suche: string
  hinweise: readonly Hinweis[]
  istErledigt: (hinweis: Hinweis) => boolean
  erledigteSichtbar: boolean
  von: string
  bis: string
}): Suchperson[] {
  const gesucht = suche.trim().toLowerCase()
  if (gesucht.length < SUCHE_AB) return []

  // Alle Personen der geladenen Dateien: mit Namen — und solche, die nur über einen Schein bekannt sind.
  const nummern = new Set<string>(bestand.namen.keys())
  for (const q of bestand.quartale) for (const fall of bestand.faelleIm(q)) nummern.add(fall.patientennummer)

  const jePerson = new Map<string, Hinweis[]>()
  for (const h of hinweise) if (h.patientennummer) jePerson.set(h.patientennummer, [...(jePerson.get(h.patientennummer) ?? []), h])

  const jeName = zaehleNamen(bestand.namen)
  const treffer: Suchperson[] = []
  for (const nummer of nummern) {
    const n = bestand.namen.get(nummer)
    const name = namenstext(n)
    if (!trifftPerson(nummer, n, gesucht)) continue

    const eigene = jePerson.get(nummer) ?? []
    // Steht die Person mit einem sichtbaren Vorschlag in der Liste, braucht es keine Auskunft.
    const sichtbar = eigene.filter((h) => (erledigteSichtbar || !istErledigt(h)) && imZeitraum(h, von, bis))
    if (sichtbar.length > 0) continue

    const geburtsdatum = n?.geburtsdatum ?? geburtAusFaellen(bestand, nummer)
    const leer = { nummer, name, ...(geburtsdatum ? { geburtsdatum } : {}), gleichnamige: Math.max(0, (jeName.get(namensschluessel(n)) ?? 1) - 1), quartale: [] as Quartal[], verborgen: 0 }
    if (eigene.length > 0) {
      const imDatum = eigene.filter((h) => imZeitraum(h, von, bis))
      // Der Datumsfilter geht vor: Erst wenn er Vorschläge durchließe, liegt es an den Haken.
      treffer.push(imDatum.length === 0 ? { ...leer, grund: 'ausserhalb-datum', verborgen: eigene.length } : { ...leer, grund: 'alles-erledigt', verborgen: imDatum.length })
    } else if (bestand.fall(nummer, pruefquartal)) {
      treffer.push({ ...leer, grund: 'ohne-vorschlag' })
    } else {
      const quartale = bestand.quartale.filter((q) => bestand.fall(nummer, q)).sort().reverse()
      treffer.push(quartale.length > 0 ? { ...leer, grund: 'nur-vorgeschichte', quartale } : { ...leer, grund: 'nicht-geprueft' })
    }
  }
  return treffer.sort(vergleichePersonen)
}

/** Geburtsdatum aus den Scheinen, falls die Namenszeile keines trägt. */
function geburtAusFaellen(bestand: Pick<Gesamtbestand, 'quartale' | 'fall'>, nummer: string): string | undefined {
  for (const q of [...bestand.quartale].sort().reverse()) {
    const g = bestand.fall(nummer, q)?.geburtsdatum
    if (g) return g
  }
  return undefined
}

export interface Personentreffer {
  nummer: string
  /** „Nachname, Vorname" — leer, wenn die Datei keinen Namen nennt. */
  name: string
  /** Geburtsdatum (JJJJ-MM-TT), wenn die Datei es nennt. */
  geburtsdatum?: string
  /** Wie viele andere Personen der Dateien denselben Namen tragen. */
  gleichnamige: number
  /** Hat die Person einen Schein im gefragten Quartal? */
  imQuartal: boolean
}

/**
 * Personen der geladenen Dateien nach Name, Patientennummer oder
 * Geburtsdatum — für die Wahl in der Zifferneingabe. Wer im gefragten Quartal
 * einen Schein hat, steht vorn; dann nach Name und Geburtsdatum.
 *
 * Gleichnamige werden nie abgeschnitten: Steht eine Person mit ihrem Namen in
 * der Liste, stehen alle anderen gleichen Namens auch darin — sonst wählte man
 * womöglich die falsche, weil die richtige fehlt.
 */
export function findePersonen(bestand: Pick<Gesamtbestand, 'namen' | 'quartale' | 'faelleIm' | 'fall'>, suche: string, quartal: Quartal | null, hoechstens = 8): Personentreffer[] {
  const gesucht = suche.trim().toLowerCase()
  if (gesucht.length < SUCHE_AB) return []
  const nummern = new Set<string>(bestand.namen.keys())
  for (const q of bestand.quartale) for (const fall of bestand.faelleIm(q)) nummern.add(fall.patientennummer)
  const jeName = zaehleNamen(bestand.namen)
  const treffer: (Personentreffer & { schluessel: string })[] = []
  for (const nummer of nummern) {
    const n = bestand.namen.get(nummer)
    if (!trifftPerson(nummer, n, gesucht)) continue
    const geburtsdatum = n?.geburtsdatum ?? geburtAusFaellen(bestand, nummer)
    const schluessel = namensschluessel(n)
    treffer.push({
      nummer,
      name: namenstext(n),
      ...(geburtsdatum ? { geburtsdatum } : {}),
      gleichnamige: schluessel ? Math.max(0, (jeName.get(schluessel) ?? 1) - 1) : 0,
      imQuartal: quartal !== null && bestand.fall(nummer, quartal) !== undefined,
      schluessel,
    })
  }
  treffer.sort((a, b) => Number(b.imQuartal) - Number(a.imQuartal) || vergleichePersonen(a, b))
  const gezeigt = treffer.slice(0, hoechstens)
  const namenGezeigt = new Set(gezeigt.map((t) => t.schluessel).filter(Boolean))
  const nachgeholt = treffer.slice(hoechstens).filter((t) => namenGezeigt.has(t.schluessel))
  return [...gezeigt, ...nachgeholt]
    .sort((a, b) => Number(b.imQuartal) - Number(a.imQuartal) || vergleichePersonen(a, b))
    .map(({ schluessel: _s, ...t }) => t)
}
