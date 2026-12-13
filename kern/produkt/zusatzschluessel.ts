/**
 * Zusätzliche öffentliche Lizenzschlüssel — nur für Staging.
 *
 * Staging hat ein eigenes Schlüsselpaar (docs/betrieb.md, Abschnitt 7). Sein
 * öffentlicher Teil steht bewusst NICHT in `lizenzschluessel.ts`, damit eine
 * auf Staging ausgestellte Lizenz in keinem Programm einer Praxis gilt.
 * Stattdessen kennen ihn nur:
 *   · der Staging-Dienst über `LIZENZ_OEFFENTLICH_ZUSATZ` in staging.env,
 *   · das Beta-Programm, in das der Bau (Kanal `beta`) die Repository-Variable
 *     `LIZENZ_OEFFENTLICH_STAGING` einbaut (`programm/bauen.mjs`).
 *
 * Ein Eintrag ist ein Ed25519-Schlüssel, 32 Bytes in Base64 (44 Zeichen), wie
 * ihn `npm run lizenz -- schluesselpaar --staging` ausgibt. Mehrere durch Komma.
 */

const FORM = /^[A-Za-z0-9+/]{43}=$/

/** Liest die Liste; wirft bei einem Eintrag, der kein öffentlicher Schlüssel ist (Tippfehler fallen so sofort auf). */
export function leseZusatzschluessel(text: string | undefined | null): string[] {
  const eintraege = (text ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  for (const e of eintraege) {
    if (!FORM.test(e)) throw new Error(`Kein öffentlicher Lizenzschlüssel (44 Zeichen Base64 erwartet): „${e.slice(0, 60)}"`)
  }
  return eintraege
}
