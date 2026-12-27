import { region as regionVon } from '../produkt/regionen'
import { ebmPreisCent } from './ebmpreise'
import { fundstelle, legende } from './ebmsuche'
import { EBM_STAND, gestrichen } from './ebmzeiten'
import { alterstext, ausgeschlosseneZiffern, ausschlussfakten, ausschlusstext, kurztitel, verstehe, zifferfakten, ziffernNachAlter, type Altersangabe, type Frageverstaendnis } from './lotsenwissen'
import { alsEuro } from './zeitprofil'

/**
 * Der KI-Lotse in der Zifferneingabe: was er antwortet und was das kleine
 * Sprachmodell auf dem Rechner der Praxis dafür zu lesen bekommt.
 *
 * ── Das Programm schlägt nach, das Modell formuliert ────────────────────────
 * Jede Frage geht zuerst an `lotsenwissen.ts`: Wonach wird gefragt, und was
 * steht dazu in den Daten des Programms? Danach gibt es drei Wege (`plane`):
 *
 *   fertig   Die Antwort steht fest und kommt ohne Modell: die Liste der
 *            Regelprüfung („Was kann ich bei diesem Patienten noch setzen?"),
 *            die Liste der Altersgrenzen („ab 35"), und „dazu steht nichts in
 *            den Daten". Ein Modell, das hier nichts zu lesen bekäme, würde raten.
 *   modell   Zu einer Ziffer oder Leistung liegen Fakten vor (Wortlaut,
 *            Mindestdauer, Höchstzahl, Altersgrenze, Preis, Fundstelle). Das
 *            Modell bekommt genau diese und beantwortet die Frage daraus. Die
 *            Fakten stehen als Karten über seiner Antwort — vom Programm, nicht
 *            von ihm.
 *   modell   Die Lage in der Eingabe (Vorschläge erklären, Auswahl, Prüfzeit):
 *            wie bisher mit den Vorschlägen der Regelprüfung.
 *
 * ── Keine erfundenen Ziffern ────────────────────────────────────────────────
 * Das Modell ist nicht auf den EBM trainiert — so gilt immer der EBM, der im
 * Programm steckt. Nach der Antwort prüft `unbelegteZiffern`: Jede fünfstellige
 * Nummer darin muss in dem stehen, was das Modell zu lesen bekam. Sonst wird
 * die Antwort nicht gezeigt.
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
  /** Der Tag `JJJJ-MM-TT`, auf den die Regel die Ziffer legt — `null`: der gewählte Behandlungstag. */
  eintragstag?: string | null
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
  /**
   * Warum es keine Vorschläge gibt, wenn ein Patient gewählt ist: `ohneDaten` — kein Geburtsdatum bekannt
   * (neu angelegt). Fehlt die Angabe, hat die Regelprüfung geurteilt.
   */
  vorschlagslage?: 'ohneDaten' | 'geprueft'
  /** Ältestes geladenes Quartal, das in die Vorschläge eingeht („3/2026") — `null`: nur das laufende. */
  vorgeschichteSeit?: string | null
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
      '- Stütze dich nur auf die Angaben und EBM-Auszüge unten. Nenne nur Ziffern, die unten stehen. Erfinde keine Ziffern, Punktzahlen, Beträge oder Regeln. Steht etwas nicht darin, sag das offen.',
      '- Es darf nur abgerechnet werden, was erbracht und in der Akte dokumentiert ist. Gib keine Tipps, mehr abzurechnen als geleistet wurde.',
      '- Antworte kurz: höchstens fünf Sätze oder fünf Stichpunkte. Schreibe jede Ziffer fett (zwei Sternchen davor und dahinter). Keine Überschriften.',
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

// ── Fakten zu einer Frage ────────────────────────────────────────────────────

/** Was das Programm zu einer Ziffer nachgeschlagen hat — steht als Karte über der Antwort. */
export interface Faktenkarte {
  gop: string
  titel: string
  zeilen: { name: string; wert: string }[]
}

/** Was mit einer Frage geschieht: fertige Antwort aus den Daten oder eine Anfrage an das Modell. */
export type Lotsenplan =
  | { art: 'fertig'; text: string; karten: Faktenkarte[]; uebernehmbar: string[] }
  | {
      art: 'modell'
      system: string
      nachrichten: Lotsennachricht[]
      karten: Faktenkarte[]
      /** Die Ziffern, die das Modell nennen darf: alles, was es zu lesen bekommt. */
      erlaubt: string[]
      /** Ein Satz des Programms unter den Karten — weitere Ziffern zum Stichwort, die das Modell nicht zu lesen bekommt. */
      hinweis: string | null
    }

const ZIFFER = /(?<![\d.,])\d{5}[A-Z]?(?![\dA-Za-z])/g

/** Alle fünfstelligen Nummern in einem Text. */
const ziffernIn = (text: string): string[] => [...new Set(text.toUpperCase().match(new RegExp(ZIFFER.source.replace('A-Za-z', 'A-Z'), 'g')) ?? [])]

/**
 * Ziffern in einer Antwort des Modells, die es nicht zu lesen bekam — erfunden
 * oder aus dem Gedächtnis. Eine Antwort mit solchen Ziffern wird nicht gezeigt.
 * Ein Buchstabe hinter der Nummer (Dosis einer Impfung) zählt nicht.
 */
export function unbelegteZiffern(antwort: string, erlaubt: readonly string[]): string[] {
  const nummern = new Set(erlaubt.map((g) => g.slice(0, 5)))
  return [...new Set((antwort.match(ZIFFER) ?? []).filter((g) => !nummern.has(g.slice(0, 5))))]
}

/**
 * Warum eine Antwort des Modells nicht gezeigt wird: Sie nennt Ziffern, die es
 * nicht zu lesen bekam — oder sie schreibt nur die Angaben ab, statt zu
 * antworten (das tut ein kleines Modell gelegentlich bei langen Anweisungen).
 */
export function verwerfungsgrund(antwort: string, erlaubt: readonly string[]): { art: 'ziffern'; ziffern: string[] } | { art: 'abschrift' } | null {
  const fremd = unbelegteZiffern(antwort, erlaubt)
  if (fremd.length > 0) return { art: 'ziffern', ziffern: fremd }
  return /^\s*(?:Fakten\b|Regeln:|Angaben:)|^- (?:Wortlaut|Legende|Muss erbracht sein):/m.test(antwort) ? { art: 'abschrift' } : null
}

const karteVon = (gop: string, region: string, mehr: { name: string; wert: string }[] = []): Faktenkarte | null => {
  const f = zifferfakten(gop, region)
  if (!f) return null
  const zeilen = [
    ...mehr,
    f.obligat ? { name: 'Muss erbracht sein', wert: f.obligat } : null,
    f.dauer ? { name: 'Dauer', wert: f.dauer } : null,
    f.hoechstzahl ? { name: 'Häufigkeit', wert: f.hoechstzahl } : null,
    f.alter ? { name: 'Alter', wert: f.alter } : null,
    f.preis ? { name: 'Bewertung', wert: f.preis } : null,
    { name: 'Fundstelle', wert: f.fundstelle },
  ].filter((z): z is { name: string; wert: string } => z !== null)
  return { gop: f.gop, titel: f.titel, zeilen }
}

const NUR_DOKUMENTIERT = 'Nur ansetzen, was erbracht und in der Akte dokumentiert ist.'

/** „Welche Ziffern kann ich bei diesem Patienten noch setzen?" — die Liste der Regelprüfung, Wort für Wort. */
function patientenantwort(kontext: Lotsenkontext): Lotsenplan {
  const fertig = (text: string, karten: Faktenkarte[] = [], uebernehmbar: string[] = []): Lotsenplan => ({ art: 'fertig', text, karten, uebernehmbar })
  if (!kontext.patient) return fertig('Dafür wählen Sie bitte oben einen Patienten aus der CON-Datei. Welche Ziffern zusätzlich in Frage kommen, berechnet die Regelprüfung aus seiner Vorgeschichte — ohne Patient gibt es nichts zu prüfen.')
  if (kontext.vorschlagslage === 'ohneDaten') return fertig('Für diesen Patienten kann die Regelprüfung nichts vorschlagen: Alter und frühere Quartale sind nicht bekannt (neu angelegt oder ohne Geburtsdatum in der CON-Datei).')
  const tag = TT_MM_JJJJ(kontext.tag)
  const grundlage = kontext.vorgeschichteSeit ? `Grundlage: die Quartale ab ${kontext.vorgeschichteSeit} der aktiven CON-Datei und Ihre Einträge.` : 'Grundlage: nur das laufende Quartal — frühere Quartale sind nicht geladen.'
  const grenzen = 'Die Regelprüfung schlägt nur vor, wofür sie eine Regel hat (Impfungen, Vorsorge, Pauschalen). Andere Ziffern können trotzdem berechnungsfähig sein — die Liste ist keine Aufzählung aller Möglichkeiten.'
  if (kontext.vorschlaege.length === 0) {
    return fertig(`Für diesen Patienten findet die Regelprüfung am ${tag} nichts Zusätzliches. ${grundlage}\n\n${grenzen}\n\nQuelle: Regelprüfung des Programms (dieselben Regeln wie im Reiter „Prüfung“)`)
  }
  const karten = kontext.vorschlaege.map((v): Faktenkarte => {
    const preis = preistext(v.gop)
    const tagtext = v.eintragstag && v.eintragstag !== kontext.tag ? `laut Regel am ${TT_MM_JJJJ(v.eintragstag)} — gewählt ist der ${tag}; zum Eintragen dort den Tag oben umstellen` : `am ${tag} (gewählter Tag)`
    return {
      gop: v.gop,
      titel: v.titel,
      zeilen: [
        { name: 'Begründung', wert: `${v.text}${v.unsicher ? ' (nur aus kurzer Vorgeschichte geschlossen)' : ''}` },
        { name: 'Eintragen', wert: tagtext },
        ...(preis ? [{ name: 'Bewertung', wert: preis }] : []),
        { name: 'Fundstelle', wert: v.fundstelle },
      ],
    }
  })
  const n = kontext.vorschlaege.length
  const text = `Für diesen Patienten ${n === 1 ? 'kommt' : 'kommen'} laut Regelprüfung zusätzlich in Frage: ${kontext.vorschlaege.map((v) => `**${v.gop}**`).join(', ')}. ${grundlage}\n\nEin Klick unten nimmt eine Ziffer in die Auswahl; die Auswahlprüfung gilt wie sonst. ${NUR_DOKUMENTIERT} Was andernorts erbracht wurde (Impfzentrum, Facharzt), steht nicht in der Datei.\n\n${grenzen}\n\nQuelle: Regelprüfung des Programms (dieselben Regeln wie im Reiter „Prüfung“)`
  return fertig(text, karten, kontext.vorschlaege.map((v) => v.gop))
}

const MAX_ALTERSZEILEN = 16
const MAX_AUCH = 8

/** „Welche Ziffern ab 35 oder unter 30?" — die Altersgrenzen aus Wortlaut, Regelwerk und Verzeichnis der KV. */
function altersantwort(v: Frageverstaendnis, kontext: Lotsenkontext): Lotsenplan {
  const nur = v.ziffern.length > 0 ? new Set(v.ziffern) : null
  // Nennt die Fundstelle die Grenze schon selbst (Regelwerk), steht sie nicht doppelt da.
  const zeile = (a: Altersangabe) => `- **${a.gop}** ${a.titel}: ${a.fundstelle.includes(a.wortlaut) ? '' : `${a.wortlaut} `}[${a.fundstelle}]`
  const teile: string[] = []
  const genannt = new Set<string>()
  for (const bereich of v.alter) {
    const { grenze, auch } = ziffernNachAlter(bereich, kontext.region, nur)
    const kopf = `Ziffern mit Altersgrenze ${alterstext(bereich)}${nur ? ' zu diesem Thema' : ''}`
    if (grenze.length === 0 && auch.length === 0) {
      teile.push(`${kopf}: In den hinterlegten Daten steht keine.`)
      continue
    }
    if (grenze.length > 0) {
      const gezeigt = grenze.slice(0, MAX_ALTERSZEILEN)
      for (const a of gezeigt) genannt.add(a.gop)
      teile.push(`${kopf}:\n\n${gezeigt.map(zeile).join('\n')}${grenze.length > gezeigt.length ? `\n- … und ${grenze.length - gezeigt.length} weitere` : ''}`)
    } else teile.push(`${kopf}: keine, deren Grenze genau dort liegt.`)
    if (auch.length > 0) {
      // Die mit der höchsten Grenze zuerst — sie liegen dem gefragten Alter am nächsten.
      const nah = [...auch].sort((x, y) => (y.ab ?? 0) - (x.ab ?? 0)).slice(0, MAX_AUCH)
      for (const a of nah) genannt.add(a.gop)
      teile.push(`Gelten ${alterstext(bereich)} ebenfalls, ihre Altersgrenze liegt aber anderswo: ${nah.map((a) => `**${a.gop}** (${a.wortlaut})`).join(', ')}${auch.length > nah.length ? ` und ${auch.length - nah.length} weitere` : ''}.`)
    }
  }
  teile.push(
    'Genannt sind nur Ziffern, deren Altersgrenze das Programm sicher aus dem Wortlaut oder dem Regelwerk lesen konnte. Die Versichertenpauschale 03000 ist nach Alter gestaffelt und steht nicht dabei. Das Alter allein macht keine Ziffer berechnungsfähig — es gelten die übrigen Voraussetzungen der Legende.'
  )
  const r = regionVon(kontext.region)
  teile.push(`Quelle: EBM ${EBM_STAND} (Wortlaut der Ziffern), Regelwerk des Programms${r ? `, Verzeichnis der ${r.kurz}` : ''}`)
  const vorgeschlagen = new Set(kontext.vorschlaege.map((x) => x.gop.slice(0, 5)))
  return { art: 'fertig', text: teile.join('\n\n'), karten: [], uebernehmbar: [...genannt].filter((g) => vorgeschlagen.has(g)).flatMap((g) => kontext.vorschlaege.filter((x) => x.gop.slice(0, 5) === g).map((x) => x.gop)) }
}

/** Dazu steht nichts in den Daten — das sagt der Lotse selbst, statt das Modell raten zu lassen. */
function nichtsantwort(v: Frageverstaendnis, kontext: Lotsenkontext): Lotsenplan {
  const r = regionVon(kontext.region)
  const wo = `im hinterlegten EBM ${EBM_STAND} (die Kapitel, die eine Hausarztpraxis abrechnen kann)${r ? ` und im Verzeichnis der ${r.kurz}` : ''}`
  // Eine Ziffer, die es bis vor Kurzem gab: Das steht in den Daten, also sagt der Lotse es.
  const weg = v.unbekannteZiffern.flatMap((g) => {
    const z = gestrichen(g)
    return z ? [`Die **${g.slice(0, 5)}** (${z.bezeichnung}) ist gestrichen: Sie stand zuletzt im EBM ${z.letzterStand} und fehlt im hinterlegten EBM ${EBM_STAND}. Für Leistungstage bis zum Ende des Quartals ${z.letzterStand} war sie noch berechnungsfähig; seither nicht mehr. Welche Ziffer stattdessen in Frage kommt, steht nicht in den Daten.`] : []
  })
  if (weg.length > 0 && weg.length === v.unbekannteZiffern.length) return { art: 'fertig', text: `${weg.join('\n\n')}\n\nQuelle: EBM ${EBM_STAND} und die Fassung davor (Gesamtfassungen der KBV)`, karten: [], uebernehmbar: [] }
  const text =
    v.unbekannteZiffern.length > 0
      ? `Die ${v.unbekannteZiffern.length === 1 ? 'Ziffer' : 'Ziffern'} ${v.unbekannteZiffern.map((g) => `**${g}**`).join(', ')} ${v.unbekannteZiffern.length === 1 ? 'steht' : 'stehen'} nicht ${wo}. Entweder gibt es sie nicht, oder sie gehört zu einer anderen Fachgruppe oder einem anderen KV-Bezirk. Dazu kann ich nichts Verlässliches sagen.`
      : `Dazu finde ich nichts ${wo}. Ich rate nicht: Ohne Fundstelle nenne ich keine Ziffer.\n\nVersuchen Sie es mit dem Namen der Leistung, wie er im EBM steht (zum Beispiel „Besuch“, „Gespräch“, „Gesundheitsuntersuchung“), oder mit der Ziffer selbst.`
  return { art: 'fertig', text, karten: [], uebernehmbar: [] }
}

/** „Geht die 03230 neben der 35110?" — was die Ausschlusstabelle des Programms sagt, ohne Modell. */
function kombinationsantwort(v: Frageverstaendnis, kontext: Lotsenkontext): Lotsenplan | null {
  const karten = v.ziffern.flatMap((g) => karteVon(g, kontext.region) ?? [])
  const quelle = `Quelle: EBM ${EBM_STAND}, Ausschlüsse aus dem Wortlaut der Ziffern (Tabelle des Programms)`
  if (v.ziffern.length > 1) {
    const saetze = ausschlussfakten(v.ziffern)
    if (saetze.length === 0) return null
    const fett = (satz: string) => satz.replace(/^(\d{5}) und (\d{5})/, '**$1** und **$2**')
    return { art: 'fertig', text: `${saetze.map(fett).join('\n\n')}\n\nGetrennte Sitzungen am selben Tag gelten nur mit Uhrzeit an beiden Ziffern als getrennt. Die Auswahlprüfung der Eingabe wendet dieselbe Tabelle an, sobald beide Ziffern in der Auswahl stehen.\n\n${quelle}`, karten, uebernehmbar: [] }
  }
  const gop = v.ziffern[0]
  const aus = gop ? ausgeschlosseneZiffern(gop, kontext.region) : []
  if (aus.length === 0) return null
  const zeilen = aus.slice(0, 18).map((a) => {
    const l = legende(a.gop, kontext.region)
    return `- **${a.gop}** ${l ? kurztitel(l).slice(0, 70) : ''}: ${ausschlusstext(a.bezug).replace('nicht nebeneinander ', 'nicht ')}`
  })
  return {
    art: 'fertig',
    text: `Die **${gop}** ist laut EBM unter anderem nicht neben diesen häufigen hausärztlichen Ziffern berechnungsfähig:\n\n${zeilen.join('\n')}${aus.length > zeilen.length ? `\n- … und ${aus.length - zeilen.length} weitere` : ''}\n\nGenannt sind nur Ausschlüsse, die das Programm sicher aus dem Wortlaut lesen konnte; Sätze mit Bedingungen oder Ausnahmen fehlen. Die Auswahlprüfung der Eingabe wendet dieselbe Tabelle an.\n\n${quelle}`,
    karten,
    uebernehmbar: [],
  }
}

/** Die Anweisung, wenn Fakten zu Ziffern vorliegen: nur daraus antworten. */
function faktenanweisung(v: Frageverstaendnis, kontext: Lotsenkontext): { system: string; karten: Faktenkarte[]; hinweis: string | null } {
  const r = regionVon(kontext.region)
  const teile: string[] = [
    `Du bist der KI-Lotse im Programm Ziffernlotse. Du hilfst einer Hausarztpraxis (${r ? `KV ${r.name}` : 'KV'}) bei der Abrechnung nach dem EBM ${EBM_STAND}. Antworte immer auf Deutsch.`,
    [
      'Regeln:',
      '- Das Programm hat zur Frage im hinterlegten EBM nachgeschlagen. Unter „Fakten“ stehen die Ziffern, die mit der Frage gemeint sind — auch wenn die Frage sie anders nennt (zum Beispiel „Palliativziffer“ oder „Gesprächsziffer“).',
      '- Beantworte die Frage NUR aus diesen Fakten, in eigenen Sätzen: Sag, welche Ziffer oder Ziffern gemeint sind, und was die Fakten zur Frage hergeben. Schreibe die Fakten nicht ab.',
      '- Nenne nur Ziffern, die in den Fakten stehen. Erfinde keine Ziffern, Minuten, Häufigkeiten, Altersgrenzen, Punktzahlen oder Beträge. Nutze kein eigenes Wissen über den EBM.',
      '- Fehlt in den Fakten eine Einzelheit, nach der gefragt wird, sag das offen: „Dazu steht nichts in den hinterlegten Daten.“',
      '- Stehen mehrere Ziffern in den Fakten, nenne jede in einem Satz: wofür sie ist und was sie von den anderen unterscheidet.',
      '- Wird gefragt, wann eine Ziffer geht: Nenne je Ziffer, was erbracht sein muss, und wie oft sie berechnungsfähig ist.',
      '- Antworte kurz: höchstens sechs Sätze oder sechs Stichpunkte. Schreibe nur die fünfstelligen Ziffern fett (zwei Sternchen davor und dahinter), sonst nichts. Keine Überschriften, keine Quellenzeile — die Fundstellen zeigt das Programm.',
    ].join('\n'),
  ]
  const karten: Faktenkarte[] = []
  const bloecke: string[] = []
  // Ein kleines Modell verliert sich in langen Texten: den Wortlaut gibt es nur zu ein oder zwei Ziffern,
  // bei mehr stehen die herausgelesenen Angaben für sich.
  const wortlaut = v.ziffern.length === 1 ? 1500 : v.ziffern.length === 2 ? 700 : 0
  for (const gop of v.ziffern) {
    const f = zifferfakten(gop, kontext.region, wortlaut || 300)
    if (!f) continue
    const vorschlag = kontext.vorschlaege.find((x) => x.gop.slice(0, 5) === f.gop.slice(0, 5))
    const karte = karteVon(gop, kontext.region, vorschlag ? [{ name: 'Regelprüfung', wert: `für diesen Patienten vorgeschlagen — ${vorschlag.text}` }] : [])
    if (karte) karten.push(karte)
    bloecke.push(
      [
        `**${f.gop}** ${f.titel}`,
        f.obligat ? `- Muss erbracht sein: ${f.obligat}` : null,
        f.dauer ? `- Dauer: ${f.dauer}` : null,
        f.hoechstzahl ? `- Abrechenbar: ${f.hoechstzahl}` : null,
        f.alter ? `- Altersgrenze: ${f.alter}` : null,
        f.preis ? `- Bewertung: ${f.preis}` : null,
        vorschlag ? `- Regelprüfung des Programms: für diesen Patienten heute vorgeschlagen — ${vorschlag.text}` : null,
        wortlaut > 0 || !f.obligat ? `- Legende: ${f.wortlaut}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    )
  }
  teile.push(`Fakten (mit der Frage gemeint: ${v.ziffern.join(', ')}):\n${bloecke.join('\n\n')}`)
  if (v.zumPatienten && kontext.patient) {
    const p = kontext.patient
    const person = [p.alter !== null ? `${p.alter} Jahre` : null, p.geschlecht ? (GESCHLECHT[p.geschlecht.toUpperCase()] ?? null) : null].filter(Boolean).join(', ')
    const nicht = v.ziffern.filter((g) => !kontext.vorschlaege.some((x) => x.gop.slice(0, 5) === g.slice(0, 5)))
    teile.push(
      [
        `Zum gewählten Patienten: ${person || 'Alter unbekannt'}.`,
        nicht.length > 0
          ? `Die Regelprüfung des Programms schlägt ${nicht.length === 1 ? 'diese Ziffer' : 'diese Ziffern'} für ihn nicht von sich aus vor. Ob die Leistung erbracht wurde und die Voraussetzungen vorliegen, zeigt nur die Akte. Sag genau das, und nenne dann, was erbracht sein muss.`
          : null,
      ]
        .filter(Boolean)
        .join('\n')
    )
  }
  const namen = v.weitere.flatMap((g) => {
    const l = legende(g, kontext.region)
    if (!l) return []
    const name = kurztitel(l)
    return [`${l.gop} ${name.length > 60 ? `${name.slice(0, 60).replace(/\s+\S*$/, '')} …` : name}`]
  })
  return { system: teile.join('\n\n').slice(0, MAX_SYSTEM), karten, hinweis: namen.length > 0 ? `Weitere Ziffern zum selben Stichwort: ${namen.slice(0, 5).join(' · ')}` : null }
}

/**
 * Was mit einer Frage geschieht. `verlauf` enthält die neue Frage schon, die
 * jüngste zuletzt.
 */
export function plane(kontext: Lotsenkontext, verlauf: readonly Lotsennachricht[], anlass: Anlass): Lotsenplan {
  const nachrichten = verlauf
    .filter((n) => n.text.trim() !== '')
    .slice(-MAX_VERLAUF)
    .map((n) => ({ rolle: n.rolle, text: n.text.slice(0, n.rolle === 'nutzer' ? MAX_FRAGE : 6000) }))
  // Beginnt der gekürzte Verlauf mit einer Antwort, fällt sie weg — das Modell erwartet zuerst eine Frage.
  while (nachrichten.length > 1 && nachrichten[0].rolle !== 'nutzer') nachrichten.shift()
  const mitModell = (system: string, karten: Faktenkarte[], hinweis: string | null = null): Lotsenplan => ({
    art: 'modell',
    system,
    nachrichten,
    karten,
    hinweis,
    // Was das Modell nennen darf: jede Ziffer, die es zu lesen bekommt — in der Anweisung oder im Gespräch.
    erlaubt: ziffernIn([system, ...nachrichten.map((n) => n.text)].join('\n')),
  })

  if (anlass.art === 'erklaeren') return mitModell(systemanweisung(kontext, [anlass.gop]), [])

  const fragen = nachrichten.filter((n) => n.rolle === 'nutzer').map((n) => n.text)
  const frage = fragen.at(-1) ?? ''
  const v = verstehe(frage, { region: kontext.region, patientGewaehlt: kontext.patient !== null, alter: kontext.patient?.alter ?? null }, fragen.slice(0, -1))
  if (v.art === 'patient') return patientenantwort(kontext)
  if (v.art === 'alter') return altersantwort(v, kontext)
  if (v.art === 'nichts') return nichtsantwort(v, kontext)
  if (v.art === 'lage') return mitModell(systemanweisung(kontext), [])
  if (v.kombination) {
    const antwort = kombinationsantwort(v, kontext)
    if (antwort) return antwort
  }
  const { system, karten, hinweis } = faktenanweisung(v, kontext)
  // Drei oder vier Ziffern zu einem Stichwort („Palliativziffer“): Das kleine Modell greift dann eine heraus
  // und verschweigt die anderen. Hier antwortet das Programm selbst, die Einzelheiten stehen in den Karten.
  if (v.ziffern.length >= 3 && !v.nachfrage && karten.length >= 3) {
    const zeilen = karten.map((k) => {
      const oft = k.zeilen.find((z) => z.name === 'Häufigkeit')
      return `- **${k.gop}** ${k.titel}${oft ? ` (${oft.wert})` : ''}`
    })
    const nicht = v.ziffern.filter((g) => !kontext.vorschlaege.some((x) => x.gop.slice(0, 5) === g.slice(0, 5)))
    const patient =
      v.zumPatienten && kontext.patient
        ? nicht.length === v.ziffern.length
          ? '\n\nFür den gewählten Patienten schlägt die Regelprüfung keine davon von sich aus vor. Ob die Leistung erbracht wurde und die Voraussetzungen vorliegen, zeigt nur die Akte.'
          : '\n\nWas die Regelprüfung davon für den gewählten Patienten vorschlägt, steht in der Karte der Ziffer.'
        : ''
    return {
      art: 'fertig',
      text: `Dazu stehen im hinterlegten EBM ${karten.length} Ziffern:\n\n${zeilen.join('\n')}\n\nWas jeweils erbracht sein muss, wie lange es dauert und was die Ziffer bringt, steht in den Karten darüber.${patient}${hinweis ? `\n\n${hinweis}` : ''}\n\nFragen Sie nach einer einzelnen Ziffer, wenn Sie mehr dazu wissen wollen.`,
      karten,
      uebernehmbar: [],
    }
  }
  // Eine Nachfrage zeigt die Karten nicht noch einmal — sie stehen schon im Gespräch.
  return karten.length === 0 ? nichtsantwort(v, kontext) : mitModell(system, v.nachfrage ? [] : karten, v.nachfrage ? null : hinweis)
}

/** Ziffern, die in einer Antwort fett stehen und die die Regelprüfung vorgeschlagen hat — nur die bekommen einen Knopf. */
export function vorgeschlageneInAntwort(antwort: string, kontext: Lotsenkontext): string[] {
  const fett = [...antwort.matchAll(/\*\*(\d{5}[A-Z]?)\*\*/g)].map((m) => m[1])
  const erlaubt = new Set(kontext.vorschlaege.map((v) => v.gop))
  return [...new Set(fett.filter((g) => erlaubt.has(g)))]
}
