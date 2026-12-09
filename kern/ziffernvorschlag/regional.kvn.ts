import { REISE, einzelziffern, entfalteImpfungen, type Impfgruppe } from './regional.impfung'
import type { Regionalverzeichnis } from './regionaltypen'

/**
 * Die Impfziffern der KV Niedersachsen.
 *
 * ── Quelle und Stand ────────────────────────────────────────────────────────
 * „Aufstellung der KV-internen Gebührenordnungspositionen in Niedersachsen",
 * 3. Quartal 2026, Stand 21.10.2026, Abschnitt Impfungen (Beträge „neu ab
 * 1/2026", 89140 neu ab 18.02.2026). Grundlage ist die GKV-Impfvereinbarung
 * Niedersachsen mit Anlage 1 und ihren Änderungen. Von Hand übertragen —
 * wird NICHT von selbst aktualisiert; die KVN stellt die Aufstellung je
 * Quartal neu ein.
 *
 * Nicht übernommen: COVID-19 (88xxx, Impfstoff-abhängig). Eine Impfberatung
 * als eigene Nummer oder einen Reiseaufschlag führt die Aufstellung nicht.
 * Die Kennzeichnungen 99097/99098 (Behandlungsfall DMP DM 1/2) sind keine
 * Impfziffern und stehen hier nicht.
 */

const IMPFVEREINBARUNG: readonly Impfgruppe[] = [
  // ── Einfachimpfungen ─────────────────────────────────────────────────────
  ['89135', 'AB', 'Affenpocken (Mpox) — Indikationsimpfung', 1068],
  ['89135', 'VW', `Affenpocken (Mpox) — ${REISE}`, 1068],
  ['89139', 'Y', `Chikungunya — ${REISE}`, 1068],
  ['89130', 'VWX', `Cholera — ${REISE}`, 949],
  ['89136', 'VW', `Dengue — ${REISE}`, 949],
  ['89100', 'ABR', 'Diphtherie — Standardimpfung, bis 17 Jahre', 949],
  ['89101', 'ABR', 'Diphtherie — Indikationsimpfung', 949],
  ['89102', 'ABR', 'Frühsommer-Meningoenzephalitis (FSME) — Indikationsimpfung', 949],
  ['89102', 'VWX', `Frühsommer-Meningoenzephalitis (FSME) — ${REISE}`, 949],
  ['89131', 'YX', `Gelbfieber — ${REISE}`, 949],
  ['89103', 'AB', 'Haemophilus influenzae b (Hib) — Standardimpfung, Säuglinge und Kleinkinder', 949],
  ['89104', 'AB', 'Haemophilus influenzae b (Hib) — Indikationsimpfung', 949],
  ['89105', 'ABR', 'Hepatitis A — Indikationsimpfung', 949],
  ['89105', 'VWX', `Hepatitis A — ${REISE}`, 949],
  ['89106', 'AB', 'Hepatitis B — Standardimpfung, bis 17 Jahre', 949],
  ['89107', 'ABR', 'Hepatitis B — Indikationsimpfung', 949],
  ['89107', 'VWX', `Hepatitis B — ${REISE}`, 949],
  ['89108', 'ABR', 'Hepatitis B — Dialysepatienten', 949],
  ['89128', 'AB', 'Herpes zoster (Gürtelrose) — Standardimpfung, ab 60 Jahre', 949],
  ['89129', 'AB', 'Herpes zoster (Gürtelrose) — Indikationsimpfung, ab 18 Jahre', 949],
  ['89110', 'AB', 'Humane Papillomviren (HPV) — 9 bis 17 Jahre', 949],
  ['89111', '-', 'Influenza (Grippe) — Standardimpfung, ab 60 Jahre', 1068],
  ['89112', '-', 'Influenza (Grippe) — Indikationsimpfung', 1068],
  ['89112', 'Y', `Influenza (Grippe) — ${REISE}`, 1068],
  ['89134', 'VWX', `Japanische Enzephalitis — ${REISE}`, 949],
  ['89113', 'AB', 'Masern — Standardimpfung, Kinder', 949],
  ['89113', '-', 'Masern — Standardimpfung, Erwachsene', 949],
  ['89113', 'VW', `Masern — ${REISE}`, 949],
  ['89115', 'ABR', 'Meningokokken (ACWY und/oder B) — Indikationsimpfung', 949],
  ['89115', 'VWX', `Meningokokken — ${REISE}`, 949],
  ['89116', 'AB', 'Meningokokken B — Standardimpfung, Kinder', 1200],
  ['89140', '-', 'Meningokokken A, C, W, Y — Standardimpfung', 1039],
  ['89118', 'AB', 'Pneumokokken-Konjugatimpfstoff — Standardimpfung, Kinder bis 24 Monate', 949],
  ['89119', '-', 'Pneumokokken — Standardimpfung, ab 60 Jahre', 949],
  ['89120', '-', 'Pneumokokken — Indikationsimpfung', 949],
  ['89120', 'V', `Pneumokokken — ${REISE}`, 949],
  ['89121', 'ABR', 'Poliomyelitis (Kinderlähmung) — Standardimpfung, bis 17 Jahre', 949],
  ['89122', 'ABR', 'Poliomyelitis (Kinderlähmung) — Indikationsimpfung', 949],
  ['89122', 'VWX', `Poliomyelitis (Kinderlähmung) — ${REISE}`, 949],
  ['89137', '-', 'Respiratorische Synzytial-Viren (RSV) — Standardimpfung, ab 75 Jahre', 1068],
  ['89138', '-', 'Respiratorische Synzytial-Viren (RSV) — Indikationsimpfung, ab 60 Jahre', 1068],
  ['89127', 'AB', 'Rotavirus', 949],
  ['89124', 'ABR', 'Tetanus (Wundstarrkrampf)', 949],
  ['89132', 'VWX', `Tollwut — ${REISE}`, 949],
  ['89133', 'Y', `Typhus (Injektion) — ${REISE}`, 949],
  ['89133', 'VW', `Typhus (oral) — ${REISE}`, 949],
  ['89125', 'AB', 'Varizellen (Windpocken) — Standardimpfung, bis 17 Jahre', 949],
  ['89126', 'AB', 'Varizellen (Windpocken) — Indikationsimpfung', 949],
  ['89126', 'VW', `Varizellen (Windpocken) — ${REISE}`, 949],
  // ── Zweifachimpfungen ────────────────────────────────────────────────────
  ['89201', 'ABR', 'Diphtherie, Tetanus (Td)', 1025],
  ['89202', 'ABR', 'Hepatitis A und Hepatitis B (HA-HB)', 1025],
  ['89202', 'VWX', `Hepatitis A und Hepatitis B (HA-HB) — ${REISE}`, 1025],
  // ── Dreifachimpfungen ────────────────────────────────────────────────────
  ['89300', 'AB', 'Diphtherie, Pertussis, Tetanus (DTaP)', 1320],
  ['89301', 'AB', 'Masern, Mumps, Röteln (MMR)', 1320],
  ['89301', 'VW', `Masern, Mumps, Röteln (MMR) — ${REISE}`, 1320],
  ['89302', '-R', 'Diphtherie, Tetanus, Poliomyelitis (Td-IPV)', 1320],
  ['89303', '-R', 'Diphtherie, Pertussis (Keuchhusten), Tetanus (Tdap)', 1320],
  ['89303', 'Y', `Diphtherie, Pertussis (Keuchhusten), Tetanus (Tdap) — ${REISE}`, 1320],
  // ── Vierfachimpfungen ────────────────────────────────────────────────────
  ['89400', '-R', 'Diphtherie, Pertussis (Keuchhusten), Tetanus, Poliomyelitis (Tdap-IPV)', 1471],
  ['89401', 'AB', 'Masern, Mumps, Röteln, Varizellen (MMRV)', 1471],
  ['89401', 'VW', `Masern, Mumps, Röteln, Varizellen (MMRV) — ${REISE}`, 1471],
  // ── Fünf- und Sechsfachimpfungen ─────────────────────────────────────────
  ['89500', 'AB', 'Fünffachimpfung: Diphtherie, Pertussis, Tetanus, Poliomyelitis, Hib (DTaP-IPV-Hib)', 1714],
  ['89600', 'AB', 'Sechsfachimpfung (DTaP-IPV-Hib-HB)', 2157],
]

/** HPV-Satzungsleistung der AOK und die serologische Testung (ab 01.01.2026). */
const EINZELN: readonly (readonly [string, string, number | null])[] = [
  ['89110C', 'Impfung Humane Papillomviren (HPV) — 18 bis 26 Jahre, erste Dosis (nur AOK Niedersachsen)', 1602],
  ['89110D', 'Impfung Humane Papillomviren (HPV) — 18 bis 26 Jahre, letzte Dosis (nur AOK Niedersachsen)', 1602],
  ['89040A', 'Serologische Testung zur Impfung — ärztliche Leistung, vor der Impfung', 1031],
  ['89040B', 'Serologische Testung zur Impfung — ärztliche Leistung, Kontrolle nach der Impfung', 1031],
  ['89041A', 'Serologische Testung zur Impfung — laborärztliche Leistung, vor der Impfung', 282],
  ['89041B', 'Serologische Testung zur Impfung — laborärztliche Leistung, Kontrolle nach der Impfung', 282],
  ['89042A', 'Serologische Testung zur Impfung — Sachkosten, vor der Impfung', 233],
  ['89042B', 'Serologische Testung zur Impfung — Sachkosten, Kontrolle nach der Impfung', 233],
]

export const KVN_VERZEICHNIS: Regionalverzeichnis = {
  region: 'kvn',
  quelle: 'Aufstellung der KV-internen Gebührenordnungspositionen in Niedersachsen, 3. Quartal 2026, Abschnitt Impfungen',
  kurzquelle: 'KV-interne GOP der KV Niedersachsen',
  nummernart: 'GOP',
  stand: '21.10.2026',
  adresse: 'https://www.kvn.de/media/Mitglieder/Abrechnung+und+Honorar/KVN-interne+GOP/KVN-interne+GOP_+3_+Quartal+2026.pdf',
  ziffern: [...entfalteImpfungen(IMPFVEREINBARUNG), ...einzelziffern(EINZELN)],
}
