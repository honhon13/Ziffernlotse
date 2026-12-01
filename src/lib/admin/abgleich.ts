import 'server-only'
import { kundenangaben, paddleListe, signiere } from '@/lib/lizenzdienst'
import { ladeKasse, leseKauf, lizenzAusKauf } from '@/lib/paddle'
import { erfasseAbo, erfasseKauf } from './erfassung'

/**
 * Abgleich mit Paddle: liest alle bezahlten Transaktionen und alle Abos und
 * trägt sie ein — für Käufe, bevor die Datenbank bestand, oder falls eine
 * Meldung verloren ging. Wiederholbar; vorhandene Einträge bleiben.
 *
 * Braucht PADDLE_API_KEY mit Leserechten auf Transaktionen, Abos, Kunden und
 * Firmen. Ohne LIZENZ_PRIVAT werden Kunden, Lizenzen und Zahlungen
 * eingetragen, aber keine Schlüssel.
 */

export interface Abgleich {
  transaktionen: number
  kaeufe: number
  abos: number
  ohneSchluessel: boolean
}

export async function gleicheAb(): Promise<Abgleich> {
  const kasse = ladeKasse()
  if (!kasse || !process.env.PADDLE_API_KEY?.trim()) throw new Error('Paddle ist nicht eingerichtet (PADDLE_CLIENT_TOKEN, PADDLE_PREIS_*, PADDLE_API_KEY).')

  const transaktionen = await paddleListe<unknown>('/transactions?status=completed,paid&per_page=50&order_by=billed_at[ASC]', 1000)
  const kunden = new Map<string, { praxis: string; email: string | null }>()
  let kaeufe = 0
  let ohneSchluessel = false
  for (const t of transaktionen) {
    const kauf = leseKauf(t, kasse.preise)
    if (!kauf) continue
    const merk = kauf.kunde ? `${kauf.kunde}/${kauf.firma ?? ''}` : null
    let angaben = merk ? kunden.get(merk) : undefined
    if (!angaben) {
      angaben = await kundenangaben(kauf)
      if (merk) kunden.set(merk, angaben)
    }
    const schluessel = signiere(lizenzAusKauf(kauf, angaben.praxis))
    if (!schluessel) ohneSchluessel = true
    await erfasseKauf({ kauf, praxis: angaben.praxis, email: angaben.email, schluessel, versandt: false, transaktion: t })
    kaeufe++
  }

  const abos = await paddleListe<unknown>('/subscriptions?per_page=50', 1000)
  let abosErfasst = 0
  for (const a of abos) if (await erfasseAbo(a)) abosErfasst++

  return { transaktionen: transaktionen.length, kaeufe, abos: abosErfasst, ohneSchluessel }
}
