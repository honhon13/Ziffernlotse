import { EBM_LEGENDEN } from './ebmlegenden.daten'
import { EBM_STAND, ebmZeit, type EbmZeit } from './ebmzeiten'
import { aktiveRegion } from '../produkt/regionen'
import { quelleVon, regionalvarianten, regionalziffern, verzeichnis, type Regionalquelle } from './regional'

/**
 * Suche im hinterlegten EBM — ohne Netz und ohne KI.
 *
 * Zwei Aufrufer:
 *   · das Feld „Ziffer eintragen": Wer „Hausbesuch" tippt, bekommt die 01410,
 *     ohne dass eine Anfrage an die Claude-API geht;
 *   · die KI-Frage: Das Modell bekommt diese Suche als Werkzeug und liest den
 *     Wortlaut hier, statt Seiten aus dem Netz zu laden. Das ist der größte
 *     Posten beim Verbrauch gewesen (docs/ziffernvorschlag.md).
 *
 * Gesucht wird nur in den Kapiteln, die eine Hausarztpraxis abrechnen kann
 * (`werkzeuge/ebm-legenden.ts`) — und in den regionalen Ziffern des eingestellten
 * KV-Bezirks (`regional.ts`: Impfungen, in Westfalen-Lippe auch DMP), die nicht im EBM stehen. Die Ziffern eines
 * anderen Bezirks findet die Suche nicht. Nur auf dem Server einbinden — die Daten sind
 * ein halbes Megabyte.
 */

export interface Legende {
  gop: string
  /** Seite der EBM-Gesamtfassung — die Fundstelle zum Nachlesen. */
  seite: number
  punkte: number | null
  text: string
  /** Der Anfang des Wortlauts bis zum ersten Abschnitt — als Überschrift. */
  titel: string
  zeit: EbmZeit | undefined
  /** Eine regionale Ziffer (Impfung, DMP) — nicht aus dem EBM; `seite` ist dann 0. */
  regional?: true
  /** Bei einer regionalen Ziffer: der KV-Bezirk, aus dessen Verzeichnis sie stammt. */
  region?: string
  /** Bei regionalen Ziffern: wo sie steht. */
  quelle?: Regionalquelle
  /** Vergütung in Cent, wo es keine Punktzahl gibt (regionale Ziffern). */
  preisCent?: number | null
}

const TITELENDE = / (?:Obligater Leistungsinhalt|Fakultativer Leistungsinhalt|Die Gebührenordnungsposition|Die Berechnung|Abrechnungsbestimmung|Anmerkung|je |einmal |höchstens )/

/** Die Legenden des EBM — bundesweit, für jeden Bezirk dieselben. */
const LEGENDEN: ReadonlyMap<string, Legende> = new Map(
  EBM_LEGENDEN.map(([gop, seite, punkte, text]) => {
    const schnitt = text.search(TITELENDE)
    const titel = (schnitt > 20 ? text.slice(0, schnitt) : text).slice(0, 160)
    // Die Versichertenpauschale hat fünf Punktzahlen nach Alter — die erste
    // als „die" Punktzahl zu nennen wäre falsch.
    return [gop, { gop, seite, punkte: gop.endsWith('000') ? null : punkte, text, titel, zeit: ebmZeit(gop) }] as [string, Legende]
  })
)

/** Die regionalen Ziffern EINES Bezirks, mit Buchstabe als eigener Eintrag. */
const REGIONALLEGENDEN = new Map<string, ReadonlyMap<string, Legende>>()
function regionallegenden(region: string): ReadonlyMap<string, Legende> {
  let fertig = REGIONALLEGENDEN.get(region)
  if (!fertig) {
    fertig = new Map(
      regionalziffern(region).map((z): [string, Legende] => [
        z.gop,
        { gop: z.gop, seite: 0, punkte: null, text: z.suchtext, titel: z.bezeichnung, zeit: { bezeichnung: z.bezeichnung, pruefzeitMinuten: 0, eignung: 'KEINE', regional: true }, regional: true, region, preisCent: z.preisCent, quelle: quelleVon(z, region) },
      ])
    )
    REGIONALLEGENDEN.set(region, fertig)
  }
  return fertig
}

const nachschlagen = (gop: string, region: string): Legende | undefined => LEGENDEN.get(gop) ?? regionallegenden(region).get(gop)

export const LEGENDEN_ANZAHL = LEGENDEN.size

export function legende(gop: string, region: string = aktiveRegion()): Legende | undefined {
  // Erst genau (89100A), dann fünfstellig — bei einer regionalen Nummer ohne
  // Buchstaben die erste Variante.
  return nachschlagen(gop, region) ?? nachschlagen(gop.slice(0, 5), region) ?? regionallegenden(region).get(regionalvarianten(gop, region)[0]?.gop ?? '')
}

/** „EBM 1/2026, Seite 183" — so lässt sich die Stelle in der Gesamtfassung der KBV finden. */
export function fundstelle(l: Legende): string {
  if (l.regional) {
    const v = verzeichnis(l.region)
    const q = l.quelle
    return q ? `${q.name}${q.stand ? ` (Stand ${q.stand})` : ''}, ${v.nummernart} ${l.gop}` : `${v.kurzquelle}${v.stand ? ` (Stand ${v.stand})` : ''}, ${v.nummernart} ${l.gop}`
  }
  return `EBM ${EBM_STAND}, GOP ${l.gop}, Seite ${l.seite}`
}

/** Kleinbuchstaben, Umlaute aufgelöst, nur Buchstaben und Ziffern. */
export function normalisiere(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Wie in der Praxis gesprochen wird → wie es im EBM steht. Bewusst kurz: Die
 * Liste soll die häufigen Wörter des Alltags treffen, kein Wörterbuch sein.
 */
export const SYNONYME: Readonly<Record<string, string[]>> = {
  grippe: ['influenza'],
  keuchhusten: ['pertussis'],
  guertelrose: ['zoster'],
  windpocken: ['varizellen'],
  kinderlaehmung: ['poliomyelitis'],
  polio: ['poliomyelitis'],
  corona: ['covid'],
  hausbesuch: ['besuch'],
  heimbesuch: ['besuch', 'pflegeheim'],
  ultraschall: ['sonographische', 'sonographie'],
  sono: ['sonographische'],
  ekg: ['elektrokardiographische', 'ekg'],
  langzeitekg: ['langzeit', 'ekg'],
  lufu: ['spirographische'],
  lungenfunktion: ['spirographische'],
  spirometrie: ['spirographische'],
  checkup: ['gesundheitsuntersuchung'],
  check: ['gesundheitsuntersuchung'],
  vorsorge: ['frueherkennung', 'gesundheitsuntersuchung'],
  krebsvorsorge: ['frueherkennung', 'krebserkrankungen'],
  hautkrebsscreening: ['hautkrebs'],
  chroniker: ['chronischen'],
  chronikerpauschale: ['chronischen', 'zuschlag'],
  gespraech: ['gespraech'],
  beratung: ['gespraech', 'beratung'],
  telefonat: ['telefonische', 'telefon'],
  anruf: ['telefonische'],
  video: ['videosprechstunde'],
  demenz: ['geriatrisches', 'demenz'],
  geriatrie: ['geriatrisches', 'geriatrischer'],
  assessment: ['basisassessment'],
  palliativ: ['palliativmedizinische'],
  wunde: ['wundbehandlung', 'wunde'],
  wundversorgung: ['wundbehandlung', 'wunde'],
  naht: ['wundbehandlung', 'naht'],
  verband: ['verband'],
  infusion: ['infusion'],
  spritze: ['injektion'],
  blutdruck: ['blutdruckmessung', 'langzeit'],
  langzeitblutdruck: ['langzeit', 'blutdruckmessung'],
  notdienst: ['notfalldienst', 'notfallpauschale'],
  notfall: ['notfallpauschale', 'unvorhergesehene'],
  nachts: ['unvorhergesehene', 'uhr'],
  wochenende: ['unvorhergesehene', 'samstagen'],
  samstag: ['samstagssprechstunde', 'samstagen'],
  bericht: ['bericht', 'brief'],
  arztbrief: ['brief'],
  attest: ['bescheinigung'],
  reha: ['rehabilitation'],
  medikationsplan: ['medikationsplan'],
  psychosomatik: ['psychosomatischer', 'psychosomatische'],
  depression: ['psychosomatischer', 'psychiatrische'],
  schmerz: ['schmerztherapeutische', 'schmerz'],
  akupunktur: ['akupunktur'],
  allergie: ['allergologische', 'allergie'],
  mfa: ['praxisassistenten', 'delegationsfaehige'],
  nappa: ['praxisassistenten'],
  verah: ['praxisassistenten'],
  kind: ['kindern'],
  stuhltest: ['stuhl', 'ifobt'],
  aorta: ['bauchaortenaneurysmen'],
}

/** Wörter ohne Aussage — sie träfen fast jede Legende. */
const STOPPWOERTER = new Set(
  'der die das und oder mit bei von fuer eine einer eines einem einen den dem des ist im in zu zur zum auf aus an als nach auch nicht wegen wurde habe hat war sind dann noch nur mal wie was ich wir patient patientin patienten jahre jahr alt minuten heute gemacht durchgefuehrt gop ziffer ebm'.split(' ')
)

function suchwoerter(begriffe: readonly string[]): string[] {
  const woerter = new Set<string>()
  for (const begriff of begriffe) {
    for (const wort of normalisiere(begriff).split(' ')) {
      if (wort.length < 3 || STOPPWOERTER.has(wort)) continue
      woerter.add(wort)
      for (const anders of SYNONYME[wort] ?? []) woerter.add(anders)
      // „Tetanusimpfung“ → „tetanus“ + „impfung“: So trifft das Wort die Impfziffer.
      const impfung = /^(.{4,})impfung$/.exec(wort)
      if (impfung) {
        woerter.add('impfung')
        woerter.add(impfung[1])
        for (const anders of SYNONYME[impfung[1]] ?? []) woerter.add(anders)
      }
    }
  }
  return [...woerter]
}

interface Suchzeile {
  l: Legende
  titel: string[]
  text: string
}
const alsSuchzeile = (l: Legende): Suchzeile => ({
  l,
  titel: normalisiere(`${l.titel} ${l.zeit?.bezeichnung ?? ''}`).split(' '),
  text: ` ${normalisiere(l.text)} `,
})
const SUCHZEILEN: readonly Suchzeile[] = [...LEGENDEN.values()].map(alsSuchzeile)
const REGIONALE_SUCHZEILEN = new Map<string, readonly Suchzeile[]>()
function suchzeilen(region: string): readonly Suchzeile[] {
  let regional = REGIONALE_SUCHZEILEN.get(region)
  if (!regional) {
    regional = [...regionallegenden(region).values()].map(alsSuchzeile)
    REGIONALE_SUCHZEILEN.set(region, regional)
  }
  return regional.length ? [...SUCHZEILEN, ...regional] : SUCHZEILEN
}

/** Trifft ein Suchwort ein Wort der Legende? Auch als Wortanfang — „besuch" findet „besuche". */
const trifft = (wort: string, ziel: string) => ziel === wort || (wort.length >= 4 && ziel.startsWith(wort)) || (ziel.length >= 5 && wort.startsWith(ziel))

/**
 * Die passendsten Ziffern zu einigen Begriffen, beste zuerst.
 *
 * Eine fünfstellige Zahl unter den Begriffen ist eine Ziffer und steht vorn.
 * Sonst zählt ein Treffer in der Überschrift viel, einer im übrigen Wortlaut
 * wenig, und das hausärztliche Kapitel 3 bekommt einen kleinen Vorsprung.
 */
export function sucheEbm(begriffe: readonly string[], hoechstens = 10, region: string = aktiveRegion()): Legende[] {
  // Eine genannte Ziffer steht vorn; eine regionale Nummer ohne Buchstaben bringt alle ihre Varianten mit.
  const direkt = begriffe
    .flatMap((b) => b.toUpperCase().match(/\b\d{5}[A-Z]?\b/g) ?? [])
    .flatMap((gop) => {
      const genau = nachschlagen(gop, region)
      return genau ? [genau] : regionalvarianten(gop, region).map((z) => nachschlagen(z.gop, region))
    })
    .filter((l): l is Legende => l !== undefined)
  const woerter = suchwoerter(begriffe).filter((w) => !/^\d+$/.test(w))
  if (woerter.length === 0) return [...new Set(direkt)].slice(0, hoechstens)

  const bewertet: { l: Legende; punkte: number }[] = []
  for (const zeile of suchzeilen(region)) {
    let punkte = 0
    let getroffen = 0
    for (const wort of woerter) {
      if (zeile.titel.some((ziel) => trifft(wort, ziel))) {
        punkte += 6
        getroffen++
      } else if (zeile.text.includes(` ${wort}`)) {
        punkte += 1
        getroffen++
      }
    }
    if (punkte === 0) continue
    // Mehrere verschiedene Treffer sind mehr wert als einer, der oft zählt.
    punkte += getroffen * 2
    if (zeile.l.gop.startsWith('03')) punkte += 2
    bewertet.push({ l: zeile.l, punkte })
  }
  bewertet.sort((a, b) => b.punkte - a.punkte || a.l.gop.localeCompare(b.l.gop))
  return [...new Set([...direkt, ...bewertet.map((b) => b.l)])].slice(0, hoechstens)
}

/** Alle Ziffern, die die Suche für einen Bezirk kennt: hausärztlich abrechenbarer EBM und das Verzeichnis der KV. */
export function alleLegenden(region: string = aktiveRegion()): Legende[] {
  return [...LEGENDEN.values(), ...regionallegenden(region).values()]
}

/** Die Ziffern des hausärztlichen Kapitels — als feste Übersicht für den Auftrag an das Modell. */
export function hausarztuebersicht(): string {
  return [...LEGENDEN.values()]
    .filter((l) => l.gop.startsWith('03'))
    .map((l) => `${l.gop} ${l.titel}`)
    .join('\n')
}
