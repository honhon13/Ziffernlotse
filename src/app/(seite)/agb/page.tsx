import type { Metadata } from 'next'
import { anbieter } from '@/lib/anbieter'
import { veroeffentlichteFassung } from '@/lib/admin/rechtstexte'
import { agbVorlage } from '@/lib/rechtstext-vorlagen'
import { Rechtstextseite, VorlageSeite } from '../rechtstextseite'

export const metadata: Metadata = { title: 'AGB', alternates: { canonical: '/agb' } }
// Der Text kann sich im Adminbereich ändern — bei jedem Aufruf nachsehen.
export const dynamic = 'force-dynamic'

/** Im Adminbereich veröffentlichte Fassung — sonst der Entwurf aus src/lib/rechtstext-vorlagen.ts. */
export default async function AgbSeite() {
  const fassung = await veroeffentlichteFassung('agb')
  if (fassung) return <Rechtstextseite art="agb" fassung={fassung} />
  const a = anbieter()
  return (
    <VorlageSeite art="agb" html={agbVorlage(a)} entwurf={a.oeffentlich ? null : 'Entwurf zur anwaltlichen Prüfung — kein fertiger Vertragstext. Was das Programm tut, Preis, Laufzeit und Kündigung stehen fest; gelb markierte Stellen sind noch festzulegen.'} />
  )
}
