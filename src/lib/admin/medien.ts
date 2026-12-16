import 'server-only'
import { BILD_MAX, TEILGROESSE, VIDEO_MAX, bildtyp, istMp4 } from '@/lib/video'
import { datenbankEingerichtet, zeile, zeilen } from './db'

/**
 * Das Erklärvideo der Website, in der Datenbank (Tabellen `medien`,
 * `medien_teile`, siehe schema.ts).
 *
 * Ablauf beim Hochladen (Adminbereich → Erklärvideo):
 *   1. `speichereVideo` nimmt den Datenstrom an und legt ihn in Stücken zu
 *      1 MiB ab — Status 'hochladen', auf der Website noch unsichtbar.
 *   2. `setzeBild` hängt optional das Vorschaubild an (der Browser des Admins
 *      schneidet es aus dem Video).
 *   3. `schalteFrei` macht es zum aktiven Video und löscht das bisherige.
 */

export interface Video {
  id: number
  status: 'hochladen' | 'aktiv'
  dateiname: string
  typ: string
  groesse: number
  dauer: number | null
  breite: number | null
  hoehe: number | null
  hatBild: boolean
  von: string
  angelegt: Date
}

const SPALTEN = `id, status, dateiname, typ, groesse::float8 AS groesse, dauer, breite, hoehe, (bild IS NOT NULL) AS "hatBild", von, angelegt`
const ART = 'erklaervideo'

/** Für die Website: das aktive Video oder `null`. Fehler der Datenbank → `null` (dann fehlt der Abschnitt einfach). */
export async function aktivesVideo(): Promise<Video | null> {
  if (!datenbankEingerichtet()) return null
  try {
    return await zeile<Video>(`SELECT ${SPALTEN} FROM medien WHERE art = $1 AND status = 'aktiv' ORDER BY id DESC LIMIT 1`, [ART])
  } catch (fehler) {
    console.error(`[medien] Erklärvideo nicht lesbar: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    return null
  }
}

export const ladeVideo = (id: number) => zeile<Video>(`SELECT ${SPALTEN} FROM medien WHERE art = $1 AND id = $2`, [ART, id])

export class Ablehnung extends Error {}

export interface Angaben {
  dateiname: string
  dauer: number | null
  breite: number | null
  hoehe: number | null
  von: string
}

const zahl = (w: number | null, max: number) => (w !== null && Number.isFinite(w) && w > 0 && w < max ? w : null)

/** Nimmt ein Video als Datenstrom an. Gibt die Nummer zurück; wirft `Ablehnung` mit einer Meldung für den Admin. */
export async function speichereVideo(strom: ReadableStream<Uint8Array>, angaben: Angaben): Promise<number> {
  // Liegen gebliebene, abgebrochene Uploads aufräumen.
  await zeilen(`DELETE FROM medien WHERE art = $1 AND status = 'hochladen' AND angelegt < now() - interval '1 day'`, [ART])
  const neu = await zeile<{ id: number }>(
    'INSERT INTO medien (art, dateiname, dauer, breite, hoehe, von) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [ART, angaben.dateiname.slice(0, 200), zahl(angaben.dauer, 24 * 3600), zahl(angaben.breite, 10_000), zahl(angaben.hoehe, 10_000), angaben.von]
  )
  const id = neu!.id
  let puffer = new Uint8Array(TEILGROESSE)
  let fuellung = 0
  let nr = 0
  let gesamt = 0
  const leser = strom.getReader()
  const schreibe = async () => {
    if (nr === 0 && !istMp4(puffer.subarray(0, fuellung))) throw new Ablehnung('Das ist keine MP4-Datei. Bitte das Video als .mp4 (H.264) hochladen.')
    await zeilen('INSERT INTO medien_teile (medium_id, nr, daten) VALUES ($1, $2, $3)', [id, nr, puffer.slice(0, fuellung)])
    nr++
    fuellung = 0
  }
  try {
    for (;;) {
      const { done, value } = await leser.read()
      if (done) break
      gesamt += value.length
      if (gesamt > VIDEO_MAX) throw new Ablehnung(`Das Video ist zu groß (höchstens ${VIDEO_MAX / 1024 / 1024} MB).`)
      let rest = value
      while (rest.length) {
        const n = Math.min(rest.length, TEILGROESSE - fuellung)
        puffer.set(rest.subarray(0, n), fuellung)
        fuellung += n
        rest = rest.subarray(n)
        if (fuellung === TEILGROESSE) await schreibe()
      }
    }
    if (fuellung > 0) await schreibe()
    if (gesamt === 0) throw new Ablehnung('Die Datei ist leer.')
    await zeilen('UPDATE medien SET groesse = $2 WHERE id = $1', [id, gesamt])
    return id
  } catch (fehler) {
    await leser.cancel().catch(() => {})
    await zeilen('DELETE FROM medien WHERE id = $1', [id])
    throw fehler
  } finally {
    puffer = new Uint8Array(0)
  }
}

/** Vorschaubild setzen (JPEG, PNG oder WebP). */
export async function setzeBild(id: number, bild: Uint8Array): Promise<void> {
  if (bild.length > BILD_MAX) throw new Ablehnung(`Das Vorschaubild ist zu groß (höchstens ${BILD_MAX / 1024 / 1024} MB).`)
  const typ = bildtyp(bild)
  if (!typ) throw new Ablehnung('Das Vorschaubild muss ein JPEG-, PNG- oder WebP-Bild sein.')
  const z = await zeilen('UPDATE medien SET bild = $2, bild_typ = $3 WHERE art = $1 AND id = $4 RETURNING id', [ART, bild, typ, id])
  if (!z.length) throw new Ablehnung('Dieses Video gibt es nicht mehr.')
}

/** Macht das Video zum Video der Website; das bisherige wird gelöscht. */
export async function schalteFrei(id: number): Promise<void> {
  const v = await ladeVideo(id)
  if (!v || v.groesse <= 0) throw new Ablehnung('Dieses Video ist nicht vollständig hochgeladen.')
  await zeilen(`UPDATE medien SET status = 'aktiv' WHERE id = $1`, [id])
  await zeilen(`DELETE FROM medien WHERE art = $1 AND id <> $2 AND status = 'aktiv'`, [ART, id])
}

/** Das Video von der Website nehmen. */
export async function loescheVideo(): Promise<number> {
  return (await zeilen(`DELETE FROM medien WHERE art = $1 RETURNING id`, [ART])).length
}

/** Die Stücke `von`…`bis` (einschließlich) — für die Auslieferung. */
export const ladeTeile = (id: number, von: number, bis: number) =>
  zeilen<{ nr: number; daten: Uint8Array }>('SELECT nr, daten FROM medien_teile WHERE medium_id = $1 AND nr BETWEEN $2 AND $3 ORDER BY nr', [id, von, bis])

export async function ladeBild(id: number): Promise<{ bild: Uint8Array; typ: string } | null> {
  const z = await zeile<{ bild: Uint8Array | null; bild_typ: string | null }>(`SELECT bild, bild_typ FROM medien WHERE art = $1 AND id = $2 AND status = 'aktiv'`, [ART, id])
  return z?.bild && z.bild_typ ? { bild: z.bild, typ: z.bild_typ } : null
}
