/**
 * Schreibt die eingebauten Rechtstexte (src/lib/rechtstext-vorlagen.ts) als
 * HTML-Ausschnitte heraus — für die Entwürfe zur anwaltlichen Prüfung, damit
 * dort derselbe Text steht wie auf der Website und im Editor.
 *
 *   npm run rechtstexte -- <ordner>      (ohne Ordner: ./rechtstexte)
 *
 * Gelb markierte Stellen (<mark>) bleiben stehen; die Angaben zum Anbieter
 * sind Platzhalter.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { VORLAGEN, VORLAGE_STAND } from '../src/lib/rechtstext-vorlagen'
import { offeneStellen } from '../src/lib/rechtstext'

const ordner = resolve(process.argv[2] ?? 'rechtstexte')
mkdirSync(ordner, { recursive: true })
for (const art of ['agb', 'datenschutz', 'impressum'] as const) {
  const datei = join(ordner, `${art}.html`)
  writeFileSync(datei, `<!-- ${art}, Stand ${VORLAGE_STAND}, aus src/lib/rechtstext-vorlagen.ts -->\n${VORLAGEN[art]}\n`)
  console.log(`${datei}: ${offeneStellen(VORLAGEN[art])} offene Stellen`)
}
