/**
 * Die Reiter der Seitenleiste — an EINER Stelle.
 *
 * Einen neuen Reiter hinzufügen:
 *   1. Seite anlegen: `src/app/admin/(bereich)/<pfad>/page.tsx`
 *      (als Vorlage taugt jede vorhandene Seite; oben `await brauchtAdmin()`).
 *   2. Hier eine Zeile in der passenden Gruppe ergänzen.
 *
 * Links zu anderen Diensten (Paddle, Hetzner …) lassen sich ohne Code
 * unter Einstellungen → Eigene Reiter anlegen.
 */

export type Symbol = 'uebersicht' | 'meldungen' | 'kunden' | 'lizenzen' | 'schluessel' | 'tests' | 'umsatz' | 'protokoll' | 'einstellungen' | 'rechtstexte' | 'video' | 'link'

export interface Reiter {
  pfad: string
  titel: string
  symbol: Symbol
}

export interface Gruppe {
  titel: string
  reiter: Reiter[]
}

export const GRUPPEN: Gruppe[] = [
  {
    titel: 'Überblick',
    reiter: [
      { pfad: '/admin', titel: 'Übersicht', symbol: 'uebersicht' },
      { pfad: '/admin/meldungen', titel: 'Fehler und Wünsche', symbol: 'meldungen' },
    ],
  },
  {
    titel: 'Lizenzverwaltung',
    reiter: [
      { pfad: '/admin/kunden', titel: 'Kunden', symbol: 'kunden' },
      { pfad: '/admin/lizenzen', titel: 'Lizenzen', symbol: 'lizenzen' },
      { pfad: '/admin/schluessel', titel: 'Schlüssel', symbol: 'schluessel' },
      { pfad: '/admin/testversionen', titel: 'Testversionen', symbol: 'tests' },
    ],
  },
  {
    titel: 'Geschäft',
    reiter: [{ pfad: '/admin/umsatz', titel: 'Umsatz und Kosten', symbol: 'umsatz' }],
  },
  {
    titel: 'Website',
    reiter: [
      { pfad: '/admin/rechtstexte', titel: 'Rechtstexte', symbol: 'rechtstexte' },
      { pfad: '/admin/erklaervideo', titel: 'Erklärvideo', symbol: 'video' },
    ],
  },
  {
    titel: 'System',
    reiter: [
      { pfad: '/admin/protokoll', titel: 'Protokoll', symbol: 'protokoll' },
      { pfad: '/admin/einstellungen', titel: 'Einstellungen', symbol: 'einstellungen' },
    ],
  },
]

/** Linienzeichnungen (24×24, Strich) für die Seitenleiste. */
export const SYMBOLE: Record<Symbol, string> = {
  uebersicht: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 4v4h6V4z',
  meldungen: 'M9 7.5V7a3 3 0 0 1 6 0v.5M7 10a5 5 0 0 1 10 0v4a5 5 0 0 1-10 0zM12 10v9M3 13h4M17 13h4M4 19l3-2M20 19l-3-2M4 7l3 2M20 7l-3 2',
  kunden: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.9M15.5 3.1a3.5 3.5 0 0 1 0 6.8',
  lizenzen: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
  schluessel: 'M15.5 7.5a3.5 3.5 0 1 1-4.9 3.2L3 18.3V21h2.7l.8-.8v-1.7h1.7l1.3-1.3v-1.7h1.7l1.2-1.2a3.5 3.5 0 0 1 3.1-7.1z',
  tests: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  umsatz: 'M4 19V5M4 19h16M8 15l4-4 3 3 5-6',
  protokoll: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  einstellungen: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  rechtstexte: 'M7 3h7l5 5v13H7zM14 3v5h5M12 11.5a1.8 1.8 0 1 0-1.8 1.8h1.6a1.8 1.8 0 1 1-1.8 1.8M10.2 17.5h3.6',
  video: 'M3 5h18v14H3zM10 9v6l5-3z',
  link: 'M10 14a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7M14 10a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7',
}
