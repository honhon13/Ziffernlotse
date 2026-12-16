import { REISE, einzelziffern, entfalteImpfungen, type Impfgruppe } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Nordrhein.
 *
 * ── Quelle und Stand ────────────────────────────────────────────────────────
 * Anlage 2 zur Änderungs-/Ergänzungsvereinbarung zum Vertrag über die
 * Durchführung von Schutzimpfungen (KV Nordrhein, Version 1.0 vom 01.07.2026,
 * Vergütungen ab 01.01.2026; Meningokokken ACWY 89140 ab 15.07.2026);
 * Impfberatung 89090 und Reiseaufschlag 89080 nach der „Übersicht der
 * Einzelleistungen" der KVNO, Stand 26.10.2026. Von Hand übertragen — wird
 * NICHT von selbst aktualisiert.
 *
 * Nicht übernommen: COVID-19 (eigener Abschnitt, Impfstoff-abhängig).
 * Satzungsleistungen einzelner Kassen führt die Anlage nicht.
 */

const IMPFVEREINBARUNG: readonly Impfgruppe[] = [
  // ── Einfachimpfungen ─────────────────────────────────────────────────────
  ['89135', 'AB', 'Affenpocken (Mpox) — Indikationsimpfung', 1027],
  ['89135', 'VW', `Affenpocken (Mpox) — ${REISE}`, 1027],
  ['89139', 'Y', `Chikungunya — ${REISE}`, 921],
  ['89130', 'VWX', `Cholera — ${REISE}`, 921],
  ['89136', 'VW', `Dengue — ${REISE}`, 921],
  ['89100', 'ABR', 'Diphtherie — Standardimpfung, bis 17 Jahre', 921],
  ['89101', 'ABR', 'Diphtherie — Indikationsimpfung', 921],
  ['89102', 'ABR', 'Frühsommer-Meningoenzephalitis (FSME) — Indikationsimpfung', 921],
  ['89102', 'VWX', `Frühsommer-Meningoenzephalitis (FSME) — ${REISE}`, 921],
  ['89131', 'YX', `Gelbfieber — ${REISE}`, 921],
  ['89103', 'AB', 'Haemophilus influenzae b (Hib) — Standardimpfung, Säuglinge und Kleinkinder', 921],
  ['89104', 'AB', 'Haemophilus influenzae b (Hib) — Indikationsimpfung', 921],
  ['89105', 'ABR', 'Hepatitis A — Indikationsimpfung', 921],
  ['89105', 'VWX', `Hepatitis A — ${REISE}`, 921],
  ['89106', 'AB', 'Hepatitis B — Standardimpfung, bis 17 Jahre', 921],
  ['89107', 'ABR', 'Hepatitis B — Indikationsimpfung', 921],
  ['89107', 'VWX', `Hepatitis B — ${REISE}`, 921],
  ['89108', 'ABR', 'Hepatitis B — Dialysepatienten', 921],
  ['89128', 'AB', 'Herpes zoster (Gürtelrose) — Standardimpfung, ab 60 Jahre', 921],
  ['89129', 'AB', 'Herpes zoster (Gürtelrose) — Indikationsimpfung, ab 18 Jahre', 921],
  ['89110', 'AB', 'Humane Papillomviren (HPV) — 9 bis 17 Jahre', 1027],
  ['89111', '-', 'Influenza (Grippe) — Standardimpfung, ab 60 Jahre', 1109],
  ['89112', '-', 'Influenza (Grippe) — Indikationsimpfung', 1109],
  ['89112', 'Y', `Influenza (Grippe) — ${REISE}`, 1109],
  ['89134', 'VWX', `Japanische Enzephalitis — ${REISE}`, 921],
  ['89113', 'AB', 'Masern — Standardimpfung, Kinder ab 11 Monaten', 921],
  ['89113', '-', 'Masern — Standardimpfung, Erwachsene', 921],
  ['89113', 'VW', `Masern — ${REISE}`, 921],
  ['89115', 'ABR', 'Meningokokken — Indikationsimpfung', 921],
  ['89115', 'VWX', `Meningokokken — ${REISE}`, 921],
  ['89116', 'AB', 'Meningokokken B — Standardimpfung, Kinder bis 4 Jahre', 1316],
  ['89140', '-', 'Meningokokken A, C, W, Y — Standardimpfung, 12 bis 14 Jahre (Nachholung bis 24 Jahre)', 1027],
  ['89118', 'AB', 'Pneumokokken-Konjugatimpfstoff — Standardimpfung, Kinder bis 24 Monate', 921],
  ['89119', '-', 'Pneumokokken — Standardimpfung, ab 60 Jahre', 921],
  ['89120', '-', 'Pneumokokken — Indikationsimpfung', 921],
  ['89120', 'V', `Pneumokokken — ${REISE}`, 921],
  ['89121', 'ABR', 'Poliomyelitis (Kinderlähmung) — Standardimpfung, bis 17 Jahre', 921],
  ['89122', 'ABR', 'Poliomyelitis (Kinderlähmung) — Indikationsimpfung', 921],
  ['89122', 'VWX', `Poliomyelitis (Kinderlähmung) — ${REISE}`, 921],
  ['89137', '-', 'Respiratorische Synzytial-Viren (RSV) — Standardimpfung, ab 75 Jahre', 1062],
  ['89138', '-', 'Respiratorische Synzytial-Viren (RSV) — Indikationsimpfung, ab 60 Jahre', 1062],
  ['89127', 'AB', 'Rotavirus', 921],
  ['89123', '-', 'Röteln — Erwachsene', 921],
  ['89124', 'ABR', 'Tetanus (Wundstarrkrampf)', 921],
  ['89132', 'VWX', `Tollwut — ${REISE}`, 921],
  ['89133', 'Y', `Typhus (Injektion) — ${REISE}`, 921],
  ['89133', 'VW', `Typhus (oral) — ${REISE}`, 921],
  ['89125', 'AB', 'Varizellen (Windpocken) — Standardimpfung, bis 17 Jahre', 921],
  ['89126', 'AB', 'Varizellen (Windpocken) — Indikationsimpfung', 921],
  ['89126', 'VW', `Varizellen (Windpocken) — ${REISE}`, 921],
  // ── Zweifachimpfungen ────────────────────────────────────────────────────
  ['89201', 'ABR', 'Diphtherie, Tetanus (Td)', 1184],
  ['89202', 'ABR', 'Hepatitis A und Hepatitis B (HA-HB)', 1184],
  ['89202', 'VWX', `Hepatitis A und Hepatitis B (HA-HB) — ${REISE}`, 1184],
  // ── Dreifachimpfungen ────────────────────────────────────────────────────
  ['89300', 'AB', 'Diphtherie, Pertussis, Tetanus (DTaP)', 1184],
  ['89301', 'AB', 'Masern, Mumps, Röteln (MMR)', 1184],
  ['89301', 'VW', `Masern, Mumps, Röteln (MMR) — ${REISE}`, 1184],
  ['89302', '-R', 'Diphtherie, Tetanus, Poliomyelitis (Td-IPV)', 1184],
  ['89303', '-R', 'Diphtherie, Pertussis (Keuchhusten), Tetanus (Tdap)', 1184],
  ['89303', 'Y', `Diphtherie, Pertussis (Keuchhusten), Tetanus (Tdap) — ${REISE}`, 1184],
  // ── Vierfachimpfungen ────────────────────────────────────────────────────
  ['89400', '-R', 'Diphtherie, Pertussis (Keuchhusten), Tetanus, Poliomyelitis (Tdap-IPV)', 1370],
  ['89401', 'AB', 'Masern, Mumps, Röteln, Varizellen (MMRV)', 1370],
  ['89401', 'VW', `Masern, Mumps, Röteln, Varizellen (MMRV) — ${REISE}`, 1370],
  // ── Fünf- und Sechsfachimpfungen ─────────────────────────────────────────
  ['89500', 'AB', 'Fünffachimpfung: Diphtherie, Pertussis, Tetanus, Poliomyelitis, Hib (DTaP-IPV-Hib)', 1618],
  ['89600', 'AB', 'Sechsfachimpfung (DTaP-IPV-Hib-HB)', 2429],
]

const EINZELN: readonly (readonly [string, string, number | null])[] = [
  ['89090', 'Impfberatung als alleinige Leistung', 400],
  [
    '89080',
    'Vergütungsaufschlag zur Einfachimpfung gegen Chikungunya, Cholera, Dengue, Gelbfieber, Japanische Enzephalitis, Tollwut oder Typhus — nur bei beruflich oder durch die Ausbildung bedingter Auslandsreise',
    354,
  ],
]

export const KVNO_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvno',
  quelle: 'Vertrag über die Durchführung von Schutzimpfungen der KV Nordrhein, Anlage 2 (Version 1.0 vom 01.07.2026)',
  kurzquelle: 'Impfvereinbarung der KV Nordrhein, Anlage 2',
  nummernart: 'SNR',
  stand: '01.07.2026',
  adresse: 'https://www.kvno.de/fileadmin/shared/pdf/online/amtliche_bekanntmachungen/2026/20260714_anlage_2_impfen.pdf',
  ziffern: [...entfalteImpfungen(IMPFVEREINBARUNG), ...einzelziffern(EINZELN)],
}
