/**
 * Welche Fassung des EBM die KBV gerade anbietet — und ob sie neuer ist als
 * die hinterlegte.
 *
 * Die KBV führt auf einer Seite die aktuelle Gesamtfassung als PDF, darunter
 * das Archiv. Die aktuelle liegt unter `…/ebm/2026-4-ebm.pdf`, die älteren
 * unter `…/ebm/archiv/…`. Aus dieser Adresse liest sich der Stand.
 *
 * Diese Datei rechnet nur und kennt kein Netz: Dieselbe Prüfung brauchen der
 * Knopf in den Einstellungen und das Skript, das die Fassung ersetzt
 * (`werkzeuge/ebm-aktualisieren.ts`).
 */

export const KBV_EBM_SEITE = 'https://www.kbv.de/praxis/abrechnung/ebm'
const KBV = 'https://www.kbv.de'
/** Die aktuelle Gesamtfassung — NICHT im Archiv. */
const AKTUELLES_PDF = /(?:https:\/\/www\.kbv\.de)?(\/documents\/praxis\/abrechnung\/ebm\/(\d{4})-([1-4])-ebm\.pdf)/g

export interface KbvFassung {
  /** „4/2026" — in der Schreibweise der Anwendung. */
  stand: string
  pdf: string
}

/** „4/2026" → 20264: So lassen sich Fassungen vergleichen. */
export function standAlsZahl(stand: string): number | null {
  const m = /^([1-4])\/(\d{4})$/.exec(stand)
  return m ? Number(m[2]) * 10 + Number(m[1]) : null
}

/** Ist `kandidat` eine spätere Fassung als `hinterlegt`? Unlesbares ist nie neuer. */
export function istNeuer(kandidat: string, hinterlegt: string): boolean {
  const a = standAlsZahl(kandidat)
  const b = standAlsZahl(hinterlegt)
  return a !== null && b !== null && a > b
}

/**
 * Liest die aktuelle Fassung aus dem Quelltext der KBV-Seite. Nennt die Seite
 * mehrere (das sollte sie nicht), gilt die späteste. `null`, wenn die Seite
 * anders aussieht als erwartet — dann wird nichts behauptet.
 */
export function leseKbvFassung(html: string): KbvFassung | null {
  let beste: KbvFassung | null = null
  for (const treffer of html.matchAll(AKTUELLES_PDF)) {
    const stand = `${treffer[3]}/${treffer[2]}`
    if (!beste || istNeuer(stand, beste.stand)) beste = { stand, pdf: `${KBV}${treffer[1]}` }
  }
  return beste
}
