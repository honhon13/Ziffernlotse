import type { NextApiRequest, NextApiResponse } from 'next'
import { ladeBild, ladeTeile, ladeVideo } from '@/lib/admin/medien'
import { TEILGROESSE, leseBereich, leseMedienpfad } from '@/lib/video'

/**
 * Das Erklärvideo der Website und sein Vorschaubild, aus der Datenbank.
 *
 *   /api/medien/erklaervideo-<nr>.mp4   Video, mit Range-Anfragen
 *   /api/medien/erklaervideo-<nr>.jpg   Vorschaubild
 *
 * Bewusst eine API-Route des „pages“-Routers und keine Route im app-Ordner:
 * Dort entfernt Next den Kopf Content-Length. Safari (iPhone, Mac) fragt ein
 * Video in Stücken ab (zuerst `Range: bytes=0-1`) und braucht dabei genaue
 * Längen — hier schreiben wir die Antwort selbst.
 *
 * Jeder Upload bekommt eine neue Nummer; darum dürfen Browser beides ein Jahr merken.
 */
export const config = { api: { responseLimit: false, bodyParser: false } }

const MERKEN = 'public, max-age=31536000, immutable'

export default async function medien(anfrage: NextApiRequest, antwort: NextApiResponse) {
  if (anfrage.method !== 'GET' && anfrage.method !== 'HEAD') {
    antwort.setHeader('Allow', 'GET, HEAD')
    return antwort.status(405).end()
  }
  const nurKopf = anfrage.method === 'HEAD'
  const pfad = leseMedienpfad(String(anfrage.query.datei ?? ''))
  if (!pfad) return antwort.status(404).end('Nicht gefunden.')

  if (pfad.teil === 'bild') {
    const b = await ladeBild(pfad.id)
    if (!b) return antwort.status(404).end('Nicht gefunden.')
    antwort.writeHead(200, { 'Content-Type': b.typ, 'Content-Length': b.bild.length, 'Cache-Control': MERKEN })
    return antwort.end(nurKopf ? undefined : Buffer.from(b.bild))
  }

  const v = await ladeVideo(pfad.id)
  if (!v || v.status !== 'aktiv' || v.groesse <= 0) return antwort.status(404).end('Nicht gefunden.')
  const groesse = v.groesse
  const etag = `"ev-${v.id}-${groesse}"`
  const kopf: Record<string, string | number> = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': MERKEN, ETag: etag }

  // If-Range: passt das Merkmal nicht, gibt es die ganze Datei.
  const ifRange = anfrage.headers['if-range']
  const bereich = ifRange && ifRange !== etag ? null : leseBereich(anfrage.headers.range ?? null, groesse)
  if (bereich === 'ungueltig') {
    antwort.writeHead(416, { ...kopf, 'Content-Range': `bytes */${groesse}` })
    return antwort.end()
  }
  if (!bereich && anfrage.headers['if-none-match'] === etag) {
    antwort.writeHead(304, kopf)
    return antwort.end()
  }

  const von = bereich ? bereich.von : 0
  const bis = bereich ? bereich.bis : groesse - 1
  antwort.writeHead(bereich ? 206 : 200, { ...kopf, 'Content-Length': bis - von + 1, ...(bereich ? { 'Content-Range': `bytes ${von}-${bis}/${groesse}` } : {}) })
  if (nurKopf) return antwort.end()

  // Stück für Stück aus der Datenbank, im Takt des Browsers — so liegt nie das ganze Video im Speicher.
  let abgebrochen = false
  anfrage.on('close', () => (abgebrochen = true))
  const letztes = Math.floor(bis / TEILGROESSE)
  for (let nr = Math.floor(von / TEILGROESSE); nr <= letztes && !abgebrochen; nr++) {
    const [teil] = await ladeTeile(v.id, nr, nr)
    if (!teil) {
      console.error(`[medien] Stück ${nr} von Video ${v.id} fehlt`)
      return antwort.destroy()
    }
    const start = Math.max(0, von - nr * TEILGROESSE)
    const ende = Math.min(teil.daten.length, bis - nr * TEILGROESSE + 1)
    const weiter = antwort.write(Buffer.from(teil.daten.buffer, teil.daten.byteOffset + start, ende - start))
    if (!weiter && !abgebrochen) await new Promise((r) => antwort.once('drain', r).once('close', r))
  }
  antwort.end()
}
