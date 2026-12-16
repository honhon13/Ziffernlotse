import { dateistand } from './dateiwahl'
import { leseKvdt } from './kvdt'
import { quartalAlsText, verschiebeQuartal, istQuartal } from './quartal'
import type { Hinweiskategorie, Quartal } from './typen'

/**
 * CON-Pakete: jeder Upload der Probeabrechnung ist eine VERSION.
 *
 * ── Was ein Paket ist ───────────────────────────────────────────────────────
 * Die .con-Dateien der letzten vier Quartale, auf einmal hochgeladen — je
 * Quartal eine Datei. Geprüft wird das jüngste Quartal; die drei davor sind
 * die Vorgeschichte, mit der Chronikerpauschale, Vorsorge-Fristen und
 * Krankheitsfall urteilen.
 *
 * ── Genau eine Version ist aktiv ────────────────────────────────────────────
 * Gegen sie laufen alle Prüfungen. Wer eine andere aktiviert, archiviert die
 * bisherige — gelöscht wird nichts. So lässt sich eine korrigierte Fassung mit
 * einer vergleichen, die schon anhand der Prüfliste abgearbeitet ist.
 *
 * ── Erledigt-Haken je Version ───────────────────────────────────────────────
 * Der Bearbeitungsstatus (offen / erledigt) gehört zur Version: Ein Haken in
 * v02 sagt nichts über v03, bis der Vergleich ihn für „weiterhin offen"
 * übernimmt.
 *
 * Diese Datei rechnet nur — sie kennt weder Platte noch Fenster. Speichern
 * und Dateien lesen tut der Hauptprozess des Programms (`programm/pakete.cjs`).
 */

export const PAKETQUARTALE = 4
export const MAX_KOMMENTAR = 300

export type Paketstatus = 'aktiv' | 'archiviert'

/** Eine Datei, wie sie hochgeladen wurde — vor der Validierung. */
export interface Kandidat {
  name: string
  groesse: number
  /** SHA-256 des Inhalts, hexadezimal. */
  pruefsumme: string
  /** Letzte Änderung der Datei (Millisekunden). */
  geaendert: number
  /** Aufbau einer KVDT-Datei mit Kopf `con0`. */
  kvdt: boolean
  /** Das Quartal der Datei: das mit den meisten Behandlungsfällen. */
  quartal: Quartal | null
  /** Alle Quartale, zu denen die Datei Scheine enthält. */
  quartale: Quartal[]
  /** Betriebsstättennummer (Feld 0201). */
  bsnr: string | null
}

/** Eine Datei in einem gespeicherten Paket. */
export interface Paketdatei {
  name: string
  quartal: Quartal
  quartale: Quartal[]
  bsnr: string | null
  groesse: number
  pruefsumme: string
  geaendert: number
}

export interface ConPaket {
  id: string
  /** Fortlaufend: 1, 2, 3 … */
  nummer: number
  /** `CON_2025Q4-2026Q3_v03_2026-12-05` */
  bezeichnung: string
  /** Zeitpunkt des Uploads (ISO). */
  hochgeladen: string
  /** Das Benutzerkonto des Rechners, auf dem hochgeladen wurde — Benutzerkonten hat das Programm nicht. */
  hochgeladenVon: string
  von: Quartal
  bis: Quartal
  dateien: Paketdatei[]
  status: Paketstatus
  kommentar: string
  /** Aus den bisher gespeicherten Probeabrechnungen übernommen (Migration). */
  uebernommen?: boolean
}

export interface Paketbestand {
  fassung: 1
  pakete: ConPaket[]
  /** Erledigt-Haken (Hinweisschlüssel) je Paket-ID. */
  erledigt: Record<string, string[]>
  /** Haken aus der Zeit vor den Paketen, für die es keine gespeicherte Datei gab — sie gehen an das erste neue Paket. */
  altErledigt?: string[]
  /**
   * In der Fällig-Liste ausgeblendete Vorschläge (`faelligschluessel`:
   * Regel, Patientennummer, Ziffer) — unabhängig von der Version, damit die
   * Entscheidung einen neuen Upload übersteht.
   */
  faelligAus?: string[]
}

export const leerBestand = (): Paketbestand => ({ fassung: 1, pakete: [], erledigt: {} })

// ── Bezeichnung ──────────────────────────────────────────────────────────────

/** `2025-4` → `2025Q4` */
export const quartalKurz = (q: Quartal): string => q.replace('-', 'Q')

/** `4/2025 – 3/2026` */
export const zeitraumText = (von: Quartal, bis: Quartal): string => `${quartalAlsText(von)} – ${quartalAlsText(bis)}`

export function paketbezeichnung(von: Quartal, bis: Quartal, nummer: number, datum: string): string {
  return `CON_${quartalKurz(von)}-${quartalKurz(bis)}_v${String(nummer).padStart(2, '0')}_${datum}`
}

/** `JJJJ-MM-TT` in der Ortszeit des Rechners. */
export function ortsdatum(zeit: Date): string {
  const zwei = (n: number) => String(n).padStart(2, '0')
  return `${zeit.getFullYear()}-${zwei(zeit.getMonth() + 1)}-${zwei(zeit.getDate())}`
}

// ── Eine Datei beschreiben ───────────────────────────────────────────────────

/**
 * Ist das eine KVDT-Datei, zu welchem Quartal gehört sie, von welcher
 * Betriebsstätte? Nachsichtig wie der Leser — aber ohne Kopf `con0` und ohne
 * den Aufbau „Länge, Feldkennung, Inhalt" ist es keine Abrechnungsdatei.
 */
export function beschreibeDatei(text: string): Pick<Kandidat, 'kvdt' | 'quartal' | 'quartale' | 'bsnr'> {
  const nichts = { kvdt: false, quartal: null, quartale: [], bsnr: null }
  const zeilen = text.split('\n', 400).map((z) => z.replace(/\r$/, '')).filter((z) => z.length > 0)
  if (zeilen.length === 0 || !/^\d{7}/.test(zeilen[0])) return nichts
  if (!zeilen.some((z) => z.slice(3, 7) === '8000' && z.slice(7).trim() === 'con0')) return nichts

  let bsnr: string | null = null
  for (const kennung of ['0201', '5098']) {
    const treffer = new RegExp(`^\\d{3}${kennung}(.+)$`, 'm').exec(text)
    if (treffer?.[1].trim()) {
      bsnr = treffer[1].trim()
      break
    }
  }
  let inhalt
  try {
    inhalt = leseKvdt(text)
  } catch {
    return nichts
  }
  const jeQuartal = new Map<Quartal, number>()
  for (const f of inhalt.faelle) jeQuartal.set(f.quartal, (jeQuartal.get(f.quartal) ?? 0) + 1)
  const quartale = [...inhalt.quartale].sort()
  // Das Quartal der Datei: das mit den meisten Fällen; bei Gleichstand das jüngere.
  const quartal = [...jeQuartal.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null
  return { kvdt: true, quartal, quartale, bsnr }
}

// ── Validierung ──────────────────────────────────────────────────────────────

export type Paketpruefung =
  | { ok: true; dateien: Paketdatei[]; von: Quartal; bis: Quartal }
  | { ok: false; meldung: string; fehler: string[] }

/**
 * Nimmt ein Paket nur an, wenn es aus .con-Dateien im KVDT-Format besteht und
 * genau vier aufeinanderfolgende Quartale enthält, keines doppelt. Alle
 * Gründe stehen in EINER Meldung.
 */
export function pruefeDateien(kandidaten: readonly Kandidat[]): Paketpruefung {
  if (kandidaten.length === 0) {
    const meldung = `Bitte die .con-Dateien der letzten ${PAKETQUARTALE} Quartale auswählen.`
    return { ok: false, meldung, fehler: [meldung] }
  }
  const fehler: string[] = []
  const gute: (Kandidat & { quartal: Quartal })[] = []
  for (const k of kandidaten) {
    if (!/\.con$/i.test(k.name)) fehler.push(`„${k.name}“ ist keine .con-Datei.`)
    else if (!k.kvdt || k.groesse === 0) fehler.push(`„${k.name}“ ist keine gültige KVDT-Abrechnungsdatei.`)
    else if (!k.quartal) fehler.push(`„${k.name}“ enthält keine Behandlungsfälle — ist es die Probeabrechnung?`)
    else gute.push(k as Kandidat & { quartal: Quartal })
  }

  // Dieselbe Datei zweimal (gleicher Inhalt).
  const jeSumme = new Map<string, string>()
  for (const k of gute) {
    const erste = jeSumme.get(k.pruefsumme)
    if (erste) fehler.push(`„${k.name}“ ist inhaltlich gleich mit „${erste}“.`)
    else jeSumme.set(k.pruefsumme, k.name)
  }

  const jeQuartal = new Map<Quartal, string[]>()
  for (const k of gute) jeQuartal.set(k.quartal, [...(jeQuartal.get(k.quartal) ?? []), k.name])
  for (const [q, namen] of [...jeQuartal.entries()].sort()) {
    if (namen.length > 1) fehler.push(`Das Quartal ${quartalAlsText(q)} ist doppelt enthalten (${namen.map((n) => `„${n}“`).join(' und ')}).`)
  }

  const quartale = [...jeQuartal.keys()].sort()
  const luecken: Quartal[] = []
  for (let i = 1; i < quartale.length; i++) {
    for (let q = verschiebeQuartal(quartale[i - 1], 1); q < quartale[i]; q = verschiebeQuartal(q, 1)) luecken.push(q)
  }
  if (quartale.length !== PAKETQUARTALE || luecken.length > 0) {
    const regel = `Ein CON-Paket braucht genau ${PAKETQUARTALE} aufeinanderfolgende Quartale, jedes genau einmal.`
    const enthalten = `Enthalten: ${quartale.length > 0 ? quartale.map(quartalAlsText).join(', ') : 'keines'}.`
    const teile = [regel, enthalten]
    if (luecken.length > 0) teile.push(`Lücke: ${luecken.map(quartalAlsText).join(', ')} ${luecken.length === 1 ? 'fehlt' : 'fehlen'}.`)
    if (quartale.length > PAKETQUARTALE) teile.push(`Das sind ${quartale.length} Quartale (${zeitraumText(quartale[0], quartale.at(-1)!)}) — bitte nur die letzten ${PAKETQUARTALE} hochladen.`)
    else if (quartale.length + luecken.length < PAKETQUARTALE) {
      const fehlt = PAKETQUARTALE - quartale.length - luecken.length
      const davor = quartale.length > 0 ? ` (etwa ${quartalAlsText(verschiebeQuartal(quartale[0], -1))} davor)` : ''
      teile.push(`Es ${fehlt === 1 ? 'fehlt 1 Quartal' : `fehlen ${fehlt} Quartale`}${davor}.`)
    }
    fehler.push(teile.join(' '))
  }

  if (fehler.length > 0) return { ok: false, meldung: `Das CON-Paket wurde nicht gespeichert. ${fehler.join(' ')}`, fehler }

  const dateien = gute
    .map((k): Paketdatei => ({ name: k.name, quartal: k.quartal, quartale: [...k.quartale].sort(), bsnr: k.bsnr, groesse: k.groesse, pruefsumme: k.pruefsumme, geaendert: k.geaendert }))
    .sort((a, b) => a.quartal.localeCompare(b.quartal))
  return { ok: true, dateien, von: dateien[0].quartal, bis: dateien.at(-1)!.quartal }
}

// ── Bestand ändern ───────────────────────────────────────────────────────────

/** Genau eine aktive Version — die genannte; alle übrigen archiviert. */
function nurAktiv(pakete: readonly ConPaket[], id: string): ConPaket[] {
  return pakete.map((p) => ({ ...p, status: p.id === id ? 'aktiv' : 'archiviert' }))
}

const kuerze = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, MAX_KOMMENTAR)

export function legeAn(
  bestand: Paketbestand,
  eingabe: { dateien: Paketdatei[]; kommentar: string; hochgeladenVon: string; jetzt: Date; aktivieren: boolean; uebernommen?: boolean }
): { bestand: Paketbestand; paket: ConPaket } {
  const nummer = bestand.pakete.reduce((m, p) => Math.max(m, p.nummer), 0) + 1
  const quartale = eingabe.dateien.map((d) => d.quartal).sort()
  const von = quartale[0]
  const bis = quartale.at(-1)!
  const paket: ConPaket = {
    id: `paket-${nummer}`,
    nummer,
    bezeichnung: paketbezeichnung(von, bis, nummer, ortsdatum(eingabe.jetzt)),
    hochgeladen: eingabe.jetzt.toISOString(),
    hochgeladenVon: eingabe.hochgeladenVon.slice(0, 80),
    von,
    bis,
    dateien: [...eingabe.dateien].sort((a, b) => a.quartal.localeCompare(b.quartal)),
    status: 'archiviert',
    kommentar: kuerze(eingabe.kommentar),
    ...(eingabe.uebernommen ? { uebernommen: true } : {}),
  }
  const keineAktive = !bestand.pakete.some((p) => p.status === 'aktiv')
  let pakete = [...bestand.pakete, paket]
  if (eingabe.aktivieren || keineAktive) pakete = nurAktiv(pakete, paket.id)
  const erledigt = { ...bestand.erledigt }
  if (bestand.altErledigt?.length) erledigt[paket.id] = [...bestand.altErledigt]
  return { bestand: { fassung: 1, pakete, erledigt, ...(bestand.faelligAus?.length ? { faelligAus: bestand.faelligAus } : {}) }, paket: pakete.find((p) => p.id === paket.id)! }
}

export function aktiviere(bestand: Paketbestand, id: string): { ok: true; bestand: Paketbestand } | { ok: false; meldung: string } {
  if (!bestand.pakete.some((p) => p.id === id)) return { ok: false, meldung: 'Diese Version gibt es nicht.' }
  return { ok: true, bestand: { ...bestand, pakete: nurAktiv(bestand.pakete, id) } }
}

export function setzeKommentar(bestand: Paketbestand, id: string, kommentar: string): Paketbestand {
  return { ...bestand, pakete: bestand.pakete.map((p) => (p.id === id ? { ...p, kommentar: kuerze(kommentar) } : p)) }
}

export function setzeErledigt(bestand: Paketbestand, id: string, schluessel: readonly string[], erledigt: boolean): Paketbestand {
  const bisher = new Set(bestand.erledigt[id] ?? [])
  for (const s of schluessel) {
    if (erledigt) bisher.add(s)
    else bisher.delete(s)
  }
  return { ...bestand, erledigt: { ...bestand.erledigt, [id]: [...bisher] } }
}

/** Blendet Vorschläge der Fällig-Liste aus oder wieder ein. */
export function setzeFaelligAus(bestand: Paketbestand, schluessel: readonly string[], aus: boolean): Paketbestand {
  const bisher = new Set(bestand.faelligAus ?? [])
  for (const s of schluessel) {
    if (aus) bisher.add(s)
    else bisher.delete(s)
  }
  const { faelligAus: _weg, ...rest } = bestand
  return bisher.size > 0 ? { ...rest, faelligAus: [...bisher] } : rest
}

export const aktivesPaket = (bestand: Paketbestand): ConPaket | null => bestand.pakete.find((p) => p.status === 'aktiv') ?? null

// ── Tolerant lesen ───────────────────────────────────────────────────────────

const text = (wert: unknown, max = 300): wert is string => typeof wert === 'string' && wert.length <= max

function leseDatei(roh: unknown): Paketdatei | null {
  const d = (roh ?? {}) as Record<string, unknown>
  if (!text(d.name, 260) || d.name === '' || !istQuartal(d.quartal) || !text(d.pruefsumme, 128) || !Number.isFinite(d.groesse) || !Number.isFinite(d.geaendert)) return null
  return {
    name: d.name,
    quartal: d.quartal,
    quartale: Array.isArray(d.quartale) ? d.quartale.filter(istQuartal) : [d.quartal],
    bsnr: text(d.bsnr, 20) ? d.bsnr : null,
    groesse: d.groesse as number,
    pruefsumme: d.pruefsumme,
    geaendert: d.geaendert as number,
  }
}

function lesePaket(roh: unknown): ConPaket | null {
  const p = (roh ?? {}) as Record<string, unknown>
  if (!text(p.id, 60) || p.id === '' || !Number.isInteger(p.nummer) || (p.nummer as number) < 1) return null
  if (!istQuartal(p.von) || !istQuartal(p.bis) || !text(p.bezeichnung, 80) || !text(p.hochgeladen, 40) || Number.isNaN(Date.parse(p.hochgeladen))) return null
  if (!Array.isArray(p.dateien)) return null
  const dateien = p.dateien.map(leseDatei)
  if (dateien.length === 0 || dateien.some((d) => d === null)) return null
  return {
    id: p.id,
    nummer: p.nummer as number,
    bezeichnung: p.bezeichnung,
    hochgeladen: p.hochgeladen,
    hochgeladenVon: text(p.hochgeladenVon, 80) ? p.hochgeladenVon : '',
    von: p.von,
    bis: p.bis,
    dateien: dateien as Paketdatei[],
    status: p.status === 'aktiv' ? 'aktiv' : 'archiviert',
    kommentar: text(p.kommentar, MAX_KOMMENTAR) ? p.kommentar : '',
    ...(p.uebernommen === true ? { uebernommen: true } : {}),
  }
}

/**
 * Liest den gespeicherten Bestand; wirft nie. Unlesbare Pakete fallen weg,
 * und die Regel „genau eine aktive Version" wird wiederhergestellt: Bei
 * mehreren bleibt die jüngste aktiv, bei keiner wird die jüngste aktiv.
 */
export function leseBestand(roh: unknown): Paketbestand {
  const r = (roh ?? {}) as Record<string, unknown>
  if (!Array.isArray(r.pakete)) return leerBestand()
  const gesehen = new Set<string>()
  const pakete = r.pakete.flatMap((x) => {
    const p = lesePaket(x)
    if (!p || gesehen.has(p.id)) return []
    gesehen.add(p.id)
    return [p]
  })
  const aktive = pakete.filter((p) => p.status === 'aktiv')
  const juengste = (ps: ConPaket[]) => ps.reduce((a, b) => (b.nummer > a.nummer ? b : a))
  const repariert = pakete.length === 0 || aktive.length === 1 ? pakete : nurAktiv(pakete, juengste(aktive.length > 1 ? aktive : pakete).id)

  const erledigt: Record<string, string[]> = {}
  const rohErledigt = (r.erledigt ?? {}) as Record<string, unknown>
  for (const p of repariert) {
    const liste = rohErledigt[p.id]
    if (Array.isArray(liste)) erledigt[p.id] = liste.filter((s): s is string => text(s, 200))
  }
  const bestand: Paketbestand = { fassung: 1, pakete: repariert, erledigt }
  if (Array.isArray(r.altErledigt) && r.altErledigt.length > 0) bestand.altErledigt = r.altErledigt.filter((s): s is string => text(s, 200))
  const faelligAus = Array.isArray(r.faelligAus) ? [...new Set(r.faelligAus.filter((s): s is string => text(s, 200)))] : []
  if (faelligAus.length > 0) bestand.faelligAus = faelligAus
  return bestand
}

// ── Migration ────────────────────────────────────────────────────────────────

/** Der Stand einer Datei als Zeitpunkt: Datum und Uhrzeit aus dem Namen gelten als Ortszeit der Praxis. */
function standAlsZeit(name: string, geaendert: number): Date {
  const ausName = dateistand(name, Number.NaN)
  if (Number.isNaN(ausName)) return new Date(geaendert)
  const d = new Date(ausName)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes())
}

/**
 * Übernimmt die bisher gespeicherten Probeabrechnungen (je Quartal die
 * jüngste Fassung) als Version v01 — aktiv, mit den bisherigen Erledigt-Haken.
 * Als Uploaddatum gilt der jüngste Stand der Dateien.
 *
 * Die Prüfung auf genau vier Quartale gilt hier nicht: Was die Praxis bisher
 * geprüft hat, soll nicht verloren gehen, nur weil es drei oder fünf Quartale
 * waren.
 */
export function migriere(alt: readonly Kandidat[], erledigt: readonly string[], { hochgeladenVon }: { hochgeladenVon: string }): Paketbestand {
  const brauchbar = alt.filter((k): k is Kandidat & { quartal: Quartal } => k.kvdt && k.quartal !== null)
  if (brauchbar.length === 0) return erledigt.length > 0 ? { ...leerBestand(), altErledigt: [...erledigt] } : leerBestand()
  const dateien = brauchbar.map((k): Paketdatei => ({ name: k.name, quartal: k.quartal, quartale: [...k.quartale].sort(), bsnr: k.bsnr, groesse: k.groesse, pruefsumme: k.pruefsumme, geaendert: k.geaendert }))
  const jetzt = new Date(Math.max(...brauchbar.map((k) => standAlsZeit(k.name, k.geaendert).getTime())))
  const { bestand, paket } = legeAn(leerBestand(), { dateien, kommentar: 'Aus den bisher gespeicherten Probeabrechnungen übernommen', hochgeladenVon, jetzt, aktivieren: true, uebernommen: true })
  return erledigt.length > 0 ? setzeErledigt(bestand, paket.id, erledigt, true) : bestand
}

// ── Versionsliste: Filter und Sortierung ─────────────────────────────────────

export interface Paketfilter {
  /** `von|bis` eines Quartalszeitraums. */
  zeitraum?: string
  /** Uploaddatum ab / bis einschließlich, `JJJJ-MM-TT`. */
  uploadVon?: string
  uploadBis?: string
  status?: Paketstatus
  text?: string
}

export type Sortierfeld = 'bezeichnung' | 'zeitraum' | 'hochgeladen' | 'status'
export interface Sortierung {
  feld: Sortierfeld
  richtung: 'auf' | 'ab'
}

export function filterePakete(pakete: readonly ConPaket[], filter: Paketfilter, sortierung: Sortierung = { feld: 'hochgeladen', richtung: 'ab' }): ConPaket[] {
  const gesucht = filter.text?.trim().toLowerCase() ?? ''
  const passt = (p: ConPaket) => {
    if (filter.zeitraum && `${p.von}|${p.bis}` !== filter.zeitraum) return false
    if (filter.status && p.status !== filter.status) return false
    const tag = ortsdatum(new Date(p.hochgeladen))
    if (filter.uploadVon && tag < filter.uploadVon) return false
    if (filter.uploadBis && tag > filter.uploadBis) return false
    if (gesucht) {
      const heuhaufen = [p.bezeichnung, p.kommentar, zeitraumText(p.von, p.bis), p.hochgeladenVon, ...p.dateien.map((d) => d.name)].join(' ').toLowerCase()
      if (!heuhaufen.includes(gesucht)) return false
    }
    return true
  }
  const vergleich: Record<Sortierfeld, (a: ConPaket, b: ConPaket) => number> = {
    bezeichnung: (a, b) => a.bezeichnung.localeCompare(b.bezeichnung),
    zeitraum: (a, b) => a.bis.localeCompare(b.bis) || a.von.localeCompare(b.von),
    hochgeladen: (a, b) => a.hochgeladen.localeCompare(b.hochgeladen) || a.nummer - b.nummer,
    status: (a, b) => a.status.localeCompare(b.status),
  }
  const vorzeichen = sortierung.richtung === 'auf' ? 1 : -1
  // Bei Gleichstand: neueste Version zuerst.
  return pakete.filter(passt).sort((a, b) => vorzeichen * vergleich[sortierung.feld](a, b) || b.nummer - a.nummer)
}

/** Die Quartalszeiträume, die in der Liste vorkommen — für den Filter. */
export function zeitraeume(pakete: readonly ConPaket[]): { wert: string; text: string }[] {
  const je = new Map<string, string>()
  for (const p of [...pakete].sort((a, b) => b.bis.localeCompare(a.bis) || b.von.localeCompare(a.von))) je.set(`${p.von}|${p.bis}`, zeitraumText(p.von, p.bis))
  return [...je].map(([wert, t]) => ({ wert, text: t }))
}

// ── Versionsvergleich ────────────────────────────────────────────────────────

/** Ein Prüfbefund, wie der Vergleich ihn braucht — `schluessel` ist seine Identität über Versionen hinweg. */
export interface Vergleichsbefund {
  schluessel: string
  regel: string
  gop: string
  patientennummer: string
  quartal: Quartal
  kategorie: Hinweiskategorie
  punkte?: number
  /** `Nummer · Name` oder „Ganze Praxis". */
  person?: string
  /** Der Hinweistext. */
  text?: string
  /** Leistungstage, an denen die Ziffer zu korrigieren ist. */
  tage?: string[]
}

export type Vergleichsart = 'behoben' | 'weiterhin' | 'neu'
export const VERGLEICHSART_TITEL: Record<Vergleichsart, string> = { behoben: 'Behoben', weiterhin: 'Weiterhin offen', neu: 'Neu' }

export interface Vergleichszeile {
  art: Vergleichsart
  schluessel: string
  /** Bei „behoben" der Befund der Basis, sonst der der neuen Version. */
  befund: Vergleichsbefund
  erledigtBasis: boolean
  /** Bearbeitungsstatus nach dem Vergleich: für „weiterhin offen" samt dem aus der Basis übernommenen. */
  erledigt: boolean
}

export interface Vergleich {
  zeilen: Vergleichszeile[]
  zusammenfassung: Record<Vergleichsart, number>
  /** Schlüssel, die in der neuen Version als erledigt zu setzen sind (aus der Basis übernommen). */
  uebernehmen: string[]
}

const ARTFOLGE: Record<Vergleichsart, number> = { neu: 0, weiterhin: 1, behoben: 2 }

/**
 * Basis-Version (bereits abgearbeitet) gegen neue Version:
 *   behoben    in der Basis, in der neuen nicht mehr
 *   weiterhin  in beiden — der Haken aus der Basis wird übernommen
 *   neu        nur in der neuen
 * Ein Haken, den die neue Version schon hat, bleibt; abgenommen wird keiner.
 */
export function vergleiche(basis: readonly Vergleichsbefund[], neu: readonly Vergleichsbefund[], erledigtBasis: ReadonlySet<string>, erledigtNeu: ReadonlySet<string>): Vergleich {
  const inBasis = new Map(basis.map((b) => [b.schluessel, b]))
  const inNeu = new Map(neu.map((b) => [b.schluessel, b]))
  const zeilen: Vergleichszeile[] = []
  const uebernehmen: string[] = []
  for (const [s, b] of inNeu) {
    const war = inBasis.has(s)
    const hakenBasis = war && erledigtBasis.has(s)
    if (war && hakenBasis && !erledigtNeu.has(s)) uebernehmen.push(s)
    zeilen.push({ art: war ? 'weiterhin' : 'neu', schluessel: s, befund: b, erledigtBasis: hakenBasis, erledigt: erledigtNeu.has(s) || hakenBasis })
  }
  for (const [s, b] of inBasis) {
    if (!inNeu.has(s)) zeilen.push({ art: 'behoben', schluessel: s, befund: b, erledigtBasis: erledigtBasis.has(s), erledigt: erledigtBasis.has(s) })
  }
  zeilen.sort((a, b) => ARTFOLGE[a.art] - ARTFOLGE[b.art] || a.befund.kategorie.localeCompare(b.befund.kategorie) || a.schluessel.localeCompare(b.schluessel, 'de', { numeric: true }))
  const zusammenfassung = { behoben: 0, weiterhin: 0, neu: 0 }
  for (const z of zeilen) zusammenfassung[z.art]++
  return { zeilen, zusammenfassung, uebernehmen }
}

export interface Vergleichsfilter {
  art?: Vergleichsart
  status?: 'offen' | 'erledigt'
  kategorie?: Hinweiskategorie
  text?: string
}

export function filtereVergleich(zeilen: readonly Vergleichszeile[], filter: Vergleichsfilter): Vergleichszeile[] {
  const gesucht = filter.text?.trim().toLowerCase() ?? ''
  return zeilen.filter((z) => {
    if (filter.art && z.art !== filter.art) return false
    if (filter.status && z.erledigt !== (filter.status === 'erledigt')) return false
    if (filter.kategorie && z.befund.kategorie !== filter.kategorie) return false
    if (gesucht) {
      const b = z.befund
      if (![b.person ?? '', b.patientennummer, b.gop, b.regel, b.text ?? ''].join(' ').toLowerCase().includes(gesucht)) return false
    }
    return true
  })
}
