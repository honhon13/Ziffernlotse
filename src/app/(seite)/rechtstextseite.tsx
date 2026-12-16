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

/** Der eingebaute Entwurf (src/lib/rechtstext-vorlagen.ts), solange nichts veröffentlicht ist. */
export function VorlageSeite({ art, html, entwurf }: { art: RechtstextArt; html: string; entwurf: string | null }) {
  return (
    <div className="text">
      <h1>{RECHTSTEXTE[art].titel}</h1>
      {entwurf ? <p className="entwurf">{entwurf}</p> : null}
      <div className="rechtstext" dangerouslySetInnerHTML={{ __html: saeubere(html) }} />
    </div>
  )
}
