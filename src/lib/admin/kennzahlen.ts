import { KULANZTAGE, tageZwischen } from '@kern/produkt/lizenzstand'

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

export interface Umsatzlage {
  /** Monatlich wiederkehrender Umsatz (netto) aller laufenden Lizenzen. */
  mrr: number
  arr: number
  /** Davon Lizenzen, die gekündigt sind und nicht verlängert werden. */
  mrrGekuendigt: number
  laufend: number
  bezahlt: number
  kostenlos: number
  /** Geschätzte Gebühren von Paddle, auf den Monat umgelegt. */
  gebuehrMonat: number
  /** Netto je zahlender Lizenz und Monat. */
  jeLizenz: number
}

export function umsatzlage(lizenzen: readonly LizenzDaten[], heute: string): Umsatzlage {
  const laufende = lizenzen.filter((l) => laeuft(l, heute))
  const mrr = laufende.reduce((s, l) => s + l.preis_monat_cent, 0)
  const bezahlt = laufende.filter((l) => l.preis_monat_cent > 0)
  const gebuehrMonat = Math.round(laufende.filter((l) => l.quelle === 'paddle' && l.preis_monat_cent > 0).reduce((s, l) => s + paddleGebuehr(l.preis_monat_cent * 12), 0) / 12)
  return {
    mrr,
    arr: mrr * 12,
    mrrGekuendigt: laufende.filter(istGekuendigt).reduce((s, l) => s + l.preis_monat_cent, 0),
    laufend: laufende.length,
    bezahlt: bezahlt.length,
    kostenlos: laufende.length - bezahlt.length,
    gebuehrMonat,
    jeLizenz: bezahlt.length ? Math.round(mrr / bezahlt.length) : 0,
  }
}

/** Erwartete Verlängerungen in den nächsten `tage` Tagen (nicht gekündigt, nicht gesperrt, bezahlt). */
export function verlaengerungen<T extends LizenzDaten>(lizenzen: readonly T[], heute: string, tage: number): { lizenzen: T[]; betrag: number } {
  const treffer = lizenzen.filter((l) => {
    const rest = tageZwischen(heute, l.bis)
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
