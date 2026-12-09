import { ausKatalog } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Berlin — OHNE Vergütung.
 *
 * Quelle: Impfvereinbarung KV Berlin / AOK Nordost, Lesefassung, Stand
 * 01.09.2026 (10. Änderungsvereinbarung), Anlage 1. Berlin hat getrennte
 * Vereinbarungen je Kassenart (AOK, Ersatzkassen …), und die Anlage bewertet in
 * Punkten statt Euro — ein einzelner Betrag wäre für die halbe Praxis falsch.
 * Deshalb nur die Nummern. Dengue, Chikungunya und Meningokokken ACWY
 * (Standard) führt die Anlage nicht.
 */
export const KVBERLIN_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvberlin',
  quelle: 'Impfvereinbarung KV Berlin / AOK Nordost, Lesefassung Stand 01.09.2026, Anlage 1 (Nummern ohne Vergütung)',
  kurzquelle: 'Impfvereinbarung der KV Berlin, Anlage 1',
  nummernart: 'SNR',
  stand: '01.09.2026',
  adresse: 'https://www.kvberlin.de/fileadmin/user_upload/vertraege_kv_berlin/impfen/impfen_aok_vereinbarung2021_lf.pdf',
  ziffern: ausKatalog({ preise: null, ohne: ['89136', '89139', '89140'] }),
}
