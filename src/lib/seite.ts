/**
 * Die Adresse der Website für Suchmaschinen: kanonische Adressen, Sitemap,
 * Vorschaubilder beim Teilen. Staging läuft aus demselben Bild und nennt
 * dieselbe Adresse — dort sperren ohnehin Passwort und „noindex“.
 */
export const SEITE_ADRESSE = 'https://ziffernlotse.de'

/** Seiten, die in die Sitemap gehören. Admin, API, Testversion und Lizenzseiten bleiben draußen. */
export const OEFFENTLICHE_SEITEN = [
  { pfad: '/', prioritaet: 1, haeufigkeit: 'weekly' },
  { pfad: '/impressum', prioritaet: 0.2, haeufigkeit: 'yearly' },
  { pfad: '/datenschutz', prioritaet: 0.2, haeufigkeit: 'monthly' },
  { pfad: '/agb', prioritaet: 0.2, haeufigkeit: 'monthly' },
] as const

/** Bereiche, die Suchmaschinen gar nicht erst abrufen sollen. */
export const GESPERRTE_PFADE = ['/admin', '/api/', '/lizenz/', '/testversion']
