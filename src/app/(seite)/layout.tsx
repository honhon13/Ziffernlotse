import Link from 'next/link'
import type { ReactNode } from 'react'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { anbieter } from '@/lib/anbieter'

export default function Rahmen({ children }: { children: ReactNode }) {
  const a = anbieter()
  return (
    <>
      {a.oeffentlich ? null : <p className="vorschau">Vorschau — diese Seite ist noch nicht veröffentlicht. Impressum, Datenschutz und AGB sind Entwürfe.</p>}
      <header className="kopf">
        <div className="breite">
          <Link className="marke" href="/">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.png" alt="" width={34} height={34} />
            {PRODUKTNAME}
          </Link>
          <nav aria-label="Hauptnavigation">
            <Link href="/#funktionen">Funktionen</Link>
            <Link href="/#datenschutz">Datenschutz</Link>
            <Link href="/#preise">Preise</Link>
            <Link className="knopf haupt" href="/#laden">
              Herunterladen
            </Link>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className="fuss">
        <div className="breite">
          <span>
            © {new Date().getFullYear()} {a.name ?? PRODUKTNAME}
          </span>
          <nav aria-label="Rechtliches">
            <Link href="/impressum">Impressum</Link>
            <Link href="/datenschutz">Datenschutz</Link>
            <Link href="/agb">AGB</Link>
          </nav>
        </div>
      </footer>
    </>
  )
}
