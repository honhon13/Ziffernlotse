import { imZeitraum } from './leistungstage'
import type { Gesamtbestand } from './pruefung'
import type { Hinweis, Quartal } from './typen'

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

  const treffer: Suchperson[] = []
  for (const nummer of nummern) {
    const n = bestand.namen.get(nummer)
    const name = n ? [n.name, n.vorname].filter(Boolean).join(', ') : ''
    if (!nummer.toLowerCase().includes(gesucht) && !name.toLowerCase().includes(gesucht)) continue

    const eigene = jePerson.get(nummer) ?? []
    // Steht die Person mit einem sichtbaren Vorschlag in der Liste, braucht es keine Auskunft.
    const sichtbar = eigene.filter((h) => (erledigteSichtbar || !istErledigt(h)) && imZeitraum(h, von, bis))
    if (sichtbar.length > 0) continue

    const leer = { nummer, name, quartale: [] as Quartal[], verborgen: 0 }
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
  return treffer.sort((a, b) => (a.name || '~').localeCompare(b.name || '~', 'de') || a.nummer.localeCompare(b.nummer, 'de', { numeric: true }))
}

export interface Personentreffer {
  nummer: string
  /** „Nachname, Vorname" — leer, wenn die Datei keinen Namen nennt. */
  name: string
  /** Hat die Person einen Schein im gefragten Quartal? */
  imQuartal: boolean
}

/**
 * Personen der geladenen Dateien nach Name oder Patientennummer — für die
 * Wahl in der Zifferneingabe. Wer im gefragten Quartal einen Schein hat, steht
 * vorn; dann nach Name.
 */
export function findePersonen(bestand: Pick<Gesamtbestand, 'namen' | 'quartale' | 'faelleIm' | 'fall'>, suche: string, quartal: Quartal | null, hoechstens = 8): Personentreffer[] {
  const gesucht = suche.trim().toLowerCase()
  if (gesucht.length < SUCHE_AB) return []
  const nummern = new Set<string>(bestand.namen.keys())
  for (const q of bestand.quartale) for (const fall of bestand.faelleIm(q)) nummern.add(fall.patientennummer)
  const treffer: Personentreffer[] = []
  for (const nummer of nummern) {
    const n = bestand.namen.get(nummer)
    const name = n ? [n.name, n.vorname].filter(Boolean).join(', ') : ''
    if (!nummer.toLowerCase().includes(gesucht) && !name.toLowerCase().includes(gesucht)) continue
    treffer.push({ nummer, name, imQuartal: quartal !== null && bestand.fall(nummer, quartal) !== undefined })
  }
  return treffer
    .sort((a, b) => Number(b.imQuartal) - Number(a.imQuartal) || (a.name || '~').localeCompare(b.name || '~', 'de') || a.nummer.localeCompare(b.nummer))
    .slice(0, hoechstens)
}
