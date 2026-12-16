import { ausKatalog, einzelziffern } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Baden-Württemberg.
 *
 * Quellen: Schutzimpfungsvereinbarung der KVBW (gültig ab 01.07.2026),
 * Anlage 1 „Abrechnungsziffern" Stand 01.10.2026; Vergütung nach der Meldung
 * der KVBW vom 26.06.2026: Einfach- bis Fünffachimpfung 10,85 €,
 * Sechsfachimpfung 20,50 €, Meningokokken-B-Standardimpfung 12,50 €. Die
 * Vergütungsanlage 6 selbst ist nicht öffentlich. Von Hand übertragen,
 * COVID-19 ausgenommen. Weggelassen, weil in der Anlage nicht eindeutig
 * lesbar: die Nummern der baden-württembergischen öffentlichen Empfehlungen
 * (Hepatitis B, Influenza) und der Meningokokken-B-Indikationsimpfung.
 * Impfberatung ist mit der Impfvergütung abgegolten (§ 8 Abs. 2).
 */
export const KVBW_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvbw',
  quelle: 'Schutzimpfungsvereinbarung der KV Baden-Württemberg ab 01.07.2026, Anlage 1 (Stand 01.10.2026); Vergütung laut KVBW-Meldung vom 26.06.2026',
  kurzquelle: 'Schutzimpfungsvereinbarung der KVBW, Anlage 1',
  nummernart: 'Nr.',
  stand: '01.10.2026',
  adresse: 'https://www.kvbawue.de/api-file-fetcher?fid=5386',
  ziffern: [
    ...ausKatalog({
      preise: {
        einfach: 1085, influenza: 1085, hpv: 1085, menb: 1250, menacwy: 1085, rsv: 1085, mpox: 1085, rota: 1085, chikungunya: 1085,
        zweifach: 1085, dtap: 1085, mmr: 1085, tdipv: 1085, tdap: 1085, tdapipv: 1085, mmrv: 1085, fuenffach: 1085, sechsfach: 2050,
      },
    }),
    ...einzelziffern([['89203A', 'Impfung Haemophilus influenzae b und Hepatitis B (Zweifachimpfung) — erste Dosen bzw. unvollständige Impfserie', 1085], ['89203B', 'Impfung Haemophilus influenzae b und Hepatitis B (Zweifachimpfung) — letzte Dosis bzw. abgeschlossene Impfung', 1085]]),
  ],
}
