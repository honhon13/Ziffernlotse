'use client'

import { useEffect, useState } from 'react'

/**
 * Die Zugangsdaten des Testkontos. Sie stehen nur im Fragment der Adresse (nach „#“) — das geht an
 * keinen Server. Nach dem Lesen verschwindet es aus der Adresszeile und dem Verlauf.
 */
export function Zugangsdaten({ laden, vorhanden }: { laden: string; vorhanden: boolean }) {
  const [zugang, setZugang] = useState<{ e: string; p: string } | null>(null)
  const [kopiert, setKopiert] = useState(false)
  // Der Download läuft in einem unsichtbaren Rahmen — die Seite mit den Zugangsdaten bleibt stehen.
  const [laedt, setLaedt] = useState(false)

  useEffect(() => {
    const fragment = window.location.hash.slice(1)
    if (fragment) {
      try {
        const roh = JSON.parse(atob(fragment.replace(/-/g, '+').replace(/_/g, '/')))
        if (typeof roh?.e === 'string' && typeof roh?.p === 'string') setZugang({ e: roh.e, p: roh.p })
      } catch {
        // Dann bleibt es bei der E-Mail.
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    const start = setTimeout(() => setLaedt(true), 600)
    return () => clearTimeout(start)
  }, [])
  const rahmen = laedt ? <iframe src={laden} title="Download" hidden /> : null

  if (vorhanden) {
    return (
      <>
        {rahmen}
        <h2>Ihre Zugangsdaten</h2>
        <p>Zu Ihrer E-Mail-Adresse gibt es schon einen Zugang. Melden Sie sich im Programm mit Ihrem Passwort an. Vergessen? In der Anmeldung auf „Passwort vergessen?“ klicken.</p>
      </>
    )
  }
  if (!zugang) {
    return (
      <>
        {rahmen}
        <h2>Ihre Zugangsdaten</h2>
        <p>Ihre Zugangsdaten (E-Mail-Adresse und Startpasswort) kommen in wenigen Minuten per E-Mail.</p>
      </>
    )
  }
  const kopiere = async () => {
    try {
      await navigator.clipboard.writeText(zugang.p)
      setKopiert(true)
    } catch {
      setKopiert(false)
    }
  }
  return (
    <>
      {rahmen}
      <h2>Ihre Zugangsdaten</h2>
      <p>Damit melden Sie sich beim ersten Start an. Wir haben sie Ihnen auch per E-Mail geschickt.</p>
      <dl className="zugangsdaten">
        <dt>E-Mail-Adresse</dt>
        <dd>{zugang.e}</dd>
        <dt>Startpasswort</dt>
        <dd>
          <code>{zugang.p}</code>{' '}
          <button type="button" className="knopf" onClick={kopiere}>
            {kopiert ? 'Kopiert' : 'Kopieren'}
          </button>
        </dd>
      </dl>
      <h2>So geht es los</h2>
      <ol>
        <li>Das Programm installieren und öffnen.</li>
        <li>Mit E-Mail-Adresse und Startpasswort anmelden.</li>
        <li>Ein eigenes Passwort festlegen (mindestens 12 Zeichen) — danach fragt das Programm bei jedem Öffnen danach.</li>
      </ol>
    </>
  )
}
