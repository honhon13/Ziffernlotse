import { createHmac, timingSafeEqual } from 'node:crypto'
import { alsTag, type Lizenz } from '@kern/produkt/lizenz'
import { tarif, type GespeicherterTarif } from '@kern/produkt/tarife'
import { STANDARDPROFIL, region as bezirk } from '@kern/produkt/regionen'

/**
 * Paddle — Zahlungsanbieter und Wiederverkäufer (Merchant of Record).
 *
 * ── Wie ein Kauf zur Lizenz wird ────────────────────────────────────────────
 *   1. Die Praxis wählt auf der Website einen Tarif; Paddle öffnet die Kasse
 *      (Paddle.js, erst auf Klick geladen). Paddle kassiert, stellt die
 *      Rechnung aus und führt die Umsatzsteuer ab.
 *   2. Ist die Zahlung durch, meldet Paddle `transaction.completed` an
 *      `/api/paddle/webhook`. Der Dienst stellt daraus den Lizenzschlüssel
 *      aus und schickt ihn per E-Mail. Dasselbe geschieht bei jeder jährlichen
 *      Verlängerung und bei einem Wechsel des Tarifs.
 *   3. Gleich nach dem Kauf holt die Seite `/lizenz/fertig` den Schlüssel über
 *      `/api/lizenz/abholen` — die Praxis muss nicht auf die E-Mail warten.
 *
 * ── Ohne Datenbank ──────────────────────────────────────────────────────────
 * Ein Schlüssel ergibt sich vollständig aus der Transaktion bei Paddle
 * (Nummer = Abo, Datum = Ende des bezahlten Jahres, Tarif = Preis). Ed25519
 * unterschreibt deterministisch: Wird derselbe Kauf zweimal abgeholt, kommt
 * derselbe Schlüssel heraus. Zum Ausstellen braucht es keine Datenbank; ist
 * die des Adminbereichs eingerichtet, wird der Kauf dort zusätzlich erfasst.
 *
 * Diese Datei rechnet nur; die Aufrufe an Paddle stehen in `paddleapi.ts`.
 */

export interface PaddlePreise {
  /** Der Preis der einen Lizenz (`PADDLE_PREIS`). */
  lizenz: string
  /**
   * Preise von vor der Umstellung auf eine Lizenz (`PADDLE_PREIS_BASIS`,
   * `PADDLE_PREIS_PRO`), solange alte Abos noch verlängert werden. Optional.
   */
  basis?: string
  pro?: string
}

/** Was die Website für die Kasse braucht — nichts davon ist geheim. */
export interface PaddleKasse {
  clientToken: string
  sandbox: boolean
  preise: PaddlePreise
}

/** Die öffentliche Einrichtung aus der Umgebung, `null`, solange etwas fehlt. */
export function ladeKasse(umgebung: Record<string, string | undefined> = process.env): PaddleKasse | null {
  const clientToken = umgebung.PADDLE_CLIENT_TOKEN?.trim()
  const lizenz = umgebung.PADDLE_PREIS?.trim()
  if (!clientToken || !lizenz) return null
  const preise: PaddlePreise = { lizenz }
  const basis = umgebung.PADDLE_PREIS_BASIS?.trim()
  const pro = umgebung.PADDLE_PREIS_PRO?.trim()
  if (basis) preise.basis = basis
  if (pro) preise.pro = pro
  return { clientToken, sandbox: umgebung.PADDLE_UMGEBUNG?.trim() === 'sandbox', preise }
}

/**
 * Prüft die Unterschrift eines Webhooks (`Paddle-Signature: ts=…;h1=…`):
 * HMAC-SHA256 über `ts:Rohtext` mit dem Geheimnis des Webhooks. Älter als
 * `toleranzS` Sekunden gilt als Wiederholung und wird abgewiesen.
 */
export function pruefeSignatur(kopf: string | null, roh: string, geheimnis: string, jetzt: number = Date.now(), toleranzS = 300): boolean {
  if (!kopf || !geheimnis) return false
  const teile = kopf.split(';').map((t) => t.trim().split('=') as [string, string | undefined])
  const ts = teile.find(([k]) => k === 'ts')?.[1]
  const h1 = teile.filter(([k, w]) => k === 'h1' && w).map(([, w]) => w!)
  if (!ts || !/^\d{1,12}$/.test(ts) || h1.length === 0) return false
  if (Math.abs(jetzt / 1000 - Number(ts)) > toleranzS) return false
  const soll = createHmac('sha256', geheimnis).update(`${ts}:${roh}`).digest()
  return h1.some((wert) => {
    if (!/^[0-9a-f]{64}$/i.test(wert)) return false
    const ist = Buffer.from(wert, 'hex')
    return ist.length === soll.length && timingSafeEqual(ist, soll)
  })
}

/** Ein bezahlter Kauf, wie er für die Lizenz zählt. */
export interface Kauf {
  transaktion: string
  /** Abo bei Paddle; daraus wird die Lizenznummer. */
  abo: string
  /** `lizenz` — oder `basis`/`pro`, wenn ein altes Abo zu seinem alten Preis verlängert wurde. */
  tarif: GespeicherterTarif
  /** Letzter gültiger Tag der Lizenz: Ende des bezahlten Zeitraums. */
  bis: string
  /** Tag der Zahlung — fest, damit derselbe Kauf denselben Schlüssel ergibt. */
  ausgestellt: string
  region: string
  kunde: string | null
  firma: string | null
}

const zeichen = (wert: unknown, muster: RegExp): string | null => (typeof wert === 'string' && muster.test(wert) ? wert : null)
const ID = /^[a-z]{2,4}_[0-9a-z]{10,40}$/

/**
 * Liest eine Transaktion von Paddle (Webhook `data` oder API-Antwort).
 * `null`, wenn sie nicht bezahlt ist, zu keinem unserer Preise gehört oder
 * kein Abo hat.
 */
export function leseKauf(roh: unknown, preise: PaddlePreise): Kauf | null {
  if (!roh || typeof roh !== 'object') return null
  const t = roh as Record<string, unknown>
  if (t.status !== 'completed' && t.status !== 'paid') return null
  const transaktion = zeichen(t.id, ID)
  const abo = zeichen(t.subscription_id, ID)
  if (!transaktion || !abo) return null

  const posten = Array.isArray(t.items) ? (t.items as Record<string, unknown>[]) : []
  const preisIds = posten.map((p) => (typeof p?.price_id === 'string' ? p.price_id : (p?.price as { id?: unknown } | undefined)?.id)).filter((id): id is string => typeof id === 'string')
  // Die neue Lizenz geht vor: Bei einem Wechsel stehen alter und neuer Preis in der Transaktion.
  const hat = (id: string | undefined) => !!id && preisIds.includes(id)
  const gewaehlt: GespeicherterTarif | null = hat(preise.lizenz) ? 'lizenz' : hat(preise.pro) ? 'pro' : hat(preise.basis) ? 'basis' : null
  if (!gewaehlt) return null

  const zeitraum = t.billing_period as { ends_at?: unknown } | null | undefined
  const ende = typeof zeitraum?.ends_at === 'string' ? Date.parse(zeitraum.ends_at) : NaN
  const bezahlt = typeof t.billed_at === 'string' ? Date.parse(t.billed_at) : typeof t.created_at === 'string' ? Date.parse(t.created_at) : NaN
  if (Number.isNaN(ende) || Number.isNaN(bezahlt)) return null

  const wunsch = (t.custom_data as { region?: unknown } | null | undefined)?.region
  const region = typeof wunsch === 'string' && bezirk(wunsch)?.verfuegbar ? wunsch : STANDARDPROFIL.region

  return {
    transaktion,
    abo,
    tarif: gewaehlt,
    bis: alsTag(ende),
    ausgestellt: alsTag(bezahlt),
    region,
    kunde: zeichen(t.customer_id, ID),
    firma: zeichen(t.business_id, ID),
  }
}

/** Lizenznummer aus dem Abo: bleibt über Verlängerungen und Tarifwechsel gleich, darüber lässt sich sperren. */
export const lizenznummer = (abo: string): string => `ZL-${abo.replace(/^sub_/, '').toUpperCase()}`.slice(0, 40)

/** Die Lizenz zu einem Kauf. `praxis` ist der Name, wie er im Programm stehen soll. */
export function lizenzAusKauf(kauf: Kauf, praxis: string): Lizenz {
  return {
    nr: lizenznummer(kauf.abo),
    kunde: praxis.trim().slice(0, 120) || 'Praxis',
    bis: kauf.bis,
    merkmale: [...tarif(kauf.tarif).merkmale],
    regionen: [kauf.region],
    ausgestellt: kauf.ausgestellt,
  }
}
