import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Bayerns — NOCH NICHT HINTERLEGT.
 *
 * Auch die KVB rechnet Schutzimpfungen mit 89…-Nummern ab, Buchstaben und
 * Vergütungen weichen aber von Westfalen-Lippe ab (Impfvereinbarung Bayern,
 * Anlage 1: meist 8,00 €, eigene Nummern wie 89112Z, 89400E/K; keine
 * Impfberatung 89999N). Die aktuelle Liste „Abrechnungsnummern
 * Schutzimpfungen" steht nur im Mitgliederbereich der KVB; öffentlich ist
 * lediglich eine Lesefassung von 2023. Geraten wird nichts: Bis die aktuelle
 * Liste übertragen ist, bleibt das Verzeichnis leer, die Impfregeln gelten in
 * Bayern nicht, und die Ziffernsuche bietet keine bayerischen Impfziffern an.
 */
export const KVB_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvb',
  quelle: 'Abrechnungsnummern Schutzimpfungen der KVB (noch nicht hinterlegt)',
  kurzquelle: 'Abrechnungsnummern Schutzimpfungen der KVB',
  nummernart: 'Nr.',
  stand: null,
  adresse: null,
  ziffern: [],
}
