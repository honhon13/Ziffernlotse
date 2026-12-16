// Erzeugt erfundene Probeabrechnungen für die Proben im echten Fenster — mit dem Testwerkzeug der Anwendung.
//   node probe-dateien.mjs <Zielordner>
//
//   alt.CON, neu.CON, q3.CON   einzelne Dateien
//   paket-v1/  4 Quartale 4/2025 – 3/2026; Patient 1 hat die Versichertenpauschale in 3/2026 doppelt
//   paket-v2/  dieselben Quartale, korrigiert: Patient 1 richtig, dafür Patient 3 doppelt
//   paket-v3/  4 Quartale 1/2026 – 4/2026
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

// ── CON-Pakete ───────────────────────────────────────────────────────────────
const tagIm = (q) => {
  const [jahr, n] = q.split('-')
  return `${jahr}-${String((Number(n) - 1) * 3 + 2).padStart(2, '0')}-03`
}
const paketdatei = (q, doppelt, letztes) =>
  baueTestdatei(
    ['1', '2', '3', '4', '5'].map((nr) => ({
      patientennummer: nr,
      name: `Erfunden${nr}`,
      vorname: 'Probe',
      quartal: q,
      geburtsdatum: '1950-01-01',
      leistungen: (q === letztes && nr === doppelt ? ['03000', '03000'] : ['03000']).map((gop) => ({ datum: tagIm(q), gop })),
      diagnosen: [['E11.9', 'G']],
    }))
  )
const paket = (ordner, quartale, doppelt, stand) => {
  mkdirSync(join(ziel, ordner), { recursive: true })
  for (const q of quartale) writeFileSync(join(ziel, ordner, `Z0100_${q}_${stand}.CON`), paketdatei(q, doppelt, quartale.at(-1)), 'latin1')
}
paket('paket-v1', ['2025-4', '2026-1', '2026-2', '2026-3'], '1', '01.12.2026_09.00')
paket('paket-v2', ['2025-4', '2026-1', '2026-2', '2026-3'], '3', '05.12.2026_10.15')
paket('paket-v3', ['2026-1', '2026-2', '2026-3', '2026-4'], '2', '05.12.2026_11.30')

// paket-tag/  die letzten 4 Quartale bis heute; am Ersten des laufenden Quartals je Patient 2 × 03230 (Tagesprofil der Zifferneingabe);
//             dazu zwei gleichnamige Patienten „Gleichname, Probe“ (Nr. 6 und 7, verschiedene Geburtsdaten) nur in den Vorquartalen
const heute = new Date()
const quartale = [3, 2, 1, 0].map((zurueck) => {
  const n = heute.getUTCFullYear() * 4 + Math.floor(heute.getUTCMonth() / 3) - zurueck
  return `${Math.floor(n / 4)}-${(n % 4) + 1}`
})
const ersterTag = (q) => `${q.split('-')[0]}-${String((Number(q.split('-')[1]) - 1) * 3 + 1).padStart(2, '0')}-01`
mkdirSync(join(ziel, 'paket-tag'), { recursive: true })
for (const q of quartale) {
  const inhalt = baueTestdatei(
    ['1', '2', '3', '4', '5'].map((nr) => ({
      patientennummer: nr,
      name: `Erfunden${nr}`,
      vorname: 'Probe',
      quartal: q,
      geburtsdatum: '1950-01-01',
      leistungen: ['03000', '03230', '03230'].map((gop) => ({ datum: ersterTag(q), gop })),
      diagnosen: [['E11.9', 'G']],
    })).concat(
      q === quartale[3]
        ? []
        : [
            ['6', '1960-02-01'],
            ['7', '1985-07-01'],
          ].map(([nr, geburtsdatum]) => ({ patientennummer: nr, name: 'Gleichname', vorname: 'Probe', quartal: q, geburtsdatum, leistungen: [{ datum: ersterTag(q), gop: '03000' }], diagnosen: [['J06.9', 'G']] }))
    )
  )
  writeFileSync(join(ziel, 'paket-tag', `Z0100_${q}.CON`), inhalt, 'latin1')
}
