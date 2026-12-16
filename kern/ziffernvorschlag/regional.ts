import { aktiveRegion } from '../produkt/regionen'
import { KVB_VERZEICHNIS } from './regional.kvb'
import { KVBW_VERZEICHNIS } from './regional.kvbw'
import { KVBERLIN_VERZEICHNIS } from './regional.kvberlin'
import { KVHB_VERZEICHNIS } from './regional.kvhb'
import { KVHH_VERZEICHNIS } from './regional.kvhh'
import { KVS_VERZEICHNIS } from './regional.kvs'
import { KVSA_VERZEICHNIS } from './regional.kvsa'
import { KVSH_VERZEICHNIS } from './regional.kvsh'
import { KVT_VERZEICHNIS } from './regional.kvt'
import { KVHESSEN_VERZEICHNIS } from './regional.kvhessen'
import { KVN_VERZEICHNIS } from './regional.kvn'
import { KVNO_VERZEICHNIS } from './regional.kvno'
import { KVWL_VERZEICHNIS } from './regional.kvwl'
import type { Regionalquelle, Regionalverzeichnis, Regionalziffer } from './regionaltypen'

export type { Regionalquelle, Regionalverzeichnis, Regionalziffer } from './regionaltypen'

/**
 * Die regionalen Ziffern (Impfungen) — je KV-Bezirk getrennt.
 *
 * Jeder Bezirk hat sein eigenes Verzeichnis (`regional.<bezirk>.ts`); hier
 * wird nur nach dem Bezirk ausgewählt. Eine Nummer der KVWL ist in Bayern
 * unbekannt und umgekehrt — auch wenn beide 89… schreiben, sind Buchstaben und
 * Vergütung verschieden.
 *
 * Ohne Angabe gilt der aktive Bezirk (`aktiveRegion()` in
 * `kern/produkt/regionen.ts`). Auf dem Server den Bezirk ausdrücklich übergeben.
 */

const LEER: Regionalverzeichnis = { region: '', quelle: '', kurzquelle: '', nummernart: 'Nr.', stand: null, adresse: null, ziffern: [] }

const VERZEICHNISSE: Readonly<Record<string, Regionalverzeichnis>> = {
  kvwl: KVWL_VERZEICHNIS,
  kvb: KVB_VERZEICHNIS,
  kvno: KVNO_VERZEICHNIS,
  kvn: KVN_VERZEICHNIS,
  kvhessen: KVHESSEN_VERZEICHNIS,
  kvbw: KVBW_VERZEICHNIS,
  kvberlin: KVBERLIN_VERZEICHNIS,
  kvhb: KVHB_VERZEICHNIS,
  kvhh: KVHH_VERZEICHNIS,
  kvs: KVS_VERZEICHNIS,
  kvsa: KVSA_VERZEICHNIS,
  kvsh: KVSH_VERZEICHNIS,
  kvt: KVT_VERZEICHNIS,
}

interface Nachschlag {
  nachZiffer: ReadonlyMap<string, Regionalziffer>
  /** Alle Varianten einer Nummer — „89100" → 89100A, 89100B, 89100R. */
  nachNummer: ReadonlyMap<string, readonly Regionalziffer[]>
}

const NACHSCHLAG = new Map<string, Nachschlag>()

function nachschlag(region: string): Nachschlag {
  const fertig = NACHSCHLAG.get(region)
  if (fertig) return fertig
  const ziffern = verzeichnis(region).ziffern
  const nachNummer = new Map<string, Regionalziffer[]>()
  for (const z of ziffern) nachNummer.set(z.gop.slice(0, 5), [...(nachNummer.get(z.gop.slice(0, 5)) ?? []), z])
  const neu = { nachZiffer: new Map(ziffern.map((z) => [z.gop, z])), nachNummer }
  NACHSCHLAG.set(region, neu)
  return neu
}

/** Das Verzeichnis eines Bezirks — leer, wo es (noch) keines gibt. */
export function verzeichnis(region: string = aktiveRegion()): Regionalverzeichnis {
  return VERZEICHNISSE[region] ?? { ...LEER, region }
}

/** Alle regionalen Ziffern eines Bezirks. */
export function regionalziffern(region: string = aktiveRegion()): readonly Regionalziffer[] {
  return verzeichnis(region).ziffern
}

/**
 * Die Quelle der Ziffer: was die Ziffer selbst nennt (DMP-Verträge), sonst das
 * Verzeichnis des Bezirks (Impfziffern).
 */
export function quelleVon(z: Regionalziffer | undefined, region: string = aktiveRegion()): Regionalquelle {
  if (z?.quelle) return z.quelle
  const v = verzeichnis(region)
  return { name: v.kurzquelle, stand: v.stand ?? '', adresse: v.adresse ?? '' }
}

/** Bezirke, für die ein Verzeichnis hinterlegt ist. */
export const BEZIRKE_MIT_VERZEICHNIS: readonly string[] = Object.keys(VERZEICHNISSE)

/**
 * Die regionale Ziffer — genau so, wie sie geschrieben ist. Fehlt der
 * Buchstabe und gibt es die Nummer nur mit Buchstaben (die Probeabrechnung
 * zählt fünfstellig), gilt die erste Variante: Bezeichnung und Vergütung sind
 * innerhalb einer Nummer fast immer gleich, die Prüfzeit ist es immer.
 */
export function regionalziffer(gop: string, region: string = aktiveRegion()): Regionalziffer | undefined {
  const n = nachschlag(region)
  return n.nachZiffer.get(gop) ?? (gop.length === 5 ? n.nachNummer.get(gop)?.[0] : undefined)
}

/** Die Varianten zu einer fünfstelligen Nummer — leer, wenn es keine regionale Ziffer ist. */
export function regionalvarianten(nummer: string, region: string = aktiveRegion()): readonly Regionalziffer[] {
  return nachschlag(region).nachNummer.get(nummer.slice(0, 5)) ?? []
}
