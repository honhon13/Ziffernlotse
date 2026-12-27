import { quartalsbeginn, quartalVonDatum, verschiebeQuartal, istQuartal } from '../kvabrechnung/quartal'
import type { Quartal } from '../kvabrechnung/typen'
import type { Fall } from '../kvabrechnung/typen'
import { verbinde, zaehltObendrauf, type Tagesziffer, type Verbund } from './abrechnung'
import { ebmZeit, istEbmZiffer } from './ebmzeiten'
import { EIGNUNGEN, bewerte, quartalsminuten, tagesminuten, werktage, type Eignung, type Uebernahmeposten, type Vorschaubasis, type Zeitstand } from './zeitprofil'

/**
 * Die Zifferneingabe des Programms „KV-Prüfung": derselbe Rechenweg wie in der
 * Webanwendung (`zeitspeicher.ts`), aber ohne Datenbank — der Stand ist EIN
 * Objekt, das das Programm als Datei im Datenordner des Rechners ablegt.
 *
 * ── Was im Stand steht ──────────────────────────────────────────────────────
 *   eintraege   was die Praxis einträgt: Ziffer, Tag, Anzahl, Prüfzeit
 *   zeiten      Prüfzeiten der Praxis für Ziffern außerhalb des EBM
 *   abrechnung  je Quartal die Zählwerte einer geladenen Probeabrechnung:
 *               wie oft jede Ziffer an jedem Tag steht
 * Kein Name und keine Diagnose. Wählt die Praxis beim Eintragen eine Person
 * aus der CON-Datei, steht an den Einträgen ihre Patientennummer aus dem
 * Praxisprogramm (`patient`) — nur in dieser Datei auf diesem Rechner, damit
 * die Höchstzahlen im Quartal auch Einträge zählen, die noch in keiner
 * CON-Datei stehen. Wer noch in keiner CON-Datei steht, wird als „Neuer
 * Patient" angelegt: anonym, nur eine laufende Kennung (`neu-1`, `neu-2` …),
 * kein Name, kein Geburtsdatum.
 *
 * ── Tolerant lesen, streng schreiben ────────────────────────────────────────
 * `leseLokalenStand` wirft nie: Was an einer Datei nicht passt, fällt weg, der
 * Rest bleibt. So macht eine beschädigte Zeile nicht ein ganzes Quartal
 * unlesbar.
 *
 * Diese Datei rechnet nur — sie kennt weder Datei noch Fenster.
 */

export interface LokalerEintrag {
  id: string
  /** `JJJJ-MM-TT`. */
  tag: string
  gop: string
  bezeichnung: string
  anzahl: number
  pruefzeitMinuten: number
  eignung: Eignung
  /**
   * Wann eingetragen (ISO-Zeitpunkt). Entscheidet, ob der Eintrag zu einer
   * CON-Datei hinzukommt oder schon in ihr steht (`verbinde`). Fehlt bei
   * Einträgen älterer Fassungen.
   */
  eingetragenAm?: string
  /** Patientennummer aus der CON-Datei, wenn beim Eintragen eine Person gewählt war. */
  patient?: string
  /**
   * Lebenslange Arztnummer der Ärztin, für die eingetragen wurde — die
   * Prüfzeiten gelten je Arzt. Fehlt bei Einträgen älterer Fassungen; die
   * zählen bei jedem Arzt mit (lieber zu früh warnen als zu spät).
   */
  lanr?: string
}

export interface LokaleZeit {
  bezeichnung: string
  pruefzeitMinuten: number
  eignung: Eignung
}

export interface LokaleAbrechnung {
  /** Wann die Zählwerte übernommen wurden (ISO-Zeitpunkt). */
  uebernommenAm: string
  ziffern: Tagesziffer[]
}

export interface LokalerStand {
  fassung: 1
  eintraege: LokalerEintrag[]
  zeiten: Record<string, LokaleZeit>
  abrechnung: Partial<Record<Quartal, LokaleAbrechnung>>
}

export const leererStand = (): LokalerStand => ({ fassung: 1, eintraege: [], zeiten: {}, abrechnung: {} })

const istTag = (wert: unknown): wert is string => typeof wert === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(wert) && !Number.isNaN(Date.parse(wert))
const ganz = (wert: unknown, von: number, bis: number): wert is number => typeof wert === 'number' && Number.isInteger(wert) && wert >= von && wert <= bis
const istEignung = (wert: unknown): wert is Eignung => EIGNUNGEN.includes(wert as Eignung)
const istPatientennummer = (wert: unknown): wert is string => typeof wert === 'string' && /^[\w.\/-]{1,40}$/.test(wert)
const istLanr = (wert: unknown): wert is string => typeof wert === 'string' && /^\d{9}$/.test(wert)
const text = (wert: unknown, laenge: number) => (typeof wert === 'string' ? wert.trim().slice(0, laenge) : '')

function leseZeit(roh: unknown): LokaleZeit | null {
  const z = (roh ?? {}) as Record<string, unknown>
  if (!ganz(z.pruefzeitMinuten, 0, 600) || !istEignung(z.eignung)) return null
  return { bezeichnung: text(z.bezeichnung, 160), pruefzeitMinuten: z.pruefzeitMinuten, eignung: z.eignung }
}

export function leseLokalenStand(roh: unknown): LokalerStand {
  const stand = leererStand()
  const r = (roh ?? {}) as Record<string, unknown>

  const gesehen = new Set<string>()
  for (const eintrag of Array.isArray(r.eintraege) ? r.eintraege : []) {
    const e = (eintrag ?? {}) as Record<string, unknown>
    const zeit = leseZeit(e)
    if (typeof e.id !== 'string' || e.id.length === 0 || e.id.length > 64 || gesehen.has(e.id)) continue
    if (!istTag(e.tag) || typeof e.gop !== 'string' || !/^\d{5}[A-Z]?$/.test(e.gop) || !ganz(e.anzahl, 1, 200) || !zeit) continue
    gesehen.add(e.id)
    const eingetragenAm = typeof e.eingetragenAm === 'string' && !Number.isNaN(Date.parse(e.eingetragenAm)) ? { eingetragenAm: e.eingetragenAm } : {}
    const patient = istPatientennummer(e.patient) ? { patient: e.patient } : {}
    const lanr = istLanr(e.lanr) ? { lanr: e.lanr } : {}
    stand.eintraege.push({ id: e.id, tag: e.tag, gop: e.gop, anzahl: e.anzahl, ...zeit, ...eingetragenAm, ...patient, ...lanr })
  }

  for (const [gop, roheZeit] of Object.entries(r.zeiten && typeof r.zeiten === 'object' ? (r.zeiten as Record<string, unknown>) : {})) {
    const zeit = leseZeit(roheZeit)
    // Der EBM geht vor: Für seine Ziffern gibt es keine Zeit der Praxis.
    if (/^\d{5}[A-Z]?$/.test(gop) && zeit && !istEbmZiffer(gop)) stand.zeiten[gop] = zeit
  }

  for (const [quartal, roheAbrechnung] of Object.entries(r.abrechnung && typeof r.abrechnung === 'object' ? (r.abrechnung as Record<string, unknown>) : {})) {
    if (!istQuartal(quartal)) continue
    const a = (roheAbrechnung ?? {}) as Record<string, unknown>
    const { beginn, ende } = quartalsgrenzen(quartal)
    const summen = new Map<string, number>()
    for (const zeile of Array.isArray(a.ziffern) ? a.ziffern : []) {
      const z = (zeile ?? {}) as Record<string, unknown>
      if (!istTag(z.tag) || z.tag < beginn || z.tag > ende || typeof z.gop !== 'string' || !/^\d{5}$/.test(z.gop) || !ganz(z.anzahl, 1, 100_000)) continue
      summen.set(`${z.tag}|${z.gop}`, z.anzahl)
    }
    if (summen.size === 0) continue
    stand.abrechnung[quartal] = {
      uebernommenAm: typeof a.uebernommenAm === 'string' && !Number.isNaN(Date.parse(a.uebernommenAm)) ? a.uebernommenAm : new Date(0).toISOString(),
      ziffern: [...summen.entries()].map(([schluessel, anzahl]) => ({ tag: schluessel.slice(0, 10), gop: schluessel.slice(11), anzahl })),
    }
  }
  return stand
}

const alsTag = (datum: Date) => datum.toISOString().slice(0, 10)

export function quartalsgrenzen(quartal: Quartal): { beginn: string; ende: string } {
  const beginn = quartalsbeginn(quartal)
  return { beginn, ende: alsTag(new Date(Date.parse(quartalsbeginn(verschiebeQuartal(quartal, 1))) - 86_400_000)) }
}

/** Die Zeit einer Ziffer: aus dem EBM, sonst die der Praxis. `undefined`: unbekannt — oder eine Versichertenpauschale ohne Altersklasse. */
export function zeitVon(stand: LokalerStand, gop: string, quartal?: Quartal | null): LokaleZeit | undefined {
  // Mit Quartal: nach dem EBM, der damals galt — eine seither gestrichene Ziffer hat dort noch ihre Zeit.
  return istEbmZiffer(gop, quartal) ? ebmZeit(gop, undefined, quartal) : stand.zeiten[gop]
}

/**
 * Die Zählwerte, auf denen ein Quartal steht: aus dem aktiven CON-Paket,
 * frisch gezählt — oder, ohne Paket für das Quartal, die früher übernommenen.
 */
export interface Grundlage {
  art: 'paket' | 'gespeichert'
  /** Bei `paket`: die Bezeichnung der Version. */
  bezeichnung: string
  /** Stand der Zählwerte (ISO-Zeitpunkt): Datei-Datum bzw. Zeitpunkt der Übernahme. */
  stand: string
  ziffern: readonly Tagesziffer[]
}

/**
 * Für wen das Profil gerechnet wird. Die Prüfzeiten gelten je lebenslanger
 * Arztnummer; `quartalsgrenze` ist die Grenze dieses Arztes in Minuten
 * (anteilig nach Versorgungsauftrag). Ohne Angabe: alle Einträge, 780 Stunden.
 */
export interface Arztbezug {
  lanr?: string | null
  quartalsgrenze?: number
}

/** Zählt ein eigener Eintrag für diesen Arzt? Einträge ohne Arztnummer (ältere Fassungen) zählen überall. */
export const zaehltFuer = (e: { lanr?: string }, lanr: string | null): boolean => !lanr || !e.lanr || e.lanr === lanr

export interface Quartalsbild {
  quartal: Quartal
  beginn: string
  ende: string
  verbund: Verbund
  stand: Zeitstand
  /** `null`: keine Zählwerte für das Quartal — das Profil besteht nur aus eigenen Einträgen. */
  grundlage: Grundlage | null
}

/** Die Grundlage eines Quartals: das Paket, wenn es Zählwerte bringt, sonst die gespeicherten. */
export function grundlageVon(stand: LokalerStand, quartal: Quartal, ausPaket: Grundlage | null = null): Grundlage | null {
  if (ausPaket && ausPaket.ziffern.length > 0) return ausPaket
  const gespeichert = stand.abrechnung[quartal]
  return gespeichert ? { art: 'gespeichert', bezeichnung: '', stand: gespeichert.uebernommenAm, ziffern: gespeichert.ziffern } : null
}

/**
 * Ein Quartal, wie die Seite es zeigt. `ausPaket`: die Zählwerte des aktiven
 * CON-Pakets für dieses Quartal, falls es sie hat.
 */
export function quartalsbild(stand: LokalerStand, quartal: Quartal, heute: string, ausPaket: Grundlage | null = null, arzt: Arztbezug = {}): Quartalsbild {
  const { beginn, ende } = quartalsgrenzen(quartal)
  // Früher übernommene Zählwerte gelten für die ganze Praxis — für einen einzelnen Arzt passen sie nicht.
  const grundlage = arzt.lanr ? (ausPaket && ausPaket.ziffern.length > 0 ? ausPaket : null) : grundlageVon(stand, quartal, ausPaket)
  const eigene = stand.eintraege.filter((e) => e.tag >= beginn && e.tag <= ende && zaehltFuer(e, arzt.lanr ?? null))
  const verbund = verbinde(grundlage?.ziffern ?? [], { get: (gop) => zeitVon(stand, gop, quartal) }, eigene, grundlage?.stand ?? null)
  // Vollständig ist das Profil bis zum jüngsten Tag, für den etwas vorliegt.
  const juengster = verbund.posten.reduce<string | null>((max, p) => (max === null || p.tag > max ? p.tag : max), verbund.abgedecktBis)
  return { quartal, beginn, ende, verbund, stand: bewerte(verbund.posten, beginn, ende, heute, verbund.abgedecktBis && juengster ? juengster : heute, arzt.quartalsgrenze), grundlage }
}

export interface Tagesbild {
  tag: string
  /** Tagesprofil insgesamt, davon aus der CON-Datei und von Hand. */
  minuten: number
  ausDatei: number
  vonHand: number
  /** Quartalsprofil-Anteil des Tages. */
  quartalsminuten: number
  posten: Verbund['posten']
  /** Liegt der Tag im Bereich der CON-Datei? */
  abgedeckt: boolean
}

/** Ein einzelner Tag eines Quartalsbilds — getrennt nach Herkunft. */
export function tagesbild(bild: Quartalsbild, tag: string): Tagesbild {
  const posten = bild.verbund.posten.filter((p) => p.tag === tag)
  const summe = (herkunft: 'abrechnung' | 'eigen') => posten.filter((p) => p.herkunft === herkunft).reduce((s, p) => s + tagesminuten(p), 0)
  const ausDatei = summe('abrechnung')
  const vonHand = summe('eigen')
  return {
    tag,
    minuten: ausDatei + vonHand,
    ausDatei,
    vonHand,
    quartalsminuten: posten.reduce((s, p) => s + quartalsminuten(p), 0),
    posten,
    abgedeckt: bild.verbund.abgedecktBis !== null && tag <= bild.verbund.abgedecktBis,
  }
}

/** Der Stand, auf den eine Auswahl für `tag` aufsetzt. `ausPaket`: die Zählwerte des Pakets für das Quartal DIESES Tages. */
export function vorschaubasis(stand: LokalerStand, tag: string, heute: string, ausPaket: Grundlage | null = null, arzt: Arztbezug = {}): Vorschaubasis | null {
  const quartal = quartalVonDatum(tag)
  if (!quartal) return null
  const bild = quartalsbild(stand, quartal, heute, ausPaket, arzt)
  const laufend = heute >= bild.beginn && heute <= bild.ende
  return {
    tag,
    tagMinuten: bild.stand.tage.find((t) => t.tag === tag)?.tagesprofil ?? 0,
    quartal: bild.stand.quartal,
    tageUeber: bild.stand.tageUeberGrenze.length,
    laufend,
    werktageVergangen: laufend ? werktage(bild.beginn, heute) : 0,
    werktageGesamt: werktage(bild.beginn, bild.ende),
    abgedecktBis: bild.verbund.abgedecktBis,
    ...(arzt.quartalsgrenze ? { quartalsgrenze: arzt.quartalsgrenze } : {}),
  }
}

/** Trägt die Posten für einen Tag ein; Zeiten für Ziffern außerhalb des EBM merkt sich die Praxis dabei. */
export function trageEin(stand: LokalerStand, tag: string, posten: readonly Uebernahmeposten[], neueId: () => string, jetzt: Date = new Date(), patient: string | null = null, lanr: string | null = null): LokalerStand {
  const zeiten = { ...stand.zeiten }
  for (const p of posten) {
    if (!istEbmZiffer(p.gop, quartalVonDatum(tag))) zeiten[p.gop] = { bezeichnung: p.bezeichnung, pruefzeitMinuten: p.pruefzeitMinuten, eignung: p.eignung }
  }
  const person = patient !== null && istPatientennummer(patient) ? { patient } : {}
  const arzt = istLanr(lanr) ? { lanr } : {}
  return { ...stand, zeiten, eintraege: [...stand.eintraege, ...posten.map((p) => ({ id: neueId(), tag, ...p, eingetragenAm: jetzt.toISOString(), ...person, ...arzt }))] }
}

/**
 * Der Fall einer Person in einem Quartal, wie ihn die Höchstzahlen zählen:
 * die Leistungen aus der CON-Datei (`ausDatei`) und die eigenen Einträge für
 * sie, die noch nicht in der Datei stehen können — nach derselben Regel wie
 * das Tagesprofil (`zaehltObendrauf`). Ohne Datei für das Quartal zählt jeder
 * eigene Eintrag, ebenso bei einem anonym angelegten Patienten.
 * `undefined`: Es steht nichts bei ihr.
 */
export function personenfall(
  stand: LokalerStand,
  patient: string,
  quartal: Quartal,
  ausDatei: Fall | undefined,
  /** Die Datei des Quartals: letzter Leistungstag und Stand. `null`: keine. */
  datei: { abgedecktBis: string | null; stand: string | null } | null
): Fall | undefined {
  const { beginn, ende } = quartalsgrenzen(quartal)
  // Einen anonym angelegten Patienten kennt keine CON-Datei: Seine Einträge zählen immer.
  const anonym = istAnonymerPatient(patient)
  const eigene = stand.eintraege.filter((e) => e.patient === patient && e.tag >= beginn && e.tag <= ende && (anonym || zaehltObendrauf(e, datei?.abgedecktBis ?? null, datei?.stand ?? null)))
  if (!ausDatei && eigene.length === 0) return undefined
  const basis: Fall = ausDatei ?? { patientennummer: patient, quartal, geburtsdatum: null, geschlecht: null, kostentraeger: [], scheine: 0, leistungen: [], diagnosen: [] }
  return { ...basis, leistungen: [...basis.leistungen, ...eigene.map((e) => ({ datum: e.tag, gop: e.gop, anzahl: e.anzahl }))] }
}

/** Kennungen anonym angelegter Patienten beginnen so — Nummern aus dem Praxisprogramm nie. */
const ANONYM = /^neu-(\d{1,6})$/

/** Ist das ein anonym angelegter „Neuer Patient" (statt einer Nummer aus der CON-Datei)? */
export const istAnonymerPatient = (patient: string): boolean => ANONYM.test(patient)

/** „Neuer Patient 3" — für die Anzeige einer anonymen Kennung. */
export const anonymerName = (patient: string): string => `Neuer Patient ${ANONYM.exec(patient)?.[1] ?? '?'}`

/**
 * Die anonym angelegten Patienten mit Einträgen — die jüngste Kennung zuerst.
 * Mit `quartal` nur die, die in diesem Quartal etwas eingetragen haben.
 */
export function anonymePatienten(stand: LokalerStand, quartal: Quartal | null = null): string[] {
  const grenzen = quartal ? quartalsgrenzen(quartal) : null
  const kennungen = new Set<string>()
  for (const e of stand.eintraege) {
    if (!e.patient || !istAnonymerPatient(e.patient)) continue
    if (grenzen && (e.tag < grenzen.beginn || e.tag > grenzen.ende)) continue
    kennungen.add(e.patient)
  }
  const nummer = (k: string) => Number(ANONYM.exec(k)![1])
  return [...kennungen].sort((a, b) => nummer(b) - nummer(a))
}

/** Die nächste freie anonyme Kennung: eins über der höchsten, die schon vergeben ist. */
export function neueAnonymeKennung(stand: LokalerStand, auchVergeben: readonly string[] = []): string {
  let hoechste = 0
  for (const k of [...stand.eintraege.map((e) => e.patient ?? ''), ...auchVergeben]) {
    const n = ANONYM.exec(k)
    if (n) hoechste = Math.max(hoechste, Number(n[1]))
  }
  return `neu-${hoechste + 1}`
}

export function loescheEintrag(stand: LokalerStand, id: string): LokalerStand {
  return { ...stand, eintraege: stand.eintraege.filter((e) => e.id !== id) }
}

/** Ersetzt die Zählwerte eines Quartals durch die einer geladenen Probeabrechnung. */
export function uebernehmeAbrechnung(stand: LokalerStand, quartal: Quartal, ziffern: readonly Tagesziffer[], jetzt: Date): LokalerStand {
  const abrechnung = { ...stand.abrechnung }
  if (ziffern.length === 0) delete abrechnung[quartal]
  else abrechnung[quartal] = { uebernommenAm: jetzt.toISOString(), ziffern: [...ziffern] }
  return { ...stand, abrechnung }
}

export interface Bestand {
  eintraege: number
  /** Quartale mit Zählwerten einer Probeabrechnung. */
  abrechnungen: number
  zeiten: number
}

export function bestandVon(stand: LokalerStand): Bestand {
  return { eintraege: stand.eintraege.length, abrechnungen: Object.keys(stand.abrechnung).length, zeiten: Object.keys(stand.zeiten).length }
}

/**
 * „Werte zurücksetzen": löscht alle eingetragenen Ziffern, über alle Quartale.
 * Die Zählwerte der Probeabrechnungen gehen nur auf Wunsch mit; die Prüfzeiten
 * der Praxis bleiben — sie sind Einrichtung, keine Werte.
 */
export function setzeZurueck(stand: LokalerStand, mitAbrechnung: boolean): LokalerStand {
  return { ...stand, eintraege: [], abrechnung: mitAbrechnung ? {} : stand.abrechnung }
}
