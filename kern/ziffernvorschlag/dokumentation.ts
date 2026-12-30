import { REGELN, grundziffer, type Regel } from '../kvabrechnung/regeln'
import { fundstelle, legende, type Legende } from './ebmsuche'
import { dauertext, kurztitel, leistungsinhalt } from './lotsenwissen'

/**
 * Dokumentationshilfe: Was gehört zu einer Ziffer in die Akte?
 *
 * ── Woher die Liste kommt ───────────────────────────────────────────────────
 * Nichts davon ist ausgedacht und nichts kommt vom Sprachmodell. Jeder Punkt
 * steht wörtlich in der Legende der Ziffer oder in einer Regel des Regelwerks:
 *
 *   erbracht     der obligate Leistungsinhalt, Punkt für Punkt
 *   dauer        die Mindestdauer, wie sie im Leistungsinhalt steht
 *   ausdruecklich Sätze der Legende, die eine Angabe, Kodierung, Begründung,
 *                Dokumentation oder Genehmigung verlangen — wörtlich
 *   fakultativ   der fakultative Leistungsinhalt (nur, wenn erbracht)
 *   pruefung     Regeln der Prüfung, die bei dieser Ziffer etwas in Datei oder
 *                Akte erwarten (Diagnose, Kontakt, Reihenfolge)
 *
 * Was sich nicht sicher lesen lässt, fehlt. Die Liste ist deshalb eine Hilfe
 * und keine vollständige Aufzählung: Richtlinien und Vorgaben der KV, die nicht
 * in der Legende stehen, kennt das Programm nicht.
 */

export type Dokuart = 'erbracht' | 'dauer' | 'ausdruecklich' | 'fakultativ' | 'pruefung'

export interface Dokuabschnitt {
  art: Dokuart
  titel: string
  /** Woher die Punkte stammen — steht klein unter dem Titel. */
  quelle: string
  punkte: string[]
}

export interface Dokumentationshilfe {
  gop: string
  titel: string
  abschnitte: Dokuabschnitt[]
  fundstelle: string
}

const MAX_PUNKT = 260
const MAX_AUSDRUECKLICH = 4
const MAX_FAKULTATIV = 5
const MAX_REGELN = 4

const kurz = (text: string, hoechstens = MAX_PUNKT) => (text.length > hoechstens ? `${text.slice(0, hoechstens).replace(/\s+\S*$/, '')} …` : text)

/**
 * Die Punkte eines Leistungsinhalts, lesbar: Was mit „und/oder“ oder „z. B.“ endet, gehört zum nächsten Punkt;
 * was nach dem Inhalt schon zur Abrechnungsbestimmung gehört, fällt weg.
 */
function punkte(l: Legende, art: 'Obligater' | 'Fakultativer'): string[] {
  const liste: string[] = []
  let offen = false
  for (const roh of leistungsinhalt(l.text, art)) {
    const punkt = roh
      .split(/ (?:Die Berechnung|Für die Berechnung|Die Nebeneinanderberechnung|Die Gebührenordnungspositionen) /)[0]
      .replace(/,? (?:einmal|zweimal|dreimal) (?:im|am|je) \S+$/, '')
      .replace(/,?(?: je \S+,?)?(?: bis zu| höchstens)\s*$/, '')
      .trim()
    if (punkt === '') continue
    if (offen && liste.length > 0) liste[liste.length - 1] = `${liste[liste.length - 1]} ${punkt}`
    else liste.push(punkt)
    offen = /(?:\bund\/oder|\boder|\bund|z\. B\.|:)$/.test(punkt)
  }
  return liste.map((p) => kurz(p))
}

/** Sätze der Legende, die etwas für Akte oder Abrechnung verlangen — ohne die Ausschlüsse („nicht neben …“). */
function ausdruecklich(l: Legende): string[] {
  // Nur, was nach dem Leistungsinhalt steht: Dort beginnen die Bestimmungen.
  const start = l.text.search(/ (?:Die Berechnung der Gebührenordnungsposition|Die Gebührenordnungsposition|Bei Durchführung|Sofern|Als Begründung|In diesem Fall) /)
  if (start < 0) return []
  const saetze = l.text
    .slice(start + 1)
    .split(/ (?=(?:Die|Der|Das|Bei|Im|Für|Erfolgt|Sofern|Abweichend|Diese|Neben|Als|In diesem|Hierüber) [A-ZÄÖÜa-zäöü])/)
    .map((s) => s.trim())
  const verlangt = /zu dokumentieren|\bDokumentation\b|anzugeben|\bUhrzeit(?:en)?\b|\bBegründung\b|setzt (?:die|den|das|eine|einen|ein|voraus)\b[^.]*\bvoraus|ist nur bei (?:Vorliegen|Patienten mit|Versicherten mit)|muss (?:der|die|das) [^.]* (?:dokumentieren|vorliegen|gesichert sein)|schriftliche Vereinbarung/
  const nicht = /nicht neben|nicht berechnungsfähig|Höchstwert|Diese Ausschlüsse/
  const gefunden = saetze.filter((s) => verlangt.test(s) && !nicht.test(s) && s.length >= 30)
  return [...new Set(gefunden)].slice(0, MAX_AUSDRUECKLICH).map((s) => kurz(s.replace(/\s+$/, ''), 320))
}

/** Die Ziffern, die eine Fundstelle vor ihrem Doppelpunkt nennt — „GOP 03220 bis 03222“ zählt jede dazwischen. */
function ziffernDerFundstelle(text: string): Set<string> {
  const kopf = text.split(':')[0]
  const ziffern = new Set<string>()
  for (const m of kopf.matchAll(/(\d{5})(?: bis (\d{5}))?/g)) {
    const von = Number(m[1])
    const bis = m[2] ? Number(m[2]) : von
    if (bis - von > 20) ziffern.add(m[1])
    else for (let n = von; n <= bis; n++) ziffern.add(String(n).padStart(5, '0'))
  }
  return ziffern
}

const REGELN_JE_ZIFFER = new Map<string, Regel[]>()

/**
 * Regeln der Prüfung, die bei dieser Ziffer etwas in Datei oder Akte erwarten: Kategorie „Prüfen“, je Fall
 * (nicht praxisweit), und die Fundstelle nennt die Ziffer. Die allgemeinen Tabellenregeln (Ausschlüsse,
 * Häufigkeit) gehören nicht dazu — die beantwortet der Lotse an anderer Stelle.
 */
export function pruefregelnZu(gop: string): Regel[] {
  const nummer = grundziffer(gop).slice(0, 5)
  let regeln = REGELN_JE_ZIFFER.get(nummer)
  if (!regeln) {
    regeln = REGELN.filter((r) => r.kategorie === 'PRUEFEN' && r.pruefe && !r.pruefePraxis && !r.id.startsWith('EBM_') && ziffernDerFundstelle(r.fundstelle).has(nummer))
    // Jede Impfziffer braucht die Charge — die Regel nennt keine einzelne Nummer.
    if (/^89/.test(nummer)) regeln = [...regeln, ...REGELN.filter((r) => r.id === 'IMPFUNG_OHNE_CHARGE')]
    REGELN_JE_ZIFFER.set(nummer, regeln)
  }
  return regeln
}

/** Der erste Satz oder die ersten zwei einer Regelbeschreibung — was die Regel erwartet. */
const regelkurz = (r: Regel) => kurz(r.beschreibung.split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ])/).slice(0, 2).join(' '), 240)

/** Was zu einer Ziffer in die Akte gehört — `null`, wenn die Ziffer nicht in den Daten steht. */
export function dokumentation(gop: string, region: string): Dokumentationshilfe | null {
  const l = legende(gop, region)
  if (!l) return null
  const abschnitte: Dokuabschnitt[] = []
  const quelleLegende = l.regional ? 'Verzeichnis der KV' : 'Legende der Ziffer im EBM, wörtlich'

  if (l.regional) {
    abschnitte.push({ art: 'erbracht', titel: 'Muss erbracht sein', quelle: quelleLegende, punkte: [l.titel] })
  } else {
    const obligat = punkte(l, 'Obligater')
    // Ohne obligaten Leistungsinhalt nennt die Überschrift die Leistung.
    abschnitte.push(
      obligat.length > 0
        ? { art: 'erbracht', titel: 'Muss erbracht sein und aus der Akte hervorgehen', quelle: 'obligater Leistungsinhalt der Legende, wörtlich', punkte: obligat }
        : { art: 'erbracht', titel: 'Muss erbracht sein und aus der Akte hervorgehen', quelle: 'Die Legende nennt keinen obligaten Leistungsinhalt — es gilt ihre Überschrift', punkte: [kurztitel(l)] }
    )
    const dauer = dauertext(l.text)
    if (dauer) abschnitte.push({ art: 'dauer', titel: 'Dauer festhalten', quelle: 'Mindestdauer aus dem Leistungsinhalt der Legende', punkte: [`Die Legende verlangt: ${dauer}. Die Dauer (oder Beginn und Ende) gehört deshalb in die Akte.`] })
    const verlangt = ausdruecklich(l)
    if (verlangt.length > 0) abschnitte.push({ art: 'ausdruecklich', titel: 'Verlangt der EBM ausdrücklich', quelle: 'Bestimmungen in der Legende, wörtlich', punkte: verlangt })
    const fakultativ = punkte(l, 'Fakultativer')
    if (fakultativ.length > 0) {
      const gezeigt = fakultativ.slice(0, MAX_FAKULTATIV)
      abschnitte.push({ art: 'fakultativ', titel: 'Nur festhalten, wenn es erbracht wurde', quelle: 'fakultativer Leistungsinhalt der Legende, wörtlich', punkte: fakultativ.length > gezeigt.length ? [...gezeigt, `… und ${fakultativ.length - gezeigt.length} ${fakultativ.length - gezeigt.length === 1 ? 'weiterer Punkt' : 'weitere Punkte'} in der Legende`] : gezeigt })
    }
  }

  const regeln = pruefregelnZu(l.gop)
  if (regeln.length > 0) {
    abschnitte.push({
      art: 'pruefung',
      titel: 'Darauf achtet die Prüfung des Programms',
      quelle: 'Regelwerk des Programms (Reiter „Regelwerk“)',
      punkte: regeln.slice(0, MAX_REGELN).map((r) => `${r.titel}: ${regelkurz(r)}`),
    })
  }
  return { gop: l.gop, titel: kurztitel(l), abschnitte, fundstelle: fundstelle(l) }
}

/** Was unter jeder Dokumentationshilfe steht: wozu sie taugt und wozu nicht. */
export const DOKU_GRENZEN =
  'Die Liste ist aus dem Wortlaut der Legende und dem Regelwerk des Programms gelesen. Sie ist eine Hilfe, keine vollständige Aufzählung: Richtlinien und Vorgaben der KV, die nicht in der Legende stehen, kennt das Programm nicht. Zu jedem Fall gehört außerdem eine Diagnose nach ICD-10-GM (§ 295 Abs. 1 SGB V).'

/** Fragt jemand, was festzuhalten ist? „Was muss für die 03230 dokumentiert sein?“, „Was gehört in die Akte?“ */
export function istDokufrage(normalisiert: string): boolean {
  return /\b(?:dokument\w*|akte|akten|patientenakte|karteikarte|festhalten|festgehalten|aufschreiben|aufgeschrieben|notieren|notiert|nachweis\w*|belegen|belegt)\b/.test(normalisiert)
}
