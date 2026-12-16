/**
 * Wofür das Regelwerk gilt: KV-Bezirk, Fachgruppe, Praxissoftware.
 *
 * ── Der Aufbau ──────────────────────────────────────────────────────────────
 * Der EBM gilt bundesweit; was eine KV darüber hinaus regelt (Impfziffern,
 * DMP-Nummern, Kennzeichen ohne Wert), gilt nur in ihrem Bezirk. Das Regelwerk
 * trennt beides: Eine Regel gilt überall, solange `REGIONSREGELN` sie keinem
 * Bezirk zuordnet. Die Prüfung nimmt nur, was zum eingestellten Profil passt.
 *
 * ── Ein weiterer KV-Bezirk ──────────────────────────────────────────────────
 * 1. Hier `verfuegbar: true` setzen, `kontaktkennzeichen` und
 *    `chronikerkennzeichen` nur mit Fundstelle der KV.
 * 2. Die regionalen Ziffern hinterlegen — wie `kern/ziffernvorschlag/regional.kvwl.ts`
 *    — und in `kern/ziffernvorschlag/regional.ts` eintragen.
 * 3. Regeln, die nur dort gelten, ins Regelwerk schreiben und in
 *    `REGIONSREGELN` dem Bezirk zuordnen.
 * 4. Bundesweite Regeln, die eine Nummer der KVWL voraussetzen, prüfen
 *    (docs/erweitern.md nennt sie).
 *
 * Diese Datei rechnet nur — sie kennt weder Datei noch Fenster.
 */

export interface Region {
  id: string
  /** Wie die KV heißt. */
  name: string
  kurz: string
  /** Gibt es das regionale Paket schon? Sonst steht der Bezirk nur in der Liste. */
  verfuegbar: boolean
  /**
   * Die Kennzeichnung der KV für einen Arzt-Patienten-Kontakt ohne eigene
   * abrechenbare Leistung — sie belegt einen Kontakt (Chronikerpauschalen).
   * Nur, wo das Verzeichnis der KV sie ausdrücklich so beschreibt.
   */
  kontaktkennzeichen?: { gop: string; quelle: string }
  /**
   * Buchstaben, die die KV über das bundesweite „H“ hinaus an die
   * Chronikerpauschale setzen lässt, damit die Kontakte in der eigenen Praxis
   * nicht verlangt werden.
   */
  chronikerkennzeichen?: { buchstaben: string; quelle: string }
}

/** Die 17 Kassenärztlichen Vereinigungen — alle wählbar; was regional hinterlegt ist, steht in docs/erweitern.md. */
export const REGIONEN: readonly Region[] = [
  {
    id: 'kvwl',
    name: 'Westfalen-Lippe',
    kurz: 'KVWL',
    verfuegbar: true,
    kontaktkennzeichen: { gop: '91215', quelle: 'Symbolnummernverzeichnis der KVWL: 91215 „weiterer Arzt-Patienten-Kontakt“' },
    chronikerkennzeichen: { buchstaben: 'B', quelle: 'KVWL, Chronikerpauschale: Suffix „B“ bei Wechsel der Betriebsstättennummer' },
  },
  { id: 'kvno', name: 'Nordrhein', kurz: 'KVNO', verfuegbar: true },
  { id: 'kvbw', name: 'Baden-Württemberg', kurz: 'KVBW', verfuegbar: true },
  {
    id: 'kvb',
    name: 'Bayern',
    kurz: 'KVB',
    verfuegbar: true,
    kontaktkennzeichen: {
      gop: '99215',
      quelle: 'KVB, Übersicht Kennzeichnungsnummern / Pseudo-Nummern (Stand 28.10.2026): 99215 „Kennzeichnung zur Dokumentation von Arzt-Patientenkontakten in einem ambulanten kurativen Fall“',
    },
  },
  { id: 'kvberlin', name: 'Berlin', kurz: 'KV Berlin', verfuegbar: true },
  { id: 'kvbb', name: 'Brandenburg', kurz: 'KVBB', verfuegbar: true },
  { id: 'kvhb', name: 'Bremen', kurz: 'KVHB', verfuegbar: true },
  { id: 'kvhh', name: 'Hamburg', kurz: 'KVH', verfuegbar: true },
  { id: 'kvhessen', name: 'Hessen', kurz: 'KV Hessen', verfuegbar: true },
  { id: 'kvmv', name: 'Mecklenburg-Vorpommern', kurz: 'KVMV', verfuegbar: true },
  { id: 'kvn', name: 'Niedersachsen', kurz: 'KVN', verfuegbar: true },
  { id: 'kvrlp', name: 'Rheinland-Pfalz', kurz: 'KV RLP', verfuegbar: true },
  { id: 'kvsaarland', name: 'Saarland', kurz: 'KV Saarland', verfuegbar: true },
  { id: 'kvs', name: 'Sachsen', kurz: 'KVS', verfuegbar: true },
  { id: 'kvsa', name: 'Sachsen-Anhalt', kurz: 'KVSA', verfuegbar: true },
  { id: 'kvsh', name: 'Schleswig-Holstein', kurz: 'KVSH', verfuegbar: true },
  { id: 'kvt', name: 'Thüringen', kurz: 'KVT', verfuegbar: true },
]

export interface Fachgruppe {
  id: string
  name: string
  verfuegbar: boolean
}

/** Das Regelwerk ist bisher für die hausärztliche Versorgung geschrieben und geprüft. */
export const FACHGRUPPEN: readonly Fachgruppe[] = [
  { id: 'hausarzt', name: 'Hausärztliche Praxis (Allgemeinmedizin, hausärztliche Innere)', verfuegbar: true },
  { id: 'kinderarzt', name: 'Kinder- und Jugendmedizin', verfuegbar: false },
  { id: 'facharzt', name: 'Fachärztliche Praxis', verfuegbar: false },
]

export interface Praxissoftware {
  id: string
  name: string
  /** An Dateien dieses Systems ist der Leser geprüft. */
  geprueft: boolean
}

/**
 * Die Probeabrechnung ist bei allen Systemen dieselbe Dateiart (KVDT). Jedes
 * System darf gewählt werden; „geprüft" sagt nur, womit der Leser erprobt ist.
 */
export const PRAXISSOFTWARE: readonly Praxissoftware[] = [
  { id: 'interarzt', name: 'InterARZT', geprueft: true },
  { id: 'andere', name: 'Ein anderes System', geprueft: false },
]

export interface Profil {
  region: string
  fachgruppe: string
  praxissoftware: string
}

/** Die Bezirke, für die es das regionale Paket gibt — nur sie lassen sich einstellen und lizenzieren. */
export const VERFUEGBARE_REGIONEN: readonly Region[] = REGIONEN.filter((r) => r.verfuegbar)

export const STANDARDPROFIL: Profil = { region: 'kvwl', fachgruppe: 'hausarzt', praxissoftware: 'interarzt' }

export const region = (id: string): Region | undefined => REGIONEN.find((r) => r.id === id)
export const fachgruppe = (id: string): Fachgruppe | undefined => FACHGRUPPEN.find((f) => f.id === id)
export const praxissoftware = (id: string): Praxissoftware | undefined => PRAXISSOFTWARE.find((p) => p.id === id)

/** Liest ein gespeichertes Profil. Was fehlt oder (noch) nicht verfügbar ist, kommt aus dem Standard. */
export function leseProfil(roh: unknown): Profil {
  const r = roh && typeof roh === 'object' ? (roh as Record<string, unknown>) : {}
  return {
    region: typeof r.region === 'string' && region(r.region)?.verfuegbar ? r.region : STANDARDPROFIL.region,
    fachgruppe: typeof r.fachgruppe === 'string' && fachgruppe(r.fachgruppe)?.verfuegbar ? r.fachgruppe : STANDARDPROFIL.fachgruppe,
    praxissoftware: typeof r.praxissoftware === 'string' && praxissoftware(r.praxissoftware) ? r.praxissoftware : STANDARDPROFIL.praxissoftware,
  }
}

/**
 * Regeln, die nur in EINEM KV-Bezirk gelten — sie stützen sich auf dessen
 * Symbolnummernverzeichnis oder Verträge. Was hier nicht steht, gilt bundesweit.
 * Ein Test hält die Liste gegen die Fundstellen im Regelwerk.
 */
export const REGIONSREGELN: Readonly<Record<string, string>> = {
  IMPFUNG_UNBEKANNT: 'kvwl',
  IMPFUNG_ALTER: 'kvwl',
  IMPFUNG_DOPPELT: 'kvwl',
  IMPFUNG_SATZUNGSLEISTUNG: 'kvwl',
  IMPFSERIE_OFFEN: 'kvwl',
  IMPFSERIE_REIHENFOLGE: 'kvwl',
  IMPFUNG_GRIPPE_MOEGLICH: 'kvwl',
  IMPFUNG_STANDARD_AB_60: 'kvwl',
  DMP_DOKU_MEHRFACH: 'kvwl',
  DMP_FOLGEDOKU_FAELLIG: 'kvwl',
  DMP_REIHENFOLGE: 'kvwl',
  DMP_DIABETES_MOEGLICH: 'kvwl',
  DMP_DIAGNOSE_FEHLT: 'kvwl',
  DMP_SCHULUNG_OHNE_DMP: 'kvwl',
  DMP_SCHULUNG_BERECHTIGUNG: 'kvwl',
  DMP_SCHULUNG_MATERIAL_MEHRFACH: 'kvwl',
  DMP_SCHULUNG_NICHT_NEBEN: 'kvwl',
  DMP_FREMDE_LEISTUNG: 'kvwl',
  DMP_HALTEPAUSCHALE_EINGETRAGEN: 'kvwl',
  DMP_BETREUUNG_FEHLT: 'kvwl',
  DMP_BETREUUNG_MEHRFACH: 'kvwl',
}

/**
 * Der Bezirk, für den gerade gerechnet wird. Das Programm setzt ihn nach dem
 * eingestellten Profil (`setzeRegion`), die Prüfung für ihre Dauer
 * (`mitRegion`). Was regional verschieden ist — Impfziffern, Kennzeichen —
 * fragt ihn ab, statt ihn durch jede Hilfsfunktion zu reichen. Auf dem Server
 * (mehrere Anfragen zugleich) wird der Bezirk stattdessen ausdrücklich übergeben.
 */
let aktiv = STANDARDPROFIL.region

export function aktiveRegion(): string {
  return aktiv
}

/** Setzt den Bezirk; ein unbekannter oder nicht verfügbarer fällt auf den Standard. */
export function setzeRegion(id: string): void {
  aktiv = region(id)?.verfuegbar ? id : STANDARDPROFIL.region
}

/** Rechnet `tu` für den Bezirk `id` und stellt danach den vorigen wieder her. */
export function mitRegion<T>(id: string, tu: () => T): T {
  const vorher = aktiv
  setzeRegion(id)
  try {
    return tu()
  } finally {
    aktiv = vorher
  }
}

/** Für diese Fachgruppen ist das Regelwerk geschrieben. */
export const REGELWERK_FACHGRUPPEN: readonly string[] = ['hausarzt']

/** Gilt die Regel für dieses Profil? */
export function giltFuer(regelId: string, profil: Profil): boolean {
  if (!REGELWERK_FACHGRUPPEN.includes(profil.fachgruppe)) return false
  const bezirk = REGIONSREGELN[regelId]
  return bezirk === undefined || bezirk === profil.region
}
