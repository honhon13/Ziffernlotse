// Erzeugt erfundene Probeabrechnungen für `probe-speicher.cjs` — mit dem Testwerkzeug der Anwendung.
//   node probe-dateien.mjs <Zielordner>
import { buildSync } from 'esbuild'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const hier = dirname(fileURLToPath(import.meta.url))
const ziel = process.argv[2]
mkdirSync(ziel, { recursive: true })
const werkzeug = join(ziel, 'testhilfe.cjs')
buildSync({ entryPoints: [join(hier, '..', 'kern', 'kvabrechnung', 'testhilfe.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: werkzeug, logLevel: 'silent' })
const { baueTestdatei } = createRequire(import.meta.url)(werkzeug)

const datei = (name, quartal, tag, gops, nachname) =>
  writeFileSync(join(ziel, name), baueTestdatei([{ patientennummer: '7', name: nachname, vorname: 'Probe', quartal, geburtsdatum: '1960-01-01', leistungen: gops.map((gop) => ({ datum: tag, gop })), diagnosen: [['J06.9', 'G']] }]), 'latin1')

datei('alt.CON', '2026-4', '2026-11-02', ['03004'], 'Erfundenalt')
datei('neu.CON', '2026-4', '2026-11-02', ['03004', '03004'], 'Erfundenneu')
datei('q3.CON', '2026-3', '2026-08-03', ['03004'], 'Erfundenalt')
