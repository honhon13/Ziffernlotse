/**
 * Die Admin-Adressen aus ADMIN_EMAIL: eine oder mehrere, getrennt durch Komma,
 * Semikolon oder Leerzeichen. Kleingeschrieben, ohne Doppel, in der Reihenfolge
 * der Variable. Was nicht wie eine E-Mail-Adresse aussieht, fällt weg.
 */
export function leseAdminAdressen(wert: string | undefined | null): string[] {
  const adressen: string[] = []
  for (const teil of (wert ?? '').split(/[,;\s]+/)) {
    const adresse = teil.trim().toLowerCase()
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adresse) && adresse.length <= 200 && !adressen.includes(adresse)) adressen.push(adresse)
  }
  return adressen
}
