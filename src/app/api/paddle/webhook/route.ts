import { NextResponse } from 'next/server'
import { datenbankEingerichtet } from '@/lib/admin/db'
import { erfasseAbo, erfasseAusstellung, erfasseErstattung } from '@/lib/admin/erfassung'
import { sendeKaufbestaetigung, sendeZugangsdaten, stelleKaufAus } from '@/lib/lizenzdienst'
import { pruefeSignatur } from '@/lib/paddle'

/**
 * Meldungen von Paddle. Ausgewertet wird nur `transaction.completed`: der
 * erste Kauf, jede jährliche Verlängerung und jeder Tarifwechsel. Daraus
 * entsteht die Lizenz. Hat die Praxis noch kein Kundenkonto, bekommt sie eins
 * und die Zugangsdaten per E-Mail; sonst eine Bestätigung. Den Schlüssel holt
 * das Programm mit den Zugangsdaten selbst.
 *
 * Kündigungen brauchen nichts: Der Schlüssel endet mit dem bezahlten Jahr.
 * Erstattungen und Rückbuchungen: im Adminbereich sperren (oder Lizenznummer
 * in `LIZENZ_GESPERRT`).
 *
 * Ist die Datenbank des Adminbereichs eingerichtet, landen Kauf, Kunde,
 * Schlüssel und Zahlung dort (`lib/admin/erfassung.ts`), ebenso der Stand der
 * Abos (`subscription.*`) und Erstattungen (`adjustment.*`). Ein Fehler dabei
 * lässt den Kauf nicht scheitern.
 *
 * Antwortet die Route nicht mit 2xx, stellt Paddle die Meldung erneut zu —
 * darum Fehler bei Einrichtung oder Paddle-API mit 500. In den Logs stehen
 * nur Ereignis und Ergebnis, keine Kundendaten.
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
  const art = typeof meldung.event_type === 'string' ? meldung.event_type : ''
  if (art.startsWith('subscription.') || art.startsWith('adjustment.')) {
    if (!datenbankEingerichtet()) return NextResponse.json({ ok: true, beachtet: false })
    try {
      const erfasst = art.startsWith('subscription.') ? await erfasseAbo(meldung.data) : (await erfasseErstattung(meldung.data)) !== null
      return NextResponse.json({ ok: true, beachtet: erfasst })
    } catch (fehler) {
      console.error(`[paddle] ${art} nicht erfasst: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
      return NextResponse.json({ fehler: 'Nicht erfasst.' }, { status: 500 })
    }
  }
  if (art !== 'transaction.completed') return NextResponse.json({ ok: true, beachtet: false })

  try {
    const ausstellung = await stelleKaufAus(meldung.data)
    if (!ausstellung) {
      console.warn('[paddle] transaction.completed ohne Lizenz (kein Abo oder fremder Preis).')
      return NextResponse.json({ ok: true, lizenz: false })
    }
    const erfasst = await erfasseAusstellung(ausstellung, meldung.data)
    const versandt = erfasst?.zugang
      ? await sendeZugangsdaten(erfasst.zugang.email, ausstellung.lizenz.kunde, erfasst.zugang.passwort)
      : await sendeKaufbestaetigung(ausstellung)
    console.log(`[paddle] Lizenz ${ausstellung.lizenz.nr} ausgestellt${erfasst?.zugang ? ', Konto angelegt' : ''}, E-Mail ${versandt ? 'versandt' : 'NICHT versandt'}.`)
    return NextResponse.json({ ok: true, lizenz: true, email: versandt })
  } catch (fehler) {
    console.error(`[paddle] ${fehler instanceof Error ? fehler.message : 'Fehler beim Ausstellen.'}`)
    return NextResponse.json({ fehler: 'Lizenz konnte nicht ausgestellt werden.' }, { status: 500 })
  }
}
