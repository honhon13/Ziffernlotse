import 'server-only'
import { SCHEMA } from './schema'

/**
 * Die Datenbank des Adminbereichs — Postgres.
 *
 *   DATABASE_URL   Verbindung zu Postgres (auf dem Server setzt sie
 *                  deploy/docker-compose.yml). `POSTGRES_URL` wird ebenso gelesen.
 *
 * Ohne Variable, und nur beim Entwickeln (`npm run dev`, Tests), läuft eine
 * eingebaute Postgres (PGlite) mit Dateien unter `.daten/` — ohne etwas
 * einzurichten. Im Betrieb (Vercel, oder `NODE_ENV=production` wie im
 * Container auf dem Server) ohne Variable ist die Datenbank „nicht
 * eingerichtet": Der Adminbereich sagt das, `/api/gesund` meldet 503, und
 * Webhook, Download und KI-Frage laufen weiter, nur ohne Erfassung. So landen
 * Kundendaten nie still in einem Ordner, den niemand sichert.
 * `ZL_EINGEBAUTE_DB=1` erlaubt die eingebaute trotzdem (`next start` zum Ausprobieren).
 *
 * Die Tabellen legt der erste Zugriff selbst an (`schema.ts`).
 */

export type Wert = string | number | boolean | null | Date
export interface Datenbank {
  abfrage<T = Record<string, unknown>>(sql: string, werte?: Wert[]): Promise<T[]>
  ausfuehren(sql: string): Promise<void>
}

const adresse = () => process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim() || ''

/** Darf ohne `DATABASE_URL` die eingebaute Entwicklungsdatenbank laufen? */
export function eingebauteErlaubt(umgebung: Record<string, string | undefined> = process.env): boolean {
  if (umgebung.VERCEL) return false
  if (umgebung.NODE_ENV === 'production') return umgebung.ZL_EINGEBAUTE_DB === '1'
  return true
}

/** Ist eine Datenbank verfügbar (eingerichtet oder lokal eingebaut)? */
export function datenbankEingerichtet(): boolean {
  return ersatz !== null || adresse() !== '' || eingebauteErlaubt()
}

let ersatz: Datenbank | null = null
let bereit: Promise<Datenbank> | null = null

/** Nur für Tests: eine eigene Datenbank unterschieben (`null` setzt zurück). */
export function setzeDatenbank(db: Datenbank | null): void {
  ersatz = db
  bereit = null
}

async function verbinde(): Promise<Datenbank> {
  if (ersatz) return ersatz
  const url = adresse()
  if (url) {
    const { default: postgres } = await import('postgres')
    // prepare: false — die Verbindung läuft meist über einen Pooler (Neon, Supabase).
    const sql = postgres(url, { max: 3, prepare: false, idle_timeout: 20, connect_timeout: 10, onnotice: () => {} })
    return {
      abfrage: async <T,>(text: string, werte: Wert[] = []) => (await sql.unsafe(text, werte as never[])) as unknown as T[],
      ausfuehren: async (text: string) => {
        await sql.unsafe(text)
      },
    }
  }
  if (!eingebauteErlaubt()) throw new Error('Keine Datenbank eingerichtet (DATABASE_URL).')
  return eingebaut('.daten/admin')
}

/** Eine eingebaute Postgres (PGlite) — `ordner` auf der Platte oder `undefined` im Speicher. */
export async function eingebaut(ordner?: string): Promise<Datenbank> {
  const { PGlite } = await import('@electric-sql/pglite')
  if (ordner) {
    const { mkdirSync } = await import('node:fs')
    mkdirSync(ordner, { recursive: true })
  }
  const pg = new PGlite(ordner)
  return {
    abfrage: async <T,>(text: string, werte: Wert[] = []) => (await pg.query<T>(text, werte)).rows,
    ausfuehren: async (text: string) => {
      await pg.exec(text)
    },
  }
}

/** Die Datenbank, Tabellen angelegt. */
export function db(): Promise<Datenbank> {
  bereit ??= (async () => {
    const d = await verbinde()
    await d.ausfuehren(SCHEMA)
    return d
  })().catch((fehler) => {
    bereit = null
    throw fehler
  })
  return bereit
}

/** Kurzform: Zeilen einer Abfrage. */
export async function zeilen<T = Record<string, unknown>>(sql: string, werte: Wert[] = []): Promise<T[]> {
  return (await db()).abfrage<T>(sql, werte)
}

/** Kurzform: erste Zeile oder `null`. */
export async function zeile<T = Record<string, unknown>>(sql: string, werte: Wert[] = []): Promise<T | null> {
  return (await zeilen<T>(sql, werte))[0] ?? null
}
