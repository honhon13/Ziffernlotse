import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { connection } from 'next/server'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { anbieter } from '@/lib/anbieter'
import { SEITE_ADRESSE } from '@/lib/seite'
import './globals.css'

const TITEL = `${PRODUKTNAME} — die Probeabrechnung vor der Abgabe prüfen`
const BESCHREIBUNG = `${PRODUKTNAME} prüft die Probeabrechnung einer hausärztlichen Praxis auf dem eigenen Rechner: was zu streichen, nachzutragen oder zu prüfen ist. Die Abrechnungsdaten verlassen den Rechner nicht.`

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(SEITE_ADRESSE),
    title: { default: TITEL, template: `%s · ${PRODUKTNAME}` },
    description: BESCHREIBUNG,
    applicationName: PRODUKTNAME,
    icons: { icon: '/icon.png', apple: '/icon.png' },
    // Vorschau beim Teilen (WhatsApp, E-Mail, LinkedIn …): Titel, Text und ein Bild aus dem Programm.
    openGraph: {
      type: 'website',
      locale: 'de_DE',
      siteName: PRODUKTNAME,
      title: TITEL,
      description: BESCHREIBUNG,
      url: '/',
      images: [{ url: '/bilder/pruefung.webp', width: 2560, height: 1746, alt: `Reiter „Prüfung“ in ${PRODUKTNAME}, mit einer erfundenen Praxis` }],
    },
    twitter: { card: 'summary_large_image', title: TITEL, description: BESCHREIBUNG, images: ['/bilder/pruefung.webp'] },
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
