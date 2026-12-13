// Baut, was das Programm vor dem Start braucht:
//
//   app/programm.js     die Oberfläche samt Leser und Regelwerk aus `kern/` —
//                       EINE Datei für das Fenster
//   erzeugt/kern.cjs    was der Hauptprozess aus `kern/` braucht (Lizenzprüfung)
//   app/stand.json      welche EBM-Fassung in diesem Bau steckt und unter
//                       welcher Adresse der Produktdienst zu erreichen ist
//
// ── Die Adresse des Dienstes ────────────────────────────────────────────────
// `ZIFFERNLOTSE_DIENST` (im Workflow: die Repository-Variable gleichen Namens),
// zum Beispiel https://ziffernlotse.de. Fehlt sie, baut das Programm trotzdem:
// Es prüft dann wie gewohnt lokal, sucht aber nicht nach Updates und kennt
// kein Kundenkonto. (Der KI-Lotse läuft auf dem Rechner und braucht den Dienst nicht.)
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const hier = dirname(fileURLToPath(import.meta.url))
const version = process.env.PROGRAMM_VERSION || JSON.parse(readFileSync(join(hier, 'package.json'), 'utf8')).version

await build({
  entryPoints: [join(hier, 'src', 'oberflaeche.ts')],
  outfile: join(hier, 'app', 'programm.js'),
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  minify: true,
  legalComments: 'none',
  define: { PROGRAMM_VERSION: JSON.stringify(version) },
})
writeFileSync(join(hier, 'app', 'version.txt'), `${version}\n`)

mkdirSync(join(hier, 'erzeugt'), { recursive: true })
await build({
  entryPoints: [join(hier, 'src', 'kern.ts')],
  outfile: join(hier, 'erzeugt', 'kern.cjs'),
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node20',
  legalComments: 'none',
})

// Welche EBM-Fassung in diesem Bau steckt — der Hauptprozess vergleicht sie mit der einer angebotenen Version.
const ebmdaten = readFileSync(join(hier, '..', 'kern', 'ziffernvorschlag', 'ebmzeiten.daten.ts'), 'utf8')
const ebm = { stand: /^export const EBM_STAND = "(.*)"$/m.exec(ebmdaten)?.[1] ?? null, erstellt: /^export const EBM_ERSTELLT = "(.*)"$/m.exec(ebmdaten)?.[1] ?? null }
if (!ebm.stand || !ebm.erstellt) throw new Error('Die EBM-Fassung ließ sich nicht lesen.')

let dienst = (process.env.ZIFFERNLOTSE_DIENST || '').trim().replace(/\/+$/, '') || null
if (dienst && !/^https:\/\/[a-z0-9.-]+$/i.test(dienst)) throw new Error(`ZIFFERNLOTSE_DIENST muss eine https-Adresse ohne Pfad sein, nicht „${dienst}".`)
// Nur für Staging-Bauten (Kanal beta): zusätzliche öffentliche Lizenzschlüssel, siehe kern/produkt/zusatzschluessel.ts.
const lizenzZusatz = (process.env.ZIFFERNLOTSE_LIZENZ_ZUSATZ || '').split(',').map((s) => s.trim()).filter(Boolean)
for (const s of lizenzZusatz) if (!/^[A-Za-z0-9+/]{43}=$/.test(s)) throw new Error(`ZIFFERNLOTSE_LIZENZ_ZUSATZ: kein öffentlicher Lizenzschlüssel: „${s.slice(0, 60)}".`)
writeFileSync(join(hier, 'app', 'stand.json'), `${JSON.stringify(lizenzZusatz.length ? { ebm, dienst, lizenzZusatz } : { ebm, dienst })}\n`)
console.log(`Gebaut: Version ${version}, EBM ${ebm.stand}, Dienst ${dienst ?? '— (keine Updates, kein Kundenkonto)'}${lizenzZusatz.length ? `, ${lizenzZusatz.length} zusätzliche(r) Lizenzschlüssel (Staging)` : ''}.`)
