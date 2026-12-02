import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { ladeEigeneReiter, zaehleMeldungen } from '@/lib/admin/daten'
import { datenbankEingerichtet } from '@/lib/admin/db'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { Seitenleiste } from '../seitenleiste'

export const dynamic = 'force-dynamic'

/** Alles hinter der Anmeldung: Seitenleiste links, Inhalt rechts. */
export default async function Bereich({ children }: { children: ReactNode }) {
  if (!datenbankEingerichtet()) redirect('/admin/anmelden')
  const admin = await brauchtAdmin()
  const [eigene, meldungen] = await Promise.all([ladeEigeneReiter(), zaehleMeldungen().catch(() => [])])
  // Neben „Fehler und Wünsche": wie viele noch niemand angesehen hat.
  const neu = meldungen.filter((m) => m.status === 'neu').reduce((s, m) => s + m.anzahl, 0)
  return (
    <div className="admin">
      <Seitenleiste email={admin.email} eigene={eigene} produkt={PRODUKTNAME} zaehler={{ '/admin/meldungen': neu }} />
      <main className="inhalt">{children}</main>
    </div>
  )
}
