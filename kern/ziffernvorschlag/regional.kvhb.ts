import { ausKatalog, einzelziffern } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Bremen.
 *
 * Quellen: „Rahmenvereinbarung Schutzimpfungen", Anlage 1, Stand 01.09.2026
 * (Standard- und Indikationsimpfungen); berufliche Indikationen und die
 * Satzungsimpfungen der BKK und der Knappschaft aus der „Regionalen
 * Pseudo-Nrn.-Gebührenordnung" der KVHB, Stand 01.10.2026 (vorläufig). Von Hand
 * übertragen, COVID-19 ausgenommen. Chikungunya und Dengue führt keine der
 * beiden Listen.
 */
export const KVHB_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvhb',
  quelle: 'Rahmenvereinbarung Schutzimpfungen der KV Bremen, Anlage 1 (Stand 01.09.2026); Regionale Pseudo-Nrn.-Gebührenordnung (Stand 01.10.2026)',
  kurzquelle: 'Rahmenvereinbarung Schutzimpfungen der KVHB, Anlage 1',
  nummernart: 'Nr.',
  stand: '01.09.2026',
  adresse: 'https://www.kvhb.de/fileadmin/kvhb/pdf/Vertrag/impfvereinbarung-ziffern.pdf',
  ziffern: [
    ...ausKatalog({
      preise: {
        einfach: 1000, influenza: 1000, hpv: 1000, menb: 1300, menacwy: 1000, rsv: 1000, mpox: 1000, rota: 1000, chikungunya: null,
        zweifach: 1000, dtap: 1300, mmr: 1300, tdipv: 1300, tdap: 1300, tdapipv: 1300, mmrv: 1300, fuenffach: 1369, sechsfach: 2357,
      },
      ohne: ['89139', '89136', '89135V', '89135W'],
    }),
    ...einzelziffern([
      ['89114', 'Impfung Meningokokken C (Konjugatimpfstoff) — Standardimpfung', 1000],
      ['89601', 'Reiseimpfung Cholera (Satzungsleistung BKK)', 1500],
      ['89602', 'Reiseimpfung FSME (Satzungsleistung BKK)', 1500],
      ['89603', 'Reiseimpfung Gelbfieber (Satzungsleistung BKK)', 1500],
      ['89604', 'Reiseimpfung Hepatitis A (Satzungsleistung BKK)', 1500],
      ['89605', 'Reiseimpfung Hepatitis B (Satzungsleistung BKK)', 1500],
      ['89606', 'Reiseimpfung Meningokokken (Satzungsleistung BKK)', 1500],
      ['89607', 'Reiseimpfung Tollwut (Satzungsleistung BKK)', 1500],
      ['89608', 'Reiseimpfung Typhus (Satzungsleistung BKK)', 1500],
      ['89609', 'Reiseimpfung Hepatitis A und B (Satzungsleistung BKK)', 2100],
      ['89610', 'Reiseimpfung Hepatitis A und Typhus (Satzungsleistung BKK)', 2100],
      ['89620', 'Reiseimpfung Cholera (Satzungsleistung Knappschaft)', 1500],
      ['89621', 'Reiseimpfung FSME (Satzungsleistung Knappschaft)', 1500],
      ['89622', 'Reiseimpfung Hepatitis A (Satzungsleistung Knappschaft)', 1500],
      ['89623', 'Reiseimpfung Hepatitis B (Satzungsleistung Knappschaft)', 1500],
      ['89624', 'Reiseimpfung Hepatitis A und B (Satzungsleistung Knappschaft)', 2100],
      ['89625', 'Malariaprophylaxe (Satzungsleistung Knappschaft)', 1500],
      ['89626', 'Reiseimpfung Meningokokken (Satzungsleistung Knappschaft)', 1500],
      ['89627', 'Reiseimpfung Tollwut (Satzungsleistung Knappschaft)', 1500],
      ['89628', 'Reiseimpfung Typhus und Hepatitis A (Satzungsleistung Knappschaft)', 2100],
      ['89629', 'Reiseimpfung Typhus (Satzungsleistung Knappschaft)', 1500],
    ]),
  ],
}
