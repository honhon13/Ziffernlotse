/**
 * Die Lizenz des Programms.
 *
 * ── Was eine Lizenz ist ─────────────────────────────────────────────────────
 * Ein kurzer Text, den der Anbieter ausstellt und unterschreibt
 * (`werkzeuge/lizenz.ts`): Lizenznummer, Praxis, gültig bis, enthaltene
 * Zusätze. Das Programm prüft die Unterschrift mit dem öffentlichen Schlüssel,
 * der in ihm steckt — OHNE Verbindung nach außen. Die Prüfung der Abrechnung
 * bleibt damit vollständig auf dem Rechner der Praxis; eine Praxis ohne
 * Internet kann genauso arbeiten.
 *
 *   ZL1-<Angaben, base64url>.<Unterschrift Ed25519, base64url>
 *
 * ── Verlängern ──────────────────────────────────────────────────────────────
 * Ein Abo läuft bis zu einem Datum. Wird es verlängert, bekommt die Praxis
 * einen neuen Schlüssel mit dem neuen Datum und trägt ihn ein.
 *
 * ── Zustände ────────────────────────────────────────────────────────────────
 *   test        ohne Lizenz, in den ersten TESTTAGE (7) Tagen: alles nutzbar, ohne KI
 *   testende    ohne Lizenz, danach: Prüfung und Zifferneingabe gesperrt
 *   aktiv       Lizenz gültig
 *   kulanz      Lizenz bis zu 14 Tage abgelaufen: nutzbar, mit Hinweis
 *   abgelaufen  danach: gesperrt
 * Gespeicherte Daten bleiben in jedem Zustand auf dem Rechner und lassen sich
 * löschen; gesperrt ist nur das Arbeiten damit.
 *
 * ── Grenzen ─────────────────────────────────────────────────────────────────
 * Das hält ehrliche Kunden ehrlich, mehr nicht: Wer die Datei mit dem ersten
 * Start löscht, beginnt den Testzeitraum neu, und ein Schlüssel lässt sich
 * weitergeben. Gegen Weitergabe hilft das Kundenkonto: Eine gesperrte Lizenz
 * endet beim nächsten Abgleich; die Prüfung selbst fragt bewusst nirgends nach.
 */

import { createPublicKey, sign, verify, type KeyObject } from 'node:crypto'
import { VORSATZ, leseAngaben, type Lizenz } from './lizenzstand'

export * from './lizenzstand'

const b64 = (daten: Buffer) => daten.toString('base64url')

/** Ein öffentlicher Schlüssel, wie er im Programm steht: die 32 Byte roh, base64. */
function oeffentlich(schluessel: string): KeyObject | null {
  try {
    const roh = Buffer.from(schluessel, 'base64')
    if (roh.length !== 32) return null
    // Ed25519 in der Hülle, die Node erwartet (SubjectPublicKeyInfo).
    return createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), roh]), format: 'der', type: 'spki' })
  } catch {
    return null
  }
}

/** Bringt einen eingefügten Schlüssel in Form: ohne Leerzeichen und Zeilenumbrüche. */
export const normalisiere = (eingabe: string): string => eingabe.replace(/\s+/g, '')

/**
 * Liest einen Lizenzschlüssel und prüft die Unterschrift gegen die
 * öffentlichen Schlüssel. `null`, wenn er nicht echt oder nicht lesbar ist.
 * Ob er noch GILT, sagt `bewerte`.
 */
export function pruefeSchluessel(eingabe: unknown, oeffentlicheSchluessel: readonly string[]): Lizenz | null {
  if (typeof eingabe !== 'string' || eingabe.length > 2000) return null
  const text = normalisiere(eingabe)
  if (!text.startsWith(VORSATZ)) return null
  const [angaben, unterschrift, ...rest] = text.slice(VORSATZ.length).split('.')
  if (!angaben || !unterschrift || rest.length > 0) return null
  try {
    const daten = Buffer.from(angaben, 'base64url')
    const signatur = Buffer.from(unterschrift, 'base64url')
    const echt = oeffentlicheSchluessel.some((s) => {
      const schluessel = oeffentlich(s)
      return schluessel !== null && verify(null, daten, schluessel, signatur)
    })
    return echt ? leseAngaben(JSON.parse(daten.toString('utf8'))) : null
  } catch {
    return null
  }
}

/** Stellt einen Lizenzschlüssel aus. Nur im Werkzeug des Anbieters — das Programm kennt keinen privaten Schlüssel. */
export function stelleAus(lizenz: Lizenz, privaterSchluessel: KeyObject): string {
  const gelesen = leseAngaben(lizenz)
  if (!gelesen) throw new Error('Die Angaben der Lizenz sind unvollständig.')
  const daten = Buffer.from(JSON.stringify(gelesen), 'utf8')
  return `${VORSATZ}${b64(daten)}.${b64(sign(null, daten, privaterSchluessel))}`
}
