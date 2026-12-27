import { EBM_ERSTELLT, EBM_STAND, EBM_ZEILEN } from './ebmzeiten.daten'
import { abgeloestVor, ueberlagert, vorfassungenFuer, type Zeitzeile } from './ebmvorfassung'
import { regionalziffer } from './regional'
import type { Eignung } from './zeitprofil'

/**
 * Die Prüfzeiten des EBM — fest hinterlegt aus dem Anhang 3.
 *
 * ── Warum fest ──────────────────────────────────────────────────────────────
 * Die Prüfzeit einer Ziffer ist keine Einschätzung, sondern steht im EBM. Sie
 * von einer KI aus einer Webseite lesen zu lassen und dann von Hand zu
 * bestätigen, war ein Umweg mit Fehlerquelle (die 03360 kam dabei schon mit
 * falscher Zeit und falschem Profil zurück). Jetzt gilt für jede Ziffer des
 * EBM die Zeile des Anhangs 3 — nicht änderbar, nicht überschreibbar.
 *
 * Die Praxis hinterlegt nur noch, was der EBM nicht kennt: regionale Ziffern,
 * Kennzeichnungen, Sachkosten.
 *
 * ── Die Tabelle altert ──────────────────────────────────────────────────────
 * Der EBM ändert sich quartalsweise. `EBM_STAND` sagt, aus welcher Fassung
 * die Daten stammen; die Seite zeigt ihn an. Neu erzeugt wird die Datei mit
 * `werkzeuge/ebm-pruefzeiten.ts` (docs/ziffernvorschlag.md).
 *
 * ── Ein altes Quartal ───────────────────────────────────────────────────────
 * Wer ein Quartal nennt, bekommt die Zeile der Fassung, die damals galt
 * (`ebmvorfassung.ts`): Die zum 1. Januar 2027 gestrichene 01480 hat im
 * Quartal 4/2026 weiter ihre fünf Minuten. Ohne Quartal gilt die aktuelle
 * Fassung.
 *
 * Nur auf dem Server und in Tests einbinden: Die Tabelle hat rund 2.200
 * Zeilen und gehört nicht in das Bündel des Browsers.
 */

export { EBM_ERSTELLT, EBM_STAND }

export interface EbmZeit {
  bezeichnung: string
  pruefzeitMinuten: number
  eignung: Eignung
  /** Keine Ziffer des EBM, sondern eine regionale des Bezirks (Impfungen) — ohne Prüfzeit. */
  regional?: true
}

const EIGNUNG: Record<'T' | 'Q' | 'K', Eignung> = { T: 'TAG_UND_QUARTAL', Q: 'NUR_QUARTAL', K: 'KEINE' }

const alsZeit = ([gop, bezeichnung, pruefzeitMinuten, eignung]: Zeitzeile): [string, EbmZeit] => [gop, { bezeichnung, pruefzeitMinuten, eignung: EIGNUNG[eignung] }]
const TABELLE: ReadonlyMap<string, EbmZeit> = new Map(EBM_ZEILEN.map(alsZeit))
/** Die Tabelle, wie sie in einem Quartal galt. */
const tabelleIm = ueberlagert(
  TABELLE,
  (v) => v.zeiten.map(alsZeit),
  (v) => v.neu
)

/** Die Fassung, nach der ein Quartal beurteilt wird: „4/2026" für alles bis dahin, sonst die aktuelle. */
export function ebmStandFuer(quartal?: string | null): string {
  return vorfassungenFuer(quartal).at(-1)?.stand ?? EBM_STAND
}

/**
 * Eine Ziffer, die der EBM im Quartal nicht mehr führt, aber früher geführt
 * hat: mit der letzten Fassung, in der sie stand. `undefined` für alles, was
 * es im Quartal gibt oder nie gab. Ohne Quartal: gemessen an der aktuellen Fassung.
 */
export function gestrichen(gop: string, quartal?: string | null): { letzterStand: string; bis: string; bezeichnung: string } | undefined {
  const ziffer = gop.slice(0, 5)
  if (tabelleIm(quartal).has(ziffer)) return undefined
  for (const v of abgeloestVor(quartal)) {
    const zeile = v.zeiten.find((z) => z[0] === ziffer)
    if (zeile) return { letzterStand: v.stand, bis: v.bis, bezeichnung: zeile[1] }
  }
  return undefined
}

export const EBM_ANZAHL = TABELLE.size

/**
 * Kapitel ohne Zeilen im Anhang 3, weil sie keine ärztliche Zeit enthalten:
 * Anmerkung 1 des Anhangs nennt das Labor (Kapitel 32) und Kostenerstattungen;
 * die Kostenpauschalen stehen im Kapitel 40.
 */
const OHNE_ZEIT: Record<string, string> = { '32': 'Laborleistung (Kapitel 32)', '40': 'Kostenpauschale (Kapitel 40)' }

/**
 * Steht die Zeit dieser Ziffer durch den EBM fest? Das gilt auch für die
 * Versichertenpauschale ohne Altersklasse: Sie hat keine eigene Zeit, aber
 * die Praxis darf ihr auch keine geben — ein Einheitswert für alle Alter wäre
 * bei jedem Fall falsch.
 */
export function istEbmZiffer(gop: string, quartal?: string | null): boolean {
  const ziffer = gop.slice(0, 5)
  return ebmZeit(ziffer, undefined, quartal) !== undefined || ebmZeit(`${ziffer.slice(0, 4)}1`, undefined, quartal) !== undefined && ziffer.endsWith('000')
}

/** Die Zeile des Anhangs 3 — `undefined` für alles, was der EBM nicht führt. Mit `quartal`: nach der Fassung, die damals galt. */
export function ebmZeit(gop: string, region?: string, quartal?: string | null): EbmZeit | undefined {
  const ziffer = gop.slice(0, 5)
  const zeile = tabelleIm(quartal).get(ziffer)
  if (zeile) return zeile
  // Impfziffern des Bezirks: nicht im EBM und deshalb ohne Prüfzeit — aber
  // bekannt, damit sie nicht als „fehlende Ziffer“ in jeder Summe auffallen.
  const regional = regionalziffer(gop, region)
  if (regional) return { bezeichnung: regional.bezeichnung, pruefzeitMinuten: 0, eignung: 'KEINE', regional: true }
  const kapitel = OHNE_ZEIT[ziffer.slice(0, 2)]
  return kapitel && /^\d{5}$/.test(ziffer) ? { bezeichnung: kapitel, pruefzeitMinuten: 0, eignung: 'KEINE' } : undefined
}
