import type { Eignung, Zeiteintrag } from './zeitprofil'

/**
 * Das Zeitprofil aus der Probeabrechnung.
 *
 * ── Warum ───────────────────────────────────────────────────────────────────
 * Was die Ärztin einzeln übernimmt, ist immer nur ein Ausschnitt. Vollständig
 * ist die Probeabrechnung: Dort steht jede abgerechnete Ziffer mit ihrem
 * Leistungstag. Der Prüflauf der KV-Abrechnung liest sie ohnehin — im Browser.
 *
 * ── Was den Browser verlässt ────────────────────────────────────────────────
 * Zählwerte: An welchem Tag stand welche Ziffer wie oft. Praxisweit, über
 * alle Scheine addiert. Keine Patientennummer, kein Schein, keine Diagnose.
 *
 * ── Wie es mit den eigenen Einträgen zusammengeht ───────────────────────────
 * Die Probeabrechnung reicht bis zu ihrem letzten Leistungstag. Für diese
 * Tage ist sie die Grundlage. Ein eigener Eintrag zählt obendrauf, wenn er
 *   · einen Tag DANACH betrifft (heute, gestern — noch in keiner Datei), oder
 *   · NACH dem Stand der Datei eingetragen wurde: Dann kann er nicht in ihr
 *     stehen — so lässt sich ein Tag aus der Datei von Hand weiterführen.
 * Was VOR dem Stand der Datei für einen von ihr abgedeckten Tag eingetragen
 * wurde, steht inzwischen in der Datei und zählt nicht noch einmal. Einträge
 * ohne Zeitpunkt (aus älteren Fassungen) gelten als vorher eingetragen.
 * So ist das Profil vollständig bis zum letzten Prüflauf und aktuell bis
 * heute, ohne dass eine Leistung doppelt zählt.
 *
 * Diese Datei rechnet nur — sie läuft im Browser wie auf dem Server.
 */

export interface Tagesziffer {
  /** `JJJJ-MM-TT`. */
  tag: string
  /** Ohne Zusatzbuchstabe: Die Prüfzeit hängt an der fünfstelligen Ziffer. */
  gop: string
  anzahl: number
}

/**
 * Versichertenpauschalen, deren Prüfzeit vom Alter abhängt. Der Anhang 3 nennt
 * für sie fünf Zeiten und keine für die Ziffer selbst.
 */
export const ALTERSZIFFERN = ['03000', '04000'] as const

export const ALTERSKLASSEN = ['bis 3 Jahre', '4 bis 17 Jahre', '18 bis 53 Jahre', '54 bis 74 Jahre', 'ab 75 Jahre'] as const

/**
 * Macht aus einer Versichertenpauschale ihre Altersklasse: 03000 und Alter 78
 * wird 03005. Dieselben Grenzen wie in der KV-Abrechnung (`punkteVon`): „bis
 * zum vollendeten 4. Lebensjahr" heißt Alter unter 4, „ab Beginn des 76.
 * Lebensjahres" heißt Alter ab 75.
 *
 * Ohne Alter bleibt die Ziffer, wie sie ist — und damit ohne Prüfzeit. Eine
 * Altersklasse zu raten, verfälschte bei 2.500 Fällen die Quartalssumme um
 * viele Stunden.
 */
export function mitAltersklasse(gop: string, alter: number | null): string {
  if (!(ALTERSZIFFERN as readonly string[]).includes(gop) || alter === null || alter < 0) return gop
  const klasse = alter < 4 ? 1 : alter < 18 ? 2 : alter < 54 ? 3 : alter < 75 ? 4 : 5
  return `${gop.slice(0, 4)}${klasse}`
}

const alterAm = (geburtsdatum: string, stichtag: string) => {
  const jahre = Number(stichtag.slice(0, 4)) - Number(geburtsdatum.slice(0, 4))
  return stichtag.slice(5) < geburtsdatum.slice(5) ? jahre - 1 : jahre
}

/** So viele Zeilen nimmt der Server je Quartal an — 92 Tage mal reichlich Ziffern. */
export const MAX_TAGESZIFFERN = 12_000

/**
 * Zählt die Leistungen der Scheine eines Quartals je Tag und Ziffer zusammen.
 *
 * Das Geburtsdatum wird hier — im Browser — gebraucht, um die
 * Versichertenpauschale ihrer Altersklasse zuzuordnen. Weitergegeben wird nur
 * die Klasse als Ziffer (03001 bis 03005), nie das Datum.
 */
export function zaehleLeistungen(
  faelle: readonly { geburtsdatum?: string | null; leistungen: readonly { datum: string; gop: string; anzahl: number }[] }[],
  beginn: string,
  ende: string
): Tagesziffer[] {
  const summen = new Map<string, number>()
  for (const fall of faelle) {
    for (const l of fall.leistungen) {
      const grund = l.gop.slice(0, 5)
      // Leistungstage außerhalb des Quartals und Unlesbares bleiben weg.
      if (!/^\d{5}$/.test(grund) || !/^\d{4}-\d{2}-\d{2}$/.test(l.datum) || l.datum < beginn || l.datum > ende) continue
      const gop = mitAltersklasse(grund, fall.geburtsdatum && /^\d{4}-\d{2}-\d{2}$/.test(fall.geburtsdatum) ? alterAm(fall.geburtsdatum, l.datum) : null)
      const schluessel = `${l.datum}|${gop}`
      summen.set(schluessel, (summen.get(schluessel) ?? 0) + Math.max(1, Math.trunc(l.anzahl) || 1))
    }
  }
  return [...summen.entries()]
    .map(([schluessel, anzahl]) => ({ tag: schluessel.slice(0, 10), gop: schluessel.slice(11), anzahl }))
    .sort((a, b) => a.tag.localeCompare(b.tag) || a.gop.localeCompare(b.gop))
}

/**
 * Liest, was der Browser meldet. Was nicht passt, wird abgewiesen: Tage
 * außerhalb des Quartals, Ziffern mit Buchstaben, doppelte Zeilen. Der Server
 * kennt die Datei nicht — umso enger nimmt er, was er daraus bekommt.
 */
export function leseTagesziffern(
  roh: unknown,
  beginn: string,
  ende: string
): { ok: true; zeilen: Tagesziffer[] } | { ok: false; meldung: string } {
  if (!Array.isArray(roh)) return { ok: false, meldung: 'Die Zählwerte sind nicht lesbar.' }
  if (roh.length > MAX_TAGESZIFFERN) return { ok: false, meldung: 'Zu viele Zählwerte für ein Quartal.' }
  const gesehen = new Set<string>()
  const zeilen: Tagesziffer[] = []
  for (const eintrag of roh) {
    const { tag, gop, anzahl } = (eintrag ?? {}) as Record<string, unknown>
    if (
      typeof tag !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(tag) ||
      Number.isNaN(Date.parse(tag)) ||
      tag < beginn ||
      tag > ende ||
      typeof gop !== 'string' ||
      !/^\d{5}$/.test(gop) ||
      typeof anzahl !== 'number' ||
      !Number.isInteger(anzahl) ||
      anzahl < 1 ||
      anzahl > 100_000 ||
      gesehen.has(`${tag}|${gop}`)
    ) {
      return { ok: false, meldung: 'Die Zählwerte sind nicht lesbar.' }
    }
    gesehen.add(`${tag}|${gop}`)
    zeilen.push({ tag, gop, anzahl })
  }
  return { ok: true, zeilen }
}

export interface Profilposten extends Zeiteintrag {
  gop: string
  bezeichnung: string
  /** Woher der Posten stammt. */
  herkunft: 'abrechnung' | 'eigen'
  /** Nur bei Einträgen der Praxis — zum Löschen. */
  id?: string
  /** Nur bei Einträgen der Praxis: wer eingetragen hat. */
  benutzerName?: string
}

export interface Luecke {
  gop: string
  /** Wie oft die Ziffer im Quartal steht, ohne dass eine Prüfzeit hinterlegt wäre. */
  anzahl: number
}

export interface Verbund {
  posten: Profilposten[]
  /** Letzter Leistungstag der Probeabrechnung; `null` ohne Probeabrechnung. */
  abgedecktBis: string | null
  /** Leistungen der Probeabrechnung insgesamt und mit hinterlegter Prüfzeit. */
  leistungen: number
  mitZeit: number
  /** Ziffern ohne hinterlegte Prüfzeit, häufigste zuerst. */
  luecken: Luecke[]
  /** Eigene Einträge an Tagen, die die Probeabrechnung schon abdeckt, eingetragen vor ihrem Stand — sie zählen nicht mit. */
  ueberdeckt: number
  /** Eigene Einträge an abgedeckten Tagen, eingetragen nach dem Stand der Datei — sie zählen obendrauf. */
  weitergefuehrt: number
}

/**
 * Zählt ein eigener Eintrag zu den Leistungen der Datei hinzu? Ja, wenn er
 * einen Tag nach ihrem letzten Leistungstag betrifft oder nach ihrem Stand
 * eingetragen wurde (siehe oben). Ohne Datei (`abgedecktBis` `null`) zählt jeder.
 */
export function zaehltObendrauf(e: { tag: string; eingetragenAm?: string }, abgedecktBis: string | null, standDerDatei: string | null): boolean {
  if (abgedecktBis === null || e.tag > abgedecktBis) return true
  const stand = standDerDatei === null ? NaN : Date.parse(standDerDatei)
  return e.eingetragenAm !== undefined && !Number.isNaN(stand) && Date.parse(e.eingetragenAm) > stand
}

/**
 * Verbindet Probeabrechnung, hinterlegte Prüfzeiten und eigene Einträge zu den
 * Posten, aus denen das Profil gerechnet wird.
 */
export function verbinde(
  tagesziffern: readonly Tagesziffer[],
  /** Nur `get` wird gebraucht — so passt eine `Map` ebenso wie eine Nachschlagefunktion. */
  zeiten: { get(gop: string): { bezeichnung: string; pruefzeitMinuten: number; eignung: Eignung } | undefined },
  eigene: readonly (Zeiteintrag & { id: string; gop: string; bezeichnung: string; benutzerName?: string; eingetragenAm?: string })[],
  /** Stand der Probeabrechnung (ISO-Zeitpunkt): Was danach eingetragen wurde, kann nicht in ihr stehen. `null`: unbekannt. */
  standDerDatei: string | null = null
): Verbund {
  const abgedecktBis = tagesziffern.reduce<string | null>((max, z) => (max === null || z.tag > max ? z.tag : max), null)
  const posten: Profilposten[] = []
  const ohneZeit = new Map<string, number>()
  let leistungen = 0
  let mitZeit = 0

  for (const z of tagesziffern) {
    leistungen += z.anzahl
    const zeit = zeiten.get(z.gop)
    if (!zeit) {
      ohneZeit.set(z.gop, (ohneZeit.get(z.gop) ?? 0) + z.anzahl)
      continue
    }
    mitZeit += z.anzahl
    posten.push({ tag: z.tag, gop: z.gop, bezeichnung: zeit.bezeichnung, anzahl: z.anzahl, pruefzeitMinuten: zeit.pruefzeitMinuten, eignung: zeit.eignung, herkunft: 'abrechnung' })
  }

  let ueberdeckt = 0
  let weitergefuehrt = 0
  for (const e of eigene) {
    if (abgedecktBis !== null && e.tag <= abgedecktBis) {
      if (!zaehltObendrauf(e, abgedecktBis, standDerDatei)) {
        ueberdeckt++
        continue
      }
      weitergefuehrt++
    }
    posten.push({ ...e, herkunft: 'eigen' })
  }

  const luecken = [...ohneZeit.entries()].map(([gop, anzahl]) => ({ gop, anzahl })).sort((a, b) => b.anzahl - a.anzahl || a.gop.localeCompare(b.gop))
  return { posten, abgedecktBis, leistungen, mitZeit, luecken, ueberdeckt, weitergefuehrt }
}
