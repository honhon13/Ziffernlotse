/**
 * Die Ärzte der Praxis mit ihrer lebenslangen Arztnummer (LANR).
 *
 * ── Aufbau der LANR ─────────────────────────────────────────────────────────
 * 9 Ziffern: Stellen 1–6 die eindeutige Arztnummer, Stelle 7 die Prüfziffer,
 * Stellen 8–9 der Fachgruppencode (Arztnummern-Richtlinie der KBV, § 2 Abs. 1).
 *
 * Prüfziffer nach § 4 Abs. 3 der Vereinbarung über eine zentrale
 * Arztnummernvergabe (ANRV, KBV und GKV-Spitzenverband, 17.10.2018):
 * „Bei diesem Verfahren werden die Ziffern 1-6 von links nach rechts
 * abwechselnd mit 4 und 9 multipliziert. Die Summe dieser Produkte wird
 * Modulo 10 berechnet. Die Prüfziffer ergibt sich aus der Differenz dieser
 * Zahl zu 10 (ist die Differenz 10, so ist die Prüfziffer 0).“
 *
 * ── Ein Arzt je Login (seit 2026-12-16) ─────────────────────────────────────
 * Jedes Kundenkonto gehört genau einer Ärztin oder einem Arzt — mit eigener
 * Lizenz, eigener Gebühr und eigenem Datenordner im Programm. Name, LANR und
 * Versorgungsauftrag stehen am Konto: Das Testformular der Website bringt
 * Name und LANR mit, der Anbieter kann sie im Admin eintragen, und die Ärztin
 * oder der Arzt trägt sie in den Einstellungen des Programms selbst ein oder
 * berichtigt sie (seit 2027-01; gespeichert wird am Konto, nicht am Rechner).
 * Das Programm bekommt den Arzt bei jeder Anmeldung mit (`arztAusKonto`).
 * Einen zweiten Arzt gibt es in einem Login nicht (`MAX_AERZTE`).
 * Nur ein Bau ohne Dienst (Entwicklung, Proben) hält den einen Arzt in
 * `einstellungen.json` (Schlüssel `aerzte`), geprüft mit `pruefeAerzte`.
 * Jeder Reiter liest ihn aus der `Aerztequelle` und zeichnet neu, sobald er
 * sich ändert. Kein Reiter hat ein eigenes Feld dafür.
 *
 * Diese Datei rechnet nur — sie kennt weder Datei noch Fenster.
 */

import type { Reiterkennung } from './programmoberflaeche'

/** Versorgungsauftrag: voll, drei Viertel oder halb — danach richtet sich die Quartalsgrenze der Prüfzeiten. */
export type Versorgungsumfang = 1 | 0.75 | 0.5
export const VERSORGUNGSUMFAENGE: readonly Versorgungsumfang[] = [1, 0.75, 0.5]
export const UMFANG_TITEL: Record<string, string> = { '1': 'voll', '0.75': 'drei Viertel', '0.5': 'halb' }

export interface Arzt {
  name: string
  lanr: string
  umfang: Versorgungsumfang
}

/** Ein Login, ein Arzt. */
export const MAX_AERZTE = 1
/** So lang darf der Name des Arztes höchstens sein. */
export const MAX_ARZTNAME = 80
const MAX_NAME = MAX_ARZTNAME
const GEWICHTE = [4, 9, 4, 9, 4, 9]

/** Prüfziffer (Stelle 7) zu den Stellen 1–6. */
export function pruefziffer(arztnummer: string): number {
  if (!/^\d{6}$/.test(arztnummer)) throw new Error('Die Arztnummer hat sechs Ziffern.')
  const summe = [...arztnummer].reduce((s, z, i) => s + Number(z) * GEWICHTE[i], 0)
  return (10 - (summe % 10)) % 10
}

export type Lanrpruefung = { ok: true; lanr: string; arztnummer: string; pruefziffer: string; fachgruppe: string } | { ok: false; meldung: string }

/** Prüft eine eingetippte LANR. Leerzeichen dürfen drin sein, sonst nur Ziffern. */
export function pruefeLanr(eingabe: unknown): Lanrpruefung {
  if (typeof eingabe !== 'string') return { ok: false, meldung: 'Bitte die LANR eintragen (9 Ziffern).' }
  const lanr = eingabe.replace(/\s+/g, '')
  if (lanr === '') return { ok: false, meldung: 'Bitte die LANR eintragen (9 Ziffern).' }
  const fremd = /\D/.exec(lanr)
  if (fremd) return { ok: false, meldung: `Die LANR besteht nur aus Ziffern — „${fremd[0]}“ gehört nicht hinein.` }
  if (lanr.length !== 9) return { ok: false, meldung: `Die LANR hat genau 9 Ziffern, eingetragen sind ${lanr.length}.` }
  const soll = pruefziffer(lanr.slice(0, 6))
  if (Number(lanr[6]) !== soll) return { ok: false, meldung: `Die Prüfziffer (7. Stelle) passt nicht: Zur Arztnummer ${lanr.slice(0, 6)} gehört die ${soll}, eingetragen ist die ${lanr[6]}. Bitte die LANR mit dem Arztausweis vergleichen.` }
  return { ok: true, lanr, arztnummer: lanr.slice(0, 6), pruefziffer: lanr[6], fachgruppe: lanr.slice(7) }
}

export type Arztfeld = 'name' | 'lanr' | 'umfang'
export type Aerztepruefung = { ok: true; aerzte: Arzt[] } | { ok: false; meldung: string; stelle?: number; feld?: Arztfeld }

/** Prüft die ganze Liste, bevor sie gespeichert wird: jeder Name da, jede LANR gültig und nur einmal. */
export function pruefeAerzte(roh: unknown): Aerztepruefung {
  if (!Array.isArray(roh)) return { ok: false, meldung: 'Die Ärzte kommen als Liste.' }
  if (roh.length > MAX_AERZTE) return { ok: false, meldung: 'Je Anmeldung gibt es genau einen Arzt. Jede weitere Ärztin und jeder weitere Arzt bekommt ein eigenes Konto.' }
  const aerzte: Arzt[] = []
  for (const [stelle, eintrag] of roh.entries()) {
    const e = (eintrag ?? {}) as Record<string, unknown>
    const name = typeof e.name === 'string' ? e.name.replace(/\s+/g, ' ').trim() : ''
    if (!name) return { ok: false, stelle, feld: 'name', meldung: 'Bitte den Namen eintragen.' }
    if (name.length > MAX_NAME) return { ok: false, stelle, feld: 'name', meldung: `Der Name ist zu lang (höchstens ${MAX_NAME} Zeichen).` }
    const lanr = pruefeLanr(e.lanr)
    if (!lanr.ok) return { ok: false, stelle, feld: 'lanr', meldung: lanr.meldung }
    const schon = aerzte.find((a) => a.lanr === lanr.lanr)
    if (schon) return { ok: false, stelle, feld: 'lanr', meldung: `Die LANR ${lanr.lanr} ist schon bei „${schon.name}“ eingetragen.` }
    // Ohne Angabe: voller Versorgungsauftrag.
    const umfang = e.umfang === undefined ? 1 : Number(e.umfang)
    if (!VERSORGUNGSUMFAENGE.includes(umfang as Versorgungsumfang)) return { ok: false, stelle, feld: 'umfang', meldung: 'Der Versorgungsauftrag ist voll, drei Viertel oder halb.' }
    aerzte.push({ name, lanr: lanr.lanr, umfang: umfang as Versorgungsumfang })
  }
  return { ok: true, aerzte }
}

/** Liest, was in der Datei steht — wirft nie. Ungültiges und Doppeltes fällt weg. */
export function leseAerzte(roh: unknown): Arzt[] {
  if (!Array.isArray(roh)) return []
  const aerzte: Arzt[] = []
  for (const eintrag of roh.slice(0, MAX_AERZTE)) {
    const einzeln = pruefeAerzte([eintrag])
    if (einzeln.ok && !aerzte.some((a) => a.lanr === einzeln.aerzte[0].lanr)) aerzte.push(einzeln.aerzte[0])
  }
  return aerzte
}

/**
 * Der Arzt, wie ihn der Dienst bei der Anmeldung mitschickt (`{ name, lanr, umfang }`).
 * `null`, wenn am Konto noch nichts oder nichts Gültiges eingetragen ist. Wirft nie.
 */
export function arztAusKonto(roh: unknown): Arzt | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null
  const p = pruefeAerzte([roh])
  return p.ok ? p.aerzte[0] : null
}

// ── In den Reitern ──────────────────────────────────────────────────────────

/** Die Reiter, die eine LANR zeigen oder brauchen. Jeder zeigt oben die Leiste mit dem Arzt. */
export const LANR_REITER: readonly Reiterkennung[] = ['dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern', 'bilanz']

/** Wozu der Reiter die LANR braucht — steht in der Leiste. */
const ZWECK: Record<string, string> = {
  dateiupload: 'Mit dieser LANR vergleicht der Dateiupload die Arztnummern in den CON-Dateien.',
  pruefung: 'Die EBM-Regeln gelten je Behandlungsfall der ganzen Praxis — darum prüft dieser Reiter die ganze Datei, auch Leistungen anderer Ärzte.',
  vorhaltepauschale: 'Zahl der Hausärzte, Zusammenarbeit und Sprechzeiten stehen in den Einstellungen.',
  pruefzeiten: 'Die Prüfzeiten gelten je LANR: gezählt wird nur die LANR dieses Logins, mit ihrem Versorgungsauftrag.',
  ziffern: 'Die Prüfzeiten der Zifferneingabe gelten für die LANR dieses Logins.',
  faellig: 'Die Fällig-Liste gilt für die Patienten der ganzen Praxis, nicht je LANR.',
  bilanz: 'Die Bilanz zählt die Hinweise zu Patienten, bei denen die LANR dieses Logins Leistungen hat — mit dem Preis seiner Lizenz.'
}

export interface Lanrleiste {
  fehlt: boolean
  /** Der Satz oben im Reiter. */
  text: string
  zweck: string
  link: string
  aerzte: Arzt[]
  /** LANR aus der Abrechnung, die nicht die dieses Logins sind (andere Ärzte der Praxis). */
  unbekannt: string[]
}

export function lanrleiste(aerzte: readonly Arzt[], reiter: Reiterkennung, inDatei: Iterable<string> = []): Lanrleiste {
  const bekannt = new Set(aerzte.map((a) => a.lanr))
  const unbekannt = [...new Set(inDatei)].filter((lanr) => !bekannt.has(lanr)).sort()
  const fehlt = aerzte.length === 0
  return {
    fehlt,
    text: fehlt
      ? 'Für dieses Login ist noch keine LANR hinterlegt.'
      : `Arzt: ${aerzte.map((a) => `${a.name} (LANR ${a.lanr})`).join(' · ')}`,
    zweck: ZWECK[reiter] ?? '',
    link: fehlt ? 'Zu den Einstellungen' : 'Ansehen',
    aerzte: [...aerzte],
    unbekannt,
  }
}

/** Versorgungsauftrag eines Arztes; `null`, wenn es nicht die LANR dieses Logins ist. */
export function versorgungsumfang(aerzte: readonly Arzt[], lanr: string): Versorgungsumfang | null {
  return aerzte.find((a) => a.lanr === lanr)?.umfang ?? null
}

/** Wie ein Arzt in einer Auswahl oder Tabelle heißt — der Name dieses Logins geht vor. */
export function arztbezeichnung(aerzte: readonly Arzt[], lanr: string, ausDatei = ''): string {
  const a = aerzte.find((x) => x.lanr === lanr)
  if (a) return `${a.name} (LANR ${lanr})`
  return ausDatei ? `${ausDatei} (LANR ${lanr}, anderer Arzt)` : `LANR ${lanr} (anderer Arzt)`
}

/**
 * Ein Login, ein Arzt: Aus den LANR einer Abrechnung bleiben für Auswertungen je Arzt
 * (Prüfzeiten, Höchstzahlen der Zifferneingabe) nur die dieses Logins. Ist noch kein Arzt
 * hinterlegt, bleiben alle — dann sagt die Leiste oben, was fehlt.
 */
export function eigeneLanr(aerzte: readonly Arzt[], inDatei: readonly string[]): string[] {
  if (aerzte.length === 0) return [...inDatei]
  const eigene = new Set(aerzte.map((a) => a.lanr))
  return inDatei.filter((lanr) => eigene.has(lanr))
}

// ── Die Quelle im Fenster ───────────────────────────────────────────────────

export interface Aerztespeicher {
  lade(): Promise<unknown>
  speichere(aerzte: Arzt[]): Promise<{ ok: boolean; meldung?: string }>
}

export interface Aerztequelle {
  aerzte(): Arzt[]
  lade(): Promise<void>
  /** Prüft, speichert — und erst wenn das gelang, gilt der neue Stand überall. */
  setze(roh: unknown): Promise<{ ok: true } | { ok: false; meldung: string; stelle?: number; feld?: Arztfeld }>
  /** Ein Stand, der von außen kam (der Hauptprozess meldet eine Änderung). */
  uebernimm(roh: unknown): void
  abonniere(hoerer: () => void): () => void
}

export function erzeugeAerztequelle(speicher: Aerztespeicher): Aerztequelle {
  let stand: Arzt[] = []
  const hoerer = new Set<() => void>()
  const melde = () => {
    for (const h of hoerer) h()
  }
  const gleich = (a: Arzt[], b: Arzt[]) => JSON.stringify(a) === JSON.stringify(b)
  return {
    aerzte: () => [...stand],
    lade: async () => {
      try {
        stand = leseAerzte(await speicher.lade())
      } catch {
        stand = []
      }
    },
    setze: async (roh) => {
      const geprueft = pruefeAerzte(roh)
      if (!geprueft.ok) return geprueft
      let antwort: { ok: boolean; meldung?: string }
      try {
        antwort = await speicher.speichere(geprueft.aerzte)
      } catch {
        antwort = { ok: false }
      }
      if (!antwort.ok) return { ok: false, meldung: antwort.meldung ?? 'Die Ärzte ließen sich nicht speichern.' }
      if (!gleich(stand, geprueft.aerzte)) {
        stand = geprueft.aerzte
        melde()
      }
      return { ok: true }
    },
    uebernimm: (roh) => {
      const neu = leseAerzte(roh)
      if (gleich(stand, neu)) return
      stand = neu
      melde()
    },
    abonniere: (h) => {
      hoerer.add(h)
      return () => hoerer.delete(h)
    },
  }
}
