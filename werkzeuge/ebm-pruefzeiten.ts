/**
 * Erzeugt `kern/ziffernvorschlag/ebmzeiten.daten.ts` aus dem Anhang 3 des
 * EBM: je Gebührenordnungsposition die Prüfzeit und ihre Eignung.
 *
 * ── Aufruf, einmal je neuer EBM-Fassung ─────────────────────────────────────
 *   1. Den EBM als PDF bei der KBV laden (Gesamtfassung des Quartals).
 *   2. pdftotext -layout EBM.pdf ebm.txt          (aus poppler-utils)
 *   3. npx tsx werkzeuge/ebm-pruefzeiten.ts ebm.txt
 *      (Der Stand steht in der Fußzeile des PDF; von selbst erledigt das
 *      alles `werkzeuge/ebm-aktualisieren.ts`.)
 *   4. Die Zahlen am Ende lesen, `npm test` laufen lassen, das Diff ansehen.
 *
 * Das PDF selbst gehört nicht ins Repository.
 *
 * ── Was das Skript aus der Tabelle macht ────────────────────────────────────
 *   · „./." (keine Angabe einer Prüfzeit)      → 0 Minuten
 *   · Zeilen ganz ohne Werte (die Zuschläge zur Terminvermittlung) → 0, keine Eignung
 *   · Versichertenpauschale 03000 / 04000: Die Tabelle nennt fünf Zeiten nach
 *     Alter und keine für die Ziffer selbst. Daraus werden 03001–03005 und
 *     04001–04005 — die Ziffer ohne Altersklasse bekommt KEINE Zeit.
 *   · Andere Ziffern mit Unterzeilen nach Alter (die Versorgungspauschale
 *     03100): Sind Zeit und Eignung in allen Unterzeilen gleich, gilt das für
 *     die Ziffer. Unterscheiden sie sich, bricht das Skript ab.
 *   · Die Kennzeichen * und ° an Ziffer und Kurzlegende fallen weg.
 *
 * Das Skript bricht ab, wenn eine Zeile mit Ziffer übrig bleibt, die es nicht
 * versteht: Eine stillschweigend ausgelassene Ziffer fehlte später in jeder
 * Summe.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const [datei, gewuenschterStand] = process.argv.slice(2)
if (!datei) {
  console.error('Aufruf: npx tsx werkzeuge/ebm-pruefzeiten.ts <ebm.txt> [Stand, z. B. 1/2026]')
  process.exit(1)
}

const alle = readFileSync(datei, 'utf8').split('\n')
// Jede Seite trägt in der Fußzeile, was sie ist: „Stand 1/2026, erstellt am 01.04.2026".
const fuss = alle.map((z) => /Stand (\d\/\d{4}), erstellt am (\d{2}\.\d{2}\.\d{4})/.exec(z)).find(Boolean)
if (!fuss) {
  console.error('Die Datei trägt keine Fußzeile „Stand …, erstellt am …" — ist das die Gesamtfassung des EBM?')
  process.exit(1)
}
const [, stand, erstellt] = fuss
if (gewuenschterStand && gewuenschterStand !== stand) {
  console.error(`Die Datei ist der EBM ${stand}, nicht ${gewuenschterStand}.`)
  process.exit(1)
}
const beginn = alle.findIndex((z, i) => /^\s*3 Angaben für den zur Leistungserbringung/.test(z) && i > 5000)
const ende = alle.findIndex((z, i) => i > beginn && /^\s*4 Verzeichnis\s+nicht/.test(z))
if (beginn < 0 || ende < 0) {
  console.error('Der Anhang 3 wurde in der Datei nicht gefunden.')
  process.exit(1)
}
const zeilen = alle.slice(beginn, ende)

const EIGNUNG: Record<string, 'T' | 'Q' | 'K'> = { 'Tages- und': 'T', Nur: 'Q', 'Keine Eignung': 'K' }
const WERTE = String.raw`(KA|\d+)\s+(\./\.|\d+)\s+(Keine Eignung|Nur|Tages- und)\s*$`
const VOLL = new RegExp(String.raw`^\s{15,25}(\d{5}[A-Z]?)\*?\s+(.*?)\s{2,}` + WERTE)
const NUR_ZIFFER = /^\s{15,25}(\d{5}[A-Z]?)\*?\s+(\S.*?)\s*$/
const UNTERZEILE = new RegExp(String.raw`^\s{26,}(\S.*?)\s{2,}` + WERTE)
const RAUSCHEN = /^(Stand \d|Kassenärztliche Bundesvereinigung|GOP$|1\)\s+Kurzlegende|zeit in|Minuten|2\) Minuten)/

interface Zeile {
  gop: string
  text: string
  minuten: number
  eignung: 'T' | 'Q' | 'K'
}
const ergebnis: Zeile[] = []
const sauber = (text: string) => text.replace(/°+/g, '').replace(/\s+/g, ' ').replace(/- (?=[a-zäöü])/g, '').trim()
const minuten = (wert: string) => (wert === './.' ? 0 : Number(wert))

let aktuell: Zeile | null = null
/** Eine Ziffer, deren Zeile keine Werte trägt — mit ihren Unterzeilen. */
let offen: { gop: string; text: string; unter: Zeile[] } | null = null
let ohneWerte = 0
let nachAlter = 0
let einheitlich = 0

function schliesseOffene() {
  if (!offen) return
  if (offen.unter.length === 0) {
    ergebnis.push({ gop: offen.gop, text: offen.text, minuten: 0, eignung: 'K' })
    ohneWerte++
  } else if (offen.unter.length === 5 && offen.gop.endsWith('000')) {
    offen.unter.forEach((u, i) => ergebnis.push({ ...u, gop: `${offen!.gop.slice(0, 4)}${i + 1}`, text: `${offen!.text} (${u.text})` }))
    nachAlter++
  } else if (offen.unter.every((u) => u.minuten === offen!.unter[0].minuten && u.eignung === offen!.unter[0].eignung)) {
    // Unterzeilen nach Alter, die sich in Zeit und Eignung nicht unterscheiden
    // (die Versorgungspauschale 03100): eine Zeile für die Ziffer genügt.
    ergebnis.push({ gop: offen.gop, text: offen.text, minuten: offen.unter[0].minuten, eignung: offen.unter[0].eignung })
    einheitlich++
  } else {
    console.error(`Unverstanden: ${offen.gop} „${offen.text}“ mit ${offen.unter.length} Unterzeilen:`)
    for (const u of offen.unter) console.error(`   · „${u.text}“ — ${u.minuten} Min., ${u.eignung}`)
    process.exit(1)
  }
  offen = null
}

for (const roh of zeilen) {
  const text = roh.trim()
  if (!text || RAUSCHEN.test(text)) continue

  const voll = VOLL.exec(roh)
  if (voll) {
    schliesseOffene()
    aktuell = { gop: voll[1], text: voll[2], minuten: minuten(voll[4]), eignung: EIGNUNG[voll[5]] }
    ergebnis.push(aktuell)
    continue
  }
  const kopf = NUR_ZIFFER.exec(roh)
  if (kopf) {
    schliesseOffene()
    aktuell = null
    offen = { gop: kopf[1], text: kopf[2], unter: [] }
    continue
  }
  if (offen) {
    const unter = UNTERZEILE.exec(roh)
    if (unter) offen.unter.push({ gop: '', text: unter[1], minuten: minuten(unter[3]), eignung: EIGNUNG[unter[4]] })
    else if (text !== 'Quartalsprofil') {
      const fortsetzung = text.replace(/\s{2,}Quartalsprofil$/, '')
      const letzte = offen.unter[offen.unter.length - 1]
      if (letzte) letzte.text += ` ${fortsetzung}`
      else offen.text += ` ${fortsetzung}`
    }
    continue
  }
  if (aktuell && text !== 'Quartalsprofil') aktuell.text += ` ${text.replace(/\s{2,}Quartalsprofil$/, '')}`
}
schliesseOffene()

const doppelt = ergebnis.filter((z, i) => ergebnis.findIndex((x) => x.gop === z.gop) !== i)
if (doppelt.length > 0 || ergebnis.length < 2000) {
  console.error(`Unplausibel: ${ergebnis.length} Ziffern, doppelt: ${doppelt.map((d) => d.gop).join(', ')}`)
  process.exit(1)
}

ergebnis.sort((a, b) => a.gop.localeCompare(b.gop))
const koerper = ergebnis.map((z) => `  [${JSON.stringify(z.gop)}, ${JSON.stringify(sauber(z.text).slice(0, 90))}, ${z.minuten}, '${z.eignung}'],`).join('\n')
writeFileSync(
  'kern/ziffernvorschlag/ebmzeiten.daten.ts',
  `// ERZEUGT von werkzeuge/ebm-pruefzeiten.ts aus dem Anhang 3 des EBM — nicht von Hand ändern.
// Spalten: Ziffer, Kurzlegende, Prüfzeit in Minuten, Eignung (T = Tages- und
// Quartalsprofil, Q = nur Quartalsprofil, K = keine Eignung).

export const EBM_STAND = ${JSON.stringify(stand)}
/** Wann die KBV diese Fassung erzeugt hat — sie gibt ein Quartal gelegentlich berichtigt neu heraus. */
export const EBM_ERSTELLT = ${JSON.stringify(erstellt)}

export const EBM_ZEILEN: readonly (readonly [string, string, number, 'T' | 'Q' | 'K'])[] = [
${koerper}
]
`
)
const je = (e: string) => ergebnis.filter((z) => z.eignung === e).length
console.log(`${ergebnis.length} Ziffern, Stand ${stand}: ${je('T')} Tages- und Quartalsprofil, ${je('Q')} nur Quartalsprofil, ${je('K')} keine Eignung.`)
console.log(`${ohneWerte} Zeilen ohne Werte als „keine Eignung" übernommen, ${nachAlter} Versichertenpauschalen nach Alter aufgeteilt, ${einheitlich} mit einheitlichen Unterzeilen.`)
