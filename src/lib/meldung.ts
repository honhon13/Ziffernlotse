/**
 * Fehlermeldungen und Wünsche aus dem Programm — was angenommen wird.
 *
 * Das Programm schickt auf Knopfdruck (Käfer unten rechts) eine Beschreibung,
 * auf Wunsch ein Bildschirmfoto des Programmfensters und ein paar Angaben zur
 * Umgebung (Version, Plattform, geöffneter Reiter). Diese Datei prüft das,
 * ohne Datenbank — Route und Hauptprozess des Programms nutzen dieselben
 * Grenzen.
 *
 * ── Patientendaten ──────────────────────────────────────────────────────────
 * Ein Bildschirmfoto kann Namen und Nummern zeigen. Das Programm macht diese
 * Stellen vor der Aufnahme unkenntlich und lässt weitere Stellen schwärzen;
 * gesendet wird nur, was die Praxis im Vorschaufenster gesehen hat. Bilder
 * abgeschlossener Meldungen löscht der Dienst nach `BILD_AUFBEWAHRUNG_TAGE`.
 */

export const MELDUNGSARTEN = { fehler: 'Fehler', wunsch: 'Wunsch' } as const
export type Meldungsart = keyof typeof MELDUNGSARTEN

export const MELDUNGSSTATUS = { neu: 'Neu', arbeit: 'In Arbeit', erledigt: 'Erledigt', abgelehnt: 'Abgelehnt' } as const
export type Meldungsstatus = keyof typeof MELDUNGSSTATUS

export const MAX_TEXT = 4000
/** Länge der Daten-Adresse (Base64) — gut 2 MB Bild. Ein JPEG des Fensters hat meist 150–500 KB. */
export const MAX_BILD_ZEICHEN = 3_000_000
/** Nach so vielen Tagen verlieren erledigte und abgelehnte Meldungen ihr Bild (steht so in der Datenschutzerklärung). */
export const BILD_AUFBEWAHRUNG_TAGE = 90

const UMGEBUNG = ['version', 'plattform', 'system', 'ansicht', 'lizenz', 'ebm', 'fenster'] as const
export type Umgebung = Partial<Record<(typeof UMGEBUNG)[number], string>>

export interface Meldungseingabe {
  art: Meldungsart
  text: string
  bild: string | null
  kontakt: string
  umgebung: Umgebung
}

const MAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i
const BILD = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/

/** Stimmt der Anfang der Daten zur angegebenen Art (JPEG oder PNG)? */
function bildEcht(art: string, base64: string): boolean {
  const kopf = typeof atob === 'function' ? atob(base64.slice(0, 16)) : Buffer.from(base64.slice(0, 16), 'base64').toString('latin1')
  if (art === 'jpeg') return kopf.charCodeAt(0) === 0xff && kopf.charCodeAt(1) === 0xd8 && kopf.charCodeAt(2) === 0xff
  return kopf.slice(1, 4) === 'PNG'
}

export function leseMeldung(roh: unknown): { ok: true; meldung: Meldungseingabe } | { ok: false; meldung: string } {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return { ok: false, meldung: 'Die Meldung ist nicht lesbar.' }
  const r = roh as Record<string, unknown>
  if (r.art !== 'fehler' && r.art !== 'wunsch') return { ok: false, meldung: 'Bitte wählen: Fehler oder Wunsch.' }
  const text = typeof r.text === 'string' ? r.text.replace(/\r\n?/g, '\n').trim() : ''
  if (text.length < 3) return { ok: false, meldung: 'Bitte kurz beschreiben, worum es geht.' }
  if (text.length > MAX_TEXT) return { ok: false, meldung: `Die Beschreibung ist zu lang (höchstens ${MAX_TEXT.toLocaleString('de-DE')} Zeichen).` }

  let bild: string | null = null
  if (r.bild !== undefined && r.bild !== null && r.bild !== '') {
    if (typeof r.bild !== 'string' || r.bild.length > MAX_BILD_ZEICHEN) return { ok: false, meldung: 'Das Bildschirmfoto ist zu groß.' }
    const treffer = BILD.exec(r.bild)
    if (!treffer || !bildEcht(treffer[1], treffer[2])) return { ok: false, meldung: 'Das Bildschirmfoto ist nicht lesbar.' }
    bild = r.bild
  }

  const kontakt = typeof r.kontakt === 'string' ? r.kontakt.trim().slice(0, 200) : ''
  if (kontakt && !MAIL.test(kontakt)) return { ok: false, meldung: 'Die E-Mail-Adresse für Rückfragen sieht nicht richtig aus.' }

  const umgebung: Umgebung = {}
  const u = r.umgebung && typeof r.umgebung === 'object' && !Array.isArray(r.umgebung) ? (r.umgebung as Record<string, unknown>) : {}
  for (const name of UMGEBUNG) {
    const wert = u[name]
    // Nur druckbare Zeichen, kurz — es sind Angaben wie „1.2612.13" oder „Windows 11".
    if (typeof wert === 'string' && wert.trim()) umgebung[name] = wert.replace(/[^\p{L}\p{N} .,:;()/×x_+-]/gu, '').trim().slice(0, 80)
  }

  return { ok: true, meldung: { art: r.art, text, bild, kontakt, umgebung } }
}

/** Die gespeicherten Angaben zur Umgebung (JSON) — tolerant gelesen. */
export function leseUmgebung(roh: string): Umgebung {
  try {
    const u = JSON.parse(roh)
    return u && typeof u === 'object' && !Array.isArray(u) ? (u as Umgebung) : {}
  } catch {
    return {}
  }
}
