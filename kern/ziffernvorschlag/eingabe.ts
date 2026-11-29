/**
 * Was der Ziffernvorschlag als Eingabe annimmt — und was er abweist.
 *
 * ── Warum hier ein Riegel sitzt ─────────────────────────────────────────────
 * Der Text geht an die Claude-API von Anthropic, also an einen Dienst
 * außerhalb der Praxis. Für die Frage „welche Ziffer passt?" braucht es die
 * Leistung, das Alter und den Anlass — nie den Namen, das Geburtsdatum oder
 * die Versichertennummer. Der Riegel fängt ab, was sich sicher erkennen
 * lässt. Einen Namen ohne Anrede erkennt er nicht; deshalb steht der Hinweis
 * zusätzlich über dem Eingabefeld (docs/ziffernvorschlag.md).
 *
 * Geprüft wird zweimal mit derselben Funktion: im Browser, damit die Meldung
 * sofort kommt, und auf dem Server, weil nur der zählt.
 *
 * Diese Datei rechnet nur — sie läuft im Browser wie auf dem Server.
 */

export const MAX_ZEICHEN = 2000
/** So viele Beiträge eines Gesprächs gehen höchstens mit — die jüngsten. */
export const MAX_BEITRAEGE = 12
const MAX_ZEICHEN_GESAMT = 24_000

export type Rolle = 'nutzer' | 'assistent'
export interface Beitrag {
  rolle: Rolle
  text: string
}

export type Pruefung = { ok: true } | { ok: false; meldung: string }

const MUSTER: readonly { muster: RegExp; meldung: string }[] = [
  {
    // Krankenversichertennummer: ein Buchstabe, neun Ziffern.
    muster: /\b[A-Z]\d{9}\b/,
    meldung: 'Die Eingabe enthält eine Versichertennummer. Bitte entfernen — für den Vorschlag wird sie nicht gebraucht.',
  },
  {
    // Anrede mit Nachnamen: „Frau Müller", „Hr. Dr. Schmidt". „Frau, 54 Jahre" bleibt erlaubt.
    muster: /\b(?:Herrn?|Frau|Hr\.|Fr\.)\s+(?:(?:Dr|Prof)\.\s+)*[A-ZÄÖÜ][a-zäöüß]{2,}/,
    meldung: 'Die Eingabe enthält offenbar einen Namen. Bitte ohne Namen beschreiben, zum Beispiel „Patientin, 54 Jahre".',
  },
  {
    muster: /[\w.+-]+@[\w-]+\.[\w.-]+/,
    meldung: 'Die Eingabe enthält eine E-Mail-Adresse. Bitte entfernen.',
  },
  {
    // Lange Ziffernfolgen: Telefonnummern, Patienten- und Fallnummern. GOPs haben fünf Stellen.
    muster: /\d{8,}/,
    meldung: 'Die Eingabe enthält eine lange Nummer (Telefon, Patienten- oder Fallnummer?). Bitte entfernen.',
  },
]

/** Ein volles Datum mit einem Jahr, das als Geburtsjahr in Frage kommt. */
function enthaeltGeburtsdatum(text: string, heute: Date): boolean {
  for (const treffer of text.matchAll(/\b\d{1,2}\.\s?\d{1,2}\.\s?((?:19|20)\d{2})\b/g)) {
    // Daten des laufenden und des Vorjahres sind Behandlungsdaten oder
    // Stichtage des EBM — die identifizieren niemanden.
    if (Number(treffer[1]) < heute.getFullYear() - 1) return true
  }
  return false
}

export function pruefeEingabe(text: string, heute: Date = new Date()): Pruefung {
  const sauber = text.trim()
  if (sauber.length === 0) return { ok: false, meldung: 'Bitte die erbrachte Leistung kurz beschreiben.' }
  if (sauber.length > MAX_ZEICHEN) {
    return { ok: false, meldung: `Die Eingabe ist zu lang (höchstens ${MAX_ZEICHEN.toLocaleString('de-DE')} Zeichen).` }
  }
  for (const { muster, meldung } of MUSTER) if (muster.test(sauber)) return { ok: false, meldung }
  if (enthaeltGeburtsdatum(sauber, heute)) {
    return { ok: false, meldung: 'Die Eingabe enthält ein Geburtsdatum. Bitte nur das Alter angeben.' }
  }
  return { ok: true }
}

/**
 * Liest das Gespräch aus dem Anfragekörper. Unbekannte Felder fallen weg; was
 * nicht passt, wird abgewiesen und nicht zurechtgebogen.
 *
 * Geprüft wird jeder Beitrag der NUTZERIN — auch die älteren: Der Browser
 * schickt das ganze Gespräch jedes Mal neu, und eine geänderte Seite könnte
 * dort etwas einschmuggeln, das die erste Prüfung nie gesehen hat.
 */
export function leseVerlauf(roh: unknown, heute: Date = new Date()): { ok: true; verlauf: Beitrag[] } | { ok: false; meldung: string } {
  const liste = (roh as { verlauf?: unknown } | null)?.verlauf
  if (!Array.isArray(liste) || liste.length === 0) return { ok: false, meldung: 'Die Anfrage enthält kein Gespräch.' }

  const verlauf: Beitrag[] = []
  for (const eintrag of liste.slice(-MAX_BEITRAEGE)) {
    const { rolle, text } = (eintrag ?? {}) as { rolle?: unknown; text?: unknown }
    if ((rolle !== 'nutzer' && rolle !== 'assistent') || typeof text !== 'string' || text.trim() === '') {
      return { ok: false, meldung: 'Die Anfrage ist nicht lesbar.' }
    }
    if (rolle === 'nutzer') {
      const pruefung = pruefeEingabe(text, heute)
      if (!pruefung.ok) return pruefung
    }
    verlauf.push({ rolle, text: text.trim() })
  }
  // Nach dem Kürzen kann ein Beitrag des Assistenten vorn stehen — die API
  // verlangt, dass das Gespräch mit der Nutzerin beginnt.
  while (verlauf.length > 0 && verlauf[0].rolle !== 'nutzer') verlauf.shift()
  if (verlauf.length === 0 || verlauf[verlauf.length - 1].rolle !== 'nutzer') {
    return { ok: false, meldung: 'Die Anfrage ist nicht lesbar.' }
  }
  if (verlauf.reduce((summe, b) => summe + b.text.length, 0) > MAX_ZEICHEN_GESAMT) {
    return { ok: false, meldung: 'Das Gespräch ist zu lang geworden. Bitte ein neues beginnen.' }
  }
  return { ok: true, verlauf }
}
