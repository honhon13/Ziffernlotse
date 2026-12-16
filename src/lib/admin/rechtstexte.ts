import 'server-only'
import { RECHTSTEXT_MAX, saeubere, type RechtstextArt } from '@/lib/rechtstext'
import { datenbankEingerichtet, zeile, zeilen } from './db'

/**
 * Fassungen der Rechtstexte (Tabelle `rechtstexte`). Nichts wird
 * überschrieben: Jede Speicherung legt eine neue Fassung an. Die Website zeigt
 * die jüngste veröffentlichte; der Editor öffnet die jüngste überhaupt.
 */

export interface Fassung {
  id: number
  art: RechtstextArt
  inhalt: string
  veroeffentlicht: boolean
  von: string
  angelegt: Date
}

const SPALTEN = 'id, art, inhalt, veroeffentlicht, von, angelegt'

/** Für die Website: die veröffentlichte Fassung oder `null` (dann gilt der eingebaute Text). Fehler der Datenbank → `null`. */
export async function veroeffentlichteFassung(art: RechtstextArt): Promise<Fassung | null> {
  if (!datenbankEingerichtet()) return null
  try {
    return await zeile<Fassung>(`SELECT ${SPALTEN} FROM rechtstexte WHERE art = $1 AND veroeffentlicht ORDER BY id DESC LIMIT 1`, [art])
  } catch (fehler) {
    console.error(`[rechtstexte] ${art} nicht lesbar: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    return null
  }
}

export const juengsteFassung = (art: RechtstextArt) => zeile<Fassung>(`SELECT ${SPALTEN} FROM rechtstexte WHERE art = $1 ORDER BY id DESC LIMIT 1`, [art])

export const ladeFassung = (art: RechtstextArt, id: number) => zeile<Fassung>(`SELECT ${SPALTEN} FROM rechtstexte WHERE art = $1 AND id = $2`, [art, id])

/** Die letzten Fassungen, ohne Inhalt — für die Liste. */
export const ladeFassungen = (art: RechtstextArt, anzahl = 30) =>
  zeilen<Omit<Fassung, 'inhalt'> & { laenge: number }>(`SELECT id, art, veroeffentlicht, von, angelegt, length(inhalt)::int AS laenge FROM rechtstexte WHERE art = $1 ORDER BY id DESC LIMIT $2`, [art, anzahl])

/** Neue Fassung speichern. Gibt die Nummer zurück. */
export async function speichereFassung(art: RechtstextArt, rohInhalt: string, veroeffentlichen: boolean, von: string): Promise<number> {
  const inhalt = saeubere(rohInhalt)
  if (inhalt.length > RECHTSTEXT_MAX) throw new Error('Der Text ist zu lang.')
  const neu = await zeile<{ id: number }>('INSERT INTO rechtstexte (art, inhalt, veroeffentlicht, von) VALUES ($1, $2, $3, $4) RETURNING id', [art, inhalt, veroeffentlichen, von])
  return neu!.id
}

/** Eine ältere Fassung erneut veröffentlichen — als neue Fassung mit demselben Inhalt, damit der Verlauf stimmt. */
export async function veroeffentlicheErneut(art: RechtstextArt, id: number, von: string): Promise<number | null> {
  const alt = await ladeFassung(art, id)
  if (!alt) return null
  return speichereFassung(art, alt.inhalt, true, von)
}

/** Website zeigt wieder den eingebauten Text: keine Fassung gilt mehr als veröffentlicht. */
export async function nimmVeroeffentlichungZurueck(art: RechtstextArt): Promise<void> {
  await zeilen('UPDATE rechtstexte SET veroeffentlicht = false WHERE art = $1 AND veroeffentlicht', [art])
}
