import { KULANZTAGE, tageZwischen } from '@kern/produkt/lizenzstand'
import { ALTE_TARIFE, TARIFE, type GespeicherterTarif } from '@kern/produkt/tarife'

/**
 * Kennzahlen des Adminbereichs — nur Rechnen, keine Datenbank.
 * Beträge in Cent, Tage als `JJJJ-MM-TT`.
 */

export const BALD_TAGE = 30

export type Lizenzstatus = 'aktiv' | 'laeuftAus' | 'gekuendigt' | 'kulanz' | 'abgelaufen' | 'gesperrt'

export const STATUSTEXT: Record<Lizenzstatus, string> = {
  aktiv: 'Aktiv',
  laeuftAus: 'Läuft bald aus',
  gekuendigt: 'Gekündigt',
  kulanz: 'In Kulanzfrist',
  abgelaufen: 'Abgelaufen',
  gesperrt: 'Gesperrt',
}

export interface LizenzDaten {
  kunde_id?: number | null
  bis: string
  gesperrt: boolean
  quelle: string
  preis_monat_cent: number
  abo_status?: string | null
  kuendigung_zum?: string | null
}

export const istGekuendigt = (l: LizenzDaten): boolean => l.abo_status === 'canceled' || !!l.kuendigung_zum

export function lizenzStatus(l: LizenzDaten, heute: string): Lizenzstatus {
  if (l.gesperrt) return 'gesperrt'
  const rest = tageZwischen(heute, l.bis)
  if (rest < -KULANZTAGE) return 'abgelaufen'
  if (rest < 0) return 'kulanz'
  if (istGekuendigt(l)) return 'gekuendigt'
  if (rest <= BALD_TAGE) return 'laeuftAus'
  return 'aktiv'
}

/** Gilt die Lizenz heute (bezahlt, nicht gesperrt)? */
export const laeuft = (l: LizenzDaten, heute: string): boolean => !l.gesperrt && tageZwischen(heute, l.bis) >= 0

/** Paddle nimmt je Zahlung 5 % + 0,50 (Standardsatz; im Vertrag nachsehen). */
export const PADDLE_PROZENT = 5
export const PADDLE_FEST_CENT = 50
export const paddleGebuehr = (bruttoCent: number): number => Math.round((bruttoCent * PADDLE_PROZENT) / 100 + PADDLE_FEST_CENT)

/**
 * Die monatliche Gebühr, die im Reiter „Kunden" je Kunde gewählt wird: der
 * Preis der einen Lizenz (99 €). Dazu die Preise der früheren Tarife Basis
 * (50 €) und Pro (80 €), solange Kunden noch zu ihnen laufen — `alt: true`,
 * zur Auswahl nur bei Kunden, die sie schon haben.
 */
export const GEBUEHREN: readonly { tarif: GespeicherterTarif; name: string; cent: number; alt: boolean }[] = [
  ...TARIFE.map((t) => ({ tarif: t.id as GespeicherterTarif, name: t.name, cent: t.preisMonat * 100, alt: false })),
  ...(['basis', 'pro'] as const).map((id) => ({ tarif: id, name: ALTE_TARIFE[id].name, cent: ALTE_TARIFE[id].preisMonat * 100, alt: true })),
]
export const istGebuehr = (cent: number): boolean => GEBUEHREN.some((g) => g.cent === cent)
/** „Ziffernlotse · 99 €" oder „—". */
export const gebuehrText = (cent: number | null | undefined): string => {
  if (!cent) return '—'
  const g = GEBUEHREN.find((x) => x.cent === cent)
  return g ? `${g.name} · ${euro(cent)}` : euro(cent)
}

export interface KundeDaten {
  id: number
  status: string
  aktiv: boolean
  gebuehr_monat_cent: number | null
  paddle_kunde?: string | null
}

/**
 * Zahlt dieser Kunde? Nur mit Status „Kunde", nicht deaktiviert und mit
 * gewählter Gebühr. Interessenten, Tester und Ehemalige zahlen nichts.
 */
export const zahlt = (k: KundeDaten): boolean => k.status === 'kunde' && k.aktiv && (k.gebuehr_monat_cent ?? 0) > 0

/** Status „Kunde" und aktiv, aber noch keine Gebühr gewählt — fehlt in der MRR. */
export const gebuehrFehlt = (k: KundeDaten): boolean => k.status === 'kunde' && k.aktiv && !k.gebuehr_monat_cent

export interface Umsatzlage {
  /** Monatlich wiederkehrender Umsatz (netto): Summe der Gebühren aller zahlenden Kunden. */
  mrr: number
  arr: number
  /** Davon Kunden, deren laufende Lizenzen alle gekündigt sind. */
  mrrGekuendigt: number
  /** Zahlende Kunden. */
  zahlend: number
  /** Status „Kunde", aber ohne Gebühr — zählt nicht, sollte nachgetragen werden. */
  ohneGebuehr: number
  /** Je Gebühr (die Lizenz, frühere Tarife nur, wenn sie noch jemand zahlt): Anzahl Kunden und MRR. */
  jeGebuehr: { tarif: GespeicherterTarif; name: string; cent: number; anzahl: number; mrr: number }[]
  /** Laufende (gültige, nicht gesperrte) Lizenzen — zur Information, nicht Teil der MRR. */
  laufend: number
  /** Geschätzte Gebühren von Paddle, auf den Monat umgelegt. */
  gebuehrMonat: number
  /** Netto je zahlendem Kunden und Monat. */
  jeKunde: number
}

/**
 * MRR aus den Kunden, nicht aus den Lizenzen: Jeder zahlende Kunde zählt
 * genau einmal mit seiner Gebühr, egal wie viele Lizenzen oder
 * Paddle-Zahlungen er hat — so wird nichts doppelt gezählt. Käufe über
 * Paddle setzen Status und Gebühr des Kunden selbst (siehe `erfasseKauf`).
 */
export function umsatzlage(kunden: readonly KundeDaten[], lizenzen: readonly LizenzDaten[], heute: string): Umsatzlage {
  const zahlende = kunden.filter(zahlt)
  const gebuehr = (k: KundeDaten) => k.gebuehr_monat_cent ?? 0
  const mrr = zahlende.reduce((s, k) => s + gebuehr(k), 0)
  const laufende = lizenzen.filter((l) => laeuft(l, heute))
  const gekuendigt = zahlende.filter((k) => {
    const eigene = laufende.filter((l) => l.kunde_id === k.id)
    return eigene.length > 0 && eigene.every(istGekuendigt)
  })
  const gebuehrMonat = Math.round(zahlende.filter((k) => !!k.paddle_kunde).reduce((s, k) => s + paddleGebuehr(gebuehr(k) * 12), 0) / 12)
  return {
    mrr,
    arr: mrr * 12,
    mrrGekuendigt: gekuendigt.reduce((s, k) => s + gebuehr(k), 0),
    zahlend: zahlende.length,
    ohneGebuehr: kunden.filter(gebuehrFehlt).length,
    jeGebuehr: GEBUEHREN.map((g) => {
      const liste = zahlende.filter((k) => gebuehr(k) === g.cent)
      return { tarif: g.tarif, name: g.name, cent: g.cent, anzahl: liste.length, mrr: liste.reduce((s, k) => s + gebuehr(k), 0), alt: g.alt }
    }).filter((g) => !g.alt || g.anzahl > 0).map(({ alt: _alt, ...g }) => g),
    laufend: laufende.length,
    gebuehrMonat,
    jeKunde: zahlende.length ? Math.round(mrr / zahlende.length) : 0,
  }
}

/**
 * Erwartete Verlängerungen in den nächsten `tage` Tagen (nicht gekündigt, nicht gesperrt, bezahlt).
 * Mit `kunden` zählen nur Lizenzen zahlender Kunden (siehe `zahlt`).
 */
export function verlaengerungen<T extends LizenzDaten>(lizenzen: readonly T[], heute: string, tage: number, kunden?: readonly KundeDaten[]): { lizenzen: T[]; betrag: number } {
  const zahlende = kunden ? new Set(kunden.filter(zahlt).map((k) => k.id)) : null
  const treffer = lizenzen.filter((l) => {
    const rest = tageZwischen(heute, l.bis)
    if (zahlende && !(l.kunde_id && zahlende.has(l.kunde_id))) return false
    return !l.gesperrt && !istGekuendigt(l) && l.preis_monat_cent > 0 && rest >= 0 && rest <= tage
  })
  return { lizenzen: treffer, betrag: treffer.reduce((s, l) => s + l.preis_monat_cent * 12, 0) }
}

export interface ZahlungDaten {
  netto_cent: number
  bezahlt_am: Date | string
  erstattet: boolean
}

/** Netto-Umsatz je Kalendermonat, die letzten `monate` Monate bis einschließlich heute, ältester zuerst. */
export function umsatzJeMonat(zahlungen: readonly ZahlungDaten[], heute: string, monate = 12): { monat: string; netto: number; anzahl: number }[] {
  const [j, m] = heute.split('-').map(Number)
  const liste = Array.from({ length: monate }, (_, i) => {
    const d = new Date(Date.UTC(j, m - 1 - (monate - 1 - i), 1))
    return { monat: d.toISOString().slice(0, 7), netto: 0, anzahl: 0 }
  })
  const index = new Map(liste.map((e, i) => [e.monat, i]))
  for (const z of zahlungen) {
    if (z.erstattet) continue
    const i = index.get(new Date(z.bezahlt_am).toISOString().slice(0, 7))
    if (i === undefined) continue
    liste[i].netto += z.netto_cent
    liste[i].anzahl += 1
  }
  return liste
}

/** „1.234,50 €" aus Cent. */
export function euro(cent: number, nachkomma: boolean | 'auto' = 'auto'): string {
  const wert = cent / 100
  const stellen = nachkomma === 'auto' ? (Number.isInteger(wert) ? 0 : 2) : nachkomma ? 2 : 0
  return `${wert.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen })} €`
}

export const TT_MM_JJJJ = (tag: string | null | undefined): string => (tag && /^\d{4}-\d{2}-\d{2}/.test(tag) ? `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}` : '—')

export function zeitpunkt(wert: Date | string | null | undefined): string {
  if (!wert) return '—'
  return new Date(wert).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })
}

/** Text für eine Tabelle: „in 12 Tagen", „heute", „vor 3 Tagen". */
export function abstand(heute: string, tag: string): string {
  const n = tageZwischen(heute, tag)
  if (n === 0) return 'heute'
  if (n === 1) return 'morgen'
  if (n === -1) return 'gestern'
  return n > 0 ? `in ${n} Tagen` : `vor ${-n} Tagen`
}

/** Eine Zeile für CSV (Semikolon, wie Excel in Deutschland es erwartet). */
export function csvZeile(werte: readonly (string | number | boolean | null | undefined)[]): string {
  return werte
    .map((w) => {
      let t = w === null || w === undefined ? '' : String(w)
      // Formeln in Tabellenprogrammen entschärfen.
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`
      return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
    })
    .join(';')
}
