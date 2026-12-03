/**
 * Die Impfziffern der KV Westfalen-Lippe.
 *
 * Schutzimpfungen stehen nicht im EBM: Sie werden nach der regionalen
 * Impfvereinbarung mit „Symbolnummern" (89…) abgerechnet, und was sie
 * einbringen, ist je KV verschieden. Diese Datei führt die Nummern und
 * Vergütungen für Westfalen-Lippe.
 *
 * ── Quelle und Stand ────────────────────────────────────────────────────────
 * Symbolnummernverzeichnis der KVWL, Abschnitt Schutzimpfungen
 * (`REGIONAL_QUELLE`), Fassung `REGIONAL_STAND`. Anders als der EBM wird diese
 * Liste NICHT von selbst aktualisiert — sie ist von Hand aus dem Verzeichnis
 * übertragen. Ändert die KVWL die Impfvereinbarung, ist sie hier nachzuziehen
 * (docs/ziffernvorschlag.md).
 *
 * ── Prüfzeit ────────────────────────────────────────────────────────────────
 * Keine. Prüfzeiten führt der Anhang 3 des EBM, und der kennt diese Nummern
 * nicht. Impfziffern zählen deshalb mit 0 Minuten und „keine Eignung" — sie
 * erscheinen im Zeitprofil, ohne es zu belasten.
 *
 * ── Buchstaben ──────────────────────────────────────────────────────────────
 * Der Buchstabe hinter der Nummer sagt, welche Dosis es war (bundesweit
 * einheitlich nach der Schutzimpfungs-Richtlinie): A/V erste Dosen, B/W
 * letzte Dosis, R/X Auffrischung; V, W, X und Y stehen für die berufliche
 * oder Reiseindikation. Die Ziffer wird MIT Buchstabe eingetragen.
 */

import { DMP_ZIFFERN } from './regional.dmp'

export const REGIONAL_STAND = '12.10.2026'
export const REGIONAL_QUELLE = 'Symbolnummernverzeichnis der KVWL, Abschnitt Schutzimpfungen'
export const REGIONAL_ADRESSE =
  'https://www.kvwl.de/fileadmin/user_upload/pdf/Mitglieder/Abrechnung_und_Honorar/Abrechnung_wie_was_wohin/Online-Abrechnung/SNR-Verzeichnis_aktuell.pdf'

/** Woher eine regionale Ziffer stammt — für die Fundstelle. */
export interface Regionalquelle {
  name: string
  stand: string
  adresse: string
}

/** Die Impfziffern stehen im Symbolnummernverzeichnis. */
export const IMPF_QUELLE: Regionalquelle = { name: 'Symbolnummernverzeichnis der KVWL', stand: REGIONAL_STAND, adresse: REGIONAL_ADRESSE }

export interface Regionalziffer {
  /** Mit Buchstabe, wo es einen gibt: „89100A". */
  gop: string
  bezeichnung: string
  /** `null`, wo das Verzeichnis keinen Betrag nennt. */
  preisCent: number | null
  /** Für die Suche: alles, wonach jemand suchen könnte. */
  suchtext: string
  /** Wo sie steht; ohne Angabe das Symbolnummernverzeichnis (Impfziffern). */
  quelle?: Regionalquelle
}

const ERSTE = 'erste Dosen bzw. unvollständige Impfserie'
const LETZTE = 'letzte Dosis bzw. abgeschlossene Impfung'
const AUFFRISCHUNG = 'Auffrischung'
const REISE = 'berufliche bzw. Reiseindikation'
const DOSIS: Record<string, string> = { A: ERSTE, B: LETZTE, R: AUFFRISCHUNG, V: ERSTE, W: LETZTE, X: AUFFRISCHUNG, Y: ERSTE }
const NACH_ZAHL: Record<string, string> = { '': 'Erstimpfung', A: 'Zweitimpfung', B: 'Drittimpfung', C: 'Viertimpfung' }

/** [Nummer, Buchstaben („-" = ohne), Bezeichnung, Cent]. */
type Gruppe = readonly [string, string, string, number | null]

/** Schutzimpfungen nach der Impfvereinbarung — alle Kassen. */
const IMPFVEREINBARUNG: readonly Gruppe[] = [
  // ── Einfachimpfungen ─────────────────────────────────────────────────────
  ['89135', 'AB', 'Affenpocken (Mpox) — Indikationsimpfung', 1027],
  ['89135', 'VW', `Affenpocken (Mpox) — ${REISE}`, 1027],
  ['89139', 'Y', `Chikungunya — ${REISE}`, 921],
  ['89130', 'VWX', `Cholera — ${REISE}`, 921],
  ['89136', 'VW', `Dengue — ${REISE}`, 921],
  ['89100', 'ABR', 'Diphtherie — Standardimpfung', 921],
  ['89101', 'ABR', 'Diphtherie — sonstige Indikationen', 921],
  ['89102', 'ABR', 'Frühsommer-Meningoenzephalitis (FSME)', 921],
  ['89102', 'VWX', `Frühsommer-Meningoenzephalitis (FSME) — ${REISE}`, 921],
  ['89131', 'YX', `Gelbfieber — ${REISE}`, 921],
  ['89103', 'AB', 'Haemophilus influenzae b (Hib) — Standardimpfung, Säuglinge und Kleinkinder', 921],
  ['89104', 'AB', 'Haemophilus influenzae b (Hib) — Indikationsimpfung', 921],
  ['89105', 'ABR', 'Hepatitis A', 921],
  ['89105', 'VWX', `Hepatitis A — ${REISE}`, 921],
  ['89106', 'AB', 'Hepatitis B — Standardimpfung, bis 17 Jahre', 921],
  ['89107', 'ABR', 'Hepatitis B — Indikationsimpfung', 921],
  ['89107', 'VWX', `Hepatitis B — ${REISE}`, 921],
  ['89108', 'ABR', 'Hepatitis B — Dialysepatienten', 921],
  ['89128', 'AB', 'Herpes zoster (Gürtelrose) — Standardimpfung, Personen über 60 Jahre', 921],
  ['89129', 'AB', 'Herpes zoster (Gürtelrose) — sonstige Indikationen, Personen über 18 Jahre', 921],
  ['89110', 'AB', 'Humane Papillomviren (HPV) — 9 bis 14 Jahre', 1027],
  ['89111', '-', 'Influenza (Grippe) — Standardimpfung', 1109],
  ['89112', '-', 'Influenza (Grippe) — Indikationsimpfung', 1109],
  ['89112', 'Y', `Influenza (Grippe) — ${REISE}`, 1109],
  ['89134', 'VWX', `Japanische Enzephalitis — ${REISE}`, 921],
  ['89113', 'AB', 'Masern — Kinder ab dem Alter von 11 Monaten', 921],
  ['89113', '-', 'Masern — Standardimpfung, Erwachsene', 921],
  ['89113', 'VW', `Masern — ${REISE}`, 921],
  ['89140', '-', 'Meningokokken A, C, W, Y — Standardimpfung', 1027],
  ['89116', 'AB', 'Meningokokken B — Standardimpfung, Kinder', 1316],
  ['89115', 'ABR', 'Meningokokken — Indikationsimpfung', 921],
  ['89115', 'VWX', `Meningokokken — ${REISE}`, 921],
  ['89118', 'AB', 'Pneumokokken-Konjugatimpfstoff — Standardimpfung, Kinder bis 24 Monate', 921],
  ['89119', '-', 'Pneumokokken — Standardimpfung, Personen über 60 Jahre', 921],
  ['89120', '-', 'Pneumokokken — Indikationsimpfung', 921],
  ['89120', 'V', `Pneumokokken — ${REISE}`, 921],
  ['89121', 'ABR', 'Poliomyelitis (Kinderlähmung) — Standardimpfung, bis 17 Jahre', 921],
  ['89122', 'ABR', 'Poliomyelitis (Kinderlähmung) — Indikationsimpfung', 921],
  ['89122', 'VWX', `Poliomyelitis (Kinderlähmung) — ${REISE}`, 921],
  ['89137', '-', 'Respiratorische Synzytial-Viren (RSV) — Standardimpfung', 1028],
  ['89138', '-', 'Respiratorische Synzytial-Viren (RSV) — Indikationsimpfung', 1028],
  ['89127', 'AB', 'Rotavirus', 921],
  ['89124', 'ABR', 'Tetanus (Wundstarrkrampf)', 921],
  ['89132', 'VWX', `Tollwut — ${REISE}`, 921],
  ['89133', 'Y', `Typhus (Injektion) — ${REISE}`, 921],
  ['89133', 'VW', `Typhus (oral) — ${REISE}`, 921],
  ['89125', 'AB', 'Varizellen (Windpocken) — bis 17 Jahre', 921],
  ['89126', 'AB', 'Varizellen (Windpocken) — Standardimpfung', 921],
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

/** Was nicht dem Schema „Buchstabe = Dosis" folgt. */
const EINZELN: readonly (readonly [string, string, number | null])[] = [
  ['89999N', 'Impfberatung — nur ohne kurative Behandlung am selben Tag und ohne Impfung im selben Quartal, einmal im Krankheitsfall', 400],
  ['89900E', 'Vergütungsaufschlag zur Einfachimpfung — nur bei beruflich oder durch die Ausbildung bedingter Auslandsreise', 354],
]

/** Satzungsleistungen einzelner Kassen: Buchstabe = wievielte Impfung. */
const NUR_EINZELNE_KASSEN = 'Satzungsleistung einzelner Krankenkassen — vor der Abrechnung prüfen, ob die Kasse des Patienten sie trägt'
const SATZUNG: readonly Gruppe[] = [
  ['89021', '-AB', 'Humane Papillomviren (HPV) — 18 bis 25 bzw. 26 Jahre', 1150],
  ['89801', '-', 'Reiseimpfung Cholera (Verordnung)', 1500],
  ['89802', '-AB', 'Reiseimpfung FSME', 1500],
  ['89803', '-', 'Reiseimpfung Gelbfieber', 1500],
  ['89804', '-A', 'Reiseimpfung Hepatitis A', 1500],
  ['89805', '-ABC', 'Reiseimpfung Hepatitis B', 1500],
  ['89806', '-ABC', 'Reiseimpfung Hepatitis A und B (Kombinationsimpfstoff)', 1500],
  ['89807', '-', 'Malariaprophylaxe (Reise)', 1500],
  ['89808', '-ABC', 'Reiseimpfung Meningokokken (ACWY, B oder C — je nach Krankenkasse)', 1500],
  ['89809', '-AB', 'Reiseimpfung Tollwut', 1500],
  ['89810', '-', 'Reiseimpfung Typhus, parenteral oder oral (Verordnung)', 1500],
  ['89811', '-', 'Reiseimpfung Typhus und Hepatitis A (Kombinationsimpfstoff)', 1500],
  ['89812', '-A', 'Reiseimpfung Japanische Enzephalitis', null],
  ['89813', '-A', 'Reiseimpfung Dengue-Fieber', 1500],
  ['89814', '-', 'Reiseimpfung Chikungunya', 1500],
  ['89850', '-', 'Meningokokken B — nur BARMER, 5. bis 18. Lebensjahr', 1500],
]

function entfalte(gruppen: readonly Gruppe[], dosis: (buchstabe: string) => string, zusatz = ''): Regionalziffer[] {
  return gruppen.flatMap(([nummer, buchstaben, titel, preisCent]) =>
    [...buchstaben].map((b) => {
      const buchstabe = b === '-' ? '' : b
      const stufe = dosis(buchstabe)
      // „Reiseimpfung …“ und „Malariaprophylaxe“ sagen schon, was sie sind.
      const bezeichnung = `${/^(Reiseimpfung|Malaria)/.test(titel) ? '' : 'Impfung '}${titel}${stufe ? ` — ${stufe}` : ''}`
      return { gop: `${nummer}${buchstabe}`, bezeichnung, preisCent, suchtext: `Impfung Schutzimpfung impfen ${titel} ${stufe} ${zusatz}` }
    })
  )
}

export const REGIONALZIFFERN: readonly Regionalziffer[] = [
  ...entfalte(IMPFVEREINBARUNG, (b) => DOSIS[b] ?? ''),
  ...EINZELN.map(([gop, bezeichnung, preisCent]) => ({ gop, bezeichnung, preisCent, suchtext: `Impfung Schutzimpfung ${bezeichnung}` })),
  ...entfalte(SATZUNG, (b) => NACH_ZAHL[b] ?? '', NUR_EINZELNE_KASSEN).map((z) => ({ ...z, bezeichnung: `${z.bezeichnung} (${NUR_EINZELNE_KASSEN})` })),
  // DMP Diabetes (und die Dokumentation des DMP KHK): regional.dmp.ts.
  ...DMP_ZIFFERN,
]

/** Die Quelle der Ziffer — bei Impfziffern das Symbolnummernverzeichnis. */
export function quelleVon(z: Regionalziffer | undefined): Regionalquelle {
  return z?.quelle ?? IMPF_QUELLE
}

const NACH_ZIFFER: ReadonlyMap<string, Regionalziffer> = new Map(REGIONALZIFFERN.map((z) => [z.gop, z]))
/** Alle Varianten einer Nummer — „89100" → 89100A, 89100B, 89100R. */
const NACH_NUMMER = new Map<string, Regionalziffer[]>()
for (const z of REGIONALZIFFERN) NACH_NUMMER.set(z.gop.slice(0, 5), [...(NACH_NUMMER.get(z.gop.slice(0, 5)) ?? []), z])

/**
 * Die regionale Ziffer — genau so, wie sie geschrieben ist. Fehlt der
 * Buchstabe und gibt es die Nummer nur mit Buchstaben (die Probeabrechnung
 * zählt fünfstellig), gilt die erste Variante: Bezeichnung und Vergütung sind
 * innerhalb einer Nummer fast immer gleich, die Prüfzeit ist es immer.
 */
export function regionalziffer(gop: string): Regionalziffer | undefined {
  return NACH_ZIFFER.get(gop) ?? (gop.length === 5 ? NACH_NUMMER.get(gop)?.[0] : undefined)
}

/** Die Varianten zu einer fünfstelligen Nummer — leer, wenn es keine regionale Ziffer ist. */
export function regionalvarianten(nummer: string): readonly Regionalziffer[] {
  return NACH_NUMMER.get(nummer.slice(0, 5)) ?? []
}
