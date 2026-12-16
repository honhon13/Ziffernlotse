import 'server-only'
import { createPrivateKey, type KeyObject } from 'node:crypto'
import { createTransport, type Transporter } from 'nodemailer'
import { pruefeSchluessel, stelleAus, type Lizenz } from '@kern/produkt/lizenz'
import { oeffentlicheSchluessel } from '@/lib/oeffentlich'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { tarif } from '@kern/produkt/tarife'
import { anbieter } from '@/lib/anbieter'
import { ladeKasse, leseKauf, lizenzAusKauf, type Kauf } from '@/lib/paddle'

/**
 * Lizenzen aus Käufen bei Paddle ausstellen und zustellen.
 *
 * Umgebung (auf dem Server in prod.env bzw. staging.env, docs/betrieb.md):
 *   PADDLE_API_KEY         API-Schlüssel von Paddle (Lesen: Transaktionen, Kunden, Firmen)
 *   PADDLE_WEBHOOK_SECRET  Geheimnis des Webhooks (Paddle → Developer tools → Notifications)
 *   LIZENZ_PRIVAT          der private Lizenzschlüssel (Inhalt der PEM-Datei aus
 *                          `npm run lizenz -- schluesselpaar`; Zeilenumbrüche als \n erlaubt)
 *   SMTP_HOST, SMTP_PORT   der eigene Mailserver für den Versand (Port 587 mit STARTTLS oder 465 mit TLS; Vorgabe 587)
 *   SMTP_BENUTZER          Anmeldung am Mailserver
 *   SMTP_PASSWORT
 *   LIZENZ_ABSENDER        Absender, z. B. „Ziffernlotse <lizenz@ziffernlotse.de>" — ein Postfach, für das
 *                          SMTP_BENUTZER senden darf
 */

const API = (sandbox: boolean) => (sandbox ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com')

export interface Ausstellung {
  lizenz: Lizenz
  schluessel: string
  email: string | null
  /** Der Kauf, aus dem die Lizenz stammt — `null` bei Lizenzen von Hand. */
  kauf?: Kauf | null
}

/**
 * LIZENZ_PRIVAT in Form bringen: der Inhalt der PEM-Datei, mehrzeilig oder
 * mit \n in einer Zeile. Was beim Einfügen verrutscht, wird geduldet:
 * Anführungszeichen außen herum, Leerzeichen statt Zeilenumbrüchen, oder nur
 * der Base64-Teil ohne BEGIN/END-Zeilen.
 */
export function lesePem(roh: string | undefined): string | null {
  const text = roh?.trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n').replace(/\r/g, '').trim()
  if (!text) return null
  const huelle = /-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/.exec(text)
  const art = huelle ? huelle[1] : 'PRIVATE KEY'
  const kern = (huelle ? huelle[2] : text).replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/=]+$/.test(kern)) return text
  return `-----BEGIN ${art}-----\n${kern.match(/.{1,64}/g)!.join('\n')}\n-----END ${art}-----\n`
}

let privat: KeyObject | null | undefined
let unlesbar = false
function privaterSchluessel(): KeyObject | null {
  if (privat !== undefined) return privat
  const pem = lesePem(process.env.LIZENZ_PRIVAT)
  unlesbar = false
  try {
    privat = pem ? createPrivateKey(pem) : null
  } catch {
    console.error('[lizenz] LIZENZ_PRIVAT ist kein lesbarer privater Schlüssel.')
    privat = null
    unlesbar = true
  }
  return privat
}

/** Ist alles für den automatischen Verkauf eingerichtet? */
export function verkaufEingerichtet(): boolean {
  return ladeKasse() !== null && !!process.env.PADDLE_API_KEY?.trim() && privaterSchluessel() !== null
}

interface PaddleSeite<T> {
  data: T
  meta?: { pagination?: { next?: string; has_more?: boolean } }
}

async function paddleRoh<T>(pfad: string): Promise<PaddleSeite<T> | null> {
  const kasse = ladeKasse()
  const schluessel = process.env.PADDLE_API_KEY?.trim()
  if (!kasse || !schluessel) return null
  const antwort = await fetch(`${API(kasse.sandbox)}${pfad}`, { headers: { Authorization: `Bearer ${schluessel}` }, cache: 'no-store', signal: AbortSignal.timeout(10_000) })
  if (antwort.status === 404) return null
  if (!antwort.ok) throw new Error(`Paddle antwortet mit ${antwort.status}`)
  return (await antwort.json()) as PaddleSeite<T>
}

async function paddle<T>(pfad: string): Promise<T | null> {
  return (await paddleRoh<T>(pfad))?.data ?? null
}

/** Eine Liste bei Paddle, Seite für Seite, höchstens `max` Einträge. */
export async function paddleListe<T>(pfad: string, max = 500): Promise<T[]> {
  const kasse = ladeKasse()
  const alle: T[] = []
  let weiter: string | null = pfad
  while (weiter && alle.length < max) {
    const seite: PaddleSeite<T[]> | null = await paddleRoh<T[]>(weiter)
    if (!seite) break
    alle.push(...seite.data)
    const naechste: string | null = seite.meta?.pagination?.has_more ? (seite.meta.pagination.next ?? null) : null
    weiter = naechste && kasse ? naechste.replace(API(kasse.sandbox), '') : null
  }
  return alle.slice(0, max)
}

/** Unterschreibt eine Lizenz mit LIZENZ_PRIVAT. `null`, wenn der Schlüssel fehlt; wirft, wenn er nicht zum Programm passt. */
export function signiere(lizenz: Lizenz): string | null {
  const schluessel = privaterSchluessel()
  if (!schluessel) return null
  const text = stelleAus(lizenz, schluessel)
  if (!pruefeSchluessel(text, oeffentlicheSchluessel())) throw new Error('LIZENZ_PRIVAT passt zu keinem öffentlichen Schlüssel in kern/produkt/lizenzschluessel.ts (oder, auf Staging, in LIZENZ_OEFFENTLICH_ZUSATZ).')
  return text
}

/** Ist LIZENZ_PRIVAT gesetzt und passt zum Programm? */
export function schluesselStand(): 'fehlt' | 'unlesbar' | 'passt' | 'passt-nicht' {
  if (!privaterSchluessel()) return unlesbar ? 'unlesbar' : 'fehlt'
  try {
    signiere({ nr: 'ZL-PROBE', kunde: 'Probe', bis: '2000-01-01', merkmale: [], regionen: [], ausgestellt: '2000-01-01' })
    return 'passt'
  } catch {
    return 'passt-nicht'
  }
}

export const ladeTransaktion = (id: string) => (/^txn_[0-9a-z]{10,40}$/.test(id) ? paddle<unknown>(`/transactions/${id}`) : Promise.resolve(null))

/**
 * Stellt die Lizenz zu einer bezahlten Transaktion aus. `null`, wenn die
 * Transaktion (noch) keine Lizenz ergibt. Wirft, wenn die Einrichtung fehlt.
 */
export async function stelleKaufAus(transaktion: unknown): Promise<Ausstellung | null> {
  const kasse = ladeKasse()
  const schluessel = privaterSchluessel()
  if (!kasse || !schluessel) throw new Error('Der Verkauf ist nicht eingerichtet (PADDLE_*, LIZENZ_PRIVAT).')
  const kauf = leseKauf(transaktion, kasse.preise)
  if (!kauf) return null
  const { praxis, email } = await kundenangaben(kauf)
  const lizenz = lizenzAusKauf(kauf, praxis)
  const text = stelleAus(lizenz, schluessel)
  // Passt der private Schlüssel nicht zu den öffentlichen im Programm, würde keine Praxis den Schlüssel annehmen.
  if (!pruefeSchluessel(text, oeffentlicheSchluessel())) throw new Error('LIZENZ_PRIVAT passt zu keinem öffentlichen Schlüssel in kern/produkt/lizenzschluessel.ts (oder, auf Staging, in LIZENZ_OEFFENTLICH_ZUSATZ).')
  return { lizenz, schluessel: text, email, kauf }
}

/** Name der Praxis (Firma bei Paddle, sonst Name, sonst E-Mail) und E-Mail-Adresse. */
export async function kundenangaben(kauf: Kauf): Promise<{ praxis: string; email: string | null }> {
  const kunde = kauf.kunde ? await paddle<{ name?: string | null; email?: string }>(`/customers/${kauf.kunde}`) : null
  const firma = kauf.kunde && kauf.firma ? await paddle<{ name?: string }>(`/customers/${kauf.kunde}/businesses/${kauf.firma}`) : null
  const email = typeof kunde?.email === 'string' ? kunde.email : null
  return { praxis: firma?.name?.trim() || kunde?.name?.trim() || email || 'Praxis', email }
}

const TT_MM_JJJJ = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}`

/**
 * Bestätigt einen Kauf oder eine Verlängerung per E-Mail — ohne Schlüssel: Das Programm holt die Lizenz
 * mit den Zugangsdaten selbst. `false`, wenn kein Versand eingerichtet ist oder er scheitert.
 */
export async function sendeKaufbestaetigung(a: Ausstellung): Promise<boolean> {
  if (!a.email) return false
  const kontakt = anbieter().email
  const text = [
    'Guten Tag,',
    '',
    `vielen Dank für Ihre Lizenz für ${PRODUKTNAME}.`,
    '',
    `Praxis: ${a.lizenz.kunde}`,
    `Lizenznummer: ${a.lizenz.nr}`,
    `Gültig bis: ${TT_MM_JJJJ(a.lizenz.bis)}`,
    '',
    `Sie müssen nichts eintragen: Melden Sie sich in ${PRODUKTNAME} wie gewohnt mit Ihrer E-Mail-Adresse und Ihrem Passwort an — das Programm übernimmt die Lizenz beim nächsten Öffnen von selbst.`,
    '',
    'Die Rechnung kommt gesondert von Paddle, unserem Zahlungsanbieter.',
    ...(kontakt ? ['', `Fragen? Schreiben Sie an ${kontakt}.`] : []),
  ].join('\n')
  return sendeEmail(a.email, `Ihre Lizenz für ${PRODUKTNAME}`, text)
}

/** Der Mailserver aus der Umgebung — `null`, solange SMTP_HOST, SMTP_BENUTZER, SMTP_PASSWORT oder LIZENZ_ABSENDER fehlt. */
function mailserver() {
  const host = process.env.SMTP_HOST?.trim()
  const benutzer = process.env.SMTP_BENUTZER?.trim()
  const passwort = process.env.SMTP_PASSWORT
  const absender = process.env.LIZENZ_ABSENDER?.trim()
  if (!host || !benutzer || !passwort || !absender) return null
  const port = Number(process.env.SMTP_PORT?.trim() || 587)
  return { host, port, benutzer, passwort, absender }
}

let transport: { schluessel: string; t: Transporter } | null = null

/** Eine E-Mail über den eigenen Mailserver (SMTP). `false`, wenn kein Versand eingerichtet ist oder er scheitert. */
export async function sendeEmail(an: string, betreff: string, text: string): Promise<boolean> {
  const m = mailserver()
  if (!m) return false
  const schluessel = `${m.host}:${m.port}:${m.benutzer}`
  if (transport?.schluessel !== schluessel) {
    transport = {
      schluessel,
      t: createTransport({
        host: m.host,
        port: m.port,
        // 465: TLS von Anfang an. Sonst (587, 25) STARTTLS — und zwar Pflicht, nie im Klartext.
        secure: m.port === 465,
        requireTLS: m.port !== 465,
        auth: { user: m.benutzer, pass: m.passwort },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      }),
    }
  }
  const kontakt = anbieter().email
  try {
    await transport.t.sendMail({ from: m.absender, to: an, subject: betreff, text, ...(kontakt ? { replyTo: kontakt } : {}) })
    return true
  } catch (fehler) {
    // Nur die Art des Fehlers protokollieren — keine Adressen, keine Zugangsdaten.
    const code = (fehler as { code?: string; responseCode?: number })
    console.error(`[post] E-Mail-Versand gescheitert (${code.code ?? 'unbekannt'}${code.responseCode ? ` ${code.responseCode}` : ''}).`)
    return false
  }
}

/** Ist der E-Mail-Versand eingerichtet? */
export const emailEingerichtet = () => mailserver() !== null

/** Die Zugangsdaten des Kundenkontos an die Praxis. */
export function sendeZugangsdaten(an: string, praxis: string, startpasswort: string): Promise<boolean> {
  const kontakt = anbieter().email
  const text = [
    'Guten Tag,',
    '',
    `für ${praxis} ist ein Zugang zu ${PRODUKTNAME} eingerichtet. So melden Sie sich an:`,
    '',
    `1. ${PRODUKTNAME} öffnen. Beim Start erscheint die Willkommensmaske.`,
    `2. E-Mail-Adresse: ${an}`,
    `3. Startpasswort: ${startpasswort}`,
    '4. Danach legen Sie Ihr eigenes Passwort fest (mindestens 12 Zeichen).',
    '',
    `Die Lizenz holt sich ${PRODUKTNAME} danach selbst — auch jede Verlängerung. Bei jedem Öffnen fragt das Programm nach Ihrem Passwort; ohne Internet funktioniert das ebenfalls.`,
    '',
    'Passwort vergessen? In der Anmeldung auf „Passwort vergessen“ klicken; Sie bekommen dann einen Code per E-Mail.',
    ...(kontakt ? ['', `Fragen? Schreiben Sie an ${kontakt}.`] : []),
  ].join('\n')
  return sendeEmail(an, `Ihr Zugang zu ${PRODUKTNAME}`, text)
}

/** Der Code für „Passwort vergessen“. */
export function sendeCode(an: string, code: string): Promise<boolean> {
  const text = [
    'Guten Tag,',
    '',
    `Sie haben für ${PRODUKTNAME} ein neues Passwort angefordert. Ihr Code:`,
    '',
    `    ${code}`,
    '',
    'Geben Sie ihn im Programm ein und legen Sie ein neues Passwort fest. Der Code gilt 30 Minuten.',
    '',
    'Haben Sie nichts angefordert? Dann ignorieren Sie diese E-Mail; Ihr Passwort bleibt, wie es ist.',
  ].join('\n')
  return sendeEmail(an, `Ihr Code für ${PRODUKTNAME}`, text)
}
