import type { Regionalquelle, Regionalziffer } from './regional'

/**
 * Die DMP-Ziffern Diabetes mellitus der KV Westfalen-Lippe.
 *
 * Wie die Impfziffern stehen sie nicht im EBM: Die DMP-Verträge der KVWL
 * vergüten Dokumentation und Patientenschulungen mit eigenen Symbolnummern.
 *
 * ── Quelle und Stand ────────────────────────────────────────────────────────
 * DMP-Vertrag Diabetes mellitus Typ 1 und Typ 2 der KVWL, mit Wirkung zum
 * 01.10.2026: Anlage 12 (Dokumentationspauschalen) und Anlage 14
 * (Patientenschulungen). Von Hand übertragen — ändert die KVWL die Verträge,
 * ist die Liste nachzuziehen. Die Schulungspauschalen steigen zum 01.10.2027
 * um je 1,00 €; hier stehen die Beträge ab 01.10.2026.
 *
 * Nicht hier: die Betreuungspauschalen der diabetologischen
 * Schwerpunktpraxen, Pädiater und Augenärzte (Anlage 13, 907xx) — die rechnet
 * eine Hausarztpraxis nicht ab.
 *
 * ── Buchstaben der Schulungen ───────────────────────────────────────────────
 * Ohne Buchstabe: Gruppenschulung, je Unterrichtseinheit (UE) und Person.
 * E Einzelschulung, N Nachschulung, W Wiederholungsschulung (frühestens acht
 * Quartale nach der letzten), T 6. UE bei Verzögerungsinsulin (nur 90247).
 */

const DOKU: Regionalquelle = {
  name: 'DMP-Vertrag Diabetes der KVWL, Anlage 12 (Vergütung)',
  stand: '01.10.2026',
  adresse: 'https://www.kvwl.de/mitglieder/versorgungsmodelle/dmp',
}
const SCHULUNG: Regionalquelle = {
  name: 'DMP-Vertrag Diabetes der KVWL, Anlage 14 (Patientenschulungen)',
  stand: '01.10.2026',
  adresse: 'https://www.kvwl.de/fileadmin/user_upload/pdf/Mitglieder/Rechtsquellen_und_Vertraege/DMP/DMP_Diabetes/ab_1.10.2026/Anlage_14.pdf',
}
const KHK: Regionalquelle = {
  name: 'DMP-Vertrag Koronare Herzkrankheit der KVWL',
  stand: '01.10.2026',
  adresse: 'https://www.kvwl.de/mitglieder/versorgungsmodelle/dmp',
}

/** Wer die Schulung abrechnen darf, wo Anlage 14 es einschränkt. */
export type Schulungsrecht = 'DSP_DQA' | 'DSP_DQA_PAED'
const RECHT: Record<Schulungsrecht, string> = {
  DSP_DQA: 'nur Schwerpunktpraxen (DSP) und diabetologisch besonders qualifizierte Ärzte',
  DSP_DQA_PAED: 'nur Schwerpunktpraxen (DSP), diabetologisch besonders qualifizierte Ärzte und diabetologisch qualifizierte Pädiater',
}

export interface Schulung {
  nummer: string
  typ: 1 | 2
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

/** Anlage 14: Schulungen mit ihrer Materialpauschale. */
export const DMP_SCHULUNGEN: readonly Schulung[] = [
  // ── Typ 1 ────────────────────────────────────────────────────────────────
  { nummer: '91114', typ: 1, programm: 'Behandlungs- und Schulungsprogramm für intensivierte Insulintherapie', varianten: 'ENW', ue: 12, cent: 3000, material: '91115', recht: 'DSP_DQA_PAED' },
  { nummer: '91113', typ: 1, programm: 'Diabetes-Buch für Kinder (5½ bis 12 Jahre)', varianten: '', ue: 12, cent: 2700, material: '91116' },
  { nummer: '91117', typ: 1, programm: 'Jugendliche mit Diabetes', varianten: 'ENW', ue: 16, cent: 3000, material: '91117U', recht: 'DSP_DQA_PAED' },
  { nummer: '91118', typ: 1, programm: 'Behandlungs- und Schulungsprogramm für Patienten mit Hypertonie', varianten: 'ENW', ue: 4, cent: 2700, material: '91119', hypertonie: true },
  { nummer: '91122', typ: 1, programm: 'Modulare Bluthochdruck-Schulung IPM', varianten: 'W', ue: 4, cent: 2700, material: '91123', hypertonie: true },
  { nummer: '91124', typ: 1, programm: 'LINDA-Diabetes-Selbstmanagementschulung mit Insulin', varianten: 'ENW', ue: 4, cent: 2700, material: '91125', recht: 'DSP_DQA_PAED' },
  { nummer: '91126', typ: 1, programm: 'Blutglukosewahrnehmungstraining BGAT III', varianten: 'ENW', ue: 8, cent: 3000, material: '91127', recht: 'DSP_DQA' },
  { nummer: '91128', typ: 1, programm: 'HyPOS — Hypoglykämie, positives Selbstmanagement', varianten: 'ENW', ue: 5, cent: 3000, material: '91129', recht: 'DSP_DQA_PAED' },
  { nummer: '91130', typ: 1, programm: 'PRIMAS (Typ-1-Diabetes mit Insulintherapie)', varianten: 'NW', ue: 12, cent: 3000, material: '91131', recht: 'DSP_DQA_PAED' },
  { nummer: '91132', typ: 1, programm: 'INPUT — Leben mit Diabetes und Insulinpumpe', varianten: 'ENW', ue: 12, cent: 3000, material: '91133', recht: 'DSP_DQA_PAED' },
  { nummer: '91134', typ: 1, programm: 'CGM-Schulung SPECTRUM für Erwachsene', varianten: 'ENW', ue: 6, cent: 3000, material: '91135', recht: 'DSP_DQA_PAED' },
  { nummer: '91136', typ: 1, programm: 'CGM-Schulung SPECTRUM für Kinder und Jugendliche', varianten: 'ENW', ue: 6, cent: 3000, material: '91137', recht: 'DSP_DQA_PAED' },
  // ── Typ 2 ────────────────────────────────────────────────────────────────
  { nummer: '90244', typ: 2, programm: 'Behandlungs- und Schulungsprogramm für intensivierte Insulintherapie', varianten: 'ENW', ue: 12, cent: 3000, material: '90245', recht: 'DSP_DQA_PAED' },
  { nummer: '90246', typ: 2, programm: 'Schulungsprogramm Typ-2-Diabetes mit konventioneller Insulinbehandlung', varianten: 'ENW', ue: 5, cent: 2700, material: '90248' },
  { nummer: '90247', typ: 2, programm: 'Schulungsprogramm bedarfsgerechte Insulintherapie bei Typ-2-Diabetes', varianten: 'ENWT', ue: 5, cent: 2700, material: '90248' },
  { nummer: '90249', typ: 2, programm: 'Schulungsprogramm Typ-2-Diabetes ohne Insulin', varianten: 'ENW', ue: 4, cent: 2700, material: '90250' },
  { nummer: '90260', typ: 2, programm: 'MEDIAS 2 — Mehr Diabetes-Selbstmanagement für Typ 2', varianten: 'NW', ue: 8, cent: 2700, material: '90261' },
  { nummer: '90251', typ: 2, programm: 'Behandlungs- und Schulungsprogramm für Patienten mit Hypertonie (ZI)', varianten: 'ENW', ue: 4, cent: 2700, material: '90253', hypertonie: true },
  { nummer: '90258', typ: 2, programm: 'Modulare Bluthochdruck-Schulung IPM', varianten: 'W', ue: 4, cent: 2700, material: '90259', hypertonie: true },
  { nummer: '90265', typ: 2, programm: 'LINDA-Diabetes-Selbstmanagementschulung ohne Insulin', varianten: 'ENW', ue: 4, cent: 2700, material: '90266' },
  { nummer: '90267', typ: 2, programm: 'LINDA-Diabetes-Selbstmanagementschulung mit Insulin', varianten: 'ENW', ue: 5, cent: 2700, material: '90268' },
  { nummer: '90269', typ: 2, programm: 'Diabetes & Verhalten (Typ 2 mit Insulin)', varianten: 'ENW', ue: 10, cent: 3000, material: '90270', recht: 'DSP_DQA_PAED' },
  { nummer: '90272', typ: 2, programm: 'Blutglukosewahrnehmungstraining BGAT III', varianten: 'ENW', ue: 8, cent: 3000, material: '90273', recht: 'DSP_DQA_PAED' },
  { nummer: '90274', typ: 2, programm: 'HyPOS — Hypoglykämie, positives Selbstmanagement', varianten: 'ENW', ue: 5, cent: 3000, material: '90275', recht: 'DSP_DQA_PAED' },
  { nummer: '90276', typ: 2, programm: 'SGS — Strukturiertes Geriatrisches Schulungsprogramm', varianten: 'ENW', ue: 7, cent: 2700, material: '90277' },
  { nummer: '90278', typ: 2, programm: 'MEDIAS 2 ICT', varianten: 'NW', ue: 12, cent: 3000, material: '90279', recht: 'DSP_DQA_PAED' },
  { nummer: '90350', typ: 2, programm: 'MEDIAS 2 BOT+SIT+CT (nicht intensivierte Insulintherapie)', varianten: 'ENW', ue: 6, cent: 3000, material: '90351', recht: 'DSP_DQA_PAED' },
  { nummer: '90352', typ: 2, programm: 'INPUT — Leben mit Diabetes und Insulinpumpe', varianten: 'ENW', ue: 12, cent: 3000, material: '90353', recht: 'DSP_DQA_PAED' },
  { nummer: '90354', typ: 2, programm: 'CGM-Schulung SPECTRUM für Erwachsene mit Typ-2-Diabetes', varianten: 'ENW', ue: 6, cent: 3000, material: '90355', recht: 'DSP_DQA_PAED' },
]

/** Materialpauschalen (Anlage 14): grundsätzlich einmal je Person. */
const MATERIAL_CENT: Record<string, number> = {
  '91115': 1000, '91116': 2290, '91117U': 10000, '91119': 1000, '91123': 800, '91125': 900, '91127': 1600, '91129': 990,
  '91131': 1790, '91133': 1790, '91135': 1000, '91137': 1000,
  '90245': 1000, '90248': 1000, '90250': 1000, '90261': 1000, '90253': 1000, '90259': 800, '90266': 900, '90268': 1000,
  '90270': 1250, '90273': 1600, '90275': 990, '90277': 2000, '90279': 1000, '90351': 1000, '90353': 1790, '90355': 1000,
}

const VARIANTE: Record<string, string> = { '': 'Gruppenschulung', E: 'Einzelschulung', N: 'Nachschulung', W: 'Wiederholungsschulung', T: '6. Unterrichtseinheit bei Verzögerungsinsulin' }

/** Die Schulungsnummern (fünfstellig) und die Materialpauschalen. */
export const SCHULUNGSNUMMERN: readonly string[] = DMP_SCHULUNGEN.map((s) => s.nummer)
export const MATERIALPAUSCHALEN: readonly string[] = Object.keys(MATERIAL_CENT)
/** Schulungen, die am Behandlungstag nicht neben 03355/13360 EBM stehen dürfen (CGM). */
export const CGM_SCHULUNGEN: readonly string[] = ['91134', '91136', '90354']
/** BGAT III und HyPOS: nicht nebeneinander (Anlage 14). */
export const BGAT_HYPOS: readonly (readonly [string, string])[] = [['91126', '91128'], ['90272', '90274']]

const SUCHE = 'DMP Diabetes Disease-Management-Programm Patientenschulung Schulung Diabetesschulung'

function schulungsziffern(): Regionalziffer[] {
  return DMP_SCHULUNGEN.flatMap((s) => {
    const recht = s.recht ? ` (${RECHT[s.recht]})` : ''
    const programm = `DMP Diabetes Typ ${s.typ}: Schulung ${s.programm}`
    const schulungen = ['', ...s.varianten].map((b) => ({
      gop: `${s.nummer}${b}`,
      bezeichnung: `${programm} — ${VARIANTE[b]}, je Unterrichtseinheit (${s.ue} UE)${recht}`,
      preisCent: s.cent,
      suchtext: `${SUCHE} Typ ${s.typ} ${s.programm} ${VARIANTE[b]}`,
      quelle: SCHULUNG,
    }))
    return schulungen
  })
}

function materialziffern(): Regionalziffer[] {
  const zu = new Map<string, Schulung[]>()
  for (const s of DMP_SCHULUNGEN) if (s.material) zu.set(s.material, [...(zu.get(s.material) ?? []), s])
  return MATERIALPAUSCHALEN.map((gop) => {
    const schulungen = zu.get(gop) ?? []
    const programme = schulungen.map((s) => s.programm).join(' / ')
    return {
      gop,
      bezeichnung: `DMP Diabetes Typ ${schulungen[0]?.typ ?? ''}: Materialpauschale zur Schulung ${programme} — grundsätzlich einmal je Person`,
      preisCent: MATERIAL_CENT[gop],
      suchtext: `${SUCHE} Materialpauschale Schulungsmaterial ${programme}`,
      quelle: SCHULUNG,
    }
  })
}

export const DMP_ZIFFERN: readonly Regionalziffer[] = [
  { gop: '90241', bezeichnung: 'DMP Diabetes mellitus Typ 2 — Erstdokumentation (einmal, außer nach erneuter Einschreibung)', preisCent: 1000, suchtext: `${SUCHE} Typ 2 Erstdokumentation Einschreibung`, quelle: DOKU },
  { gop: '90242', bezeichnung: 'DMP Diabetes mellitus Typ 2 — Folgedokumentation (je Quartal bzw. je Halbjahr)', preisCent: 1000, suchtext: `${SUCHE} Typ 2 Folgedokumentation`, quelle: DOKU },
  { gop: '91111', bezeichnung: 'DMP Diabetes mellitus Typ 1 — Erstdokumentation (einmal, außer nach erneuter Einschreibung)', preisCent: 1000, suchtext: `${SUCHE} Typ 1 Erstdokumentation Einschreibung`, quelle: DOKU },
  { gop: '91112', bezeichnung: 'DMP Diabetes mellitus Typ 1 — Folgedokumentation (je Quartal bzw. je Halbjahr)', preisCent: 1000, suchtext: `${SUCHE} Typ 1 Folgedokumentation`, quelle: DOKU },
  { gop: '90281', bezeichnung: 'DMP Koronare Herzkrankheit — Erstdokumentation (einmal, außer nach erneuter Einschreibung)', preisCent: 1000, suchtext: 'DMP KHK koronare Herzkrankheit Erstdokumentation Einschreibung', quelle: KHK },
  { gop: '90282', bezeichnung: 'DMP Koronare Herzkrankheit — Folgedokumentation (je Quartal bzw. je Halbjahr)', preisCent: 1000, suchtext: 'DMP KHK koronare Herzkrankheit Folgedokumentation', quelle: KHK },
  ...schulungsziffern(),
  ...materialziffern(),
  { gop: '91140', bezeichnung: 'DMP Diabetes Typ 1: vollständige Durchführung einer Schulung mit mindestens 10 Unterrichtseinheiten', preisCent: 1500, suchtext: `${SUCHE} Typ 1 vollständige Durchführung Abschluss`, quelle: SCHULUNG },
  { gop: '90271', bezeichnung: 'DMP Diabetes Typ 2: DiSko — Bewegungsprogramm, nur als Ergänzung einer Basisschulung (1 UE)', preisCent: 2000, suchtext: `${SUCHE} Typ 2 DiSko Sport Bewegung`, quelle: SCHULUNG },
  { gop: '91110V', bezeichnung: 'DMP Diabetes: Kennzeichnung einer Unterrichtseinheit im Videoformat (ohne eigenen Betrag)', preisCent: null, suchtext: `${SUCHE} Video Videoschulung`, quelle: SCHULUNG },
]

/** Wer die Schulung abrechnen darf — `undefined`, wenn Anlage 14 nicht einschränkt. */
export function schulungsrecht(gop: string): string | undefined {
  const s = DMP_SCHULUNGEN.find((x) => x.nummer === gop.slice(0, 5))
  return s?.recht ? RECHT[s.recht] : undefined
}
