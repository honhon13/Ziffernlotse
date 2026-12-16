'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { GRUPPEN, SYMBOLE, type Symbol } from '@/lib/admin/reiter'
import { abmelden } from './aktionen'

const Zeichen = ({ symbol }: { symbol: Symbol }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={SYMBOLE[symbol]} />
  </svg>
)

/** `zaehler`: Zahl neben einem Reiter, etwa die offenen Meldungen — je Pfad. */
export function Seitenleiste({ email, eigene, produkt, zaehler = {} }: { email: string; eigene: { id: number; titel: string; adresse: string }[]; produkt: string; zaehler?: Record<string, number> }) {
  const pfad = usePathname() ?? ''
  const [offen, setOffen] = useState(false)
  useEffect(() => setOffen(false), [pfad])
  const aktiv = (ziel: string) => (ziel === '/admin' ? pfad === '/admin' : pfad === ziel || pfad.startsWith(`${ziel}/`))

  return (
    <aside className={`leiste${offen ? ' offen' : ''}`}>
      <div className="kopfzeile">
        <Link className="marke" href="/admin">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt="" width={30} height={30} />
          <span>
            {produkt}
            <small>Admin</small>
          </span>
        </Link>
        <button type="button" className="knopf klein menue" aria-expanded={offen} onClick={() => setOffen(!offen)}>
          {offen ? 'Schließen' : 'Menü'}
        </button>
      </div>
      <div className="klappe">
        <nav aria-label="Adminbereich">
          {GRUPPEN.map((g) => (
            <div key={g.titel}>
              <h2>{g.titel}</h2>
              <ul>
                {g.reiter.map((r) => (
                  <li key={r.pfad}>
                    <Link className="eintrag" href={r.pfad} aria-current={aktiv(r.pfad) ? 'page' : undefined}>
                      <Zeichen symbol={r.symbol} />
                      {r.titel}
                      {zaehler[r.pfad] ? (
                        <span className="zaehler" aria-label={`${zaehler[r.pfad]} neu`}>
                          {zaehler[r.pfad]}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {eigene.length > 0 ? (
            <div>
              <h2>Eigene Reiter</h2>
              <ul>
                {eigene.map((r) => (
                  <li key={r.id}>
                    <a className="eintrag" href={r.adresse} target="_blank" rel="noopener noreferrer">
                      <Zeichen symbol="link" />
                      {r.titel}
                      <span className="extern" aria-label="öffnet in neuem Tab">↗</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </nav>
        <div className="unten">
          <span title={email} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {email}
          </span>
          <div style={{ display: 'flex', gap: 14 }}>
            <a href="/" target="_blank" rel="noopener">
              Website ↗
            </a>
            <form action={abmelden}>
              <button type="submit" className="knopf link">
                Abmelden
              </button>
            </form>
          </div>
        </div>
      </div>
    </aside>
  )
}
