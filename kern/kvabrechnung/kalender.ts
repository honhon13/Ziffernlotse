import { grundziffer, type Bestand } from './regeln'
import type { Pruefzeitstand } from './pruefzeiten'
import { quartalstage } from './pruefzeiten'
import type { Hinweis, Quartal } from './typen'

/**
 * Kalender im Reiter „Prüfzeiten GKV": je Tag des Quartals, wer da war, mit
 * welchen Ziffern, wie viel Tagesprofil — und was an dem Tag auffällt.
 *
 * ── Woher die Tage kommen ───────────────────────────────────────────────────
 * Aus den Leistungstagen der CON-Datei (Feld 5000). Ein Patient „war da",
 * wenn an dem Tag mindestens eine Ziffer für ihn steht. Eine Uhrzeit gibt es
 * nur bei wenigen Ziffern, ein Besuch ohne Ziffer fehlt — der Kalender ist
 * ein Rückblick auf abgerechnete Tage, kein Terminkalender.
 *
 * ── Was markiert wird ───────────────────────────────────────────────────────
 * - Offene Prüfhinweise: Vorschläge der Prüfung, deren Tag feststeht (die
 *   Ziffer steht dort oder gehört dorthin) und die nicht abgehakt sind.
 * - Wochenende und Feiertag mit Leistungen: Notdienstscheine liest das
 *   Programm nicht ein, was dort steht, kommt also aus der Sprechstunde oder
 *   einem Besuch — ein Blick lohnt (Datum vertippt?).
 * - Ungewöhnlich viele Patienten: mindestens anderthalbmal so viele wie an
 *   einem üblichen Werktag (Median) und mindestens fünf mehr.
 */

export interface Kalenderziffer {
  gop: string
  anzahl: number
}

export interface Kalenderpatient {
  patientennummer: string
  ziffern: Kalenderziffer[]
  /** Minuten im Tagesprofil an diesem Tag. */
  minuten: number
}

export interface Kalendertag {
  /** `JJJJ-MM-TT`. */
  tag: string
  /** 0 = Sonntag … 6 = Samstag. */
  wochentag: number
  feiertag: string | null
  /** Samstag, Sonntag oder Feiertag. */
  frei: boolean
  /** Nach Zahl der Ziffern absteigend. */
  patienten: Kalenderpatient[]
  /** Summe der Anzahlen aller Ziffern. */
  leistungen: number
  /** Tagesprofil in Minuten. */
  minuten: number
  /** Offene Prüfhinweise mit diesem Tag. */
  hinweise: Hinweis[]
  /** Deutlich mehr Patienten als an einem üblichen Werktag. */
  vielePatienten: boolean
}

export interface Kalender {
  quartal: Quartal
  /** Alle Tage des Quartals, auch die ohne Leistung. */
  tage: Kalendertag[]
  /** Patienten an einem üblichen Werktag (Median der Werktage mit Leistungen); `null` bei zu wenig Tagen. */
  ueblich: number | null
  /** Ab so vielen Patienten gilt ein Tag als ungewöhnlich voll; `null` wie oben. */
  vielAb: number | null
}

// ── Feiertage ────────────────────────────────────────────────────────────────

/** Bundesland des KV-Bezirks (Westfalen-Lippe und Nordrhein sind beide NRW). */
const LAND: Record<string, string> = {
  kvwl: 'NW', kvno: 'NW', kvbw: 'BW', kvb: 'BY', kvberlin: 'BE', kvbb: 'BB', kvhb: 'HB', kvhh: 'HH', kvhessen: 'HE',
  kvmv: 'MV', kvn: 'NI', kvrlp: 'RP', kvsaarland: 'SL', kvs: 'SN', kvsa: 'ST', kvsh: 'SH', kvt: 'TH',
}

const iso = (d: Date) => d.toISOString().slice(0, 10)
const plusTage = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)

/** Ostersonntag nach der gregorianischen Osterformel (Meeus/Jones/Butcher). */
export function ostersonntag(jahr: number): string {
  const a = jahr % 19
  const b = Math.floor(jahr / 100)
  const c = jahr % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const monat = Math.floor((h + l - 7 * m + 114) / 31)
  const tag = ((h + l - 7 * m + 114) % 31) + 1
  return `${jahr}-${String(monat).padStart(2, '0')}-${String(tag).padStart(2, '0')}`
}

/**
 * Gesetzliche Feiertage eines Jahres im Bundesland des KV-Bezirks.
 *
 * Bundesweit und landesweit geltende Tage. Feiertage nur einzelner Gemeinden
 * (Fronleichnam in Teilen Sachsens und Thüringens, Augsburger Friedensfest)
 * fehlen; Mariä Himmelfahrt zählt in Bayern mit, weil er dort in den meisten
 * Gemeinden gilt. Einmalige Feiertage (etwa Berlin 8. Mai 2025) fehlen.
 */
export function feiertage(jahr: number, region: string): Map<string, string> {
  const land = LAND[region] ?? ''
  const ostern = new Date(`${ostersonntag(jahr)}T00:00:00Z`)
  const fest = (mmtt: string) => `${jahr}-${mmtt}`
  const liste: [string, string, string[] | null][] = [
    [fest('01-01'), 'Neujahr', null],
    [fest('01-06'), 'Heilige Drei Könige', ['BW', 'BY', 'ST']],
    [fest('03-08'), 'Internationaler Frauentag', jahr >= 2023 ? ['BE', 'MV'] : jahr >= 2019 ? ['BE'] : []],
    [iso(plusTage(ostern, -2)), 'Karfreitag', null],
    [iso(plusTage(ostern, 1)), 'Ostermontag', null],
    [fest('05-01'), 'Tag der Arbeit', null],
    [iso(plusTage(ostern, 39)), 'Christi Himmelfahrt', null],
    [iso(plusTage(ostern, 50)), 'Pfingstmontag', null],
    [iso(plusTage(ostern, 60)), 'Fronleichnam', ['BW', 'BY', 'HE', 'NW', 'RP', 'SL']],
    [fest('08-15'), 'Mariä Himmelfahrt', ['SL', 'BY']],
    [fest('09-20'), 'Weltkindertag', jahr >= 2019 ? ['TH'] : []],
    [fest('10-03'), 'Tag der Deutschen Einheit', null],
    [fest('10-31'), 'Reformationstag', jahr >= 2018 ? ['BB', 'MV', 'SN', 'ST', 'TH', 'HB', 'HH', 'NI', 'SH'] : ['BB', 'MV', 'SN', 'ST', 'TH']],
    [fest('11-01'), 'Allerheiligen', ['BW', 'BY', 'NW', 'RP', 'SL']],
    [bussUndBettag(jahr), 'Buß- und Bettag', ['SN']],
    [fest('12-25'), '1. Weihnachtstag', null],
    [fest('12-26'), '2. Weihnachtstag', null],
  ]
  const ergebnis = new Map<string, string>()
  for (const [tag, name, laender] of liste) if (!laender || laender.includes(land)) ergebnis.set(tag, name)
  return ergebnis
}

/** Der Mittwoch vor dem 23. November. */
function bussUndBettag(jahr: number): string {
  const d = new Date(Date.UTC(jahr, 10, 22))
  while (d.getUTCDay() !== 3) d.setUTCDate(d.getUTCDate() - 1)
  return iso(d)
}

// ── Kalender ─────────────────────────────────────────────────────────────────

function median(werte: number[]): number {
  const s = [...werte].sort((a, b) => a - b)
  const mitte = Math.floor(s.length / 2)
  return s.length % 2 ? s[mitte] : (s[mitte - 1] + s[mitte]) / 2
}

/**
 * Der Kalender eines Quartals. `lanr` grenzt auf einen Arzt ein (`null`: ganze
 * Praxis); `stand` liefert das Tagesprofil (aus `pruefzeiten` mit demselben
 * Arzt). `hinweise` sind die offenen Hinweise der Prüfung — bei einem Arzt
 * zählt ein Hinweis nur an Tagen, an denen dieser Arzt den Patienten hatte.
 */
export function kalender(
  bestand: Bestand,
  quartal: Quartal,
  lanr: string | null,
  { stand, hinweise = [], region }: { stand: Pruefzeitstand; hinweise?: readonly Hinweis[]; region: string }
): Kalender {
  const { beginn, ende } = quartalstage(quartal)
  const frei = new Map([...feiertage(Number(beginn.slice(0, 4)), region)])

  // Wer war wann da, mit welchen Ziffern.
  const jeTag = new Map<string, Map<string, Map<string, number>>>()
  for (const fall of bestand.faelleIm(quartal)) {
    for (const l of fall.leistungen) {
      if (!l.datum || l.datum < beginn || l.datum > ende) continue
      if (lanr && l.lanr !== lanr) continue
      const patienten = jeTag.get(l.datum) ?? new Map<string, Map<string, number>>()
      const ziffern = patienten.get(fall.patientennummer) ?? new Map<string, number>()
      ziffern.set(l.gop, (ziffern.get(l.gop) ?? 0) + l.anzahl)
      patienten.set(fall.patientennummer, ziffern)
      jeTag.set(l.datum, patienten)
    }
  }

  // Tagesprofil je Tag und Patient.
  const profil = new Map(stand.tage.map((t) => [t.tag, t]))
  const minutenVon = (tag: string, nr: string) => (profil.get(tag)?.posten ?? []).filter((p) => p.patientennummer === nr).reduce((s, p) => s + p.minuten, 0)

  // Offene Hinweise mit festem Tag.
  const hinweiseJeTag = new Map<string, Hinweis[]>()
  for (const h of hinweise) {
    if (h.quartal !== quartal || !h.tage || h.tagbezug === 'offen') continue
    for (const tag of new Set(h.tage)) {
      if (lanr && h.patientennummer && !jeTag.get(tag)?.has(h.patientennummer)) continue
      hinweiseJeTag.set(tag, [...(hinweiseJeTag.get(tag) ?? []), h])
    }
  }

  const tage: Kalendertag[] = []
  for (let d = new Date(`${beginn}T00:00:00Z`); iso(d) <= ende; d = plusTage(d, 1)) {
    const tag = iso(d)
    const wochentag = d.getUTCDay()
    const feiertag = frei.get(tag) ?? null
    const patienten = [...(jeTag.get(tag) ?? new Map<string, Map<string, number>>()).entries()].map(([patientennummer, ziffern]) => ({
      patientennummer,
      ziffern: [...ziffern.entries()].map(([gop, anzahl]) => ({ gop, anzahl })).sort((a, b) => grundziffer(a.gop).localeCompare(grundziffer(b.gop)) || a.gop.localeCompare(b.gop)),
      minuten: minutenVon(tag, patientennummer),
    }))
    patienten.sort((a, b) => b.minuten - a.minuten || a.patientennummer.localeCompare(b.patientennummer, 'de', { numeric: true }))
    tage.push({
      tag,
      wochentag,
      feiertag,
      frei: wochentag === 0 || wochentag === 6 || feiertag !== null,
      patienten,
      leistungen: patienten.reduce((s, p) => s + p.ziffern.reduce((t, z) => t + z.anzahl, 0), 0),
      minuten: profil.get(tag)?.minuten ?? 0,
      hinweise: hinweiseJeTag.get(tag) ?? [],
      vielePatienten: false,
    })
  }

  // Üblich ist der Median der Werktage mit Patienten — erst ab fünf solchen Tagen.
  const werktage = tage.filter((t) => !t.frei && t.patienten.length > 0).map((t) => t.patienten.length)
  const ueblich = werktage.length >= 5 ? median(werktage) : null
  const vielAb = ueblich === null ? null : Math.ceil(Math.max(ueblich * 1.5, ueblich + 5))
  if (vielAb !== null) for (const t of tage) t.vielePatienten = t.patienten.length >= vielAb

  return { quartal, tage, ueblich, vielAb }
}
