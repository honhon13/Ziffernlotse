import { region as regionVon } from '../produkt/regionen'
import { ebmPreisCent } from './ebmpreise'
import { fundstelle, legende } from './ebmsuche'
import { quartalVonDatum } from '../kvabrechnung/quartal'
import type { Hinweis } from '../kvabrechnung/typen'
import { EBM_STAND, ebmStandFuer, gestrichen } from './ebmzeiten'
import { DOKU_GRENZEN, dokumentation, istDokufrage, type Dokumentationshilfe } from './dokumentation'
import { normalisiere } from './ebmsuche'
import { erklaereHinweis, type Hinweiserklaerung } from './hinweiserklaerung'
import { istLeistungsbeschreibung, ordneZu, type Leistungszuordnung } from './leistungzuziffer'
import { alterstext, ausgeschlosseneZiffern, ausschlussfakten, ausschlusstext, kuerzeZiffernlisten, kurztitel, verstehe, zifferfakten, ziffernNachAlter, type Altersangabe, type Frageverstaendnis, type Zifferfakten } from './lotsenwissen'
import { istTagesfrage, praxisantwort, praxisfrage, type Kennzahl, type Praxisdaten, type Praxisperson, type Praxisreiter } from './praxisfragen'
import { TAGESGRENZE, alsEuro } from './zeitprofil'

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
 *   fertig   Fragen zur eigenen Praxis („Wie viele Prüfzeit-Stunden habe ich
 *            noch?“, „Wer ist für die Vorsorge fällig?“, „Was hat die Prüfung
 *            gebracht?“): Die Zahlen stammen aus den Reitern „Prüfzeiten GKV“,
 *            „Fällig-Liste“ und „Bilanz“ (`praxisfragen.ts`) — ohne Modell.
 *   fertig   „Was gehört für die 03230 in die Akte?“ — die Dokumentationshilfe
 *            aus Legende und Regelwerk (`dokumentation.ts`), ohne Modell.
 *
 * Dazu zwei Anlässe, die keine Frage sind:
 *
 *   warum    „Warum?“ an einem Hinweis im Reiter „Prüfung“. Befund, Regel und die
 *            Schritte zur Behebung stehen fest (`hinweiserklaerung.ts`); das
 *            Modell fasst sie nur in einfachen Sätzen zusammen.
 *   leistung Der Arzt beschreibt, was er gemacht hat („Hausbesuch, 20 Minuten
 *            Gespräch, Wundversorgung“). Die Zuordnung zu Ziffern leistet das
 *            Programm allein (`leistungzuziffer.ts`) — ohne Modell.
 *
 * ── Ohne Sprachmodell ───────────────────────────────────────────────────────
 * Ist das Modell nicht geladen, bleibt alles, was feststeht: `ohneSprachmodell`
 * macht aus einer Anfrage ans Modell die Antwort mit den Karten des Programms
 * und sagt, was mit Modell dazukäme.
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
    /** Dasselbe in Zahlen — für „Wie viele Stunden habe ich noch?“ (`quartalsname`: „4/2026“). */
    minuten?: { quartalsname: string; quartal: number; grenze: number; /** Das Tagesprofil des gewählten Tags in Minuten, ohne die noch nicht eingetragene Auswahl. */ tag?: number }
  }
  /**
   * Die Zahlen der Praxis zu einer Frage — aus den Reitern „Prüfzeiten GKV“, „Fällig-Liste“ und „Bilanz“.
   * Das Fenster holt sie, sobald eine Frage danach fragt (`praxisfrage`). Nichts davon geht an das Modell.
   */
  praxis?: Praxisdaten
  /** Wo der Lotse gerade steht — im Reiter „Prüfung“ gibt es keinen gewählten Patienten und keine Auswahl. Fehlt: Zifferneingabe. */
  ort?: 'eingabe' | 'pruefung'
  /** Wie die Praxissoftware heißt („InterARZT“) — für die Schritte zur Behebung. */
  software?: string
}

export type Anlass =
  | { art: 'erklaeren'; gop: string }
  | { art: 'frage'; text: string }
  /** „Warum?“ an einem Hinweis der Prüfung. */
  | { art: 'warum'; hinweis: Hinweis }
  /** Eine Beschreibung erbrachter Leistungen — ausdrücklich so gemeint (Einstieg „Leistung beschreiben“ oder „Als Leistung zuordnen“ unter einer Antwort). */
  | { art: 'leistung'; text: string }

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

/**
 * Was „nur aus kurzer Vorgeschichte geschlossen“ heißt, ausgeschrieben für das Modell: Die Kurzform lasen kleine
 * Modelle falsch („kann nicht abgerechnet werden“, „wegen der Dauerdiagnosen“).
 */
const UNSICHER_FUERS_MODELL =
  'Unsicherer Vorschlag: Ältere Quartale sind nicht geladen. Die Leistung kann deshalb früher schon erbracht worden sein; dann ist sie jetzt noch nicht wieder möglich. Ob das so ist, steht in der Akte der Praxis, nicht in der Datei. Sag das dazu.'

const TT_MM_JJJJ = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}`

const SICHERHEIT: Record<string, string> = { G: 'gesichert', V: 'Verdacht', Z: 'Zustand nach', A: 'Ausschluss' }
const GESCHLECHT: Record<string, string> = { W: 'weiblich', M: 'männlich', D: 'divers', X: 'unbestimmt' }

/** Der Satz, der in der Unterhaltung als Frage steht. */
export function anlasstext(anlass: Anlass, kontext: Lotsenkontext): string {
  if (anlass.art === 'frage' || anlass.art === 'leistung') return anlass.text.trim().slice(0, MAX_FRAGE)
  if (anlass.art === 'warum') {
    const e = erklaereHinweis(anlass.hinweis, kontext.region, kontext.software)
    return `Warum meldet die Prüfung „${e?.titel ?? anlass.hinweis.regel}“ bei der ${anlass.hinweis.gop}, und was ist zu tun?`
  }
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
  const ganz = kuerzeZiffernlisten(l.text)
  const text = ganz.length > MAX_AUSZUG ? `${ganz.slice(0, MAX_AUSZUG).replace(/\s+\S*$/, '')} …` : ganz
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
        .map((v) => `- **${v.gop}** ${v.titel}: ${v.text} [${v.fundstelle}${preistext(v.gop) ? ` · ${preistext(v.gop)}` : ''}]${v.unsicher ? ` ${UNSICHER_FUERS_MODELL}` : ''}`)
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

/** Schritte, die das Programm vorgibt — stehen als nummerierte Liste unter den Karten. */
export interface Anleitung {
  titel: string
  schritte: string[]
}

const NUR_PUNKTE = (absatz: string) => absatz.split('\n').every((zeile) => /^\s*[-•*]\s+/.test(zeile))

/**
 * Teilt den Text einer fertigen Antwort: `kern` ist das Ergebnis und steht offen da, `mehr` (Grundlage, Grenzen,
 * Quelle) liegt zum Aufklappen darunter. Ohne Angabe ist der erste Absatz das Ergebnis — samt der Liste, die er
 * mit einem Doppelpunkt ankündigt.
 */
export function gliedere(text: string, kernabsaetze?: number): { kern: string; mehr: string } {
  const absaetze = text.split(/\n{2,}/).filter((a) => a.trim() !== '')
  let n = kernabsaetze ?? 1
  if (kernabsaetze === undefined) while (n < absaetze.length && (absaetze[n - 1].trimEnd().endsWith(':') || NUR_PUNKTE(absaetze[n]))) n++
  n = Math.max(1, Math.min(n, absaetze.length))
  return { kern: absaetze.slice(0, n).join('\n\n'), mehr: absaetze.slice(n).join('\n\n') }
}

/**
 * Die Begründung eines Vorschlags als einzelne Punkte — nur, wo der Satz der Regel sie eindeutig aufzählt
 * („A, B und C — Ergebnis“). Sonst `null`: Dann steht der Satz, wie die Regelprüfung ihn schreibt.
 */
export function vorschlagsgruende(text: string): { gruende: string[]; ergebnis: string } | null {
  const stelle = text.indexOf(' — ')
  if (stelle < 0 || text.indexOf(' — ', stelle + 3) >= 0) return null
  const vorn = text.slice(0, stelle)
  if (/[.;:!?]\s/.test(vorn)) return null
  // Kommas und „und“ in Klammern trennen nicht.
  const teile: string[] = []
  let tiefe = 0
  let stueck = ''
  for (let i = 0; i < vorn.length; i++) {
    const z = vorn[i]
    if (z === '(') tiefe++
    else if (z === ')') tiefe = Math.max(0, tiefe - 1)
    const trenner = tiefe === 0 ? (vorn.startsWith(', ', i) ? 2 : vorn.startsWith(' und ', i) ? 5 : 0) : 0
    if (trenner > 0) {
      teile.push(stueck)
      stueck = ''
      i += trenner - 1
    } else stueck += z
  }
  teile.push(stueck)
  const gruende = teile.map((t) => t.trim())
  if (gruende.length < 2 || gruende.length > 4 || gruende.some((g) => g.length < 8 || /^(?:zuerst|aber|oder|sondern|sonst|danach|dann)\b/i.test(g))) return null
  const ergebnis = text.slice(stelle + 3).trim()
  return { gruende: gruende.map((g) => g[0].toUpperCase() + g.slice(1)), ergebnis: ergebnis[0].toUpperCase() + ergebnis.slice(1) }
}

/** Was mit einer Frage geschieht: fertige Antwort aus den Daten oder eine Anfrage an das Modell. */
export type Lotsenplan =
  | {
      art: 'fertig'
      text: string
      karten: Faktenkarte[]
      uebernehmbar: string[]
      anleitung?: Anleitung | null
      nachschlag?: Faktenkarte[]
      /** Die Zuordnung einer Leistungsbeschreibung — je Leistung die Ziffern, mit Knopf zum Übernehmen. */
      leistung?: Leistungszuordnung | null
      /** Der ganze Text steht unter Karten und Anleitung (sonst leitet sein erster Absatz ein). */
      textDanach?: boolean
      /** Was zu den Ziffern in die Akte gehört — aus Legende und Regelwerk. */
      doku?: Dokumentationshilfe[]
      /** Patienten der Fällig-Liste — nur Nummern; den Namen setzt das Fenster beim Zeichnen dazu. */
      personen?: Praxisperson[]
      weiterePersonen?: number
      /** Der Reiter, aus dem die Zahlen stammen — für den Knopf unter der Antwort. */
      reiter?: Praxisreiter | null
      /**
       * So viele Absätze des Textes sind das Ergebnis und stehen offen da; der Rest (Grundlage, Grenzen, Quelle)
       * liegt zum Aufklappen darunter. Fehlt die Angabe, entscheidet `gliedere`.
       */
      kernabsaetze?: number
      /** Die gesuchte Zahl einer Praxisfrage — steht groß über der Antwort. */
      kennzahl?: Kennzahl | null
      /** Die Antwort nennt keine Daten des Programms (nur: „dafür braucht es das Sprachmodell“) — sie trägt keine Herkunftsmarke. */
      ohneDaten?: boolean
    }
  | {
      art: 'modell'
      system: string
      nachrichten: Lotsennachricht[]
      karten: Faktenkarte[]
      /** Die Ziffern, die das Modell nennen darf: alles, was es zu lesen bekommt. */
      erlaubt: string[]
      /** Ein Satz des Programms unter den Karten — weitere Ziffern zum Stichwort, die das Modell nicht zu lesen bekommt. */
      hinweis: string | null
      anleitung?: Anleitung | null
      /** Karten zum Nachschlagen, die erst am Ende der Antwort stehen (die Ziffern eines Hinweises). */
      nachschlag?: Faktenkarte[]
      /** Was ohne geladenes Sprachmodell an die Stelle der Antwort tritt (`ohneSprachmodell`). */
      sonst?: string
      /** Was zu den Ziffern in die Akte gehört — steht zum Aufklappen unter der Antwort. */
      doku?: Dokumentationshilfe[]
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
  return /^\s*(?:Fakten\b|Regeln:|Angaben:)|^- (?:Wortlaut|Legende|Muss erbracht sein):|^(?:Aufgefallen|Was die Regel prüft|Fundstelle):/m.test(antwort) ? { art: 'abschrift' } : null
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

/** `kernabsaetze`: Der ganze Text ist das Ergebnis. */
const ALLES = 99

const NUR_DOKUMENTIERT = 'Nur ansetzen, was erbracht und in der Akte dokumentiert ist.'

/** „Welche Ziffern kann ich bei diesem Patienten noch setzen?" — die Liste der Regelprüfung, Wort für Wort. */
function patientenantwort(kontext: Lotsenkontext): Lotsenplan {
  const fertig = (text: string, karten: Faktenkarte[] = [], uebernehmbar: string[] = []): Lotsenplan => ({ art: 'fertig', text, karten, uebernehmbar, kernabsaetze: 1 })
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
  const text = `Für diesen Patienten ${n === 1 ? 'kommt' : 'kommen'} laut Regelprüfung zusätzlich in Frage: ${kontext.vorschlaege.map((v) => `**${v.gop}**`).join(', ')}. ${grundlage}\n\nEin Klick auf das Plus nimmt eine Ziffer in die Auswahl; die Auswahlprüfung gilt wie sonst. ${NUR_DOKUMENTIERT} Was andernorts erbracht wurde (Impfzentrum, Facharzt), steht nicht in der Datei.\n\n${grenzen}\n\nQuelle: Regelprüfung des Programms (dieselben Regeln wie im Reiter „Prüfung“)`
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
  const kernabsaetze = teile.length
  teile.push(
    'Genannt sind nur Ziffern, deren Altersgrenze das Programm sicher aus dem Wortlaut oder dem Regelwerk lesen konnte. Die Versichertenpauschale 03000 ist nach Alter gestaffelt und steht nicht dabei. Das Alter allein macht keine Ziffer berechnungsfähig — es gelten die übrigen Voraussetzungen der Legende.'
  )
  const r = regionVon(kontext.region)
  teile.push(`Quelle: EBM ${EBM_STAND} (Wortlaut der Ziffern), Regelwerk des Programms${r ? `, Verzeichnis der ${r.kurz}` : ''}`)
  const vorgeschlagen = new Set(kontext.vorschlaege.map((x) => x.gop.slice(0, 5)))
  return { art: 'fertig', text: teile.join('\n\n'), kernabsaetze, karten: [], uebernehmbar: [...genannt].filter((g) => vorgeschlagen.has(g)).flatMap((g) => kontext.vorschlaege.filter((x) => x.gop.slice(0, 5) === g).map((x) => x.gop)) }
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
  if (weg.length > 0 && weg.length === v.unbekannteZiffern.length) return { art: 'fertig', text: `${weg.join('\n\n')}\n\nQuelle: EBM ${EBM_STAND} und die Fassung davor (Gesamtfassungen der KBV)`, kernabsaetze: weg.length, karten: [], uebernehmbar: [] }
  const text =
    v.unbekannteZiffern.length > 0
      ? `Die ${v.unbekannteZiffern.length === 1 ? 'Ziffer' : 'Ziffern'} ${v.unbekannteZiffern.map((g) => `**${g}**`).join(', ')} ${v.unbekannteZiffern.length === 1 ? 'steht' : 'stehen'} nicht ${wo}. Entweder gibt es sie nicht, oder sie gehört zu einer anderen Fachgruppe oder einem anderen KV-Bezirk. Dazu kann ich nichts Verlässliches sagen.`
      : `Dazu finde ich nichts ${wo}. Ich rate nicht: Ohne Fundstelle nenne ich keine Ziffer.\n\nVersuchen Sie es mit dem Namen der Leistung, wie er im EBM steht (zum Beispiel „Besuch“, „Gespräch“, „Gesundheitsuntersuchung“), oder mit der Ziffer selbst.`
  return { art: 'fertig', text, kernabsaetze: ALLES, karten: [], uebernehmbar: [] }
}

/** „Geht die 03230 neben der 35110?" — was die Ausschlusstabelle des Programms sagt, ohne Modell. */
function kombinationsantwort(v: Frageverstaendnis, kontext: Lotsenkontext): Lotsenplan | null {
  const karten = v.ziffern.flatMap((g) => karteVon(g, kontext.region) ?? [])
  const quelle = `Quelle: EBM ${EBM_STAND}, Ausschlüsse aus dem Wortlaut der Ziffern (Tabelle des Programms)`
  if (v.ziffern.length > 1) {
    const saetze = ausschlussfakten(v.ziffern)
    if (saetze.length === 0) return null
    const fett = (satz: string) => satz.replace(/^(\d{5}) und (\d{5})/, '**$1** und **$2**')
    return { art: 'fertig', text: `${saetze.map(fett).join('\n\n')}\n\nGetrennte Sitzungen am selben Tag gelten nur mit Uhrzeit an beiden Ziffern als getrennt. Die Auswahlprüfung der Eingabe wendet dieselbe Tabelle an, sobald beide Ziffern in der Auswahl stehen.\n\n${quelle}`, kernabsaetze: saetze.length, karten, uebernehmbar: [] }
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

/**
 * Worauf es bei der Frage ankommt — Dauer, Häufigkeit oder Bewertung —, je Ziffer noch einmal einzeln.
 * Ein kleines Modell erzählt sonst die Legende nach und lässt die gefragte Zahl oder die zweite Ziffer weg
 * („Was kostet ein Langzeit-EKG?“ → nur die 03322). Die Zeilen wiederholen nur, was in den Fakten steht.
 */
function schwerpunkt(frage: string, fakten: readonly Zifferfakten[]): string | null {
  const text = normalisiere(frage)
  const art = /\b(?:kostet|kosten|wert|bringt|lohnt|euro|verguet\w*|bewert\w*|honorar)\b/.test(text)
    ? ('preis' as const)
    : /\b(?:wie oft|oft|haeufig\w*|einmal|zweimal|dreimal|mehrmals|mehrfach|jedes jahr|jaehrlich|jedes quartal|wieder)\b/.test(text)
      ? ('oft' as const)
      : /\b(?:minuten|min|lange|dauer\w*|reichen|reicht|mindestdauer|mindestzeit)\b/.test(text)
        ? ('dauer' as const)
        : null
  if (!art || fakten.length === 0) return null
  const name = { preis: 'die Bewertung', oft: 'die Häufigkeit', dauer: 'die Dauer' }[art]
  const zeilen = fakten.map((f) => {
    const wert = art === 'preis' ? f.preis : art === 'dauer' ? f.dauer : [f.hoechstzahl, f.alter, f.dauer && /je /.test(f.dauer) ? f.dauer : null].filter(Boolean).join('; ') || null
    return `- **${f.gop}**: ${wert ?? 'dazu ist in den Fakten nichts eigens herausgelesen — nur die Legende kann es sagen'}`
  })
  return `Die Frage zielt auf ${name}. Dazu steht in den Fakten:\n${zeilen.join('\n')}\nBeginne die Antwort mit genau diesen Angaben${fakten.length > 1 ? ', für jede der Ziffern' : ''}. Passt eine Zahl der Frage nicht dazu, sag das klar.`
}

/** Die Anweisung, wenn Fakten zu Ziffern vorliegen: nur daraus antworten. */
function faktenanweisung(v: Frageverstaendnis, kontext: Lotsenkontext, frage: string): { system: string; karten: Faktenkarte[]; hinweis: string | null } {
  const r = regionVon(kontext.region)
  const teile: string[] = [
    `Du bist der KI-Lotse im Programm Ziffernlotse. Du hilfst einer Hausarztpraxis (${r ? `KV ${r.name}` : 'KV'}) bei der Abrechnung nach dem EBM ${EBM_STAND}. Antworte immer auf Deutsch.`,
    [
      'Regeln:',
      '- Das Programm hat zur Frage im hinterlegten EBM nachgeschlagen. Unter „Fakten“ stehen die Ziffern, die mit der Frage gemeint sind — auch wenn die Frage sie anders nennt (zum Beispiel „Palliativziffer“ oder „Gesprächsziffer“).',
      '- Beantworte die Frage NUR aus diesen Fakten, in eigenen Sätzen: Sag, welche Ziffer oder Ziffern gemeint sind, und was die Fakten zur Frage hergeben. Schreibe die Fakten nicht ab.',
      '- Nenne nur Ziffern, die in den Fakten stehen. Erfinde keine Ziffern, Minuten, Häufigkeiten, Altersgrenzen, Punktzahlen oder Beträge. Nutze kein eigenes Wissen über den EBM.',
      '- Beantworte zuerst die Frage selbst, in einem Satz. Erst danach kommen weitere Einzelheiten, wenn sie zur Frage gehören.',
      '- Fehlt in den Fakten eine Einzelheit, nach der gefragt wird, sag das offen: „Dazu steht nichts in den hinterlegten Daten.“',
      '- Stehen mehrere Ziffern in den Fakten, nenne jede in einem Satz: wofür sie ist und was sie von den anderen unterscheidet.',
      '- Wird gefragt, wann eine Ziffer geht: Nenne je Ziffer, was erbracht sein muss, und wie oft sie berechnungsfähig ist.',
      '- Antworte kurz: höchstens sechs Sätze oder sechs Stichpunkte. Schreibe nur die fünfstelligen Ziffern fett (zwei Sternchen davor und dahinter), sonst nichts. Keine Überschriften, keine Quellenzeile — die Fundstellen zeigt das Programm.',
    ].join('\n'),
  ]
  const karten: Faktenkarte[] = []
  const bloecke: string[] = []
  const gelesen: Zifferfakten[] = []
  // Ein kleines Modell verliert sich in langen Texten: den Wortlaut gibt es nur zu ein oder zwei Ziffern,
  // bei mehr stehen die herausgelesenen Angaben für sich.
  const wortlaut = v.ziffern.length === 1 ? 1500 : v.ziffern.length === 2 ? 700 : 0
  for (const gop of v.ziffern) {
    const f = zifferfakten(gop, kontext.region, wortlaut || 300)
    if (!f) continue
    gelesen.push(f)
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
  const worauf = schwerpunkt(frage, gelesen)
  if (worauf) teile.push(worauf)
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

// ── Dokumentationshilfe ──────────────────────────────────────────────────────

/** So viele Ziffern bekommen in einer Antwort ihre Liste — mehr liest niemand. */
const MAX_DOKU = 2

/** „Was gehört für die 03230 in die Akte?“ — die Liste aus Legende und Regelwerk, ohne Modell. */
function dokuantwort(v: Frageverstaendnis, kontext: Lotsenkontext): Lotsenplan | null {
  const doku = v.ziffern.slice(0, MAX_DOKU).flatMap((g) => dokumentation(g, kontext.region) ?? [])
  if (doku.length === 0) return null
  const uebrige = [...v.ziffern.slice(MAX_DOKU), ...v.weitere].slice(0, 6)
  const text = [
    `Was für die ${doku.map((d) => `**${d.gop}**`).join(' und die ')} in die Akte gehört, steht in der Liste darunter — gelesen aus dem Wortlaut der Legende und dem Regelwerk des Programms, nicht von der KI formuliert.`,
    uebrige.length > 0 ? `Zum selben Stichwort gibt es weitere Ziffern: ${uebrige.join(', ')}. Fragen Sie mit der Ziffer, um ihre Liste zu sehen.` : null,
    `${NUR_DOKUMENTIERT} ${DOKU_GRENZEN}`,
    `Quelle: EBM ${EBM_STAND} (Wortlaut der Ziffern), Regelwerk des Programms`,
  ]
    .filter(Boolean)
    .join('\n\n')
  return { art: 'fertig', text, karten: [], uebernehmbar: [], doku }
}

// ── „Warum?“ an einem Hinweis der Prüfung ────────────────────────────────────

/** Was das Programm zu einem Hinweis festgestellt hat, als Karte: Befund, Regel, Fundstelle. */
function hinweiskarte(e: Hinweiserklaerung, hinweis: Hinweis): Faktenkarte {
  return {
    gop: hinweis.gop,
    titel: `${e.art} · ${e.titel}`,
    zeilen: [
      { name: 'Aufgefallen', wert: e.befund },
      { name: 'Die Regel', wert: e.begruendung },
      { name: 'Fundstelle', wert: e.fundstelle },
    ],
  }
}

/** Die Anweisung zum „Warum?“: Das Modell fasst zusammen, was das Programm festgestellt hat — mehr nicht. */
function warumanweisung(e: Hinweiserklaerung, kontext: Lotsenkontext): string {
  const r = regionVon(kontext.region)
  const lage = { NACHTRAGEN: 'Eine Ziffer fehlt möglicherweise.', ENTFERNEN: 'Eine Ziffer würde die KV voraussichtlich streichen.', PRUEFEN: 'Etwas passt nicht zusammen und ist zu prüfen.', POTENZIAL: 'Kein Fehler: Eine Ziffer könnte zusätzlich in Frage kommen.' }[e.kategorie]
  return [
    `Du bist der KI-Lotse im Programm Ziffernlotse. Du erklärst einer Hausarztpraxis (${r ? `KV ${r.name}` : 'KV'}) einen Hinweis der Abrechnungsprüfung. Antworte immer auf Deutsch.`,
    [
      'Regeln:',
      '- Was aufgefallen ist und welche Regel gilt, hat das Programm festgestellt (unten). Erkläre es in einfachen, eigenen Sätzen: erst, was hier nicht zusammenpasst oder fehlt, dann, warum das für die Abrechnung wichtig ist.',
      '- Stütze dich NUR auf die Angaben unten. Nenne nur Ziffern, die unten stehen. Erfinde keine Ziffern, Zahlen, Fristen oder Regeln. Schreibe die Angaben nicht ab.',
      '- Was zu tun ist, zeigt das Programm selbst. Schreibe keine Aufforderung und keine Anweisung, also keinen Satz mit „Sie müssen“ oder „Sie sollten“.',
      '- Höchstens vier Sätze. Schreibe nur die fünfstelligen Ziffern fett (zwei Sternchen davor und dahinter). Keine Aufzählung, keine Überschrift, keine Quellenzeile.',
    ].join('\n'),
    [
      `Hinweis der Prüfung: ${e.titel}`,
      `Art: ${e.art} — ${lage}${e.praxisweit ? ' Der Hinweis gilt der ganzen Praxis, nicht einem einzelnen Patienten.' : ''}`,
      `Aufgefallen: ${e.befund}`,
      `Was die Regel prüft: ${e.begruendung}`,
      ...e.ziffern.map((f) => `Ziffer **${f.gop}**: ${f.titel}${f.hoechstzahl ? ` — abrechenbar ${f.hoechstzahl}` : ''}${f.dauer ? ` — Dauer ${f.dauer}` : ''}`),
    ].join('\n'),
  ]
    .join('\n\n')
    .slice(0, MAX_SYSTEM)
}

// ── Von der Leistung zur Ziffer ──────────────────────────────────────────────

/** „Hausbesuch, 20 Minuten Gespräch, Wundversorgung“ — die Zuordnung des Programms als fertige Antwort. */
function leistungsantwort(beschreibung: string, kontext: Lotsenkontext): Lotsenplan {
  const zuordnung = ordneZu(beschreibung, {
    region: kontext.region,
    tag: kontext.tag,
    alter: kontext.patient?.alter ?? null,
    heute: kontext.patient?.heute ?? [],
    auswahl: kontext.auswahl.map((a) => a.gop),
  })
  const stand = ebmStandFuer(quartalVonDatum(kontext.tag))
  const offen = zuordnung.teile.filter((t) => t.treffer.length === 0)
  const ohne =
    offen.length > 0
      ? `Nicht zugeordnet: ${offen.map((t) => `„${t.text}“`).join(', ')}. Dazu finde ich im hinterlegten EBM ${stand} keine Ziffer. Ob die Leistung in einer Pauschale enthalten ist, steht nicht in den Daten — versuchen Sie es mit dem Namen, wie er im EBM steht.`
      : null
  if (offen.length === zuordnung.teile.length) {
    return {
      art: 'fertig',
      text: `Zu dieser Beschreibung finde ich im hinterlegten EBM ${stand} keine Ziffer. Ich rate nicht: Ohne Fundstelle nenne ich keine.\n\nSchreiben Sie die Leistungen mit Komma getrennt und so, wie sie im EBM heißen — zum Beispiel „Hausbesuch, 20 Minuten Gespräch, Wundversorgung“.`,
      kernabsaetze: ALLES,
      karten: [],
      uebernehmbar: [],
    }
  }
  const erste = zuordnung.teile.flatMap((t) => t.treffer.slice(0, 1)).map((x) => `${x.anzahl > 1 ? `${x.anzahl} × ` : ''}**${x.gop}**`)
  const wahl = zuordnung.teile.some((t) => t.treffer.length > 1)
  const text = [
    `Zu Ihrer Beschreibung ${erste.length === 1 ? 'passt' : 'passen'} nach dem Wortlaut des EBM ${stand}: ${erste.join(', ')}.${wahl ? ' Wo mehrere Ziffern in Frage kommen, stehen sie darunter zur Wahl.' : ''}`,
    ohne,
    `Welche Ziffer zutrifft, entscheidet, was erbracht und in der Akte dokumentiert ist — bei jeder steht unter „Details“, was die Legende verlangt.${kontext.ort === 'pruefung' ? '' : ' Ein Klick auf das Plus nimmt sie in die Auswahl; dort gilt die Auswahlprüfung wie sonst.'}`,
    `Quelle: EBM ${stand} (Wortlaut der Ziffern), Ausschlüsse aus der Tabelle des Programms`,
  ]
    .filter(Boolean)
    .join('\n\n')
  return { art: 'fertig', text, kernabsaetze: 1, karten: [], uebernehmbar: [], leistung: zuordnung }
}

/** „Wie viel Zeit bleibt mir heute noch bis zur Tagesgrenze?“ — aus dem Tagesprofil der Zifferneingabe, ohne Modell. */
function tagesantwort(kontext: Lotsenkontext, tagMinuten: number): Lotsenplan {
  const z = kontext.pruefzeit!
  const tag = TT_MM_JJJJ(kontext.tag)
  // „10 Minuten“, „1 Stunde 5 Minuten“ — ausgeschrieben, damit kein Satz auf „Min..“ endet.
  const dauer = (minuten: number) => {
    const std = Math.floor(minuten / 60)
    const min = minuten % 60
    return [std > 0 ? `${std} ${std === 1 ? 'Stunde' : 'Stunden'}` : null, min > 0 || std === 0 ? `${min} ${min === 1 ? 'Minute' : 'Minuten'}` : null].filter(Boolean).join(' ')
  }
  const wer = z.arzt ? ` (${z.arzt})` : ''
  const stand =
    tagMinuten > TAGESGRENZE
      ? `Am ${tag} stehen **${dauer(tagMinuten)}** im Tagesprofil${wer}. Das sind **${dauer(tagMinuten - TAGESGRENZE)}** über der Tagesgrenze von 12 Stunden.`
      : `Am ${tag} stehen **${dauer(tagMinuten)}** im Tagesprofil${wer}. Bis zur Tagesgrenze von 12 Stunden bleiben **${dauer(TAGESGRENZE - tagMinuten)}**.`
  const text = [
    stand,
    `Gezählt sind die Prüfzeiten aller Ziffern, die an diesem Tag in der CON-Datei und in Ihren Einträgen stehen. ${kontext.auswahl.length > 0 ? 'Die Auswahl, die noch nicht eingetragen ist, zählt nicht mit — was sie bewirkt, zeigt die Vorschau der Eingabe.' : 'Gemeint ist der oben gewählte Behandlungstag.'}`,
    `Im Quartal${z.minuten ? ` ${z.minuten.quartalsname}` : ''}: bisher ${z.quartal} von ${z.grenze}${z.hochrechnung ? ` (hochgerechnet auf das Quartalsende: ${z.hochrechnung})` : ''} — Tage über 12 Stunden: ${z.tageUeber12}`,
    `Quelle: Tagesprofil der Zifferneingabe (Prüfzeiten nach Anhang 3 des EBM ${EBM_STAND})`,
  ].join('\n\n')
  return { art: 'fertig', text, kernabsaetze: 1, karten: [], uebernehmbar: [] }
}

/** Sätze, mit denen das Modell der Praxis sagt, was sie tun soll. */
const AUFFORDERUNG = /\bSie (?:müssen|sollten|sollen)\b|\b(?:müssen|sollten|sollen) Sie\b|\b(?:tragen|prüfen|entfernen|streichen|rechnen|ergänzen|korrigieren|löschen) Sie\b|\b(?:ein|nach)zutragen\b|\bSchritte?n?\b/i

/**
 * Die Zusammenfassung des Modells zu einem Hinweis, ohne ihre Aufforderungen.
 * Was zu tun ist, sagt das Programm in seinen Schritten — dort steht immer
 * „erbracht und dokumentiert“ dabei. Ein „Sie müssen die Ziffer eintragen“ des
 * Modells daneben würde dem widersprechen; solche Sätze fallen weg.
 */
export function ohneAufforderungen(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((absatz) =>
      absatz
        .split(/(?<=[.!?])\s+/)
        .filter((satz) => !AUFFORDERUNG.test(satz))
        .join(' '),
    )
    .filter((absatz) => absatz.trim() !== '')
    .join('\n\n')
}

/**
 * Ohne geladenes Sprachmodell: Was das Programm nachgeschlagen hat, steht
 * trotzdem da — Karten und Schritte. An die Stelle der ausformulierten Antwort
 * tritt ein Satz, der sagt, was mit Modell dazukäme.
 */
export function ohneSprachmodell(plan: Lotsenplan): Lotsenplan {
  if (plan.art === 'fertig') return plan
  const text =
    plan.sonst ??
    (plan.karten.length > 0
      ? 'Was im hinterlegten EBM dazu steht, zeigen die Angaben oben. Für eine ausformulierte Antwort auf Ihre Frage laden Sie das Sprachmodell (Knopf „Laden“ unten in dieser Spalte).'
      : 'Für diese Frage braucht der KI-Lotse das Sprachmodell (Knopf „Laden“ unten in dieser Spalte). Ohne Modell beantwortet er, was in den Daten des Programms feststeht: Fragen zu einer Ziffer, zu Altersgrenzen und Ausschlüssen, was in die Akte gehört, die Liste der Regelprüfung, „Warum?“ an einem Hinweis, beschriebene Leistungen — und Fragen zur eigenen Praxis (Prüfzeit, Fällig-Liste, Bilanz).')
  const ohneDaten = plan.karten.length === 0 && !plan.anleitung && !plan.doku && !plan.sonst
  return { art: 'fertig', text: [text, plan.hinweis].filter(Boolean).join('\n\n'), kernabsaetze: ALLES, karten: plan.karten, uebernehmbar: [], anleitung: plan.anleitung ?? null, nachschlag: plan.nachschlag ?? [], textDanach: true, ...(plan.doku ? { doku: plan.doku } : {}), ...(ohneDaten ? { ohneDaten } : {}) }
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
  const mitModell = (system: string, karten: Faktenkarte[], hinweis: string | null = null, sonst?: string): Lotsenplan => ({
    art: 'modell',
    system,
    nachrichten,
    karten,
    hinweis,
    ...(sonst ? { sonst } : {}),
    // Was das Modell nennen darf: jede Ziffer, die es zu lesen bekommt — in der Anweisung oder im Gespräch.
    erlaubt: ziffernIn([system, ...nachrichten.map((n) => n.text)].join('\n')),
  })

  if (anlass.art === 'erklaeren') {
    const doku = dokumentation(anlass.gop, kontext.region)
    return { ...mitModell(systemanweisung(kontext, [anlass.gop]), [], null, 'Was die Regelprüfung festgestellt hat, steht oben. Mit geladenem Sprachmodell erklärt der KI-Lotse den Vorschlag zusätzlich in einfachen Worten.'), ...(doku ? { doku: [doku] } : {}) }
  }

  if (anlass.art === 'warum') {
    const e = erklaereHinweis(anlass.hinweis, kontext.region, kontext.software)
    if (!e) return { art: 'fertig', text: 'Zu diesem Hinweis steht keine Regel mehr im Regelwerk des Programms.', kernabsaetze: ALLES, karten: [], uebernehmbar: [] }
    const system = warumanweisung(e, kontext)
    // Das Modell bekommt nur diese eine Frage — frühere Hinweise des Gesprächs würden es ablenken.
    const frage = nachrichten.at(-1)!
    const dokuZumHinweis = dokumentation(anlass.hinweis.gop, kontext.region)
    return {
      art: 'modell',
      system,
      nachrichten: [frage],
      karten: [hinweiskarte(e, anlass.hinweis)],
      // Was die Legende der Ziffern verlangt, steht zum Nachschlagen am Ende.
      nachschlag: e.ziffern.flatMap((f) => karteVon(f.gop, kontext.region) ?? []),
      ...(dokuZumHinweis ? { doku: [dokuZumHinweis] } : {}),
      hinweis: null,
      erlaubt: ziffernIn(`${system}\n${frage.text}`),
      anleitung: { titel: e.kategorie === 'POTENZIAL' ? 'So nutzen Sie den Hinweis' : 'So gehen Sie vor', schritte: e.schritte },
      sonst: 'Befund, Regel und Schritte stammen aus dem Regelwerk des Programms. Mit geladenem Sprachmodell fasst der KI-Lotse sie zusätzlich in einfachen Sätzen zusammen.',
    }
  }

  const fragen = nachrichten.filter((n) => n.rolle === 'nutzer').map((n) => n.text)
  const frage = fragen.at(-1) ?? ''
  // Fragen zur eigenen Praxis beantworten die Rechnungen der Reiter — nie das Modell.
  // „Wie viel Zeit bleibt mir heute noch?“ — das Tagesprofil des gewählten Tags steht fest, das Programm rechnet selbst.
  const tagMinuten = kontext.pruefzeit?.minuten?.tag
  if (anlass.art === 'frage' && tagMinuten !== undefined && istTagesfrage(frage)) return tagesantwort(kontext, tagMinuten)
  const praxis = anlass.art === 'frage' ? praxisfrage(frage, { patientGewaehlt: kontext.patient !== null, tagesprofil: tagMinuten !== undefined }) : null
  // Ohne Verbindung zu den Reitern (`kontext.praxis` fehlt) geht die Frage den bisherigen Weg.
  if (praxis && (kontext.praxis || praxis.thema === 'anderes')) {
    const z = kontext.pruefzeit?.minuten
    const a = praxisantwort(praxis, kontext.praxis ?? {}, z ? { quartal: z.quartalsname, minuten: z.quartal, grenze: z.grenze } : null)
    return { art: 'fertig', text: a.text, kernabsaetze: a.kernabsaetze, kennzahl: a.kennzahl ?? null, karten: a.karten, uebernehmbar: [], personen: a.personen, weiterePersonen: a.weiterePersonen, reiter: a.reiter }
  }
  // Beschriebene Leistungen ordnet das Programm selbst den Ziffern zu — ausdrücklich so gemeint oder daran erkannt, dass es keine Frage ist.
  if (anlass.art === 'leistung' || istLeistungsbeschreibung(frage, kontext.region)) return leistungsantwort(frage, kontext)
  const v = verstehe(frage, { region: kontext.region, patientGewaehlt: kontext.patient !== null, alter: kontext.patient?.alter ?? null }, fragen.slice(0, -1))
  // Im Reiter „Prüfung“ gibt es keinen gewählten Patienten und keine Auswahl — das sagt der Lotse, statt das Modell raten zu lassen.
  if (kontext.ort === 'pruefung' && (v.art === 'patient' || v.art === 'lage')) {
    return { art: 'fertig', text: 'Hier in der Prüfung erkläre ich die Hinweise („Warum?“ an jeder Zeile) und beantworte Fragen zu Ziffern.\n\nWas bei einem bestimmten Patienten noch in Frage kommt, zeigt die Zifferneingabe: Dort wählen Sie den Patienten, und der KI-Lotse nennt die Vorschläge der Regelprüfung für ihn.', kernabsaetze: ALLES, karten: [], uebernehmbar: [] }
  }
  if (v.art === 'patient') return patientenantwort(kontext)
  if (v.art === 'alter') return altersantwort(v, kontext)
  if (v.art === 'nichts') return nichtsantwort(v, kontext)
  // „Fasse die Lage bei diesem Patienten zusammen“ — die Liste der Regelprüfung, Wort für Wort; ein kleines Modell verdreht sie.
  if (v.art === 'lage' && kontext.patient && /\b(?:lage|stand|ueberblick|uebersicht|zusammenfass\w*)\b|\bfass\w*\b.*\bzusammen\b/.test(normalisiere(frage))) return patientenantwort(kontext)
  if (v.art === 'lage') return mitModell(systemanweisung(kontext), [])
  // „Was gehört für die 03230 in die Akte?“ — die Liste aus Legende und Regelwerk.
  if (istDokufrage(normalisiere(frage))) {
    const antwort = dokuantwort(v, kontext)
    if (antwort) return antwort
  }
  if (v.kombination) {
    const antwort = kombinationsantwort(v, kontext)
    if (antwort) return antwort
  }
  const { system, karten, hinweis } = faktenanweisung(v, kontext, frage)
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
      text: `Dazu stehen im hinterlegten EBM ${karten.length} Ziffern:\n\n${zeilen.join('\n')}\n\nWas jeweils erbracht sein muss, wie lange es dauert und was die Ziffer bringt, steht bei jeder Ziffer unter „Details“.${patient}${hinweis ? `\n\n${hinweis}` : ''}\n\nFragen Sie nach einer einzelnen Ziffer, wenn Sie mehr dazu wissen wollen.`,
      kernabsaetze: 2,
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
