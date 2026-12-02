import { NextResponse } from 'next/server'
import { pruefeSchluessel } from '@kern/produkt/lizenz'
import { LIZENZ_OEFFENTLICH } from '@kern/produkt/lizenzschluessel'
import { darfAnfragen } from '@kern/ziffernvorschlag/begrenzung'
import { datenbankEingerichtet } from '@/lib/admin/db'
import { erfasseMeldung, loescheAlteBilder } from '@/lib/admin/erfassung'
import { leseMeldung } from '@/lib/meldung'

/**
 * Fehlermeldungen und Wünsche aus dem Programm (Käfer unten rechts).
 *
 * ── Wer melden darf ─────────────────────────────────────────────────────────
 * Jede Praxis, auch im Test ohne Lizenz. Ist ein Lizenzschlüssel eingetragen,
 * schickt das Programm ihn als Ausweis mit; ist er echt, steht die Meldung im
 * Adminbereich bei Lizenz und Praxis. Gebremst wird je Absender.
 *
 * ── Was ankommt ─────────────────────────────────────────────────────────────
 * Beschreibung, Art (Fehler/Wunsch), auf Wunsch ein Bildschirmfoto des
 * Programmfensters, eine E-Mail für Rückfragen und Angaben zur Umgebung
 * (`src/lib/meldung.ts`). Gespeichert wird es in der Datenbank des
 * Adminbereichs. Nichts davon landet in den Serverprotokollen.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(anfrage: Request): Promise<Response> {
  if (!datenbankEingerichtet()) return NextResponse.json({ fehler: 'Meldungen nimmt der Dienst noch nicht an. Bitte schreiben Sie uns eine E-Mail.' }, { status: 503 })

  const absender = anfrage.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unbekannt'
  if (!darfAnfragen(`meldung:${absender}`)) return NextResponse.json({ fehler: 'Sehr viele Meldungen in kurzer Zeit. Bitte ein paar Minuten warten.' }, { status: 429 })

  const laenge = Number(anfrage.headers.get('content-length') ?? 0)
  if (laenge > 4_000_000) return NextResponse.json({ fehler: 'Die Meldung ist zu groß. Bitte ohne Bild oder mit kleinerem Bild senden.' }, { status: 413 })

  let koerper: unknown
  try {
    koerper = await anfrage.json()
  } catch {
    return NextResponse.json({ fehler: 'Die Meldung ist nicht lesbar.' }, { status: 400 })
  }
  const gelesen = leseMeldung(koerper)
  if (!gelesen.ok) return NextResponse.json({ fehler: gelesen.meldung }, { status: 422 })

  // Ein echter Schlüssel ordnet die Meldung der Lizenz zu — ob er noch gilt, spielt hier keine Rolle.
  const schluessel = /^Bearer\s+(\S{20,2000})$/.exec(anfrage.headers.get('authorization') ?? '')?.[1]
  const lizenz = schluessel ? pruefeSchluessel(schluessel, LIZENZ_OEFFENTLICH) : null

  try {
    const nr = await erfasseMeldung(gelesen.meldung, lizenz ? { nr: lizenz.nr, praxis: lizenz.kunde } : null)
    if (Math.random() < 0.1) await loescheAlteBilder().catch(() => 0)
    return NextResponse.json({ ok: true, nr }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ fehler: 'Die Meldung ließ sich gerade nicht speichern. Bitte später noch einmal versuchen.' }, { status: 503 })
  }
}
