/**
 * Erzeugt zwei Dateien. `ebmpreise.daten.ts`: zu JEDER Ziffer des EBM den
 * Preis in Euro, wie er in der Gesamtfassung steht (Punktzahl mal
 * Orientierungswert) — für die Anzeige in der Zifferneingabe. Die
 * Versichertenpauschale hat fünf Preise nach Alter; sie werden wie die
 * Prüfzeiten zu 03001–03005.
 *
 * Und `kern/ziffernvorschlag/ebmlegenden.daten.ts`: je
 * Gebührenordnungsposition den Wortlaut des EBM — Leistungslegende,
 * obligater und fakultativer Inhalt, Anmerkungen, Ausschlüsse — samt
 * Punktzahl und Seite der Gesamtfassung.
 *
 * Daraus beantwortet die KI-Frage der Zifferneingabe ihre Fragen, statt im
 * Netz zu suchen (docs/ziffernvorschlag.md), und darin sucht das Feld
 * „Ziffer eintragen".
 *
 * ── Aufruf, einmal je neuer EBM-Fassung (nach `ebm-pruefzeiten.ts`) ─────────
 *   pdftotext -layout EBM.pdf ebm.txt
 *   npx tsx werkzeuge/ebm-legenden.ts ebm.txt
 *
 * ── Welche Kapitel ──────────────────────────────────────────────────────────
 * Nur, was eine Hausarztpraxis abrechnen kann: die arztgruppenübergreifenden
 * Kapitel 1 und 2, das hausärztliche Kapitel 3 und aus dem Bereich IV die
 * Kapitel 30, 33, 35, 37 und 38. Die Kapitel der anderen Fachgruppen bleiben
 * draußen — eine 04230 soll einer Hausärztin gar nicht erst vorgeschlagen
 * werden. Je Ziffer höchstens `MAX_ZEICHEN`; der Rest steht im EBM, die Seite
 * ist angegeben.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { alsZeile, hatInhalt, leseEbmregel } from '../kern/kvabrechnung/ebmregelleser'

const KAPITEL = ['01', '02', '03', '30', '33', '35', '37', '38']
const MAX_ZEICHEN = 3200

const datei = process.argv[2]
if (!datei) {
  console.error('Aufruf: npx tsx werkzeuge/ebm-legenden.ts <ebm.txt>')
  process.exit(1)
}
const zeilen = readFileSync(datei, 'utf8').split('\n')
const ende = zeilen.findIndex((z, i) => i > 5000 && /^\s*3 Angaben für den zur Leistungserbringung/.test(z))
if (ende < 0) {
  console.error('Das Ende des Leistungsteils (Anhang 3) wurde nicht gefunden.')
  process.exit(1)
}

const KOPF = /^ {7,11}(\d{5}) (\S.*)$/
const ABSCHNITT = /^ {5,13}\d{1,2}(?:\.\d+)+\s+\S/
// Die Überschrift eines Kapitels („            20 Gebührenordnungspositionen der Fachärzte für …"): Sie
// trägt keine Abschnittsnummer mit Punkt. Ohne diese Zeile liefe sie in die Legende der letzten Ziffer
// des Kapitels davor — und deren letzter Satz („… nicht neben … berechnungsfähig.") ginge für die
// Regeltabelle verloren. Aufgefallen mit dem EBM 1/2027: Dort endet Kapitel 24 mit der 24212, weil der
// Hygienezuschlag 24215 gestrichen ist.
const KAPITEL_KOPF = /^ {10,14}\d{1,2} [A-ZÄÖÜ]/
const PREIS = /\s{3,}([\d.]+),(\d\d) €\s*$/
const PUNKTE = /\s{3,}([\d.]+) Punkte\s*$/

interface Ziffer {
  seite: number
  punkte: number | null
  /** Alle Preise des Abschnitts in Cent — gewöhnlich einer, bei der Versichertenpauschale fünf. */
  preise: number[]
  zeilen: string[]
  /** Nummer des Abschnitts, in dem die Ziffer steht, z. B. `35.2.1`. */
  abschnitt: string
}
const ziffern = new Map<string, Ziffer>()
let seite = 1
let aktuell: Ziffer | null = null
let abschnitt = ''
// Das Inhaltsverzeichnis nennt die Ziffern auch — der Leistungsteil beginnt
// mit der ersten Kopfzeile, die einen Preis trägt.
let imLeistungsteil = false

for (const roh of zeilen.slice(0, ende)) {
  const fuss = /Seite (\d+) von \d+/.exec(roh)
  if (fuss) {
    seite = Number(fuss[1]) + 1
    continue
  }
  if (!roh.trim() || roh.trim().startsWith('Kassenärztliche Bundesvereinigung')) continue

  const kopf = KOPF.exec(roh)
  if (kopf && (imLeistungsteil || PREIS.test(roh))) {
    imLeistungsteil = true
    // Nur das erste Vorkommen ist die Legende; spätere sind Verweise.
    aktuell = ziffern.has(kopf[1]) ? null : { seite, punkte: null, preise: [], zeilen: [kopf[2].replace(PREIS, '').replace(PUNKTE, '').trim()], abschnitt }
    if (aktuell) {
      ziffern.set(kopf[1], aktuell)
      const preis = PREIS.exec(roh)
      if (preis) aktuell.preise.push(Number(preis[1].replace(/\./g, '')) * 100 + Number(preis[2]))
    }
    continue
  }
  if (KAPITEL_KOPF.test(roh)) {
    aktuell = null
    continue
  }
  if (ABSCHNITT.test(roh)) {
    aktuell = null
    // Im Leistungsteil merken, in welchem Abschnitt wir sind — die Ausschlüsse verweisen darauf.
    if (imLeistungsteil) abschnitt = /^\s*(\d{1,2}(?:\.\d+)+)\s/.exec(roh)?.[1] ?? abschnitt
    continue
  }
  if (!aktuell) continue
  const preis = PREIS.exec(roh)
  if (preis) aktuell.preise.push(Number(preis[1].replace(/\./g, '')) * 100 + Number(preis[2]))
  const punkte = PUNKTE.exec(roh)
  if (punkte && aktuell.punkte === null) aktuell.punkte = Number(punkte[1].replace(/\./g, ''))
  aktuell.zeilen.push(roh.replace(PREIS, '').replace(PUNKTE, '').trim())
}

const sauber = (teile: string[]) =>
  teile
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/(\p{Ll})- (?=\p{Ll})/gu, '$1')
    .trim()

const ausgewaehlt = [...ziffern.entries()].filter(([gop]) => KAPITEL.includes(gop.slice(0, 2))).sort(([a], [b]) => a.localeCompare(b))
if (ausgewaehlt.length < 400 || !ziffern.has('03230') || !ziffern.has('01410')) {
  console.error(`Unplausibel: nur ${ausgewaehlt.length} Ziffern gelesen.`)
  process.exit(1)
}

let gekuerzt = 0
const koerper = ausgewaehlt
  .map(([gop, z]) => {
    let text = sauber(z.zeilen)
    if (text.length > MAX_ZEICHEN) {
      text = `${text.slice(0, MAX_ZEICHEN).replace(/\s\S*$/, '')} […]`
      gekuerzt++
    }
    // Dasselbe für die Punktzahl: Bei mehreren Bewertungen wäre die erste irreführend.
    const punkte = new Set(z.preise).size > 1 ? null : z.punkte
    return `  [${JSON.stringify(gop)}, ${z.seite}, ${punkte ?? 'null'}, ${JSON.stringify(text)}],`
  })
  .join('\n')

writeFileSync(
  'kern/ziffernvorschlag/ebmlegenden.daten.ts',
  `// ERZEUGT von werkzeuge/ebm-legenden.ts aus dem Leistungsteil des EBM — nicht von Hand ändern.
// Spalten: Ziffer, Seite der Gesamtfassung, Punktzahl (oder null), Wortlaut.

export const EBM_LEGENDEN: readonly (readonly [string, number, number | null, string])[] = [
${koerper}
]
`
)

// ── Preise: alle Ziffern, nicht nur die hausärztlichen Kapitel ──────────────
const preise: [string, number][] = []
for (const [gop, z] of [...ziffern.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  if (z.preise.length === 0) continue
  if (z.preise.length === 5 && gop.endsWith('000')) z.preise.forEach((cent, i) => preise.push([`${gop.slice(0, 4)}${i + 1}`, cent]))
  // Mehrere VERSCHIEDENE Preise (nach Alter, nach Variante) und keine fünf
  // Altersklassen: Dann gibt es nicht „den" Preis — lieber keinen als den ersten.
  else if (new Set(z.preise).size === 1) preise.push([gop, z.preise[0]])
}
if (preise.length < 2500 || !preise.some(([gop, cent]) => gop === '03230' && cent > 0) || !preise.some(([gop]) => gop === '03003')) {
  console.error(`Unplausibel: nur ${preise.length} Preise gelesen.`)
  process.exit(1)
}
writeFileSync(
  'kern/ziffernvorschlag/ebmpreise.daten.ts',
  `// ERZEUGT von werkzeuge/ebm-legenden.ts aus dem Leistungsteil des EBM — nicht von Hand ändern.
// Spalten: Ziffer, Preis in Cent laut EBM (Punktzahl mal Orientierungswert).

export const EBM_PREISE: readonly (readonly [string, number])[] = [
${preise.map(([gop, cent]) => `  [${JSON.stringify(gop)}, ${cent}],`).join('\n')}
]
`
)
console.log(`${preise.length} Preise.`)

// ── Regeln: Häufigkeiten und Ausschlüsse ALLER Ziffern, aus dem ungekürzten Wortlaut ──
const abschnittVon = new Map([...ziffern.entries()].map(([gop, z]) => [gop, z.abschnitt]))
const regelzeilen = [...ziffern.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([gop, z]) => alsZeile(gop, new Set(z.preise).size > 1 ? null : z.punkte, leseEbmregel(gop, sauber(z.zeilen)), abschnittVon))
  .filter(hatInhalt)
if (regelzeilen.length < 800) {
  console.error(`Unplausibel: nur ${regelzeilen.length} Ziffern mit lesbaren Regeln.`)
  process.exit(1)
}
writeFileSync(
  'kern/kvabrechnung/ebmregeln.daten.ts',
  `// ERZEUGT von werkzeuge/ebm-legenden.ts aus dem Wortlaut des EBM — nicht von Hand ändern.
// Spalten: Ziffer, Punkte, Häufigkeit (Zahl + f=Behandlungsfall, t=Behandlungstag, k=Krankheitsfall),
// nicht neben … in derselben Sitzung, am Behandlungstag, im Behandlungsfall, im Krankheitsfall, Zuschlag zu.
// Bereiche als „von-bis"; Verweise auf Abschnitte und Kapitel sind schon in Bereiche aufgelöst.

import type { Ebmregelzeile } from './ebmregelleser'

/** Alle Kapitel des EBM. */
export const EBM_REGELN_VOLLSTAENDIG = true

export const EBM_REGELN: readonly Ebmregelzeile[] = [
${regelzeilen.map((z) => `  ${JSON.stringify(z)},`).join('\n')}
]
`
)
console.log(`${regelzeilen.length} Ziffern mit lesbaren Häufigkeiten oder Ausschlüssen (alle Kapitel).`)

const groesse = Math.round(koerper.length / 1024)
console.log(`${ausgewaehlt.length} Ziffern aus den Kapiteln ${KAPITEL.join(', ')} — ${groesse} KB, ${gekuerzt} gekürzt auf ${MAX_ZEICHEN} Zeichen.`)
