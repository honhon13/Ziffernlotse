import { ausKatalog, einzelziffern } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Thüringen.
 *
 * Quelle: Anlage 2 zur Impfvereinbarung zwischen der KVT und den
 * Krankenkassen in Thüringen, 12. Nachtrag vom 27.04.2026 — Vergütung 2026.
 * Für 2027 nennt die Anlage höhere Beträge: zum 01.01.2027 nachziehen.
 * Thüringen zahlt die letzte Dosis (B/W) höher als die erste. Von Hand
 * übertragen, COVID-19 ausgenommen.
 */
const EINFACH = { '*': 902, B: 1290, W: 1290 }

export const KVT_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvt',
  quelle: 'Impfvereinbarung der KV Thüringen, Anlage 2 (12. Nachtrag vom 27.04.2026), Vergütung 2026',
  kurzquelle: 'Impfvereinbarung der KVT, Anlage 2',
  nummernart: 'Nr.',
  stand: '27.04.2026',
  adresse: 'https://www.kv-thueringen.de/fileadmin/media2/Vertragswesen/Impfvereinbarung/Impfvereinbarung_Anlage_2.pdf',
  ziffern: [
    ...ausKatalog({
      preise: {
        einfach: EINFACH, influenza: 1165, hpv: EINFACH, menb: EINFACH, menacwy: 902, rsv: 1043, mpox: { '*': 1043, B: 1372, W: 1372 }, rota: EINFACH,
        chikungunya: 902, zweifach: { '*': 1358, B: 1742, W: 1742 }, dtap: { '*': 1596, B: 1982 }, mmr: { '*': 1823, B: 2210, W: 2210 },
        tdipv: 1582, tdap: 1596, tdapipv: 1582, mmrv: { '*': 1899, B: 2285, W: 2285 }, fuenffach: { '*': 1732, B: 2118 }, sechsfach: { '*': 2786, B: 3172 },
      },
    }),
    ...einzelziffern([
      ['89011', 'Zuschlag Meningokokken B-Standardimpfung (bei 89600A, 89116A und 89118A am selben Tag) — setzt die KVT selbst zu, nicht eintragen', 745],
    ]),
  ],
}
