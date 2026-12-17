/**
 * Reiter und Einstellungen des Programms.
 *
 * ── Ein neuer Reiter ────────────────────────────────────────────────────────
 * 1. Hier in `PROGRAMMREITER` eintragen (Kennung, Titel, ein Satz dazu).
 * 2. In `programm/src/oberflaeche.ts` unter `ANSICHTEN` sagen, was er zeichnet,
 *    und in `programm/src/seitenleiste.ts` sein Symbol hinterlegen.
 * Mehr nicht: Seitenleiste, Einstellungen (Reihenfolge, Ausblenden,
 * Startansicht) und gespeicherte Einstellungen älterer Fassungen nehmen ihn von
 * selbst auf — er erscheint an seinem Platz in `PROGRAMMREITER`.
 *
 * ── Tolerant lesen ──────────────────────────────────────────────────────────
 * `leseEinstellungen` wirft nie und liefert immer etwas Brauchbares: Was eine
 * Datei an Unbekanntem enthält (etwa einen Reiter, den es nicht mehr gibt),
 * fällt weg; was ihr fehlt, kommt aus dem Standard.
 *
 * Diese Datei rechnet nur — sie kennt weder Datei noch Fenster.
 */

import { STANDARDPROFIL, leseProfil, type Profil } from '../produkt/regionen'

export const PROGRAMMREITER = [
  { id: 'dateiupload', titel: 'Dateiupload', hinweis: 'CON-Pakete hochladen, Versionen aktivieren und vergleichen' },
  { id: 'pruefung', titel: 'Prüfung', hinweis: 'Die aktive Version gegen das Regelwerk prüfen' },
  { id: 'faellig', titel: 'Fällig-Liste', hinweis: 'Was bei welchem Patienten beim nächsten Besuch ansteht: Impfung, Vorsorge, Pauschalen' },
  { id: 'vorhaltepauschale', titel: 'Vorhaltepauschale', hinweis: 'Die zehn Kriterien der Vorhaltepauschale je Quartal der aktiven Version' },
  { id: 'pruefzeiten', titel: 'Prüfzeiten GKV', hinweis: 'Tages- und Quartalsprofil der Plausibilitätsprüfung je Arzt und Quartal' },
  { id: 'ziffern', titel: 'Zifferneingabe', hinweis: 'Ziffern eintragen, Zeitprofil, KI-Lotse' },
  { id: 'bilanz', titel: 'Bilanz', hinweis: 'Was die Hinweise im Quartal gebracht haben — in Euro, neben dem Preis der Lizenz' },
  { id: 'regelwerk', titel: 'Regelwerk', hinweis: 'Alle Regeln der Prüfung zum Nachlesen' },
] as const

export type Reiterkennung = (typeof PROGRAMMREITER)[number]['id']
export const REITERKENNUNGEN: readonly Reiterkennung[] = PROGRAMMREITER.map((r) => r.id)
/** Womit das Programm ohne eigene Wahl öffnet — ohne aktive Version zeigt die Prüfung den Weg zum Dateiupload. */
const STANDARDSTART: Reiterkennung = 'pruefung'
const ersatzstart = (sichtbar: readonly Reiterkennung[]) => (sichtbar.includes(STANDARDSTART) ? STANDARDSTART : sichtbar[0])
const istReiter = (wert: unknown): wert is Reiterkennung => REITERKENNUNGEN.includes(wert as Reiterkennung)
export const reiter = (id: Reiterkennung) => PROGRAMMREITER.find((r) => r.id === id)!

export const SCHRIFTGROESSEN = ['normal', 'gross', 'sehr-gross'] as const
export type Schriftgroesse = (typeof SCHRIFTGROESSEN)[number]
export const SCHRIFT_TITEL: Record<Schriftgroesse, string> = { normal: 'Normal', gross: 'Groß', 'sehr-gross': 'Sehr groß' }

/**
 * Angaben der Praxis, die nicht in der Abrechnung stehen — für die
 * Vorhaltepauschale. Eingetragen werden sie nur in den Einstellungen.
 */
export interface Praxisangaben {
  /** Hausärztinnen und Hausärzte in der Praxis (in halben Stellen, 1 bis 50) — für die Fallzahl je Hausarzt. */
  hausaerzte: number
  /** Fachgleiche (Teil-)BAG oder angestellte Hausärzte — dann braucht es die 99305 nicht. */
  bag: boolean
  /** Die Praxis bietet die geforderten Sprechzeiten an. */
  sprechzeiten: boolean
  /**
   * Die Praxis hat „1“ bei den Hausärzten ausdrücklich bestätigt, obwohl die
   * Datei mehrere LANR nennt — dann fragt das Programm nicht wieder. Steht nur
   * da, wenn es gilt.
   */
  hausaerzteBestaetigt?: true
  /** Die Praxis hat „keine BAG“ ausdrücklich bestätigt, obwohl die Datei mehrere LANR nennt. Steht nur da, wenn es gilt. */
  bagBestaetigt?: true
}

/**
 * Stehen in der Abrechnung Leistungen mehrerer LANR, während bei den Hausärzten
 * noch die Vorgabe 1 steht, schlägt das Programm deren Zahl vor — sonst rechnet
 * die Vorhaltepauschale die Fälle der ganzen Praxis auf einen Hausarzt.
 * `null`: nichts vorzuschlagen. Übernommen wird nie von selbst, denn nicht jede
 * LANR ist ein Hausarzt in voller Stelle.
 */
export function hausaerzteVorschlag(angaben: Praxisangaben, lanrInDatei: number): number | null {
  if (angaben.hausaerzteBestaetigt || angaben.hausaerzte !== 1 || !Number.isInteger(lanrInDatei) || lanrInDatei < 2) return null
  return Math.min(lanrInDatei, 50)
}

/**
 * Mehrere LANR in der Abrechnung sprechen für eine BAG oder angestellte Ärzte —
 * ist der Haken dafür nicht gesetzt, weist das Programm darauf hin. Jedes Login
 * pflegt die Praxisangaben für sich; so bleibt die Angabe bei allen Ärzten einer
 * Praxis gleich, ohne dass sie einander etwas abschreiben müssen. Gesetzt wird
 * der Haken nie von selbst: Ob die Ärzte fachgleich sind, weiß nur die Praxis.
 */
export function bagVorschlag(angaben: Praxisangaben, lanrInDatei: number): boolean {
  return !angaben.bag && !angaben.bagBestaetigt && Number.isInteger(lanrInDatei) && lanrInDatei >= 2
}

export const standardpraxisangaben = (): Praxisangaben => ({ hausaerzte: 1, bag: false, sprechzeiten: false })

export function lesePraxisangaben(roh: unknown): Praxisangaben {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const zahl = typeof r.hausaerzte === 'number' ? Math.round(r.hausaerzte * 2) / 2 : NaN
  const hausaerzte = Number.isFinite(zahl) && zahl >= 1 && zahl <= 50 ? zahl : 1
  return { hausaerzte, bag: r.bag === true, sprechzeiten: r.sprechzeiten === true, ...(r.hausaerzteBestaetigt === true && hausaerzte === 1 ? { hausaerzteBestaetigt: true as const } : {}), ...(r.bagBestaetigt === true && r.bag !== true ? { bagBestaetigt: true as const } : {}) }
}

export interface Programmeinstellungen {
  fassung: 1
  /** Alle Reiter, in der Reihenfolge der Seitenleiste. */
  reihenfolge: Reiterkennung[]
  ausgeblendet: Reiterkennung[]
  /** Womit das Programm öffnet: ein fester Reiter oder der zuletzt benutzte. */
  start: Reiterkennung | 'zuletzt'
  zuletzt: Reiterkennung | null
  /** Seitenleiste nur mit Symbolen. */
  schmal: boolean
  schrift: Schriftgroesse
  /** Geladene Probeabrechnungen auf diesem Rechner aufbewahren — sie stehen beim nächsten Start wieder da. */
  abrechnungenSpeichern: boolean
  /** Die EBM-Fassung, die das Programm zuletzt gezeigt hat (`Stand|erstellt`) — für den Hinweis nach einer Aktualisierung. */
  ebmGesehen: string | null
  /** Kennung der zuletzt gezeigten Neuerung (`kern/produkt/neuerungen.ts`) — für die Karte nach einem Update. */
  neuerungGesehen: string | null
  /** KV-Bezirk, Fachgruppe und Praxissoftware — danach richtet sich, welche Regeln gelten. */
  profil: Profil
  /** Steht in der Seitenleiste unter dem Programmnamen. Leer ist erlaubt. */
  praxisname: string
  /** Angaben für die Vorhaltepauschale (Zahl der Hausärzte, Zusammenarbeit, Sprechzeiten). */
  praxisangaben: Praxisangaben
  /** Die Einrichtung beim ersten Start ist abgeschlossen (samt Bestätigung des Hinweises zur Verantwortung). */
  eingerichtet: boolean
  /** Nach so vielen Minuten ohne Eingabe sperrt das Programm (Willkommensmaske, Passwort). */
  sperreMinuten: Sperrminuten
}

/** Wählbare Zeiten bis zur automatischen Abmeldung (Minuten). */
export const SPERRMINUTEN = [1, 2, 5, 10, 15, 30, 60] as const
export type Sperrminuten = (typeof SPERRMINUTEN)[number]
export const STANDARD_SPERRMINUTEN: Sperrminuten = 5

export const standardeinstellungen = (): Programmeinstellungen => ({
  fassung: 1,
  reihenfolge: [...REITERKENNUNGEN],
  ausgeblendet: [],
  start: STANDARDSTART,
  zuletzt: null,
  schmal: false,
  schrift: 'normal',
  abrechnungenSpeichern: true,
  ebmGesehen: null,
  neuerungGesehen: null,
  profil: { ...STANDARDPROFIL },
  praxisname: '',
  praxisangaben: standardpraxisangaben(),
  eingerichtet: false,
  sperreMinuten: STANDARD_SPERRMINUTEN,
})

export function leseEinstellungen(roh: unknown): Programmeinstellungen {
  const r = (roh ?? {}) as Record<string, unknown>
  const liste = (wert: unknown) => [...new Set((Array.isArray(wert) ? wert : []).filter(istReiter))]
  const gespeichert = liste(r.reihenfolge)
  // Reiter, die eine ältere Datei noch nicht kennt, kommen an ihren Platz im
  // Standard: vor den nächsten Reiter, der dort nach ihnen steht — sonst ans Ende.
  const reihenfolge = [...gespeichert]
  REITERKENNUNGEN.forEach((id, stelle) => {
    if (reihenfolge.includes(id)) return
    const danach = REITERKENNUNGEN.slice(stelle + 1).find((x) => reihenfolge.includes(x))
    reihenfolge.splice(danach ? reihenfolge.indexOf(danach) : reihenfolge.length, 0, id)
  })
  let ausgeblendet = liste(r.ausgeblendet)
  // Mindestens ein Reiter bleibt sichtbar.
  if (ausgeblendet.length >= reihenfolge.length) ausgeblendet = []
  const sichtbar = reihenfolge.filter((id) => !ausgeblendet.includes(id))
  return {
    fassung: 1,
    reihenfolge,
    ausgeblendet,
    start: r.start === 'zuletzt' ? 'zuletzt' : istReiter(r.start) && sichtbar.includes(r.start) ? r.start : ersatzstart(sichtbar),
    zuletzt: istReiter(r.zuletzt) ? r.zuletzt : null,
    schmal: r.schmal === true,
    schrift: SCHRIFTGROESSEN.includes(r.schrift as Schriftgroesse) ? (r.schrift as Schriftgroesse) : 'normal',
    abrechnungenSpeichern: r.abrechnungenSpeichern !== false,
    ebmGesehen: typeof r.ebmGesehen === 'string' && r.ebmGesehen.length <= 40 ? r.ebmGesehen : null,
    neuerungGesehen: typeof r.neuerungGesehen === 'string' && r.neuerungGesehen.length <= 80 ? r.neuerungGesehen : null,
    profil: leseProfil(r.profil),
    praxisname: typeof r.praxisname === 'string' ? r.praxisname.trim().slice(0, 80) : '',
    praxisangaben: lesePraxisangaben(r.praxisangaben),
    eingerichtet: r.eingerichtet === true,
    sperreMinuten: SPERRMINUTEN.includes(r.sperreMinuten as Sperrminuten) ? (r.sperreMinuten as Sperrminuten) : STANDARD_SPERRMINUTEN,
  }
}

/** Die Reiter der Seitenleiste, in ihrer Reihenfolge. */
export function sichtbareReiter(e: Programmeinstellungen): Reiterkennung[] {
  return e.reihenfolge.filter((id) => !e.ausgeblendet.includes(id))
}

/** Der Reiter, mit dem das Programm öffnet. */
export function startreiter(e: Programmeinstellungen): Reiterkennung {
  const sichtbar = sichtbareReiter(e)
  const wunsch = e.start === 'zuletzt' ? e.zuletzt : e.start
  return wunsch && sichtbar.includes(wunsch) ? wunsch : ersatzstart(sichtbar)
}

/** Schiebt einen Reiter um einen Platz nach oben (-1) oder unten (+1). */
export function verschiebe(e: Programmeinstellungen, id: Reiterkennung, richtung: -1 | 1): Programmeinstellungen {
  const von = e.reihenfolge.indexOf(id)
  const nach = von + richtung
  if (von < 0 || nach < 0 || nach >= e.reihenfolge.length) return e
  const reihenfolge = [...e.reihenfolge]
  ;[reihenfolge[von], reihenfolge[nach]] = [reihenfolge[nach], reihenfolge[von]]
  return { ...e, reihenfolge }
}

/** Blendet einen Reiter aus oder ein. Der letzte sichtbare bleibt; ein fester Startreiter weicht auf den ersten sichtbaren. */
export function setzeSichtbar(e: Programmeinstellungen, id: Reiterkennung, sichtbar: boolean): Programmeinstellungen {
  const ausgeblendet = sichtbar ? e.ausgeblendet.filter((x) => x !== id) : [...new Set([...e.ausgeblendet, id])]
  if (ausgeblendet.length >= e.reihenfolge.length) return e
  const neu = { ...e, ausgeblendet }
  return neu.start !== 'zuletzt' && ausgeblendet.includes(neu.start) ? { ...neu, start: ersatzstart(sichtbareReiter(neu)) } : neu
}

/**
 * Hat sich der hinterlegte EBM geändert, seit das Programm ihn zuletzt gezeigt
 * hat? Beim allerersten Start gibt es nichts zu melden.
 */
export function ebmWechsel(gesehen: string | null, stand: string, erstellt: string): { bisher: string; jetzt: string } | null {
  const kennung = `${stand}|${erstellt}`
  if (!gesehen || gesehen === kennung) return null
  const [alterStand, alterTag] = gesehen.split('|')
  return { bisher: alterStand === stand ? `${alterStand} (Fassung vom ${alterTag})` : alterStand, jetzt: alterStand === stand ? `${stand} (Fassung vom ${erstellt})` : stand }
}
