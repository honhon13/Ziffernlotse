import type { Metadata } from 'next'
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

/** Der äußerste Rahmen. Kopf und Fuß der Website stehen in `(seite)/layout.tsx`, der Adminbereich hat seinen eigenen. */
export default function Wurzel({ children }: { children: ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  )
}
