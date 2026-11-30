import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { anbieter } from '@/lib/anbieter'
import './globals.css'

export function generateMetadata(): Metadata {
  return {
    title: { default: `${PRODUKTNAME} — die Probeabrechnung vor der Abgabe prüfen`, template: `%s · ${PRODUKTNAME}` },
    description: `${PRODUKTNAME} prüft die Probeabrechnung einer hausärztlichen Praxis auf dem eigenen Rechner: was zu streichen, nachzutragen oder zu prüfen ist. Die Abrechnungsdaten verlassen den Rechner nicht.`,
    icons: { icon: '/icon.png' },
    // Bis Impressum, Datenschutz und AGB geprüft sind, soll die Seite in keiner Suchmaschine stehen.
    robots: anbieter().oeffentlich ? undefined : { index: false, follow: false },
  }
}

export default function Rahmen({ children }: { children: ReactNode }) {
  const a = anbieter()
  return (
    <html lang="de">
      <body>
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
      </body>
    </html>
  )
}
