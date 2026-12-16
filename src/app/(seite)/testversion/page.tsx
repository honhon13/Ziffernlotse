import type { Metadata } from 'next'
import { TESTTAGE } from '@kern/produkt/lizenzstand'
import { Zugangsdaten } from './zugangsdaten'

export const metadata: Metadata = { title: 'Testversion', robots: { index: false, follow: false } }

/** Nach dem Testformular: Zugangsdaten zeigen und den Download starten (`/api/programm/test`). */
export default async function Testversion({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const suche = await searchParams
  const plattform = suche.plattform === 'mac' ? 'mac' : 'windows'
  return (
    <div className="text">
      <h1>Ihre Testversion ist unterwegs</h1>
      <p>
        Der Download startet gleich von selbst. {TESTTAGE} Tage kostenlos, ohne Zahlungsdaten und ohne Abo. Wenn nicht: <a href={`/api/programm/laden/${plattform}?art=einrichtung`}>hier laden</a>.
      </p>
      <Zugangsdaten laden={`/api/programm/laden/${plattform}?art=einrichtung`} vorhanden={suche.vorhanden === '1'} />
    </div>
  )
}
