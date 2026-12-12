/**
 * Werkzeug für den Adminbereich.
 *
 *   npm run admin -- hash
 *       Fragt nach einem Passwort und gibt seinen Hash aus — für
 *       ADMIN_PASSWORT_HASH (ein anderes Startpasswort).
 *
 *   npm run admin -- zuruecksetzen [adresse]
 *       Passwort vergessen: löscht das gespeicherte Passwort und die
 *       Sitzungen eines Admins (ohne Adresse: aller Admins). Danach gilt für
 *       ihn wieder das Startpasswort (ADMIN_PASSWORT_HASH oder das im Code
 *       hinterlegte). Braucht DATABASE_URL in der Umgebung,
 *       etwa: DATABASE_URL="postgres://…" npm run admin -- zuruecksetzen
 *       Auf dem Server ist die Datenbank nicht nach außen offen — dort
 *       stattdessen das SQL aus docs/betrieb.md, Abschnitt 2b.
 */

import { createInterface } from 'node:readline/promises'
import { hashePasswort, MINDESTLAENGE } from '../src/lib/admin/passwort'

const [befehl, adresseRoh] = process.argv.slice(2)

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
    const adresse = adresseRoh?.trim().toLowerCase()
    if (adresse) {
      const weg = await sql`DELETE FROM admin_benutzer WHERE email = ${adresse} RETURNING 1`
      await sql`DELETE FROM admin_sitzungen WHERE email = ${adresse}`
      await sql`DELETE FROM admin_versuche WHERE merkmal = ${'mail:' + adresse}`
      await sql`INSERT INTO protokoll (wer, aktion, ziel) VALUES ('werkzeug', 'Passwort zurückgesetzt', ${adresse})`
      console.log(weg.length ? `Zurückgesetzt: Für ${adresse} gilt wieder das Startpasswort.` : `Für ${adresse} war kein Passwort gespeichert — es galt schon das Startpasswort.`)
    } else {
      await sql`DELETE FROM admin_benutzer`
      await sql`DELETE FROM admin_sitzungen`
      await sql`DELETE FROM admin_versuche`
      await sql`INSERT INTO protokoll (wer, aktion) VALUES ('werkzeug', 'Passwort zurückgesetzt')`
      console.log('Zurückgesetzt. Für alle Admins gilt wieder das Startpasswort.')
    }
    await sql.end()
  } else {
    throw new Error('Befehle: hash | zuruecksetzen — siehe den Kopf von werkzeuge/admin.ts')
  }
}

main().catch((fehler) => {
  console.error(fehler instanceof Error ? fehler.message : fehler)
  process.exit(1)
})
