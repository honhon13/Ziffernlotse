import 'server-only'
import { pruefeLanr } from '@kern/kvabrechnung/arztnummer'
import { VERFUEGBARE_REGIONEN } from '@kern/produkt/regionen'
import { preisMonatVon, tarifName } from '@kern/produkt/tarife'
import type { Ausstellung } from '@/lib/lizenzdienst'
import type { Kauf } from '@/lib/paddle'
import { lizenzAusKauf } from '@/lib/paddle'
import type { Meldungseingabe } from '@/lib/meldung'
import { BILD_AUFBEWAHRUNG_TAGE, TEST_AUFBEWAHRUNG_TAGE } from '@/lib/fristen'
import { datenbankEingerichtet, zeile, zeilen } from './db'
import { sorgeFuerKonto } from './konten'

/**
 * Was die öffentlichen Teile des Dienstes in die Datenbank des
 * Adminbereichs schreiben: Käufe und Abos (Webhook von Paddle) und die Zahl
 * der Downloads. Ohne Datenbank tut nichts davon etwas.
 *
 * Alles ist wiederholbar: Paddle stellt Meldungen mehrfach zu, und der
 * Abgleich liest dieselben Käufe noch einmal.
 */

const cent = (wert: unknown): number | null => {
  const n = typeof wert === 'string' ? Number(wert) : typeof wert === 'number' ? wert : NaN
  return Number.isFinite(n) ? Math.round(n) : null
}
const tag = (wert: unknown): string | null => (typeof wert === 'string' && !Number.isNaN(Date.parse(wert)) ? new Date(wert).toISOString().slice(0, 10) : null)

/** Beträge einer Transaktion bei Paddle (Cent, wie Paddle sie liefert). */
export function betraege(transaktion: unknown): { netto: number; steuer: number; gebuehr: number | null; waehrung: string } {
  const t = (transaktion ?? {}) as { currency_code?: unknown; details?: { totals?: Record<string, unknown> } }
  const summen = t.details?.totals ?? {}
  return {
    netto: cent(summen.subtotal) ?? 0,
    steuer: cent(summen.tax) ?? 0,
    gebuehr: cent(summen.fee),
    waehrung: typeof t.currency_code === 'string' ? t.currency_code.slice(0, 3) : 'EUR',
  }
}

export interface Kaufmeldung {
  kauf: Kauf
  praxis: string
  email: string | null
  schluessel: string | null
  versandt: boolean
  transaktion: unknown
}

/** Kunde, Lizenz, Schlüssel und Zahlung zu einem Kauf. Gibt die Kundennummer zurück. */
export async function erfasseKauf(m: Kaufmeldung): Promise<number> {
  const { kauf } = m
  const lizenz = lizenzAusKauf(kauf, m.praxis)
  // Wer bei Paddle zahlt, ist zahlender Kunde mit der Gebühr seines Tarifs (auch nach Deaktivieren wieder aktiv).
  const gebuehr = preisMonatVon(kauf.tarif) * 100
  const kunde = kauf.kunde
    ? await zeile<{ id: number }>(
        `INSERT INTO kunden (praxis, email, region, status, paddle_kunde, paddle_firma, gebuehr_monat_cent) VALUES ($1, $2, $3, 'kunde', $4, $5, $6)
         ON CONFLICT (paddle_kunde) DO UPDATE SET
           email = CASE WHEN kunden.email = '' THEN EXCLUDED.email ELSE kunden.email END,
           paddle_firma = COALESCE(EXCLUDED.paddle_firma, kunden.paddle_firma),
           status = 'kunde', aktiv = true, geaendert = now()
         RETURNING id`,
        [lizenz.kunde, m.email ?? '', kauf.region, kauf.kunde, kauf.firma, gebuehr]
      )
    : await zeile<{ id: number }>(`INSERT INTO kunden (praxis, email, region, status, gebuehr_monat_cent) VALUES ($1, $2, $3, 'kunde', $4) RETURNING id`, [lizenz.kunde, m.email ?? '', kauf.region, gebuehr])
  const kundeId = kunde!.id

  await zeilen(
    `INSERT INTO lizenzen (nr, kunde_id, tarif, bis, ausgestellt, region, quelle, abo, preis_monat_cent) VALUES ($1, $2, $3, $4, $5, $6, 'paddle', $7, $8)
     ON CONFLICT (nr) DO UPDATE SET
       kunde_id = COALESCE(lizenzen.kunde_id, EXCLUDED.kunde_id),
       tarif = CASE WHEN EXCLUDED.bis >= lizenzen.bis THEN EXCLUDED.tarif ELSE lizenzen.tarif END,
       preis_monat_cent = CASE WHEN EXCLUDED.bis >= lizenzen.bis THEN EXCLUDED.preis_monat_cent ELSE lizenzen.preis_monat_cent END,
       ausgestellt = CASE WHEN EXCLUDED.bis >= lizenzen.bis THEN EXCLUDED.ausgestellt ELSE lizenzen.ausgestellt END,
       bis = GREATEST(lizenzen.bis, EXCLUDED.bis),
       abo = EXCLUDED.abo, geaendert = now()`,
    [lizenz.nr, kundeId, kauf.tarif, kauf.bis, kauf.ausgestellt, kauf.region, kauf.abo, gebuehr]
  )
  // Gebühr des Kunden = Preis der jüngsten Laufzeit seiner Paddle-Lizenz (ein nachgeholter alter Kauf ändert sie nicht).
  await zeilen(`UPDATE kunden k SET gebuehr_monat_cent = l.preis_monat_cent FROM lizenzen l WHERE l.nr = $1 AND k.id = $2`, [lizenz.nr, kundeId])

  if (m.schluessel) {
    await zeilen(
      `INSERT INTO schluessel (lizenz_nr, schluessel, tarif, bis, quelle, transaktion, versandt_an, versandt_am) VALUES ($1, $2, $3, $4, 'paddle', $5, $6, $7)
       ON CONFLICT (schluessel) DO UPDATE SET
         versandt_an = COALESCE(EXCLUDED.versandt_an, schluessel.versandt_an),
         versandt_am = COALESCE(EXCLUDED.versandt_am, schluessel.versandt_am)`,
      [lizenz.nr, m.schluessel, kauf.tarif, kauf.bis, kauf.transaktion, m.versandt ? m.email : null, m.versandt ? new Date() : null]
    )
  }

  const b = betraege(m.transaktion)
  await zeilen(
    `INSERT INTO zahlungen (transaktion, lizenz_nr, kunde_id, tarif, netto_cent, steuer_cent, gebuehr_cent, waehrung, bezahlt_am, zeitraum_bis) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (transaktion) DO UPDATE SET gebuehr_cent = COALESCE(EXCLUDED.gebuehr_cent, zahlungen.gebuehr_cent)`,
    [kauf.transaktion, lizenz.nr, kundeId, kauf.tarif, b.netto, b.steuer, b.gebuehr, b.waehrung, new Date(`${kauf.ausgestellt}T12:00:00Z`), kauf.bis]
  )
  return kundeId
}

/**
 * Nach dem Webhook: Kauf erfassen und dem Kunden ein Konto geben, falls er noch keins hat — ohne
 * den Webhook je scheitern zu lassen. Gibt die Kundennummer und, bei neuem Konto, das Startpasswort zurück.
 */
export async function erfasseAusstellung(a: Ausstellung, transaktion: unknown): Promise<{ kundeId: number; zugang: { email: string; passwort: string } | null } | null> {
  if (!a.kauf || !datenbankEingerichtet()) return null
  try {
    const kundeId = await erfasseKauf({ kauf: a.kauf, praxis: a.lizenz.kunde, email: a.email, schluessel: a.schluessel, versandt: false, transaktion })
    const zugang = a.email ? await sorgeFuerKonto(kundeId, a.email) : null
    await zeilen(`INSERT INTO protokoll (wer, aktion, ziel, details) VALUES ('paddle', 'Kauf erfasst', $1, $2)`, [a.lizenz.nr, `${tarifName(a.kauf.tarif)} bis ${a.kauf.bis}${zugang ? ', Konto angelegt' : ''}`])
    return { kundeId, zugang }
  } catch (fehler) {
    console.error(`[admin] Kauf nicht erfasst: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    return null
  }
}

/** Stand eines Abos aus einer `subscription.*`-Meldung oder der API. `false`, wenn nichts Lesbares darin stand. */
export async function erfasseAbo(roh: unknown): Promise<boolean> {
  const a = (roh ?? {}) as { id?: unknown; status?: unknown; canceled_at?: unknown; next_billed_at?: unknown; scheduled_change?: { action?: unknown; effective_at?: unknown } | null; current_billing_period?: { ends_at?: unknown } | null }
  if (typeof a.id !== 'string' || !/^sub_[0-9a-z]{10,40}$/.test(a.id) || typeof a.status !== 'string') return false
  const geplant = a.scheduled_change?.action === 'cancel' ? tag(a.scheduled_change.effective_at) : null
  const kuendigung = a.status === 'canceled' ? (tag(a.canceled_at) ?? tag(a.current_billing_period?.ends_at) ?? geplant) : geplant
  await zeilen(
    `INSERT INTO abos (id, status, kuendigung_zum, naechste_zahlung) VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, kuendigung_zum = EXCLUDED.kuendigung_zum, naechste_zahlung = EXCLUDED.naechste_zahlung, aktualisiert = now()`,
    [a.id, a.status.slice(0, 20), kuendigung, tag(a.next_billed_at)]
  )
  return true
}

/** Erstattung oder Rückbuchung (`adjustment.*`): die Zahlung als erstattet markieren. */
export async function erfasseErstattung(roh: unknown): Promise<string | null> {
  const a = (roh ?? {}) as { action?: unknown; status?: unknown; transaction_id?: unknown }
  if ((a.action !== 'refund' && a.action !== 'chargeback') || a.status !== 'approved' || typeof a.transaction_id !== 'string') return null
  const z = await zeile<{ lizenz_nr: string | null }>('UPDATE zahlungen SET erstattet = true WHERE transaktion = $1 RETURNING lizenz_nr', [a.transaction_id])
  await zeilen(`INSERT INTO protokoll (wer, aktion, ziel, details) VALUES ('paddle', $1, $2, $3)`, [a.action === 'refund' ? 'Erstattung' : 'Rückbuchung', z?.lizenz_nr ?? '', a.transaction_id])
  return z?.lizenz_nr ?? null
}

export type Downloadart = 'einrichtung' | 'aktualisierung'

/** Zählt einen Download — nur Tag, Plattform, Art und Land, nichts über die Person. */
export async function zaehleDownload(plattform: string, art: Downloadart, land: string | null): Promise<void> {
  if (!datenbankEingerichtet()) return
  try {
    await zeilen(
      `INSERT INTO downloads (tag, plattform, art, land, anzahl) VALUES ($1, $2, $3, $4, 1)
       ON CONFLICT (tag, plattform, art, land) DO UPDATE SET anzahl = downloads.anzahl + 1`,
      [new Date().toISOString().slice(0, 10), plattform.slice(0, 20), art, (land ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)]
    )
  } catch (fehler) {
    console.error(`[admin] Download nicht gezählt: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
  }
}

let sperre: { bis: number; liste: string[] } | null = null

/** Im Adminbereich gesperrte Lizenznummern — eine Minute gemerkt. Ohne Datenbank leer. */
export async function gesperrteLizenzen(): Promise<string[]> {
  if (!datenbankEingerichtet()) return []
  if (sperre && sperre.bis > Date.now()) return sperre.liste
  try {
    const liste = (await zeilen<{ nr: string }>('SELECT nr FROM lizenzen WHERE gesperrt')).map((z) => z.nr)
    sperre = { bis: Date.now() + 60_000, liste }
    return liste
  } catch (fehler) {
    console.error(`[admin] Sperrliste nicht lesbar: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    return sperre?.liste ?? []
  }
}

/** Nach einer Sperre im Adminbereich sofort wirksam (in dieser Instanz). */
export function vergissSperrliste(): void {
  sperre = null
}

// ── Anmeldung zur Testversion ────────────────────────────────────────────────

export { TEST_AUFBEWAHRUNG_TAGE }

export interface Testanmeldung {
  email: string
  praxis: string
  name: string
  plattform: 'windows' | 'mac'
  kontakt: boolean
  /** Ein Login, ein Arzt: die LANR der Ärztin oder des Arztes, der testet (geprüft, 9 Ziffern). `name` ist dessen Name. */
  lanr: string
  /** KV-Bezirk der Testlizenz (Formular; sonst Westfalen-Lippe). */
  region: string
}

/** Prüft das Formular auf der Website. Ein Text bei Fehlern, sonst die Angaben. */
export function leseTestanmeldung(f: FormData): Testanmeldung | string {
  const text = (name: string, max: number) => String(f.get(name) ?? '').trim().slice(0, max)
  const plattform = text('plattform', 10)
  if (plattform !== 'windows' && plattform !== 'mac') return 'Bitte Windows oder Mac wählen.'
  const email = text('email', 200).toLowerCase()
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(email)) return 'Bitte eine gültige E-Mail-Adresse angeben.'
  const praxis = text('praxis', 120)
  if (praxis.length < 2) return 'Bitte den Namen der Praxis angeben.'
  const region = text('region', 20) || 'kvwl'
  if (!VERFUEGBARE_REGIONEN.some((r) => r.id === region)) return 'Bitte den KV-Bezirk wählen.'
  // Ein Login, ein Arzt: Das Testkonto gehört der Ärztin oder dem Arzt mit dieser LANR.
  const name = text('name', 120).replace(/\s+/g, ' ')
  if (name.length < 2) return 'Bitte den Namen der Ärztin oder des Arztes angeben.'
  const lanr = pruefeLanr(text('lanr', 20))
  if (!lanr.ok) return lanr.meldung
  return { email, praxis, name, plattform, kontakt: f.get('kontakt') === 'ja', region, lanr: lanr.lanr }
}

/**
 * Trägt die Praxis als Tester ein. Gibt es die Adresse schon, wird nur
 * ergänzt: Ein Kunde bleibt Kunde, ein neuer Download zählt mit, der
 * Testbeginn bleibt der erste.
 */
export async function meldeTestAn(eingabe: Testanmeldung): Promise<number> {
  const a = { ...eingabe, email: eingabe.email.trim().toLowerCase() }
  const vorhanden = await zeile<{ id: number; status: string }>('SELECT id, status FROM kunden WHERE lower(email) = $1 ORDER BY id LIMIT 1', [a.email])
  let id: number
  if (vorhanden) {
    id = vorhanden.id
    await zeilen(
      `UPDATE kunden SET
         status = CASE WHEN status IN ('interessent', 'ehemalig') THEN 'test' ELSE status END,
         test_seit = COALESCE(test_seit, now()), test_plattform = $2, test_downloads = test_downloads + 1,
         kontakt_erlaubt = kontakt_erlaubt OR $3,
         ansprechpartner = CASE WHEN ansprechpartner = '' THEN $4 ELSE ansprechpartner END,
         geaendert = now()
       WHERE id = $1`,
      [id, a.plattform, a.kontakt, a.name]
    )
  } else {
    id = (await zeile<{ id: number }>(
      `INSERT INTO kunden (praxis, ansprechpartner, email, status, test_seit, test_plattform, test_downloads, kontakt_erlaubt, region) VALUES ($1, $2, $3, 'test', now(), $4, 1, $5, $6) RETURNING id`,
      [a.praxis, a.name, a.email, a.plattform, a.kontakt, a.region]
    ))!.id
  }
  await zeilen(`INSERT INTO protokoll (wer, aktion, ziel, details) VALUES ('website', 'Testversion geladen', $1, $2)`, [`kunde:${id}`, `${a.praxis}, ${a.plattform === 'mac' ? 'Mac' : 'Windows'}`])
  return id
}

/**
 * Löscht Tester ohne (echte) Lizenz, deren Test länger als TEST_AUFBEWAHRUNG_TAGE zurückliegt —
 * samt ihrer Testlizenz von der Website und ihrem Konto.
 */
export async function loescheAlteTests(): Promise<number> {
  const alt = `k.status IN ('test', 'interessent') AND k.test_seit IS NOT NULL
       AND k.test_seit < now() - make_interval(days => $1::int)
       AND NOT EXISTS (SELECT 1 FROM lizenzen l WHERE l.kunde_id = k.id AND l.quelle <> 'test')`
  await zeilen(`DELETE FROM lizenzen WHERE quelle = 'test' AND kunde_id IN (SELECT k.id FROM kunden k WHERE ${alt})`, [TEST_AUFBEWAHRUNG_TAGE])
  const weg = await zeilen(`DELETE FROM kunden k WHERE ${alt} RETURNING 1`, [TEST_AUFBEWAHRUNG_TAGE])
  return weg.length
}

// ── Fehlermeldungen und Wünsche aus dem Programm ─────────────────────────────

/** Legt eine Meldung an. `lizenz`: aus dem mitgeschickten Schlüssel, falls er echt ist. Gibt die Nummer zurück. */
export async function erfasseMeldung(m: Meldungseingabe, lizenz: { nr: string; praxis: string } | null): Promise<number> {
  const neu = await zeile<{ id: number }>(
    `INSERT INTO meldungen (art, text, bild, hatte_bild, kontakt, lizenz_nr, praxis, umgebung) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [m.art, m.text, m.bild, m.bild !== null, m.kontakt, lizenz?.nr ?? null, lizenz?.praxis ?? '', JSON.stringify(m.umgebung)]
  )
  const id = neu!.id
  await zeilen(`INSERT INTO protokoll (wer, aktion, ziel, details) VALUES ('programm', $1, $2, $3)`, [
    m.art === 'fehler' ? 'Fehler gemeldet' : 'Wunsch geäußert',
    `meldung:${id}`,
    m.text.split('\n')[0].slice(0, 120),
  ])
  return id
}

/** Entfernt die Bilder abgeschlossener Meldungen nach BILD_AUFBEWAHRUNG_TAGE. Die Meldung selbst bleibt. */
export async function loescheAlteBilder(): Promise<number> {
  const weg = await zeilen(
    `UPDATE meldungen SET bild = NULL WHERE bild IS NOT NULL AND status IN ('erledigt', 'abgelehnt')
       AND abgeschlossen < now() - make_interval(days => $1::int) RETURNING 1`,
    [BILD_AUFBEWAHRUNG_TAGE]
  )
  return weg.length
}
