import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { zeile, zeilen } from './db'
import { leseAdminAdressen } from './adressen'
import { ADMIN_KEKS } from './keks'
import { hashePasswort, passwortMangel, pruefePasswort } from './passwort'

/**
 * Anmeldung am Adminbereich.
 *
 *   ADMIN_EMAIL           Wer sich anmelden darf: eine oder mehrere Adressen,
 *                         durch Komma getrennt. Ohne diese Variable bleibt der
 *                         Adminbereich zu. Wer aus der Liste fällt, ist sofort
 *                         draußen — auch mit laufender Sitzung.
 *   ADMIN_PASSWORT_HASH   Optional: Hash eines anderen Startpassworts
 *                         (`npm run admin -- hash`). Standard: START_HASH.
 *
 * Jeder Admin meldet sich beim ersten Mal mit dem Startpasswort an; dabei wird
 * der Hash für ihn in die Datenbank übernommen. Ab dann gilt sein eigenes
 * Passwort, das er unter Einstellungen ändert. Solange ein Admin das nicht
 * getan hat, kann sich jeder mit dem Startpasswort als er anmelden — darum
 * zeigen die Einstellungen, wer es noch hat. Passwort vergessen:
 * `npm run admin -- zuruecksetzen [adresse]` — dann gilt für ihn (ohne Adresse:
 * für alle) wieder das Startpasswort.
 *
 * Sitzungen: ein Zufallswert im Cookie (httpOnly, Secure, SameSite=Strict),
 * in der Datenbank nur sein SHA-256. Gültig 14 Tage, verfällt nach 3 Tagen
 * ohne Nutzung. Nach 5 Fehlversuchen in 15 Minuten (je Adresse oder je
 * IP-Adresse) ist die Anmeldung 15 Minuten gesperrt.
 */

/** Hash des Startpassworts. Das Passwort selbst steht nirgends im Repository. */
const START_HASH = 'scrypt$65536$8$1$jeGNynsRwI05uuHyERSPGw$iSMBzlAmWlr-mFSk1DA2gE4AnMiGGYNWnPR6lox79G0'

const LAUFZEIT_MS = 14 * 24 * 60 * 60 * 1000
const LEERLAUF_MS = 3 * 24 * 60 * 60 * 1000
const SPERRE_MS = 15 * 60 * 1000
const VERSUCHE = 5
const ATTRAPPE = 'scrypt$65536$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

/** Die Adressen, die sich anmelden dürfen — leer, solange ADMIN_EMAIL fehlt. */
export const adminAdressen = (): string[] => leseAdminAdressen(process.env.ADMIN_EMAIL)
const istAdmin = (email: string) => adminAdressen().includes(email)
const startHash = () => process.env.ADMIN_PASSWORT_HASH?.trim() || START_HASH

const sha = (wert: string) => createHash('sha256').update(wert).digest('hex')

async function absender(): Promise<{ ip: string; geraet: string }> {
  const h = await headers()
  return { ip: h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unbekannt', geraet: (h.get('user-agent') ?? '').slice(0, 160) }
}

async function gespeicherterHash(email: string): Promise<string | null> {
  if (!istAdmin(email)) return null
  const z = await zeile<{ passwort: string }>('SELECT passwort FROM admin_benutzer WHERE email = $1', [email])
  return z ? z.passwort : startHash()
}

export type Anmeldung = { ok: true } | { ok: false; fehler: string }

export async function meldeAn(emailRoh: string, passwort: string): Promise<Anmeldung> {
  const email = emailRoh.trim().toLowerCase().slice(0, 200)
  const { ip, geraet } = await absender()
  const merkmale = [`mail:${email}`, `ip:${ip}`]
  const [{ anzahl }] = await zeilen<{ anzahl: number }>(
    `SELECT count(*)::int AS anzahl FROM admin_versuche WHERE (merkmal = $1 OR merkmal = $2) AND zeit > now() - interval '15 minutes'`,
    merkmale
  )
  if (anzahl >= VERSUCHE) return { ok: false, fehler: `Zu viele Fehlversuche. Bitte in ${SPERRE_MS / 60_000} Minuten erneut versuchen.` }

  const hash = await gespeicherterHash(email)
  // Auch ohne bekannte Adresse rechnen — sonst verrät die Antwortzeit, welche Adressen es gibt.
  const passt = await pruefePasswort(passwort.slice(0, 200), hash ?? ATTRAPPE)
  if (!hash || !passt) {
    for (const m of merkmale) await zeilen('INSERT INTO admin_versuche (merkmal) VALUES ($1)', [m])
    await protokolliere('system', 'Anmeldung fehlgeschlagen', '', `IP ${ip}`)
    return { ok: false, fehler: 'E-Mail-Adresse oder Passwort stimmen nicht.' }
  }

  await zeilen('INSERT INTO admin_benutzer (email, passwort) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING', [email, hash])
  await zeilen(`DELETE FROM admin_versuche WHERE merkmal = $1 OR zeit < now() - interval '1 day'`, [`mail:${email}`])
  await zeilen('DELETE FROM admin_sitzungen WHERE ablauf < now()')
  const token = randomBytes(32).toString('base64url')
  const ablauf = new Date(Date.now() + LAUFZEIT_MS)
  await zeilen('INSERT INTO admin_sitzungen (token_hash, email, ablauf, geraet) VALUES ($1, $2, $3, $4)', [sha(token), email, ablauf, geraet])
  ;(await cookies()).set(ADMIN_KEKS, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', expires: ablauf })
  await protokolliere(email, 'Angemeldet', '', geraet)
  return { ok: true }
}

export interface Admin {
  email: string
  sitzung: string
}

/** Die angemeldete Person oder `null`. */
export async function angemeldet(): Promise<Admin | null> {
  const token = (await cookies()).get(ADMIN_KEKS)?.value
  if (!token || token.length > 100) return null
  const s = await zeile<{ email: string; zuletzt: Date }>('SELECT email, zuletzt FROM admin_sitzungen WHERE token_hash = $1 AND ablauf > now()', [sha(token)])
  if (!s || !istAdmin(s.email)) return null
  const ruhe = Date.now() - new Date(s.zuletzt).getTime()
  if (ruhe > LEERLAUF_MS) {
    await zeilen('DELETE FROM admin_sitzungen WHERE token_hash = $1', [sha(token)])
    return null
  }
  if (ruhe > 5 * 60 * 1000) await zeilen('UPDATE admin_sitzungen SET zuletzt = now() WHERE token_hash = $1', [sha(token)])
  return { email: s.email, sitzung: sha(token) }
}

/** Für jede Seite und jede Aktion des Adminbereichs: ohne Anmeldung zur Anmeldung. */
export async function brauchtAdmin(): Promise<Admin> {
  const admin = await angemeldet()
  if (!admin) redirect('/admin/anmelden')
  return admin
}

export async function meldeAb(): Promise<void> {
  const speicher = await cookies()
  const token = speicher.get(ADMIN_KEKS)?.value
  if (token) await zeilen('DELETE FROM admin_sitzungen WHERE token_hash = $1', [sha(token)])
  speicher.delete(ADMIN_KEKS)
}

export async function aenderePasswort(admin: Admin, alt: string, neu: string, wiederholt: string): Promise<string | null> {
  const hash = await gespeicherterHash(admin.email)
  if (!hash || !(await pruefePasswort(alt, hash))) return 'Das bisherige Passwort stimmt nicht.'
  const mangel = passwortMangel(neu, wiederholt, admin.email)
  if (mangel) return mangel
  if (await pruefePasswort(neu, hash)) return 'Das neue Passwort muss sich vom bisherigen unterscheiden.'
  await zeilen(
    'INSERT INTO admin_benutzer (email, passwort, geaendert) VALUES ($1, $2, now()) ON CONFLICT (email) DO UPDATE SET passwort = EXCLUDED.passwort, geaendert = now()',
    [admin.email, await hashePasswort(neu)]
  )
  // Alle anderen Sitzungen beenden — wer das alte Passwort kannte, ist draußen.
  await zeilen('DELETE FROM admin_sitzungen WHERE email = $1 AND token_hash <> $2', [admin.email, admin.sitzung])
  await protokolliere(admin.email, 'Passwort geändert')
  return null
}

export async function beendeAndereSitzungen(admin: Admin): Promise<number> {
  const weg = await zeilen('DELETE FROM admin_sitzungen WHERE email = $1 AND token_hash <> $2 RETURNING 1', [admin.email, admin.sitzung])
  await protokolliere(admin.email, 'Andere Sitzungen beendet', '', `${weg.length}`)
  return weg.length
}

export async function sitzungen(admin: Admin) {
  return zeilen<{ token_hash: string; angelegt: Date; zuletzt: Date; geraet: string }>(
    'SELECT token_hash, angelegt, zuletzt, geraet FROM admin_sitzungen WHERE email = $1 AND ablauf > now() ORDER BY zuletzt DESC',
    [admin.email]
  )
}

/** Wann das Passwort zuletzt geändert wurde; `null`, solange das Startpasswort gilt. */
export async function passwortGeaendertAm(email: string): Promise<Date | null> {
  const z = await zeile<{ geaendert: Date; passwort: string }>('SELECT geaendert, passwort FROM admin_benutzer WHERE email = $1', [email])
  return z && z.passwort !== startHash() ? z.geaendert : null
}

/** Alle Admins aus ADMIN_EMAIL mit dem Stand ihres Passworts — für die Einstellungen. */
export async function adminUebersicht(): Promise<{ email: string; stand: 'eigenes' | 'start' | 'nie'; geaendert: Date | null }[]> {
  const adressen = adminAdressen()
  if (adressen.length === 0) return []
  // Die Tabelle hat nur eine Handvoll Zeilen — gefiltert wird hier, nicht in SQL.
  const gespeichert = await zeilen<{ email: string; passwort: string; geaendert: Date }>('SELECT email, passwort, geaendert FROM admin_benutzer')
  return adressen.map((email) => {
    const z = gespeichert.find((g) => g.email === email)
    if (!z) return { email, stand: 'nie' as const, geaendert: null }
    return z.passwort === startHash() ? { email, stand: 'start' as const, geaendert: null } : { email, stand: 'eigenes' as const, geaendert: z.geaendert }
  })
}

/** Ein Eintrag im Protokoll. Scheitert nie laut. */
export async function protokolliere(wer: string, aktion: string, ziel = '', details = ''): Promise<void> {
  try {
    await zeilen('INSERT INTO protokoll (wer, aktion, ziel, details) VALUES ($1, $2, $3, $4)', [wer, aktion, ziel.slice(0, 200), details.slice(0, 1000)])
  } catch (fehler) {
    console.error(`[admin] Protokoll: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
  }
}
