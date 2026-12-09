import type { Regionalziffer } from './regionaltypen'

/**
 * Bausteine für die Impfverzeichnisse der KV-Bezirke (`regional.<bezirk>.ts`).
 *
 * Die Buchstaben hinter einer Impfziffer sind bundesweit gleich (Schutzimpfungs-
 * Richtlinie): A/V erste Dosen, B/W letzte Dosis, R/X Auffrischung, Y erste
 * Dosis bei beruflicher oder Reiseindikation. Nummern und Vergütungen legt
 * jede KV in ihrer Impfvereinbarung selbst fest.
 */

export const REISE = 'berufliche bzw. Reiseindikation'

const DOSIS: Record<string, string> = {
  A: 'erste Dosen bzw. unvollständige Impfserie',
  B: 'letzte Dosis bzw. abgeschlossene Impfung',
  R: 'Auffrischung',
  V: 'erste Dosen bzw. unvollständige Impfserie',
  W: 'letzte Dosis bzw. abgeschlossene Impfung',
  X: 'Auffrischung',
  Y: 'erste Dosen bzw. unvollständige Impfserie',
}

/** [Nummer, Buchstaben („-" = ohne), Bezeichnung, Cent]. */
export type Impfgruppe = readonly [string, string, string, number | null]

/** Eine Zeile je Buchstabe — „89100", „ABR" → 89100A, 89100B, 89100R. */
export function entfalteImpfungen(gruppen: readonly Impfgruppe[]): Regionalziffer[] {
  return gruppen.flatMap(([nummer, buchstaben, titel, preisCent]) =>
    [...buchstaben].map((b) => {
      const buchstabe = b === '-' ? '' : b
      const stufe = DOSIS[buchstabe] ?? ''
      return {
        gop: `${nummer}${buchstabe}`,
        bezeichnung: `Impfung ${titel}${stufe ? ` — ${stufe}` : ''}`,
        preisCent,
        suchtext: `Impfung Schutzimpfung impfen ${titel} ${stufe}`,
      }
    })
  )
}

/** Was nicht dem Schema „Buchstabe = Dosis" folgt: [Ziffer, Bezeichnung, Cent]. */
export function einzelziffern(zeilen: readonly (readonly [string, string, number | null])[]): Regionalziffer[] {
  return zeilen.map(([gop, bezeichnung, preisCent]) => ({ gop, bezeichnung, preisCent, suchtext: `Impfung Schutzimpfung ${bezeichnung}` }))
}
