import { IMPFUNGEN_MINDESTENS, KRITERIEN } from './vorhaltepauschale'
import type { Kennzahlen, Quartal } from './typen'

/**
 * Hochrechnung der Vorhaltepauschale auf das Quartalsende.
 *
 * ── Wozu ────────────────────────────────────────────────────────────────────
 * Die Kriterien sind Anteile an den Behandlungsfällen, und die Fälle wachsen
 * bis zum letzten Tag. Ein Kriterium, das in Woche 5 erfüllt aussieht, fällt
 * wieder unter die Schwelle, wenn bis Woche 13 nur noch Fälle dazukommen und
 * keine Leistungen. Die Frage der Praxis ist deshalb nicht „bin ich heute
 * drüber", sondern: **Wie viele Leistungen brauche ich bis zum Quartalsende?**
 *
 * ── Die Annahme ─────────────────────────────────────────────────────────────
 * Die Fallzahl am Quartalsende wird nicht aus den bisherigen Wochen
 * hochgerechnet — Fälle kommen nicht gleichmäßig, die meisten Patienten
 * erscheinen früh im Quartal. Angenommen wird die Fallzahl eines früheren
 * Quartals (Vorquartal, sonst Vorjahr), mindestens aber die heutige. Das ist
 * eine Schätzung, und die Seite nennt sie beim Namen.
 *
 * „Sicher" heißt hier: Die schon abgerechneten Leistungen reichen auch bei
 * der angenommenen Fallzahl. Kommen deutlich mehr Fälle, reicht es nicht.
 */

export interface Kriteriumsaussicht {
  nummer: number
  titel: string
  anzahl: number
  /** Leistungen, die bei der angenommenen Fallzahl nötig sind. */
  noetig: number
  /** Was bis zum Quartalsende noch fehlt; 0 heißt sicher. */
  fehlt: number
}

export interface Hochrechnung {
  /** Die angenommene Fallzahl am Quartalsende. */
  faelle: number
  /** Woher sie stammt; `null`, wenn die heutige Zahl schon darüber liegt. */
  basis: Quartal | null
  kriterien: Kriteriumsaussicht[]
  /** Sicher erfüllte Kriterien, die beiden Angaben der Praxis eingerechnet. */
  sicher: number
  zuschlagSicher: '03041' | '03042' | null
  punkteSicher: number
  /**
   * Der kürzeste Weg zur nächsten Stufe: die Kriterien, bei denen am wenigsten
   * fehlt, so viele wie Kriterien fehlen. `null` auf der höchsten Stufe.
   */
  naechsteStufe: { zuschlag: '03041' | '03042'; punkte: number; weg: Kriteriumsaussicht[] } | null
  /** Impfungen, die bis zur Grenze des Abschlags fehlen. */
  impfungenFehlen: number
}

const stufe = (erfuellt: number): '03041' | '03042' | null => (erfuellt >= 8 ? '03042' : erfuellt >= 2 ? '03041' : null)
const punkte = (zuschlag: string | null) => (zuschlag === '03042' ? 30 : zuschlag === '03041' ? 10 : 0)

export function rechneHoch(
  k: Kennzahlen,
  quartal: Quartal,
  angaben: { zusammenarbeit: boolean; sprechzeiten: boolean },
  frueher: { quartal: Quartal; faelle: number } | null
): Hochrechnung | null {
  // Ohne früheres Quartal gäbe es nur die heutige Fallzahl — und das wäre
  // keine Hochrechnung, sondern der Stand, den die Seite ohnehin zeigt.
  if (!frueher || frueher.faelle <= 0) return null

  const faelle = Math.max(k.faelle, frueher.faelle)
  const kriterien = KRITERIEN.map((kriterium) => {
    const anzahl = k[kriterium.schluessel]
    // Derselbe Abzug wie in `bewerteVorhaltepauschale`: 0,07 × 100 ist in
    // Gleitkomma knapp über 7.
    const noetig = Math.max(1, Math.ceil(kriterium.schwelle(quartal) * faelle - 1e-9))
    return { nummer: kriterium.nummer, titel: kriterium.titel, anzahl, noetig, fehlt: Math.max(0, noetig - anzahl) }
  })

  const angegeben = (angaben.zusammenarbeit ? 1 : 0) + (angaben.sprechzeiten ? 1 : 0)
  const sicher = kriterien.filter((x) => x.fehlt === 0).length + angegeben
  const zuschlagSicher = stufe(sicher)

  const ziel = sicher >= 8 ? null : sicher >= 2 ? 8 : 2
  const offen = kriterien.filter((x) => x.fehlt > 0).sort((a, b) => a.fehlt - b.fehlt || a.nummer - b.nummer)
  // Es sind immer genug offene Kriterien da: acht zählbare, und was die
  // Praxis angegeben hat, verkürzt den Weg nur.
  const naechsteStufe =
    ziel === null ? null : { zuschlag: stufe(ziel)!, punkte: punkte(stufe(ziel)), weg: offen.slice(0, ziel - sicher) }

  return {
    faelle,
    basis: faelle === frueher.faelle ? frueher.quartal : null,
    kriterien,
    sicher,
    zuschlagSicher,
    punkteSicher: punkte(zuschlagSicher),
    naechsteStufe,
    impfungenFehlen: Math.max(0, IMPFUNGEN_MINDESTENS - k.impfungen),
  }
}

/** Verbleibende Wochen des Quartals, die laufende eingerechnet; mindestens 1. */
export function restwochen(woche: number): number {
  return Math.max(1, 13 - woche + 1)
}
