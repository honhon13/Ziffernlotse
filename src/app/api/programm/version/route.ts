import { NextResponse } from 'next/server'
import { ladeProgrammstand, type Plattform } from '@/lib/programmstand'

/**
 * Welche Fassung des Programms die aktuelle ist — das Programm fragt das beim
 * Start und zweimal am Tag.
 *
 * Offen und ohne Ausweis: Die Antwort enthält nichts als Versionsnummer,
 * Datum, EBM-Fassung und je Plattform Größe und Prüfsumme der Datei. Die
 * Anfrage trägt keine Daten — keine Kennung, keine Lizenz. Zehn Minuten
 * gemerkt, damit nicht jeder Start bei GitHub nachfragt.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const HALTBARKEIT = 10 * 60 * 1000
interface Antwort {
  version: string | null
  veroeffentlichtAm: string | null
  /** Je Plattform: Größe und SHA-256 der Datei, mit der sich das Programm selbst aktualisiert. */
  dateien: Partial<Record<Plattform, { bytes: number; sha256: string }>>
  /** Die EBM-Fassung dieser Version — ist sie neuer als die im Programm, holt es sich das Update beim Start von selbst. */
  ebm: { stand: string; erstellt: string } | null
}
let gemerkt: { bis: number; antwort: Antwort } | null = null

export async function GET(): Promise<Response> {
  if (!gemerkt || gemerkt.bis < Date.now()) {
    const auskunft = await ladeProgrammstand()
    gemerkt = {
      bis: Date.now() + HALTBARKEIT,
      antwort: auskunft.ok
        ? {
            version: auskunft.stand.version,
            veroeffentlichtAm: auskunft.stand.veroeffentlichtAm,
            dateien: Object.fromEntries(
              (Object.entries(auskunft.stand.aktualisierung) as [Plattform, { bytes: number; sha256: string }][]).map(([p, d]) => [p, { bytes: d.bytes, sha256: d.sha256 }])
            ),
            ebm: auskunft.stand.ebm,
          }
        : { version: null, veroeffentlichtAm: null, dateien: {}, ebm: null },
    }
  }
  return NextResponse.json(gemerkt.antwort, { headers: { 'Cache-Control': 'public, max-age=300' } })
}
