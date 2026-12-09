import { ausKatalog, einzelziffern } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Sachsen — OHNE Vergütung.
 *
 * Quelle: „Gesamtübersicht Schutzimpfungen" der KV Sachsen, Stand 20.07.2026.
 * Die Übersicht nennt Nummern, Kassen und Bezugsweg, aber keine Beträge.
 * Sachsen kennt eigene Satzungsimpfungen mit „S" (sächsische Empfehlungen
 * über die STIKO hinaus) — welche Kasse sie trägt, steht in der Bezeichnung.
 * Weggelassen, weil die Übersicht sie nicht führt: Diphtherie- und
 * Tetanus-Einzelimpfstoffe (89100, 89101, 89124) und Masern-Einzelimpfstoff
 * (89113). Die Reiseimpfungen einzelner Kassen (998…) fehlen ebenfalls.
 */
const SATZUNG = (titel: string, kassen: string): string => `Impfung ${titel} — sächsische Satzungsimpfung (${kassen})`

export const KVS_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvs',
  quelle: 'KV Sachsen, Gesamtübersicht Schutzimpfungen (Stand 20.07.2026), Nummern ohne Vergütung',
  kurzquelle: 'Gesamtübersicht Schutzimpfungen der KV Sachsen',
  nummernart: 'Nr.',
  stand: '20.07.2026',
  adresse: 'https://www.kvsachsen.de/fileadmin/KV-Sachsen_Website/01_Praxen/Verordnungen/Impfen/260721_Gesamtuebersicht_Schutzimpfungen.pdf',
  ziffern: [
    ...ausKatalog({ preise: null, ohne: ['89100', '89101', '89124', '89113'] }),
    ...einzelziffern([
      ['89102S', SATZUNG('FSME', 'AOK PLUS, IKK classic, Heilfürsorge'), null],
      ['89105S', SATZUNG('Hepatitis A', 'AOK PLUS, Ersatzkassen, IKK classic'), null],
      ['89106S', SATZUNG('Hepatitis B, seronegativ über 18 Jahre', 'AOK PLUS, Ersatzkassen, IKK classic'), null],
      ['89111S', SATZUNG('Influenza, Kinder und Erwachsene bis 60 Jahre', 'AOK PLUS, IKK classic, TK, BARMER, KKH, Knappschaft, DAK, Heilfürsorge'), null],
      ['89112S', SATZUNG('Influenza nasal, 2 bis 6 Jahre', 'AOK PLUS, KKH, BARMER, Knappschaft'), null],
      ['89114Z', SATZUNG('Meningokokken B, 5 bis 18 Jahre', 'AOK PLUS, BARMER, DAK, Knappschaft'), null],
      ['89121S', SATZUNG('Poliomyelitis, alle 10 Jahre', 'AOK PLUS, IKK classic, Ersatzkassen, Heilfürsorge'), null],
      ['89202S', SATZUNG('Hepatitis A und B, seronegativ', 'AOK PLUS, Ersatzkassen, IKK classic'), null],
      ['89301S', SATZUNG('Masern, Mumps, Röteln', 'AOK PLUS, Ersatzkassen, IKK classic, Heilfürsorge'), null],
      ['89302S', SATZUNG('Diphtherie, Tetanus, Poliomyelitis', 'AOK PLUS, Ersatzkassen, Knappschaft, Heilfürsorge'), null],
      ['89303S', SATZUNG('Diphtherie, Pertussis, Tetanus, alle 10 Jahre', 'AOK PLUS, Ersatzkassen, IKK classic, Heilfürsorge'), null],
      ['89400S', SATZUNG('Diphtherie, Pertussis, Tetanus, Poliomyelitis', 'AOK PLUS, Ersatzkassen, IKK classic, Heilfürsorge, Knappschaft'), null],
      ['99791', SATZUNG('Humane Papillomviren (HPV) ab 18 Jahre', 'AOK PLUS, IKK classic; Heilfürsorge 18 bis 26 Jahre'), null],
      ['99793', SATZUNG('Herpes zoster über 50 Jahre', 'Heilfürsorge, AOK PLUS'), null],
    ]),
  ],
}
