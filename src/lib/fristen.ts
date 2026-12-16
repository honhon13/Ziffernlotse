/**
 * Löschfristen, die so in der Datenschutzerklärung stehen. Hier gesammelt,
 * damit Dienst, Adminbereich und Rechtstexte (auch die Vorlagen ohne
 * Datenbankzugriff) dieselbe Zahl verwenden.
 */

/** Nach so vielen Tagen verlieren erledigte und abgelehnte Meldungen ihr Bild. */
export const BILD_AUFBEWAHRUNG_TAGE = 90

/** Nach so vielen Tagen ohne Kauf werden Testanmeldungen gelöscht. */
export const TEST_AUFBEWAHRUNG_TAGE = 180
