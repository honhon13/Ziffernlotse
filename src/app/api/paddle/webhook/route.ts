import { NextResponse } from 'next/server'
import { sendeSchluessel, stelleKaufAus } from '@/lib/lizenzdienst'
import { pruefeSignatur } from '@/lib/paddle'

/**
 * Meldungen von Paddle. Ausgewertet wird nur `transaction.completed`: der
 * erste Kauf, jede jährliche Verlängerung und jeder Tarifwechsel. Daraus
 * entsteht der Lizenzschlüssel, der per E-Mail an die Praxis geht.
 *
 * Kündigungen brauchen nichts: Der Schlüssel endet mit dem bezahlten Jahr.
 * Erstattungen und Rückbuchungen: Lizenznummer in `LIZENZ_GESPERRT`.
 *
 * Antwortet die Route nicht mit 2xx, stellt Paddle die Meldung erneut zu —
 * darum Fehler bei Einrichtung oder Paddle-API mit 500. Gespeichert wird
 * nichts; in den Logs stehen nur Ereignis und Ergebnis, keine Kundendaten.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(anfrage: Request): Promise<Response> {
  const roh = await anfrage.text()
  if (!pruefeSignatur(anfrage.headers.get('paddle-signature'), roh, process.env.PADDLE_WEBHOOK_SECRET?.trim() ?? '')) {
    return NextResponse.json({ fehler: 'Unterschrift ungültig.' }, { status: 401 })
  }
  let meldung: { event_type?: unknown; data?: unknown }
  try {
    meldung = JSON.parse(roh)
  } catch {
    return NextResponse.json({ fehler: 'Nicht lesbar.' }, { status: 400 })
  }
  if (meldung.event_type !== 'transaction.completed') return NextResponse.json({ ok: true, beachtet: false })

  try {
    const ausstellung = await stelleKaufAus(meldung.data)
    if (!ausstellung) {
      console.warn('[paddle] transaction.completed ohne Lizenz (kein Abo oder fremder Preis).')
      return NextResponse.json({ ok: true, lizenz: false })
    }
    const versandt = await sendeSchluessel(ausstellung)
    console.log(`[paddle] Lizenz ${ausstellung.lizenz.nr} ausgestellt, E-Mail ${versandt ? 'versandt' : 'NICHT versandt'}.`)
    return NextResponse.json({ ok: true, lizenz: true, email: versandt })
  } catch (fehler) {
    console.error(`[paddle] ${fehler instanceof Error ? fehler.message : 'Fehler beim Ausstellen.'}`)
    return NextResponse.json({ fehler: 'Lizenz konnte nicht ausgestellt werden.' }, { status: 500 })
  }
}
