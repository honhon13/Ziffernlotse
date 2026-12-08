import 'server-only'
import { DATEINAME, VEROEFFENTLICHUNG, VEROEFFENTLICHUNG_BETA } from '@kern/produkt/marke'

/**
 * Das Programm zum Herunterladen und Aktualisieren.
 *
 * Gebaut wird es bei GitHub (`.github/workflows/programm.yml`) und dort als
 * Veröffentlichung abgelegt. Das Repository ist privat — die Dateien lassen
 * sich deshalb nicht einfach verlinken. Der Dienst fragt mit einem
 * Zugangsschlüssel nach der jüngsten Veröffentlichung und lässt sich für die
 * gewählte Datei eine kurzlebige Adresse geben, an die er weiterleitet. Die
 * Datei selbst läuft nie durch den Dienst.
 *
 * `PROGRAMM_GITHUB_TOKEN`: ein Schlüssel, der in diesem einen Repository
 * „Contents: Read" darf (fein abgestufter Zugangsschlüssel von GitHub).
 * `PROGRAMM_GITHUB_REPO`: nur nötig, wenn das Repository anders heißt.
 * `PROGRAMM_KANAL`: `beta` beim Staging-Dienst — er bietet dann nur die
 * Staging-Bauten an (`programm-beta-v…`, Vorabversionen). Sonst, und in Prod
 * immer: nur die regulären Veröffentlichungen (`programm-v…`).
 *
 * Die Kanäle sind streng getrennt: Ein Staging-Programm hat die Adresse des
 * Staging-Dienstes eingebaut. Bekäme es eine Prod-Fassung als Update, zeigte
 * es danach auf Prod — und umgekehrt landete ein Staging-Bau in den Praxen.
 */

const REPOSITORY = process.env.PROGRAMM_GITHUB_REPO?.trim() || 'honhon13/Ziffernlotse'

export type Kanal = 'stabil' | 'beta'
export function kanal(umgebung: Record<string, string | undefined> = process.env): Kanal {
  return umgebung.PROGRAMM_KANAL?.trim() === 'beta' ? 'beta' : 'stabil'
}

export const PLATTFORMEN = {
  windows: { datei: `${DATEINAME}-Setup.exe`, titel: 'Windows', system: 'Windows 10 und 11 (64 Bit)' },
  mac: { datei: `${DATEINAME}-AppleSilicon.dmg`, titel: 'Mac mit Apple Silicon', system: 'macOS 12 oder neuer, M1 bis M4' },
} as const
export type Plattform = keyof typeof PLATTFORMEN

/**
 * Die Dateien, mit denen sich das Programm selbst aktualisiert. Unter Windows
 * ist es die Einrichtung (läuft still durch), unter macOS ein Archiv mit dem
 * App-Paket — ein Abbild (.dmg) ließe sich nicht ohne Zutun einsetzen.
 */
export const AKTUALISIERUNGSDATEIEN: Record<Plattform, string> = {
  windows: `${DATEINAME}-Setup.exe`,
  mac: `${DATEINAME}-AppleSilicon.zip`,
}

export function istPlattform(wert: unknown): wert is Plattform {
  return typeof wert === 'string' && Object.hasOwn(PLATTFORMEN, wert)
}

export interface Programmstand {
  version: string
  veroeffentlichtAm: string
  dateien: Partial<Record<Plattform, { id: number; bytes: number }>>
  /** Für die Selbstaktualisierung: Datei mit Größe und SHA-256 — nur, wenn die Prüfsumme bekannt ist. */
  aktualisierung: Partial<Record<Plattform, { id: number; bytes: number; sha256: string }>>
  /** Welche EBM-Fassung in dieser Veröffentlichung steckt — damit das Programm einen neuen EBM von selbst holt. */
  ebm: Ebmfassung | null
}

export interface Ebmfassung {
  /** „4/2026". */
  stand: string
  /** Wann die KBV die Fassung erzeugt hat, `TT.MM.JJJJ`. */
  erstellt: string
}

export type Hindernis = 'SCHLUESSEL_FEHLT' | 'SCHLUESSEL_UNGUELTIG' | 'KEIN_ZUGRIFF' | 'NOCH_NICHT_GEBAUT' | 'NICHT_ERREICHBAR'

export type Programmauskunft =
  | { ok: true; stand: Programmstand; quelle: Schluesselquelle }
  | { ok: false; grund: Hindernis; quelle?: Schluesselquelle; status?: number; auskunft?: string }

/** Welche Variable den Schlüssel liefert — der Name, nie der Wert. */
export type Schluesselquelle = 'PROGRAMM_GITHUB_TOKEN'

/** Was die Antwort von GitHub über den Schlüssel sagt. */
export function hindernisVon(status: number): Hindernis {
  if (status === 401) return 'SCHLUESSEL_UNGUELTIG'
  // Ein privates Repository meldet „nicht gefunden", wenn der Schlüssel es nicht sehen darf.
  if (status === 403 || status === 404) return 'KEIN_ZUGRIFF'
  return 'NICHT_ERREICHBAR'
}

function schluessel(): { token: string; quelle: Schluesselquelle } | null {
  const token = process.env.PROGRAMM_GITHUB_TOKEN?.trim()
  return token ? { token, quelle: 'PROGRAMM_GITHUB_TOKEN' } : null
}

function kopf(token: string, annahme = 'application/vnd.github+json'): HeadersInit {
  // GitHub lehnt Anfragen ohne User-Agent mit 403 ab — deshalb ausdrücklich.
  return { Authorization: `Bearer ${token}`, Accept: annahme, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'ziffernlotse-dienst' }
}

interface Veroeffentlichung {
  body?: unknown
  tag_name?: unknown
  draft?: unknown
  prerelease?: unknown
  published_at?: unknown
  assets?: unknown
}

/** Liest aus der Antwort von GitHub die jüngste Veröffentlichung des Programms im gewählten Kanal. */
export function leseProgrammstand(roh: unknown, gewaehlt: Kanal = kanal()): Programmstand | null {
  if (!Array.isArray(roh)) return null
  const MARKE = gewaehlt === 'beta' ? VEROEFFENTLICHUNG_BETA : VEROEFFENTLICHUNG
  const passend = (roh as Veroeffentlichung[])
    .filter((v) => typeof v.tag_name === 'string' && v.tag_name.startsWith(MARKE) && v.draft !== true && typeof v.published_at === 'string')
    // Doppelt gesichert: Im stabilen Kanal nie eine Vorabversion, auch wenn sie den richtigen Vorsatz trägt.
    .filter((v) => gewaehlt === 'beta' || v.prerelease !== true)
    .sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)))[0]
  if (!passend) return null

  const dateien: Programmstand['dateien'] = {}
  const anhaenge = Array.isArray(passend.assets) ? (passend.assets as { id?: unknown; name?: unknown; size?: unknown }[]) : []
  for (const a of anhaenge) {
    for (const plattform of Object.keys(PLATTFORMEN) as Plattform[]) {
      if (a.name === PLATTFORMEN[plattform].datei && typeof a.id === 'number' && typeof a.size === 'number') {
        dateien[plattform] = { id: a.id, bytes: a.size }
      }
    }
  }
  // Die Prüfsummen schreibt der Bau in den Text der Veröffentlichung: `Prüfsummen: {"datei":"sha256",…}`.
  const summen = lesePruefsummen(passend.body)
  const aktualisierung: Programmstand['aktualisierung'] = {}
  for (const a of anhaenge) {
    for (const plattform of Object.keys(PLATTFORMEN) as Plattform[]) {
      const sha256 = typeof a.name === 'string' ? summen[a.name] : undefined
      if (a.name === AKTUALISIERUNGSDATEIEN[plattform] && sha256 && typeof a.id === 'number' && typeof a.size === 'number') {
        aktualisierung[plattform] = { id: a.id, bytes: a.size, sha256 }
      }
    }
  }
  return { version: String(passend.tag_name).slice(MARKE.length), veroeffentlichtAm: String(passend.published_at), dateien, aktualisierung, ebm: leseEbmfassung(passend.body) }
}

/** Der Satz, mit dem GitHub die Ablehnung begründet — gekürzt, nur Buchstaben und Satzzeichen. */
async function githubMeldung(antwort: Response): Promise<string> {
  try {
    const roh: unknown = await antwort.json()
    const meldung = typeof roh === 'object' && roh !== null ? (roh as { message?: unknown }).message : null
    return typeof meldung === 'string' ? meldung.replace(/[^\p{L}\p{N} .,:;()'\-]/gu, '').slice(0, 160) : ''
  } catch {
    return ''
  }
}

/** Liest die Zeile `EBM-Stand: 4/2026 (erstellt 01.10.2026)` aus dem Text einer Veröffentlichung. */
export function leseEbmfassung(text: unknown): Ebmfassung | null {
  if (typeof text !== 'string') return null
  const zeile = /^EBM-Stand:\s*([1-4]\/\d{4})\s*\(erstellt\s+(\d{2}\.\d{2}\.\d{4})\)\s*$/m.exec(text)
  return zeile ? { stand: zeile[1], erstellt: zeile[2] } : null
}

/** Liest die Zeile `Prüfsummen: {…}` aus dem Text einer Veröffentlichung. */
export function lesePruefsummen(text: unknown): Record<string, string> {
  if (typeof text !== 'string') return {}
  const zeile = /^Prüfsummen:\s*(\{.*\})\s*$/m.exec(text)
  if (!zeile) return {}
  try {
    const roh: unknown = JSON.parse(zeile[1])
    const summen: Record<string, string> = {}
    if (typeof roh === 'object' && roh !== null) {
      for (const [datei, wert] of Object.entries(roh)) if (typeof wert === 'string' && /^[0-9a-f]{64}$/.test(wert)) summen[datei] = wert
    }
    return summen
  } catch {
    return {}
  }
}

export async function ladeProgrammstand(): Promise<Programmauskunft> {
  const zugang = schluessel()
  if (!zugang) return { ok: false, grund: 'SCHLUESSEL_FEHLT' }
  const { token, quelle } = zugang
  try {
    // Ohne Zwischenspeicher: Ein eben gesetzter Schlüssel oder ein eben fertiger Bau soll sofort gelten.
    const antwort = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases?per_page=30`, {
      headers: kopf(token),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    if (!antwort.ok) {
      // Nur Status und Name der Variablen — nie der Schlüssel selbst.
      const auskunft = await githubMeldung(antwort)
      console.warn(`[programm] GitHub antwortet mit ${antwort.status} (Schlüssel aus ${quelle}): ${auskunft}`)
      return { ok: false, grund: hindernisVon(antwort.status), quelle, status: antwort.status, auskunft }
    }
    const stand = leseProgrammstand(await antwort.json())
    return stand ? { ok: true, stand, quelle } : { ok: false, grund: 'NOCH_NICHT_GEBAUT', quelle }
  } catch {
    console.warn(`[programm] GitHub ist nicht erreichbar (Schlüssel aus ${quelle}).`)
    return { ok: false, grund: 'NICHT_ERREICHBAR', quelle }
  }
}

/**
 * Wie `ladeProgrammstand`, aber zehn Minuten gemerkt — für die Website, die
 * bei jedem Aufruf erzeugt wird. Ein Fehlschlag nur eine Minute, damit ein
 * eben gesetzter Schlüssel bald gilt.
 */
let gemerkt: { bis: number; auskunft: Programmauskunft } | null = null
export async function ladeProgrammstandGemerkt(jetzt: number = Date.now()): Promise<Programmauskunft> {
  if (gemerkt && gemerkt.bis > jetzt) return gemerkt.auskunft
  const auskunft = await ladeProgrammstand()
  gemerkt = { bis: jetzt + (auskunft.ok ? 10 : 1) * 60 * 1000, auskunft }
  return auskunft
}

/** Die kurzlebige Adresse, unter der GitHub die Datei ohne Schlüssel ausliefert. */
export async function downloadadresse(plattform: Plattform, art: 'einrichtung' | 'aktualisierung' = 'einrichtung'): Promise<string | null> {
  const token = schluessel()?.token
  const auskunft = await ladeProgrammstand()
  const datei = !auskunft.ok ? undefined : art === 'aktualisierung' ? auskunft.stand.aktualisierung[plattform] : auskunft.stand.dateien[plattform]
  if (!token || !datei) return null
  try {
    const antwort = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/assets/${datei.id}`, {
      headers: kopf(token, 'application/octet-stream'),
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    const ziel = antwort.headers.get('location')
    // Nur zu GitHub selbst weiterleiten — nie an eine Adresse, die jemand unterschiebt.
    return ziel && /^https:\/\/[a-z0-9.-]+\.githubusercontent\.com\//.test(ziel) ? ziel : null
  } catch {
    return null
  }
}
