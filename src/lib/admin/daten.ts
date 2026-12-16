import 'server-only'
import type { Meldungsart, Meldungsstatus } from '@/lib/meldung'
import { zeile, zeilen } from './db'
import type { GespeicherterTarif } from '@kern/produkt/tarife'

/** Lesen für die Seiten des Adminbereichs. Schreiben steht in `app/admin/aktionen.ts`. */

export const KUNDENSTATUS = {
  interessent: 'Interessent',
  test: 'Testet',
  kunde: 'Kunde',
  ehemalig: 'Ehemalig',
} as const
export type Kundenstatus = keyof typeof KUNDENSTATUS

export interface Kunde {
  id: number
  praxis: string
  ansprechpartner: string
  email: string
  telefon: string
  ort: string
  region: string
  status: Kundenstatus
  notiz: string
  paddle_kunde: string | null
  angelegt: Date
  lizenzen: number
  laufend_bis: string | null
  test_seit: Date | null
  test_plattform: string | null
  test_downloads: number
  kontakt_erlaubt: boolean
  /** Deaktivierte Kunden bleiben gespeichert, zählen aber nirgends mit. */
  aktiv: boolean
  /** Monatliche Gebühr in Cent (9900 die Lizenz; 5000/8000 frühere Tarife Basis/Pro); zählt nur bei Status „kunde" und aktiv. */
  gebuehr_monat_cent: number | null
  /** Ein Login, ein Arzt: Name und LANR am Konto (`null` ohne Konto, leer = noch nicht eingetragen). */
  arzt_name: string | null
  arzt_lanr: string | null
}

export interface LizenzZeile {
  nr: string
  kunde_id: number | null
  praxis: string | null
  /** `lizenz`; ältere Lizenzen `basis` oder `pro` (vor der Umstellung auf eine Lizenz). */
  tarif: GespeicherterTarif
  bis: string
  ausgestellt: string
  region: string
  /** `test`: Testlizenz von der Website (Formular zur Testversion). */
  quelle: 'paddle' | 'manuell' | 'test'
  abo: string | null
  abo_status: string | null
  kuendigung_zum: string | null
  naechste_zahlung: string | null
  preis_monat_cent: number
  gesperrt: boolean
  sperrgrund: string
  notiz: string
  angelegt: Date
  schluessel: number
}

export interface SchluesselZeile {
  id: number
  lizenz_nr: string
  praxis: string | null
  schluessel: string
  tarif: string
  bis: string
  quelle: string
  transaktion: string | null
  versandt_an: string | null
  versandt_am: Date | null
  ausgestellt_am: Date
}

export interface ZahlungZeile {
  transaktion: string
  lizenz_nr: string | null
  kunde_id: number | null
  praxis: string | null
  tarif: string
  netto_cent: number
  steuer_cent: number
  gebuehr_cent: number | null
  waehrung: string
  bezahlt_am: Date
  zeitraum_bis: string | null
  erstattet: boolean
}

const LIZENZ_SQL = `
  SELECT l.*, k.praxis, a.status AS abo_status, a.kuendigung_zum, a.naechste_zahlung,
         (SELECT count(*)::int FROM schluessel s WHERE s.lizenz_nr = l.nr) AS schluessel
  FROM lizenzen l
  LEFT JOIN kunden k ON k.id = l.kunde_id
  LEFT JOIN abos a ON a.id = l.abo`

export const ladeLizenzen = () => zeilen<LizenzZeile>(`${LIZENZ_SQL} ORDER BY l.bis ASC`)
export const ladeLizenz = (nr: string) => zeile<LizenzZeile>(`${LIZENZ_SQL} WHERE l.nr = $1`, [nr])
export const lizenzenVon = (kundeId: number) => zeilen<LizenzZeile>(`${LIZENZ_SQL} WHERE l.kunde_id = $1 ORDER BY l.bis DESC`, [kundeId])

const KUNDE_SQL = `
  SELECT k.*, (SELECT count(*)::int FROM lizenzen l WHERE l.kunde_id = k.id) AS lizenzen,
         (SELECT max(l.bis) FROM lizenzen l WHERE l.kunde_id = k.id AND NOT l.gesperrt) AS laufend_bis,
         (SELECT ko.arzt_name FROM konten ko WHERE ko.kunde_id = k.id) AS arzt_name,
         (SELECT ko.arzt_lanr FROM konten ko WHERE ko.kunde_id = k.id) AS arzt_lanr
  FROM kunden k`

export function ladeKunden(suche = '', status = ''): Promise<Kunde[]> {
  const bedingungen: string[] = []
  const werte: string[] = []
  if (suche) {
    werte.push(`%${suche.replace(/[%_\\]/g, (z) => `\\${z}`)}%`)
    const n = werte.length
    bedingungen.push(`(k.praxis ILIKE $${n} OR k.email ILIKE $${n} OR k.ansprechpartner ILIKE $${n} OR k.ort ILIKE $${n} OR EXISTS (SELECT 1 FROM konten ko WHERE ko.kunde_id = k.id AND (ko.arzt_name ILIKE $${n} OR ko.arzt_lanr ILIKE $${n})))`)
  }
  if (status) {
    werte.push(status)
    bedingungen.push(`k.status = $${werte.length}`)
  }
  return zeilen<Kunde>(`${KUNDE_SQL} ${bedingungen.length ? `WHERE ${bedingungen.join(' AND ')}` : ''} ORDER BY k.praxis`, werte)
}
export const ladeKunde = (id: number) => zeile<Kunde>(`${KUNDE_SQL} WHERE k.id = $1`, [id])
export const kundenAuswahl = () => zeilen<{ id: number; praxis: string; ort: string }>('SELECT id, praxis, ort FROM kunden ORDER BY praxis')

const SCHLUESSEL_SQL = `SELECT s.*, k.praxis FROM schluessel s LEFT JOIN lizenzen l ON l.nr = s.lizenz_nr LEFT JOIN kunden k ON k.id = l.kunde_id`
export const ladeSchluessel = (grenze = 200) => zeilen<SchluesselZeile>(`${SCHLUESSEL_SQL} ORDER BY s.ausgestellt_am DESC LIMIT $1`, [grenze])
export const schluesselVon = (nr: string) => zeilen<SchluesselZeile>(`${SCHLUESSEL_SQL} WHERE s.lizenz_nr = $1 ORDER BY s.ausgestellt_am DESC`, [nr])
export const ladeEinenSchluessel = (id: number) => zeile<SchluesselZeile>(`${SCHLUESSEL_SQL} WHERE s.id = $1`, [id])

const ZAHLUNG_SQL = `SELECT z.*, k.praxis FROM zahlungen z LEFT JOIN kunden k ON k.id = z.kunde_id`
export const ladeZahlungen = (grenze = 500) => zeilen<ZahlungZeile>(`${ZAHLUNG_SQL} ORDER BY z.bezahlt_am DESC LIMIT $1`, [grenze])
export const zahlungenVon = (kundeId: number) => zeilen<ZahlungZeile>(`${ZAHLUNG_SQL} WHERE z.kunde_id = $1 ORDER BY z.bezahlt_am DESC`, [kundeId])

export interface DownloadZeile {
  tag: string
  plattform: string
  art: string
  land: string
  anzahl: number
}
export const ladeDownloads = (tage = 365) =>
  zeilen<DownloadZeile>(`SELECT tag, plattform, art, land, anzahl FROM downloads WHERE tag >= to_char(now() - make_interval(days => $1::int), 'YYYY-MM-DD') ORDER BY tag`, [tage])

export interface KostenZeile {
  id: number
  bezeichnung: string
  betrag_monat_cent: number
  kategorie: string
  aktiv: boolean
}
export const ladeKosten = () => zeilen<KostenZeile>('SELECT id, bezeichnung, betrag_monat_cent, kategorie, aktiv FROM kosten ORDER BY aktiv DESC, betrag_monat_cent DESC')

export interface ProtokollZeile {
  id: number
  zeit: Date
  wer: string
  aktion: string
  ziel: string
  details: string
}
export const ladeProtokoll = (grenze = 300, ziel?: string) =>
  ziel
    ? zeilen<ProtokollZeile>('SELECT * FROM protokoll WHERE ziel = $1 ORDER BY zeit DESC LIMIT $2', [ziel, grenze])
    : zeilen<ProtokollZeile>('SELECT * FROM protokoll ORDER BY zeit DESC LIMIT $1', [grenze])

export interface EigenerReiter {
  id: number
  titel: string
  adresse: string
  reihenfolge: number
}
export const ladeEigeneReiter = () => zeilen<EigenerReiter>('SELECT id, titel, adresse, reihenfolge FROM admin_reiter ORDER BY reihenfolge, id')

/** Nächste freie Nummer für eine Lizenz von Hand: ZL-JJJJ-0001, -0002, … */
export async function naechsteNummer(jahr: number): Promise<string> {
  const vorsatz = `ZL-${jahr}-`
  const z = await zeile<{ hoechste: number | null }>(`SELECT max(substring(nr from ${vorsatz.length + 1})::int) AS hoechste FROM lizenzen WHERE nr ~ $1`, [`^${vorsatz}[0-9]{4}$`])
  return `${vorsatz}${String((z?.hoechste ?? 0) + 1).padStart(4, '0')}`
}

export interface MeldungZeile {
  id: number
  angelegt: Date
  art: Meldungsart
  status: Meldungsstatus
  text: string
  /** Ob die Meldung mit Bild kam — das Bild selbst kann inzwischen gelöscht sein. */
  hatte_bild: boolean
  hat_bild: boolean
  /** Nur in `ladeMeldung` geladen — die Liste braucht das Bild nicht. */
  bild?: string | null
  kontakt: string
  lizenz_nr: string | null
  praxis: string
  kunde_id: number | null
  umgebung: string
  notiz: string
  geaendert: Date
  abgeschlossen: Date | null
}

const MELDUNG_SQL = (mitBild: boolean) => `
  SELECT m.id, m.angelegt, m.art, m.status, m.text, m.hatte_bild, (m.bild IS NOT NULL) AS hat_bild, m.kontakt, m.lizenz_nr,
         COALESCE(NULLIF(m.praxis, ''), k.praxis, '') AS praxis, l.kunde_id, m.umgebung, m.notiz, m.geaendert, m.abgeschlossen${mitBild ? ', m.bild' : ''}
  FROM meldungen m
  LEFT JOIN lizenzen l ON l.nr = m.lizenz_nr
  LEFT JOIN kunden k ON k.id = l.kunde_id`

/** Meldungen, neueste zuerst. Status `offen` heißt: neu oder in Arbeit. */
export function ladeMeldungen(status = '', art = ''): Promise<MeldungZeile[]> {
  const bedingungen: string[] = []
  const werte: string[] = []
  if (status === 'offen') bedingungen.push(`m.status IN ('neu', 'arbeit')`)
  else if (status) {
    werte.push(status)
    bedingungen.push(`m.status = $${werte.length}`)
  }
  if (art) {
    werte.push(art)
    bedingungen.push(`m.art = $${werte.length}`)
  }
  return zeilen<MeldungZeile>(`${MELDUNG_SQL(false)} ${bedingungen.length ? `WHERE ${bedingungen.join(' AND ')}` : ''} ORDER BY m.angelegt DESC, m.id DESC LIMIT 500`, werte)
}
export const ladeMeldung = (id: number) => zeile<MeldungZeile>(`${MELDUNG_SQL(true)} WHERE m.id = $1`, [id])
export const zaehleMeldungen = () => zeilen<{ status: Meldungsstatus; art: Meldungsart; anzahl: number }>('SELECT status, art, count(*)::int AS anzahl FROM meldungen GROUP BY status, art')
