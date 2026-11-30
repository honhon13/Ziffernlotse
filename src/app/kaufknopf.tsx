'use client'

import { useState } from 'react'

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

export function Kaufknopf({ preis, token, sandbox, region, klasse, children }: { preis: string; token: string; sandbox: boolean; region: string; klasse: string; children: React.ReactNode }) {
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)

  const kaufe = async () => {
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
      <button type="button" className={klasse} onClick={kaufe} disabled={laeuft}>
        {laeuft ? 'Kasse öffnet …' : children}
      </button>
      {fehler ? <p className="warnung">{fehler}</p> : null}
    </>
  )
}
