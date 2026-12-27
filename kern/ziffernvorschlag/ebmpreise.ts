import { EBM_PREISE } from './ebmpreise.daten'
import { ueberlagert } from './ebmvorfassung'
import { regionalziffer } from './regional'

/**
 * Die Preise des EBM in Euro — wie sie in der Gesamtfassung bei der Ziffer
 * stehen: Punktzahl mal bundeseinheitlichem Orientierungswert.
 *
 * ── Was die Zahl NICHT ist ──────────────────────────────────────────────────
 * Nicht die Auszahlung. Was die KV Westfalen-Lippe tatsächlich vergütet,
 * hängt am regionalen Punktwert, an Budgets und Mengenbegrenzungen (das
 * Gespräch 03230 etwa ist kontingentiert), an Abstaffelungen und Zuschlägen.
 * Die Seite nennt die Zahl deshalb „laut EBM" — als Größenordnung zur Ziffer,
 * nicht als Honorar.
 *
 * Die Versichertenpauschale hat fünf Preise nach Alter (03001 bis 03005) und
 * keinen für die Ziffer ohne Altersklasse. Nur auf dem Server einbinden.
 */

const PREISE: ReadonlyMap<string, number> = new Map(EBM_PREISE)

export const PREISE_ANZAHL = PREISE.size

/** Für ein altes Quartal: dazu die Preise der seither gestrichenen Ziffern, wie sie zuletzt im EBM standen. */
const preiseIm = ueberlagert(
  PREISE,
  (v) => v.preise,
  (v) => v.neu
)

/**
 * Der Preis einer Ziffer in Cent — `null` für alles, was der EBM nicht oder ohne Preis führt.
 * Mit `quartal` auch für Ziffern, die es damals noch gab. Für die übrigen bleibt es der Preis der
 * aktuellen Fassung (mit dem Orientierungswert ihres Jahres) — die Zahl ist eine Größenordnung.
 */
export function ebmPreisCent(gop: string, quartal?: string | null): number | null {
  // Regionale Ziffern (Impfungen der KVWL) tragen ihre Vergütung selbst.
  return preiseIm(quartal).get(gop.slice(0, 5)) ?? regionalziffer(gop)?.preisCent ?? null
}
