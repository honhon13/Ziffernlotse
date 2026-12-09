import { NextResponse } from 'next/server'
import { LIZENZ_OEFFENTLICH } from '@kern/produkt/lizenzschluessel'
import { beantworteZiffernfrage } from '@kern/ziffernvorschlag/antwort'
import { darfAnfragen } from '@kern/ziffernvorschlag/begrenzung'
import { leseVerlauf } from '@kern/ziffernvorschlag/eingabe'
import { ladeEinrichtung } from '@kern/ziffernvorschlag/einrichtung'
import { gesperrteLizenzen } from '@/lib/admin/erfassung'
import { leseSperrliste, pruefeKiAusweis } from '@/lib/kiausweis'

/**
 * Die KI-Frage des Programms.
 *
 * ── Öffentlich erreichbar, aber nicht offen ─────────────────────────────────
 * Das Programm hat kein Konto. Es weist sich mit seinem Lizenzschlüssel aus
 * (`src/lib/kiausweis.ts`): Unterschrift, Datum, Zusatz „KI", Sperrliste. Ohne
 * gültigen Ausweis antwortet die Route mit 401 oder 403 und fragt die KI
 * nicht. Fehlversuche sind je Absender gebremst, Fragen je Lizenz.
 *
 * ── Was ankommt und was nicht ───────────────────────────────────────────────
 * Nur das Gespräch: der Text, den jemand im Programm in das Fragefeld tippt.
 * Nichts aus einer Probeabrechnung — die liest ein Fenster, das keine
 * Verbindung hat (programm/main.cjs). Der Riegel gegen Namen, Geburtsdaten und
 * Nummern (`eingabe.ts`) gilt hier ein zweites Mal.
 *
 * ── Nichts wird gespeichert oder mitgeschrieben ─────────────────────────────
 * Keine Tabelle, kein Protokoll; in den Serverlogs nur Statuscodes und Zahlen
 * — nie ein Inhalt, nie ein Lizenzschlüssel.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

/** `GET`: Nimmt der Dienst die Lizenz an? Das Programm fragt das auf Knopfdruck — ohne die KI zu bemühen. */
export async function GET(anfrage: Request): Promise<Response> {
  const ausweis = await pruefe(anfrage)
  if (ausweis instanceof Response) return ausweis
  return NextResponse.json({ ok: true, eingerichtet: ladeEinrichtung() !== null }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(anfrage: Request): Promise<Response> {
  const ausweis = await pruefe(anfrage)
  if (ausweis instanceof Response) return ausweis

  const einrichtung = ladeEinrichtung()
  if (!einrichtung) return NextResponse.json({ fehler: 'Die KI-Frage ist beim Anbieter noch nicht eingerichtet.' }, { status: 503 })

  let koerper: unknown
  try {
    koerper = await anfrage.json()
  } catch {
    return NextResponse.json({ fehler: 'Die Anfrage ist nicht lesbar.' }, { status: 400 })
  }
  const gelesen = leseVerlauf(koerper)
  if (!gelesen.ok) return NextResponse.json({ fehler: gelesen.meldung }, { status: 422 })

  // Je Lizenz: 20 Fragen in 10 Minuten (`begrenzung.ts`). Die harte Grenze ist das Ausgabenlimit in der Claude Console.
  if (!darfAnfragen(`ki:${ausweis.nr}`)) {
    return NextResponse.json({ fehler: 'Sehr viele Anfragen in kurzer Zeit. Bitte ein paar Minuten warten.' }, { status: 429 })
  }

  const gruendlich = (koerper as { gruendlich?: unknown } | null)?.gruendlich === true
  // Der Wortlaut von API-Fehlern und der Verbrauch bleiben auf dem Server.
  return beantworteZiffernfrage({ einrichtung, verlauf: gelesen.verlauf, gruendlich, signal: anfrage.signal, istAdmin: false, region: ausweis.region })
}

async function pruefe(anfrage: Request): Promise<{ nr: string; region: string } | Response> {
  // Gesperrt ist, was in LIZENZ_GESPERRT steht oder im Adminbereich gesperrt wurde.
  const gesperrt = [...leseSperrliste(process.env.LIZENZ_GESPERRT), ...(await gesperrteLizenzen())]
  const ausweis = pruefeKiAusweis(anfrage.headers.get('authorization'), LIZENZ_OEFFENTLICH, gesperrt)
  if (ausweis.ok) return { nr: ausweis.nr, region: ausweis.region }
  // Fehlversuche je Absender bremsen. Ein gültiger Ausweis geht immer durch und zählt nicht mit.
  const absender = `fehlversuch:${anfrage.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unbekannt'}`
  if (!darfAnfragen(absender)) return NextResponse.json({ fehler: 'Zu viele Fehlversuche. Bitte ein paar Minuten warten.' }, { status: 429 })
  return NextResponse.json({ fehler: ausweis.fehler }, { status: ausweis.status })
}
