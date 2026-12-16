import type { Metadata } from 'next'
import { anbieter } from '@/lib/anbieter'
import { veroeffentlichteFassung } from '@/lib/admin/rechtstexte'
import { Rechtstextseite } from '../rechtstextseite'

export const metadata: Metadata = { title: 'Impressum', alternates: { canonical: '/impressum' } }
// Der Text kann sich im Adminbereich ändern — bei jedem Aufruf nachsehen.
export const dynamic = 'force-dynamic'

const OFFEN = <span className="offen">noch nicht eingetragen</span>

/** Im Adminbereich veröffentlichte Fassung — sonst der eingebaute Text aus den Anbieterangaben. */
export default async function ImpressumSeite() {
  const fassung = await veroeffentlichteFassung('impressum')
  return fassung ? <Rechtstextseite art="impressum" fassung={fassung} /> : <Eingebaut />
}

function Eingebaut() {
  const a = anbieter()
  return (
    <div className="text">
      <h1>Impressum</h1>
      {a.oeffentlich ? null : <p className="entwurf">Entwurf. Die Angaben kommen aus der Einrichtung des Dienstes (ANBIETER_NAME, ANBIETER_ANSCHRIFT, KONTAKT_EMAIL …) und sind vor der Veröffentlichung zu vervollständigen und rechtlich zu prüfen.</p>}
      <h2>Anbieter</h2>
      <p>{a.name ?? OFFEN}</p>
      {a.anschrift.length > 0 ? a.anschrift.map((zeile) => <p key={zeile}>{zeile}</p>) : <p>Anschrift: {OFFEN}</p>}
      {a.vertretung ? <p>Vertreten durch: {a.vertretung}</p> : null}
      <h2>Kontakt</h2>
      <p>E-Mail: {a.email ? <a href={`mailto:${a.email}`}>{a.email}</a> : OFFEN}</p>
      {a.register.length > 0 ? (
        <>
          <h2>Register und Umsatzsteuer</h2>
          {a.register.map((zeile) => (
            <p key={zeile}>{zeile}</p>
          ))}
        </>
      ) : null}
    </div>
  )
}
