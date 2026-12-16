/**
 * Der Stand einer Lizenz — der Teil ohne Kryptografie.
 *
 * Diese Datei rechnet nur und läuft überall, auch im Fenster des Programms.
 * Das Prüfen und Ausstellen der Unterschrift steht in `lizenz.ts` (Node).
 * Die Beschreibung des Ganzen steht dort.
 */

import { tarifVon, type TarifId } from './tarife'

/**
 * Standarddauer des Tests in Tagen — die eine Quelle für Website, Rechtstexte,
 * Programm und Admin. Im Adminbereich lässt sich die Testzeit einer einzelnen
 * Praxis abweichend einstellen (Reiter „Lizenzen“, Testlizenz öffnen).
 */
export const TESTTAGE = 7
/** Längste Testzeit, die sich im Admin für eine Praxis einstellen lässt. */
export const TESTTAGE_MAX = 365
export const KULANZTAGE = 14
export const VORSATZ = 'ZL1-'
/**
 * Zusätze, die eine Lizenz enthalten kann. `test`: Testlizenz — sie zeigt sich im
 * Programm als Testzeitraum und endet ohne Kulanzfrist. (Ältere Programme kennen
 * `test` nicht und lassen es weg.)
 */
export const MERKMALE = ['ki', 'test'] as const
export type Merkmal = (typeof MERKMALE)[number]

export interface Lizenz {
  /** Lizenznummer, zum Beispiel `ZL-2026-0001`. Über sie lässt sich eine Lizenz sperren. */
  nr: string
  /** Name der Praxis, wie er im Programm steht. */
  kunde: string
  /** Letzter gültiger Tag, `JJJJ-MM-TT`. */
  bis: string
  merkmale: Merkmal[]
  /** KV-Bezirke, für die die Lizenz gilt. */
  regionen: string[]
  ausgestellt: string
}

export type Lizenzzustand = 'test' | 'testende' | 'aktiv' | 'kulanz' | 'abgelaufen'

export interface Lizenzstand {
  zustand: Lizenzzustand
  /** Prüfung und Zifferneingabe sind gesperrt. */
  gesperrt: boolean
  /** Tage, die der Zustand noch anhält (bei `aktiv`: bis zum Ablauf). 0 bei gesperrt. */
  tage: number
  ki: boolean
  /** Die eingetragene Lizenz (es gibt nur eine), `null` ohne Lizenz. */
  tarif: TarifId | null
  nr: string | null
  kunde: string | null
  bis: string | null
}

const TAG = /^\d{4}-\d{2}-\d{2}$/

/** Tage von `von` bis `bis` (beide `JJJJ-MM-TT`), negativ, wenn `bis` davor liegt. */
export function tageZwischen(von: string, bis: string): number {
  return Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000)
}

export const alsTag = (zeit: Date | number): string => new Date(zeit).toISOString().slice(0, 10)

/** Letzter gültiger Tag eines Tests, der am Tag `beginn` (`JJJJ-MM-TT`) startet und `tage` Tage läuft (der erste Tag zählt mit). */
export const testEnde = (beginn: string, tage: number = TESTTAGE): string => alsTag(Date.parse(`${beginn}T00:00:00Z`) + (tage - 1) * 86_400_000)

/** Wie viele Tage ein Test von `beginn` bis einschließlich `bis` dauert. */
export const testDauer = (beginn: string, bis: string): number => tageZwischen(beginn, bis) + 1

/** Prüft die Angaben einer Lizenz auf Form. `null`, wenn etwas nicht stimmt. */
export function leseAngaben(roh: unknown): Lizenz | null {
  if (!roh || typeof roh !== 'object') return null
  const r = roh as Record<string, unknown>
  const text = (wert: unknown, max: number) => (typeof wert === 'string' && wert.trim().length > 0 && wert.length <= max ? wert.trim() : null)
  const nr = text(r.nr, 40)
  const kunde = text(r.kunde, 120)
  const bis = text(r.bis, 10)
  const ausgestellt = text(r.ausgestellt, 10)
  if (!nr || !kunde || !bis || !ausgestellt || !TAG.test(bis) || !TAG.test(ausgestellt) || Number.isNaN(Date.parse(bis))) return null
  const liste = (wert: unknown) => (Array.isArray(wert) ? wert.filter((w): w is string => typeof w === 'string' && w.length <= 20).slice(0, 30) : [])
  return {
    nr,
    kunde,
    bis,
    ausgestellt,
    merkmale: liste(r.merkmale).filter((m): m is Merkmal => (MERKMALE as readonly string[]).includes(m)),
    regionen: liste(r.regionen),
  }
}

/**
 * Was gilt heute? `ersterStart` und `heute` als `JJJJ-MM-TT`. `region` ist der
 * eingestellte KV-Bezirk: Eine Lizenz für einen anderen Bezirk zählt nicht.
 */
export function bewerte({ lizenz, ersterStart, heute, region }: { lizenz: Lizenz | null; ersterStart: string; heute: string; region?: string }): Lizenzstand {
  const passt = lizenz && (!region || lizenz.regionen.length === 0 || lizenz.regionen.includes(region)) ? lizenz : null
  if (passt) {
    const rest = tageZwischen(heute, passt.bis)
    const angaben = { nr: passt.nr, kunde: passt.kunde, bis: passt.bis, tarif: tarifVon(passt.merkmale).id }
    // Testlizenz: noch `rest + 1` Tage (der letzte Tag zählt mit), danach gesperrt — keine Kulanz.
    if (passt.merkmale.includes('test'))
      return rest >= 0 ? { zustand: 'test', gesperrt: false, tage: rest + 1, ki: passt.merkmale.includes('ki'), ...angaben } : { zustand: 'testende', gesperrt: true, tage: 0, ki: false, ...angaben }
    if (rest >= 0) return { zustand: 'aktiv', gesperrt: false, tage: rest, ki: passt.merkmale.includes('ki'), ...angaben }
    if (rest >= -KULANZTAGE) return { zustand: 'kulanz', gesperrt: false, tage: KULANZTAGE + rest, ki: false, ...angaben }
    return { zustand: 'abgelaufen', gesperrt: true, tage: 0, ki: false, ...angaben }
  }
  const vergangen = Math.max(0, tageZwischen(ersterStart, heute))
  const leer = { ki: false, tarif: null, nr: null, kunde: null, bis: null }
  return vergangen < TESTTAGE ? { zustand: 'test', gesperrt: false, tage: TESTTAGE - vergangen, ...leer } : { zustand: 'testende', gesperrt: true, tage: 0, ...leer }
}

const TT_MM_JJJJ = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}`

/** Ein Satz zum Stand, wie er in der Seitenleiste und in den Einstellungen steht. */
export function standtext(s: Lizenzstand): string {
  const tage = (n: number) => (n === 1 ? '1 Tag' : `${n} Tage`)
  switch (s.zustand) {
    case 'test':
      return s.bis ? `Testzeitraum bis ${TT_MM_JJJJ(s.bis)} — noch ${tage(s.tage)}` : `Testzeitraum — noch ${tage(s.tage)}`
    case 'testende':
      return s.bis ? `Testzeitraum am ${TT_MM_JJJJ(s.bis)} beendet` : 'Testzeitraum beendet'
    case 'aktiv':
      return `Lizenz gültig bis ${TT_MM_JJJJ(s.bis!)}`
    case 'kulanz':
      return `Lizenz abgelaufen — noch ${tage(s.tage)} nutzbar`
    case 'abgelaufen':
      return `Lizenz abgelaufen am ${TT_MM_JJJJ(s.bis!)}`
  }
}
