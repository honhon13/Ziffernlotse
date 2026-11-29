import { NextResponse } from 'next/server'
import { downloadadresse, istPlattform } from '@/lib/programmstand'

/**
 * Leitet zur Datei des Programms weiter — offen und ohne Ausweis: Das Programm
 * ist ohne Lizenz 30 Tage nutzbar, und es enthält keine Daten.
 *
 *   /api/programm/laden/windows              die Datei, mit der sich das Programm selbst aktualisiert
 *   /api/programm/laden/mac?art=einrichtung  die Datei zum ersten Einrichten (Website)
 *
 * Die Datei selbst läuft nicht durch den Dienst: GitHub liefert sie über eine
 * kurzlebige Adresse aus.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(anfrage: Request, { params }: { params: Promise<{ plattform: string }> }): Promise<Response> {
  const { plattform } = await params
  if (!istPlattform(plattform)) return NextResponse.json({ fehler: 'Diese Fassung gibt es nicht.' }, { status: 404 })

  const art = new URL(anfrage.url).searchParams.get('art') === 'einrichtung' ? 'einrichtung' : 'aktualisierung'
  const ziel = await downloadadresse(plattform, art)
  if (!ziel) return NextResponse.json({ fehler: 'Die Datei steht gerade nicht bereit.' }, { status: 503 })
  return NextResponse.redirect(ziel, { status: 302, headers: { 'Cache-Control': 'no-store' } })
}
