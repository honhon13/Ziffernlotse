import { NextResponse } from 'next/server'
import { REGIONEN } from '@kern/produkt/regionen'
import { darfAnfragen } from '@kern/ziffernvorschlag/begrenzung'
import { datenbankEingerichtet } from '@/lib/admin/db'
import { entsperreGeraet, erzeugeCode, meldeGeraetAb, meldeKontoAn, pruefeGeraet, setzeArztVomProgramm, setzeMitCode, type Antwort } from '@/lib/admin/konten'
import { protokolliere } from '@/lib/admin/zugang'
import { sendeCode, signiere } from '@/lib/lizenzdienst'

/**
 * Das Kundenkonto im Programm (`src/lib/admin/konten.ts`).
 *
 * Eine Adresse, mehrere Aktionen (POST, JSON):
 *   anmelden       { email, passwort, neu?, region, geraet }   → { token, schluessel, email, kunde }
 *   entsperren     Bearer <Geräteausweis>, { passwort, neu?, region } → { schluessel, email }
 *                  (bei jedem Öffnen des Programms; 401 mit falsch: true = nur das Passwort falsch)
 *   pruefen        Bearer <Geräteausweis>, { region }          → { schluessel, email }
 *   code           { email }                                   → immer { ok: true }
 *   zuruecksetzen  { email, code, neu, region, geraet }        → { token, schluessel, email }
 *   abmelden       Bearer <Geräteausweis>                      → { ok: true }
 *   arzt           Bearer <Geräteausweis>, { name, lanr, umfang } → { ok: true, arzt }
 *                  (Einstellungen des Programms: Arzt selbst eintragen oder berichtigen; 409 = LANR gehört einem anderen Konto)
 *
 * Fehler: { fehler, mussAendern? } mit 401 (stimmt nicht / Ausweis ungültig),
 * 403 (Zugang beendet), 409 (Startpasswort ändern), 422, 429, 503.
 * `hilfe` (bei anmelden, entsperren, zuruecksetzen): die Wiederherstellungshilfe für die Verschlüsselung im
 * Programm — ein Zufallswert je Konto, mit dem die Daten nach „Passwort vergessen“ lesbar bleiben.
 * `arzt` (bei jeder erfolgreichen Antwort): { name, lanr, umfang } des Arztes, dem das Konto gehört —
 * oder null, solange keiner eingetragen ist (Testformular, Programm oder Admin). Ein Login, ein Arzt.
 * Keine Patientendaten — nur, was oben steht.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const KEIN_CACHE = { 'Cache-Control': 'no-store' }
const text = (wert: unknown, max: number) => (typeof wert === 'string' ? wert.slice(0, max) : '')

function antworte(a: Antwort): Response {
  if (a.ok) return NextResponse.json({ ok: true, ...(a.token ? { token: a.token } : {}), schluessel: a.schluessel, email: a.email, kunde: a.kunde, arzt: a.arzt, ...(a.hilfe ? { hilfe: a.hilfe } : {}) }, { headers: KEIN_CACHE })
  return NextResponse.json({ fehler: a.fehler, ...(a.mussAendern ? { mussAendern: true } : {}), ...(a.falsch ? { falsch: true } : {}) }, { status: a.status, headers: KEIN_CACHE })
}

export async function POST(anfrage: Request): Promise<Response> {
  if (!datenbankEingerichtet()) return NextResponse.json({ fehler: 'Die Anmeldung ist gerade nicht verfügbar. Bitte später noch einmal versuchen.' }, { status: 503 })
  const ip = anfrage.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unbekannt'
  if (!darfAnfragen(`konto:${ip}`)) return NextResponse.json({ fehler: 'Sehr viele Anfragen in kurzer Zeit. Bitte ein paar Minuten warten.' }, { status: 429 })
  if (Number(anfrage.headers.get('content-length') ?? 0) > 10_000) return NextResponse.json({ fehler: 'Zu groß.' }, { status: 413 })

  let k: Record<string, unknown>
  try {
    const roh = await anfrage.json()
    if (!roh || typeof roh !== 'object' || Array.isArray(roh)) throw new Error()
    k = roh as Record<string, unknown>
  } catch {
    return NextResponse.json({ fehler: 'Die Anfrage ist nicht lesbar.' }, { status: 400 })
  }
  const regionRoh = text(k.region, 20)
  const region = REGIONEN.some((r) => r.id === regionRoh) ? regionRoh : ''
  const geraet = text(k.geraet, 120)
  const token = /^Bearer\s+([A-Za-z0-9_-]{20,100})$/.exec(anfrage.headers.get('authorization') ?? '')?.[1] ?? null

  try {
    switch (k.aktion) {
      case 'anmelden': {
        const a = await meldeKontoAn({ email: text(k.email, 200), passwort: text(k.passwort, 200), neu: text(k.neu, 200) || undefined, region, geraet, ip }, signiere)
        if (a.ok) await protokolliere(a.email, 'Im Programm angemeldet', '', geraet)
        return antworte(a)
      }
      case 'entsperren':
        if (!token) return NextResponse.json({ fehler: 'Ohne Anmeldung.' }, { status: 401 })
        return antworte(await entsperreGeraet(token, { passwort: text(k.passwort, 200), neu: text(k.neu, 200) || undefined, region, ip }, signiere))
      case 'pruefen':
        if (!token) return NextResponse.json({ fehler: 'Ohne Anmeldung.' }, { status: 401 })
        return antworte(await pruefeGeraet(token, region, signiere))
      case 'code': {
        const c = await erzeugeCode(text(k.email, 200))
        if (c) {
          const versandt = await sendeCode(c.email, c.code)
          await protokolliere(c.email, 'Code für neues Passwort angefordert', '', versandt ? '' : 'Versand gescheitert')
        }
        // Dieselbe Antwort, ob es die Adresse gibt oder nicht.
        return NextResponse.json({ ok: true }, { headers: KEIN_CACHE })
      }
      case 'zuruecksetzen': {
        const a = await setzeMitCode({ email: text(k.email, 200), code: text(k.code, 20), neu: text(k.neu, 200), region, geraet }, signiere)
        if (a.ok) await protokolliere(a.email, 'Neues Passwort mit Code gesetzt', '', geraet)
        return antworte(a)
      }
      case 'arzt': {
        if (!token) return NextResponse.json({ fehler: 'Ohne Anmeldung.' }, { status: 401 })
        const a = await setzeArztVomProgramm(token, { name: text(k.name, 120), lanr: text(k.lanr, 20), umfang: typeof k.umfang === 'number' ? k.umfang : text(k.umfang, 4) })
        if (!a.ok) return antworte(a)
        if (JSON.stringify(a.vorher) !== JSON.stringify(a.arzt)) await protokolliere(a.email, 'Konto: Arzt im Programm geändert', `kunde:${a.kunde}`, `${a.arzt.name}, LANR ${a.arzt.lanr}`)
        return NextResponse.json({ ok: true, arzt: a.arzt }, { headers: KEIN_CACHE })
      }
      case 'abmelden':
        if (token) await meldeGeraetAb(token)
        return NextResponse.json({ ok: true }, { headers: KEIN_CACHE })
      default:
        return NextResponse.json({ fehler: 'Unbekannte Aktion.' }, { status: 400 })
    }
  } catch (fehler) {
    console.error(`[konto] ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    return NextResponse.json({ fehler: 'Der Dienst hat gerade ein Problem. Bitte später noch einmal versuchen.' }, { status: 503 })
  }
}
