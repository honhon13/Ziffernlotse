import { NextResponse } from 'next/server'
import { datenbankEingerichtet, db } from '@/lib/admin/db'

/**
 * Lebt der Dienst, und erreicht er seine Datenbank?
 *
 * Für den Container (HEALTHCHECK im Dockerfile) und das Ausrollen auf dem
 * Server (`deploy/ausrollen.sh`): Erst wenn hier 200 kommt, gilt eine neue
 * Fassung als angekommen — sonst geht es zurück zur vorigen. Die Antwort
 * nennt nur „ok" oder den Teil, der fehlt, nie eine Adresse oder einen Fehlertext.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  const kopf = { 'Cache-Control': 'no-store' }
  if (!datenbankEingerichtet()) return NextResponse.json({ ok: false, fehlt: 'datenbank' }, { status: 503, headers: kopf })
  try {
    const d = await db()
    await d.abfrage('select 1')
    return NextResponse.json({ ok: true }, { headers: kopf })
  } catch {
    return NextResponse.json({ ok: false, fehlt: 'datenbank' }, { status: 503, headers: kopf })
  }
}
