import { REISE, einzelziffern, entfalteImpfungen, type Impfgruppe } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Hessen.
 *
 * ── Quelle und Stand ────────────────────────────────────────────────────────
 * „Hessenspezifische Gebührenordnungspositionen 3/2026" der KV Hessen,
 * Abschnitt Schutzimpfungen, Stand 30.09.2026; abgeglichen mit der Anlage
 * „Dokumentationsziffern und Vergütung" zur Hessischen Impfvereinbarung
 * (gültig ab 01.01.2026). Von Hand übertragen — wird NICHT von selbst
 * aktualisiert. Die KV Hessen stellt die Liste je Quartal neu ein.
 *
 * Nicht übernommen: COVID-19 (88346 ff., Impfstoff-abhängig, wechselt häufig).
 * Eine Impfberatung als eigene Nummer oder einen Reiseaufschlag führt die
 * hessische Liste nicht.
 */

const IMPFVEREINBARUNG: readonly Impfgruppe[] = [
  // ── Einfachimpfungen ─────────────────────────────────────────────────────
  ['89130', 'VWX', `Cholera — ${REISE}`, 843],
  ['89139', 'Y', `Chikungunya — ${REISE}`, 1109],
  ['89136', 'VW', `Dengue — ${REISE}`, 843],
  ['89100', 'ABR', 'Diphtherie — Standardimpfung, bis 17 Jahre', 843],
  ['89101', 'ABR', 'Diphtherie — Indikationsimpfung', 843],
  ['89102', 'ABR', 'Frühsommer-Meningoenzephalitis (FSME) — Indikationsimpfung', 1109],
  ['89102', 'VWX', `Frühsommer-Meningoenzephalitis (FSME) — ${REISE}`, 1109],
  ['89131', 'YX', `Gelbfieber — ${REISE} (nur Gelbfieber-Impfstellen)`, 843],
  ['89103', 'AB', 'Haemophilus influenzae b (Hib) — Standardimpfung, bis 4 Jahre', 843],
  ['89104', 'AB', 'Haemophilus influenzae b (Hib) — Indikationsimpfung', 843],
  ['89105', 'ABR', 'Hepatitis A — Indikationsimpfung', 843],
  ['89105', 'VWX', `Hepatitis A — ${REISE}`, 843],
  ['89106', 'AB', 'Hepatitis B — Standardimpfung, bis 17 Jahre', 843],
  ['89107', 'ABR', 'Hepatitis B — Indikationsimpfung', 843],
  ['89107', 'VWX', `Hepatitis B — ${REISE}`, 843],
  ['89108', 'ABR', 'Hepatitis B — Dialysepatienten', 843],
  ['89128', 'AB', 'Herpes zoster (Gürtelrose) — Standardimpfung, ab 60 Jahre', 1109],
  ['89129', 'AB', 'Herpes zoster (Gürtelrose) — Indikationsimpfung, ab 18 Jahre', 1109],
  ['89111', '-', 'Influenza (Grippe) — Standardimpfung, ab 60 Jahre', 1109],
  ['89112', '-', 'Influenza (Grippe) — Indikationsimpfung', 1109],
  ['89112', 'Y', `Influenza (Grippe) — ${REISE}`, 1109],
  ['89134', 'VWX', `Japanische Enzephalitis — ${REISE}`, 1109],
  ['89113', 'AB', 'Masern — Standardimpfung, Kinder ab 11 Monaten', 843],
  ['89113', '-', 'Masern — Standardimpfung, Erwachsene', 843],
  ['89113', 'VW', `Masern — ${REISE}`, 843],
  ['89115', 'ABR', 'Meningokokken — Indikationsimpfung', 843],
  ['89115', 'VWX', `Meningokokken — ${REISE}`, 843],
  ['89140', '-', 'Meningokokken A, C, W, Y — Standardimpfung', 1109],
  ['89135', 'AV', 'Affenpocken (Mpox) — erste Impfung (Indikation bzw. beruflich/Reise)', 1109],
  ['89135', 'BW', 'Affenpocken (Mpox) — zweite Impfung (Indikation bzw. beruflich/Reise)', 843],
  ['89118', 'AB', 'Pneumokokken-Konjugatimpfstoff — Standardimpfung, Kinder bis 24 Monate', 1109],
  ['89119', '-', 'Pneumokokken — Standardimpfung, ab 60 Jahre', 1109],
  ['89120', '-', 'Pneumokokken — Indikationsimpfung', 1204],
  ['89120', 'V', `Pneumokokken — ${REISE}`, 1109],
  ['89121', 'ABR', 'Poliomyelitis (Kinderlähmung) — Standardimpfung, bis 17 Jahre', 843],
  ['89122', 'ABR', 'Poliomyelitis (Kinderlähmung) — Indikationsimpfung', 843],
  ['89122', 'VWX', `Poliomyelitis (Kinderlähmung) — ${REISE}`, 843],
  ['89137', '-', 'Respiratorische Synzytial-Viren (RSV) — Standardimpfung, ab 75 Jahre', 1109],
  ['89138', '-', 'Respiratorische Synzytial-Viren (RSV) — Indikationsimpfung, ab 60 Jahre', 1109],
  ['89127', 'AB', 'Rotavirus — 2-Dosen-Impfstoff, je Serie', 996],
  ['90127', 'AB', 'Rotavirus — 3-Dosen-Impfstoff, je Serie', 663],
  ['89124', 'ABR', 'Tetanus (Wundstarrkrampf)', 820],
  ['89132', 'VWX', `Tollwut — ${REISE} (nicht nach Exposition)`, 843],
  ['89133', 'Y', `Typhus (Injektion) — ${REISE}`, 843],
  ['89133', 'VW', `Typhus (oral) — ${REISE}`, 843],
  ['89125', 'AB', 'Varizellen (Windpocken) — Standardimpfung, bis 17 Jahre', 843],
  ['89126', 'AB', 'Varizellen (Windpocken) — Indikationsimpfung', 843],
  ['89126', 'VW', `Varizellen (Windpocken) — ${REISE}`, 843],
  // ── Zweifachimpfungen ────────────────────────────────────────────────────
  ['89201', 'ABR', 'Diphtherie, Tetanus (Td)', 843],
  ['89202', 'ABR', 'Hepatitis A und Hepatitis B (HA-HB)', 843],
  ['89202', 'VWX', `Hepatitis A und Hepatitis B (HA-HB) — ${REISE}`, 843],
  // ── Dreifachimpfungen ────────────────────────────────────────────────────
  ['89300', 'AB', 'Diphtherie, Pertussis, Tetanus (DTaP)', 1204],
  ['89301', 'AB', 'Masern, Mumps, Röteln (MMR)', 1926],
  ['89301', 'VW', `Masern, Mumps, Röteln (MMR) — ${REISE}`, 1926],
  ['89302', '-R', 'Diphtherie, Tetanus, Poliomyelitis (Td-IPV)', 1204],
  ['89303', '-R', 'Diphtherie, Pertussis (Keuchhusten), Tetanus (Tdap)', 1204],
  ['89303', 'Y', `Diphtherie, Pertussis (Keuchhusten), Tetanus (Tdap) — ${REISE}`, 1204],
  // ── Vierfachimpfungen ────────────────────────────────────────────────────
  ['89400', '-R', 'Diphtherie, Pertussis (Keuchhusten), Tetanus, Poliomyelitis (Tdap-IPV)', 1204],
  ['89401', 'AB', 'Masern, Mumps, Röteln, Varizellen (MMRV)', 2049],
  ['89401', 'VW', `Masern, Mumps, Röteln, Varizellen (MMRV) — ${REISE}`, 2049],
  // ── Fünf- und Sechsfachimpfungen ─────────────────────────────────────────
  ['89500', 'AB', 'Fünffachimpfung: Diphtherie, Pertussis, Tetanus, Poliomyelitis, Hib (DTaP-IPV-Hib)', 1204],
  ['89600', 'AB', 'Sechsfachimpfung (DTaP-IPV-Hib-HB)', 2530],
]

/** HPV und Meningokokken B: eigene Beträge je Dosis bzw. Schema. */
const EINZELN: readonly (readonly [string, string, number | null])[] = [
  ['89110A', 'Impfung Humane Papillomviren (HPV) — 9 bis 14 Jahre, 2-Dosen-Schema', 1688],
  ['89110B', 'Impfung Humane Papillomviren (HPV) — 3-Dosen-Schema bei spätem Beginn, bis 17 Jahre', 1351],
  ['89116A', 'Impfung Meningokokken B — Standardimpfung, Kinder, erste Dosis', 1351],
  ['89116Z', 'Impfung Meningokokken B — Standardimpfung, Kinder, zweite Dosis', 1109],
  ['89116B', 'Impfung Meningokokken B — Standardimpfung, Kinder, letzte Dosis (einschließlich 1,00 € befristetem Zuschlag)', 1451],
]

export const KVHESSEN_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvhessen',
  quelle: 'Hessenspezifische Gebührenordnungspositionen 3/2026 der KV Hessen, Abschnitt Schutzimpfungen',
  kurzquelle: 'Hessenspezifische GOP der KV Hessen',
  nummernart: 'GOP',
  stand: '30.09.2026',
  adresse: 'https://www.kvhessen.de/fileadmin/user_upload/kvhessen/Mitglieder/Abrechnung_Honorar/Hessen-GOP_2026_Q3.pdf',
  ziffern: [...entfalteImpfungen(IMPFVEREINBARUNG), ...einzelziffern(EINZELN)],
}
