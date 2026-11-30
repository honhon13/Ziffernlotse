'use client'

import { useEffect, useState } from 'react'

type Stand =
  | { art: 'laedt' }
  | { art: 'fertig'; schluessel: string; nr: string; kunde: string; bis: string; tarif: 'basis' | 'pro' }
  | { art: 'fehler'; text: string }

const TT_MM_JJJJ = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}`

/** Holt den Schlüssel zum eben bezahlten Kauf — die Zahlung braucht bei Paddle manchmal einige Sekunden. */
export function Abholung() {
  const [stand, setStand] = useState<Stand>({ art: 'laedt' })
  const [kopiert, setKopiert] = useState(false)

  useEffect(() => {
    const txn = new URLSearchParams(window.location.search).get('txn')
    if (!txn) {
      setStand({ art: 'fehler', text: 'Es fehlt die Nummer des Kaufs. Ihr Lizenzschlüssel kommt per E-Mail.' })
      return
    }
    let aus = false
    let versuch = 0
    const frage = async () => {
      versuch += 1
      try {
        const antwort = await fetch(`/api/lizenz/abholen?txn=${encodeURIComponent(txn)}`, { cache: 'no-store' })
        const daten = await antwort.json()
        if (aus) return
        if (antwort.status === 200) return setStand({ art: 'fertig', ...daten })
        if ((antwort.status === 202 || antwort.status === 429) && versuch < 20) return void setTimeout(frage, 3000)
        setStand({ art: 'fehler', text: `${daten.fehler ?? 'Der Schlüssel ist noch nicht bereit.'} Ihr Lizenzschlüssel kommt in jedem Fall per E-Mail.` })
      } catch {
        if (!aus) setStand({ art: 'fehler', text: 'Keine Verbindung. Ihr Lizenzschlüssel kommt per E-Mail.' })
      }
    }
    frage()
    return () => {
      aus = true
    }
  }, [])

  if (stand.art === 'laedt') return <p>Ihre Zahlung wird bestätigt und der Lizenzschlüssel erstellt … das dauert nur einen Moment.</p>
  if (stand.art === 'fehler') return <p className="entwurf">{stand.text}</p>

  const kopiere = async () => {
    try {
      await navigator.clipboard.writeText(stand.schluessel)
      setKopiert(true)
    } catch {
      setKopiert(false)
    }
  }
  return (
    <>
      <p>
        Ihre Lizenz <strong>{stand.tarif === 'pro' ? 'Pro' : 'Basis'}</strong> für <strong>{stand.kunde}</strong> gilt bis {TT_MM_JJJJ(stand.bis)}. Denselben Schlüssel erhalten Sie auch per E-Mail.
      </p>
      <h2>Ihr Lizenzschlüssel</h2>
      <pre className="schluessel">{stand.schluessel}</pre>
      <button type="button" className="knopf haupt" onClick={kopiere}>
        {kopiert ? 'Kopiert' : 'Schlüssel kopieren'}
      </button>
      <h2>So tragen Sie ihn ein</h2>
      <ol>
        <li>Ziffernlotse öffnen (noch nicht installiert? <a href="/#laden">Hier herunterladen</a>).</li>
        <li>Einstellungen → Lizenz → Schlüssel einfügen → „Eintragen“.</li>
      </ol>
      <p>Lizenznummer: {stand.nr}. Die Rechnung schickt Ihnen Paddle, unser Zahlungsanbieter. Kündigen oder Zahlungsdaten ändern können Sie über den Link in der E-Mail von Paddle.</p>
    </>
  )
}
