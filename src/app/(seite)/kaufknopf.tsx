'use client'

import { createContext, useContext, useState } from 'react'

/**
 * Öffnet die Kasse von Paddle. Paddle.js wird erst beim Klick geladen — bis
 * dahin bindet die Website kein Skript Dritter ein und Paddle erfährt nichts.
 */

interface PaddleGlobal {
  Environment: { set: (umgebung: 'sandbox') => void }
  Initialize: (optionen: { token: string; eventCallback?: (ereignis: { name?: string; data?: { transaction_id?: string } }) => void }) => void
  Checkout: { open: (optionen: Record<string, unknown>) => void }
}
declare global {
  interface Window {
    Paddle?: PaddleGlobal
  }
}

const SKRIPT = 'https://cdn.paddle.com/paddle/v2/paddle.js'
let bereit: Promise<PaddleGlobal> | null = null
let eingerichtet = false

function ladePaddle(): Promise<PaddleGlobal> {
  if (window.Paddle) return Promise.resolve(window.Paddle)
  bereit ??= new Promise((fertig, fehler) => {
    const s = document.createElement('script')
    s.src = SKRIPT
    s.async = true
    s.onload = () => (window.Paddle ? fertig(window.Paddle) : fehler(new Error('Paddle fehlt')))
    s.onerror = () => {
      bereit = null
      fehler(new Error('Paddle nicht erreichbar'))
    }
    document.head.append(s)
  })
  return bereit
}

/** Das Bundesland (KV-Bezirk), für das gekauft wird — gewählt über den Tarifen, bevor die Kasse aufgeht. */
const Bezirk = createContext<{ region: string; setze: (region: string) => void }>({ region: '', setze: () => {} })

export function Bezirkswahl({ zeigen, regionen, children }: { zeigen: boolean; regionen: readonly { id: string; name: string; kurz: string }[]; children: React.ReactNode }) {
  const [region, setze] = useState('')
  return (
    <Bezirk.Provider value={{ region, setze }}>
      {zeigen ? (
        <label className="feld bezirkswahl">
          Bundesland (KV-Bezirk) Ihrer Praxis
          <select value={region} onChange={(e) => setze(e.target.value)} required>
            <option value="">Bitte zuerst wählen …</option>
            {regionen.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.kurz})
              </option>
            ))}
          </select>
          <small>Die Lizenz gilt nur in diesem Bezirk. Geprüft werden die bundeseinheitlichen Regeln des EBM und die Regeln dieser KV.</small>
        </label>
      ) : null}
      {children}
    </Bezirk.Provider>
  )
}

export function Kaufknopf({ preis, token, sandbox, klasse, children }: { preis: string; token: string; sandbox: boolean; klasse: string; children: React.ReactNode }) {
  const { region } = useContext(Bezirk)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)

  const kaufe = async () => {
    if (!region) {
      setFehler('Bitte zuerst das Bundesland Ihrer Praxis wählen.')
      return
    }
    setLaeuft(true)
    setFehler(null)
    try {
      const paddle = await ladePaddle()
      if (!eingerichtet) {
        if (sandbox) paddle.Environment.set('sandbox')
        paddle.Initialize({
          token,
          eventCallback: (e) => {
            if (e.name === 'checkout.completed' && e.data?.transaction_id) {
              window.location.href = `/lizenz/fertig?txn=${encodeURIComponent(e.data.transaction_id)}`
            }
          },
        })
        eingerichtet = true
      }
      paddle.Checkout.open({
        items: [{ priceId: preis, quantity: 1 }],
        customData: { region },
        settings: { displayMode: 'overlay', locale: 'de', theme: 'light', allowLogout: true },
      })
    } catch {
      setFehler('Die Kasse lässt sich gerade nicht öffnen. Bitte später noch einmal versuchen.')
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <>
      <button type="button" className={klasse} onClick={kaufe} disabled={laeuft || !region} title={region ? undefined : 'Bitte zuerst das Bundesland wählen'}>
        {laeuft ? 'Kasse öffnet …' : children}
      </button>
      {fehler ? <p className="warnung">{fehler}</p> : null}
    </>
  )
}
