import { quartalAlsText } from './quartal'
import { regel } from './regeln'
import { FREMDE_DMP_LEISTUNGEN, dmpName } from '../ziffernvorschlag/regional.dmp'
import type { Hinweisangaben, Hinweiskategorie } from './typen'

/**
 * Beschriftungen und feste Auswahllisten der KV-Abrechnungsprüfung — ohne
 * Server- und ohne Browserbezug, damit Seiten, Aktionen und Tests dieselben
 * Wörter benutzen.
 */

/** In der Reihenfolge der Ergebnisliste: erst, was Geld kostet, dann, was Geld bringt. */
export const KATEGORIEN: readonly Hinweiskategorie[] = ['ENTFERNEN', 'NACHTRAGEN', 'PRUEFEN', 'POTENZIAL']

export const KATEGORIE_TITEL: Record<Hinweiskategorie, string> = {
  NACHTRAGEN: 'Fehlt',
  ENTFERNEN: 'Entfernen',
  PRUEFEN: 'Prüfen',
  POTENZIAL: 'Potenzial',
}

/** Überschrift der Gruppe in der Ergebnisliste. */
export const KATEGORIE_UEBERSCHRIFT: Record<Hinweiskategorie, string> = {
  ENTFERNEN: 'Zu entfernende Ziffern',
  NACHTRAGEN: 'Fehlende Ziffern',
  PRUEFEN: 'Zu prüfende Ziffern',
  POTENZIAL: 'Potenzielle Ziffern',
}

export const KATEGORIE_ERKLAERUNG: Record<Hinweiskategorie, string> = {
  NACHTRAGEN: 'Möglicherweise erbracht, aber nicht abgerechnet. Nur nachtragen, was in der Akte dokumentiert ist.',
  ENTFERNEN: 'Würde die KV voraussichtlich streichen. Prüfen und in InterARZT entfernen oder korrigieren.',
  PRUEFEN: 'Passt so nicht zusammen. Abwägen und bei Bedarf korrigieren.',
  POTENZIAL: 'Könnte zusätzlich abrechenbar sein, wenn die Voraussetzungen erfüllt werden — beim nächsten Besuch daran denken.',
}

/** Farbe ist Zugabe — die Kategorie steht immer auch als Wort da (WCAG 1.4.1). */
export const KATEGORIE_KLASSEN: Record<Hinweiskategorie, string> = {
  NACHTRAGEN: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  ENTFERNEN: 'border-red-300 bg-red-50 text-red-800',
  PRUEFEN: 'border-amber-300 bg-amber-50 text-amber-900',
  POTENZIAL: 'border-purple-300 bg-purple-50 text-purple-800',
}

/** Kräftige Farbe der Kategorie — für den Randstreifen und den Punkt in der Ergebnisliste. */
export const KATEGORIE_AKZENT: Record<Hinweiskategorie, string> = {
  NACHTRAGEN: 'bg-emerald-600',
  ENTFERNEN: 'bg-red-600',
  PRUEFEN: 'bg-amber-400',
  POTENZIAL: 'bg-purple-600',
}

export const STATUS = ['OFFEN', 'VORBEREITET', 'BESTAETIGT', 'TRIFFT_NICHT_ZU', 'SPAETER', 'GESCHLOSSEN'] as const
export type Hinweisstatus = (typeof STATUS)[number]

export const STATUS_TITEL: Record<Hinweisstatus, string> = {
  OFFEN: 'Offen',
  VORBEREITET: 'Geprüft, wartet auf Bestätigung',
  BESTAETIGT: 'Bestätigt',
  TRIFFT_NICHT_ZU: 'Trifft nicht zu',
  SPAETER: 'Später',
  GESCHLOSSEN: 'Erledigt',
}

/**
 * Beschriftung eines Zustands — für BESTAETIGT je nach Kategorie verschieden.
 *
 * Ein bestätigter Hinweis ist nicht fertig: Die Ziffer muss noch in InterARZT
 * nachgetragen oder korrigiert werden. Erst der nächste Prüflauf, der sie
 * nicht mehr findet, setzt „Erledigt". Die Beschriftung sagt deshalb, was als
 * Nächstes zu tun ist, und nicht, was schon geschehen ist.
 */
export function statusTitel(kategorie: Hinweiskategorie, status: Hinweisstatus): string {
  if (status !== 'BESTAETIGT') return STATUS_TITEL[status]
  if (kategorie === 'POTENZIAL') return 'Vorgemerkt — beim nächsten Besuch ansprechen'
  return kategorie === 'NACHTRAGEN' ? 'Bestätigt — in InterARZT nachtragen' : 'In InterARZT korrigieren'
}

/** Arbeitsvorräte der Hinweisliste: wer als Nächstes am Zug ist. */
export const VORRAETE = [
  { schluessel: 'zu-tun', titel: 'Zu prüfen', status: ['OFFEN', 'SPAETER'] },
  { schluessel: 'bestaetigung', titel: 'Wartet auf Bestätigung', status: ['VORBEREITET'] },
  { schluessel: 'umsetzen', titel: 'Umsetzen', status: ['BESTAETIGT'] },
  { schluessel: 'abgeschlossen', titel: 'Abgeschlossen', status: ['GESCHLOSSEN', 'TRIFFT_NICHT_ZU'] },
] as const satisfies readonly { schluessel: string; titel: string; status: readonly Hinweisstatus[] }[]

export function istStatus(wert: unknown): wert is Hinweisstatus {
  return typeof wert === 'string' && (STATUS as readonly string[]).includes(wert)
}

/**
 * Gründe für „trifft nicht zu" — eine feste Liste und kein Freitextfeld.
 *
 * Ein Freitext an einem Hinweis mit Patientennummer wird über kurz oder lang
 * zur Nebenakte: „hat wegen Depression abgesagt" stünde dann in einer
 * Datenbank, die ausdrücklich keine Diagnosen enthalten soll. Die Liste hält
 * fest, was für die Qualität der Regel zählt, und sonst nichts.
 */
export const GRUENDE = [
  'NICHT_ERBRACHT',
  'NICHT_DOKUMENTIERT',
  'VORAUSSETZUNG_FEHLT',
  'BEREITS_KORRIGIERT',
  'REGEL_IRRT',
] as const
export type Grund = (typeof GRUENDE)[number]

export const GRUND_TITEL: Record<Grund, string> = {
  NICHT_ERBRACHT: 'Leistung wurde nicht erbracht',
  NICHT_DOKUMENTIERT: 'Nicht ausreichend dokumentiert',
  VORAUSSETZUNG_FEHLT: 'Voraussetzung der Ziffer nicht erfüllt',
  BEREITS_KORRIGIERT: 'Ist bereits richtig abgerechnet',
  REGEL_IRRT: 'Der Hinweis ist fachlich falsch',
}

export function istGrund(wert: unknown): wert is Grund {
  return typeof wert === 'string' && (GRUENDE as readonly string[]).includes(wert)
}

/** Text der Pflichtbestätigung vor dem Bestätigen eines „Nachtragen"-Hinweises. */
export const BESTAETIGUNGSTEXT = 'Die Leistung wurde erbracht und ist in der Patientenakte dokumentiert.'

/** Cent → `16,56 €`. */
export function euro(cent: number): string {
  return `${(cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
}

/**
 * Der Satz zu einem Hinweis — aus Regel und Zählwerten zusammengesetzt, nicht
 * gespeichert. So steht in der Datenbank kein Text über einen Patienten, und
 * eine verbesserte Formulierung gilt sofort für alle bestehenden Hinweise.
 */
export function hinweistext(regelId: string, gop: string, angaben: Hinweisangaben): string {
  const a = angaben
  const bezug = a.bezug ? quartalAlsText(a.bezug) : 'Vorquartal'

  switch (regelId) {
    case 'VP_FEHLT':
      return `Hausärztliche Leistungen an ${a.tage ?? 1} Tag(en), aber keine Versichertenpauschale ${gop}.`
    case 'VP_MEHRFACH':
      return `Die Versichertenpauschale steht ${a.anzahl ?? 2}-mal im Quartal — berechnungsfähig ist sie einmal im Behandlungsfall.`
    case 'CHRONIKER_FEHLT':
      return `4-3-2-Regel erfüllt (Kontakte in ${a.quartale ?? 3} der letzten 4 Quartale), ${gop} zuvor abgerechnet und gesicherte Diagnose vorhanden — die ${gop} fehlt in diesem Quartal.`
    case 'CHRONIKER_KONTINUITAET':
      return `Die ${gop} steht im Fall, aber nur in ${a.quartale ?? 1} der letzten 4 Quartale gab es einen Behandlungsfall. Nach Hausarztwechsel mit H kennzeichnen, nach Wechsel der Betriebsstätte mit B.`
    case 'CHRONIKER_OHNE_DIAGNOSE':
      return `Die ${gop} steht im Fall, aber keine gesicherte Diagnose (G).`
    case 'INTENSIV_FEHLT':
      return `Die 03220 steht im Fall und die Datei zeigt ${a.tage ?? 2} Tage mit persönlichem Kontakt — wurde dabei die Behandlung überprüft oder angepasst, kommt der Zuschlag ${gop} in Betracht.`
    case 'INTENSIV_OHNE_BASIS':
      return `Der Zuschlag ${gop} steht ohne die Chronikerpauschale 03220 im Fall.`
    case 'INTENSIV_AUSSCHLUSS':
      return `Der Zuschlag ${gop} ist im Behandlungsfall nicht neben der ${a.neben ?? '01630'} berechnungsfähig.`
    case 'VSP_NEBEN_PAUSCHALEN':
      return `Die ${gop} steht im selben Quartal wie die Versorgungspauschale 03100 — daneben ist sie nicht berechnungsfähig.`
    case 'VSP_FOLGEQUARTAL':
      return `In ${bezug} wurde die Versorgungspauschale 03100 abgerechnet. Sie gilt für zwei Quartale — die ${gop} ist in diesem Quartal nicht berechnungsfähig.`
    case 'VSP_AM_SELBEN_TAG':
      return `Die ${gop} steht am selben Tag wie die Versorgungspauschale 03100 — nebeneinander nicht berechnungsfähig. An einem anderen Tag des Quartals wäre sie zulässig.`
    case 'VSP_OHNE_DIAGNOSE':
      return `Die ${gop} steht im Fall, aber keine der dafür vorgesehenen Diagnosen ist gesichert (G): Hypothyreose, Hyperlipidämie, essentielle Hypertonie ohne Krise oder idiopathische Gicht.`
    case 'VSP_ZUSCHLAG_OHNE_BASIS':
      return `Der Zuschlag ${gop} steht im Fall, in ${bezug} wurde aber keine Versorgungspauschale 03100 abgerechnet.`
    case 'VSP_ALTER':
      return `Die ${gop} gilt ab Beginn des 19. bis zum vollendeten 75. Lebensjahr — bitte das Alter prüfen.`
    case 'VSP_ZUSCHLAG_QUOTE':
      return `${a.anzahl ?? 0} Zuschläge ${gop} bei ${a.faelle ?? 0} Fällen mit 03100 in ${bezug} — zulässig sind höchstens ${a.grenze ?? 0}.`
    case 'GESPRAECH_BUDGET':
      return `${a.anzahl ?? 0} Gespräche ${gop} bei ${a.faelle ?? 0} Behandlungsfällen — vergütet werden rund ${a.grenze ?? 0}.`
    case 'GERIATRIE_NEBEN_DEMENZTEST':
      return `Die ${gop} steht im selben Quartal wie die ${a.neben ?? '03242'} — nebeneinander nicht berechnungsfähig.`
    case 'GERIATRIE_HAEUFIGKEIT':
      return `Die ${gop} steht ${a.anzahl ?? 3}-mal in den letzten vier Quartalen — berechnungsfähig ist sie höchstens zweimal im Krankheitsfall.`
    case 'GERIATRIE_VORAUSSETZUNG':
      return `Die ${gop} steht bei einer Person unter 70 Jahren ohne gesicherte Diagnose F00–F02, G30, G20.1 oder G20.2.`
    case 'KODIERUNG_OHNE_DIAGNOSE':
      return `Leistungen an ${a.tage ?? 1} Tag(en), aber keine Diagnose im Fall.`
    case 'VORSORGE_HAUTKREBS':
      return `In den ${a.quartale ?? 5} Quartalen seit Beginn des Vorjahres kein Hautkrebs-Screening abgerechnet — Anspruch ab 35 jedes zweite Kalenderjahr.`
    case 'VORSORGE_GESUNDHEITSUNTERSUCHUNG':
      return `In den ${a.quartale ?? 9} Quartalen seit Beginn des vorletzten Jahres keine Gesundheitsuntersuchung abgerechnet — Anspruch ab 35 alle drei Jahre.`
    case 'BESUCH_MITBESUCH_OHNE_BESUCH':
      return `Der Mitbesuch ${gop} steht an ${a.tage ?? 1} Tag(en), an denen die Praxis keinen Besuch nach 01410, 01411, 01412, 01415 oder 01418 abgerechnet hat.`
    case 'MEDIKATIONSPLAN_AUSSCHLUSS':
      return a.neben === '03362'
        ? `Die ${gop} ist im Krankheitsfall nicht neben dem geriatrischen Betreuungskomplex 03362 berechnungsfähig.`
        : `Die ${gop} ist im Behandlungsfall nicht neben der Chronikerpauschale ${a.neben ?? '03220'} berechnungsfähig — den Medikationsplan vergütet dort der Zuschlag 03222.`
    case 'MEDIKATIONSPLAN_HAEUFIGKEIT':
      return `Die ${gop} steht schon in einem der drei Vorquartale — berechnungsfähig ist sie einmal im Krankheitsfall.`
    case 'BAUCHAORTA_VORAUSSETZUNG':
      return `Die ${gop} ist nur bei Männern ab 65 Jahren und nur einmalig berechnungsfähig — bitte Geschlecht, Alter und frühere Abrechnung prüfen.`
    case 'VORSORGE_BAUCHAORTA':
      return `Mann ab 65 mit Gesundheitsuntersuchung im Quartal, die Aufklärung zum Bauchaorten-Screening ${gop} ist in den geladenen Quartalen nicht abgerechnet — Anspruch einmal im Leben.`
    case 'VP_ALTERSKLASSE':
      return `Abgerechnet ist die ${a.neben ?? '0300x'}, zum Alter am ersten Leistungstag gehört die ${gop}.`
    case 'VERMITTLUNG_OHNE_FACHARZT':
      return `Der Vermittlungszuschlag ${gop} steht ${a.anzahl ?? 1}-mal ohne die Betriebsstättennummer des Facharztes (Feld 5003) — ohne sie wird er abgesetzt.`
    case 'IMPFUNG_OHNE_CHARGE':
      return `${a.anzahl ?? 1} Impfleistung(en) ohne Chargennummer (Feld 5010), zum Beispiel die ${gop}.`
    case 'GESPRAECH_NEBEN_PSYCHOSOMATIK':
      return `Das Gespräch ${gop} steht am selben Tag wie die 35100 oder 35110 — in derselben Sitzung nicht berechnungsfähig. Waren es getrennte Kontakte, gehört an beide die Uhrzeit.`
    case 'GESPRAECH_IM_NOTFALL':
      return `Das Gespräch ${gop} steht am selben Tag wie eine Notfallpauschale — im Notfall und im Notdienst ist es nicht berechnungsfähig.`
    case 'GERIATRIE_BETREUUNG_EIN_KONTAKT':
      return `Die ${gop} steht neben der Versichertenpauschale, die Datei zeigt aber nur ${a.tage ?? 1} Kontakttag — verlangt ist ein weiterer persönlicher Kontakt.`
    case 'GERIATRIE_BETREUUNG_OHNE_ASSESSMENT':
      return `Die ${gop} steht im Fall, in den letzten vier Quartalen ist aber kein Basisassessment 03360 abgerechnet.`
    case 'GERIATRIE_BETREUUNG_MOEGLICH':
      return `Basisassessment 03360 in den letzten vier Quartalen und Leistungen an ${a.tage ?? 2} Tagen — der Betreuungskomplex ${gop} kommt in Betracht.`
    case 'GERIATRIE_ASSESSMENT_MOEGLICH':
      return a.anzahl ? `Geriatrisches Syndrom gesichert kodiert, Basisassessment ${gop} erst einmal im Krankheitsfall — ein zweites ist möglich.` : `Geriatrisches Syndrom gesichert kodiert (ab 70, jünger bei Demenz oder Parkinson), aber ohne Basisassessment ${gop}.`
    case 'CHRONIKER_MOEGLICH':
      return `Gesicherte Dauerdiagnose einer chronischen Erkrankung, aber weder ${gop} noch 03100 — bei Behandlung in drei der letzten vier Quartale kommt die ${gop} in Betracht.`
    case 'GESPRAECH_FREI':
      return `${a.anzahl ?? 0} Gespräche ${gop} bei ${a.faelle ?? 0} Behandlungsfällen — voll vergütet werden bis zu ${a.grenze ?? 0}.`
    case 'LABOR_KENNNUMMER_DIABETES':
      return `Diabetes gesichert kodiert und eigenes Labor im Fall, aber keine Kennnummer — die ${gop} nimmt die Diabetes-Laborwerte aus dem Laborbudget.`
    case 'CHRONIKER_AUSSCHLUSS':
      return `Die ${gop} steht neben der ${a.neben ?? 'ausgeschlossenen Leistung'} — nebeneinander nicht berechnungsfähig.`
    case 'VSP_MOEGLICH':
      return `Genau eine leichte chronische Erkrankung gesichert, keine weitere und keine Chronikerpauschale — die Versorgungspauschale ${gop} für zwei Quartale kommt in Betracht.`
    case 'EINMAL_IM_FALL':
      return `Die ${gop} steht ${a.anzahl ?? 2}-mal im Quartal — berechnungsfähig ist sie einmal im Behandlungsfall.`
    case 'EINMAL_AM_TAG':
      return `Die ${gop} steht ${a.anzahl ?? 1}-mal zu oft am selben Tag.`
    case 'REZEPT_NEBEN_LEISTUNG':
      return `Die ${gop} steht an ${a.tage ?? 1} Tag(en) neben einer anderen Leistung — daneben ist sie nicht berechnungsfähig.`
    case 'BESUCH_DOPPELT':
      return `Der Besuch ${gop} steht am selben Tag wie die ${a.neben ?? '01411–01415'} — nebeneinander nicht berechnungsfähig.`
    case 'SONOGRAPHIE_HAEUFIGKEIT':
      return `Die ${gop} steht ${a.anzahl ?? 3}-mal im Quartal — berechnungsfähig ist sie höchstens zweimal im Behandlungsfall.`
    case 'GU_NEBEN_LABOR':
      return `Die Laborziffer ${gop} steht am Tag der Gesundheitsuntersuchung 01732 — daneben nicht berechnungsfähig.`
    case 'GU_LABOR_FEHLT':
      return `Gesundheitsuntersuchung ab 35 ohne Labor im Quartal — ${gop} (${gop === '32880' ? 'Harnstreifentest' : gop === '32881' ? 'Glukose' : 'Lipidprofil'}) gehört dazu.`
    case 'GU_NEBEN_HAUTKREBS':
      return `Die ${gop} steht im selben Quartal wie die ${a.neben ?? '01732'} — neben der Gesundheitsuntersuchung gilt der Zuschlag 01746.`
    case 'VORSORGE_VORAUSSETZUNG':
      return a.neben ? `Die ${gop} ist ein Zuschlag zur ${a.neben}, die im Quartal fehlt.` : `Die ${gop} ist erst ab ${a.grenze ?? 0} Jahren berechnungsfähig — die Person ist am Tag der Leistung jünger.`
    case 'VORSORGE_INTERVALL':
      return `Die ${gop} wurde schon in ${bezug} abgerechnet — die Frist bis zur nächsten ist noch nicht abgelaufen.`
    case 'VORSORGE_HEPATITIS':
      return `Gesundheitsuntersuchung ab 35 ohne das einmalige Hepatitis-Screening — der Zuschlag ${gop} kommt in Betracht.`
    case 'VORSORGE_HAUTKREBS_ZUSCHLAG':
      return `Gesundheitsuntersuchung ab 35 ohne Hautkrebs-Screening — der Zuschlag ${gop} kommt in Betracht.`
    case 'IMPFUNG_UNBEKANNT':
      return (a.grenze ?? 0) > 0
        ? `Die Impfziffer ${gop} steht ohne oder mit einem unpassenden Buchstaben für die Dosis in der Datei.`
        : `Die Impfziffer ${gop} steht nicht im hinterlegten Verzeichnis der KVWL.`
    case 'IMPFUNG_ALTER':
      return `Die Impfziffer ${gop} ist an das Alter ${a.grenze ?? 0} gebunden — die Person ist am Impftag ${a.anzahl ?? 0} Jahre alt.`
    case 'IMPFUNG_DOPPELT':
      return `Die Impfung ${gop} steht ${a.anzahl ?? 2}-mal — bitte prüfen, ob eine davon ein Versehen ist.`
    case 'IMPFUNG_SATZUNGSLEISTUNG':
      return `Die ${gop} ist eine Reiseimpfung, die nur einzelne Kassen tragen — Kasse der Person prüfen.`
    case 'IMPFSERIE_OFFEN':
      return `Erste Dosis der Impfung ${gop} ${a.bezug ? `in ${bezug}` : 'im Quartal'}, die abschließende Dosis steht noch aus.`
    case 'IMPFUNG_GRIPPE_MOEGLICH':
      return gop === '89111' ? `Ab 60 Jahren und in dieser Saison ohne Grippeimpfung — die ${gop} kommt in Betracht.` : `Chronische Erkrankung und in dieser Saison ohne Grippeimpfung — die ${gop} kommt in Betracht.`
    case 'EBM_AUSSCHLUSS':
      return a.bezug
        ? `Die ${gop} steht hier, die ${a.neben ?? 'ausgeschlossene Ziffer'} in ${bezug} — im Krankheitsfall nicht nebeneinander berechnungsfähig.`
        : `Die ${gop} steht im selben Quartal wie die ${a.neben ?? 'ausgeschlossene Ziffer'} — laut Legende nicht nebeneinander berechnungsfähig.`
    case 'EBM_AUSSCHLUSS_SITZUNG':
      return `Die ${gop} steht an ${a.tage ?? 1} Tag(en) neben der ${a.neben ?? 'ausgeschlossenen Ziffer'} — in derselben Sitzung nicht nebeneinander berechnungsfähig.`
    case 'EBM_HAEUFIGKEIT':
      return `Die ${gop} steht ${a.anzahl ?? 1}-mal öfter in der Datei, als die Legende zulässt (höchstens ${a.grenze ?? 1}-mal).`
    case 'EBM_GESTRICHEN':
      return `Die ${gop} steht ${a.anzahl ?? 1}-mal im Fall, der EBM führt sie in diesem Quartal aber nicht mehr — sie stand zuletzt im EBM ${bezug} und ist seither gestrichen.`
    case 'EBM_ZUSCHLAG_OHNE_GRUNDLEISTUNG':
      return `Die ${gop} ist ein Zuschlag zur ${a.neben ?? 'Grundleistung'}, die im Quartal fehlt.`
    case 'DMP_DOKU_MEHRFACH':
      return a.bezug ? `Die Erstdokumentation ${gop} wurde schon in ${bezug} abgerechnet — sie gilt einmal im Leben.` : `Die DMP-Dokumentation ${gop} steht ${a.anzahl ?? 2}-mal im Quartal.`
    case 'DMP_FOLGEDOKU_FAELLIG':
      return `Zuletzt in ${bezug} dokumentiert — die Folgedokumentation ${gop} ist nach dem bisherigen Rhythmus fällig.`
    case 'DMP_DIABETES_MOEGLICH':
      return `Diabetes Typ 2 als Dauerdiagnose gesichert, aber keine DMP-Dokumentation in den geladenen Quartalen — Teilnahme am DMP prüfen (${gop}).`
    case 'DMP_DIAGNOSE_FEHLT':
      return a.neben
        ? `Die DMP-Dokumentation ${gop} gehört zu Diabetes Typ ${gop.startsWith('911') ? 1 : 2}, als Diagnose steht aber ${a.neben} — Ziffer oder Diagnose prüfen.`
        : `Die DMP-Dokumentation ${gop} (${dmpName(gop)}) steht ohne gesicherte Diagnose der Erkrankung im Quartal — ohne Einschreibediagnose keine Vergütung.`
    case 'DMP_SCHULUNG_OHNE_DMP':
      return `DMP-Schulung ${gop} abgerechnet, aber keine Dokumentation dieses DMP in den geladenen Quartalen — Einschreibung prüfen.`
    case 'DMP_SCHULUNG_BERECHTIGUNG':
      return `Die Schulung ${gop} dürfen nur Schwerpunktpraxen und diabetologisch besonders qualifizierte Ärzte abrechnen — Anerkennung der KVWL prüfen.`
    case 'DMP_SCHULUNG_MATERIAL_MEHRFACH':
      return a.neben
        ? `Materialpauschalen zweier Schulungen desselben DMP im Quartal (${a.neben} und ${gop}) — je Person grundsätzlich nur eine Schulung.`
        : a.bezug
          ? `Die Materialpauschale ${gop} wurde schon in ${bezug} abgerechnet — grundsätzlich einmal je Person.`
          : `Die Materialpauschale ${gop} steht ${a.anzahl ?? 2}-mal im Quartal — grundsätzlich einmal je Person.`
    case 'DMP_SCHULUNG_NICHT_NEBEN':
      return `Die Schulung ${gop} steht an ${a.tage ?? 1} Tag(en) neben der ${a.neben ?? 'ausgeschlossenen Ziffer'} — laut Anlage 14 nicht nebeneinander abrechenbar.`
    case 'DMP_FREMDE_LEISTUNG':
      return `Die ${gop} ist eine DMP-Leistung einer anderen Arztgruppe (${FREMDE_DMP_LEISTUNGEN.get(gop) ?? [...FREMDE_DMP_LEISTUNGEN].find(([g]) => g.startsWith(gop))?.[1] ?? 'nicht hausärztlich'}) — Nummer prüfen.`
    case 'DMP_HALTEPAUSCHALE_EINGETRAGEN':
      return 'Die Haltepauschale 90051A/B zahlt die KVWL von selbst aus — nicht in die Abrechnung eintragen.'
    case 'DMP_BETREUUNG_FEHLT':
      return `Im DMP ${gop === '90406' ? 'Osteoporose' : 'rheumatoide Arthritis'} eingeschrieben, aber ohne Betreuungspauschale ${gop} im Quartal — nach intensivem Gespräch abrechenbar.`
    case 'DMP_BETREUUNG_MEHRFACH':
      return a.neben
        ? `Die Sturzanamnese ${gop} steht neben der ${a.neben} — nicht nebeneinander abrechenbar.`
        : a.bezug
          ? `Die Sturzanamnese ${gop} steht ${a.anzahl ?? 3}-mal in vier Quartalen (zuletzt ${bezug}) — höchstens zweimal im Krankheitsfall.`
          : `Die ${gop} steht ${a.anzahl ?? 2}-mal im Quartal — ${gop === '90407' ? 'höchstens einmal im Quartal' : 'einmal im Behandlungsfall'}.`
    case 'IMPFUNG_STANDARD_AB_60':
      return `${a.anzahl ?? 1} Standardimpfung(en) dieses Alters sind in den geladenen Quartalen nicht abgerechnet, zuerst die ${gop} — Impfstatus prüfen.`
    case 'CHRONIKER_ZWEI_PERSOENLICH':
      return `Die ${gop} steht im Fall: Kontakte in ${a.quartale ?? 3} der letzten 4 Quartale, aber nur in ${a.anzahl ?? 1} ein persönlicher belegt — die 4-3-2-Regel verlangt zwei.`
    case 'CHRONIKER_OHNE_PERSOENLICHEN_KONTAKT':
      return `Die ${gop} steht im Fall, aber die Datei zeigt in diesem Quartal keinen persönlichen Kontakt (nur Video, Telefon, Rezept oder Labor).`
    case 'CHRONIKER_DIESELBE_ERKRANKUNG':
      return `Die ${gop} steht im Fall, aber keine gesicherte Diagnose steht in drei der letzten vier Quartale — die Kontakte müssen dieselbe Erkrankung betreffen.`
    case 'INTENSIV_ZWEI_KONTAKTE':
      return `Der Zuschlag ${gop} verlangt zwei persönliche Kontakte im Quartal — die Datei zeigt ${a.tage ?? 0}.`
    case 'CHRONIKER_432_ERFUELLT':
      return `4-3-2-Regel erfüllt (Kontakte in ${a.quartale ?? 3} der letzten 4 Quartale, chronische Erkrankung durchgehend gesichert) — die ${gop} wurde bisher nicht abgerechnet.`
    case 'KREBSVORSORGE_MANN_VORAUSSETZUNG':
      return a.grenze ? `Die ${gop} ist erst ab ${a.grenze} Jahren berechnungsfähig — die Person ist am Tag der Leistung jünger.` : `Die ${gop} (Krebsfrüherkennung beim Mann) steht bei einer Person, die in der Datei als weiblich geführt wird.`
    case 'KREBSVORSORGE_MANN_INTERVALL':
      return a.bezug ? `Die ${gop} wurde schon in ${bezug} abgerechnet — einmal im Kalenderjahr.` : `Die ${gop} steht ${a.anzahl ?? 2}-mal im Quartal — einmal im Kalenderjahr.`
    case 'KREBSVORSORGE_MANN_MOEGLICH':
      return `Mann ab 45, in diesem Kalenderjahr (${a.quartale ?? 1} ${(a.quartale ?? 1) === 1 ? 'Quartal' : 'Quartale'} geladen) keine Krebsfrüherkennung abgerechnet — die ${gop} kommt in Betracht.`
    case 'CHRONIKER_REIHENFOLGE':
      return `Die zweite Chronikerpauschale ${gop} steht vor der ersten, ${a.neben ?? '03220'} — der Zuschlag kann nicht vor der 03220 erbracht sein. Tage in InterARZT prüfen.`
    case 'INTENSIV_VOR_ZWEITEM_KONTAKT':
      return `Der Zuschlag ${gop} steht am Tag des ersten persönlichen Kontakts — vollständig erbracht ist er erst mit dem zweiten. An den Tag des zweiten Kontakts legen.`
    case 'CHRONIKER_VOR_VERSICHERTENPAUSCHALE':
      return `Die Chronikerpauschale ${gop} steht vor der Versichertenpauschale — als Zuschlag dazu gehört sie nicht vor die Grundleistung. Tage in InterARZT prüfen.`
    case 'GERIATRIE_REIHENFOLGE':
      return `Der Betreuungskomplex ${gop} steht vor dem Basisassessment ${a.neben ?? '03360'} — er setzt dessen Ergebnisse voraus.`
    case 'BAUCHAORTA_REIHENFOLGE':
      return a.bezug
        ? `Die Aufklärung ${gop} steht hier, die Ultraschalluntersuchung ${a.neben ?? '01748'} schon in ${bezug} — die Aufklärung geht dem Screening voraus.`
        : `Die Ultraschalluntersuchung ${gop} steht vor der Aufklärung ${a.neben ?? '01747'} — die Aufklärung geht dem Screening voraus.`
    case 'IMPFSERIE_REIHENFOLGE':
      return `Die Impfung ${gop} steht mit dem Buchstaben der letzten Dosis an einem früheren Tag als mit dem Buchstaben einer ersten Dosis — Buchstaben vertauscht?`
    case 'DMP_REIHENFOLGE':
      return `Die Folgedokumentation ${gop} steht vor der Erstdokumentation ${a.neben ?? 'des Programms'} desselben DMP.`
    case 'VORSORGE_DARMKREBS_BERATUNG':
      return `Zwischen 50 und 54 Jahren und in den geladenen Quartalen (${a.quartale ?? 1}) keine Beratung zur Darmkrebs-Früherkennung — die ${gop} kommt in Betracht (einmal im Leben).`
    default:
      return regel(regelId)?.titel ?? 'Hinweis'
  }
}
