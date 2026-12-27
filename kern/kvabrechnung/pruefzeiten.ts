import { alterImQuartal } from './ebm'
import { grundziffer, type Bestand } from './regeln'
import { quartalsbeginn, verschiebeQuartal } from './quartal'
import type { Quartal } from './typen'
import { ebmZeit } from '../ziffernvorschlag/ebmzeiten'
import { AUFFAELLIGE_TAGE, QUARTALSGRENZE, TAGESGRENZE, rechneQuartalHoch, type Hochrechnung } from '../ziffernvorschlag/zeitprofil'

/**
 * Prüfzeiten GKV: Tages- und Quartalsprofil aus der Probeabrechnung.
 *
 * ── Die Regel ───────────────────────────────────────────────────────────────
 * Abrechnungsprüfungs-Richtlinien nach § 106d Abs. 6 SGB V (KBV und
 * GKV-Spitzenverband, Fassung ab 01.10.2020), § 8: Die Profile werden je
 * lebenslanger Arztnummer ermittelt (Abs. 2). Aufgreifkriterium ist ein
 * Tagesprofil über 12 Stunden an mindestens 3 Tagen im Quartal oder ein
 * Quartalsprofil über 780 Stunden (Abs. 4) — bei vollem Versorgungsauftrag;
 * ein reduzierter Umfang ist „anteilig zu berücksichtigen". In BAG und MVZ
 * kann die Obergrenze mit der Zahl der Ärzte multipliziert werden (Abs. 6) —
 * so rechnet hier die Ansicht „ganze Praxis".
 * Quelle: kbv.de → Rechtsquellen → Richtlinien zur Abrechnung →
 * rl_106d_abrechnungspruefung.pdf. Welche Ziffer mit
 * welcher Prüfzeit in welches Profil zählt, steht im Anhang 3 des EBM
 * (`ebmzeiten.ts`, Stand dort; ein älteres Quartal nach der Fassung, die damals galt). Eine Überschreitung ist kein Fehler, sondern
 * ein Anlass für die KV, genauer hinzusehen.
 *
 * ── Was gerechnet wird ──────────────────────────────────────────────────────
 * Jede abgerechnete Leistung mit Anzahl × Prüfzeit. Die Versichertenpauschale
 * 03000 bekommt die Zeit ihrer Altersklasse (03001–03005). Ziffern ohne Zeile
 * im Anhang 3 (regionale Symbolnummern, Kennzeichnungen) zählen nicht.
 * Notdienst-, Vertretungs- und belegärztliche Scheine liest das Programm
 * nicht ein; deren Zeiten fehlen hier also.
 */

export interface Zeitposten {
  gop: string
  patientennummer: string
  anzahl: number
  /** Anzahl × Prüfzeit. */
  minuten: number
}

export interface Prueftag {
  /** `JJJJ-MM-TT`. */
  tag: string
  /** Summe des Tagesprofils. */
  minuten: number
  posten: Zeitposten[]
}

export interface Pruefzeitstand {
  quartal: Quartal
  /** Quartalsprofil in Minuten. */
  quartalMinuten: number
  /** Tage mit Zeit im Tagesprofil, aufsteigend. */
  tage: Prueftag[]
  /** Durchschnitt des Tagesprofils über die Tage mit Leistungen. */
  durchschnittMinuten: number
  /** Tage über der Tagesgrenze. */
  ueberTage: Prueftag[]
  /** Leistungen ohne Prüfzeit im Anhang 3 (verschiedene Ziffern). */
  ohneZeit: string[]
  /**
   * Jüngster Leistungstag des Quartals in der Datei — über die ganze Praxis,
   * nicht nur den gewählten Arzt: So weit reicht die Probeabrechnung.
   * `null`: keine Leistung im Quartal.
   */
  bisTag: string | null
}

export interface Grenzen {
  tag: number
  quartal: number
}

/**
 * Grenzen nach Umfang des Versorgungsauftrags (1 = voll, 0,75, 0,5) — und,
 * für die ganze Praxis, mal der Zahl der Ärzte (§ 8 Abs. 6). Den reduzierten
 * Umfang rechnet die Richtlinie ohne Formel „anteilig"; hier wird nur das
 * Quartalsprofil geteilt — die 12 Stunden eines einzelnen Tages bleiben.
 */
export function grenzenFuer(umfang: number, aerzte = 1): Grenzen {
  return { tag: TAGESGRENZE * aerzte, quartal: Math.round(QUARTALSGRENZE * umfang * aerzte) }
}

export { AUFFAELLIGE_TAGE }

/** Die Zeile des Anhangs 3 — für die 03000 die der Altersklasse. */
function zeitVon(gop: string, alter: number | null, quartal: Quartal) {
  // Nach der Fassung des EBM, die im Quartal galt: Eine seither gestrichene Ziffer behält dort ihre Zeit.
  if (gop === '03000' && alter !== null) {
    const klasse = alter < 4 ? '03001' : alter < 18 ? '03002' : alter < 54 ? '03003' : alter < 75 ? '03004' : '03005'
    return ebmZeit(klasse, undefined, quartal)
  }
  return ebmZeit(gop, undefined, quartal)
}

/** Alle LANR, die im Quartal Leistungen erbracht haben, nach Zahl der Leistungen absteigend. */
export function aerzteIm(bestand: Bestand, quartale: readonly Quartal[]): string[] {
  const zahl = new Map<string, number>()
  for (const q of quartale) for (const f of bestand.faelleIm(q)) for (const l of f.leistungen) if (l.lanr) zahl.set(l.lanr, (zahl.get(l.lanr) ?? 0) + l.anzahl)
  return [...zahl.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([lanr]) => lanr)
}

/**
 * Tages- und Quartalsprofil eines Quartals. `lanr` grenzt auf einen Arzt ein;
 * `null` zählt die ganze Praxis zusammen.
 */
export function pruefzeiten(bestand: Bestand, quartal: Quartal, lanr: string | null, grenzen: Grenzen = grenzenFuer(1)): Pruefzeitstand {
  let quartalMinuten = 0
  const tage = new Map<string, Prueftag>()
  const ohneZeit = new Set<string>()
  let bisTag: string | null = null

  for (const fall of bestand.faelleIm(quartal)) {
    const alter = alterImQuartal(fall.geburtsdatum, quartal)
    for (const l of fall.leistungen) {
      if (l.datum && (bisTag === null || l.datum > bisTag)) bisTag = l.datum
      if (lanr && l.lanr !== lanr) continue
      const gop = grundziffer(l.gop)
      const zeit = zeitVon(gop, alter, quartal)
      if (!zeit) {
        ohneZeit.add(gop)
        continue
      }
      if (zeit.eignung === 'KEINE' || zeit.pruefzeitMinuten <= 0) continue
      const minuten = l.anzahl * zeit.pruefzeitMinuten
      quartalMinuten += minuten
      if (zeit.eignung !== 'TAG_UND_QUARTAL') continue
      const tag = tage.get(l.datum) ?? { tag: l.datum, minuten: 0, posten: [] }
      tag.minuten += minuten
      tag.posten.push({ gop: l.gop, patientennummer: fall.patientennummer, anzahl: l.anzahl, minuten })
      tage.set(l.datum, tag)
    }
  }

  const liste = [...tage.values()].sort((a, b) => a.tag.localeCompare(b.tag))
  for (const t of liste) t.posten.sort((a, b) => b.minuten - a.minuten || a.gop.localeCompare(b.gop))
  const summe = liste.reduce((s, t) => s + t.minuten, 0)
  return {
    quartal,
    quartalMinuten,
    tage: liste,
    durchschnittMinuten: liste.length > 0 ? Math.round(summe / liste.length) : 0,
    ueberTage: liste.filter((t) => t.minuten > grenzen.tag),
    ohneZeit: [...ohneZeit].sort(),
    bisTag,
  }
}

/** Erster und letzter Tag eines Quartals, `JJJJ-MM-TT`. */
export function quartalstage(quartal: Quartal): { beginn: string; ende: string } {
  const ende = new Date(Date.parse(quartalsbeginn(verschiebeQuartal(quartal, 1))) - 86_400_000).toISOString().slice(0, 10)
  return { beginn: quartalsbeginn(quartal), ende }
}

/**
 * Hochrechnung des Quartalsprofils auf das Quartalsende — nur im laufenden
 * Quartal. Gleiche Rechnung wie in der Zifferneingabe (`rechneQuartalHoch`):
 * über die Werktage bis zum jüngsten Leistungstag der Datei, höchstens bis heute.
 */
export function hochrechnungFuer(stand: Pruefzeitstand, heute: string): Hochrechnung | null {
  const { beginn, ende } = quartalstage(stand.quartal)
  return rechneQuartalHoch(stand.quartalMinuten, beginn, ende, heute, stand.bisTag ?? heute)
}

/** Ist das Quartal auffällig? Tagesprofil an mindestens 3 Tagen über der Grenze oder Quartalsprofil darüber. */
export function auffaellig(stand: Pruefzeitstand, grenzen: Grenzen): { tage: boolean; quartal: boolean } {
  return { tage: stand.ueberTage.length >= AUFFAELLIGE_TAGE, quartal: stand.quartalMinuten > grenzen.quartal }
}

/** „12 h", „3,9 h" — Stunden mit höchstens einer Nachkommastelle. */
export function stundenText(minuten: number): string {
  // Dieselbe Schreibweise wie in der Zifferneingabe („12 Std. 16 Min.“) — eine Einheit im ganzen Programm.
  const gesamt = Math.round(minuten)
  const std = Math.floor(gesamt / 60)
  const min = gesamt % 60
  return min === 0 ? `${std.toLocaleString('de-DE')} Std.` : `${std.toLocaleString('de-DE')} Std. ${min} Min.`
}

/** Dieselbe Zeit, wo kaum Platz ist (Kalenderzelle): „4:20 Std.“ */
export function stundenKurz(minuten: number): string {
  const gesamt = Math.round(minuten)
  return `${Math.floor(gesamt / 60).toLocaleString('de-DE')}:${String(gesamt % 60).padStart(2, '0')} Std.`
}
