import type { Fassung } from '@/lib/admin/rechtstexte'
import { RECHTSTEXTE, saeubere, type RechtstextArt } from '@/lib/rechtstext'

const DATUM = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' })

/**
 * AGB, Datenschutz oder Impressum, wie im Adminbereich (Reiter „Rechtstexte")
 * veröffentlicht. Der Text wird hier ein zweites Mal gesäubert — was in der
 * Datenbank steht, gilt nicht ungeprüft als sicher.
 */
export function Rechtstextseite({ art, fassung }: { art: RechtstextArt; fassung: Fassung }) {
  return (
    <div className="text">
      <h1>{RECHTSTEXTE[art].titel}</h1>
      <div className="rechtstext" dangerouslySetInnerHTML={{ __html: saeubere(fassung.inhalt) }} />
      {art === 'impressum' ? null : <p className="fassung">Stand: {DATUM.format(new Date(fassung.angelegt))}</p>}
    </div>
  )
}
