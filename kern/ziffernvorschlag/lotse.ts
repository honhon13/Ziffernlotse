import { region as regionVon } from '../produkt/regionen'
import { ebmPreisCent } from './ebmpreise'
import { fundstelle, legende, sucheEbm } from './ebmsuche'
import { EBM_STAND } from './ebmzeiten'
import { alsEuro } from './zeitprofil'

/**
 * Der KI-Lotse in der Zifferneingabe: was das kleine Sprachmodell auf dem
 * Rechner der Praxis zu lesen bekommt.
 *
 * ── Die Regelprüfung rechnet, das Modell erklärt ────────────────────────────
 * Welche Ziffern fehlen, erlaubt sind oder in Frage kommen, steht schon fest,
 * bevor das Modell gefragt wird: Es sind die Vorschläge der Regelprüfung
 * (`patientenvorschlag.ts`, dieselben Regeln wie die Prüfung). Das Modell
 * bekommt sie mitsamt Begründung, Fundstelle und dem Wortlaut der Ziffern aus
 * dem hinterlegten EBM und soll sie in einfachen Worten erklären. Es ist nicht
 * auf den EBM trainiert — so gilt immer der EBM, der im Programm steckt, und
 * ein neuer EBM braucht kein neues Modell.
 *
 * ── Was hineingeht ──────────────────────────────────────────────────────────
 * Alter, Geschlecht, Diagnosen (ICD) und Ziffern — keine Namen, keine
 * Patientennummer, kein Geburtsdatum. Das Modell läuft ohnehin auf dem
 * Rechner; es braucht sie nur nicht.
 *
 * ── Kleine Modelle, kurze Auszüge ───────────────────────────────────────────
 * Ein Modell mit zwei Milliarden Parametern liest langsam und verliert sich in
 * langen Texten. Die Anweisung ist darum knapp, jeder EBM-Auszug gekürzt und
 * die ganze Anfrage begrenzt (`MAX_SYSTEM`).
 */

/** Ein Vorschlag der Regelprüfung, wie der Lotse ihn kennt. */
export interface Lotsenvorschlag {
  gop: string
  /** „Impfung · Grippeimpfung möglich" */
  titel: string
  /** Die Begründung der Regel. */
  text: string
  fundstelle: string
  /** Nur aus kurzer Vorgeschichte geschlossen. */
  unsicher: boolean
}

export interface Lotsenkontext {
  /** Behandlungstag `JJJJ-MM-TT`. */
  tag: string
  /** KV-Bezirk (id aus `regionen.ts`). */
  region: string
  patient: null | {
    alter: number | null
    geschlecht: string | null
    diagnosen: { icd: string; sicherheit: string | null; dauer: boolean }[]
    /** Ziffern, die am Tag schon bei ihr stehen (CON-Datei und eigene Einträge). */
    heute: string[]
  }
  /** Was gerade für den Kontakt ausgewählt ist. */
  auswahl: { gop: string; titel: string }[]
  vorschlaege: Lotsenvorschlag[]
  pruefzeit: null | {
    arzt: string | null
    tag: string
    quartal: string
    grenze: string
    hochrechnung: string | null
    tageUeber12: number
  }
}

export type Anlass = { art: 'erklaeren'; gop: string } | { art: 'frage'; text: string }

export interface Lotsennachricht {
  rolle: 'nutzer' | 'assistent'
  text: string
}

/** So viele Zeichen darf die Anweisung samt Angaben haben (der Hauptprozess nimmt bis 16.000). */
export const MAX_SYSTEM = 12_000
/** So lang darf eine Frage sein. */
export const MAX_FRAGE = 1_500
/** So viele Beiträge des Gesprächs gehen mit — ältere fallen weg. */
export const MAX_VERLAUF = 8
const MAX_AUSZUEGE = 7
const MAX_AUSZUG = 700

const TT_MM_JJJJ = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}`

const SICHERHEIT: Record<string, string> = { G: 'gesichert', V: 'Verdacht', Z: 'Zustand nach', A: 'Ausschluss' }
const GESCHLECHT: Record<string, string> = { W: 'weiblich', M: 'männlich', D: 'divers', X: 'unbestimmt' }

/** Der Satz, der in der Unterhaltung als Frage steht. */
export function anlasstext(anlass: Anlass, kontext: Lotsenkontext): string {
  if (anlass.art === 'frage') return anlass.text.trim().slice(0, MAX_FRAGE)
  const v = kontext.vorschlaege.find((x) => x.gop === anlass.gop)
  const titel = v ? v.titel.replace(/^[^·]*·\s*/, '') : ''
  return `Erkläre den Vorschlag ${anlass.gop}${titel ? ` (${titel})` : ''}: Warum kommt er heute bei diesem Patienten in Frage, und was muss dafür erbracht und dokumentiert sein?`
}

/** Die Bewertung laut EBM als Text — „15,51 € laut EBM" — oder nichts. */
export function preistext(gop: string): string | null {
  const cent = ebmPreisCent(gop)
  return cent === null ? null : `${alsEuro(cent)} laut EBM`
}

/** Ziffern, nach denen gefragt wird: genannt oder über die Suche im hinterlegten EBM. */
function gefragteZiffern(texte: readonly string[], mitSuche: string | null, region: string): string[] {
  const genannt = texte.flatMap((t) => t.toUpperCase().match(/\b\d{5}[A-Z]?\b/g) ?? [])
  const gesucht = mitSuche ? sucheEbm(mitSuche.split(/\s+/), 3, region).map((l) => l.gop) : []
  return [...genannt, ...gesucht]
}

function auszug(gop: string, region: string): string | null {
  const l = legende(gop, region)
  if (!l) return null
  const text = l.text.length > MAX_AUSZUG ? `${l.text.slice(0, MAX_AUSZUG).replace(/\s+\S*$/, '')} …` : l.text
  const preis = preistext(l.gop)
  return `[${fundstelle(l)}${preis ? ` · ${preis}` : ''}]\n${l.gop}: ${text}`
}

/** Die Anweisung an das Modell — mit allen Angaben, die es braucht, und keinen anderen. */
export function systemanweisung(kontext: Lotsenkontext, gefragt: readonly string[] = []): string {
  const r = regionVon(kontext.region)
  const kv = r ? `KV ${r.name}` : 'KV'
  const teile: string[] = [
    `Du bist der KI-Lotse im Programm Ziffernlotse. Du hilfst einer Hausarztpraxis (${kv}) bei der Abrechnung nach dem EBM ${EBM_STAND}. Antworte immer auf Deutsch.`,
    [
      'Regeln:',
      '- Welche Ziffern in Frage kommen, hat die Regelprüfung des Programms schon berechnet (unten „Vorschläge der Regelprüfung“). Übernimm diese Ergebnisse und erkläre sie.',
      '- Stütze dich nur auf die Angaben und EBM-Auszüge unten. Erfinde keine Ziffern, Punktzahlen, Beträge oder Regeln. Steht etwas nicht darin, sag das offen.',
      '- Es darf nur abgerechnet werden, was erbracht und in der Akte dokumentiert ist. Gib keine Tipps, mehr abzurechnen als geleistet wurde.',
      '- Antworte kurz: höchstens fünf Sätze oder fünf Stichpunkte. Schreibe Ziffern fett, zum Beispiel **03220**. Keine Überschriften.',
      '- Schließe mit einer Zeile „Quelle: …“ und der Fundstelle aus den Angaben.',
    ].join('\n'),
  ]

  const angaben: string[] = [`Behandlungstag: ${TT_MM_JJJJ(kontext.tag)}`]
  const p = kontext.patient
  if (p) {
    const person = [p.alter !== null ? `${p.alter} Jahre` : null, p.geschlecht ? (GESCHLECHT[p.geschlecht.toUpperCase()] ?? null) : null].filter(Boolean).join(', ')
    angaben.push(`Patient: ${person || 'Alter unbekannt'}`)
    if (p.diagnosen.length > 0) angaben.push(`Diagnosen: ${p.diagnosen.slice(0, 12).map((d) => `${d.icd}${d.sicherheit && SICHERHEIT[d.sicherheit] ? ` (${SICHERHEIT[d.sicherheit]}${d.dauer ? ', Dauerdiagnose' : ''})` : d.dauer ? ' (Dauerdiagnose)' : ''}`).join('; ')}`)
    angaben.push(`Heute schon abgerechnet: ${p.heute.length > 0 ? p.heute.join(', ') : 'nichts'}`)
  } else {
    angaben.push('Patient: keiner gewählt')
  }
  if (kontext.auswahl.length > 0) angaben.push(`Gerade ausgewählt: ${kontext.auswahl.map((a) => `${a.gop}${a.titel ? ` (${a.titel.slice(0, 60)})` : ''}`).join(', ')}`)
  if (kontext.pruefzeit) {
    const z = kontext.pruefzeit
    angaben.push(`Prüfzeiten${z.arzt ? ` ${z.arzt}` : ''}: am Tag ${z.tag} (Grenze 12 Std.), im Quartal ${z.quartal} von ${z.grenze}${z.hochrechnung ? `, hochgerechnet auf das Quartalsende ${z.hochrechnung}` : ''}, Tage über 12 Stunden: ${z.tageUeber12}`)
  }
  teile.push(`Angaben:\n${angaben.join('\n')}`)

  if (kontext.vorschlaege.length > 0) {
    teile.push(
      `Vorschläge der Regelprüfung:\n${kontext.vorschlaege
        .slice(0, 8)
        .map((v) => `- **${v.gop}** ${v.titel}: ${v.text} [${v.fundstelle}${preistext(v.gop) ? ` · ${preistext(v.gop)}` : ''}]${v.unsicher ? ' (nur aus kurzer Vorgeschichte geschlossen)' : ''}`)
        .join('\n')}`
    )
  } else if (p) {
    teile.push('Vorschläge der Regelprüfung: keine — für diesen Patienten kommt laut Regelprüfung heute nichts Zusätzliches in Frage.')
  }

  // Die gefragten Ziffern zuerst, dann die Vorschläge, dann die Auswahl — je Ziffer ein Auszug.
  const ziffern = [...new Set([...gefragt, ...kontext.vorschlaege.map((v) => v.gop), ...kontext.auswahl.map((a) => a.gop)])].slice(0, MAX_AUSZUEGE)
  const auszuege = ziffern.map((g) => auszug(g, kontext.region)).filter((a): a is string => a !== null)
  let system = teile.join('\n\n')
  if (auszuege.length > 0) {
    system += '\n\nEBM-Auszüge:'
    for (const a of auszuege) {
      if (system.length + a.length + 2 > MAX_SYSTEM) break
      system += `\n${a}`
    }
  }
  return system.slice(0, MAX_SYSTEM)
}

/**
 * Die ganze Anfrage an das Modell: Anweisung mit Angaben und das Gespräch, die
 * jüngste Frage zuletzt. `verlauf` enthält die neue Frage schon.
 */
export function baueAnfrage(kontext: Lotsenkontext, verlauf: readonly Lotsennachricht[], anlass: Anlass): { system: string; nachrichten: Lotsennachricht[] } {
  const nachrichten = verlauf
    .filter((n) => n.text.trim() !== '')
    .slice(-MAX_VERLAUF)
    .map((n) => ({ rolle: n.rolle, text: n.text.slice(0, n.rolle === 'nutzer' ? MAX_FRAGE : 6000) }))
  // Beginnt der gekürzte Verlauf mit einer Antwort, fällt sie weg — das Modell erwartet zuerst eine Frage.
  while (nachrichten.length > 1 && nachrichten[0].rolle !== 'nutzer') nachrichten.shift()
  const letzte = nachrichten.at(-1)?.text ?? ''
  const gefragt = anlass.art === 'erklaeren' ? [anlass.gop] : gefragteZiffern([letzte], letzte, kontext.region)
  return { system: systemanweisung(kontext, gefragt), nachrichten }
}

/** Ziffern, die in einer Antwort fett stehen und die die Regelprüfung vorgeschlagen hat — nur die bekommen einen Knopf. */
export function vorgeschlageneInAntwort(antwort: string, kontext: Lotsenkontext): string[] {
  const fett = [...antwort.matchAll(/\*\*(\d{5}[A-Z]?)\*\*/g)].map((m) => m[1])
  const erlaubt = new Set(kontext.vorschlaege.map((v) => v.gop))
  return [...new Set(fett.filter((g) => erlaubt.has(g)))]
}
