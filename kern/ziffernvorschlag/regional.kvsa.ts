import { ausKatalog, einzelziffern } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Sachsen-Anhalt.
 *
 * Quelle: „Abrechnung und Impfstoffbezug bei präventiven Schutzimpfungen
 * zulasten der GKV" (Arbeitshilfe Dokumentationsziffern), Stand 01.05.2026.
 * Von Hand übertragen, COVID-19 ausgenommen. Meningokokken B nach der Fußnote
 * der Arbeitshilfe (erste Dosen 12,30 €, letzte Dosis 10,25 €) — beim nächsten
 * Stand gegenlesen. Eigene Nummer der KVSA: 89199A/B (Tollwut nach Verletzung).
 */
export const KVSA_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvsa',
  quelle: 'Arbeitshilfe der KV Sachsen-Anhalt „Abrechnung und Impfstoffbezug bei präventiven Schutzimpfungen zulasten der GKV" (Stand 01.05.2026)',
  kurzquelle: 'Arbeitshilfe Dokumentationsziffern der KVSA',
  nummernart: 'Nr.',
  stand: '01.05.2026',
  adresse: 'https://www.kvsa.de/fileadmin/user_upload/PDF/Praxis/Impfen/26_05_01_Arbeitshilfe_DokuZiffern_.pdf',
  ziffern: [
    ...ausKatalog({
      preise: {
        einfach: 895, influenza: 1026, hpv: 895, menb: { A: 1230, B: 1025 }, menacwy: 895, rsv: 895, mpox: 1026, rota: 895, chikungunya: 895,
        zweifach: 1107, dtap: 1275, mmr: 1275, tdipv: 1275, tdap: 1275, tdapipv: 1441, mmrv: 1441, fuenffach: 1614, sechsfach: 2402,
      },
    }),
    ...einzelziffern([
      ['89199A', 'Impfung Tollwut nach Verletzung — erste Dosis (Impfstoff ab der 2. Dosis über Sprechstundenbedarf)', 895],
      ['89199B', 'Impfung Tollwut nach Verletzung — letzte Dosis', 895],
    ]),
  ],
}
