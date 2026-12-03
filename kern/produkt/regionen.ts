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
 * 1. Hier `verfuegbar: true` setzen.
 * 2. Die regionalen Ziffern hinterlegen — wie `kern/ziffernvorschlag/regional.ts`
 *    für Westfalen-Lippe — und in `regionaldaten()` eintragen.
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
}

/** Die 17 Kassenärztlichen Vereinigungen. */
export const REGIONEN: readonly Region[] = [
  { id: 'kvwl', name: 'Westfalen-Lippe', kurz: 'KVWL', verfuegbar: true },
  { id: 'kvno', name: 'Nordrhein', kurz: 'KVNO', verfuegbar: false },
  { id: 'kvbw', name: 'Baden-Württemberg', kurz: 'KVBW', verfuegbar: false },
  { id: 'kvb', name: 'Bayern', kurz: 'KVB', verfuegbar: false },
  { id: 'kvberlin', name: 'Berlin', kurz: 'KV Berlin', verfuegbar: false },
  { id: 'kvbb', name: 'Brandenburg', kurz: 'KVBB', verfuegbar: false },
  { id: 'kvhb', name: 'Bremen', kurz: 'KVHB', verfuegbar: false },
  { id: 'kvhh', name: 'Hamburg', kurz: 'KVH', verfuegbar: false },
  { id: 'kvhessen', name: 'Hessen', kurz: 'KV Hessen', verfuegbar: false },
  { id: 'kvmv', name: 'Mecklenburg-Vorpommern', kurz: 'KVMV', verfuegbar: false },
  { id: 'kvn', name: 'Niedersachsen', kurz: 'KVN', verfuegbar: false },
  { id: 'kvrlp', name: 'Rheinland-Pfalz', kurz: 'KV RLP', verfuegbar: false },
  { id: 'kvsaarland', name: 'Saarland', kurz: 'KV Saarland', verfuegbar: false },
  { id: 'kvs', name: 'Sachsen', kurz: 'KVS', verfuegbar: false },
  { id: 'kvsa', name: 'Sachsen-Anhalt', kurz: 'KVSA', verfuegbar: false },
  { id: 'kvsh', name: 'Schleswig-Holstein', kurz: 'KVSH', verfuegbar: false },
  { id: 'kvt', name: 'Thüringen', kurz: 'KVT', verfuegbar: false },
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

/** Für diese Fachgruppen ist das Regelwerk geschrieben. */
export const REGELWERK_FACHGRUPPEN: readonly string[] = ['hausarzt']

/** Gilt die Regel für dieses Profil? */
export function giltFuer(regelId: string, profil: Profil): boolean {
  if (!REGELWERK_FACHGRUPPEN.includes(profil.fachgruppe)) return false
  const bezirk = REGIONSREGELN[regelId]
  return bezirk === undefined || bezirk === profil.region
}
