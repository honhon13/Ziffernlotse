import { LIZENZ_OEFFENTLICH } from '@kern/produkt/lizenzschluessel'
import { leseZusatzschluessel } from '@kern/produkt/zusatzschluessel'

/**
 * Die öffentlichen Schlüssel, die der Dienst anerkennt: die des Programms und,
 * nur auf Staging, `LIZENZ_OEFFENTLICH_ZUSATZ` (kern/produkt/zusatzschluessel.ts).
 * Auf Prod bleibt die Variable leer.
 */
export function oeffentlicheSchluessel(umgebung: Record<string, string | undefined> = process.env): readonly string[] {
  let zusatz: string[] = []
  try {
    zusatz = leseZusatzschluessel(umgebung.LIZENZ_OEFFENTLICH_ZUSATZ)
  } catch (fehler) {
    console.error(`[lizenz] LIZENZ_OEFFENTLICH_ZUSATZ: ${(fehler as Error).message}`)
  }
  return zusatz.length ? [...LIZENZ_OEFFENTLICH, ...zusatz] : LIZENZ_OEFFENTLICH
}
