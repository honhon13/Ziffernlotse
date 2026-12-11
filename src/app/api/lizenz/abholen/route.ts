import { NextResponse } from 'next/server'
import { darfAnfragen } from '@kern/ziffernvorschlag/begrenzung'
import { ladeTransaktion, stelleKaufAus, verkaufEingerichtet } from '@/lib/lizenzdienst'

/**
 * Gleich nach dem Kauf: Die Seite `/lizenz/fertig` fragt hier mit der
 * Transaktionsnummer, die die Kasse von Paddle meldet, nach der Lizenz.
 * Den Schlüssel bekommt die Praxis nicht zu sehen — das Programm holt ihn mit
 * den Zugangsdaten selbst (die gehen per E-Mail hinaus).
 *
 *   200 { nr, kunde, bis, tarif }               fertig
 *   202 { wartend: true }                       Zahlung noch in Arbeit
 *   404                                         keine passende Transaktion
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const KEIN_CACHE = { 'Cache-Control': 'no-store' }

export async function GET(anfrage: Request): Promise<Response> {
  const absender = anfrage.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unbekannt'
  if (!darfAnfragen(`abholen:${absender}`)) return NextResponse.json({ fehler: 'Bitte einen Moment warten.' }, { status: 429, headers: KEIN_CACHE })
  if (!verkaufEingerichtet()) return NextResponse.json({ fehler: 'Der Verkauf ist noch nicht eingerichtet.' }, { status: 503, headers: KEIN_CACHE })
  const txn = new URL(anfrage.url).searchParams.get('txn') ?? ''
  try {
    const transaktion = await ladeTransaktion(txn)
    if (!transaktion) return NextResponse.json({ fehler: 'Diesen Kauf finden wir nicht.' }, { status: 404, headers: KEIN_CACHE })
    const status = (transaktion as { status?: unknown }).status
    if (status !== 'completed' && status !== 'paid') return NextResponse.json({ wartend: true }, { status: 202, headers: KEIN_CACHE })
    const ausstellung = await stelleKaufAus(transaktion)
    if (!ausstellung) return NextResponse.json({ fehler: 'Zu diesem Kauf gehört keine Lizenz.' }, { status: 404, headers: KEIN_CACHE })
    const { lizenz } = ausstellung
    return NextResponse.json({ nr: lizenz.nr, kunde: lizenz.kunde, bis: lizenz.bis, tarif: lizenz.merkmale.includes('ki') ? 'pro' : 'basis' }, { headers: KEIN_CACHE })
  } catch (fehler) {
    console.error(`[lizenz] Abholen: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    return NextResponse.json({ fehler: 'Die Lizenz lässt sich gerade nicht abrufen. Ihre Zugangsdaten kommen per E-Mail.' }, { status: 503, headers: KEIN_CACHE })
  }
}
