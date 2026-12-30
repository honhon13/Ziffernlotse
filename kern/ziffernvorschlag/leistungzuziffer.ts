import { pruefeZiffer } from '../kvabrechnung/auswahlpruefung'
import { quartalVonDatum } from '../kvabrechnung/quartal'
import { ausschlussbezug, grundziffer } from '../kvabrechnung/regeln'
import { regionalvarianten } from './regional'
import { legende, normalisiere, type Legende } from './ebmsuche'
import { altersangaben, ausschlusstext, kurztitel, zifferfakten, ziffernZuLeistung, type Zifferfakten } from './lotsenwissen'

/**
 * Von der Leistung zur Ziffer: Der Arzt schreibt, was er gemacht hat
 * („Hausbesuch, 20 Minuten Gespräch, Wundversorgung“), und bekommt je Leistung
 * die Ziffern, deren Wortlaut dazu passt — mit dem, was dafür erbracht sein muss.
 *
 * ── Das Programm ordnet zu, kein Sprachmodell ───────────────────────────────
 * Ein kleines Modell, das mehrere Leistungen in einem Satz auf Ziffern verteilen
 * soll, greift eine heraus oder erfindet eine. Darum geschieht hier alles im
 * Programm: Der Satz wird in seine Leistungen zerlegt, jede einzeln im
 * hinterlegten EBM nachgeschlagen (dieselbe Suche wie bei den freien Fragen,
 * `lotsenwissen.ts`), Minuten werden gegen die Mindestdauer der Legende
 * gerechnet, und die Ausschlüsse zwischen den gefundenen Ziffern kommen aus der
 * Tabelle des Regelwerks.
 *
 * ── Was nicht erkannt wird, steht da ────────────────────────────────────────
 * Ein Teil der Beschreibung ohne Treffer wird nicht still weggelassen: Er steht
 * als „nicht zugeordnet“ in der Antwort. Das Programm sagt nicht, warum es
 * keine Ziffer gibt (etwa, weil die Leistung in einer Pauschale steckt) — das
 * steht nicht in den Daten.
 *
 * ── Ein Treffer ist ein Vorschlag nach dem Wortlaut ─────────────────────────
 * Ob die Leistung so erbracht und dokumentiert ist, wie die Legende es verlangt,
 * weiß nur die Akte. Deshalb steht bei jeder Ziffer, was erbracht sein muss, und
 * übernommen wird nur per Klick — danach gilt die Auswahlprüfung wie sonst.
 */

export interface Leistungslage {
  region: string
  /** Behandlungstag `JJJJ-MM-TT` — bestimmt die Fassung des EBM. */
  tag: string
  /** Alter des gewählten Patienten am Tag, sonst `null`. */
  alter: number | null
  /** Ziffern, die am Tag schon bei ihm stehen. */
  heute: readonly string[]
  /** Ziffern, die schon in der Auswahl stehen. */
  auswahl: readonly string[]
}

export interface Leistungstreffer {
  gop: string
  titel: string
  /** Wie oft die Ziffer nach den genannten Minuten anzusetzen ist — sonst 1. */
  anzahl: number
  /** Wie die Anzahl zustande kommt: „20 Minuten genannt, je vollendete 10 Minuten“. */
  rechnung: string | null
  fakten: Zifferfakten
  /** Warum die Ziffer so nicht geht (Mindestdauer nicht erreicht, Alter, gestrichen) — dann gibt es keinen Knopf. */
  einwand: string | null
  /** Steht schon da — am Tag beim Patienten oder in der Auswahl. */
  schon: 'heute' | 'auswahl' | null
  /** Bei Impfziffern mit Buchstaben für die Dosis: jede Fassung einzeln — die Praxis wählt, welche gegeben wurde. */
  varianten: { gop: string; name: string }[]
  /** Die Ziffern, zu denen diese ein Zuschlag ist (aus ihrer Überschrift) — leer bei eigenständigen Leistungen. */
  zuschlagZu: string[]
}

export interface Leistungsteil {
  /** Der Teil der Beschreibung, wie er geschrieben wurde. */
  text: string
  /** Genannte Minuten („20 Minuten Gespräch“). */
  minuten: number | null
  /** Die Ziffern, deren Wortlaut passt — die passendste zuerst (höchstens `MAX_TREFFER`). */
  treffer: Leistungstreffer[]
  /** Weitere Ziffern zum selben Stichwort, nur mit Namen. */
  weitere: { gop: string; titel: string }[]
  /** Wörter des Teils, die in den Daten nicht vorkommen. */
  unbekannt: string[]
}

export interface Leistungszuordnung {
  teile: Leistungsteil[]
  /** Ausschlüsse zwischen den passendsten Ziffern der Teile und dem, was schon da steht — je Paar ein Satz. */
  ausschluesse: string[]
}

/** So viele Ziffern stehen je Leistung zur Wahl — mehr liest niemand. */
export const MAX_TREFFER = 3
const MAX_WEITERE = 4
/** So viele Leistungen nimmt eine Beschreibung auf. */
export const MAX_TEILE = 8

/** Wörter, die eine Leistung nur erzählen — „gemacht“, „durchgeführt“. Die Suche soll sie nicht als unbekannt melden. */
const ERZAEHLWOERTER =
  /\b(?:heute|gestern|eben|gerade|kurz|kurze|kurzes|kurzen|lang|lange|langes|ausfuehrlich|ausfuehrliche|ausfuehrliches|durchgefuehrt|gefuehrt|erfolgt|erbracht|gegeben|angelegt|vorgenommen|gehabt|getan|danach|anschliessend|ausserdem|zusaetzlich|inklusive|inkl|einschliesslich|ca|circa|etwa|rund|gut|knapp|insgesamt|dauer|lang)\b/g

const ZAHLWOERTER: Record<string, number> = { einmal: 1, zweimal: 2, dreimal: 3, viermal: 4, fuenfmal: 5 }

/** Fragewörter und Fragezeichen: Dann ist es eine Frage, keine Beschreibung. */
const FRAGE = /\b(?:wie|wieviel|wieviele|was|wann|wo|warum|wieso|weshalb|wofuer|womit|welche[rsnm]?|wer|darf|kann|koennen|muss|soll|sollte|gibt es|erklaer\w*)\b|^\s*(?:und |aber |also )?(?:geht|gibt|ist|sind|nenne?|zeige?|sage?)\b/

/** Trennt eine Beschreibung in ihre Leistungen: Komma, Strichpunkt, Zeile, Plus, Schrägstrich. */
function grobteile(text: string): string[] {
  return text
    .split(/[,;\n\r+/]|\s[-–—]\s|\.\s+(?=\S)/)
    .map((x) => x.trim().replace(/[.!]+$/, ''))
    .filter((x) => x !== '')
}

/** „und“, „mit“, „sowie“, „dann“ trennen zwei Leistungen nur, wenn jede Seite für sich etwas trifft — „Beratung und Aufklärung“ bleibt beisammen. */
const BINDEWORT = /\s+(?:und|sowie|mit|plus|dann|danach|anschliessend|anschließend)\s+/i

function hatTreffer(text: string, region: string): boolean {
  return /(?<!\d)\d{5}[A-Za-z]?(?![\dA-Za-z])/.test(text) || ziffernZuLeistung(bereinigt(text), region).treffer.length > 0
}

function feinteile(teil: string, region: string): string[] {
  const stuecke = teil.split(BINDEWORT).map((x) => x.trim()).filter((x) => x !== '')
  if (stuecke.length < 2) return [teil]
  // Minuten gehören zu der Leistung, bei der sie stehen: „Gespräch mit 20 Minuten“ bleibt ein Teil.
  if (stuecke.some((s) => normalisiere(minutenlos(s).rest).trim() === '')) return [teil]
  return stuecke.every((s) => hatTreffer(s, region)) ? stuecke : [teil]
}

/** Die genannten Minuten und der Text ohne sie. */
function minutenlos(text: string): { minuten: number | null; rest: string } {
  const m = /(\d{1,3})\s*(?:-\s*)?(?:minuten|minütig\w*|minuetig\w*|min\b\.?|')/i.exec(text)
  return m ? { minuten: Number(m[1]), rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}` } : { minuten: null, rest: text }
}

/** „2x“, „3 mal“, „zweimal“ — und der Text ohne die Angabe. */
function malzahl(text: string): { mal: number | null; rest: string } {
  const m = /(?<![\d,.])(\d{1,2})\s*(?:x|mal)\b|\b(einmal|zweimal|dreimal|viermal|fuenfmal|fünfmal)\b/i.exec(text)
  if (!m) return { mal: null, rest: text }
  const mal = m[1] ? Number(m[1]) : ZAHLWOERTER[normalisiere(m[2])]
  return { mal: mal >= 1 ? mal : null, rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}` }
}

const bereinigt = (text: string) => normalisiere(malzahl(minutenlos(text).rest).rest).replace(ERZAEHLWOERTER, ' ').replace(/\s+/g, ' ').trim()

/**
 * Ist der Text eine Beschreibung erbrachter Leistungen und keine Frage? Ja,
 * wenn er kein Fragewort und kein Fragezeichen hat und entweder mehrere
 * Leistungen aufzählt oder Minuten oder eine Anzahl („2x“) nennt. Ein einzelnes Stichwort
 * („Palliativziffer“) bleibt eine Frage.
 */
export function istLeistungsbeschreibung(text: string, region: string): boolean {
  if (text.includes('?') || FRAGE.test(normalisiere(text).replace(/^(?:bitte|hallo)\s+/, ''))) return false
  const teile = grobteile(text).flatMap((t) => feinteile(t, region))
  if (teile.length >= 2) return teile.filter((t) => hatTreffer(t, region)).length >= 2
  return teile.length === 1 && (minutenlos(teile[0]).minuten !== null || malzahl(teile[0]).mal !== null) && hatTreffer(teile[0], region)
}

/**
 * Könnte der Text eine Beschreibung sein, obwohl `istLeistungsbeschreibung` ihn als Frage liest — ein einzelnes
 * Stichwort wie „Hausbesuch“ oder „Wundversorgung“? Dann bietet der Lotse unter seiner Antwort „Als Leistung
 * zuordnen“ an. Eine Frage (Fragewort, Fragezeichen) ist es nie.
 */
export function koennteLeistungSein(text: string, region: string): boolean {
  if (text.includes('?') || FRAGE.test(normalisiere(text).replace(/^(?:bitte|hallo)\s+/, ''))) return false
  return grobteile(text).flatMap((t) => feinteile(t, region)).some((t) => hatTreffer(t, region))
}

/** Was die genannten Minuten für eine Ziffer bedeuten: wie oft sie geht — oder dass die Mindestdauer fehlt. */
function nachMinuten(minuten: number, dauer: string | null): { anzahl: number; rechnung: string | null; einwand: string | null } {
  if (!dauer) return { anzahl: 1, rechnung: null, einwand: null }
  const je = /je (?:weitere )?(vollendete|angefangene) (\d+) Minuten/.exec(dauer)
  const mindestens = /mindestens (\d+) Minuten/.exec(dauer)
  if (mindestens && minuten < Number(mindestens[1])) return { anzahl: 1, rechnung: null, einwand: `Die Legende verlangt mindestens ${mindestens[1]} Minuten — genannt sind ${minuten}.` }
  if (je) {
    const schritt = Number(je[2])
    const anzahl = je[1] === 'vollendete' ? Math.floor(minuten / schritt) : Math.ceil(minuten / schritt)
    if (anzahl < 1) return { anzahl: 1, rechnung: null, einwand: `Die Legende verlangt vollendete ${schritt} Minuten — genannt sind ${minuten}.` }
    // „mindestens 10 Minuten“ und „je vollendete 10 Minuten“ stehen in manchen Legenden beide: Es zählt der Schritt.
    return { anzahl, rechnung: `${minuten} Minuten genannt, die Ziffer zählt je ${je[1]} ${schritt} Minuten`, einwand: null }
  }
  return { anzahl: 1, rechnung: mindestens ? `${minuten} Minuten genannt, verlangt sind mindestens ${mindestens[1]}` : null, einwand: null }
}

/** Passt das Alter des Patienten zur Altersgrenze der Ziffer? Der Einwand, wenn nicht. */
function alterseinwand(l: Legende, lage: Leistungslage): string | null {
  if (lage.alter === null) return null
  const gop = l.regional ? grundziffer(l.gop) : l.gop
  const grenzen = altersangaben(lage.region).filter((a) => a.gop === gop)
  if (grenzen.length === 0 || grenzen.some((a) => (a.ab ?? 0) <= lage.alter! && lage.alter! <= (a.bis ?? 200))) return null
  return `Altersgrenze: ${grenzen.map((a) => a.wortlaut).join('; ')} — der gewählte Patient ist ${lage.alter} Jahre alt.`
}

function alsTreffer(l: Legende, minuten: number | null, mal: number | null, lage: Leistungslage): Leistungstreffer | null {
  const fakten = zifferfakten(l.gop, lage.region, 300)
  if (!fakten) return null
  const zeit = minuten !== null ? nachMinuten(minuten, fakten.dauer) : { anzahl: 1, rechnung: null, einwand: null }
  const sperre = pruefeZiffer(l.gop, quartalVonDatum(lage.tag)).sperre ?? null
  const nummer = grundziffer(l.gop)
  const fassungen = l.regional ? regionalvarianten(nummer, lage.region) : []
  const varianten = fassungen.length > 1 ? fassungen.map((v) => ({ gop: v.gop, name: dosisname(legende(v.gop, lage.region)?.titel ?? '') ?? v.gop })) : []
  return {
    gop: varianten.length > 0 ? nummer : l.gop,
    titel: kurztitel(l),
    anzahl: mal ?? zeit.anzahl,
    rechnung: mal ? null : zeit.rechnung,
    fakten,
    einwand: sperre ?? zeit.einwand ?? alterseinwand(l, lage),
    schon: lage.heute.some((g) => grundziffer(g) === nummer) ? 'heute' : lage.auswahl.some((g) => grundziffer(g) === nummer) ? 'auswahl' : null,
    varianten,
    zuschlagZu: zuschlagZu(l),
  }
}

/** „Impfung Tetanus — erste Dosen“ → „erste Dosen“. */
const dosisname = (titel: string): string | null => (titel.includes(' — ') ? titel.split(' — ').slice(1).join(' — ') : null)

/** Ein Zuschlag: Seine Überschrift beginnt so und nennt die Ziffern, zu denen er gehört. */
const istZuschlag = (l: Legende) => /^Zuschlag\b/.test(l.titel)
function zuschlagZu(l: Legende): string[] {
  if (!istZuschlag(l)) return []
  const kopf = l.text.slice(0, 260).split(/ für | bei | Obligater /)[0]
  const ziffern = new Set(kopf.match(/(?<!\d)\d{5}(?!\d)/g) ?? [])
  // „01712 bis 01720“: die Spanne zählt mit.
  for (const m of kopf.matchAll(/(\d{5}) bis (\d{5})/g)) for (let n = Number(m[1]); n <= Number(m[2]) && n - Number(m[1]) < 60; n++) ziffern.add(String(n).padStart(5, '0'))
  ziffern.delete(l.gop)
  return [...ziffern]
}

/** Beginnt die Überschrift mit einem Wort der Beschreibung („Infusion“), ist es die Leistung selbst und kein Bestandteil einer anderen. */
function nenntZuerst(l: Legende, woerter: readonly string[]): boolean {
  // Nur, wenn die Überschrift aus diesem einen Wort besteht („Infusion“, „Infusionstherapie“) — „Beratung nach GenDG …“ ist etwas anderes.
  const kopf = normalisiere(l.titel.split(/ (?:Obligater|Fakultativer) Leistungsinhalt/)[0]).split(' ')
  const erstes = kopf[0] ?? ''
  if (kopf.length > 2) return false
  return woerter.some((w) => w.length >= 4 && (erstes === w || erstes.startsWith(w)))
}

function ordneTeil(text: string, lage: Leistungslage): Leistungsteil {
  const { minuten, rest } = minutenlos(text)
  const { mal } = malzahl(rest)
  // Eine genannte Ziffer gilt, wie sie dasteht.
  const genannt = [...new Set(text.toUpperCase().match(/(?<!\d)\d{5}[A-Z]?(?![\dA-Z])/g) ?? [])].flatMap((g) => legende(g, lage.region) ?? [])
  const sauber = bereinigt(text)
  const suche = genannt.length > 0 ? { treffer: genannt, unbekannt: [] } : ziffernZuLeistung(sauber, lage.region)
  // Bei Impfziffern steht jede Nummer einmal zur Wahl — die Dosis (Buchstabe) wählt die Praxis.
  const gesehen = new Set<string>()
  const einmal = suche.treffer.filter((l) => {
    const schluessel = l.regional ? grundziffer(l.gop) : l.gop
    return gesehen.has(schluessel) ? false : (gesehen.add(schluessel), true)
  })
  const woerter = sauber.split(' ')
  const vorn = genannt.length > 0 ? einmal : [...einmal.filter((l) => nenntZuerst(l, woerter)), ...einmal.filter((l) => !nenntZuerst(l, woerter))]
  // Zuschläge stehen hinter den eigenständigen Leistungen; `ordneZu` holt einen nach vorn, wenn seine Grundleistung dabei ist.
  const geordnet = vorn.some((l) => !istZuschlag(l)) ? [...vorn.filter((l) => !istZuschlag(l)), ...vorn.filter(istZuschlag)] : vorn
  let treffer = geordnet.flatMap((l) => alsTreffer(l, minuten, mal, lage) ?? [])
  // Mit Minuten: erst die Ziffern, deren Dauer die Angabe erfüllt.
  if (minuten !== null) {
    const rang = (t: Leistungstreffer) => (t.einwand ? 2 : t.fakten.dauer ? 0 : 1) + (t.zuschlagZu.length > 0 ? 0.5 : 0)
    treffer = treffer.map((t, i) => ({ t, i })).sort((a, b) => rang(a.t) - rang(b.t) || a.i - b.i).map((x) => x.t)
  }
  return { text: text.trim(), minuten, treffer, weitere: [], unbekannt: suche.unbekannt }
}

/**
 * Ordnet einer frei geschriebenen Beschreibung die passenden Ziffern zu — je
 * Leistung die Ziffern nach dem Wortlaut, dazu die Ausschlüsse zwischen den
 * jeweils passendsten.
 */
export function ordneZu(beschreibung: string, lage: Leistungslage): Leistungszuordnung {
  const roh = grobteile(beschreibung)
    .flatMap((t) => feinteile(t, lage.region))
    .slice(0, MAX_TEILE)
    .map((t) => ordneTeil(t, lage))

  // Ein Zuschlag rückt nach vorn, wenn seine Grundleistung da ist: in einem anderen Teil der Beschreibung,
  // heute schon beim Patienten oder in der Auswahl („Check-up und Hautkrebsscreening“ → 01732 und 01746).
  const da = (teil: Leistungsteil) => new Set([...roh.filter((t) => t !== teil).flatMap((t) => t.treffer.filter((x) => !x.einwand && x.zuschlagZu.length === 0).slice(0, 1).map((x) => x.gop)), ...lage.heute, ...lage.auswahl].map(grundziffer))
  const teile = roh.map((teil): Leistungsteil => {
    const grundleistungen = da(teil)
    const passt = (x: Leistungstreffer) => !x.einwand && x.zuschlagZu.some((g) => grundleistungen.has(g))
    // Ein Zuschlag ohne seine Grundleistung steht nur mit Namen dabei — außer, es gibt sonst nichts.
    const lose = (x: Leistungstreffer) => x.zuschlagZu.length > 0 && !passt(x)
    const eigen = teil.treffer.filter((x) => !passt(x) && !lose(x))
    const zuerst = [...teil.treffer.filter(passt), ...eigen]
    const gezeigt = (zuerst.length > 0 ? zuerst : teil.treffer).slice(0, MAX_TREFFER)
    const rest = teil.treffer.filter((x) => !gezeigt.includes(x))
    return { ...teil, treffer: gezeigt, weitere: rest.slice(0, MAX_WEITERE).map((t) => ({ gop: t.gop, titel: t.titel })) }
  })

  const quartal = quartalVonDatum(lage.tag)
  const erste = teile.flatMap((t) => t.treffer.filter((x) => !x.einwand).slice(0, 1).map((x) => x.gop))
  const ausschluesse: string[] = []
  const gemeldet = new Set<string>()
  const pruefePaar = (a: string, b: string, zusatz: string) => {
    if (/^[89]/.test(a) || /^[89]/.test(b) || grundziffer(a) === grundziffer(b)) return
    const schluessel = [grundziffer(a), grundziffer(b)].sort().join('|')
    if (gemeldet.has(schluessel)) return
    const bezug = ausschlussbezug(grundziffer(a), grundziffer(b), quartal)
    if (!bezug) return
    gemeldet.add(schluessel)
    ausschluesse.push(`**${grundziffer(a)}** und **${grundziffer(b)}**${zusatz}: laut EBM ${ausschlusstext(bezug)} berechnungsfähig.`)
  }
  for (let i = 0; i < erste.length; i++) for (let j = i + 1; j < erste.length; j++) pruefePaar(erste[i], erste[j], '')
  for (const a of erste) {
    for (const b of lage.heute) pruefePaar(a, b, ' (steht heute schon beim Patienten)')
    for (const b of lage.auswahl) pruefePaar(a, b, ' (steht in der Auswahl)')
  }
  return { teile, ausschluesse }
}
