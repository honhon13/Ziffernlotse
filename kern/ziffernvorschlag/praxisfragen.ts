import { BILANZSTAND_TITEL, type Bilanz, type Lizenzvergleich } from '../kvabrechnung/bilanz'
import { faelligsumme, filtereFaellig, type Faelligperson } from '../kvabrechnung/faelligliste'
import { euro } from '../kvabrechnung/konfiguration'
import { GRUPPENTITEL, type Vorschlagsgruppe } from '../kvabrechnung/patientenvorschlag'
import { AUFFAELLIGE_TAGE, stundenText } from '../kvabrechnung/pruefzeiten'
import { quartalAlsText } from '../kvabrechnung/quartal'
import type { Quartal } from '../kvabrechnung/typen'
import { normalisiere } from './ebmsuche'
import type { Faktenkarte } from './lotse'

/**
 * Fragen zur eigenen Praxis: „Wie viele Prüfzeit-Stunden habe ich noch?“,
 * „Wer ist für die Vorsorge fällig?“, „Was hat die Prüfung gebracht?“
 *
 * ── Das Programm rechnet, der Lotse formuliert ──────────────────────────────
 * Hier wird nichts neu gerechnet. Die Zahlen kommen aus denselben Rechnungen
 * wie die Reiter „Prüfzeiten GKV“, „Fällig-Liste“ und „Bilanz“ — das Fenster
 * holt sie dort ab (`Praxisdaten`) und dieser Baustein macht daraus Sätze.
 * Darum stimmt die Antwort mit dem Reiter überein, und darum kommt sie ohne
 * Sprachmodell.
 *
 * ── Was der Lotse nicht weiß, sagt er ───────────────────────────────────────
 * Umsatz, Fallzahlen, Regelleistungsvolumen: Das rechnet das Programm nicht.
 * Auf solche Fragen antwortet der Lotse offen, was er zur Praxis beantworten
 * kann — und was nicht.
 *
 * ── Namen ───────────────────────────────────────────────────────────────────
 * Der Text der Antwort nennt Zahlen und Ziffern, nie einen Namen: Er steht
 * später im Gespräch, das ein Sprachmodell zu lesen bekommen kann. Die
 * Patienten der Fällig-Liste stehen in `personen` — nur mit Nummer; den Namen
 * setzt das Fenster beim Zeichnen dazu.
 */

export type Praxisthema = 'pruefzeit' | 'faellig' | 'bilanz' | 'anderes'
export type Praxisreiter = 'pruefzeiten' | 'faellig' | 'bilanz'

export interface Praxisfrage {
  thema: Praxisthema
  /** Fällig-Liste: nur diese Gruppe (Vorsorge, Impfung, Pauschalen) — `null`: alle. */
  gruppe: Vorschlagsgruppe | null
  /** Fällig-Liste: nur diese Ziffern (in der Frage genannt). */
  ziffern: string[]
  /** Fällig-Liste: Wörter der Frage, die ein Thema nennen könnten („hautkrebs“). */
  stichwoerter: string[]
}

/** Der Stand des Reiters „Prüfzeiten GKV“ — Minuten, wie der Reiter sie zeigt. */
export interface Praxispruefzeit {
  quartal: Quartal
  /** Das Quartal läuft noch. */
  laufend: boolean
  /** Für wen gezählt ist — `null`: die ganze Praxis. */
  arzt: string | null
  /** „voller Versorgungsauftrag“ */
  umfang: string
  minuten: number
  grenze: number
  tagesgrenze: number
  tageUeber: number
  hoch: { minuten: number; werktageVergangen: number; werktageGesamt: number; stichtag: string } | null
  /** Jüngster Leistungstag der Datei im Quartal. */
  bisTag: string | null
}

/** Die Fällig-Liste, wie der Reiter sie gerechnet hat — ungefiltert; gefiltert wird hier wie dort ohne Schalter. */
export interface Praxisfaellig {
  /** Der gedachte Besuchstag. */
  tag: string
  seit: Quartal | null
  personen: readonly Faelligperson[]
  geprueft: number
  ohneDaten: number
  /** Ausgeblendete Vorschläge (`faelligschluessel`). */
  ausgeblendet: readonly string[]
}

export interface Praxisbilanz {
  bilanz: Bilanz
  vergleich: Lizenzvergleich
  /** „Ziffernlotse“ — der Name der Lizenz. */
  tarifname: string
}

/**
 * Was das Fenster zur Frage geholt hat. Fehlt ein Feld, ist der Lotse hier nicht
 * mit dem Reiter verbunden; `null` heißt: Es gibt nichts zu rechnen (keine aktive
 * Version, keine Bilanz).
 */
export interface Praxisdaten {
  pruefzeit?: Praxispruefzeit | null
  faellig?: Praxisfaellig | null
  bilanz?: Praxisbilanz | null
  /** Die Rechnung ist gescheitert — der Satz dazu. */
  fehler?: string
}

/** Ein Patient der Fällig-Liste in der Antwort — den Namen setzt das Fenster dazu. */
export interface Praxisperson {
  patientennummer: string
  alter: number
  posten: { gop: string; titel: string }[]
  cent: number
}

/** Die gesuchte Zahl einer Praxisfrage — der KI-Lotse zeigt sie groß über der Antwort. */
export interface Kennzahl {
  /** „367 Std. 30 Min.“ */
  wert: string
  /** „noch frei bis zur Grenze von 780 Std.“ */
  text: string
  /** Für den Balken: Anteil an der Grenze (0 bis 1 und darüber) — bisher und hochgerechnet. Fehlt: kein Balken. */
  anteil?: number
  hochAnteil?: number | null
}

export interface Praxisantwort {
  text: string
  /** So viele Absätze von `text` sind das Ergebnis (`gliedere` in `lotse.ts`). */
  kernabsaetze?: number
  kennzahl?: Kennzahl | null
  karten: Faktenkarte[]
  personen: Praxisperson[]
  /** So viele Patienten stehen nicht in `personen`. */
  weiterePersonen: number
  /** Wohin der Knopf unter der Antwort führt. */
  reiter: Praxisreiter | null
}

export const REITERTITEL: Record<Praxisreiter, string> = { pruefzeiten: 'Prüfzeiten GKV', faellig: 'Fällig-Liste', bilanz: 'Bilanz' }
/** So viele Patienten nennt die Antwort — alle zeigt der Reiter. */
export const MAX_PERSONEN = 8

const TT_MM_JJJJ = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}`

// ── Wonach wird gefragt? ─────────────────────────────────────────────────────

const GRUPPENWOERTER: [RegExp, Vorschlagsgruppe][] = [
  [/\b(?:vorsorge\w*|frueherkennung\w*|check ?up\w*|screening\w*|krebsvorsorge\w*)\b/, 'vorsorge'],
  [/\b(?:impf\w*|geimpft)\b/, 'impfung'],
  [/\b(?:pauschale\w*|chroniker\w*|zuschlag|zuschlaege\w*)\b/, 'weitere'],
]

/** Wörter, die nur die Frage bauen oder die Gruppe nennen — übrig bleibt ein mögliches Thema („hautkrebs“). */
const OHNE_THEMA = new Set(
  (
    'faellig faellige faelligen faelligliste liste patient patienten patientin patientinnen welche welcher welchen welchem wieviel wieviele viele wenige haben braucht brauchen bekommt bekommen kann koennen koennte sollte sollen muss muessen ' +
    'noch offen offene offenen heute morgen naechste naechsten woche monat quartal diesem dieses diesen dieser aktuell aktuellen gerade jetzt alle allen zeig zeige zeigen nenne nennen gibt steht stehen ansteht anstehen anstehend kommen kommt ' +
    'einbestellen einbestellt anrufen erinnern erinnert demnaechst etwas machen praxis meine meiner meinen unsere unserer unseren eine einen einer einem sind wird werden wurde nicht bitte dran reihe dafuer dazu davon damit wegen ' +
    'vorsorge vorsorgen frueherkennung checkup screening impfung impfungen impfen geimpft pauschale pauschalen untersuchung untersuchungen leistung leistungen ziffer ziffern'
  ).split(' ')
)

/** Wie in der Praxis gesagt wird → wie es im Titel der Vorschläge steht. */
const THEMENWORT: Record<string, string> = {
  check: 'gesundheitsuntersuchung',
  checkup: 'gesundheitsuntersuchung',
  gesundheitscheck: 'gesundheitsuntersuchung',
  guertelrose: 'zoster',
  influenza: 'grippe',
  krebsvorsorge: 'krebsfrueherkennung',
  hautscreening: 'hautkrebs',
  hautkrebsscreening: 'hautkrebs',
  bauchaorta: 'bauchaorten',
  aorta: 'bauchaorten',
  darmkrebs: 'darmkrebs',
  geriatrie: 'geriatrisch',
  assessment: 'basisassessment',
}

/**
 * Fragt jemand nach der Zeit des Tages — „Wie viel Zeit bleibt mir heute noch bis zur Tagesgrenze?“,
 * „Bin ich heute über 12 Stunden?“ In der Zifferneingabe steht das Tagesprofil des gewählten Tags fest;
 * der Lotse nennt es, statt ein Sprachmodell rechnen zu lassen. Eine Frage mit Ziffer meint die Ziffer.
 */
export function istTagesfrage(frage: string): boolean {
  const text = normalisiere(frage)
  if (/(?<!\d)\d{5}(?!\d)/.test(frage)) return false
  if (/\b(?:tagesgrenze\w*|tagesprofil\w*|tageszeit\w*|tageslimit\w*)\b/.test(text) || /\b12 (?:stunden|std)\b/.test(text)) return true
  const tag = /\b(?:heute|heutigen?|am tag|diesem tag|diesen tag)\b/.test(text)
  const zeit = /\b(?:zeit|stunden|std|pruefzeit\w*)\b/.test(text)
  const eigene = /\b(?:ich|mir|wir|uns|mein\w*|unser\w*)\b/.test(text)
  const rest = /\b(?:noch|uebrig|frei|rest|bleib\w*|verbraucht|schon|grenze|limit|ueber|drueber)\b/.test(text)
  return tag && zeit && eigene && rest
}

/**
 * Ist das eine Frage zur eigenen Praxis — und zu welchem Reiter? `null`: nein,
 * die Frage geht den üblichen Weg (Ziffern, Patient, Lage).
 */
export function praxisfrage(frage: string, lage: { patientGewaehlt: boolean; tagesprofil?: boolean }): Praxisfrage | null {
  const text = normalisiere(frage)
  if (text === '') return null
  // Der gewählte Tag der Zifferneingabe: Das beantwortet ihr Tagesprofil (`tagesantwort` in `lotse.ts`), nicht der Reiter.
  if (lage.tagesprofil && istTagesfrage(frage)) return null
  const genannt = [...new Set(frage.toUpperCase().match(/(?<!\d)\d{5}[A-Z]?(?![\dA-Z])/g) ?? [])]
  const basis = { gruppe: null, ziffern: [], stichwoerter: [] }
  // „bei diesem Patienten“ meint den gewählten — das beantwortet die Regelprüfung für ihn.
  const zumPatienten = lage.patientGewaehlt && /\b(?:diese[mnr]? patient\w*|diese[mnr]? person|ihm|ihn|hier|bei ihr)\b/.test(text)

  if (/\bbilanz\b|\bgebracht\b|\blohnt\b|\brentier\w*|\bzusaetzlich\w* honorar\b|\bmehr honorar\b|\bvermieden\w* kuerzung\w*|\bwie viele hinweise\b|\bhinweise (?:sind |stehen )?(?:noch )?offen\b|\boffene\w* hinweise?\b|\blizenzpreis\w*\b/.test(text) && genannt.length === 0) {
    return { thema: 'bilanz', ...basis }
  }

  const zeitwort = /\b(?:pruefzeit\w*|zeitprofil\w*|tagesprofil\w*|quartalsprofil\w*|plausibilitaet\w*|plausizeit\w*|zeitbudget\w*)\b/.test(text)
  const stunden = /\b(?:stunden|std)\b/.test(text) && /\b(?:noch|uebrig|frei|rest|verbleib\w*|bleiben|bleibt|verbraucht|aufgebraucht|limit|grenze|quartal)\b/.test(text)
  // „Welche Prüfzeit hat das problemorientierte Gespräch?“ fragt nach einer Ziffer, nicht nach der Praxis.
  const eigene = /\b(?:ich|wir|mein\w*|unser\w*|praxis|noch|stand|steht|stehe|stehen|liege|liegen|quartal|heute|grenze|limit|uebrig|frei|auffaellig\w*|ueberschr\w*|hochrechnung|hochgerechnet)\b/.test(text)
  if (genannt.length === 0 && ((zeitwort && eigene) || stunden || /\bhochrechnung\b/.test(text))) return { thema: 'pruefzeit', ...basis }

  const wer = /\b(?:wer|wen|wem|welche[nr]? patient\w*|wie viele patient\w*|bei welchen|bei wem)\b/.test(text)
  const anlass = /\b(?:vorsorge\w*|impf\w*|check ?up\w*|screening\w*|gesundheitsuntersuchung\w*|hautkrebs\w*|krebs\w*|grippe\w*|ansteh\w*|steht an|stehen an|einbestell\w*|dran|offen)\b/.test(text)
  if (!zumPatienten && (/\bfaellig\w*\b/.test(text) || (wer && anlass))) {
    const gruppe = GRUPPENWOERTER.find(([muster]) => muster.test(text))?.[1] ?? null
    const stichwoerter = [...new Set(text.split(' ').filter((w) => w.length >= 5 && !/^\d/.test(w) && !OHNE_THEMA.has(w)).map((w) => THEMENWORT[w] ?? w))]
    return { thema: 'faellig', gruppe, ziffern: genannt.map((g) => g.slice(0, 5)), stichwoerter }
  }

  if (genannt.length === 0 && (/\b(?:umsatz\w*|fallzahl\w*|scheinzahl\w*|fallwert\w*|rlv|regelleistungsvolumen|qzv|honorarbescheid\w*|verdien\w+)\b/.test(text) || /\bwie viele (?:patienten|faelle|scheine|behandlungsfaelle)\b/.test(text))) {
    return { thema: 'anderes', ...basis }
  }
  return null
}

// ── Die Antworten ────────────────────────────────────────────────────────────

const leer = (text: string, reiter: Praxisreiter | null = null): Praxisantwort => ({ text, kernabsaetze: 99, karten: [], personen: [], weiterePersonen: 0, reiter })

const OHNE_VERSION = (wofuer: string, reiter: Praxisreiter) =>
  leer(`${wofuer} rechnet das Programm aus der aktiven Version eines CON-Pakets. Noch ist keine Version aktiv — laden Sie im Reiter „Dateiupload“ eine CON-Datei hoch, dann beantworte ich die Frage.`, reiter)

const NICHT_VERBUNDEN = 'Diese Frage kann ich hier gerade nicht beantworten: Die Zahlen der Praxis stehen dem KI-Lotsen an dieser Stelle nicht zur Verfügung.'

const WAS_GEHT =
  'Zur eigenen Praxis beantworte ich, was das Programm selbst rechnet:\n\n- Prüfzeiten: „Wie viele Prüfzeit-Stunden habe ich noch?“\n- Fällig-Liste: „Wer ist für die Vorsorge fällig?“\n- Bilanz: „Was hat die Prüfung in diesem Quartal gebracht?“'

/** „Wie viele Prüfzeit-Stunden habe ich noch?“ — der Stand des Reiters „Prüfzeiten GKV“. */
function pruefzeitantwort(p: Praxispruefzeit, eingabe: { quartal: string; minuten: number; grenze: number } | null): Praxisantwort {
  const q = quartalAlsText(p.quartal)
  const frei = p.grenze - p.minuten
  const anteil = p.grenze > 0 ? Math.round((p.minuten / p.grenze) * 100) : 0
  const wer = p.arzt ? `für ${p.arzt}` : 'für die ganze Praxis'
  const saetze: string[] = [
    frei >= 0
      ? `Im Quartal ${q} sind ${p.laufend ? 'bisher ' : ''}**${stundenText(p.minuten)}** Prüfzeit zusammengekommen (${anteil} % der Grenze). Bis zur Grenze von ${stundenText(p.grenze)} sind noch **${stundenText(frei)}** frei.`
      : `Im Quartal ${q} sind ${p.laufend ? 'bisher ' : ''}**${stundenText(p.minuten)}** Prüfzeit zusammengekommen. Die Grenze von ${stundenText(p.grenze)} ist damit um **${stundenText(-frei)}** überschritten.`,
  ]
  if (p.hoch) {
    const rest = p.grenze - p.hoch.minuten
    saetze.push(
      `Läuft es weiter wie bisher, stehen am Quartalsende rund ${stundenText(p.hoch.minuten)} (Hochrechnung nach ${p.hoch.werktageVergangen} von ${p.hoch.werktageGesamt} Werktagen, Stand ${TT_MM_JJJJ(p.hoch.stichtag)}). ${rest >= 0 ? `Die Grenze bliebe eingehalten, mit ${stundenText(rest)} Abstand.` : `Die Grenze würde um ${stundenText(-rest)} überschritten.`}`
    )
  } else if (!p.laufend) saetze.push('Das Quartal ist abgeschlossen; eine Hochrechnung gibt es nur im laufenden Quartal.')
  saetze.push(
    p.tageUeber === 0
      ? `Das Tagesprofil lag an keinem Tag über ${stundenText(p.tagesgrenze).replace(/\.$/, '')}.`
      : `Das Tagesprofil lag an ${p.tageUeber} ${p.tageUeber === 1 ? 'Tag' : 'Tagen'} über ${stundenText(p.tagesgrenze)} — auffällig ${p.tageUeber >= AUFFAELLIGE_TAGE ? `ist das ab ${AUFFAELLIGE_TAGE} Tagen, also hier` : `wird es erst ab ${AUFFAELLIGE_TAGE} Tagen`}.`
  )
  const karte: Faktenkarte = {
    gop: '',
    titel: `Prüfzeiten GKV · Quartal ${q}`,
    zeilen: [
      { name: 'Gezählt', wert: `${wer}, ${p.umfang}` },
      { name: p.laufend ? 'Bisher' : 'Quartalsprofil', wert: `${stundenText(p.minuten)} (${anteil} % der Grenze)` },
      { name: 'Grenze', wert: stundenText(p.grenze) },
      { name: frei >= 0 ? 'Noch frei' : 'Überschritten um', wert: stundenText(Math.abs(frei)) },
      ...(p.hoch ? [{ name: 'Hochrechnung', wert: `${stundenText(p.hoch.minuten)} am Quartalsende` }] : []),
      { name: 'Tage über Limit', wert: `${p.tageUeber} (über ${stundenText(p.tagesgrenze)} am Tag)` },
      ...(p.bisTag ? [{ name: 'Stand der Datei', wert: TT_MM_JJJJ(p.bisTag) }] : []),
    ],
  }
  const grundlage = [`Gezählt ist ${wer} (${p.umfang}), aus der aktiven CON-Datei${p.bisTag ? ` mit Leistungen bis ${TT_MM_JJJJ(p.bisTag)}` : ''} — dieselbe Rechnung wie im Reiter „Prüfzeiten GKV“.`]
  // In der Zifferneingabe zählen die eigenen Einträge mit — das ist eine zweite Zahl, und sie steht dabei.
  if (eingabe && eingabe.quartal === q && eingabe.minuten !== p.minuten) {
    const rest = eingabe.grenze - eingabe.minuten
    grundlage.push(`Mit Ihren eigenen Einträgen aus der Zifferneingabe sind es ${stundenText(eingabe.minuten)}; ${rest >= 0 ? `frei wären dann noch ${stundenText(rest)}` : `die Grenze wäre dann um ${stundenText(-rest)} überschritten`}.`)
  }
  grundlage.push('Ein anderes Quartal wählen Sie im Reiter.')
  return {
    text: [saetze[0], saetze.slice(1).join(' '), grundlage.join(' '), 'Quelle: Reiter „Prüfzeiten GKV“ (Prüfzeiten laut EBM Anhang 3, Grenzen nach § 8 der Abrechnungsprüfungs-Richtlinien)'].join('\n\n'),
    kernabsaetze: 1,
    kennzahl: {
      wert: stundenText(Math.abs(frei)),
      text: frei >= 0 ? `noch frei bis zur Grenze von ${stundenText(p.grenze)} · Quartal ${q}` : `über der Grenze von ${stundenText(p.grenze)} · Quartal ${q}`,
      ...(p.grenze > 0 ? { anteil: p.minuten / p.grenze, hochAnteil: p.hoch ? p.hoch.minuten / p.grenze : null } : {}),
    },
    karten: [karte],
    personen: [],
    weiterePersonen: 0,
    reiter: 'pruefzeiten',
  }
}

const stamm = (wort: string) => (wort.length > 6 ? wort.replace(/(?:en|er|es|em|e|n|s)$/, '') : wort)

/** „Wer ist für die Vorsorge fällig?“ — die Fällig-Liste, gezählt wie im Reiter ohne Schalter. */
function faelligantwort(f: Praxisfrage, d: Praxisfaellig): Praxisantwort {
  const tag = TT_MM_JJJJ(d.tag)
  const alle = filtereFaellig(d.personen, { ausgeblendet: new Set(d.ausgeblendet) })
  let personen = f.gruppe ? filtereFaellig(d.personen, { ausgeblendet: new Set(d.ausgeblendet), gruppen: new Set([f.gruppe]) }) : alle
  let thema = f.gruppe ? GRUPPENTITEL[f.gruppe] : null

  const nurPosten = (passt: (p: Faelligperson['posten'][number]) => boolean) => personen.flatMap((p) => (p.posten.some(passt) ? [{ ...p, posten: p.posten.filter(passt) }] : []))
  if (f.ziffern.length > 0) {
    personen = nurPosten((x) => f.ziffern.includes(x.gop.slice(0, 5)))
    thema = `die ${f.ziffern.join(', ')}`
  } else if (f.stichwoerter.length > 0) {
    // Ein Wort der Frage, das im Titel eines Vorschlags steht („Hautkrebs-Screening möglich“), grenzt die Liste ein.
    const titelwoerter = (titel: string) => normalisiere(titel).split(' ')
    const trifft = (wort: string, titel: string) => titelwoerter(titel).some((t) => t.length >= 4 && (t.startsWith(stamm(wort)) || (wort.length >= 6 && wort.startsWith(t))))
    const bekannt = f.stichwoerter.filter((w) => alle.some((p) => p.posten.some((x) => trifft(w, x.titel))))
    const fremd = f.stichwoerter.filter((w) => !bekannt.includes(w))
    if (bekannt.length > 0) {
      personen = nurPosten((x) => bekannt.some((w) => trifft(w, x.titel)))
      thema = [...new Set(personen.flatMap((p) => p.posten.map((x) => x.titel)))].slice(0, 3).map((t) => `„${t}“`).join(', ')
    } else if (!f.gruppe && fremd.length > 0) {
      // Die Liste kennt das Thema nicht — das sagt der Lotse, statt alle zu nennen.
      const titel = [...new Set(alle.flatMap((p) => p.posten.map((x) => x.titel)))].sort()
      return leer(
        `Zu „${fremd.join(' ')}“ führt die Fällig-Liste nichts. ${titel.length > 0 ? `Am ${tag} kennt sie diese Anlässe:\n\n${titel.slice(0, 14).map((t) => `- ${t}`).join('\n')}\n\nFragen Sie nach einem davon, nach „Vorsorge“ oder „Impfung“ — oder nach allen: „Wer ist fällig?“` : `Am ${tag} steht dort bei keinem Patienten etwas an.`}\n\nQuelle: Reiter „Fällig-Liste“`,
        'faellig'
      )
    }
  }

  const grundlage = `Grundlage: ${d.seit ? `die Quartale ab ${quartalAlsText(d.seit)} der aktiven CON-Datei` : 'nur das laufende Quartal der aktiven CON-Datei'} und Ihre Einträge, gedachter Besuchstag ${tag}; angesehen wurden ${d.geprueft.toLocaleString('de-DE')} Patienten${d.ohneDaten > 0 ? ` (${d.ohneDaten} ohne Geburtsdatum, über sie lässt sich nichts sagen)` : ''}.`
  const grenzen = 'Nicht mitgezählt sind ausgeblendete Vorschläge und Vorsorge, die nur aus kurzer Vorgeschichte geschlossen ist — beides zeigt der Reiter per Schalter. Was andernorts erbracht wurde (Impfzentrum, Facharzt), steht nicht in der Datei: Die Liste gibt Hinweise, die Akte entscheidet.'
  const quelle = 'Quelle: Reiter „Fällig-Liste“ (dieselben Regeln wie die Vorschläge der Zifferneingabe)'

  if (personen.length === 0) {
    return leer(`${thema ? `Für ${thema}` : 'Laut Fällig-Liste'} steht am ${tag} bei keinem Patienten etwas an.\n\n${grundlage} ${grenzen}\n\n${quelle}`, 'faellig')
  }

  const summe = faelligsumme(personen)
  // Je Anlass: wie viele Patienten — die häufigsten zuerst.
  const jeAnlass = new Map<string, { gop: string; titel: string; anzahl: number }>()
  for (const p of personen) {
    for (const x of p.posten) {
      const schluessel = `${x.gop.slice(0, 5)}|${x.titel}`
      const eintrag = jeAnlass.get(schluessel) ?? { gop: x.gop.slice(0, 5), titel: x.titel, anzahl: 0 }
      eintrag.anzahl++
      jeAnlass.set(schluessel, eintrag)
    }
  }
  const anlaesse = [...jeAnlass.values()].sort((a, b) => b.anzahl - a.anzahl || a.gop.localeCompare(b.gop))
  const zeilen = anlaesse.slice(0, 10).map((a) => `- **${a.gop}** ${a.titel}: ${a.anzahl} ${a.anzahl === 1 ? 'Patient' : 'Patienten'}`)
  const kopf = `${thema ? `Für ${thema} ${summe.personen === 1 ? 'ist' : 'sind'}` : 'Laut Fällig-Liste steht bei'} **${summe.personen.toLocaleString('de-DE')} ${summe.personen === 1 ? 'Patient' : 'Patienten'}**${thema ? ' fällig' : ' etwas an'} (${summe.posten.toLocaleString('de-DE')} ${summe.posten === 1 ? 'Vorschlag' : 'Vorschläge'}, zusammen rund ${euro(summe.cent)} laut EBM).`
  const gezeigt = personen.slice(0, MAX_PERSONEN)
  return {
    text: [kopf, `${zeilen.join('\n')}${anlaesse.length > zeilen.length ? `\n- … und ${anlaesse.length - zeilen.length} weitere Anlässe` : ''}`, `${grundlage} ${grenzen}`, quelle].join('\n\n'),
    kernabsaetze: 2,
    kennzahl: { wert: `${summe.personen.toLocaleString('de-DE')} ${summe.personen === 1 ? 'Patient' : 'Patienten'}`, text: `${thema ? `fällig für ${thema}` : 'mit einem offenen Vorschlag'} · ${summe.posten.toLocaleString('de-DE')} ${summe.posten === 1 ? 'Vorschlag' : 'Vorschläge'}, rund ${euro(summe.cent)} laut EBM` },
    karten: [],
    personen: gezeigt.map((p) => ({ patientennummer: p.patientennummer, alter: p.alter, posten: p.posten.map((x) => ({ gop: x.gop, titel: x.titel })), cent: p.posten.reduce((s, x) => s + x.cent, 0) })),
    weiterePersonen: personen.length - gezeigt.length,
    reiter: 'faellig',
  }
}

/** „Was hat die Prüfung gebracht?“ — die Zahlen des Reiters „Bilanz“. */
function bilanzantwort(d: Praxisbilanz): Praxisantwort {
  const b = d.bilanz
  const q = quartalAlsText(b.quartal)
  const vermieden = b.vermieden.bestaetigt.cent + b.vermieden.abgehakt.cent
  const offen = b.mehr.offen
  const faktor = d.vergleich.faktor
  const lizenz = `Die Lizenz ${d.tarifname} kostet ${euro(d.vergleich.lizenzCent)} im Quartal${d.vergleich.angenommen ? ' (Testzeitraum: gerechnet ist mit ihrem Preis)' : ''}.`
  const kopf =
    faktor === null
      ? offen.cent > 0
        ? `Im Quartal ${q} ist noch nichts umgesetzt. Möglich sind rund **${euro(offen.cent)}** zusätzliches Honorar aus ${offen.anzahl} offenen ${offen.anzahl === 1 ? 'Hinweis' : 'Hinweisen'} („Nachtragen“ und „Potenzial“). Haken Sie in der Prüfung ab, was Sie nachgetragen haben — ab dann zählt die Bilanz mit.`
        : `Im Quartal ${q} ist noch nichts umgesetzt, und es stehen keine Hinweise mit zusätzlichem Honorar offen.`
      : `Im Quartal ${q} hat Ziffernlotse Ihnen rund **${euro(b.umgesetztCent)}** zusätzliches Honorar gebracht: ${euro(b.mehr.bestaetigt.cent)} in der Datei bestätigt, ${euro(b.mehr.abgehakt.cent)} abgehakt. ${faktor >= 1 ? `Das ist das ${faktor.toLocaleString('de-DE', { maximumFractionDigits: 1 })}-Fache des Lizenzpreises für dieses Quartal.` : `Das sind ${Math.round(faktor * 100)} % des Lizenzpreises für dieses Quartal.`}${offen.cent > 0 ? ` Offen sind noch ${offen.anzahl} ${offen.anzahl === 1 ? 'Hinweis' : 'Hinweise'} mit rund ${euro(offen.cent)}.` : ''}`
  const zeile = (name: string, w: { anzahl: number; cent: number }) => ({ name, wert: `${euro(w.cent)} · ${w.anzahl} ${w.anzahl === 1 ? 'Hinweis' : 'Hinweise'}` })
  const karte: Faktenkarte = {
    gop: '',
    titel: `Bilanz · Quartal ${q}`,
    zeilen: [
      { name: 'Zusätzliches Honorar', wert: `${euro(b.umgesetztCent)} umgesetzt` },
      zeile(BILANZSTAND_TITEL.bestaetigt, b.mehr.bestaetigt),
      zeile(BILANZSTAND_TITEL.abgehakt, b.mehr.abgehakt),
      zeile(BILANZSTAND_TITEL.offen, b.mehr.offen),
      { name: 'Vermiedene Kürzungen', wert: `${euro(vermieden)} · offen noch ${b.vermieden.offen.anzahl} ${b.vermieden.offen.anzahl === 1 ? 'Hinweis' : 'Hinweise'} (${euro(b.vermieden.offen.cent)})` },
      { name: 'Zu prüfen', wert: `${b.pruefen.offen.anzahl} offen, ${b.pruefen.abgehakt.anzahl + b.pruefen.bestaetigt.anzahl} erledigt` },
      { name: 'Lizenz', wert: `${euro(d.vergleich.lizenzCent)} im Quartal` },
    ],
  }
  const versionen = b.versionen.length
  return {
    text: [
      kopf,
      `${lizenz} Vermiedene Kürzungen (Hinweise „Entfernen“) stehen daneben und sind nicht eingerechnet${vermieden > 0 ? `: ${euro(vermieden)}` : ''}.`,
      `Gerechnet ist aus ${versionen === 1 ? 'der einen Version' : `allen ${versionen} Versionen`} des Quartals und den Haken „erledigt“ aus der Prüfung — dieselbe Rechnung wie im Reiter „Bilanz“. Die Beträge sind Näherungen laut EBM (Punkte mal Orientierungswert), kein Honorarbescheid.`,
      'Quelle: Reiter „Bilanz“',
    ].join('\n\n'),
    kernabsaetze: 1,
    kennzahl:
      faktor === null
        ? { wert: euro(offen.cent), text: `zusätzliches Honorar möglich · ${offen.anzahl} ${offen.anzahl === 1 ? 'offener Hinweis' : 'offene Hinweise'} im Quartal ${q}, noch nichts umgesetzt` }
        : { wert: euro(b.umgesetztCent), text: `zusätzliches Honorar umgesetzt · Quartal ${q}` },
    karten: [karte],
    personen: [],
    weiterePersonen: 0,
    reiter: 'bilanz',
  }
}

/**
 * Die Antwort auf eine Frage zur Praxis. `eingabe`: der Stand der Zifferneingabe
 * (mit den eigenen Einträgen), wo der Lotse dort steht.
 */
export function praxisantwort(f: Praxisfrage, daten: Praxisdaten, eingabe: { quartal: string; minuten: number; grenze: number } | null = null): Praxisantwort {
  if (f.thema === 'anderes') {
    return leer(`Das kann ich nicht beantworten: Umsatz, Fallzahlen oder das Regelleistungsvolumen rechnet das Programm nicht, und ich rate nicht.\n\n${WAS_GEHT}`)
  }
  if (daten.fehler) return leer(daten.fehler, f.thema === 'pruefzeit' ? 'pruefzeiten' : f.thema)
  if (f.thema === 'pruefzeit') {
    if (daten.pruefzeit === undefined) return leer(NICHT_VERBUNDEN)
    return daten.pruefzeit ? pruefzeitantwort(daten.pruefzeit, eingabe) : OHNE_VERSION('Die Prüfzeiten', 'pruefzeiten')
  }
  if (f.thema === 'faellig') {
    if (daten.faellig === undefined) return leer(NICHT_VERBUNDEN)
    return daten.faellig ? faelligantwort(f, daten.faellig) : OHNE_VERSION('Die Fällig-Liste', 'faellig')
  }
  if (daten.bilanz === undefined) return leer(NICHT_VERBUNDEN)
  return daten.bilanz
    ? bilanzantwort(daten.bilanz)
    : leer('Die Bilanz rechnet mit den Versionen Ihrer CON-Pakete und den Haken „erledigt“ aus der Prüfung. Noch ist keine Version hochgeladen — danach beantworte ich die Frage.', 'bilanz')
}
