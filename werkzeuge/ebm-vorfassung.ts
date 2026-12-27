/**
 * Hält fest, was in der bisherigen Fassung des EBM anders war als in der neu
 * hinterlegten — in `kern/ziffernvorschlag/ebmvorfassung.daten.ts`. Daraus
 * prüft das Programm ein altes Quartal nach dem EBM, der damals galt
 * (`kern/ziffernvorschlag/ebmvorfassung.ts`).
 *
 * ── Aufruf ──────────────────────────────────────────────────────────────────
 * Von selbst aus `werkzeuge/ebm-aktualisieren.ts`, sobald die KBV ein neues
 * Quartal herausgibt — NACHDEM die neuen Daten erzeugt sind, mit den
 * bisherigen Dateien als Argument:
 *
 *   npx tsx werkzeuge/ebm-vorfassung.ts <alt: ebmzeiten.daten.ts> <alt: ebmpreise.daten.ts> <alt: ebmregeln.daten.ts>
 *
 * Von Hand (die alten Dateien aus Git):
 *   git show <commit>:kern/ziffernvorschlag/ebmzeiten.daten.ts > /tmp/zeiten.ts   (ebenso die beiden anderen)
 *
 * Gibt es zur bisherigen Fassung schon einen Eintrag, wird er ersetzt; die
 * Einträge älterer Fassungen bleiben. Ist die bisherige Fassung dieselbe wie
 * die neue (die KBV hat ein Quartal nur berichtigt), geschieht nichts.
 */
import { existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { EbmVorfassung, Regelzeile, Zeitzeile } from '../kern/ziffernvorschlag/ebmvorfassung'

const ZIEL = 'kern/ziffernvorschlag/ebmvorfassung.daten.ts'
const [altZeiten, altPreise, altRegeln] = process.argv.slice(2)
if (!altZeiten || !altPreise || !altRegeln) {
  console.error('Aufruf: npx tsx werkzeuge/ebm-vorfassung.ts <alt: ebmzeiten.daten.ts> <alt: ebmpreise.daten.ts> <alt: ebmregeln.daten.ts>')
  process.exit(1)
}
const lade = (datei: string) => import(pathToFileURL(resolve(datei)).href)

async function hauptprogramm() {
  const [az, ap, ar, nz, np, nr] = await Promise.all([altZeiten, altPreise, altRegeln, 'kern/ziffernvorschlag/ebmzeiten.daten.ts', 'kern/ziffernvorschlag/ebmpreise.daten.ts', 'kern/kvabrechnung/ebmregeln.daten.ts'].map(lade))
  const stand: string = az.EBM_STAND
  if (!/^[1-4]\/\d{4}$/.test(stand)) throw new Error(`Die bisherige Datei nennt keinen Stand („${stand}“).`)
  if (stand === nz.EBM_STAND) {
    console.log(`Bisher und neu ist der EBM ${stand} — keine Vorfassung festzuhalten.`)
    return
  }

  const zeitenNeu = new Map<string, Zeitzeile>((nz.EBM_ZEILEN as Zeitzeile[]).map((z) => [z[0], z]))
  const zeitenAlt = new Map<string, Zeitzeile>((az.EBM_ZEILEN as Zeitzeile[]).map((z) => [z[0], z]))
  const preiseNeu = new Map<string, number>(np.EBM_PREISE)
  const preiseAlt = new Map<string, number>(ap.EBM_PREISE)
  const regelnNeu = new Map<string, Regelzeile>((nr.EBM_REGELN as Regelzeile[]).map((z) => [z[0], z]))
  const regelnAlt = new Map<string, Regelzeile>((ar.EBM_REGELN as Regelzeile[]).map((z) => [z[0], z]))

  const eintrag: EbmVorfassung = {
    stand,
    bis: `${stand.slice(2)}-${stand[0]}`,
    // Entfallen — oder mit anderer Prüfzeit oder Eignung. Eine nur umformulierte Kurzlegende zählt nicht.
    zeiten: [...zeitenAlt.values()].filter((z) => {
      const neu = zeitenNeu.get(z[0])
      return !neu || neu[2] !== z[2] || neu[3] !== z[3]
    }),
    preise: [...preiseAlt].filter(([gop]) => !preiseNeu.has(gop)),
    regeln: [...regelnAlt.values()].filter((z) => JSON.stringify(regelnNeu.get(z[0])) !== JSON.stringify(z)),
    neu: [...new Set([...zeitenNeu.keys(), ...preiseNeu.keys()])].filter((gop) => !zeitenAlt.has(gop) && !preiseAlt.has(gop)).sort(),
    ohneRegel: [...regelnNeu.keys()].filter((gop) => !regelnAlt.has(gop)).sort(),
  }

  const bisherige: EbmVorfassung[] = existsSync(ZIEL) ? [...(await lade(ZIEL)).EBM_VORFASSUNGEN] : []
  const alle = [eintrag, ...bisherige.filter((v) => v.stand !== stand)].sort((a, b) => b.bis.localeCompare(a.bis))
  const zeilen = (liste: readonly unknown[]) => (liste.length === 0 ? '[]' : `[\n${liste.map((z) => `      ${JSON.stringify(z)},`).join('\n')}\n    ]`)
  writeFileSync(
    ZIEL,
    `// ERZEUGT von werkzeuge/ebm-vorfassung.ts — nicht von Hand ändern.
// Je frühere Fassung des EBM nur das, was in ihr ANDERS war als in der Fassung danach
// (kern/ziffernvorschlag/ebmvorfassung.ts): entfallene oder geänderte Zeilen des Anhangs 3 und der
// Regeltabelle, Preise der entfallenen Ziffern, und die Ziffern, die es damals noch nicht gab.

import type { EbmVorfassung } from './ebmvorfassung'

export const EBM_VORFASSUNGEN: readonly EbmVorfassung[] = [
${alle
  .map(
    (v) => `  {
    stand: ${JSON.stringify(v.stand)},
    bis: ${JSON.stringify(v.bis)},
    zeiten: ${zeilen(v.zeiten)},
    preise: ${zeilen(v.preise)},
    regeln: ${zeilen(v.regeln)},
    neu: ${JSON.stringify(v.neu)},
    ohneRegel: ${JSON.stringify(v.ohneRegel)},
  },`
  )
  .join('\n')}
]
`
  )
  console.log(`Vorfassung ${stand}: ${eintrag.zeiten.length} Zeilen des Anhangs 3 und ${eintrag.regeln.length} Regelzeilen entfallen oder geändert, ${eintrag.neu.length} Ziffern neu. Hinterlegt sind ${alle.map((v) => v.stand).join(', ')}.`)
}

void hauptprogramm().catch((fehler) => {
  console.error(`ABBRUCH: ${fehler instanceof Error ? fehler.message : fehler}`)
  process.exit(1)
})
