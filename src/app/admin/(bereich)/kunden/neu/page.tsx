import type { Metadata } from 'next'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { Meldung, Seitenkopf, type Suche } from '../../../teile'
import { KundeFormular } from '../formular'

export const metadata: Metadata = { title: 'Kunde anlegen' }

export default async function KundeNeu({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  return (
    <>
      <Seitenkopf titel="Kunde anlegen" text="Etwa eine Praxis, die testet oder angefragt hat. Käufer über Paddle legt der Dienst selbst an." zurueck={{ href: '/admin/kunden', titel: 'Kunden' }} />
      <Meldung suche={await searchParams} />
      <div className="karte">
        <KundeFormular />
      </div>
    </>
  )
}
