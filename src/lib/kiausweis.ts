import { alsTag, bewerte, pruefeSchluessel } from '@kern/produkt/lizenz'
import { STANDARDPROFIL, region as bezirk } from '@kern/produkt/regionen'

/**
 * Wer darf die KI-Frage stellen?
 *
 * Das Programm weist sich mit seinem Lizenzschlüssel aus. Der Dienst prüft,
 * ohne etwas nachzuschlagen:
 *
 *   1. die Unterschrift (dieselben öffentlichen Schlüssel wie im Programm),
 *   2. das Datum — eine abgelaufene Lizenz fragt nicht mehr, auch nicht in
 *      der Kulanzfrist des Programms,
 *   3. den Zusatz „KI" — in jeder Lizenz seit der Umstellung auf eine Lizenz,
 *   4. die Sperrliste `LIZENZ_GESPERRT` (Lizenznummern, durch Komma getrennt)
 *      — für gekündigte oder weitergegebene Lizenzen.
 *
 * Eine Kundendatenbank braucht es dafür nicht. Diese Datei rechnet nur.
 */

/** `region`: der KV-Bezirk der Lizenz — danach richten sich Auftrag und Impfziffern der KI-Frage. */
export type Ausweis = { ok: true; nr: string; region: string } | { ok: false; status: 401 | 403; fehler: string }

export function leseSperrliste(roh: string | undefined): string[] {
  return (roh ?? '').split(',').map((s) => s.trim()).filter(Boolean)
}

export function pruefeKiAusweis(kopfzeile: string | null, oeffentlich: readonly string[], gesperrt: readonly string[], jetzt: number = Date.now()): Ausweis {
  const schluessel = /^Bearer\s+(\S{20,2000})$/.exec(kopfzeile ?? '')?.[1]
  const lizenz = schluessel ? pruefeSchluessel(schluessel, oeffentlich) : null
  if (!lizenz) return { ok: false, status: 401, fehler: 'Die Lizenz wird nicht angenommen. Bitte den Lizenzschlüssel im Programm prüfen.' }
  if (gesperrt.includes(lizenz.nr)) return { ok: false, status: 403, fehler: 'Diese Lizenz ist gesperrt. Bitte wenden Sie sich an den Anbieter.' }
  const heute = alsTag(jetzt)
  const stand = bewerte({ lizenz, ersterStart: heute, heute })
  if (stand.zustand !== 'aktiv') return { ok: false, status: 403, fehler: 'Die Lizenz ist abgelaufen. Die KI-Frage steht nach der Verlängerung wieder bereit.' }
  if (!stand.ki) return { ok: false, status: 403, fehler: 'Diese Lizenz enthält die KI-Frage noch nicht. Das Programm holt die vollständige Lizenz beim nächsten Abgleich.' }
  // Eine Lizenz gilt für genau einen Bezirk; ältere ohne Angabe für Westfalen-Lippe.
  const region = lizenz.regionen.find((r) => bezirk(r)?.verfuegbar) ?? STANDARDPROFIL.region
  return { ok: true, nr: lizenz.nr, region }
}
