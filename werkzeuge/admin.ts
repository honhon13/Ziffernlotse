/**
 * Werkzeug für den Adminbereich.
 *
 *   npm run admin -- hash
 *       Fragt nach einem Passwort und gibt seinen Hash aus — für
 *       ADMIN_PASSWORT_HASH (ein anderes Startpasswort).
 *
 *   npm run admin -- zuruecksetzen
 *       Passwort vergessen: löscht das gespeicherte Passwort und alle
 *       Sitzungen. Danach gilt wieder das Startpasswort (ADMIN_PASSWORT_HASH
 *       oder das im Code hinterlegte). Braucht DATABASE_URL in der Umgebung,
 *       etwa: DATABASE_URL="postgres://…" npm run admin -- zuruecksetzen
 *       Auf dem Server ist die Datenbank nicht nach außen offen — dort
 *       stattdessen das SQL aus docs/betrieb.md, Abschnitt 2b.
 */

import { createInterface } from 'node:readline/promises'
import { hashePasswort, MINDESTLAENGE } from '../src/lib/admin/passwort'

const [befehl] = process.argv.slice(2)

async function frage(text: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  const antwort = await rl.question(text)
  rl.close()
  return antwort
}

async function main() {
  if (befehl === 'hash') {
    const passwort = await frage('Passwort: ')
    if (passwort.length < MINDESTLAENGE) throw new Error(`Mindestens ${MINDESTLAENGE} Zeichen.`)
    console.log(await hashePasswort(passwort))
  } else if (befehl === 'zuruecksetzen') {
    const url = process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim()
    if (!url) throw new Error('DATABASE_URL fehlt.')
    const { default: postgres } = await import('postgres')
    const sql = postgres(url, { max: 1, prepare: false })
    await sql`DELETE FROM admin_benutzer`
    await sql`DELETE FROM admin_sitzungen`
    await sql`DELETE FROM admin_versuche`
    await sql`INSERT INTO protokoll (wer, aktion) VALUES ('werkzeug', 'Passwort zurückgesetzt')`
    await sql.end()
    console.log('Zurückgesetzt. Es gilt wieder das Startpasswort.')
  } else {
    throw new Error('Befehle: hash | zuruecksetzen — siehe den Kopf von werkzeuge/admin.ts')
  }
}

main().catch((fehler) => {
  console.error(fehler instanceof Error ? fehler.message : fehler)
  process.exit(1)
})
