import { EBM_VORFASSUNGEN } from './ebmvorfassung.daten'

/**
 * Frühere Fassungen des EBM — damit ein altes Quartal nach dem EBM geprüft
 * wird, der damals galt.
 *
 * ── Warum es das gibt ───────────────────────────────────────────────────────
 * Im Januar prüft eine Praxis noch die Abrechnung des vierten Quartals, das
 * Programm hat aber schon den EBM des ersten Quartals geladen. Ziffern, die
 * zum Jahreswechsel gestrichen wurden, stehen in der alten Abrechnung zu
 * Recht — mit ihrer Prüfzeit, ihren Ausschlüssen und ihrer Höchstzahl.
 *
 * ── Wie es gespeichert ist ──────────────────────────────────────────────────
 * Hinterlegt ist immer die aktuelle Fassung als Ganzes. Zu jeder früheren
 * steht nur, was in ihr ANDERS war (`ebmvorfassung.daten.ts`, erzeugt von
 * `werkzeuge/ebm-vorfassung.ts` bei jedem Wechsel der Fassung): die Zeilen,
 * die seither entfallen oder geändert sind, und die Ziffern, die es damals
 * noch nicht gab. Für ein Quartal gelten alle Unterschiede der Fassungen ab
 * diesem Quartal, die ältere gewinnt. Quartale vor der ältesten hinterlegten
 * Fassung werden wie diese behandelt.
 */

export type Zeitzeile = readonly [gop: string, kurzlegende: string, minuten: number, eignung: 'T' | 'Q' | 'K']
/** Wie `Ebmregelzeile` (`kern/kvabrechnung/ebmregelleser.ts`). */
export type Regelzeile = readonly [gop: string, punkte: number | null, haeufigkeit: string, sitzung: string, tag: string, fall: string, krankheitsfall: string, zuschlagZu: string]

export interface EbmVorfassung {
  /** „4/2026" */
  stand: string
  /** Das letzte Quartal, in dem diese Fassung galt: `2026-4`. */
  bis: string
  /** Zeilen des Anhangs 3, die es in der nächsten Fassung nicht mehr oder anders gibt. */
  zeiten: readonly Zeitzeile[]
  /** Preise der seither entfallenen Ziffern, in Cent. */
  preise: readonly (readonly [string, number])[]
  /** Zeilen der Regeltabelle, die es in der nächsten Fassung nicht mehr oder anders gibt. */
  regeln: readonly Regelzeile[]
  /** Ziffern, die erst die nächste Fassung kennt. */
  neu: readonly string[]
  /** Ziffern, die erst in der nächsten Fassung eine Zeile der Regeltabelle haben. */
  ohneRegel: readonly string[]
}

/** Jüngste zuerst. */
const VORFASSUNGEN = [...EBM_VORFASSUNGEN].sort((a, b) => b.bis.localeCompare(a.bis))

/** Die Vorfassungen, deren Unterschiede für das Quartal gelten — jüngste zuerst. Ohne Quartal: keine, es gilt die aktuelle Fassung. */
export function vorfassungenFuer(quartal?: string | null): readonly EbmVorfassung[] {
  return quartal ? VORFASSUNGEN.filter((v) => quartal <= v.bis) : []
}

/** Die Vorfassungen, die für das Quartal schon Vergangenheit sind — jüngste zuerst. Ohne Quartal: alle. */
export function abgeloestVor(quartal?: string | null): readonly EbmVorfassung[] {
  return quartal ? VORFASSUNGEN.filter((v) => quartal > v.bis) : VORFASSUNGEN
}

/**
 * Macht aus der aktuellen Tabelle eine je Quartal: Die Unterschiede der
 * Vorfassungen werden von der jüngsten zur ältesten darübergelegt. Je Zahl der
 * geltenden Vorfassungen entsteht die Tabelle einmal.
 */
export function ueberlagert<V>(
  aktuell: ReadonlyMap<string, V>,
  zeilen: (v: EbmVorfassung) => readonly (readonly [string, V])[],
  entfaellt: (v: EbmVorfassung) => readonly string[]
): (quartal?: string | null) => ReadonlyMap<string, V> {
  const fertig = new Map<number, ReadonlyMap<string, V>>([[0, aktuell]])
  return (quartal) => {
    const gelten = vorfassungenFuer(quartal)
    let tabelle = fertig.get(gelten.length)
    if (!tabelle) {
      const neu = new Map(aktuell)
      for (const v of gelten) {
        for (const gop of entfaellt(v)) neu.delete(gop)
        for (const [gop, wert] of zeilen(v)) neu.set(gop, wert)
      }
      tabelle = neu
      fertig.set(gelten.length, tabelle)
    }
    return tabelle
  }
}
