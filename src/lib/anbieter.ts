import 'server-only'

/**
 * Wer das Produkt anbietet — aus der Umgebung, damit Name, Anschrift und
 * Kontakt nicht im Quelltext stehen.
 *
 *   ANBIETER_NAME        Firma oder Name, wie er im Impressum steht
 *   ANBIETER_ANSCHRIFT   Anschrift; Zeilen mit „|" trennen
 *   ANBIETER_VERTRETUNG  vertretungsberechtigte Person (optional)
 *   ANBIETER_REGISTER    Registergericht und -nummer, USt-IdNr. (optional; Zeilen mit „|")
 *   KONTAKT_EMAIL        Adresse für Anfragen und Lizenzen
 *   SEITE_OEFFENTLICH    „1", sobald Impressum, Datenschutz und AGB geprüft
 *                        sind. Bis dahin bittet die Seite Suchmaschinen, sie
 *                        nicht aufzunehmen, und zeigt oben den Hinweis „Vorschau".
 */
export interface Anbieter {
  name: string | null
  anschrift: string[]
  vertretung: string | null
  register: string[]
  email: string | null
  oeffentlich: boolean
}

const text = (wert: string | undefined) => wert?.trim() || null
const zeilen = (wert: string | undefined) => (wert ?? '').split('|').map((z) => z.trim()).filter(Boolean)

export function anbieter(): Anbieter {
  const email = text(process.env.KONTAKT_EMAIL)
  return {
    name: text(process.env.ANBIETER_NAME),
    anschrift: zeilen(process.env.ANBIETER_ANSCHRIFT),
    vertretung: text(process.env.ANBIETER_VERTRETUNG),
    register: zeilen(process.env.ANBIETER_REGISTER),
    // Nur, was wie eine Adresse aussieht — der Wert landet in einem mailto-Link.
    email: email && /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(email) ? email : null,
    oeffentlich: process.env.SEITE_OEFFENTLICH === '1',
  }
}
