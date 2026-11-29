import type { Quartal } from './typen'

/**
 * Welche Probeabrechnungen behält das Programm?
 *
 * Für das laufende Quartal entsteht bei jeder Optimierung in InterARZT eine
 * neue Datei. Das Programm speichert je Quartal nur die JÜNGSTE Fassung: Eine
 * neuere ersetzt die gespeicherte, eine ältere wird nicht übernommen.
 *
 * ── Woran „jünger" erkannt wird ─────────────────────────────────────────────
 * InterARZT schreibt Datum und Uhrzeit in den Dateinamen
 * (`Z…_27.11.2026_13.41.CON`). Steht dort keines, zählt der Zeitpunkt der
 * letzten Änderung der Datei. Bei gleichem Namen und neuem Inhalt ist das
 * ebenfalls der Änderungszeitpunkt.
 *
 * Diese Datei rechnet nur — sie kennt weder Platte noch Fenster.
 */

/** Der Stand einer Datei als Zeitstempel (Millisekunden). */
export function dateistand(name: string, geaendert: number): number {
  const m = /(\d{2})\.(\d{2})\.(\d{4})(?:[_ -](\d{2})[.:](\d{2}))?/.exec(name)
  if (m) {
    const [, tag, monat, jahr, stunde = '00', minute = '00'] = m
    const zeit = Date.UTC(Number(jahr), Number(monat) - 1, Number(tag), Number(stunde), Number(minute))
    // Nur ein echtes Datum zählt (kein 45.13.2026).
    const d = new Date(zeit)
    if (d.getUTCDate() === Number(tag) && d.getUTCMonth() === Number(monat) - 1 && Number(jahr) >= 2000 && Number(jahr) <= 2100) return zeit
  }
  return geaendert
}

/** „27.11.2026, 13:41" — für die Anzeige. Zeiten aus dem Dateinamen sind Ortszeit der Praxis und werden so gezeigt, wie sie dort stehen. */
export function dateistandText(name: string, geaendert: number): string {
  const ausName = dateistand(name, Number.NaN)
  const d = new Date(Number.isNaN(ausName) ? geaendert : ausName)
  const zwei = (n: number) => String(n).padStart(2, '0')
  return Number.isNaN(ausName)
    ? `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.${d.getFullYear()}, ${zwei(d.getHours())}:${zwei(d.getMinutes())}`
    : `${zwei(d.getUTCDate())}.${zwei(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}, ${zwei(d.getUTCHours())}:${zwei(d.getUTCMinutes())}`
}

export interface Wahldatei {
  name: string
  geaendert: number
  quartale: readonly Quartal[]
}

export interface Dateiwahl<D extends Wahldatei> {
  /** Was bleibt — älteste Fassung zuerst, so wie `baueBestand` es erwartet. */
  behalten: D[]
  /** Was weicht: Jedes ihrer Quartale gibt es in einer jüngeren Datei. */
  verdraengt: { datei: D; durch: D }[]
}

/**
 * Je Quartal gewinnt die jüngste Datei. Eine Datei bleibt, solange sie
 * mindestens ein Quartal gewinnt; bei Gleichstand gewinnt die später genannte
 * (die neu hinzugekommene).
 */
export function waehleDateien<D extends Wahldatei>(dateien: readonly D[]): Dateiwahl<D> {
  const stand = (d: D) => dateistand(d.name, d.geaendert)
  const sieger = new Map<Quartal, D>()
  for (const d of dateien) {
    for (const q of d.quartale) {
      const bisher = sieger.get(q)
      if (!bisher || stand(d) >= stand(bisher)) sieger.set(q, d)
    }
  }
  const gewinner = new Set(sieger.values())
  const behalten = dateien.filter((d) => gewinner.has(d)).sort((a, b) => stand(a) - stand(b))
  const verdraengt = dateien
    .filter((d) => !gewinner.has(d) && d.quartale.length > 0)
    .map((datei) => ({ datei, durch: sieger.get(datei.quartale[0])! }))
  return { behalten, verdraengt }
}
