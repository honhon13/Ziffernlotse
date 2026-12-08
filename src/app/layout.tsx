import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { connection } from 'next/server'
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

/**
 * Der äußerste Rahmen. Kopf und Fuß der Website stehen in `(seite)/layout.tsx`, der Adminbereich hat seinen eigenen.
 *
 * Jede Seite wird beim Aufruf erzeugt, nicht beim Bau: Anbieter, Kasse und
 * „Vorschau" kommen aus der Umgebung, und auf dem Server laufen Prod und
 * Staging aus DEMSELBEN Bild mit verschiedenen Variablen. Beim Bau sind die
 * Variablen gar nicht da.
 */
export default async function Wurzel({ children }: { children: ReactNode }) {
  await connection()
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  )
}
