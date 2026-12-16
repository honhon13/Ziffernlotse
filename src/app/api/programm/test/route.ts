import { darfAnfragen } from '@kern/ziffernvorschlag/begrenzung'
import { datenbankEingerichtet } from '@/lib/admin/db'
import { leseTestanmeldung, loescheAlteTests, meldeTestAn } from '@/lib/admin/erfassung'
import { richteTestzugangEin } from '@/lib/admin/konten'
import { protokolliere } from '@/lib/admin/zugang'
import { sendeZugangsdaten } from '@/lib/lizenzdienst'
import { weiterleiten } from '@/lib/weiterleitung'

/**
 * Das Formular „Testversion laden" auf der Website: Praxis, E-Mail,
 * KV-Bezirk, Name und LANR der Ärztin oder des Arztes eintragen (ein Login, ein Arzt). Die Praxis bekommt ein Testkonto (Startpasswort, eine
 * Testlizenz über TESTTAGE Tage) — ohne Anmeldung startet das Programm nicht.
 * Die Zugangsdaten gehen per E-Mail hinaus und stehen auf der Seite
 * `/testversion`, die den Download startet. Das Startpasswort steht dort nur
 * im Fragment der Adresse (nach „#“): Es geht an keinen Server und keine Logs.
 *
 * Ohne Datenbank oder bei einem Fehler dort geht der Download trotzdem durch
 * — niemand soll am Laden scheitern. Ein verstecktes Feld („webseite") fängt
 * einfache Bots ab; je Absender höchstens 20 Anmeldungen in 10 Minuten.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const zurueck = (fehler: string) => weiterleiten(`/?testfehler=${encodeURIComponent(fehler)}#laden`)

export async function POST(anfrage: Request): Promise<Response> {
  let f: FormData
  try {
    f = await anfrage.formData()
  } catch {
    return zurueck('Das Formular ließ sich nicht lesen.')
  }
  const angaben = leseTestanmeldung(f)
  if (typeof angaben === 'string') return zurueck(angaben)
  // Relativ: Hinter dem Proxy kennt der Dienst seine öffentliche Adresse nicht (src/lib/weiterleitung.ts).
  let ziel = `/api/programm/laden/${angaben.plattform}?art=einrichtung`

  const absender = anfrage.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unbekannt'
  const bot = String(f.get('webseite') ?? '') !== ''
  if (!bot && darfAnfragen(`test:${absender}`) && datenbankEingerichtet()) {
    try {
      const kundeId = await meldeTestAn(angaben)
      if (Math.random() < 0.05) await loescheAlteTests()
      const zugang = await richteTestzugangEin(kundeId, angaben.email, angaben.region, { name: angaben.name, lanr: angaben.lanr })
      ziel = `/testversion?plattform=${angaben.plattform}`
      if (zugang) {
        const versandt = await sendeZugangsdaten(zugang.email, angaben.praxis, zugang.passwort)
        await protokolliere('website', 'Testkonto angelegt', `kunde:${kundeId}`, versandt ? 'Zugangsdaten versandt' : 'Versand gescheitert')
        ziel += `#${Buffer.from(JSON.stringify({ e: zugang.email, p: zugang.passwort }), 'utf8').toString('base64url')}`
      } else ziel += '&vorhanden=1'
    } catch (fehler) {
      console.error(`[test] Anmeldung nicht gespeichert: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    }
  }
  return weiterleiten(ziel)
}
