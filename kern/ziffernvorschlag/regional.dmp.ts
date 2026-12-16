import type { Regionalquelle, Regionalziffer } from './regionaltypen'

/**
 * Die DMP-Ziffern der KV Westfalen-Lippe.
 *
 * Wie die Impfziffern stehen sie nicht im EBM: Die DMP-Verträge der KVWL
 * vergüten Dokumentation, Betreuung und Patientenschulungen mit eigenen
 * Symbolnummern. Gilt NUR in Westfalen-Lippe — in Bayern vergibt die KVB die
 * DMP-Nummern selbst, sie stehen nie in der Probeabrechnung.
 *
 * ── Quellen und Stand (von Hand übertragen, nicht automatisch aktualisiert) ──
 * Diabetes Typ 1/2, Wirkung 01.10.2026: Anlage 12 (Dokumentation), Anlage 13
 *   (Betreuungspauschalen DSP, Pädiater, Augenärzte), Anlage 14 (Schulungen).
 *   Die Schulungspauschalen steigen zum 01.10.2027 um je 1,00 €.
 * KHK, Wirkung 01.10.2026: Anlage 7 (Vergütung und Schulungen).
 * Asthma bronchiale und COPD, 01.04.2024: Anlage 9 (Schulungen), Anlage 10
 *   (Vergütung). Die Pauschalen für die vollständige Schulung (91237, 91246)
 *   sind bis 31.12.2026 auf 22,50 € erhöht, danach 15,00 €.
 * Osteoporose, Wirkung 23.02.2024: Anlage 8. Rheumatoide Arthritis, Wirkung
 *   01.09.2025: Anlage 7.
 * Brustkrebs (90221–90225) rechnen nur Gynäkologen ab; die KVWL veröffentlicht
 *   dazu keine Vergütungsanlage — nicht hinterlegt.
 *
 * ── Buchstaben der Schulungen ───────────────────────────────────────────────
 * Ohne Buchstabe: Gruppenschulung, je Unterrichtseinheit (UE) und Person.
 * E Einzelschulung, N Nachschulung, W Wiederholungsschulung (frühestens acht
 * Quartale nach der letzten), T 6. UE bei Verzögerungsinsulin (nur 90247).
 */

const ADRESSE_DMP = 'https://www.kvwl.de/mitglieder/versorgungsmodelle/dmp'
const PDF = 'https://www.kvwl.de/fileadmin/user_upload/pdf/Mitglieder/Rechtsquellen_und_Vertraege/DMP/'
const q = (name: string, stand: string, adresse = ADRESSE_DMP): Regionalquelle => ({ name, stand, adresse })
const DM_DOKU = q('DMP-Vertrag Diabetes der KVWL, Anlage 12 (Vergütung)', '01.10.2026')
const DM_BETREUUNG = q('DMP-Vertrag Diabetes der KVWL, Anlage 13 (Betreuungspauschalen)', '01.10.2026', `${PDF}DMP_Diabetes/ab_1.10.2026/Anlage_13.pdf`)
const DM_SCHULUNG = q('DMP-Vertrag Diabetes der KVWL, Anlage 14 (Patientenschulungen)', '01.10.2026', `${PDF}DMP_Diabetes/ab_1.10.2026/Anlage_14.pdf`)
const KHK = q('DMP-Vertrag KHK der KVWL, Anlage 7 (Vergütung)', '01.10.2026', `${PDF}DMP_KHK/Anlage_7.pdf`)
const ATEM = q('DMP-Vertrag Asthma bronchiale und COPD der KVWL, Anlage 10 (Vergütungen)', '01.04.2024', `${PDF}DMP_Asthma_bronchiale_und_COPD/DMP_Asthma_bronchiale_COPD_Anlage_10_Verguetungen.pdf`)
const ATEM_SCHULUNG = q('DMP-Vertrag Asthma bronchiale und COPD der KVWL, Anlage 9 (Schulungen)', '01.04.2024', `${PDF}DMP_Asthma_bronchiale_und_COPD/DMP_Asthma_bronchiale_COPD_Anlage_9_Schulungen.pdf`)
const OSTEO = q('DMP-Vertrag Osteoporose der KVWL, Anlage 8 (Vergütung)', '23.02.2024')
const RA = q('DMP-Vertrag Rheumatoide Arthritis der KVWL, Anlage 7 (Vergütung)', '01.09.2025')

/** Die Programme. Asthma und COPD teilen sich einen Vertrag, aber nicht die Nummern. */
export type Dmp = 'DM1' | 'DM2' | 'KHK' | 'ASTHMA' | 'COPD' | 'OSTEO' | 'RA'

export interface Dmpprogramm {
  dmp: Dmp
  name: string
  /** Erstdokumentation: einmal, außer nach erneuter Einschreibung. Mit Buchstabe, wo es einen gibt. */
  erst: readonly string[]
  /** Folgedokumentation: je Quartal oder je Halbjahr. */
  folge: readonly string[]
  /**
   * Die Einschreibediagnose (Anfang des ICD-Kodes). Die Verträge verweisen auf
   * die Positivliste der KVWL; die Kodes hier sind die Kapitel der Erkrankung.
   */
  diagnose: readonly string[]
  /** Betreuungspauschale des koordinierenden Arztes, einmal im Behandlungsfall. */
  betreuung?: string
  quelle: Regionalquelle
}

export const DMP_PROGRAMME: readonly Dmpprogramm[] = [
  { dmp: 'DM2', name: 'Diabetes mellitus Typ 2', erst: ['90241'], folge: ['90242'], diagnose: ['E11'], quelle: DM_DOKU },
  { dmp: 'DM1', name: 'Diabetes mellitus Typ 1', erst: ['91111'], folge: ['91112'], diagnose: ['E10'], quelle: DM_DOKU },
  { dmp: 'KHK', name: 'Koronare Herzkrankheit', erst: ['90281'], folge: ['90282'], diagnose: ['I20', 'I21', 'I22', 'I23', 'I24', 'I25'], quelle: KHK },
  { dmp: 'ASTHMA', name: 'Asthma bronchiale', erst: ['91221A'], folge: ['91222A', '91223A'], diagnose: ['J45', 'J46'], quelle: ATEM },
  { dmp: 'COPD', name: 'COPD', erst: ['91221C'], folge: ['91222C', '91223C'], diagnose: ['J44'], quelle: ATEM },
  { dmp: 'OSTEO', name: 'Osteoporose', erst: ['90401', '90403E'], folge: ['90402', '90403F'], diagnose: ['M80', 'M81', 'M82'], betreuung: '90406', quelle: OSTEO },
  { dmp: 'RA', name: 'Rheumatoide Arthritis', erst: ['90310', '90312E'], folge: ['90311', '90312F'], diagnose: ['M05', 'M06'], betreuung: '90320', quelle: RA },
]

/** Wer eine Leistung abrechnen darf, wo der Vertrag es einschränkt. */
export type Schulungsrecht = 'DSP_DQA' | 'DSP_DQA_PAED'
const RECHT: Record<Schulungsrecht, string> = {
  DSP_DQA: 'nur Schwerpunktpraxen (DSP) und diabetologisch besonders qualifizierte Ärzte',
  DSP_DQA_PAED: 'nur Schwerpunktpraxen (DSP), diabetologisch besonders qualifizierte Ärzte und diabetologisch qualifizierte Pädiater',
}

export interface Schulung {
  nummer: string
  dmp: Dmp
  programm: string
  /** Buchstaben neben der Gruppenschulung ohne Buchstaben. */
  varianten: string
  ue: number
  cent: number
  material: string | null
  recht?: Schulungsrecht
  /** Hypertonie-Schulungen dürfen neben einer Diabetes-Schulung stehen. */
  hypertonie?: true
}

/** Die Patientenschulungen aller Programme mit ihrer Materialpauschale. */
export const DMP_SCHULUNGEN: readonly Schulung[] = [
  // ── Diabetes Typ 1 (Anlage 14) ───────────────────────────────────────────
  { nummer: '91114', dmp: 'DM1', programm: 'Behandlungs- und Schulungsprogramm für intensivierte Insulintherapie', varianten: 'ENW', ue: 12, cent: 3000, material: '91115', recht: 'DSP_DQA_PAED' },
  { nummer: '91113', dmp: 'DM1', programm: 'Diabetes-Buch für Kinder (5½ bis 12 Jahre)', varianten: '', ue: 12, cent: 2700, material: '91116' },
  { nummer: '91117', dmp: 'DM1', programm: 'Jugendliche mit Diabetes', varianten: 'ENW', ue: 16, cent: 3000, material: '91117U', recht: 'DSP_DQA_PAED' },
  { nummer: '91118', dmp: 'DM1', programm: 'Behandlungs- und Schulungsprogramm für Patienten mit Hypertonie', varianten: 'ENW', ue: 4, cent: 2700, material: '91119', hypertonie: true },
  { nummer: '91122', dmp: 'DM1', programm: 'Modulare Bluthochdruck-Schulung IPM', varianten: 'W', ue: 4, cent: 2700, material: '91123', hypertonie: true },
  { nummer: '91124', dmp: 'DM1', programm: 'LINDA-Diabetes-Selbstmanagementschulung mit Insulin', varianten: 'ENW', ue: 4, cent: 2700, material: '91125', recht: 'DSP_DQA_PAED' },
  { nummer: '91126', dmp: 'DM1', programm: 'Blutglukosewahrnehmungstraining BGAT III', varianten: 'ENW', ue: 8, cent: 3000, material: '91127', recht: 'DSP_DQA' },
  { nummer: '91128', dmp: 'DM1', programm: 'HyPOS — Hypoglykämie, positives Selbstmanagement', varianten: 'ENW', ue: 5, cent: 3000, material: '91129', recht: 'DSP_DQA_PAED' },
  { nummer: '91130', dmp: 'DM1', programm: 'PRIMAS (Typ-1-Diabetes mit Insulintherapie)', varianten: 'NW', ue: 12, cent: 3000, material: '91131', recht: 'DSP_DQA_PAED' },
  { nummer: '91132', dmp: 'DM1', programm: 'INPUT — Leben mit Diabetes und Insulinpumpe', varianten: 'ENW', ue: 12, cent: 3000, material: '91133', recht: 'DSP_DQA_PAED' },
  { nummer: '91134', dmp: 'DM1', programm: 'CGM-Schulung SPECTRUM für Erwachsene', varianten: 'ENW', ue: 6, cent: 3000, material: '91135', recht: 'DSP_DQA_PAED' },
  { nummer: '91136', dmp: 'DM1', programm: 'CGM-Schulung SPECTRUM für Kinder und Jugendliche', varianten: 'ENW', ue: 6, cent: 3000, material: '91137', recht: 'DSP_DQA_PAED' },
  // ── Diabetes Typ 2 (Anlage 14) ───────────────────────────────────────────
  { nummer: '90244', dmp: 'DM2', programm: 'Behandlungs- und Schulungsprogramm für intensivierte Insulintherapie', varianten: 'ENW', ue: 12, cent: 3000, material: '90245', recht: 'DSP_DQA_PAED' },
  { nummer: '90246', dmp: 'DM2', programm: 'Schulungsprogramm Typ-2-Diabetes mit konventioneller Insulinbehandlung', varianten: 'ENW', ue: 5, cent: 2700, material: '90248' },
  { nummer: '90247', dmp: 'DM2', programm: 'Schulungsprogramm bedarfsgerechte Insulintherapie bei Typ-2-Diabetes', varianten: 'ENWT', ue: 5, cent: 2700, material: '90248' },
  { nummer: '90249', dmp: 'DM2', programm: 'Schulungsprogramm Typ-2-Diabetes ohne Insulin', varianten: 'ENW', ue: 4, cent: 2700, material: '90250' },
  { nummer: '90260', dmp: 'DM2', programm: 'MEDIAS 2 — Mehr Diabetes-Selbstmanagement für Typ 2', varianten: 'NW', ue: 8, cent: 2700, material: '90261' },
  { nummer: '90251', dmp: 'DM2', programm: 'Behandlungs- und Schulungsprogramm für Patienten mit Hypertonie (ZI)', varianten: 'ENW', ue: 4, cent: 2700, material: '90253', hypertonie: true },
  { nummer: '90258', dmp: 'DM2', programm: 'Modulare Bluthochdruck-Schulung IPM', varianten: 'W', ue: 4, cent: 2700, material: '90259', hypertonie: true },
  { nummer: '90265', dmp: 'DM2', programm: 'LINDA-Diabetes-Selbstmanagementschulung ohne Insulin', varianten: 'ENW', ue: 4, cent: 2700, material: '90266' },
  { nummer: '90267', dmp: 'DM2', programm: 'LINDA-Diabetes-Selbstmanagementschulung mit Insulin', varianten: 'ENW', ue: 5, cent: 2700, material: '90268' },
  { nummer: '90269', dmp: 'DM2', programm: 'Diabetes & Verhalten (Typ 2 mit Insulin)', varianten: 'ENW', ue: 10, cent: 3000, material: '90270', recht: 'DSP_DQA_PAED' },
  { nummer: '90272', dmp: 'DM2', programm: 'Blutglukosewahrnehmungstraining BGAT III', varianten: 'ENW', ue: 8, cent: 3000, material: '90273', recht: 'DSP_DQA_PAED' },
  { nummer: '90274', dmp: 'DM2', programm: 'HyPOS — Hypoglykämie, positives Selbstmanagement', varianten: 'ENW', ue: 5, cent: 3000, material: '90275', recht: 'DSP_DQA_PAED' },
  { nummer: '90276', dmp: 'DM2', programm: 'SGS — Strukturiertes Geriatrisches Schulungsprogramm', varianten: 'ENW', ue: 7, cent: 2700, material: '90277' },
  { nummer: '90278', dmp: 'DM2', programm: 'MEDIAS 2 ICT', varianten: 'NW', ue: 12, cent: 3000, material: '90279', recht: 'DSP_DQA_PAED' },
  { nummer: '90350', dmp: 'DM2', programm: 'MEDIAS 2 BOT+SIT+CT (nicht intensivierte Insulintherapie)', varianten: 'ENW', ue: 6, cent: 3000, material: '90351', recht: 'DSP_DQA_PAED' },
  { nummer: '90352', dmp: 'DM2', programm: 'INPUT — Leben mit Diabetes und Insulinpumpe', varianten: 'ENW', ue: 12, cent: 3000, material: '90353', recht: 'DSP_DQA_PAED' },
  { nummer: '90354', dmp: 'DM2', programm: 'CGM-Schulung SPECTRUM für Erwachsene mit Typ-2-Diabetes', varianten: 'ENW', ue: 6, cent: 3000, material: '90355', recht: 'DSP_DQA_PAED' },
  // ── KHK (Anlage 7) ───────────────────────────────────────────────────────
  { nummer: '90283', dmp: 'KHK', programm: 'Behandlungs- und Schulungsprogramm für Patienten mit Hypertonie', varianten: 'ENW', ue: 4, cent: 2700, material: '90284', hypertonie: true },
  { nummer: '90289', dmp: 'KHK', programm: 'Modulare Bluthochdruck-Schulung IPM', varianten: 'ENW', ue: 4, cent: 2700, material: '90290', hypertonie: true },
  { nummer: '90287', dmp: 'KHK', programm: 'SPOG — Schulung zur oralen Gerinnungshemmung', varianten: 'ENW', ue: 4, cent: 2700, material: '90288' },
  { nummer: '90291', dmp: 'KHK', programm: 'Kardio-Fit', varianten: 'ENW', ue: 3, cent: 2700, material: '90292' },
  // ── Asthma bronchiale (Anlage 9) ─────────────────────────────────────────
  { nummer: '91225', dmp: 'ASTHMA', programm: 'Asthmaschulung für Kinder und Jugendliche (AGAS)', varianten: 'EW', ue: 18, cent: 1950, material: '91229' },
  { nummer: '91226', dmp: 'ASTHMA', programm: 'Asthmaschulung der Eltern (AGAS)', varianten: 'EW', ue: 12, cent: 1950, material: '91229' },
  { nummer: '91227', dmp: 'ASTHMA', programm: 'Nachschulung Kinder ab dem 5. Lebensjahr nach 6 Monaten', varianten: '', ue: 1, cent: 1950, material: null },
  { nummer: '91228', dmp: 'ASTHMA', programm: 'Nachschulung Kinder ab dem 5. Lebensjahr nach 12 Monaten', varianten: '', ue: 1, cent: 1950, material: null },
  { nummer: '91245', dmp: 'ASTHMA', programm: 'ASEV — Asthmaschulung der Eltern von Kindern unter 5 Jahren', varianten: '', ue: 13, cent: 1950, material: null },
  { nummer: '91230', dmp: 'ASTHMA', programm: 'AFAS — Fürther Asthmaschulung für Erwachsene', varianten: 'ENW', ue: 6, cent: 2600, material: '91231' },
  // ── COPD (Anlage 9) ──────────────────────────────────────────────────────
  { nummer: '91232', dmp: 'COPD', programm: 'COBRA — Fürther Schulungsprogramm COPD', varianten: 'ENW', ue: 6, cent: 2600, material: '91233' },
  { nummer: '91234', dmp: 'COPD', programm: 'COPD-Schulung Bad Reichenhaller Modell (UE à 120 Minuten)', varianten: 'ENW', ue: 3, cent: 5200, material: '91236' },
  { nummer: '91235', dmp: 'COPD', programm: 'COPD-Schulung ATEM (UE à 90 Minuten)', varianten: 'ENW', ue: 4, cent: 3900, material: '91236' },
  // ── Osteoporose (Anlage 8) ───────────────────────────────────────────────
  { nummer: '90415', dmp: 'OSTEO', programm: 'Patientenprogramm Osteoporose der Orthopädischen Gesellschaft für Osteologie', varianten: 'ENW', ue: 5, cent: 2600, material: '90416' },
  // ── Rheumatoide Arthritis (Anlage 7) ─────────────────────────────────────
  { nummer: '90330', dmp: 'RA', programm: 'StruPIRA — Strukturierte Patienteninformation RA', varianten: 'ENW', ue: 3, cent: 3100, material: '90331' },
  { nummer: '90332', dmp: 'RA', programm: 'Basisschulung RA', varianten: 'ENW', ue: 4, cent: 2250, material: '90333' },
]

/** Materialpauschalen: grundsätzlich einmal je Person. */
const MATERIAL_CENT: Record<string, number> = {
  '91115': 1000, '91116': 2290, '91117U': 10000, '91119': 1000, '91123': 800, '91125': 900, '91127': 1600, '91129': 990,
  '91131': 1790, '91133': 1790, '91135': 1000, '91137': 1000,
  '90245': 1000, '90248': 1000, '90250': 1000, '90261': 1000, '90253': 1000, '90259': 800, '90266': 900, '90268': 1000,
  '90270': 1250, '90273': 1600, '90275': 990, '90277': 2000, '90279': 1000, '90351': 1000, '90353': 1790, '90355': 1000,
  '90284': 1000, '90290': 1000, '90288': 1000, '90292': 1100,
  '91229': 1000, '91231': 1000, '91233': 1000, '91236': 1000,
  '90416': 1290, '90331': 1000, '90333': 1000,
}

const VARIANTE: Record<string, string> = { '': 'Gruppenschulung', E: 'Einzelschulung', N: 'Nachschulung', W: 'Wiederholungsschulung', T: '6. Unterrichtseinheit bei Verzögerungsinsulin' }
const NAME: Record<Dmp, string> = Object.fromEntries(DMP_PROGRAMME.map((p) => [p.dmp, p.name])) as Record<Dmp, string>
const SCHULUNGSQUELLE: Record<Dmp, Regionalquelle> = { DM1: DM_SCHULUNG, DM2: DM_SCHULUNG, KHK, ASTHMA: ATEM_SCHULUNG, COPD: ATEM_SCHULUNG, OSTEO, RA }

/** Die Schulungsnummern (fünfstellig) und die Materialpauschalen. */
export const SCHULUNGSNUMMERN: readonly string[] = DMP_SCHULUNGEN.map((s) => s.nummer)
export const MATERIALPAUSCHALEN: readonly string[] = Object.keys(MATERIAL_CENT)
/** Schulungen, die am Behandlungstag nicht neben 03355/13360 EBM stehen dürfen (CGM). */
export const CGM_SCHULUNGEN: readonly string[] = ['91134', '91136', '90354']
/** BGAT III und HyPOS: nicht nebeneinander (Anlage 14). */
export const BGAT_HYPOS: readonly (readonly [string, string])[] = [['91126', '91128'], ['90272', '90274']]

const suche = (dmp: Dmp) => `DMP Disease-Management-Programm ${NAME[dmp]} ${dmp.startsWith('DM') ? 'Diabetes' : ''}`

function schulungsziffern(): Regionalziffer[] {
  return DMP_SCHULUNGEN.flatMap((s) => {
    const recht = s.recht ? ` (${RECHT[s.recht]})` : ''
    const programm = `DMP ${NAME[s.dmp]}: Schulung ${s.programm}`
    return ['', ...s.varianten].map((b) => ({
      gop: `${s.nummer}${b}`,
      bezeichnung: `${programm} — ${VARIANTE[b]}, je Unterrichtseinheit (${s.ue} UE)${recht}`,
      preisCent: s.cent,
      suchtext: `${suche(s.dmp)} Patientenschulung Schulung ${s.programm} ${VARIANTE[b]}`,
      quelle: SCHULUNGSQUELLE[s.dmp],
    }))
  })
}

function materialziffern(): Regionalziffer[] {
  const zu = new Map<string, Schulung[]>()
  for (const s of DMP_SCHULUNGEN) if (s.material) zu.set(s.material, [...(zu.get(s.material) ?? []), s])
  return MATERIALPAUSCHALEN.map((gop) => {
    const schulungen = zu.get(gop) ?? []
    const programme = schulungen.map((s) => s.programm).join(' / ')
    const dmp = schulungen[0]?.dmp ?? 'DM2'
    return {
      gop,
      bezeichnung: `DMP ${NAME[dmp]}: Materialpauschale zur Schulung ${programme} — grundsätzlich einmal je Person`,
      preisCent: MATERIAL_CENT[gop],
      suchtext: `${suche(dmp)} Materialpauschale Schulungsmaterial ${programme}`,
      quelle: SCHULUNGSQUELLE[dmp],
    }
  })
}

function dokumentationsziffern(): Regionalziffer[] {
  return DMP_PROGRAMME.flatMap((p) => [
    ...p.erst.map((gop) => ({
      gop,
      bezeichnung: `DMP ${p.name} — Erstdokumentation${gop.endsWith('E') ? ' bei Mehrfacheinschreibung' : ''} (einmal, außer nach erneuter Einschreibung)`,
      preisCent: 1000,
      suchtext: `${suche(p.dmp)} Erstdokumentation Einschreibung`,
      quelle: p.quelle,
    })),
    ...p.folge.map((gop) => ({
      gop,
      bezeichnung: `DMP ${p.name} — Folgedokumentation${gop.startsWith('91223') ? ' bei Arztwechsel' : gop.endsWith('F') ? ' bei Mehrfacheinschreibung' : ''} (je Quartal bzw. je Halbjahr)`,
      preisCent: 1000,
      suchtext: `${suche(p.dmp)} Folgedokumentation`,
      quelle: p.quelle,
    })),
  ])
}

// ── Leistungen, die eine Hausarztpraxis nicht abrechnet ─────────────────────
/** Wer sie stattdessen abrechnet — steht in der Bezeichnung und im Hinweis. */
const NUR_DSP = 'nur diabetologische Schwerpunktpraxen (DSP)'
const NUR_PAED = 'nur diabetologisch qualifizierte Pädiater'
const NUR_AUGE = 'nur Augenärzte'
const NUR_FA = (fach: string) => `nur Fachärzte der 2. Versorgungsebene (${fach}) auf Überweisung`

/** [Nummer, Leistung, Cent, wer]. */
type Fremd = readonly [string, string, number, string]

/**
 * Anlage 13 (Diabetes): Betreuungspauschalen der Schwerpunktpraxen, Pädiater und
 * Augenärzte. Je Quartal, Person und Betriebsstätte nur eine (außer
 * Gestationsdiabetes und TCC). „Ü" = überwiesene, „E" = eigene Patienten.
 */
const DSP_GRUNDLAGE: readonly (readonly [string, string])[] = [
  ['', 'Optimierung der Stoffwechsellage und der medikamentösen Therapie'],
  ['F', 'Diabetisches Fußsyndrom Wagner 0'], ['N', 'erneut: Demenz oder schwere neurologische Grunderkrankung'],
  ['I', 'erneut: progrediente Niereninsuffizienz ab Grad 3'], ['D', 'erneut: Beginn der Dialyse'], ['C', 'erneut: Krebserkrankung'],
  ['E', 'erneut: gravierende Einflüsse auf die Stoffwechsellage'], ['A', 'erneut: Apoplex'], ['K', 'erneut: instabile Angina pectoris, Myokardinfarkt'],
  ['V', 'erneut: AVK'], ['W', 'erneut: Diabetisches Fußsyndrom Wagner 0'],
]
const DSP_ERHOEHT: readonly (readonly [string, string])[] = [
  ['B', 'Ersteinstellung Insulinpumpe'], ['C', 'Einstellung AID bei vorbestehender Pumpe'], ['D', 'Umstellung auf neues AID'],
  ['E', 'Umstellung auf intensivierte Insulintherapie'], ['F', 'Diabetisches Fußsyndrom Wagner 1'], ['I', 'erneut: Ersteinstellung Insulin'],
  ['V', 'erneut: Umstellung auf intensivierte Insulintherapie'], ['L', 'erneut: Einstellung AID bei vorbestehender Pumpe'], ['M', 'erneut: Umstellung auf neues AID'],
  ['P', 'erneut: Ersteinstellung Insulinpumpe'], ['K', 'erneut: Ketose'], ['O', 'erneut: Beginn einer Kortisontherapie'],
  ['H', 'erneut: schwere Hypoglykämie'], ['A', 'erneut: erhöhter Aufwand bei Compliancestörungen'], ['U', 'erneut: Ulkus-Rezidiv Wagner 1'],
]
const DSP_HOECHST: readonly (readonly [string, string])[] = [
  ['A', 'Diabetisches Fußsyndrom ab Wagner 2 oder Charcot-Fuß'], ['B', 'Ersteinstellung Insulintherapie'], ['E', 'AID ohne vorbestehende Insulintherapie'],
  ['F', 'AID ohne vorbestehende Pumpe'], ['U', 'erneut: Ulkus-Rezidiv ab Wagner 2'], ['C', 'Erstversorgung DOAP (Charcot-Fuß)'],
  ['D', 'Rezidiv DOAP'], ['O', 'Z. n. Amputation, Nachsorge'],
]
const AID_80 = new Set(['D', 'M'])
function dspReihe(nummer: string, art: string, reihe: readonly (readonly [string, string])[], cent: (b: string) => number): Fremd[] {
  return reihe.map(([b, text]) => [`${nummer}${b}`, `${art}: ${text}`, cent(b), NUR_DSP] as const)
}
const typ1 = (ue: 'überwiesen' | 'eigen', basis: string) => {
  const n = Number(basis)
  return [
    ...dspReihe(String(n), `Typ 1 (${ue}), Erstkontakt`, DSP_GRUNDLAGE, () => 8000),
    ...dspReihe(String(n + 1), `Typ 1 (${ue}), Erstkontakt erhöht`, DSP_ERHOEHT, (b) => (AID_80.has(b) ? 8000 : 12000)),
    ...dspReihe(String(n + 2), `Typ 1 (${ue}), Erstkontakt höchster Aufwand`, DSP_HOECHST, (b) => (b === 'E' || b === 'F' ? 12000 : 23000)),
    [`${n + 3}F`, `Typ 1 (${ue}), Folgebetreuung mit AID, je Quartal`, 6000, NUR_DSP],
    [`${n + 3}`, `Typ 1 (${ue}), Folgebetreuung, je Quartal`, 4000, NUR_DSP],
  ] as Fremd[]
}
const typ2 = (ue: 'überwiesen' | 'eigen', basis: number, cent: readonly [number, number, number, number]) => [
  ...dspReihe(String(basis), `Typ 2 (${ue}), Erstkontakt`, [['B', 'Ersteinstellung orale Therapie'], ['J', 'Optimierung der Stoffwechsellage'], ['P', 'erneut: Ersteinstellung GLP-1-Analoga'], ...DSP_GRUNDLAGE.slice(1)], () => cent[0]),
  ...dspReihe(String(basis + 1), `Typ 2 (${ue}), Erstkontakt erhöht`, [['B', 'Ersteinstellung Insulintherapie'], ['C', 'Ersteinstellung Insulinpumpe'], ['D', 'Umstellung auf intensivierte Insulintherapie'], ...DSP_ERHOEHT.filter(([b]) => 'FIVPKOHAU'.includes(b))], () => cent[1]),
  ...dspReihe(String(basis + 2), `Typ 2 (${ue}), Erstkontakt höchster Aufwand`, DSP_HOECHST.filter(([b]) => 'UCDO'.includes(b)).concat([['F', 'Diabetisches Fußsyndrom ab Wagner 2 oder Charcot-Fuß']]), () => cent[2]),
  [`${basis + 3}`, `Typ 2 (${ue}), einmalige Folgebehandlung im Folgequartal`, cent[3], NUR_DSP],
  [`${basis + 3}F`, `Typ 2 (${ue}), Folgebehandlung Diabetisches Fußsyndrom, je Quartal`, cent[3], NUR_DSP],
] as Fremd[]

const ANLAGE_13: readonly Fremd[] = [
  ...typ1('überwiesen', '90761'),
  ...typ1('eigen', '90765'),
  ...typ2('überwiesen', 90771, [6000, 10000, 22000, 3300]),
  ['90774A', 'Typ 2 (überwiesen), erneute Vorstellung: HbA1c-Zielwert mehrfach überschritten', 3300, NUR_DSP],
  ['90774B', 'Typ 2 (überwiesen), erneute Vorstellung: Folgekomplikationen', 3300, NUR_DSP],
  ['90774C', 'Typ 2 (überwiesen), erneute Vorstellung: Optimierung der Insulineinstellung', 3300, NUR_DSP],
  ['90774D', 'Typ 2 (überwiesen), erneute Vorstellung: gravierendes Compliancedefizit', 3300, NUR_DSP],
  ...typ2('eigen', 90775, [1650, 3500, 5500, 1100]),
  ['90780', 'Zuschlag Voll-Kontaktgips (TCC), einmal im Krankheitsfall', 18000, NUR_DSP],
  ['90762S', 'Typ 1 (überwiesen), Schwangerschaft — Erstkontakt', 12000, NUR_DSP],
  ['90764S', 'Typ 1 (überwiesen), Schwangerschaft — Folgequartal', 12000, NUR_DSP],
  ['90766G', 'Typ 1 (eigen), Schwangerschaft — Erstkontakt', 12000, NUR_DSP],
  ['90768S', 'Typ 1 (eigen), Schwangerschaft — Folgequartal', 12000, NUR_DSP],
  ['90772S', 'Typ 2 (überwiesen), Schwangerschaft — Erstkontakt', 10000, NUR_DSP],
  ['90772T', 'Typ 2 (überwiesen), Schwangerschaft — Folgequartal', 10000, NUR_DSP],
  ['90776S', 'Typ 2 (eigen), Schwangerschaft — Erstkontakt', 3500, NUR_DSP],
  ['90776T', 'Typ 2 (eigen), Schwangerschaft — Folgequartal', 3500, NUR_DSP],
  ['90771G', 'Gestationsdiabetes — Erstkontakt', 8000, NUR_DSP],
  ['90774G', 'Gestationsdiabetes — Folgebehandlung', 6000, NUR_DSP],
  ['90770A', 'Fallkennzeichnung Typ 1 der Schwerpunktpraxis (je Quartal mit Kontakt)', 0, NUR_DSP],
  ['90770B', 'Fallkennzeichnung Typ 2 der Schwerpunktpraxis (je Quartal mit Kontakt)', 0, NUR_DSP],
  ['90770C', 'Fallkennzeichnung Gestationsdiabetes der Schwerpunktpraxis (je Quartal mit Kontakt)', 0, NUR_DSP],
  ['90751', 'Kinder und Jugendliche, Erstkontakt', 8000, NUR_PAED],
  ['90751E', 'Kinder und Jugendliche, erneuter Erstkontakt', 8000, NUR_PAED],
  ['90752P', 'Kinder und Jugendliche, Ersteinstellung Insulinpumpe', 12000, NUR_PAED],
  ['90752V', 'Kinder und Jugendliche, Umstellung auf intensivierte Insulintherapie', 12000, NUR_PAED],
  ['90752T', 'Kinder und Jugendliche, erneuter Erstkontakt erhöht', 12000, NUR_PAED],
  ['90752S', 'Typ-1-Diabetikerin mit Schwangerschaft (Pädiater)', 12000, NUR_PAED],
  ['90752C', 'Kinder und Jugendliche, Einstellung AID bei vorbestehender Pumpe', 12000, NUR_PAED],
  ['90752L', 'Kinder und Jugendliche, erneut: Einstellung AID bei vorbestehender Pumpe', 12000, NUR_PAED],
  ['90752D', 'Kinder und Jugendliche, Umstellung auf neues AID', 8000, NUR_PAED],
  ['90752M', 'Kinder und Jugendliche, erneut: Umstellung auf neues AID', 8000, NUR_PAED],
  ['90753I', 'Kinder und Jugendliche, Ersteinstellung Insulintherapie', 23000, NUR_PAED],
  ['90753E', 'Kinder und Jugendliche, AID ohne vorbestehende Insulintherapie', 12000, NUR_PAED],
  ['90753F', 'Kinder und Jugendliche, AID ohne vorbestehende Pumpe', 12000, NUR_PAED],
  ['90754A', 'Kinder und Jugendliche, Folgebetreuung mit AID, je Quartal', 6000, NUR_PAED],
  ['90754', 'Kinder und Jugendliche, Folgebetreuung, je Quartal', 4000, NUR_PAED],
  ['90770', 'Augenärztliche Untersuchung auf diabetische Augenkomplikationen, einmal jährlich', 1100, NUR_AUGE],
]

const FACHAERZTE: readonly (readonly [Dmp, string, string, number, string])[] = [
  ['ASTHMA', '91224A', 'Betreuungspauschale fachärztliche Mitbehandlung, höchstens 2-mal im Kalenderjahr', 2500, NUR_FA('Pneumologie')],
  ['COPD', '91224C', 'Betreuungspauschale fachärztliche Mitbehandlung, höchstens 2-mal im Kalenderjahr', 2500, NUR_FA('Pneumologie')],
  ['KHK', '90293', 'fachärztliche Mitbehandlung bei kardiologischen Maßnahmen, höchstens 2-mal im Kalenderjahr', 2500, NUR_FA('Kardiologie')],
  ['OSTEO', '90410', 'Betreuungspauschale fachärztliche Mitbehandlung, höchstens 2-mal im Kalenderjahr', 2500, NUR_FA('Orthopädie')],
  ['RA', '90321', 'Ersteinstellungspauschale beim Erstkontakt, einmal je Person', 3500, NUR_FA('Rheumatologie')],
  ['RA', '90322', 'Zweitkontakt zur Therapieoptimierung, einmal nach 90321', 2800, NUR_FA('Rheumatologie')],
  ['RA', '90323', 'Drittkontakt zur Therapieoptimierung, einmal nach 90322', 2800, NUR_FA('Rheumatologie')],
  ['RA', '90324', 'Mitbehandlungspauschale Verlaufskontrolle, höchstens 2-mal im Kalenderjahr', 2500, NUR_FA('Rheumatologie')],
]

/** Nummern, die eine Hausarztpraxis nicht abrechnet — mit dem Grund. */
export const FREMDE_DMP_LEISTUNGEN: ReadonlyMap<string, string> = new Map([
  ...ANLAGE_13.map(([gop, , , wer]) => [gop, wer] as [string, string]),
  ...FACHAERZTE.map(([, gop, , , wer]) => [gop, wer] as [string, string]),
])

/** Zahlt die KVWL von selbst aus — gehört nicht in die Abrechnung der Praxis. */
export const AUTOMATISCH: readonly string[] = ['90051A', '90051B']

export const DMP_ZIFFERN: readonly Regionalziffer[] = [
  ...dokumentationsziffern(),
  ...schulungsziffern(),
  ...materialziffern(),
  { gop: '91140', bezeichnung: 'DMP Diabetes Typ 1: vollständige Durchführung einer Schulung mit mindestens 10 Unterrichtseinheiten', preisCent: 1500, suchtext: `${suche('DM1')} vollständige Durchführung Abschluss Schulung`, quelle: DM_SCHULUNG },
  { gop: '90271', bezeichnung: 'DMP Diabetes Typ 2: DiSko — Bewegungsprogramm, nur als Ergänzung einer Basisschulung (1 UE)', preisCent: 2000, suchtext: `${suche('DM2')} DiSko Sport Bewegung Schulung`, quelle: DM_SCHULUNG },
  { gop: '91246', bezeichnung: 'DMP Asthma bronchiale: Pauschale für die Teilnahme an allen Unterrichtseinheiten einer Schulung (bis 31.12.2026 22,50 €, danach 15,00 €)', preisCent: 2250, suchtext: `${suche('ASTHMA')} vollständige Schulung Teilnahme`, quelle: ATEM_SCHULUNG },
  { gop: '91237', bezeichnung: 'DMP COPD: Pauschale für die Teilnahme an allen Unterrichtseinheiten einer Schulung (bis 31.12.2026 22,50 €, danach 15,00 €)', preisCent: 2250, suchtext: `${suche('COPD')} vollständige Schulung Teilnahme`, quelle: ATEM_SCHULUNG },
  { gop: '91110V', bezeichnung: 'DMP: Kennzeichnung einer Unterrichtseinheit im Videoformat (ohne eigenen Betrag)', preisCent: null, suchtext: 'DMP Schulung Video Videoschulung', quelle: DM_SCHULUNG },
  { gop: '90406', bezeichnung: 'DMP Osteoporose — Betreuungspauschale des koordinierenden Arztes, einmal im Behandlungsfall', preisCent: 1100, suchtext: `${suche('OSTEO')} Betreuungspauschale Patientengespräch`, quelle: OSTEO },
  { gop: '90407', bezeichnung: 'DMP Osteoporose — Sturzanamnese und Sturzrisiko, höchstens 2-mal im Krankheitsfall, nicht im selben Quartal, nicht neben 03360 und nicht im Quartal der eigenen Schulung', preisCent: 700, suchtext: `${suche('OSTEO')} Sturz Sturzanamnese Sturzrisiko`, quelle: OSTEO },
  { gop: '90320', bezeichnung: 'DMP Rheumatoide Arthritis — Betreuungspauschale des koordinierenden Arztes, einmal im Behandlungsfall', preisCent: 1100, suchtext: `${suche('RA')} Betreuungspauschale Rheuma`, quelle: RA },
  ...AUTOMATISCH.map((gop) => ({
    gop,
    bezeichnung: `DMP: Qualitätsmanagement Haltearbeit, ${gop.endsWith('A') ? '3-Monats-Dokumentation 10,00 €' : '6-Monats-Dokumentation 20,00 €'} — zahlt die KVWL von selbst aus, nicht in die Abrechnung eintragen`,
    preisCent: gop.endsWith('A') ? 1000 : 2000,
    suchtext: 'DMP Haltearbeit Qualitätsmanagement Haltepauschale',
    quelle: DM_DOKU,
  })),
  ...ANLAGE_13.map(([gop, text, cent, wer]) => ({
    gop,
    bezeichnung: `DMP Diabetes, ${text} (${wer})`,
    preisCent: cent || null,
    suchtext: `${suche(text.includes('Typ 1') ? 'DM1' : 'DM2')} Schwerpunktpraxis DSP Betreuungspauschale ${text}`,
    quelle: DM_BETREUUNG,
  })),
  ...FACHAERZTE.map(([dmp, gop, text, cent, wer]) => ({
    gop,
    bezeichnung: `DMP ${NAME[dmp]} — ${text} (${wer})`,
    preisCent: cent,
    suchtext: `${suche(dmp)} Facharzt Mitbehandlung ${text}`,
    quelle: DMP_PROGRAMME.find((p) => p.dmp === dmp)!.quelle,
  })),
]

/** Wer die Schulung abrechnen darf — `undefined`, wenn der Vertrag nicht einschränkt. */
export function schulungsrecht(gop: string): string | undefined {
  const s = DMP_SCHULUNGEN.find((x) => x.nummer === gop.slice(0, 5))
  return s?.recht ? RECHT[s.recht] : undefined
}

/** Der Name des Programms zu einer Dokumentationsnummer (auch fünfstellig) — für Hinweistexte. */
export function dmpName(gop: string): string {
  const treffer = DMP_PROGRAMME.filter((p) => [...p.erst, ...p.folge].some((n) => n.slice(0, 5) === gop.slice(0, 5)))
  return treffer.map((p) => p.name).join(' bzw. ') || 'DMP'
}
