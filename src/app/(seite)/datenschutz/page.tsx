import type { Metadata } from 'next'
import { anbieter } from '@/lib/anbieter'
import { veroeffentlichteFassung } from '@/lib/admin/rechtstexte'
import { datenschutzVorlage } from '@/lib/rechtstext-vorlagen'
import { Rechtstextseite, VorlageSeite } from '../rechtstextseite'

export const metadata: Metadata = { title: 'Datenschutz', alternates: { canonical: '/datenschutz' } }
// Der Text kann sich im Adminbereich ändern — bei jedem Aufruf nachsehen.
export const dynamic = 'force-dynamic'

/**
 * Im Adminbereich veröffentlichte Fassung — sonst der Entwurf aus
 * src/lib/rechtstext-vorlagen.ts. Er beschreibt, wie Programm und Dienst
 * gebaut sind; Rechtsgrundlagen, Fristen und Übermittlungen in Drittländer
 * sind vor der Veröffentlichung rechtlich zu prüfen (gelb markiert).
 */
export default async function DatenschutzSeite() {
  const fassung = await veroeffentlichteFassung('datenschutz')
  if (fassung) return <Rechtstextseite art="datenschutz" fassung={fassung} />
  const a = anbieter()
  return (
    <VorlageSeite art="datenschutz" html={datenschutzVorlage(a)} entwurf={a.oeffentlich ? null : 'Entwurf zur anwaltlichen Prüfung. Die technische Beschreibung entspricht dem Stand von Programm und Server; Rechtsgrundlagen, Speicherfristen und die Übermittlung in die USA beim Programm-Download (GitHub) sind vor der Veröffentlichung zu prüfen, gelb markierte Stellen zu ergänzen.'} />
  )
}
