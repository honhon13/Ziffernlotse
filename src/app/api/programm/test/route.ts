import { NextResponse } from 'next/server'
import { darfAnfragen } from '@kern/ziffernvorschlag/begrenzung'
import { datenbankEingerichtet } from '@/lib/admin/db'
import { leseTestanmeldung, loescheAlteTests, meldeTestAn } from '@/lib/admin/erfassung'

/**
 * Das Formular „Testversion laden" auf der Website: Praxis und E-Mail
 * eintragen, dann geht es zur Datei (`/api/programm/laden/…`).
 *
 * Ohne Datenbank oder bei einem Fehler dort geht der Download trotzdem durch
 * — niemand soll am Laden scheitern. Ein verstecktes Feld („webseite") fängt
 * einfache Bots ab; je Absender höchstens 20 Anmeldungen in 10 Minuten.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const zurueck = (anfrage: Request, fehler: string) => NextResponse.redirect(new URL(`/?testfehler=${encodeURIComponent(fehler)}#laden`, anfrage.url), 303)

export async function POST(anfrage: Request): Promise<Response> {
  let f: FormData
  try {
    f = await anfrage.formData()
  } catch {
    return zurueck(anfrage, 'Das Formular ließ sich nicht lesen.')
  }
  const angaben = leseTestanmeldung(f)
  if (typeof angaben === 'string') return zurueck(anfrage, angaben)
  const ziel = new URL(`/api/programm/laden/${angaben.plattform}?art=einrichtung`, anfrage.url)

  const absender = anfrage.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unbekannt'
  const bot = String(f.get('webseite') ?? '') !== ''
  if (!bot && darfAnfragen(`test:${absender}`) && datenbankEingerichtet()) {
    try {
      await meldeTestAn(angaben)
      if (Math.random() < 0.05) await loescheAlteTests()
    } catch (fehler) {
      console.error(`[test] Anmeldung nicht gespeichert: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    }
  }
  return NextResponse.redirect(ziel, 303)
}
