import { ausKatalog } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Hamburg — OHNE Vergütung.
 *
 * Quelle: „Impfen: Dokumentations- und Abrechnungsnummern", Stand 01.07.2026
 * (korrigierte Fassung). Die Liste nennt keine Beträge; die Vergütung steht in
 * den Nachträgen der Hamburger Impfvereinbarungen je Kassenart. Deshalb hier
 * nur die Nummern. Typhus oral: die Liste druckt 89113V/W (wie Masern) — nach
 * der Schutzimpfungs-Richtlinie und allen anderen KVen 89133V/W.
 */
export const KVHH_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvhh',
  quelle: 'KV Hamburg, „Impfen: Dokumentations- und Abrechnungsnummern" (Stand 01.07.2026), ohne Vergütung',
  kurzquelle: 'Dokumentations- und Abrechnungsnummern Impfen der KVH',
  nummernart: 'Nr.',
  stand: '01.07.2026',
  adresse: 'https://www.kvhh.net/_Resources/Persistent/2/2/1/8/2218c5bcd24a8e6055d9df23176cb51af0352257/Abrechnungsziffern%20Impfen%20GKV%20Stand%202026-07_01_korr..pdf',
  ziffern: ausKatalog({ preise: null, ohne: ['89135V', '89135W'] }),
}
