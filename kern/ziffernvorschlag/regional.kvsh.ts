import { ausKatalog } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Schleswig-Holstein.
 *
 * Quelle: Anlage 1 der Impfvereinbarung „Impfleistungen und Vergütung",
 * gültig ab 01.10.2026 (kvsh.de, Datei „Impfziffern_ab_22.10.2026"). Von Hand
 * übertragen, COVID-19 ausgenommen. Impfberatung, Aufschläge und
 * Satzungsleistungen führt die Anlage nicht. Rotavirus: höchstens 19,00 € je
 * Impfzyklus.
 */
export const KVSH_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvsh',
  quelle: 'Impfvereinbarung der KV Schleswig-Holstein, Anlage 1 „Impfleistungen und Vergütung" (gültig ab 01.10.2026)',
  kurzquelle: 'Impfvereinbarung der KVSH, Anlage 1',
  nummernart: 'Nr.',
  stand: '01.10.2026',
  adresse: 'https://www.kvsh.de/fileadmin/user_upload/dokumente/Praxis/Verordnungen/Impfen/Impfziffern_ab_22.10.2026.pdf',
  ziffern: ausKatalog({
    preise: {
      einfach: 950, influenza: 1079, hpv: 950, menb: 1166, menacwy: 950, rsv: 950, mpox: 950, rota: 950, chikungunya: 950,
      zweifach: 950, dtap: 1300, mmr: 1300, tdipv: 1300, tdap: 1300, tdapipv: 1300, mmrv: 1300, fuenffach: 1300, sechsfach: 2218,
    },
  }),
}
