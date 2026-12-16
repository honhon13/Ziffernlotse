import { tarif, type TarifId } from '../produkt/tarife'
import type { Vergleichsbefund } from './conpaket'
import { centVon } from './ebm'
import type { Hinweiskategorie, Quartal } from './typen'

/**
 * Die Euro-Bilanz eines Quartals: Was haben die Hinweise der Prüfung der
 * Praxis gebracht — und was kostet das Programm im selben Quartal?
 *
 * ── Woran „umgesetzt" hängt ─────────────────────────────────────────────────
 * Zwei Belege, der stärkere zuerst:
 *   bestaetigt  Der Hinweis stand in einer früheren Version des Quartals und
 *               steht in der jüngsten nicht mehr: Die Datei selbst zeigt die
 *               Korrektur.
 *   abgehakt    Der Hinweis steht in der jüngsten Version und trägt den Haken
 *               „erledigt" — die Praxis sagt, sie hat ihn umgesetzt; die
 *               nächste Datei wird es zeigen.
 * Alles andere ist `offen`.
 *
 * ── Zwei Richtungen, nicht verrechnet ───────────────────────────────────────
 * „Nachtragen" und „Potenzial" sind Honorar, das dazukommt. „Entfernen" ist
 * Honorar, das die KV gestrichen hätte: kein Gewinn, sondern eine vermiedene
 * Kürzung. Die Bilanz führt beides getrennt und rechnet das Verhältnis zum
 * Lizenzpreis nur aus dem, was dazukommt. „Prüfen" hat keine Richtung und
 * wird nur gezählt.
 *
 * ── Was die Zahl NICHT ist ──────────────────────────────────────────────────
 * Nicht die Auszahlung. Die Beträge sind Punkte mal Orientierungswert; was die
 * KV vergütet, hängt an Budgets, Abstaffelungen und Zuschlägen (`ebm.ts`).
 */

export type Bilanzstand = 'bestaetigt' | 'abgehakt' | 'offen'
export const BILANZSTAND_TITEL: Record<Bilanzstand, string> = { bestaetigt: 'In der Datei bestätigt', abgehakt: 'Abgehakt', offen: 'Noch offen' }

export type Bilanzrichtung = 'mehr' | 'vermieden' | 'pruefen'

export const richtungVon = (kategorie: Hinweiskategorie): Bilanzrichtung => (kategorie === 'ENTFERNEN' ? 'vermieden' : kategorie === 'PRUEFEN' ? 'pruefen' : 'mehr')

export interface Bilanzversion {
  id: string
  bezeichnung: string
  /** Zeitpunkt des Uploads (ISO). */
  hochgeladen: string
  befunde: readonly Vergleichsbefund[]
  /** Erledigt-Haken dieser Version. */
  erledigt: ReadonlySet<string>
}

export interface Bilanzwert {
  anzahl: number
  cent: number
}

export interface Bilanzregel {
  regel: string
  richtung: Bilanzrichtung
  anzahl: number
  cent: number
}

export interface Bilanz {
  quartal: Quartal
  /** Versionen des Quartals, die eingehen — älteste zuerst. */
  versionen: { id: string; bezeichnung: string; hochgeladen: string }[]
  mehr: Record<Bilanzstand, Bilanzwert>
  vermieden: Record<Bilanzstand, Bilanzwert>
  pruefen: Record<Bilanzstand, Bilanzwert>
  /** Zusätzliches Honorar, umgesetzt: bestätigt und abgehakt. */
  umgesetztCent: number
  /** Die Regeln mit dem meisten umgesetzten Wert, je Richtung — höchstens fünf. */
  regeln: Bilanzregel[]
}

const leer = (): Record<Bilanzstand, Bilanzwert> => ({ bestaetigt: { anzahl: 0, cent: 0 }, abgehakt: { anzahl: 0, cent: 0 }, offen: { anzahl: 0, cent: 0 } })

/**
 * Rechnet die Bilanz aus allen Versionen EINES Prüfquartals. Die Reihenfolge
 * der Eingabe ist gleich; maßgeblich ist der Zeitpunkt des Uploads.
 */
export function bilanz(quartal: Quartal, versionen: readonly Bilanzversion[]): Bilanz {
  const reihe = [...versionen].sort((a, b) => a.hochgeladen.localeCompare(b.hochgeladen) || a.id.localeCompare(b.id))
  const ergebnis: Bilanz = { quartal, versionen: reihe.map(({ id, bezeichnung, hochgeladen }) => ({ id, bezeichnung, hochgeladen })), mehr: leer(), vermieden: leer(), pruefen: leer(), umgesetztCent: 0, regeln: [] }
  const juengste = reihe.at(-1)
  if (!juengste) return ergebnis

  const inJuengster = new Set(juengste.befunde.map((b) => b.schluessel))
  // Je Hinweis zählt seine jüngste Fassung — und ein Haken aus irgendeiner Version.
  const befunde = new Map<string, Vergleichsbefund>()
  const haken = new Set<string>()
  for (const v of reihe) {
    for (const b of v.befunde) {
      befunde.set(b.schluessel, b)
      if (v.erledigt.has(b.schluessel)) haken.add(b.schluessel)
    }
  }

  const jeRegel = new Map<string, Bilanzregel>()
  for (const [schluessel, b] of befunde) {
    const stand: Bilanzstand = !inJuengster.has(schluessel) ? 'bestaetigt' : haken.has(schluessel) ? 'abgehakt' : 'offen'
    const richtung = richtungVon(b.kategorie)
    // „Prüfen" hat keine Richtung: Der Betrag daneben wäre eine Behauptung.
    const cent = richtung === 'pruefen' ? 0 : centVon(Math.max(0, b.punkte ?? 0), b.quartal)
    const wert = ergebnis[richtung][stand]
    wert.anzahl++
    wert.cent += cent
    if (stand === 'offen' || richtung === 'pruefen') continue
    const merker = `${richtung}|${b.regel}`
    const r = jeRegel.get(merker) ?? { regel: b.regel, richtung, anzahl: 0, cent: 0 }
    r.anzahl++
    r.cent += cent
    jeRegel.set(merker, r)
  }
  ergebnis.umgesetztCent = ergebnis.mehr.bestaetigt.cent + ergebnis.mehr.abgehakt.cent
  ergebnis.regeln = [...jeRegel.values()].sort((a, b) => b.cent - a.cent || b.anzahl - a.anzahl || a.regel.localeCompare(b.regel)).slice(0, 5)
  return ergebnis
}

export interface Lizenzvergleich {
  tarif: TarifId
  /** Der Tarif ist angenommen (Testzeitraum, keine Lizenz eingetragen). */
  angenommen: boolean
  /** Nettopreis des Tarifs für ein Quartal in Cent. */
  lizenzCent: number
  /** Umgesetztes zusätzliches Honorar minus Lizenzpreis. */
  saldoCent: number
  /** Das Wievielfache des Lizenzpreises — auf eine Nachkommastelle; `null`, solange nichts umgesetzt ist. */
  faktor: number | null
}

/** Stellt die Bilanz neben den Preis der Lizenz für dasselbe Quartal. Ohne Lizenz (Testzeitraum) gilt ihr Preis als Maß. */
export function lizenzvergleich(b: Pick<Bilanz, 'umgesetztCent'>, tarifId: TarifId | null): Lizenzvergleich {
  const id: TarifId = tarifId ?? 'lizenz'
  const lizenzCent = tarif(id).preisMonat * 3 * 100
  return {
    tarif: id,
    angenommen: tarifId === null,
    lizenzCent,
    saldoCent: b.umgesetztCent - lizenzCent,
    faktor: b.umgesetztCent > 0 ? Math.round((b.umgesetztCent / lizenzCent) * 10) / 10 : null,
  }
}
