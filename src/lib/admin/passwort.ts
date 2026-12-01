import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

/**
 * Passwörter des Adminbereichs — scrypt, nie im Klartext.
 *
 *   scrypt$<N>$<r>$<p>$<Salz base64url>$<Hash base64url>
 *
 * Diese Datei rechnet nur; sie liest weder Umgebung noch Datenbank.
 */

const N = 2 ** 16
const R = 8
const P = 1
const LAENGE = 32
/** Mindestlänge eines neuen Passworts. */
export const MINDESTLAENGE = 12

function rechne(passwort: string, salz: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  const optionen: ScryptOptions = { N: n, r, p, maxmem: 256 * n * r + 16 * 1024 * 1024 }
  return new Promise((fertig, fehler) => scrypt(passwort.normalize('NFKC'), salz, LAENGE, optionen, (f, wert) => (f ? fehler(f) : fertig(wert))))
}

export async function hashePasswort(passwort: string): Promise<string> {
  const salz = randomBytes(16)
  const hash = await rechne(passwort, salz, N, R, P)
  return ['scrypt', N, R, P, salz.toString('base64url'), hash.toString('base64url')].join('$')
}

/** Passt das Passwort zum gespeicherten Hash? Ein unlesbarer Hash passt zu nichts. */
export async function pruefePasswort(passwort: string, gespeichert: string): Promise<boolean> {
  const [art, n, r, p, salz, hash] = gespeichert.split('$')
  if (art !== 'scrypt' || !salz || !hash) return false
  const zahlen = [n, r, p].map(Number)
  if (zahlen.some((z) => !Number.isInteger(z) || z < 1) || zahlen[0] > 2 ** 20) return false
  const soll = Buffer.from(hash, 'base64url')
  if (soll.length !== LAENGE) return false
  const ist = await rechne(passwort, Buffer.from(salz, 'base64url'), zahlen[0], zahlen[1], zahlen[2])
  return timingSafeEqual(ist, soll)
}

/** Warum ein neues Passwort nicht taugt, oder `null`. */
export function passwortMangel(neu: string, wiederholt: string, email: string): string | null {
  if (neu !== wiederholt) return 'Die beiden neuen Passwörter stimmen nicht überein.'
  if (neu.length < MINDESTLAENGE) return `Das neue Passwort braucht mindestens ${MINDESTLAENGE} Zeichen.`
  if (neu.length > 200) return 'Das neue Passwort ist zu lang.'
  const name = email.split('@')[0].toLowerCase()
  if (name.length >= 4 && neu.toLowerCase().includes(name)) return 'Das Passwort darf die E-Mail-Adresse nicht enthalten.'
  if (new Set(neu).size < 5) return 'Das Passwort ist zu gleichförmig.'
  return null
}

/** Ein zufälliges Passwort zum Aushändigen: gut lesbar, ohne 0/O/1/l. */
export function zufallsPasswort(laenge = 20): string {
  const zeichen = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const roh = randomBytes(laenge * 2)
  let aus = ''
  for (const b of roh) {
    if (b < 256 - (256 % zeichen.length)) aus += zeichen[b % zeichen.length]
    if (aus.length === laenge) break
  }
  return aus.match(/.{1,5}/g)!.join('-')
}
