import { PUNKTE_MAXIMUM } from './ebm'
import { hinweisschluessel } from './pruefung'
import { istQuartal } from './quartal'
import { regel } from './regeln'
import type { Hinweis, Hinweisangaben } from './typen'

/**
 * Prüft, was der Browser als Hinweis meldet, bevor es gespeichert wird.
 *
 * ── Warum der Server dem Browser hier nicht traut ───────────────────────────
 * Die Prüfung der Abrechnung läuft im Browser — der Server sieht die .CON nie
 * und kann das Ergebnis nicht nachrechnen. Was er kann: dafür sorgen, dass in
 * die Datenbank nur gelangt, was ein Hinweis sein darf. Diese Datei ist der
 * Riegel, der das Datenschutzversprechen des Moduls technisch hält:
 *
 *   · Nur bekannte Regeln. Die Kategorie kommt aus dem Regelwerk des Servers,
 *     nicht aus der Meldung.
 *   · Statt der Patientennummer steht ein Pseudonym (`pseudonym.ts`). Weder
 *     eine Klarnummer noch ein Name kommt durch.
 *   · `angaben` enthält nur die bekannten Zählwerte. Ein Feld `diagnose`, das
 *     eine künftige Regel versehentlich mitschickt, wird hier verworfen und
 *     nicht gespeichert.
 *
 * Ohne Server- und Datenbankbezug, damit die Regeln oben prüfbar sind.
 */

/** Eine Patientennummer, wie sie in der .CON steht — sie wird nur umgerechnet, nie gespeichert. */
export const KLARNUMMER = /^[A-Za-z0-9][A-Za-z0-9._\-/]{0,23}$/

/** Das Pseudonym aus `pseudonym.ts`: `PS` und 16 Zeichen. NUR das darf in die Datenbank. */
const PSEUDONYM = /^PS[0-9A-HJKMNP-TV-Z]{16}$/

export function istPseudonym(wert: unknown): wert is string {
  return typeof wert === 'string' && PSEUDONYM.test(wert)
}
const GOP = /^\d{5}$/
const ZAHLEN = ['anzahl', 'tage', 'quartale', 'faelle', 'grenze'] as const

/** Höchstzahl der Hinweise je Meldung — hält eine Serveraktion unter 1 MB. */
export const HINWEISE_JE_MELDUNG = 400

/** Höchstzahl der Hinweise je Prüflauf. Darüber stimmt etwas mit der Datei nicht. */
export const HINWEISE_JE_LAUF = 20_000

function leseAngaben(roh: unknown): Hinweisangaben {
  if (typeof roh !== 'object' || roh === null) return {}
  const quelle = roh as Record<string, unknown>
  const angaben: Hinweisangaben = {}

  for (const feld of ZAHLEN) {
    const wert = quelle[feld]
    if (typeof wert === 'number' && Number.isInteger(wert) && wert >= 0 && wert <= 1_000_000) {
      angaben[feld] = wert
    }
  }
  if (istQuartal(quelle.bezug)) angaben.bezug = quelle.bezug
  if (typeof quelle.neben === 'string' && GOP.test(quelle.neben)) angaben.neben = quelle.neben
  return angaben
}

/**
 * Macht aus einer Meldung einen Hinweis — oder `null`, wenn sie keiner ist.
 *
 * Der Schlüssel wird neu gebildet und nicht übernommen: Er ist die Identität
 * des Hinweises über Läufe hinweg, und die legt der Server fest.
 */
export function leseHinweis(roh: unknown): Hinweis | null {
  if (typeof roh !== 'object' || roh === null) return null
  const quelle = roh as Record<string, unknown>

  const r = typeof quelle.regel === 'string' ? regel(quelle.regel) : undefined
  if (!r) return null
  if (!istQuartal(quelle.quartal)) return null
  if (typeof quelle.gop !== 'string' || !GOP.test(quelle.gop)) return null

  const punkte = quelle.punkte
  if (typeof punkte !== 'number' || !Number.isInteger(punkte) || punkte < 0 || punkte > PUNKTE_MAXIMUM) {
    return null
  }

  // Eine praxisweite Regel hat keine Patientennummer, jede andere braucht eine.
  const patientennummer = typeof quelle.patientennummer === 'string' ? quelle.patientennummer : ''
  const praxisweit = r.pruefe === undefined
  // Eine Klarnummer kommt hier nicht durch — der Browser rechnet vorher um.
  if (praxisweit ? patientennummer !== '' : !istPseudonym(patientennummer)) return null

  return {
    schluessel: hinweisschluessel(r.id, patientennummer, quelle.quartal, quelle.gop),
    regel: r.id,
    patientennummer,
    quartal: quelle.quartal,
    gop: quelle.gop,
    punkte,
    angaben: leseAngaben(quelle.angaben),
  }
}
