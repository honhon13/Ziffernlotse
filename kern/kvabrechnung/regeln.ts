import {
  CHRONIKER,
  CHRONIKER_INTENSIV,
  GESPRAECH,
  GESPRAECHSBUDGET_JE_FALL,
  VERSICHERTENPAUSCHALEN,
  VERSORGUNG_ZUSCHLAG,
  VERSORGUNG_ZUSCHLAG_ANTEIL,
  VERSORGUNGSPAUSCHALE,
  VERSORGUNGSPAUSCHALE_AB,
  alterImQuartal,
  punkteAusCent,
  punkteVon,
} from './ebm'
import { alterAm, verschiebeQuartal } from './quartal'
import { regionalvarianten, regionalziffer } from '../ziffernvorschlag/regional'
import { AUTOMATISCH, BGAT_HYPOS, CGM_SCHULUNGEN, DMP_PROGRAMME, DMP_SCHULUNGEN, FREMDE_DMP_LEISTUNGEN, MATERIALPAUSCHALEN, schulungsrecht, type Dmp, type Dmpprogramm } from '../ziffernvorschlag/regional.dmp'
import { aktiveRegion, region } from '../produkt/regionen'
import { EBM_REGELN } from './ebmregeln.daten'
import { ebmPreisCent } from '../ziffernvorschlag/ebmpreise'
import { ueberlagert } from '../ziffernvorschlag/ebmvorfassung'
import { gestrichen } from '../ziffernvorschlag/ebmzeiten'
import type { Ebmregelzeile } from './ebmregelleser'
import type { Diagnose, Fall, Hinweisangaben, Hinweiskategorie, Leistung, Quartal } from './typen'

/**
 * Das Regelwerk der KV-Abrechnungsprüfung.
 *
 * ── Jede Regel ist von Hand aus dem EBM abgeleitet ──────────────────────────
 * Es gibt keine erzeugten Regeln. Jede trägt ihre Fundstelle, und wer eine
 * ändert, liest dort nach. Das Regelwerk ist klein, weil es stimmen soll:
 * Eine Regel, die zu oft falsch anschlägt, bringt die Praxis dazu, auch die
 * richtigen Hinweise wegzuklicken.
 *
 * ── Ein Hinweis ist ein Prüfauftrag, kein Befund ────────────────────────────
 * Die Probeabrechnung zeigt, was abgerechnet ist — nicht, was in der Akte
 * steht. „Nachtragen" heißt deshalb immer: in der Akte nachsehen, und nur
 * nachtragen, was erbracht und dokumentiert ist. Keine Regel hier darf so
 * formuliert sein, als wüsste sie es besser als die Akte.
 *
 * ── Was eine Regel sieht ────────────────────────────────────────────────────
 * Den Fall, den sie prüft, und über `Bestand` die anderen Quartale derselben
 * Person. Regeln, die zurückblicken, prüfen zuerst, ob das Quartal überhaupt
 * geladen ist (`istGeladen`) — ein fehlendes Vorquartal ist kein Beleg dafür,
 * dass die Person nicht da war.
 *
 * ── Die Kennung ist die Identität ───────────────────────────────────────────
 * `id` steht in der Datenbank an jedem Hinweis. Eine umbenannte Regel verliert
 * den Bearbeitungsstand aller ihrer Hinweise. Was sich ändern darf, ist
 * `fassung` — sie wird am Prüflauf festgehalten.
 */

export interface Bestand {
  /** Der Fall einer Person in einem Quartal, sofern geladen und vorhanden. */
  fall(patientennummer: string, quartal: Quartal): Fall | undefined
  /** Enthielten die geladenen Dateien dieses Quartal überhaupt? */
  istGeladen(quartal: Quartal): boolean
  /** Alle Fälle eines Quartals — für die praxisweiten Regeln. */
  faelleIm(quartal: Quartal): readonly Fall[]
}

export interface Treffer {
  /** Die Ziffer, um die es geht — ohne Zusatzbuchstabe. */
  gop: string
  punkte: number
  angaben?: Hinweisangaben
  /**
   * Fehlt die Ziffer: der Tag, an dem sie fachlich hingehört (`leistungstage.ts`).
   * Nur setzen, wo der EBM ihn eindeutig festlegt — sonst bleibt der Tag offen.
   */
  eintragstag?: string
  /** Bleibt der Tag offen: die Tage, die in Frage kommen (sonst die Kontakttage). */
  moeglicheTage?: string[]
}

export interface Regel {
  id: string
  /** Wird hochgezählt, wenn sich die Logik ändert. */
  fassung: number
  titel: string
  kategorie: Hinweiskategorie
  /** Wo im EBM die Regel steht. */
  fundstelle: string
  /** Was geprüft wird und was die Regel NICHT wissen kann. */
  beschreibung: string
  /** Erstes Quartal, in dem die Regel gilt. */
  gueltigAb?: Quartal
  /** Letztes Quartal, in dem die Regel gilt. */
  gueltigBis?: Quartal
  /** Je Fall. */
  pruefe?: (fall: Fall, bestand: Bestand) => Treffer[]
  /** Einmal je Quartal für die ganze Praxis. */
  pruefePraxis?: (quartal: Quartal, bestand: Bestand) => Treffer[]
}

// ── Hilfen ───────────────────────────────────────────────────────────────────

/** Die Ziffer ohne Zusatzbuchstabe: `03220H` → `03220`. */
export function grundziffer(gop: string): string {
  return gop.slice(0, 5)
}

/** Wie oft eine Ziffer im Fall steht, Multiplikator eingerechnet. */
export function anzahlVon(fall: Fall, gop: string | readonly string[]): number {
  const gesucht = typeof gop === 'string' ? [gop] : gop
  let summe = 0
  for (const l of fall.leistungen) if (gesucht.includes(grundziffer(l.gop))) summe += l.anzahl
  return summe
}

function hat(fall: Fall, gop: string | readonly string[]): boolean {
  return anzahlVon(fall, gop) > 0
}

/**
 * Steht die Chronikerpauschale mit einer Kennzeichnung im Fall, die die
 * Kontakte in der eigenen Praxis ersetzt? H (bundesweit, KBV): Hausarztwechsel,
 * Ende der HZV, Wechsel von PKV zu GKV, neue oder übernommene Praxis. Dazu,
 * was die KV des eingestellten Bezirks zusätzlich vorsieht
 * (`chronikerkennzeichen` in `kern/produkt/regionen.ts`) — in Westfalen-Lippe
 * B: neue Betriebsstättennummer, die Person folgt ihrem Arzt.
 */
function hatHKennzeichen(fall: Fall): boolean {
  const buchstaben = `H${region(aktiveRegion())?.chronikerkennzeichen?.buchstaben ?? ''}`
  return fall.leistungen.some((l) => (grundziffer(l.gop) === CHRONIKER || grundziffer(l.gop) === CHRONIKER_INTENSIV) && l.gop.length === 6 && buchstaben.includes(l.gop[5]))
}

function hatGesicherteDiagnose(fall: Fall): boolean {
  return fall.diagnosen.some((d) => d.sicherheit === 'G')
}

/**
 * Ziffern, die keinen persönlichen Kontakt belegen: Verwaltungskomplex,
 * Wiederholungsrezept, Labor (Kapitel 32), Kostenpauschalen (Kapitel 40) und
 * die wertneutralen Kennzeichnungen (88…).
 */
export function belegtKontakt(gop: string): boolean {
  const g = grundziffer(gop)
  if (g === '01430' || g === '01435' || g === '01820') return false
  if (inBereichen(g, OHNE_ARZTKONTAKT)) return false
  // Die Chronikerpauschalen verlangen selbst persönliche Kontakte — als Beleg dafür
  // zählen sie nicht, sonst bestätigte eine 03221 auf einem Rezept- oder Telefontag sich selbst.
  if (g === CHRONIKER || g === CHRONIKER_INTENSIV) return false
  // Das Kontaktkennzeichen der KV des eingestellten Bezirks (KVWL 91215, KVB 99215):
  // Es gibt es genau dafür — einen Kontakt zu belegen, an dessen Tag sonst nichts
  // abrechenbar ist. Die Nummer einer anderen KV belegt nichts.
  if (g === region(aktiveRegion())?.kontaktkennzeichen?.gop) return true
  // Andere regionale Kennziffern der KV (86…, 88…, 90…, 91…) sagen nichts über einen
  // Kontakt. Die Impfziffern 89… bleiben: Eine Impfung findet in der Praxis statt.
  if (/^(8[0-8]|9)/.test(g)) return false
  return !(g.startsWith('32') || g.startsWith('40'))
}

/**
 * Ziffern, die keinen Arzt-Patienten-Kontakt belegen — nach ihrer Legende im
 * EBM 4/2026. Ein Arzt-Patienten-Kontakt verlangt die gleichzeitige
 * Anwesenheit von Arzt und Patient (Allgemeine Bestimmungen 4.3.1); diese
 * Leistungen entstehen ohne sie oder werden von der KV zugesetzt:
 *   ePA- und Telematik-Zuschläge (01431, 01642, 01648), telefonische Kontakte
 *   (01438), Fallkonferenzen und Telekonsile ohne Patient (01442, 01443,
 *   01670–01672, 01681, 01682, 01758, 01881, 37120, 37320, 37550–37556,
 *   37650–37656 für Kinder und Jugendliche, 37720, 37804), Auswertung digitaler Gesundheitsanwendungen (01470–01483),
 *   Berichte, Briefe und Bescheinigungen (01600–01626 ohne 01613), Vorhaltepauschalen und
 *   ihre Zuschläge (03040–03048, 03060, 03061), Besuche der NäPA bzw. der
 *   Praxismitarbeiter in Abwesenheit des Arztes (03062–03065, 38100–38207),
 *   der KV-Zuschlag 03222, Langzeit-EKG und -Blutdruck (Anlegen und Auswertung:
 *   03241, 03322, 03324), Telemonitoring (03326) und die Pauschalen für
 *   Koordination, Telefon und Erreichbarkeit der Kooperationsverträge (37105,
 *   37314, 37317, 37318, 37400, 37530, 37570, 37630, 37714).
 */
const OHNE_ARZTKONTAKT = [
  '01431', '01438', '01442', '01443', ['01470', '01483'], ['01600', '01612'], ['01615', '01626'], '01642', '01648',
  ['01670', '01672'], '01681', '01682', '01758', '01881',
  ['03040', '03048'], ['03060', '03065'], '03222', '03241', '03322', '03324', '03326',
  '37105', '37120', '37314', '37317', '37318', '37320', '37400', '37530', ['37550', '37556'], '37570', '37630', ['37650', '37656'], '37714', '37720', '37804',
  ['38100', '38207'],
] as const

/** Der früheste Leistungstag des Falls — der Tag der ersten Inanspruchnahme. */
function ersterTag(fall: Fall): string | null {
  let erster: string | null = null
  for (const l of fall.leistungen) if (erster === null || l.datum < erster) erster = l.datum
  return erster
}

/** Die Versichertenpauschale, die zum Alter gehört. */
function altersklasse(jahre: number): string {
  if (jahre < 4) return '03001'
  if (jahre < 18) return '03002'
  if (jahre < 54) return '03003'
  return jahre < 75 ? '03004' : '03005'
}

/** Ist eines der drei Vorquartale geladen? Dann können die genaueren Regeln urteilen. */
function vorgeschichteGeladen(fall: Fall, bestand: Bestand): boolean {
  for (let zurueck = 1; zurueck <= 3; zurueck++) {
    if (bestand.istGeladen(verschiebeQuartal(fall.quartal, -zurueck))) return true
  }
  return false
}

/**
 * Erkrankungen, bei denen eine kontinuierliche hausärztliche Betreuung die
 * Regel ist — für den HINWEIS auf eine mögliche Chronikerpauschale. Keine
 * Liste des EBM: Der verlangt „mindestens eine lebensverändernde chronische
 * Erkrankung" und nennt keine Kodes. Bewusst eng gehalten; die leichten
 * Erkrankungen der Versorgungspauschale (Hypertonie, Fettstoffwechsel,
 * Hypothyreose, Gicht) stehen NICHT darin.
 */
const CHRONISCHE_DIAGNOSEN = [
  'E10', 'E11', 'E12', 'E13', 'E14', // Diabetes mellitus
  'I20', 'I25', 'I48', 'I50', 'I70', // KHK, Vorhofflimmern, Herzinsuffizienz, Atherosklerose
  'J44', 'J45', // COPD, Asthma
  'N18', // chronische Nierenkrankheit
  'G20', 'G30', 'G35', 'G40', 'F00', 'F01', 'F02', 'F03', // Parkinson, Alzheimer, MS, Epilepsie, Demenz
  'M05', 'M06', 'K50', 'K51', // rheumatoide Arthritis, Crohn, Colitis ulcerosa
] as const

/**
 * Geriatrietypische Morbidität nach der Präambel 3.2.4 Nr. 1 des EBM — soweit
 * sie sich am Kode erkennen lässt: kognitive Defizite, Immobilität und
 * Sturzneigung, Schwindel, Inkontinenz, Dekubitus, Fehl- und Mangelernährung,
 * Störungen im Flüssigkeits- und Elektrolythaushalt, Depression und Angst,
 * chronische Schmerzen, Sensibilitätsstörungen, herabgesetzte Belastbarkeit
 * und Gebrechlichkeit, starke Seh- oder Hörbehinderung. Erweitert im Dezember
 * 2026 nach dem Abgleich mit Dr. Clever, das deutlich mehr Syndrome kennt.
 */
const GERIATRISCHE_DIAGNOSEN = [
  'F00', 'F01', 'F02', 'F03', 'F06.7', 'G30', 'G20', 'R41', // kognitive Defizite, Demenz, Parkinson
  'R26', 'R29.6', 'R42', 'Z74.0', // Gangstörung, Sturzneigung, Schwindel, Immobilität
  'R32', 'R15', 'N39.3', 'N39.4', // Inkontinenz
  'L89', // Dekubitus
  'E40', 'E41', 'E42', 'E43', 'E44', 'E45', 'E46', 'R63.4', 'R63.6', // Fehl- und Mangelernährung
  'E86', 'E87', // Flüssigkeits- und Elektrolythaushalt
  'F32', 'F33', 'F41', // Depression, Angst
  'R52.1', 'R52.2', 'F45.4', // chronische Schmerzen
  'R20', 'G62', 'G63', // Sensibilitätsstörungen, Polyneuropathie
  'R53', 'R54', 'M62.5', 'U50', 'U51', // herabgesetzte Belastbarkeit, Gebrechlichkeit, Sarkopenie, Funktionseinschränkung
  'H54', 'H90', 'H91', // starke Seh- oder Hörbehinderung
  'G81', 'I69', // Hemiplegie, Folgen eines Schlaganfalls
] as const

/** Unter 70 Jahren kommen die geriatrischen Leistungen nur bei diesen Diagnosen in Frage (Präambel 3.2.4). */
const GERIATRIE_UNTER_70 = ['F00', 'F01', 'F02', 'G30', 'G20.1', 'G20.2'] as const

/** Kennnummern, die Laborleistungen vom Laborbudget ausnehmen (Kapitel 32, Präambel). */
const LABORKENNNUMMERN = ['32005', '32006', '32007', '32008', '32009', '32010', '32011', '32012', '32013', '32014', '32015', '32016', '32017', '32018', '32019', '32020', '32021', '32022', '32023'] as const

/**
 * Tage mit einer Leistung, die auf einen persönlichen Kontakt schließen lässt.
 *
 * Eine NÄHERUNG: Ob der Kontakt persönlich war, steht in der Akte und nicht in
 * der Abrechnungsdatei. Regeln, die hiermit zählen, sagen das in ihrem Text.
 */
export function kontakttage(fall: Fall): number {
  return new Set(fall.leistungen.filter((l) => belegtKontakt(l.gop)).map((l) => l.datum)).size
}

/** Deckt eine 03100 aus dem Vorquartal dieses Quartal mit ab (Halbjahrespauschale)? */
function vomVorquartalAbgedeckt(fall: Fall, bestand: Bestand): boolean {
  const vor = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -1))
  return vor !== undefined && hat(vor, VERSORGUNGSPAUSCHALE)
}

/** Krebsfrüherkennung beim Mann: ab 45 Jahren, einmal im Kalenderjahr. */
const KREBSVORSORGE_MANN = '01731'

/** Zuschlag für die Videosprechstunde und die Kennzeichnung „im Quartal ausschließlich Video". */
const VIDEOZUSCHLAG = '01450'
const NUR_VIDEO = '88220'

/**
 * Tage mit einem PERSÖNLICHEN Kontakt — soweit die Datei das zeigt: ein Tag
 * mit einer Leistung, die einen Kontakt belegt, und ohne den Zuschlag für die
 * Videosprechstunde. Steht die 88220 im Fall, fanden alle Kontakte per Video
 * statt.
 */
function persoenlicheTage(fall: Fall): number {
  return persoenlicheTagliste(fall).length
}

/** Die Tage mit persönlichem Kontakt (siehe `persoenlicheTage`), aufsteigend. */
function persoenlicheTagliste(fall: Fall): string[] {
  return [...new Set(persoenlicheKontakte(fall))]
}

/**
 * Die persönlichen Kontakte des Quartals, aufsteigend — je Kontakt sein Tag.
 * Ein Tag zählt einmal; mehrmals nur, wenn die Datei an ihm verschiedene
 * Uhrzeiten (Feld 5006) führt, wie die KV sie bei mehreren Kontakten am selben
 * Tag verlangt. Ein Tag oder eine Uhrzeit mit dem Videozuschlag (01450) oder
 * der Video-Authentifizierung (01444) ist kein persönlicher Kontakt.
 */
function persoenlicheKontakte(fall: Fall): string[] {
  if (hat(fall, NUR_VIDEO)) return []
  const video = fall.leistungen.filter((l) => VIDEOKENNZEICHEN.includes(grundziffer(l.gop)))
  const istVideo = (l: Leistung) => video.some((v) => v.datum === l.datum && (!v.uhrzeit || !l.uhrzeit || v.uhrzeit === l.uhrzeit))
  const jeTag = new Map<string, Set<string>>()
  const pauschaltage = chronikerKontakttage(fall)
  for (const l of fall.leistungen) {
    if (!(belegtKontakt(l.gop) || pauschaltage.has(l.datum)) || istVideo(l)) continue
    const zeiten = jeTag.get(l.datum) ?? new Set<string>()
    if (l.uhrzeit) zeiten.add(l.uhrzeit)
    jeTag.set(l.datum, zeiten)
  }
  return [...jeTag].sort(([a], [b]) => a.localeCompare(b)).flatMap(([tag, zeiten]) => Array<string>(Math.max(1, zeiten.size)).fill(tag))
}

/**
 * Tage, an denen eine Chronikerpauschale (03220/03221) steht und sonst nichts,
 * was auf einen Tag OHNE persönlichen Kontakt deutet — kein Verwaltungskomplex
 * oder Wiederholungsrezept (01430, 01435, 01820), keine Leistung ohne
 * Arzt-Patienten-Kontakt (NäPA-Besuch, Fallkonferenz, Brief …).
 *
 * Die Praxis trägt die 03221 an dem Tag ein, an dem der zweite Kontakt
 * stattfand; steht sie dort allein, ist der Tag ein Kontakt. Auf einem Rezept-
 * oder Telefontag bestätigt sie sich dagegen nicht selbst. Abgeglichen mit
 * Dr. Clever (Dezember 2026), das solche Tage ebenso zählt.
 */
function chronikerKontakttage(fall: Fall): Set<string> {
  const tage = new Set<string>()
  for (const [tag, leistungen] of jeTag(fall)) {
    if (!leistungen.some((l) => grundziffer(l.gop) === CHRONIKER || grundziffer(l.gop) === CHRONIKER_INTENSIV)) continue
    const mittelbar = leistungen.some((l) => {
      const g = grundziffer(l.gop)
      return g === '01430' || g === '01435' || g === '01820' || inBereichen(g, OHNE_ARZTKONTAKT)
    })
    if (!mittelbar) tage.add(tag)
  }
  return tage
}

/** Der erste Tag mit einem Arzt-Patienten-Kontakt (persönlich oder Video) — dort gehört die Versichertenpauschale hin. */
function ersterKontakttag(fall: Fall): string | undefined {
  return fall.leistungen.filter((l) => belegtKontakt(l.gop)).map((l) => l.datum).sort()[0]
}

/**
 * Wohin eine fehlende 03220 gehört: Sie ist Zuschlag zur Versichertenpauschale
 * und verlangt einen persönlichen Kontakt — also der erste Tag mit
 * persönlichem Kontakt am oder nach dem Tag der Versichertenpauschale.
 */
function chronikerTag(fall: Fall): string | undefined {
  const vp = fruehesterTag(fall, VERSICHERTENPAUSCHALEN) ?? ''
  return persoenlicheTagliste(fall).find((t) => t >= vp)
}

/**
 * Wohin eine fehlende 03221 gehört: an den Tag, an dem der zweite persönliche
 * Kontakt erreicht ist — und nicht vor die 03220, zu der sie Zuschlag ist.
 */
function intensivTag(fall: Fall): string | undefined {
  const tage = persoenlicheTagliste(fall)
  const basis = fruehesterTag(fall, CHRONIKER)
  if (!basis) return undefined
  // Der Tag der 03220 kommt selbst in Frage: Sie verlangt einen persönlichen Kontakt.
  return [...new Set([...tage, basis])].sort().find((t) => t >= basis && tage.filter((x) => x <= t).length >= 2)
}

/** Zuschläge, die einen Kontakt als Videosprechstunde kennzeichnen. */
const VIDEOKENNZEICHEN = [VIDEOZUSCHLAG, '01444']

/**
 * Stehen Scheine verschiedener Kostenträger im Fall? Dann sind es zwei
 * Behandlungsfälle (Kassenwechsel), und welche Leistung zu welchem gehört,
 * zeigt der zusammengeführte Fall nicht mehr — die Regeln zur 03221 schweigen.
 */
const kassenwechsel = (fall: Fall) => fall.kostentraeger.length > 1

/**
 * Wird die 03220 dieses Falls nach einer anderen Regel gestrichen? Dann ist es
 * widersinnig, den Zuschlag 03221 nachtragen zu lassen.
 */
function chronikerFaellt(fall: Fall, bestand: Bestand): boolean {
  return ['CHRONIKER_KONTINUITAET', 'CHRONIKER_AUSSCHLUSS', 'VSP_NEBEN_PAUSCHALEN', 'VSP_FOLGEQUARTAL'].some((id) => {
    const r = regel(id)
    return !!r?.pruefe && giltIm(r, fall.quartal) && r.pruefe(fall, bestand).some((t) => t.gop === CHRONIKER)
  })
}

/** Der früheste Tag, an dem eine der Ziffern im Fall steht — `null`, wenn keine. */
function fruehesterTag(fall: Fall, gop: string | readonly string[]): string | null {
  const gesucht = typeof gop === 'string' ? [gop] : gop
  let erster: string | null = null
  for (const l of fall.leistungen) if (gesucht.includes(grundziffer(l.gop)) && (erster === null || l.datum < erster)) erster = l.datum
  return erster
}

/** Wie die Person in einem Quartal in der Praxis war — nach dem, was die Datei zeigt. */
type Kontaktart = 'persoenlich' | 'video' | 'mittelbar' | 'keiner'
function kontaktart(fall: Fall | undefined): Kontaktart {
  if (!fall || fall.leistungen.length === 0) return 'keiner'
  if (persoenlicheTage(fall) > 0) return 'persoenlich'
  if (hat(fall, NUR_VIDEO) || hat(fall, VIDEOZUSCHLAG)) return 'video'
  // Wiederholungsrezept, Telefon, Labor: ein Kontakt nach 4.3.1, aber kein persönlicher.
  return 'mittelbar'
}

interface Kontinuitaet {
  /** Quartale mit mindestens einem Kontakt, das geprüfte eingeschlossen. */
  quartale: number
  /** Davon mit persönlichem Kontakt … */
  persoenlich: number
  /** … und nur mit Videosprechstunde. */
  video: number
  /** Falsch, sobald eines der drei Vorquartale nicht geladen ist: Die Zahlen sind dann Untergrenzen. */
  vollstaendig: boolean
  /** Die 03100 stand zwei Quartale vor dem geprüften — dann gilt die Behandlung als kontinuierlich. */
  durchVersorgungspauschale: boolean
}

/**
 * Die „4-3-2-Regel" (EBM 3.2.2, Präambel): In den letzten VIER Quartalen
 * (das geprüfte eingeschlossen) in mindestens DREI je ein
 * Arzt-Patienten-Kontakt wegen derselben Erkrankung in derselben Praxis, in
 * mindestens ZWEI davon persönlich — einer der beiden darf eine
 * Videosprechstunde sein. Der dritte darf mittelbar sein (Wiederholungsrezept,
 * Telefon). Seit dem 1. Juli 2026 gilt die Behandlung auch als kontinuierlich,
 * wenn zwei Quartale zuvor die Versorgungspauschale 03100 berechnet wurde.
 *
 * Was die Datei NICHT zeigt: ob die Kontakte dieselbe Erkrankung betrafen —
 * und ob ein Kontakt wirklich persönlich war (`persoenlicheTage` nähert das).
 */
function kontinuitaet(fall: Fall, bestand: Bestand): Kontinuitaet {
  const k: Kontinuitaet = { quartale: 0, persoenlich: 0, video: 0, vollstaendig: true, durchVersorgungspauschale: false }
  const zaehle = (art: Kontaktart) => {
    if (art === 'keiner') return
    k.quartale++
    if (art === 'persoenlich') k.persoenlich++
    if (art === 'video') k.video++
  }
  zaehle(kontaktart(fall))
  for (let zurueck = 1; zurueck <= 3; zurueck++) {
    const quartal = verschiebeQuartal(fall.quartal, -zurueck)
    if (!bestand.istGeladen(quartal)) {
      k.vollstaendig = false
      continue
    }
    const damals = bestand.fall(fall.patientennummer, quartal)
    if (zurueck === 2 && damals && hat(damals, VERSORGUNGSPAUSCHALE)) k.durchVersorgungspauschale = true
    const art = kontaktart(damals)
    if (art !== 'keiner') {
      zaehle(art)
      continue
    }
    // Das Folgequartal einer 03100 zählt als behandelt, auch ohne Schein — aber nicht als persönlicher Kontakt.
    const davor = bestand.fall(fall.patientennummer, verschiebeQuartal(quartal, -1))
    if (davor && hat(davor, VERSORGUNGSPAUSCHALE)) zaehle('mittelbar')
  }
  return k
}

/** Drei Quartale mit Kontakt, zwei davon persönlich (einer davon darf Video sein) — oder die 03100 zwei Quartale zuvor. */
function erfuellt432(k: Kontinuitaet): boolean {
  if (k.durchVersorgungspauschale) return true
  return k.quartale >= 3 && k.persoenlich + Math.min(1, k.video) >= 2 && k.persoenlich >= 1
}

/**
 * Gesicherte Diagnosen (dreistelliger ICD-Kode), die in mindestens drei der
 * letzten vier Quartale im Fall stehen — „dieselbe gesicherte chronische
 * Erkrankung". `null`: nicht entscheidbar, weil in einem behandelten Quartal
 * gar keine Diagnosen in der Datei stehen.
 */
function durchgehendeDiagnosen(fall: Fall, bestand: Bestand): Set<string> | null {
  const jeKode = new Map<string, number>()
  for (let zurueck = 0; zurueck <= 3; zurueck++) {
    const f = zurueck === 0 ? fall : bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
    if (!f || f.leistungen.length === 0) continue
    if (f.diagnosen.length === 0) return null
    for (const kode of new Set(f.diagnosen.filter((d) => d.sicherheit === 'G').map((d) => d.icd.slice(0, 3)))) jeKode.set(kode, (jeKode.get(kode) ?? 0) + 1)
  }
  return new Set([...jeKode].filter(([, n]) => n >= 3).map(([kode]) => kode))
}

/** Ziffern des Kapitels 3, die eine Versichertenpauschale als Grundlage voraussetzen. */
function istHausaerztlicheLeistung(gop: string): boolean {
  const g = grundziffer(gop)
  if (!g.startsWith('03')) return false
  if ((VERSICHERTENPAUSCHALEN as readonly string[]).includes(g)) return false
  // Versorgungspauschale samt Zuschlag und alles, was die KV selbst zusetzt.
  return !['03100', '03110', '03008', '03010', '03020', '03040', '03041', '03042', '03043', '03044', '03045'].includes(g)
}

const alter = (fall: Fall) => alterImQuartal(fall.geburtsdatum, fall.quartal)

/** Steht eine der Diagnosen gesichert im Fall? Vergleich am Anfang des Kodes. */
function hatDiagnose(fall: Fall, kodes: readonly string[]): boolean {
  return fall.diagnosen.some((d) => d.sicherheit === 'G' && kodes.some((k) => d.icd.startsWith(k)))
}

/** Laborleistungen der Gesundheitsuntersuchung (Anlage 1 der Richtlinie). */
const GU_LABORZIFFERN = ['32880', '32881', '32882'] as const

/** Kommt die Person für geriatrische Leistungen in Frage? 70 oder älter, sonst nur mit Demenz, Alzheimer oder Parkinson (Präambel 3.2.4). */
function geriatrischMoeglich(fall: Fall): boolean {
  const jahre = alter(fall)
  if (jahre !== null && jahre >= 70) return true
  return hatDiagnose(fall, GERIATRIE_UNTER_70)
}

const abrechnungJeBestand = new WeakMap<Bestand, Map<string, boolean>>()

/** Rechnet die Praxis eine der Ziffern in einem der Quartale überhaupt ab? */
function praxisRechnetAb(bestand: Bestand, gops: readonly string[], quartale: readonly Quartal[]): boolean {
  let merker = abrechnungJeBestand.get(bestand)
  if (!merker) abrechnungJeBestand.set(bestand, (merker = new Map()))
  const schluessel = `${gops.join()}|${quartale.join()}`
  let ergebnis = merker.get(schluessel)
  if (ergebnis === undefined) {
    ergebnis = quartale.some((q) => bestand.faelleIm(q).some((f) => hat(f, gops)))
    merker.set(schluessel, ergebnis)
  }
  return ergebnis
}

/**
 * Gemeinsame Prüfung der Vorsorge-Regeln.
 *
 * `jahreZurueck` = wie viele Kalenderjahre vor dem laufenden frei von der
 * Untersuchung sein müssen (Hautkrebs 1, Gesundheitsuntersuchung 2).
 *
 * ── Warum so streng ─────────────────────────────────────────────────────────
 * „In den geladenen Dateien nicht gefunden" hieße bei fünf Quartalen: fast
 * jede Person über 35. Das wäre eine Liste, die niemand abarbeitet. Die Regel
 * meldet deshalb nur, wenn die Dateien den ganzen Zeitraum abdecken — und
 * schweigt sonst.
 */
function vorsorge(fall: Fall, bestand: Bestand, gops: readonly string[], ziel: string, jahreZurueck: number, ab = 35, geschlecht?: string): Treffer[] {
  const jahre = alter(fall)
  if (jahre === null || jahre < ab) return []
  if (geschlecht && fall.geschlecht !== geschlecht) return []
  if (!hat(fall, VERSICHERTENPAUSCHALEN) && !hat(fall, VERSORGUNGSPAUSCHALE)) return []
  if (hat(fall, gops)) return []

  const zurueck = Number(fall.quartal.slice(5)) - 1 + 4 * jahreZurueck
  const quartale: Quartal[] = [fall.quartal]
  for (let i = 1; i <= zurueck; i++) {
    const quartal = verschiebeQuartal(fall.quartal, -i)
    if (!bestand.istGeladen(quartal)) return []
    const damals = bestand.fall(fall.patientennummer, quartal)
    if (damals && hat(damals, gops)) return []
    quartale.push(quartal)
  }
  if (!praxisRechnetAb(bestand, gops, quartale)) return []
  return [{ gop: ziel, punkte: punkteVon(ziel, null), angaben: { quartale: quartale.length }, moeglicheTage: persoenlicheTagliste(fall) }]
}

/** Besuche, an die sich ein Mitbesuch 01413 anschließen kann. */
const HAUPTBESUCHE = ['01410', '01411', '01412', '01415', '01418'] as const

const besuchstageJeBestand = new WeakMap<Bestand, Map<Quartal, Set<string>>>()

/** Tage des Quartals, an denen die Praxis bei irgendwem einen Besuch abgerechnet hat. */
function besuchstage(bestand: Bestand, quartal: Quartal): Set<string> {
  let merker = besuchstageJeBestand.get(bestand)
  if (!merker) besuchstageJeBestand.set(bestand, (merker = new Map()))
  let tage = merker.get(quartal)
  if (!tage) {
    tage = new Set()
    for (const f of bestand.faelleIm(quartal)) {
      for (const l of f.leistungen) if ((HAUPTBESUCHE as readonly string[]).includes(grundziffer(l.gop))) tage.add(l.datum)
    }
    merker.set(quartal, tage)
  }
  return tage
}

/** Steht eine der Ziffern in einem der drei Vorquartale, soweit sie geladen sind? */
function inVorquartalen(fall: Fall, bestand: Bestand, gops: string | readonly string[]): boolean {
  for (let zurueck = 1; zurueck <= 3; zurueck++) {
    const damals = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
    if (damals && hat(damals, gops)) return true
  }
  return false
}

const BAUCHAORTA = ['01747', '01748'] as const

// ── Versorgungspauschale 03100: was sie ausschließt ──────────────────────────
// Die drei Listen stehen NICHT bei der 03100 selbst, sondern bei den Ziffern,
// die sie ausschließt („Die GOP … ist im Behandlungsfall nicht neben … 03100
// berechnungsfähig"). Sie sind aus dem Wortlaut des EBM 4/2026 übertragen —
// jede Ziffer der hinterlegten hausärztlichen Kapitel, deren Legende die 03100
// so nennt. Ändert der EBM daran etwas, sind sie hier nachzuziehen.

/** Im selben Behandlungsfall (Quartal) nicht neben der 03100. */
const VSP_NICHT_IM_FALL = [
  '03030', '01600', '01601', '01610', '01630',
  // Phlebologie, Schmerztherapie, Akupunktur, Schlafmedizin (Abschnitte 30.5, 30.7, 30.9)
  '30500', '30501', '30700', '30702', '30704', '30706', '30708', '30710', '30712', '30720', '30721', '30722', '30723', '30724',
  '30730', '30731', '30740', '30750', '30751', '30760', '30780', '30781', '30782', '30790', '30791', '30900', '30901', '30902', '30905',
  // Psychosomatik und Psychotherapie (35.1 ohne 35100/35110, 35.2)
  '35111', '35112', '35113', '35120', '35130', '35131', '35140', '35141', '35142', '35150', '35151', '35152',
  '35401', '35402', '35405', '35411', '35412', '35415', '35421', '35422', '35425', '35431', '35432', '35435',
] as const

/**
 * Im Folgequartal der 03100 zusätzlich gesperrt — bei diesen Ziffern für den
 * Arzt, der die 03100 berechnet hat (in einer Einzelpraxis dasselbe wie die
 * Praxis): Verwaltungskomplex, Wiederholungsrezept, Bereitschaftspauschale,
 * Beratung zur Früherkennung.
 */
const VSP_FOLGEQUARTAL_ARZT = ['01430', '01431', '01435', '01437', '01700', '01701', '37314', '37714'] as const

/** Am selben Tag nicht neben der 03100 („nicht neben" ohne „im Behandlungsfall"). */
const VSP_NICHT_AM_TAG = [
  '01436', '03360', '03362', '03370', '03371', '03372', '03373', '38200', '38205',
  '37100', '37102', '37105', '37113', '37120', '37300', '37302', '37305', '37306', '37318', '37320', '37400',
  // Fallbesprechungen und Hilfekonferenzen nach KSVPsych-RL und KJ-KSVPsych-RL
  '37550', '37551', '37555', '37556', '37650', '37651', '37655', '37656',
] as const

/**
 * Die Erkrankungen, für die es die Versorgungspauschale gibt (Nr. 1 der
 * Bestimmungen zum Abschnitt 3.2.1.1): Hypothyreose und
 * Autoimmunthyreoiditis, Hyperlipidämie, essentielle Hypertonie ohne
 * hypertensive Krise, idiopathische Gicht. Verglichen wird der Anfang des
 * Kodes.
 */
const VSP_DIAGNOSEN = [
  'E03.0', 'E03.1', 'E03.4', 'E03.8', 'E03.9', 'E06.3',
  'E78.0', 'E78.2', 'E78.4', 'E78.5', 'E78.6', 'E78.8', 'E78.9',
  'I10.0', 'I10.9',
  'M10.0',
] as const
/** Hypertonie MIT hypertensiver Krise gehört nicht dazu. */
const VSP_DIAGNOSEN_AUSGENOMMEN = ['I10.01', 'I10.91'] as const

function hatVspDiagnose(fall: Fall): boolean {
  return fall.diagnosen.some(
    (d) => d.sicherheit === 'G' && VSP_DIAGNOSEN.some((k) => d.icd.startsWith(k)) && !VSP_DIAGNOSEN_AUSGENOMMEN.some((k) => d.icd.startsWith(k))
  )
}

// ── Stufe 4: Hilfen ──────────────────────────────────────────────────────────

/** Liegt die Ziffer in einem der Bereiche? Bereiche als `[von, bis]`, einzelne Ziffern als Text. */
function inBereichen(gop: string, bereiche: readonly (string | readonly [string, string])[]): boolean {
  const g = grundziffer(gop)
  return bereiche.some((b) => (typeof b === 'string' ? g === b : g >= b[0] && g <= b[1]))
}

/**
 * Im Behandlungsfall nicht neben der Chronikerpauschale 03220 (Legende der
 * 03220, EBM 4/2026): Psychotherapie, Abschnitte 30.5, 30.7, 30.9 und 35.2,
 * dazu 32779. Die 01630 führt die Regel MEDIKATIONSPLAN_AUSSCHLUSS.
 */
const CHRONIKER_NICHT_IM_FALL = [
  ['35111', '35113'], '35120', '35130', '35131', ['35140', '35142'], ['35150', '35152'], ['35163', '35169'], ['35173', '35179'],
  ['30500', '30599'], ['30700', '30799'], ['30900', '30999'], ['35200', '35299'], ['35400', '35599'],
  '32779',
] as const

/** Am selben Tag nicht neben der 03220. */
const CHRONIKER_NICHT_AM_TAG = [['03370', '03373'], '37300', '37302', '37305', '37306', '37711', '37800', '37802'] as const

/** Einmal im Behandlungsfall — steht so in der jeweiligen Legende. */
const EINMAL_IM_FALL = ['03220', '03221', '03360', '03362', '03100', '03110', '01732', '01734', '01740', '01745', '01746', '01747', '01748'] as const

/** Einmal am Behandlungstag. */
const EINMAL_AM_TAG = ['02300', '02301', '02302', '01820'] as const

/** Labor, das die Gesundheitsuntersuchung 01732 einschließt (Legende der 01732). */
const GU_LABOR = ['32025', '32033', '32057', ['32060', '32063']] as const

/** Ist die Ziffer eine Impfziffer (Symbolnummer 89…)? */
const istImpfziffer = (gop: string) => gop.startsWith('89')

/** Altersgrenzen einer Impfziffer in vollendeten Jahren — aus der Bezeichnung im Verzeichnis der KVWL. */
function impfalter(gop: string): { ab?: number; bis?: number } {
  // Die Grippe-Standardimpfung trägt die Grenze nicht im Namen (STIKO: ab 60 Jahren).
  if (grundziffer(gop) === '89111') return { ab: 60 }
  const name = regionalziffer(gop)?.bezeichnung ?? ''
  const ueber = /über (\d+) Jahre/.exec(name)
  const bis = /bis (\d+) Jahre/.exec(name)
  return { ab: ueber ? Number(ueber[1]) : undefined, bis: bis ? Number(bis[1]) : undefined }
}

/** Vergütung einer Impfziffer in Punkten umgerechnet — 0, wenn das Verzeichnis keinen Betrag nennt. */
function impfpunkte(gop: string, quartal: Quartal): number {
  const cent = regionalziffer(gop)?.preisCent ?? regionalvarianten(grundziffer(gop))[0]?.preisCent ?? 0
  return punkteAusCent(cent, quartal)
}

const INFLUENZA = ['89111', '89112'] as const

/** Leistungen des Falls nach Tag. */
function jeTag(fall: Fall): Map<string, Leistung[]> {
  const tage = new Map<string, Leistung[]>()
  for (const l of fall.leistungen) tage.set(l.datum, [...(tage.get(l.datum) ?? []), l])
  return tage
}

/**
 * Lagen zwei Ziffern eines Tages in getrennten Sitzungen? Nur dann, wenn die
 * Datei an JEDER der beiden eine Uhrzeit (Feld 5006) führt und keine Uhrzeit
 * bei beiden vorkommt. Ein Ausschluss „nicht neben" ohne Zeitraum gilt für
 * dieselbe Sitzung (Allgemeine Bestimmungen 4.4.1); getrennte Kontakte am
 * selben Tag weist die Praxis mit der Uhrzeit nach.
 */
function getrennteSitzungen(leistungen: readonly Leistung[], a: readonly string[], b: readonly string[]): boolean {
  const zeiten = (gops: readonly string[]) => leistungen.filter((l) => gops.includes(tabellenziffer(l.gop))).map((l) => l.uhrzeit)
  const za = zeiten(a)
  const zb = zeiten(b)
  if (za.length === 0 || zb.length === 0 || [...za, ...zb].some((z) => !z)) return false
  return !za.some((z) => zb.includes(z))
}

/**
 * Behandlungsfälle eines Falls für das Gesprächsbudget der 03230 (Präambel 3.1
 * Nr. 10 EBM): alle Behandlungsfälle des Quartals nach § 21 BMV-Ä — jede
 * Inanspruchnahme, auch ohne persönlichen Kontakt. Nicht mit: Fälle mit
 * ausschließlich Kostenerstattungen (Kapitel 40) und — als Näherung für die
 * Überweisungsfälle „ausschließlich Probenuntersuchungen" — Fälle mit
 * ausschließlich Labor (Kapitel 32). Notfälle im Notdienst und Belegarzt-Fälle
 * liest die Datei gar nicht erst ein. Ein Kassenwechsel im Quartal sind zwei
 * Behandlungsfälle.
 */
function gespraechsbudgetFaelle(fall: Fall): number {
  if (!fall.leistungen.some((l) => !/^(32|40)/.test(l.gop))) return 0
  return Math.max(1, fall.kostentraeger.length)
}

/** Das Gesprächsbudget eines Quartals: abgerechnete 03230 und Behandlungsfälle (Präambel 3.1 Nr. 9 und 10). */
function gespraechsbudget(quartal: Quartal, bestand: Bestand): { anzahl: number; faelle: number; grenze: number } {
  let anzahl = 0
  let faelle = 0
  for (const f of bestand.faelleIm(quartal)) {
    anzahl += anzahlVon(f, GESPRAECH)
    faelle += gespraechsbudgetFaelle(f)
  }
  return { anzahl, faelle, grenze: Math.floor((faelle * GESPRAECHSBUDGET_JE_FALL) / punkteVon(GESPRAECH, null)) }
}

/** Notfallpauschalen und Notfallkonsultationspauschalen im organisierten Not(-fall)dienst (Abschnitt 1.2 EBM). */
const NOTFALLPAUSCHALEN = ['01205', '01207', '01210', '01212', '01214', '01216', '01218'] as const

/** Steht eine der Ziffern in einem geladenen Quartal zwischen `von` und `bis` Quartalen zurück? */
function inFrueherenQuartalen(fall: Fall, bestand: Bestand, gops: string | readonly string[], bis: number): Quartal | null {
  for (let zurueck = 1; zurueck <= bis; zurueck++) {
    const quartal = verschiebeQuartal(fall.quartal, -zurueck)
    const damals = bestand.fall(fall.patientennummer, quartal)
    if (damals && hat(damals, gops)) return quartal
  }
  return null
}

/** Nur die Erkrankungen der Versorgungspauschale als gesicherte Dauerdiagnose — und keine schwerere. */
function hatNurLeichteChronischeErkrankung(fall: Fall): boolean {
  const gesichert = fall.diagnosen.filter((d) => d.sicherheit === 'G')
  const passend = (d: Diagnose) => VSP_DIAGNOSEN.some((k) => d.icd.startsWith(k)) && !VSP_DIAGNOSEN_AUSGENOMMEN.some((k) => d.icd.startsWith(k))
  // Nr. 1 der Bestimmungen: EINE chronische Erkrankung. Zwei der vier (etwa
  // Hypertonie und Hyperlipidämie) sind schon zwei — so liest es auch Dr. Clever.
  const erkrankungen = new Set(gesichert.filter(passend).map((d) => vspErkrankung(d.icd)))
  if (erkrankungen.size !== 1) return false
  if (!gesichert.some((d) => d.dauerdiagnose && passend(d))) return false
  // Eine schwerere chronische Erkrankung schließt aus — auch ohne Dauerkennzeichen.
  return !gesichert.some((d) => CHRONISCHE_DIAGNOSEN.some((k) => d.icd.startsWith(k)))
}

/** Welche der vier Erkrankungen der Versorgungspauschale ein Kode meint. */
function vspErkrankung(icd: string): string {
  return icd.startsWith('E06.3') ? 'E03' : icd.slice(0, 3)
}

// ── Stufe 5: die Tabelle aus dem Wortlaut des EBM ────────────────────────────
//
// `ebmregeln.daten.ts` nennt zu jeder Ziffer, was sich aus ihrer Legende sicher
// lesen ließ: Höchstzahl und Ausschlüsse (`ebmregelleser.ts`). Die folgenden
// Hilfen und vier allgemeine Regeln prüfen das für JEDE Ziffer der Datei — auch
// für die, zu denen es keine handgeschriebene Regel gibt.

interface Tabellenzeile {
  punkte: number | null
  haeufigkeit: { hoechstens: number; bezug: 'f' | 't' | 'k' } | null
  sitzung: string[]
  tag: string[]
  fall: string[]
  krankheitsfall: string[]
  zuschlagZu: string[]
}

const liste = (text: string) => (text ? text.split(' ') : [])
const alsTabellenzeile = ([gop, punkte, h, s, tg, f, k, z]: Ebmregelzeile): [string, Tabellenzeile] => [
  gop,
  {
    punkte,
    haeufigkeit: h ? { hoechstens: Number(h.slice(0, -1)), bezug: h.slice(-1) as 'f' | 't' | 'k' } : null,
    sitzung: liste(s),
    tag: liste(tg),
    fall: liste(f),
    krankheitsfall: liste(k),
    zuschlagZu: liste(z),
  },
]
type Tabelle = ReadonlyMap<string, Tabellenzeile>
const EBM_TABELLE: Tabelle = new Map(EBM_REGELN.map(alsTabellenzeile))
/**
 * Die Tabelle, wie sie in einem Quartal galt (`ebmvorfassung.ts`): Ein Fall aus
 * 4/2026 wird nach dem EBM 4/2026 geprüft, auch wenn schon der EBM 1/2027
 * hinterlegt ist. Ohne Quartal: die aktuelle Fassung.
 */
const tabelleIm = ueberlagert(
  EBM_TABELLE,
  (v) => v.regeln.map(alsTabellenzeile),
  (v) => [...v.neu, ...v.ohneRegel]
)

/** Die Ziffer, unter der die Tabelle sie führt: Altersklassen der Versichertenpauschale stehen unter 03000/04000. */
function tabellenziffer(gop: string): string {
  const g = grundziffer(gop)
  return /^0[34]00[1-5]$/.test(g) ? `${g.slice(0, 4)}0` : g
}

/** Passt die Ziffer auf einen Eintrag der Tabelle (Ziffer oder Bereich `von-bis`)? */
function inListe(ziele: readonly string[], gop: string): boolean {
  return ziele.some((z) => (z.length === 11 ? gop >= z.slice(0, 5) && gop <= z.slice(6) : z === gop))
}

export type Tabellenbezug = 'sitzung' | 'tag' | 'fall' | 'krankheitsfall'

/** Schließt der Wortlaut von `a` die Ziffer `b` im Bezug aus — oder umgekehrt? */
function schliesstAus(t: Tabelle, a: string, b: string, bezug: Tabellenbezug): boolean {
  return inListe(t.get(a)?.[bezug] ?? [], b) || inListe(t.get(b)?.[bezug] ?? [], a)
}

/** Der strengste Bezug, in dem sich zwei Ziffern laut Tabelle ausschließen — `null`: Die Tabelle nennt keinen Ausschluss. */
export function ausschlussbezug(a: string, b: string, quartal?: Quartal | null): Tabellenbezug | null {
  const [x, y] = [tabellenziffer(a), tabellenziffer(b)]
  const t = tabelleIm(quartal)
  return (['krankheitsfall', 'fall', 'tag', 'sitzung'] as const).find((bezug) => schliesstAus(t, x, y, bezug)) ?? null
}

/**
 * Die erste Ziffer im Fall, neben der die 03221 im Behandlungsfall nicht
 * berechnungsfähig ist: 01630 und 32779 aus ihrer eigenen Legende, dazu alle,
 * deren Legende die 03221 im Behandlungsfall ausschließt.
 */
function intensivAusschluss(fall: Fall): string | undefined {
  const eigene = ['01630', '32779'].find((g) => hat(fall, g))
  if (eigene) return eigene
  const t = tabelleIm(fall.quartal)
  return fall.leistungen.map((l) => tabellenziffer(l.gop)).find((g) => g !== CHRONIKER_INTENSIV && schliesstAus(t, g, CHRONIKER_INTENSIV, 'fall'))
}

/**
 * Paare, die eine handgeschriebene Regel schon prüft — sie sollen nicht
 * doppelt gemeldet werden. Bewusst grob: Wo eine eigene Regel mit eigenem
 * Wissen urteilt, schweigt die Tabelle.
 */
function handgeprueft(a: string, b: string): boolean {
  const eine = (z: string) => a === z || b === z
  const paar = (x: string, y: readonly string[]) => (a === x && y.includes(b)) || (b === x && y.includes(a))
  if (eine('03220') || eine('03221') || eine('03100') || eine('03110') || eine('01630')) return true
  if (paar('03230', ['35100', '35110', ...NOTFALLPAUSCHALEN])) return true
  if (paar('03360', ['03242', '01613']) || paar('03362', ['03242', '01613'])) return true
  if (paar('01745', ['01732', '01746'])) return true
  if (a === '01732' ? inBereichen(b, GU_LABOR) : b === '01732' && inBereichen(a, GU_LABOR)) return true
  if (a === '01410' ? inBereichen(b, [['01411', '01415'], '01418']) : b === '01410' && inBereichen(a, [['01411', '01415'], '01418'])) return true
  return false
}

/** Punkte einer Ziffer für den Betrag eines Hinweises — aus der Tabelle, sonst aus der Handliste. */
function tabellenpunkte(t: Tabelle, gop: string, jahre: number | null): number {
  return t.get(gop)?.punkte ?? punkteVon(gop, jahre)
}

/**
 * Welche der beiden Ziffern eines ausgeschlossenen Paars gemeldet wird: die
 * geringer bewertete. So nennt der Hinweis den kleineren Verlust — welche
 * weicht, entscheidet die Praxis.
 */
function geringere(t: Tabelle, a: string, b: string, jahre: number | null): [gemeldet: string, neben: string] {
  const pa = tabellenpunkte(t, a, jahre)
  const pb = tabellenpunkte(t, b, jahre)
  return pa < pb || (pa === pb && a > b) ? [a, b] : [b, a]
}

/** Regionale Nummern (8…, 9…) kennt der EBM nicht — die Tabelle prüft sie nicht. */
const inTabelle = (gop: string) => /^\d{5}/.test(gop) && !/^[89]/.test(gop)

/**
 * Kostenkapitel 32 (Labor) und 40 (Kostenpauschalen): Höchstzahlen und Zuschläge
 * folgen dort eigenen Regeln (Höchstwerte in Euro, Zuschläge mit mehreren
 * Bezugslisten), die der Leser nicht sicher versteht. Ausschlüsse prüft die
 * Tabelle auch dort.
 */
const istKostenziffer = (gop: string) => /^(32|40)/.test(gop)

export interface Hoechstzahl {
  hoechstens: number
  /** f: im Behandlungsfall, t: am Behandlungstag, k: im Krankheitsfall (dieses und die drei Quartale davor). */
  bezug: 'f' | 't' | 'k'
  /** Unter dieser Ziffer wird gezählt: Die Altersklassen der Versichertenpauschale zählen zusammen. */
  zaehlziffer: string
}

/**
 * Wie oft eine Ziffer höchstens berechnungsfähig ist — dieselbe Quelle wie die
 * Regeln: die Listen mit eigener Regel (EINMAL_IM_FALL, EINMAL_AM_TAG,
 * Versichertenpauschale, 33042) und sonst die Tabelle aus dem Wortlaut des EBM.
 * `null`: Der EBM nennt keine Höchstzahl, die sich sicher lesen ließ.
 * Mit `quartal`: nach der Fassung des EBM, die damals galt.
 */
export function hoechstzahl(gop: string, quartal?: Quartal | null): Hoechstzahl | null {
  const g = tabellenziffer(gop)
  if (!inTabelle(g)) return null
  if (g === '03000' || g === '04000') return { hoechstens: 1, bezug: 'f', zaehlziffer: g }
  if ((EINMAL_IM_FALL as readonly string[]).includes(g)) return { hoechstens: 1, bezug: 'f', zaehlziffer: g }
  if ((EINMAL_AM_TAG as readonly string[]).includes(g)) return { hoechstens: 1, bezug: 't', zaehlziffer: g }
  if (g === '33042') return { hoechstens: 2, bezug: 'f', zaehlziffer: g }
  if (istKostenziffer(g)) return null
  const h = tabelleIm(quartal).get(g)?.haeufigkeit
  return h ? { ...h, zaehlziffer: g } : null
}

/** Die Ziffer, unter der `hoechstzahl` zählt — für Leistungen einer Datei. */
export const zaehlzifferVon = (gop: string) => tabellenziffer(gop)

// ── KVWL: Dokumentation der DMP ──────────────────────────────────────────────
// DMP-Verträge der KVWL: Erstdokumentation „einmalig pro Patienten, es sei denn,
// eine erneute Einschreibung ist erforderlich", Folgedokumentation je Quartal
// oder je Halbjahr, je 10,00 EUR; ohne gesicherte, endstellig kodierte
// Diagnose der Erkrankung im Abrechnungszeitraum keine Vergütung. Die
// Programme und ihre Nummern stehen in regional.dmp.ts (DMP_PROGRAMME).
// Asthma und COPD unterscheiden sich nur am Buchstaben (91221A/91221C) —
// deshalb vergleichen die DMP-Regeln die Nummer mit Buchstabe.
const DMP_BETRAG_CENT = 1000
/** Passt die abgerechnete Ziffer auf die Nummer? Mit Buchstabe genau, ohne fünfstellig. */
const dmpPasst = (abgerechnet: string, nummer: string) => (nummer.length > 5 ? abgerechnet === nummer : grundziffer(abgerechnet) === nummer)
function dmpAnzahl(fall: Fall | undefined, nummern: readonly string[]): number {
  let summe = 0
  for (const l of fall?.leistungen ?? []) if (nummern.some((n) => dmpPasst(l.gop, n))) summe += l.anzahl
  return summe
}
const dmpHat = (fall: Fall | undefined, nummern: readonly string[]) => dmpAnzahl(fall, nummern) > 0
/** Das jüngste geladene Vorquartal (bis `bis` zurück), in dem eine der Nummern steht. */
function dmpFrueher(fall: Fall, bestand: Bestand, nummern: readonly string[], bis: number): Quartal | null {
  for (let zurueck = 1; zurueck <= bis; zurueck++) {
    const quartal = verschiebeQuartal(fall.quartal, -zurueck)
    if (dmpHat(bestand.fall(fall.patientennummer, quartal), nummern)) return quartal
  }
  return null
}
function fruehesterDmpTag(fall: Fall, nummern: readonly string[]): string | null {
  let erster: string | null = null
  for (const l of fall.leistungen) if (nummern.some((n) => dmpPasst(l.gop, n)) && (erster === null || l.datum < erster)) erster = l.datum
  return erster
}
const dokuVon = (p: Dmpprogramm) => [...p.erst, ...p.folge]
const ALLE_DMP_DOKU = DMP_PROGRAMME.flatMap(dokuVon)
/** Familien für die Schulungen: Diabetes Typ 1 und 2 teilen sich die Einschreibung nicht, aber die Regeln. */
const FAMILIE: Record<Dmp, readonly Dmp[]> = { DM1: ['DM1', 'DM2'], DM2: ['DM1', 'DM2'], KHK: ['KHK'], ASTHMA: ['ASTHMA', 'COPD'], COPD: ['ASTHMA', 'COPD'], OSTEO: ['OSTEO'], RA: ['RA'] }
const dokuDerFamilie = (dmp: Dmp) => DMP_PROGRAMME.filter((p) => FAMILIE[dmp].includes(p.dmp)).flatMap(dokuVon)
const STURZANAMNESE = '90407'
const STURZ_EBM = '03360'

// ── KVWL: Patientenschulungen der DMP ────────────────────────────────────────
/** Die Schulung einer Leistung — 91117U ist die Materialpauschale zur 91117, keine Schulung. */
const dmpSchulung = (gop: string) => (MATERIALPAUSCHALEN.includes(gop) ? undefined : DMP_SCHULUNGEN.find((s) => s.nummer === grundziffer(gop)))
const istMaterialpauschale = (gop: string) => MATERIALPAUSCHALEN.includes(gop) || MATERIALPAUSCHALEN.includes(grundziffer(gop))
const materialVon = (gop: string) => (MATERIALPAUSCHALEN.includes(gop) ? gop : grundziffer(gop))
const schulungZuMaterial = (material: string) => DMP_SCHULUNGEN.find((s) => s.material === material)
const regionalCent = (gop: string) => regionalziffer(gop)?.preisCent ?? 0
/** Stand dieselbe Materialpauschale in einem geladenen Vorquartal (bis `bis` zurück)? */
function materialFrueher(fall: Fall, bestand: Bestand, material: string, bis: number): Quartal | null {
  for (let zurueck = 1; zurueck <= bis; zurueck++) {
    const quartal = verschiebeQuartal(fall.quartal, -zurueck)
    const damals = bestand.fall(fall.patientennummer, quartal)
    if (damals?.leistungen.some((l) => istMaterialpauschale(l.gop) && materialVon(l.gop) === material)) return quartal
  }
  return null
}

/** Standardimpfungen des Erwachsenenalters (STIKO 2026) mit den Ziffern der KVWL. */
const STANDARDIMPFUNGEN = [
  { ab: 60, ziffer: '89119', schon: ['89119', '89120'] }, // Pneumokokken, einmalig
  { ab: 60, ziffer: '89128', schon: ['89128', '89129'] }, // Herpes zoster, zwei Dosen
  { ab: 75, ziffer: '89137', schon: ['89137', '89138'] }, // RSV, einmalig
] as const

// ── Die Regeln ───────────────────────────────────────────────────────────────

export const REGELN: readonly Regel[] = [
  {
    id: 'VP_FEHLT',
    fassung: 1,
    titel: 'Versichertenpauschale fehlt',
    kategorie: 'NACHTRAGEN',
    fundstelle: 'EBM 3.2.1, GOP 03000',
    beschreibung:
      'Im Fall stehen hausärztliche Leistungen des Kapitels 3, aber weder eine Versichertenpauschale noch eine Versorgungspauschale. Die Pauschale setzt einen persönlichen oder Video-Kontakt voraus — ob es ihn gab, zeigt die Akte.',
    pruefe: (fall, bestand) => {
      if (hat(fall, VERSICHERTENPAUSCHALEN) || hat(fall, VERSORGUNGSPAUSCHALE)) return []
      if (!fall.leistungen.some((l) => istHausaerztlicheLeistung(l.gop))) return []

      // Im Folgequartal einer 03100 ist die Pauschale bereits abgegolten. Ohne
      // das Vorquartal lässt sich das nicht ausschließen — dann lieber schweigen.
      if (fall.quartal > VERSORGUNGSPAUSCHALE_AB) {
        if (!bestand.istGeladen(verschiebeQuartal(fall.quartal, -1))) return []
        if (vomVorquartalAbgedeckt(fall, bestand)) return []
      }
      return [{ gop: '03000', punkte: punkteVon('03000', alter(fall)), angaben: { tage: kontakttage(fall) }, eintragstag: ersterKontakttag(fall) }]
    },
  },
  {
    id: 'VP_MEHRFACH',
    fassung: 1,
    titel: 'Versichertenpauschale mehrfach',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 3.2.1, GOP 03000: einmal im Behandlungsfall',
    beschreibung:
      'Die Versichertenpauschale steht mehr als einmal im Quartal. Bei einem Kassenwechsel im Quartal sind es zwei Behandlungsfälle — solche Fälle werden nicht gemeldet.',
    pruefe: (fall) => {
      if (fall.kostentraeger.length > 1) return []
      const anzahl = anzahlVon(fall, VERSICHERTENPAUSCHALEN)
      if (anzahl < 2) return []
      return [{ gop: '03000', punkte: (anzahl - 1) * punkteVon('03000', alter(fall)), angaben: { anzahl } }]
    },
  },
  {
    id: 'CHRONIKER_FEHLT',
    fassung: 2,
    titel: 'Chronikerpauschale fehlt',
    kategorie: 'NACHTRAGEN',
    fundstelle: 'EBM 3.2.2, GOP 03220',
    beschreibung:
      'Die Chronikerpauschale wurde in einem der drei Vorquartale abgerechnet, die 4-3-2-Regel ist nach der Datei erfüllt (in den letzten vier Quartalen in drei ein Kontakt, in zwei davon persönlich — einer davon darf eine Videosprechstunde sein), in diesem Quartal gab es einen persönlichen Kontakt und eine gesicherte Diagnose — die 03220 aber fehlt. Ob die Kontakte dieselbe Erkrankung betrafen, zeigt die Akte.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, VERSICHERTENPAUSCHALEN)) return []
      if (hat(fall, CHRONIKER) || hat(fall, VERSORGUNGSPAUSCHALE)) return []
      if (vomVorquartalAbgedeckt(fall, bestand)) return []
      if (!hatGesicherteDiagnose(fall)) return []

      let zuvorAbgerechnet = false
      for (let zurueck = 1; zurueck <= 3; zurueck++) {
        const damals = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
        if (damals && hat(damals, CHRONIKER)) zuvorAbgerechnet = true
      }
      if (!zuvorAbgerechnet) return []

      const k = kontinuitaet(fall, bestand)
      // Die 03220 selbst verlangt einen persönlichen Kontakt im Quartal.
      if (!erfuellt432(k) || persoenlicheTage(fall) < 1) return []
      return [{ gop: CHRONIKER, punkte: punkteVon(CHRONIKER, null), angaben: { quartale: k.quartale }, eintragstag: chronikerTag(fall) }]
    },
  },
  {
    id: 'CHRONIKER_KONTINUITAET',
    fassung: 2,
    titel: 'Chronikerpauschale ohne drei Quartale',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 3.2.2, Voraussetzungen der GOP 03220 bis 03222',
    beschreibung:
      'Die 03220 steht im Fall, aber in den letzten vier Quartalen gab es in weniger als drei einen Behandlungsfall (4-3-2-Regel: vier Quartale, drei mit Kontakt, zwei davon persönlich). Gemeldet wird nur, wenn alle drei Vorquartale geladen sind. Stand zwei Quartale zuvor die Versorgungspauschale 03100, gilt die Behandlung als kontinuierlich. Nach einem Hausarztwechsel gehört die Kennzeichnung H an die Ziffer, in Westfalen-Lippe nach einem Wechsel der Betriebsstätte B — solche Fälle werden nicht gemeldet.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, CHRONIKER) || hatHKennzeichen(fall)) return []
      const { quartale, vollstaendig, durchVersorgungspauschale } = kontinuitaet(fall, bestand)
      if (!vollstaendig || quartale >= 3 || durchVersorgungspauschale) return []
      const punkte = punkteVon(CHRONIKER, null) + (hat(fall, CHRONIKER_INTENSIV) ? punkteVon(CHRONIKER_INTENSIV, null) : 0)
      return [{ gop: CHRONIKER, punkte, angaben: { quartale } }]
    },
  },
  {
    id: 'CHRONIKER_OHNE_DIAGNOSE',
    fassung: 1,
    titel: 'Chronikerpauschale ohne gesicherte Diagnose',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.2, Voraussetzungen der GOP 03220 bis 03222',
    beschreibung:
      'Die 03220 steht im Fall, aber keine Diagnose mit der Sicherheit „G" (gesichert). Die chronische Erkrankung muss nach ICD-10-GM dokumentiert sein.',
    pruefe: (fall) => {
      if (!hat(fall, CHRONIKER) || hatGesicherteDiagnose(fall)) return []
      return [{ gop: CHRONIKER, punkte: punkteVon(CHRONIKER, null) }]
    },
  },
  {
    id: 'INTENSIV_FEHLT',
    fassung: 3,
    titel: 'Zuschlag 03221 fehlt',
    kategorie: 'NACHTRAGEN',
    fundstelle: 'EBM 3.2.2, GOP 03221: Zuschlag zur 03220, obligater Leistungsinhalt „Mindestens zwei persönliche Arzt-Patienten-Kontakte"',
    beschreibung:
      'Die 03220 steht im Fall, und die Datei zeigt an mindestens zwei Tagen einen PERSÖNLICHEN Kontakt — Videosprechstunden (01450), Telefon und Wiederholungsrezepte zählen nicht. Der Zuschlag 03221 verlangt außerdem die Überprüfung, Anpassung oder Einleitung leitliniengestützter Maßnahmen — das zeigt nur die Akte. Nicht gemeldet, wenn eine Leistung im Fall steht, neben der die 03221 im Behandlungsfall ausgeschlossen ist, wenn eine andere Regel die 03220 selbst streicht (Kontinuität, Ausschluss, Versorgungspauschale) und nicht bei einem Kassenwechsel im Quartal. Gezählt werden nur verschiedene Tage.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, CHRONIKER) || hat(fall, CHRONIKER_INTENSIV) || kassenwechsel(fall)) return []
      if (intensivAusschluss(fall) || chronikerFaellt(fall, bestand)) return []
      const tage = persoenlicheTage(fall)
      if (tage < 2) return []
      return [{ gop: CHRONIKER_INTENSIV, punkte: punkteVon(CHRONIKER_INTENSIV, null), angaben: { tage }, eintragstag: intensivTag(fall) }]
    },
  },
  {
    id: 'INTENSIV_OHNE_BASIS',
    fassung: 2,
    titel: 'Zuschlag 03221 ohne 03220',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 3.2.2, GOP 03221: Zuschlag zur GOP 03220',
    beschreibung:
      'Der Zuschlag 03221 steht im Fall, die Chronikerpauschale 03220 aber nicht. Neben der Versorgungspauschale 03100 und in ihrem Folgequartal melden das die Regeln der Versorgungspauschale; bei einem Kassenwechsel im Quartal schweigt die Regel.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, CHRONIKER_INTENSIV) || hat(fall, CHRONIKER) || kassenwechsel(fall)) return []
      if (hat(fall, VERSORGUNGSPAUSCHALE) || vomVorquartalAbgedeckt(fall, bestand)) return []
      return [{ gop: CHRONIKER_INTENSIV, punkte: punkteVon(CHRONIKER_INTENSIV, null) }]
    },
  },
  {
    id: 'INTENSIV_AUSSCHLUSS',
    fassung: 2,
    titel: 'Zuschlag 03221 neben ausgeschlossener Ziffer',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 3.2.2, GOP 03221: nicht neben 01630 und 32779 im Behandlungsfall; Legenden der Abschnitte 30.5, 30.7, 30.9, 35.1 und 35.2: nicht neben 03221 im Behandlungsfall',
    beschreibung:
      'Der Zuschlag 03221 steht im selben Behandlungsfall wie eine Leistung, neben der er ausgeschlossen ist: 01630 und 32779 (Legende der 03221) oder eine Leistung, deren Legende die 03221 im Behandlungsfall ausschließt (Schmerztherapie, Akupunktur, Schlafmedizin, Psychotherapie u. a., aus dem Wortlaut des EBM gelesen).',
    pruefe: (fall) => {
      if (!hat(fall, CHRONIKER_INTENSIV)) return []
      const neben = intensivAusschluss(fall)
      if (!neben) return []
      return [{ gop: CHRONIKER_INTENSIV, punkte: punkteVon(CHRONIKER_INTENSIV, null), angaben: { neben } }]
    },
  },
  {
    id: 'VSP_NEBEN_PAUSCHALEN',
    fassung: 2,
    titel: 'Leistung neben der Versorgungspauschale',
    kategorie: 'ENTFERNEN',
    gueltigAb: VERSORGUNGSPAUSCHALE_AB,
    fundstelle: 'EBM 3.2.1.1, GOP 03100; Ausschluss jeweils in der Legende der genannten Ziffer',
    beschreibung:
      'Die Versorgungspauschale 03100 ersetzt Versichertenpauschale und Chronikerpauschalen. Im selben Quartal sind außerdem ausgeschlossen: 03030, 01600, 01601, 01610, 01630 sowie Schmerztherapie, Akupunktur, Phlebologie und Schlafmedizin (30.5, 30.7, 30.9) und die antragspflichtige Psychotherapie samt 35111 bis 35152. Was davon daneben steht, wird gestrichen.',
    pruefe: (fall) => {
      if (!hat(fall, VERSORGUNGSPAUSCHALE)) return []
      const treffer: Treffer[] = []
      if (hat(fall, VERSICHERTENPAUSCHALEN)) {
        treffer.push({ gop: '03000', punkte: punkteVon('03000', alter(fall)), angaben: { neben: VERSORGUNGSPAUSCHALE } })
      }
      for (const gop of [CHRONIKER, CHRONIKER_INTENSIV]) {
        if (hat(fall, gop)) treffer.push({ gop, punkte: punkteVon(gop, null), angaben: { neben: VERSORGUNGSPAUSCHALE } })
      }
      for (const gop of VSP_NICHT_IM_FALL) {
        if (hat(fall, gop)) treffer.push({ gop, punkte: punkteVon(gop, null), angaben: { neben: VERSORGUNGSPAUSCHALE } })
      }
      return treffer
    },
  },
  {
    id: 'VSP_FOLGEQUARTAL',
    fassung: 2,
    titel: 'Leistung im Folgequartal der Versorgungspauschale',
    kategorie: 'ENTFERNEN',
    gueltigAb: verschiebeQuartal(VERSORGUNGSPAUSCHALE_AB, 1),
    fundstelle: 'EBM 3.2.1.1, GOP 03100: Halbjahrespauschale; Ausschluss jeweils in der Legende der genannten Ziffer',
    beschreibung:
      'Im Vorquartal wurde die Versorgungspauschale 03100 abgerechnet. Sie gilt für zwei Quartale — Versicherten-, Chroniker- und Versorgungspauschale sind in diesem Quartal bereits abgegolten, ebenso 03030, Verwaltungskomplex und Wiederholungsrezept (01430, 01431), 01435, 01437, 01600, 01601, 01610, 01630, 01700, 01701 und die Leistungen, die schon neben der 03100 ausgeschlossen sind. Bei intensivem Betreuungsbedarf gibt es stattdessen den Zuschlag 03110; die Zuschläge 03008 und 03020 blieben bis 4/2026 berechnungsfähig (beide sind zum 1. Januar 2027 gestrichen).',
    pruefe: (fall, bestand) => {
      if (!vomVorquartalAbgedeckt(fall, bestand)) return []
      const bezug = verschiebeQuartal(fall.quartal, -1)
      const treffer: Treffer[] = []
      if (hat(fall, VERSICHERTENPAUSCHALEN)) {
        treffer.push({ gop: '03000', punkte: punkteVon('03000', alter(fall)), angaben: { bezug } })
      }
      for (const gop of [CHRONIKER, CHRONIKER_INTENSIV]) {
        if (hat(fall, gop)) treffer.push({ gop, punkte: punkteVon(gop, null), angaben: { bezug } })
      }
      if (hat(fall, VERSORGUNGSPAUSCHALE)) {
        treffer.push({ gop: VERSORGUNGSPAUSCHALE, punkte: punkteVon(VERSORGUNGSPAUSCHALE, alter(fall)), angaben: { bezug } })
      }
      for (const gop of [...VSP_NICHT_IM_FALL, ...VSP_FOLGEQUARTAL_ARZT]) {
        if (hat(fall, gop)) treffer.push({ gop, punkte: punkteVon(gop, null), angaben: { bezug } })
      }
      return treffer
    },
  },
  {
    id: 'VSP_AM_SELBEN_TAG',
    fassung: 1,
    titel: 'Leistung am Tag der Versorgungspauschale',
    kategorie: 'PRUEFEN',
    gueltigAb: VERSORGUNGSPAUSCHALE_AB,
    fundstelle: 'EBM, Legende der genannten Ziffer: „nicht neben … 03100“',
    beschreibung:
      'Einige Leistungen sind nicht NEBEN der 03100 berechnungsfähig — also nicht am selben Tag: 01436, das geriatrische Basisassessment und der Betreuungskomplex (03360, 03362), die Palliativleistungen (03370 bis 03373), die Delegationsleistungen 38200 und 38205 und Leistungen des Kapitels 37. Gemeldet wird, was am Tag der 03100 steht; an einem anderen Tag des Quartals ist es zulässig.',
    pruefe: (fall) => {
      const tage = new Set(fall.leistungen.filter((l) => grundziffer(l.gop) === VERSORGUNGSPAUSCHALE).map((l) => l.datum))
      if (tage.size === 0) return []
      const gemeldet = new Set<string>()
      for (const l of fall.leistungen) {
        const gop = grundziffer(l.gop)
        if (tage.has(l.datum) && (VSP_NICHT_AM_TAG as readonly string[]).includes(gop)) gemeldet.add(gop)
      }
      return [...gemeldet].map((gop) => ({ gop, punkte: punkteVon(gop, null), angaben: { neben: VERSORGUNGSPAUSCHALE } }))
    },
  },
  {
    id: 'VSP_OHNE_DIAGNOSE',
    fassung: 1,
    titel: 'Versorgungspauschale ohne passende gesicherte Diagnose',
    kategorie: 'PRUEFEN',
    gueltigAb: VERSORGUNGSPAUSCHALE_AB,
    fundstelle: 'EBM 3.2.1.1, Bestimmung Nr. 1, und GOP 03100: Angabe der gesicherten Diagnose',
    beschreibung:
      'Die 03100 setzt die gesicherte Diagnose einer der dafür vorgesehenen Erkrankungen voraus: Hypothyreose oder Autoimmunthyreoiditis (E03.0, E03.1, E03.4, E03.8, E03.9, E06.3), Hyperlipidämie (E78.0, E78.2, E78.4 bis E78.6, E78.8, E78.9), essentielle Hypertonie ohne hypertensive Krise (I10.0-, I10.9-) oder idiopathische Gicht (M10.0-). Gemeldet wird, wenn keine davon mit „G“ im Fall steht. Nicht prüfbar ist hier, ob nur EINE chronische Erkrankung vorliegt und ob sie mit nur einem Arzneimittel behandelt wird — beides verlangt die Pauschale ebenfalls.',
    pruefe: (fall) => {
      if (!hat(fall, VERSORGUNGSPAUSCHALE) || hatVspDiagnose(fall)) return []
      return [{ gop: VERSORGUNGSPAUSCHALE, punkte: punkteVon(VERSORGUNGSPAUSCHALE, alter(fall)) }]
    },
  },
  {
    id: 'VSP_ZUSCHLAG_OHNE_BASIS',
    fassung: 1,
    titel: 'Zuschlag 03110 ohne Versorgungspauschale im Vorquartal',
    kategorie: 'ENTFERNEN',
    gueltigAb: verschiebeQuartal(VERSORGUNGSPAUSCHALE_AB, 1),
    fundstelle: 'EBM 3.2.1.1, GOP 03110',
    beschreibung:
      'Der Zuschlag 03110 ist nur im Folgequartal einer 03100 berechnungsfähig. Gemeldet wird nur, wenn das Vorquartal geladen ist.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, VERSORGUNG_ZUSCHLAG)) return []
      const bezug = verschiebeQuartal(fall.quartal, -1)
      if (!bestand.istGeladen(bezug) || vomVorquartalAbgedeckt(fall, bestand)) return []
      return [{ gop: VERSORGUNG_ZUSCHLAG, punkte: punkteVon(VERSORGUNG_ZUSCHLAG, alter(fall)), angaben: { bezug } }]
    },
  },
  {
    id: 'VSP_ALTER',
    fassung: 1,
    titel: 'Versorgungspauschale außerhalb der Altersgrenzen',
    kategorie: 'PRUEFEN',
    gueltigAb: VERSORGUNGSPAUSCHALE_AB,
    fundstelle: 'EBM 3.2.1.1, GOP 03100: ab Beginn des 19. bis zum vollendeten 75. Lebensjahr',
    beschreibung:
      'Die 03100 steht bei einer Person, die am Quartalsbeginn jünger als 18 oder mindestens 75 Jahre alt ist. Maßgeblich ist der Tag des Kontakts — bei einem Geburtstag im Quartal bitte nachrechnen.',
    pruefe: (fall) => {
      if (!hat(fall, VERSORGUNGSPAUSCHALE)) return []
      const jahre = alter(fall)
      if (jahre === null || (jahre >= 18 && jahre < 75)) return []
      return [{ gop: VERSORGUNGSPAUSCHALE, punkte: punkteVon(VERSORGUNGSPAUSCHALE, jahre) }]
    },
  },
  {
    id: 'VSP_ZUSCHLAG_QUOTE',
    fassung: 2,
    titel: 'Zuschlag 03110 über der Höchstzahl',
    kategorie: 'PRUEFEN',
    gueltigAb: verschiebeQuartal(VERSORGUNGSPAUSCHALE_AB, 1),
    fundstelle: 'EBM 3.2.1.1, GOP 03110: höchstens 8 % der Fälle mit 03100 im Vorquartal',
    beschreibung:
      'Praxisweit: Die Zahl der Zuschläge 03110 übersteigt 8 % der Fälle, in denen im Vorquartal die 03100 abgerechnet wurde (kaufmännisch gerundet — ab sieben Fällen ein Zuschlag, darunter keiner). Gemeldet wird nur, wenn das Vorquartal geladen ist.',
    pruefePraxis: (quartal, bestand) => {
      const bezug = verschiebeQuartal(quartal, -1)
      if (!bestand.istGeladen(bezug)) return []
      const faelle = bestand.faelleIm(bezug).filter((f) => hat(f, VERSORGUNGSPAUSCHALE)).length
      const anzahl = bestand.faelleIm(quartal).filter((f) => hat(f, VERSORGUNG_ZUSCHLAG)).length
      // Kaufmännisch gerundet (Bestimmung Nr. 5 zum Abschnitt 3.2.1.1).
      const grenze = Math.round(faelle * VERSORGUNG_ZUSCHLAG_ANTEIL + 1e-9)
      if (anzahl <= grenze) return []
      return [
        {
          gop: VERSORGUNG_ZUSCHLAG,
          punkte: (anzahl - grenze) * punkteVon(VERSORGUNG_ZUSCHLAG, null),
          angaben: { anzahl, faelle, grenze, bezug },
        },
      ]
    },
  },
  {
    id: 'GESPRAECH_BUDGET',
    fassung: 2,
    titel: 'Gesprächsbudget 03230 überschritten',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM Präambel 3.1 Nr. 9 und 10: Punktzahlvolumen für die GOP 03230, 64 Punkte je Behandlungsfall',
    beschreibung:
      'Praxisweit: Die abgerechneten Gespräche 03230 übersteigen das Punktzahlvolumen von 64 Punkten je Behandlungsfall. Was darüber liegt, wird nicht vergütet. Als Behandlungsfälle zählen nach Präambel 3.1 Nr. 10 alle Fälle des Quartals, auch ohne persönlichen Kontakt (Rezept, Telefon) — nicht aber Fälle mit ausschließlich Labor oder Kostenpauschalen; ein Kassenwechsel zählt doppelt. Selektivverträge (HZV) zählen für die 03230 nicht mit. Die KV kann leicht abweichen.',
    pruefePraxis: (quartal, bestand) => {
      const { anzahl, faelle, grenze } = gespraechsbudget(quartal, bestand)
      const verbraucht = anzahl * punkteVon(GESPRAECH, null)
      const budget = faelle * GESPRAECHSBUDGET_JE_FALL
      if (verbraucht <= budget) return []
      return [{ gop: GESPRAECH, punkte: verbraucht - budget, angaben: { anzahl, faelle, grenze } }]
    },
  },

  // ── Stufe 2 ────────────────────────────────────────────────────────────────
  {
    id: 'GERIATRIE_NEBEN_DEMENZTEST',
    fassung: 2,
    titel: 'Basisassessment 03360 neben Demenztest 03242',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 3.2.4, GOP 03360: nicht neben der GOP 03242 im Behandlungsfall',
    beschreibung:
      'Das geriatrische Basisassessment 03360 und die Testverfahren bei Demenzverdacht 03242 stehen im selben Quartal. Beide nebeneinander sind nicht berechnungsfähig.',
    pruefe: (fall) => {
      if (!hat(fall, '03360') || !hat(fall, '03242')) return []
      return [{ gop: '03360', punkte: punkteVon('03360', null), angaben: { neben: '03242' } }]
    },
  },
  {
    id: 'GERIATRIE_HAEUFIGKEIT',
    fassung: 2,
    titel: 'Basisassessment 03360 öfter als zweimal',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.4, GOP 03360: höchstens zweimal im Krankheitsfall',
    beschreibung:
      'Die 03360 steht in den letzten vier Quartalen (das geprüfte eingeschlossen) mehr als zweimal. Der Krankheitsfall umfasst das Quartal der ersten Behandlung und die drei folgenden — wann er begann, zeigt die Akte. Gezählt wird nur in geladenen Quartalen.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, '03360')) return []
      let anzahl = anzahlVon(fall, '03360')
      for (let zurueck = 1; zurueck <= 3; zurueck++) {
        const damals = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
        if (damals) anzahl += anzahlVon(damals, '03360')
      }
      return anzahl > 2 ? [{ gop: '03360', punkte: (anzahl - 2) * punkteVon('03360', null), angaben: { anzahl } }] : []
    },
  },
  {
    id: 'GERIATRIE_VORAUSSETZUNG',
    fassung: 2,
    titel: 'Geriatrische Leistung unter 70 ohne passende Diagnose',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.4, Präambel: unter 70 Jahren nur bei F00–F02, G30, G20.1, G20.2',
    beschreibung:
      'Die 03360 oder 03362 steht bei einer Person, die im ganzen Quartal jünger als 70 ist, und im Fall ist keine der Diagnosen F00–F02, G30, G20.1 oder G20.2 gesichert kodiert.',
    pruefe: (fall) => {
      const gop = ['03360', '03362'].find((g) => hat(fall, g))
      if (!gop || !fall.geburtsdatum) return []
      // Alter am ersten Tag des Folgequartals: wer dann unter 70 ist, war es
      // das ganze Quartal über.
      const jahre = alterImQuartal(fall.geburtsdatum, verschiebeQuartal(fall.quartal, 1))
      if (jahre === null || jahre >= 70) return []
      if (hatDiagnose(fall, GERIATRIE_UNTER_70)) return []
      return [{ gop, punkte: punkteVon(gop, null) }]
    },
  },
  {
    id: 'KODIERUNG_OHNE_DIAGNOSE',
    fassung: 1,
    titel: 'Fall ohne Diagnose',
    kategorie: 'PRUEFEN',
    fundstelle: '§ 295 Abs. 1 SGB V: Diagnosen nach ICD-10-GM zu jeder Abrechnung',
    beschreibung:
      'Im Fall sind Leistungen dokumentiert, aber keine einzige Diagnose. Spätestens das Prüfmodul bei der Abgabe meldet das — früher gefunden ist es schneller behoben.',
    pruefe: (fall) => {
      if (fall.diagnosen.length > 0 || kontakttage(fall) === 0) return []
      const erste = fall.leistungen.find((l) => belegtKontakt(l.gop))
      return [{ gop: erste ? grundziffer(erste.gop) : '03000', punkte: 0, angaben: { tage: kontakttage(fall) } }]
    },
  },
  {
    id: 'VORSORGE_HAUTKREBS',
    fassung: 1,
    titel: 'Hautkrebs-Screening möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'Krebsfrüherkennungs-Richtlinie, GOP 01745/01746: ab 35 Jahren jedes zweite Kalenderjahr',
    beschreibung:
      'Die Person ist mindestens 35, war im Quartal in der Praxis, und seit Beginn des Vorjahres wurde kein Hautkrebs-Screening abgerechnet. Gemeldet wird nur, wenn alle Quartale seit Beginn des Vorjahres geladen sind und die Praxis das Screening überhaupt abrechnet. Ob es andernorts (Hautarzt) stattfand, weiß nur die Patientin.',
    pruefe: (fall, bestand) => vorsorge(fall, bestand, ['01745', '01746'], '01745', 1),
  },
  {
    id: 'VORSORGE_GESUNDHEITSUNTERSUCHUNG',
    fassung: 1,
    titel: 'Gesundheitsuntersuchung möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'Gesundheitsuntersuchungs-Richtlinie, GOP 01732: ab 35 Jahren alle drei Jahre',
    beschreibung:
      'Die Person ist mindestens 35, war im Quartal in der Praxis, und seit Beginn des vorletzten Jahres wurde keine Gesundheitsuntersuchung abgerechnet. Gemeldet wird nur, wenn alle Quartale seit damals geladen sind. Ob sie andernorts stattfand, weiß nur die Patientin.',
    pruefe: (fall, bestand) => vorsorge(fall, bestand, ['01732'], '01732', 2),
  },

  // ── Stufe 3 ────────────────────────────────────────────────────────────────
  {
    id: 'BESUCH_MITBESUCH_OHNE_BESUCH',
    fassung: 1,
    titel: 'Mitbesuch 01413 ohne Besuch am selben Tag',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 1.4, GOP 01413: im unmittelbaren Zusammenhang mit einem Besuch nach 01410, 01411, 01412, 01415 oder 01418',
    beschreibung:
      'Der Mitbesuch 01413 steht an einem Tag, an dem die Praxis bei keiner Person einen Besuch nach 01410, 01411, 01412, 01415 oder 01418 abgerechnet hat. Der zugehörige Besuch kann bei einer Person liegen, die nicht in der Probeabrechnung steht (privat versichert, Selektivvertrag) — dann trifft der Hinweis nicht zu.',
    pruefe: (fall, bestand) => {
      const tage = new Set(fall.leistungen.filter((l) => grundziffer(l.gop) === '01413').map((l) => l.datum))
      if (tage.size === 0) return []
      const besuche = besuchstage(bestand, fall.quartal)
      const ohne = [...tage].filter((tag) => !besuche.has(tag)).length
      return ohne > 0 ? [{ gop: '01413', punkte: ohne * punkteVon('01413', null), angaben: { tage: ohne } }] : []
    },
  },
  {
    id: 'MEDIKATIONSPLAN_AUSSCHLUSS',
    fassung: 1,
    titel: 'Medikationsplan 01630 neben Chronikerpauschale oder Geriatrie',
    kategorie: 'ENTFERNEN',
    fundstelle:
      'EBM 1.6, GOP 01630: im Behandlungsfall nicht neben 03220 und 03221, im Krankheitsfall nicht neben 03362',
    beschreibung:
      'Die 01630 steht im selben Quartal wie die Chronikerpauschale 03220 — dort vergütet der von der KV zugesetzte Zuschlag 03222 den Medikationsplan — oder in den letzten vier Quartalen steht der geriatrische Betreuungskomplex 03362, der ihn ebenfalls enthält. Für die 03362 wird nur in geladenen Quartalen gesucht.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, '01630')) return []
      const neben = hat(fall, CHRONIKER)
        ? CHRONIKER
        : hat(fall, '03362') || inVorquartalen(fall, bestand, '03362')
          ? '03362'
          : null
      return neben ? [{ gop: '01630', punkte: punkteVon('01630', null), angaben: { neben } }] : []
    },
  },
  {
    id: 'MEDIKATIONSPLAN_HAEUFIGKEIT',
    fassung: 1,
    titel: 'Medikationsplan 01630 erneut innerhalb von vier Quartalen',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 1.6, GOP 01630: einmal im Krankheitsfall',
    beschreibung:
      'Die 01630 steht im Quartal und schon in einem der drei Vorquartale. Sie ist einmal im Krankheitsfall berechnungsfähig; Aktualisierungen sind damit abgegolten. Wann der Krankheitsfall begann, zeigt die Akte. Gesucht wird nur in geladenen Quartalen.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, '01630') || !inVorquartalen(fall, bestand, '01630')) return []
      return [{ gop: '01630', punkte: punkteVon('01630', null) }]
    },
  },
  {
    id: 'BAUCHAORTA_VORAUSSETZUNG',
    fassung: 1,
    titel: 'Bauchaorten-Screening außerhalb der Voraussetzungen',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 1.7.2, GOP 01747 und 01748: bei Männern ab 65 Jahren, einmalig',
    beschreibung:
      'Die 01747 oder 01748 steht bei einer Frau, bei einer Person, die im ganzen Quartal jünger als 65 ist, oder sie wurde in einem früheren geladenen Quartal schon abgerechnet. Bei den Geschlechtsangaben „divers" und „unbestimmt" meldet die Regel nichts.',
    pruefe: (fall, bestand) => {
      const treffer: Treffer[] = []
      for (const gop of BAUCHAORTA) {
        if (!hat(fall, gop)) continue
        // Alter am ersten Tag des Folgequartals: wer dann unter 65 ist, war es
        // das ganze Quartal über.
        const jahre = fall.geburtsdatum ? alterImQuartal(fall.geburtsdatum, verschiebeQuartal(fall.quartal, 1)) : null
        let frueher = false
        for (let zurueck = 1; zurueck <= 16 && !frueher; zurueck++) {
          const damals = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
          frueher = damals !== undefined && hat(damals, gop)
        }
        if (fall.geschlecht === 'W' || (jahre !== null && jahre < 65) || frueher || anzahlVon(fall, gop) > 1) {
          treffer.push({ gop, punkte: punkteVon(gop, null) })
        }
      }
      return treffer
    },
  },
  {
    id: 'VORSORGE_BAUCHAORTA',
    fassung: 1,
    titel: 'Aufklärung zum Bauchaorten-Screening möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'Gesundheitsuntersuchungs-Richtlinie Teil B II, GOP 01747: Männer ab 65 Jahren, einmalig',
    beschreibung:
      'Ein Mann ab 65 hatte im Quartal die Gesundheitsuntersuchung 01732, und in keinem geladenen Quartal steht die 01747 oder 01748. Gemeldet wird nur beim Check-up, damit die Liste kurz bleibt. Der Anspruch besteht einmal im Leben — ob er früher oder andernorts genutzt wurde, zeigen nur Akte und Patient.',
    pruefe: (fall, bestand) => {
      const jahre = alter(fall)
      if (fall.geschlecht !== 'M' || jahre === null || jahre < 65) return []
      if (!hat(fall, '01732') || hat(fall, BAUCHAORTA)) return []
      for (let zurueck = 1; zurueck <= 16; zurueck++) {
        const damals = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
        if (damals && hat(damals, BAUCHAORTA)) return []
      }
      return [{ gop: '01747', punkte: punkteVon('01747', null), moeglicheTage: persoenlicheTagliste(fall) }]
    },
  },
  {
    id: 'VORSORGE_DARMKREBS_BERATUNG',
    fassung: 1,
    titel: 'Beratung zur Darmkrebs-Früherkennung möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM 1.7.2, GOP 01740: einmalige Beratung frühzeitig nach Vollendung des 50. Lebensjahres; oKFE-RL Teil II § 5',
    beschreibung:
      'Die Person ist 50 bis 54 Jahre alt, war im Quartal persönlich in der Praxis, und weder in diesem noch in einem geladenen Vorquartal steht die Beratung 01740. Die Legende verlangt die Beratung „frühzeitig nach Vollendung des 50. Lebensjahres" — deshalb nur bis 54. Gemeldet wird nur, wenn die Praxis die 01740 in den geladenen Quartalen überhaupt abrechnet. Der Anspruch besteht einmal im Leben; ob er schon eingelöst ist, zeigt die Akte.',
    pruefe: (fall, bestand) => {
      const jahre = alter(fall)
      if (jahre === null || jahre < 50 || jahre >= 55) return []
      if (hat(fall, '01740') || persoenlicheTage(fall) < 1) return []
      if (!hat(fall, VERSICHERTENPAUSCHALEN) && !hat(fall, VERSORGUNGSPAUSCHALE)) return []
      const quartale: Quartal[] = [fall.quartal]
      for (let zurueck = 1; zurueck <= 20; zurueck++) {
        const quartal = verschiebeQuartal(fall.quartal, -zurueck)
        if (!bestand.istGeladen(quartal)) continue
        const damals = bestand.fall(fall.patientennummer, quartal)
        if (damals && hat(damals, '01740')) return []
        quartale.push(quartal)
      }
      if (!praxisRechnetAb(bestand, ['01740'], quartale)) return []
      return [{ gop: '01740', punkte: punkteVon('01740', null), angaben: { quartale: quartale.length }, moeglicheTage: persoenlicheTagliste(fall) }]
    },
  },
  // ── Stufe 3: aus der InterARZT-Datei ───────────────────────────────────────
  {
    id: 'VP_ALTERSKLASSE',
    fassung: 1,
    titel: 'Versichertenpauschale passt nicht zum Alter',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM Allgemeine Bestimmungen 4.3.5; GOP 03000: Altersklassen',
    beschreibung:
      'Die abgerechnete Altersklasse der Versichertenpauschale (03001–03005) passt nicht zum Alter am ersten Leistungstag des Quartals. Maßgeblich ist das Alter bei der ersten Inanspruchnahme — war die Person vor dem ersten Tag in der Datei schon da, kann die abgerechnete Klasse stimmen.',
    pruefe: (fall) => {
      const tag = ersterTag(fall)
      if (!fall.geburtsdatum || !tag) return []
      const jahre = alterAm(fall.geburtsdatum, tag)
      const soll = altersklasse(jahre)
      const ist = fall.leistungen.map((l) => grundziffer(l.gop)).find((g) => /^0300[1-5]$/.test(g))
      if (!ist || ist === soll) return []
      const differenz = punkteVon('03000', jahre) - punkteVon('03000', { '03001': 0, '03002': 10, '03003': 30, '03004': 60, '03005': 80 }[ist] ?? null)
      return [{ gop: soll, punkte: Math.max(0, differenz), angaben: { neben: ist } }]
    },
  },
  {
    id: 'VERMITTLUNG_OHNE_FACHARZT',
    fassung: 1,
    titel: 'Vermittlungszuschlag 03008 ohne Betriebsstätte des Facharztes',
    // Die 03008 ist zum 1. Januar 2027 gestrichen (Bewertungsausschuss, 848. Sitzung) — ab dann meldet EBM_GESTRICHEN sie.
    gueltigBis: '2026-4',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.1, GOP 03008; KVDT-Feld 5003',
    beschreibung:
      'Der Zuschlag 03008 für die Vermittlung eines dringenden Facharzttermins steht im Fall, an der Leistung fehlt aber die Betriebsstättennummer der Praxis, an die vermittelt wurde (Feld 5003). Ohne sie setzt die KV den Zuschlag ab.',
    pruefe: (fall) => {
      const ohne = fall.leistungen.filter((l) => grundziffer(l.gop) === '03008' && !l.vermittelt).length
      return ohne > 0 ? [{ gop: '03008', punkte: ohne * punkteVon('03008', null), angaben: { anzahl: ohne } }] : []
    },
  },
  {
    id: 'IMPFUNG_OHNE_CHARGE',
    fassung: 1,
    titel: 'Impfung ohne Chargennummer',
    kategorie: 'PRUEFEN',
    fundstelle: 'KVDT-Feld 5010 (Chargennummer) zu den Impfziffern 89…',
    beschreibung:
      'Eine Impfziffer (89…) steht ohne Chargennummer (Feld 5010) in der Datei. Die Charge gehört zur Abrechnung jeder Schutzimpfung.',
    pruefe: (fall) => {
      const ohne = fall.leistungen.filter((l) => /^89[1-6]/.test(l.gop) && !l.charge)
      return ohne.length > 0 ? [{ gop: grundziffer(ohne[0].gop), punkte: 0, angaben: { anzahl: ohne.length } }] : []
    },
  },
  {
    id: 'GESPRAECH_NEBEN_PSYCHOSOMATIK',
    fassung: 2,
    titel: 'Gespräch 03230 am Tag der Psychosomatik',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 3.2.2, GOP 03230 und EBM 35.1, GOP 35100 und 35110: wechselseitig „nicht neben"; Allgemeine Bestimmungen 4.4.1',
    beschreibung:
      'Das problemorientierte Gespräch 03230 steht am selben Tag wie die psychosomatische Grundversorgung 35100 oder 35110. In derselben Sitzung sind sie nicht nebeneinander berechnungsfähig — an verschiedenen Tagen schon, und am selben Tag nur bei getrennten Kontakten, die die Uhrzeit (Feld 5006) belegt. Führt die Datei an beiden Ziffern verschiedene Uhrzeiten, schweigt die Regel.',
    pruefe: (fall) => {
      const tage = new Set(
        [...jeTag(fall)]
          .filter(([, leistungen]) => leistungen.some((l) => ['35100', '35110'].includes(grundziffer(l.gop))) && !getrennteSitzungen(leistungen, [GESPRAECH], ['35100', '35110']))
          .map(([tag]) => tag)
      )
      const betroffen = fall.leistungen.filter((l) => grundziffer(l.gop) === GESPRAECH && tage.has(l.datum))
      if (betroffen.length === 0) return []
      const anzahl = betroffen.reduce((s, l) => s + l.anzahl, 0)
      return [{ gop: GESPRAECH, punkte: anzahl * punkteVon(GESPRAECH, null), angaben: { anzahl, tage: new Set(betroffen.map((l) => l.datum)).size } }]
    },
  },
  {
    id: 'GESPRAECH_IM_NOTFALL',
    fassung: 1,
    titel: 'Gespräch 03230 im Notfall',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 3.2.2, GOP 03230: „im Notfall und im organisierten Not(-fall)dienst nicht berechnungsfähig"',
    beschreibung:
      'Das problemorientierte Gespräch 03230 steht am selben Tag wie eine Notfallpauschale (01205, 01207, 01210, 01212) oder Notfallkonsultationspauschale (01214, 01216, 01218). Im Notfall und im organisierten Not(-fall)dienst ist die 03230 nicht berechnungsfähig — anders als bei den Ausschlüssen „nicht neben" auch nicht in einer getrennten Sitzung. Notfallscheine (Satzart 0104) liest das Programm nicht ein; die Regel findet Notfallpauschalen, die auf dem gewöhnlichen Behandlungsschein stehen.',
    pruefe: (fall) => {
      const tage = new Set(fall.leistungen.filter((l) => (NOTFALLPAUSCHALEN as readonly string[]).includes(grundziffer(l.gop))).map((l) => l.datum))
      const betroffen = fall.leistungen.filter((l) => grundziffer(l.gop) === GESPRAECH && tage.has(l.datum))
      if (betroffen.length === 0) return []
      const anzahl = betroffen.reduce((s, l) => s + l.anzahl, 0)
      return [{ gop: GESPRAECH, punkte: anzahl * punkteVon(GESPRAECH, null), angaben: { anzahl, tage: new Set(betroffen.map((l) => l.datum)).size } }]
    },
  },
  {
    id: 'GERIATRIE_BETREUUNG_EIN_KONTAKT',
    fassung: 1,
    titel: 'Betreuungskomplex 03362 mit nur einem Kontakttag',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.4, GOP 03362: neben der Versichertenpauschale mindestens ein weiterer persönlicher Kontakt',
    beschreibung:
      'Der geriatrische Betreuungskomplex 03362 steht neben der Versichertenpauschale, die Datei zeigt aber nur einen Tag mit Leistungen. Verlangt ist mindestens ein weiterer persönlicher Arzt-Patienten-Kontakt im Quartal.',
    pruefe: (fall) => {
      if (!hat(fall, '03362') || !hat(fall, VERSICHERTENPAUSCHALEN)) return []
      const tage = kontakttage(fall)
      return tage < 2 ? [{ gop: '03362', punkte: punkteVon('03362', null), angaben: { tage } }] : []
    },
  },
  {
    id: 'GERIATRIE_BETREUUNG_OHNE_ASSESSMENT',
    fassung: 1,
    titel: 'Betreuungskomplex 03362 ohne Basisassessment',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.4, GOP 03362: Assessment nicht älter als vier Quartale',
    beschreibung:
      'Die 03362 steht im Fall, in diesem und den drei Vorquartalen ist aber kein Basisassessment 03360 abgerechnet. Die Regel meldet nur, wenn alle drei Vorquartale geladen sind. Ein weiterführendes Assessment (30984) beim Geriater erfüllt die Voraussetzung ebenfalls — das zeigt die Akte.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, '03362') || hat(fall, ['03360', '30984'])) return []
      for (let zurueck = 1; zurueck <= 3; zurueck++) {
        if (!bestand.istGeladen(verschiebeQuartal(fall.quartal, -zurueck))) return []
      }
      if (inVorquartalen(fall, bestand, ['03360', '30984'])) return []
      return [{ gop: '03362', punkte: punkteVon('03362', null) }]
    },
  },
  {
    id: 'GERIATRIE_BETREUUNG_MOEGLICH',
    fassung: 2,
    titel: 'Betreuungskomplex 03362 möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM 3.2.4, GOP 03362: einmal im Behandlungsfall, Basisassessment nicht älter als vier Quartale',
    beschreibung:
      'Ein Basisassessment 03360 (oder das weiterführende 30984) steht in diesem oder einem der drei Vorquartale, im Quartal sind an mindestens zwei Tagen Leistungen dokumentiert, und der Betreuungskomplex 03362 fehlt. Er verlangt einen persönlichen Kontakt und die Behandlung eines geriatrischen Syndroms einschließlich Überprüfung der Medikation — ob das stattfand, zeigt die Akte.',
    pruefe: (fall, bestand) => {
      if (hat(fall, '03362')) return []
      if (!hat(fall, ['03360', '30984']) && !inVorquartalen(fall, bestand, ['03360', '30984'])) return []
      if (hat(fall, ['01630', '03222', '37802', VERSORGUNGSPAUSCHALE])) return []
      if (!geriatrischMoeglich(fall)) return []
      const tage = kontakttage(fall)
      return tage >= 2 ? [{ gop: '03362', punkte: punkteVon('03362', null), angaben: { tage }, moeglicheTage: persoenlicheTagliste(fall) }] : []
    },
  },
  {
    id: 'GERIATRIE_ASSESSMENT_MOEGLICH',
    fassung: 2,
    titel: 'Geriatrisches Basisassessment möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM 3.2.4, Präambel Nr. 1 und GOP 03360: einmal im Behandlungsfall, höchstens zweimal im Krankheitsfall',
    beschreibung:
      'Die Person ist 70 oder älter (jünger nur mit Demenz F00–F02, Alzheimer G30 oder Parkinson G20.1/G20.2), in diesem oder einem der drei Vorquartale ist ein geriatrisches Syndrom gesichert kodiert (z. B. Demenz, Sturzneigung, Inkontinenz, Depression, chronische Schmerzen, Mangelernährung, Seh- oder Hörbehinderung), und das Basisassessment 03360 steht in diesem Quartal nicht und in den letzten vier Quartalen weniger als zweimal. Ob die geriatrietypische Morbidität vorliegt, entscheidet die Ärztin.',
    pruefe: (fall, bestand) => {
      if (hat(fall, ['03360', '03242', '01613', VERSORGUNGSPAUSCHALE])) return []
      if (!hat(fall, VERSICHERTENPAUSCHALEN)) return []
      if (!geriatrischMoeglich(fall)) return []
      let bisher = 0
      for (let zurueck = 1; zurueck <= 3; zurueck++) {
        const damals = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
        if (damals) bisher += anzahlVon(damals, '03360')
      }
      if (bisher >= 2) return []
      const syndrom =
        hatDiagnose(fall, GERIATRISCHE_DIAGNOSEN) ||
        [1, 2, 3].some((zurueck) => {
          const damals = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
          return !!damals && hatDiagnose(damals, GERIATRISCHE_DIAGNOSEN)
        })
      if (!syndrom) return []
      return [{ gop: '03360', punkte: punkteVon('03360', null), angaben: bisher > 0 ? { anzahl: bisher } : {}, moeglicheTage: persoenlicheTagliste(fall) }]
    },
  },
  {
    id: 'CHRONIKER_MOEGLICH',
    fassung: 1,
    titel: 'Chronikerpauschale möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM 3.2.2, Präambel Nr. 1 und GOP 03220',
    beschreibung:
      'Im Fall steht eine gesicherte Dauerdiagnose einer typischen chronischen Erkrankung (z. B. Diabetes, KHK, Herzinsuffizienz, COPD, Asthma), aber weder die Chronikerpauschale 03220 noch die Versorgungspauschale 03100. Die 03220 verlangt, dass die Person in drei der letzten vier Quartale wegen derselben Erkrankung in Behandlung war. Die Regel meldet nur, solange KEIN Vorquartal geladen ist — mit Vorquartalen urteilt die genauere Regel „Chronikerpauschale fehlt".',
    pruefe: (fall, bestand) => {
      if (vorgeschichteGeladen(fall, bestand)) return []
      if (!hat(fall, VERSICHERTENPAUSCHALEN)) return []
      if (hat(fall, [CHRONIKER, CHRONIKER_INTENSIV, VERSORGUNGSPAUSCHALE])) return []
      const jahre = alter(fall)
      if (jahre !== null && jahre < 18) return []
      const passend = fall.diagnosen.some((d) => d.dauerdiagnose && d.sicherheit === 'G' && CHRONISCHE_DIAGNOSEN.some((k) => d.icd.startsWith(k)))
      if (!passend || kontakttage(fall) < 1) return []
      return [{ gop: CHRONIKER, punkte: punkteVon(CHRONIKER, null), angaben: { tage: kontakttage(fall) }, eintragstag: chronikerTag(fall) }]
    },
  },
  {
    id: 'GESPRAECH_FREI',
    fassung: 2,
    titel: 'Gesprächsbudget 03230 nicht ausgeschöpft',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM Präambel 3.1 Nr. 9 und 10: Punktzahlvolumen für die GOP 03230, 64 Punkte je Behandlungsfall',
    beschreibung:
      'Praxisweit: Die abgerechneten Gespräche 03230 nutzen weniger als die Hälfte des Punktzahlvolumens von 64 Punkten je Behandlungsfall (Behandlungsfälle gezählt wie beim überschrittenen Budget). Bis zur Grenze wird je vollendete zehn Minuten Gespräch eine 03230 voll vergütet. Der genannte Betrag ist der Spielraum, kein Anspruch — abrechnen lässt sich nur, was geführt und dokumentiert ist: ein Gespräch, das Art und Schwere der Erkrankung erfordern, nicht im Notfall, und neben anderen Leistungen nur mit mindestens zehn Minuten längerer Kontaktzeit.',
    pruefePraxis: (quartal, bestand) => {
      const { anzahl, faelle, grenze } = gespraechsbudget(quartal, bestand)
      if (grenze < 10 || anzahl * 2 >= grenze) return []
      return [{ gop: GESPRAECH, punkte: (grenze - anzahl) * punkteVon(GESPRAECH, null), angaben: { anzahl, faelle, grenze } }]
    },
  },
  {
    id: 'LABOR_KENNNUMMER_DIABETES',
    fassung: 1,
    titel: 'Laborkennnummer 32022 bei Diabetes fehlt',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM Kapitel 32, Präambel 32.2 Nr. 4 ff.: Kennnummer 32022 (manifester Diabetes mellitus)',
    beschreibung:
      'Im Fall ist ein Diabetes mellitus (E10–E14) gesichert kodiert und es stehen eigene Laborleistungen des Kapitels 32 darin, aber keine Kennnummer. Mit der 32022 zählen die dafür vorgesehenen Laboruntersuchungen nicht gegen das Laborbudget der Praxis (Wirtschaftlichkeitsbonus 32001). Die Kennnummer selbst bringt kein Honorar; überwiesenes Labor sieht die Datei nicht.',
    pruefe: (fall) => {
      if (hat(fall, LABORKENNNUMMERN)) return []
      if (!hat(fall, VERSICHERTENPAUSCHALEN) && !hat(fall, VERSORGUNGSPAUSCHALE)) return []
      if (!fall.leistungen.some((l) => l.gop.startsWith('32'))) return []
      if (!hatDiagnose(fall, ['E10', 'E11', 'E12', 'E13', 'E14'])) return []
      // Die Kennnummer gehört zu den Laborleistungen: an einem einzigen Labortag eindeutig, sonst unter den Labortagen.
      const labortage = [...new Set(fall.leistungen.filter((l) => l.gop.startsWith('32')).map((l) => l.datum))].sort()
      return [{ gop: '32022', punkte: 0, ...(labortage.length === 1 ? { eintragstag: labortage[0] } : { moeglicheTage: labortage }) }]
    },
  },
  // ── Stufe 4: Chroniker, Impfungen, Vorsorge und der Rest der Datei ─────────
  {
    id: 'CHRONIKER_AUSSCHLUSS',
    fassung: 1,
    titel: 'Chronikerpauschale neben ausgeschlossener Leistung',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 3.2.2, GOP 03220: Ausschlüsse im Behandlungsfall und am Behandlungstag',
    beschreibung:
      'Die 03220 steht im selben Quartal wie eine Leistung, neben der sie im Behandlungsfall nicht berechnungsfähig ist (Psychotherapie 35111–35179, Abschnitte 30.5, 30.7, 30.9 und 35.2, Laborziffer 32779), oder am selben Tag wie 03370–03373, 37300, 37302, 37305, 37306, 37711, 37800, 37802. Gemeldet wird die 03220; welche der beiden Ziffern weichen soll, entscheidet die Praxis.',
    pruefe: (fall) => {
      if (!hat(fall, CHRONIKER)) return []
      let neben = fall.leistungen.find((l) => inBereichen(l.gop, CHRONIKER_NICHT_IM_FALL))
      if (!neben) {
        const tage = new Set(fall.leistungen.filter((l) => grundziffer(l.gop) === CHRONIKER).map((l) => l.datum))
        neben = fall.leistungen.find((l) => tage.has(l.datum) && inBereichen(l.gop, CHRONIKER_NICHT_AM_TAG))
      }
      return neben ? [{ gop: CHRONIKER, punkte: punkteVon(CHRONIKER, null), angaben: { neben: grundziffer(neben.gop) } }] : []
    },
  },
  {
    id: 'VSP_MOEGLICH',
    fassung: 2,
    titel: 'Versorgungspauschale 03100 möglich',
    kategorie: 'POTENZIAL',
    gueltigAb: VERSORGUNGSPAUSCHALE_AB,
    fundstelle: 'EBM 3.2.1.1, GOP 03100 und Nrn. 1 bis 4 der Bestimmungen',
    beschreibung:
      'Die Person ist zwischen 18 und 74 Jahre alt, gesichert steht genau eine der Erkrankungen der Versorgungspauschale im Fall (Hypothyreose, Hyperlipidämie, essentielle Hypertonie ohne Krise, idiopathische Gicht), davon mindestens ein Kode als Dauerdiagnose, und keine schwerere chronische Erkrankung (auch nicht ohne Dauerkennzeichen), abgerechnet ist die Versichertenpauschale ohne 03220. Die 03100 gilt für zwei Quartale und ersetzt in beiden die Versichertenpauschale; der genannte Betrag ist der Unterschied zu zwei Versichertenpauschalen. Die weiteren Voraussetzungen der Nrn. 2 bis 4 der Bestimmungen kennt die Datei nicht.',
    pruefe: (fall, bestand) => {
      const jahre = alter(fall)
      if (jahre === null || jahre < 18 || jahre >= 75) return []
      if (!hat(fall, VERSICHERTENPAUSCHALEN) || hat(fall, [CHRONIKER, CHRONIKER_INTENSIV, VERSORGUNGSPAUSCHALE, VERSORGUNG_ZUSCHLAG])) return []
      if (vomVorquartalAbgedeckt(fall, bestand) || !hatNurLeichteChronischeErkrankung(fall)) return []
      if (fall.leistungen.some((l) => inBereichen(l.gop, VSP_NICHT_IM_FALL))) return []
      const gewinn = punkteVon(VERSORGUNGSPAUSCHALE, jahre) - 2 * punkteVon('03000', jahre)
      return [{ gop: VERSORGUNGSPAUSCHALE, punkte: Math.max(0, gewinn), eintragstag: fruehesterTag(fall, VERSICHERTENPAUSCHALEN) ?? undefined }]
    },
  },
  {
    id: 'EINMAL_IM_FALL',
    fassung: 1,
    titel: 'Ziffer mehrfach im Quartal',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM, jeweilige Legende: einmal im Behandlungsfall',
    beschreibung:
      'Eine Ziffer, die nur einmal im Behandlungsfall berechnungsfähig ist (03220, 03221, 03360, 03362, 03100, 03110, 01732, 01734, 01740, 01745–01748), steht mehrfach im Quartal. Bei einem Kassenwechsel im Quartal sind es zwei Behandlungsfälle — solche Fälle werden nicht gemeldet.',
    pruefe: (fall) => {
      if (fall.kostentraeger.length > 1) return []
      const treffer: Treffer[] = []
      for (const gop of EINMAL_IM_FALL) {
        const anzahl = anzahlVon(fall, gop)
        if (anzahl > 1) treffer.push({ gop, punkte: (anzahl - 1) * punkteVon(gop, alter(fall)), angaben: { anzahl } })
      }
      return treffer
    },
  },
  {
    id: 'EINMAL_AM_TAG',
    fassung: 1,
    titel: 'Ziffer mehrfach am selben Tag',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM, GOP 02300–02302: einmal am Behandlungstag; GOP 01820: nicht mehrfach an demselben Tag',
    beschreibung: 'Ein kleinchirurgischer Eingriff (02300–02302) oder das Wiederholungsrezept 01820 steht am selben Tag mehrfach.',
    pruefe: (fall) => {
      const treffer: Treffer[] = []
      for (const gop of EINMAL_AM_TAG) {
        let zuviel = 0
        for (const leistungen of jeTag(fall).values()) {
          const anzahl = leistungen.filter((l) => grundziffer(l.gop) === gop).reduce((s, l) => s + l.anzahl, 0)
          if (anzahl > 1) zuviel += anzahl - 1
        }
        if (zuviel > 0) treffer.push({ gop, punkte: zuviel * punkteVon(gop, null), angaben: { anzahl: zuviel } })
      }
      return treffer
    },
  },
  {
    id: 'REZEPT_NEBEN_LEISTUNG',
    fassung: 1,
    titel: 'Wiederholungsrezept 01820 neben anderer Leistung',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 1.8, GOP 01820: nicht neben anderen Gebührenordnungspositionen (bis 4/2026: außer der 01431, die zum 1. Januar 2027 gestrichen ist)',
    beschreibung:
      'Die 01820 steht am selben Tag wie eine andere Leistung des EBM. Sie ist nur für den Tag gedacht, an dem sonst nichts abgerechnet wird. Kostenpauschalen (Kapitel 40) und regionale Kennziffern bleiben außer Betracht.',
    pruefe: (fall) => {
      let tage = 0
      for (const leistungen of jeTag(fall).values()) {
        if (!leistungen.some((l) => grundziffer(l.gop) === '01820')) continue
        const andere = leistungen.some((l) => {
          const g = grundziffer(l.gop)
          return g !== '01820' && g !== '01431' && !g.startsWith('40') && !/^[89]/.test(g)
        })
        if (andere) tage++
      }
      return tage > 0 ? [{ gop: '01820', punkte: tage * punkteVon('01820', null), angaben: { tage } }] : []
    },
  },
  {
    id: 'BESUCH_DOPPELT',
    fassung: 1,
    titel: 'Zwei Besuchsziffern am selben Tag',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 1.4, GOP 01410: nicht neben den GOP 01411 bis 01415 und 01418',
    beschreibung:
      'Der Besuch 01410 steht bei derselben Person am selben Tag wie eine der Ziffern 01411 bis 01415 oder 01418. Nebeneinander sind sie nicht berechnungsfähig. Zwei Besuche zu verschiedenen Uhrzeiten am selben Tag erkennt die Datei nicht.',
    pruefe: (fall) => {
      for (const leistungen of jeTag(fall).values()) {
        if (!leistungen.some((l) => grundziffer(l.gop) === '01410')) continue
        const neben = leistungen.find((l) => inBereichen(l.gop, [['01411', '01415'], '01418']))
        if (neben) return [{ gop: '01410', punkte: punkteVon('01410', null), angaben: { neben: grundziffer(neben.gop) } }]
      }
      return []
    },
  },
  {
    id: 'SONOGRAPHIE_HAEUFIGKEIT',
    fassung: 1,
    titel: 'Abdomen-Sonographie 33042 öfter als zweimal',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 33, GOP 33042: im Behandlungsfall höchstens zweimal',
    beschreibung: 'Die 33042 steht mehr als zweimal im Quartal.',
    pruefe: (fall) => {
      const anzahl = anzahlVon(fall, '33042')
      return anzahl > 2 ? [{ gop: '33042', punkte: (anzahl - 2) * punkteVon('33042', null), angaben: { anzahl } }] : []
    },
  },
  {
    id: 'GU_NEBEN_LABOR',
    fassung: 1,
    titel: 'Labor am Tag der Gesundheitsuntersuchung',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 1.7.2, GOP 01732: nicht neben 32025, 32033, 32057, 32060 bis 32063',
    beschreibung:
      'Am Tag der Gesundheitsuntersuchung 01732 steht eine Laborziffer, die neben ihr nicht berechnungsfähig ist (Glukose, Harnstreifentest, Blutbild-Parameter und Lipide sind Teil der Untersuchung bzw. laufen über 32880–32882). Gemeldet wird die Laborziffer.',
    pruefe: (fall) => {
      const treffer = new Map<string, number>()
      for (const leistungen of jeTag(fall).values()) {
        if (!leistungen.some((l) => grundziffer(l.gop) === '01732')) continue
        for (const l of leistungen) if (inBereichen(l.gop, GU_LABOR)) treffer.set(grundziffer(l.gop), (treffer.get(grundziffer(l.gop)) ?? 0) + l.anzahl)
      }
      return [...treffer].map(([gop, anzahl]) => ({ gop, punkte: 0, angaben: { anzahl, neben: '01732' } }))
    },
  },
  {
    id: 'GU_LABOR_FEHLT',
    fassung: 1,
    titel: 'Gesundheitsuntersuchung ohne Labor 32880 bis 32882',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM 1.7.2, GOP 01732, und GOP 32880 bis 32882; Gesundheitsuntersuchungs-Richtlinie Anlage 1: ab 35 Lipidprofil, Nüchternglukose und Harnstreifentest',
    beschreibung:
      'Die Gesundheitsuntersuchung 01732 steht bei einer Person ab 35, aber im Quartal keine der Laborleistungen dazu: Harnstreifentest 32880, Glukose 32881, Lipidprofil 32882. Gemeldet wird nur, wenn die Praxis diese Ziffern in den geladenen Quartalen überhaupt selbst abrechnet — schickt sie das Blut an eine Laborgemeinschaft, rechnet diese ab und die Datei zeigt es nicht. Ob die Werte schon aus einer anderen Untersuchung vorlagen, zeigt die Akte. Aufgenommen im Dezember 2026 nach dem Abgleich mit Dr. Clever.',
    pruefe: (fall, bestand) => {
      const gu = fall.leistungen.find((l) => grundziffer(l.gop) === '01732')
      if (!gu || !fall.geburtsdatum || alterAm(fall.geburtsdatum, gu.datum) < 35) return []
      if (hat(fall, GU_LABORZIFFERN)) return []
      const quartale = [0, 1, 2, 3].map((zurueck) => verschiebeQuartal(fall.quartal, -zurueck)).filter((q) => bestand.istGeladen(q))
      if (!praxisRechnetAb(bestand, GU_LABORZIFFERN, quartale)) return []
      return GU_LABORZIFFERN.map((gop) => ({
        gop,
        punkte: punkteAusCent(ebmPreisCent(gop) ?? 0, fall.quartal),
        angaben: { neben: '01732' },
        eintragstag: gu.datum,
      }))
    },
  },
  {
    id: 'GU_NEBEN_HAUTKREBS',
    fassung: 1,
    titel: 'Hautkrebs-Screening 01745 neben Gesundheitsuntersuchung',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM 1.7.2, GOP 01745: im Behandlungsfall nicht neben 01732 und 01746',
    beschreibung:
      'Die 01745 steht im selben Quartal wie die Gesundheitsuntersuchung 01732 oder der Zuschlag 01746. Neben der 01732 wird das Hautkrebs-Screening mit dem Zuschlag 01746 abgerechnet — die 01745 ist zu ersetzen.',
    pruefe: (fall) => {
      if (!hat(fall, '01745')) return []
      const neben = ['01732', '01746'].find((g) => hat(fall, g))
      return neben ? [{ gop: '01745', punkte: punkteVon('01745', null) - (neben === '01732' && !hat(fall, '01746') ? punkteVon('01746', null) : 0), angaben: { neben } }] : []
    },
  },
  {
    id: 'VORSORGE_VORAUSSETZUNG',
    fassung: 1,
    titel: 'Vorsorgeziffer außerhalb der Voraussetzungen',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 1.7.2 und 1.4: Altersgrenzen und Grundleistung der GOP 01732, 01734, 01737, 01740, 01746, 01480',
    beschreibung:
      'Eine Vorsorgeziffer passt nicht zu Alter oder Grundleistung: 01732 unter 18 Jahren; 01734 unter 35 Jahren oder ohne 01732; 01746 ohne 01732; 01737 und 01740 unter 50 Jahren; 01480 unter 14 Jahren. Maßgeblich ist das Alter am Tag der Leistung.',
    pruefe: (fall) => {
      if (!fall.geburtsdatum) return []
      const treffer = new Map<string, Treffer>()
      const melde = (gop: string, grenze: number | undefined, neben?: string) =>
        treffer.set(gop, { gop, punkte: punkteVon(gop, null), angaben: { ...(grenze !== undefined ? { grenze } : {}), ...(neben ? { neben } : {}) } })
      const ab: Record<string, number> = { '01732': 18, '01734': 35, '01737': 50, '01740': 50, '01480': 14 }
      for (const l of fall.leistungen) {
        const g = grundziffer(l.gop)
        if (ab[g] !== undefined && alterAm(fall.geburtsdatum, l.datum) < ab[g]) melde(g, ab[g])
      }
      for (const g of ['01734', '01746']) if (hat(fall, g) && !hat(fall, '01732') && !treffer.has(g)) melde(g, undefined, '01732')
      return [...treffer.values()]
    },
  },
  {
    id: 'VORSORGE_INTERVALL',
    fassung: 1,
    titel: 'Vorsorgeziffer vor Ablauf der Frist',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 1.7.2, GOP 01732 (ab 35 alle drei Jahre), 01740 und 01734 (einmalig); GOP 01480 (alle zwei Kalenderjahre)',
    beschreibung:
      'Die Ziffer steht schon in einem der geladenen Vorquartale innerhalb der Frist: 01732 in den letzten elf Quartalen, 01740 und 01734 überhaupt, 01480 im laufenden oder im vorigen Kalenderjahr. Geprüft wird nur, was geladen ist — ohne Vorquartale schweigt die Regel.',
    pruefe: (fall, bestand) => {
      const treffer: Treffer[] = []
      const quartalImJahr = Number(fall.quartal.slice(5))
      const fristen: [string, number][] = [['01732', 11], ['01740', 40], ['01734', 40], ['01480', quartalImJahr - 1 + 4]]
      for (const [gop, bis] of fristen) {
        if (!hat(fall, gop) || bis < 1) continue
        const bezug = inFrueherenQuartalen(fall, bestand, gop, bis)
        if (bezug) treffer.push({ gop, punkte: punkteVon(gop, null), angaben: { bezug } })
      }
      return treffer
    },
  },
  {
    id: 'VORSORGE_HEPATITIS',
    fassung: 1,
    titel: 'Hepatitis-Screening 01734 möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM 1.7.2, GOP 01734: Zuschlag zur 01732, ab 35 Jahren einmalig',
    beschreibung:
      'Die Gesundheitsuntersuchung 01732 steht bei einer Person ab 35 Jahren ohne den Zuschlag 01734 für das Screening auf Hepatitis B und C, und in keinem geladenen Vorquartal ist er abgerechnet. Der Anspruch besteht einmal im Leben — ob er schon eingelöst ist, zeigt die Akte.',
    pruefe: (fall, bestand) => {
      const tag = fall.leistungen.find((l) => grundziffer(l.gop) === '01732')?.datum
      if (!tag || !fall.geburtsdatum || hat(fall, '01734')) return []
      if (alterAm(fall.geburtsdatum, tag) < 35 || inFrueherenQuartalen(fall, bestand, '01734', 40)) return []
      return [{ gop: '01734', punkte: punkteVon('01734', null), eintragstag: tag }]
    },
  },
  {
    id: 'VORSORGE_HAUTKREBS_ZUSCHLAG',
    fassung: 1,
    titel: 'Hautkrebs-Screening zur Gesundheitsuntersuchung möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM 1.7.2, GOP 01746: Zuschlag zur 01732; Anspruch ab 35 jedes zweite Kalenderjahr',
    beschreibung:
      'Die Gesundheitsuntersuchung 01732 steht bei einer Person ab 35 Jahren ohne Hautkrebs-Screening, und in den geladenen Quartalen seit Beginn des Vorjahres ist keines abgerechnet. Die Regel meldet nur, wenn die Praxis das Hautkrebs-Screening im geprüften Quartal überhaupt abrechnet (Genehmigung).',
    pruefe: (fall, bestand) => {
      const tag = fall.leistungen.find((l) => grundziffer(l.gop) === '01732')?.datum
      if (!tag || !fall.geburtsdatum || hat(fall, ['01745', '01746'])) return []
      if (alterAm(fall.geburtsdatum, tag) < 35) return []
      if (!praxisRechnetAb(bestand, ['01745', '01746'], [fall.quartal])) return []
      if (inFrueherenQuartalen(fall, bestand, ['01745', '01746'], Number(fall.quartal.slice(5)) - 1 + 4)) return []
      return [{ gop: '01746', punkte: punkteVon('01746', null), eintragstag: tag }]
    },
  },
  {
    id: 'IMPFUNG_UNBEKANNT',
    fassung: 1,
    titel: 'Impfziffer nicht im Verzeichnis der KVWL',
    kategorie: 'PRUEFEN',
    fundstelle: 'Symbolnummernverzeichnis der KVWL, Abschnitt Schutzimpfungen',
    beschreibung:
      'Eine Impfziffer (89…) steht so nicht im hinterlegten Verzeichnis der KVWL: Entweder fehlt der Buchstabe für die Dosis (A erste Dosen, B letzte Dosis, R Auffrischung; V, W, X bei beruflicher oder Reiseindikation), er passt nicht zu dieser Nummer, oder die Nummer ist unbekannt. Das Verzeichnis ist von Hand übertragen — eine neue Nummer der KVWL kann dort fehlen.',
    pruefe: (fall) => {
      const treffer = new Map<string, Treffer>()
      for (const l of fall.leistungen) {
        if (!istImpfziffer(l.gop) || regionalvarianten(grundziffer(l.gop)).some((v) => v.gop === l.gop)) continue
        const g = grundziffer(l.gop)
        // `grenze` = wie viele Schreibweisen das Verzeichnis zu dieser Nummer kennt (0 = Nummer unbekannt).
        treffer.set(g, { gop: g, punkte: 0, angaben: { grenze: regionalvarianten(g).length } })
      }
      return [...treffer.values()]
    },
  },
  {
    id: 'IMPFUNG_ALTER',
    fassung: 1,
    titel: 'Impfziffer passt nicht zum Alter',
    kategorie: 'PRUEFEN',
    fundstelle: 'Symbolnummernverzeichnis der KVWL; Schutzimpfungs-Richtlinie (Standard- und Indikationsimpfung)',
    beschreibung:
      'Die Impfziffer ist an ein Alter gebunden, das die Person am Impftag nicht hat: Standardimpfungen ab 60 Jahren (Influenza 89111, Pneumokokken, Herpes zoster), Ziffern „bis 17 Jahre" oder „über 18 Jahre". Unter 60 gehört die Grippeimpfung in der Regel zur Indikationsimpfung 89112.',
    pruefe: (fall) => {
      if (!fall.geburtsdatum) return []
      const treffer = new Map<string, Treffer>()
      for (const l of fall.leistungen) {
        if (!istImpfziffer(l.gop)) continue
        const { ab, bis } = impfalter(l.gop)
        const jahre = alterAm(fall.geburtsdatum, l.datum)
        const g = grundziffer(l.gop)
        if (ab !== undefined && jahre < ab) treffer.set(g, { gop: g, punkte: 0, angaben: { grenze: ab, anzahl: jahre } })
        else if (bis !== undefined && jahre > bis) treffer.set(g, { gop: g, punkte: 0, angaben: { grenze: bis, anzahl: jahre } })
      }
      return [...treffer.values()]
    },
  },
  {
    id: 'IMPFUNG_DOPPELT',
    fassung: 1,
    titel: 'Impfung doppelt',
    kategorie: 'PRUEFEN',
    fundstelle: 'Symbolnummernverzeichnis der KVWL; Schutzimpfungs-Richtlinie',
    beschreibung:
      'Dieselbe Impfziffer steht zweimal am selben Tag, oder die Grippeimpfung (89111/89112) steht mehr als einmal im Quartal. Gemeldet wird der Betrag der überzähligen Impfung.',
    pruefe: (fall) => {
      const treffer = new Map<string, Treffer>()
      for (const leistungen of jeTag(fall).values()) {
        const gesehen = new Set<string>()
        for (const l of leistungen) {
          if (!istImpfziffer(l.gop)) continue
          if (gesehen.has(l.gop)) treffer.set(grundziffer(l.gop), { gop: grundziffer(l.gop), punkte: impfpunkte(l.gop, fall.quartal), angaben: { anzahl: 2 } })
          gesehen.add(l.gop)
        }
      }
      const grippe = fall.leistungen.filter((l) => (INFLUENZA as readonly string[]).includes(grundziffer(l.gop)))
      if (grippe.length > 1 && !grippe.some((l) => treffer.has(grundziffer(l.gop)))) {
        const g = grundziffer(grippe[1].gop)
        treffer.set(g, { gop: g, punkte: impfpunkte(g, fall.quartal), angaben: { anzahl: grippe.length } })
      }
      return [...treffer.values()]
    },
  },
  {
    id: 'IMPFUNG_SATZUNGSLEISTUNG',
    fassung: 1,
    titel: 'Reiseimpfung als Satzungsleistung',
    kategorie: 'PRUEFEN',
    fundstelle: 'Symbolnummernverzeichnis der KVWL: Satzungsleistungen einzelner Krankenkassen (898…)',
    beschreibung:
      'Die Ziffer ist eine Reiseimpfung, die nur einzelne Krankenkassen als Satzungsleistung tragen. Vor der Abrechnung prüfen, ob die Kasse der Person dazugehört — sonst wird sie abgesetzt.',
    pruefe: (fall) => {
      const treffer = new Map<string, Treffer>()
      for (const l of fall.leistungen) {
        if (!l.gop.startsWith('898')) continue
        const g = grundziffer(l.gop)
        treffer.set(g, { gop: g, punkte: impfpunkte(l.gop, fall.quartal), angaben: { anzahl: (treffer.get(g)?.angaben?.anzahl ?? 0) + 1 } })
      }
      return [...treffer.values()]
    },
  },
  {
    id: 'IMPFSERIE_OFFEN',
    fassung: 2,
    titel: 'Impfserie begonnen — Folgedosis steht an',
    kategorie: 'POTENZIAL',
    fundstelle: 'Symbolnummernverzeichnis der KVWL: Buchstaben A/V (erste Dosen) und B/W (letzte Dosis)',
    beschreibung:
      'Im Quartal oder in einem der zwei Vorquartale steht eine erste Dosis (Buchstabe A oder V), aber danach keine abschließende Dosis (B oder W) derselben Impfung. Die Folgedosis ist fällig, sobald der Abstand des Impfschemas erreicht ist — die Person daran erinnern. Gesucht wird nur in geladenen Quartalen; eine Dosis andernorts sieht die Datei nicht. Der Betrag ist die Vergütung der abschließenden Dosis.',
    pruefe: (fall, bestand) => {
      const treffer = new Map<string, Treffer>()
      // Ältere zuerst: Eine Serie aus dem Vorquartal, die im Quartal abgeschlossen wurde, ist erledigt.
      const faelle = [2, 1].flatMap((zurueck) => bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck)) ?? [])
      faelle.push(fall)
      const alle = faelle.flatMap((f) => f.leistungen)
      for (const f of faelle) {
        for (const l of f.leistungen) {
          if (!istImpfziffer(l.gop) || !/[AV]$/.test(l.gop) || l.gop.startsWith('898')) continue
          const g = grundziffer(l.gop)
          const schluss = `${g}${l.gop.endsWith('A') ? 'B' : 'W'}`
          if (!regionalziffer(schluss) || alle.some((x) => x.gop === schluss && x.datum >= l.datum)) continue
          treffer.set(g, { gop: g, punkte: impfpunkte(schluss, fall.quartal), ...(f === fall ? {} : { angaben: { bezug: f.quartal } }) })
        }
      }
      return [...treffer.values()]
    },
  },
  {
    id: 'IMPFUNG_GRIPPE_MOEGLICH',
    fassung: 1,
    titel: 'Grippeimpfung möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'Schutzimpfungs-Richtlinie: Influenza als Standardimpfung ab 60 Jahren, als Indikationsimpfung bei chronischer Erkrankung; KVWL 89111/89112',
    beschreibung:
      'Im vierten oder ersten Quartal: Die Person war in der Praxis, ist 60 oder älter (89111) oder hat eine gesicherte chronische Erkrankung wie Diabetes, KHK, Herzinsuffizienz, COPD oder Asthma (89112) — und eine Grippeimpfung steht weder in diesem noch im geladenen Vorquartal. Ob sie anderswo geimpft wurde oder nicht möchte, weiß die Datei nicht.',
    pruefe: (fall, bestand) => {
      const q = fall.quartal.slice(5)
      if (q !== '4' && q !== '1') return []
      if (!hat(fall, VERSICHERTENPAUSCHALEN) && !hat(fall, VERSORGUNGSPAUSCHALE)) return []
      if (hat(fall, INFLUENZA)) return []
      // Im ersten Quartal zählt auch die Impfung vom Herbst davor.
      if (q === '1' && inFrueherenQuartalen(fall, bestand, INFLUENZA, 1)) return []
      const jahre = alter(fall)
      if (jahre === null) return []
      const gop = jahre >= 60 ? '89111' : jahre >= 18 && hatDiagnose(fall, CHRONISCHE_DIAGNOSEN) ? '89112' : null
      return gop ? [{ gop, punkte: impfpunkte(gop, fall.quartal) }] : []
    },
  },
  // ── Stufe 5: allgemeine Regeln aus dem Wortlaut des EBM, KVWL-DMP, Standardimpfungen ──
  {
    id: 'EBM_AUSSCHLUSS',
    fassung: 1,
    titel: 'Im Quartal nicht nebeneinander berechnungsfähig',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM, Legende der jeweiligen Ziffer: „im Behandlungsfall / am Behandlungstag / im Krankheitsfall nicht neben …"',
    beschreibung:
      'Zwei Ziffern stehen zusammen, obwohl die Legende der einen die andere ausdrücklich ausschließt — im selben Quartal, am selben Tag oder im Krankheitsfall (dieses Quartal und die drei geladenen davor). Die Ausschlüsse sind automatisch aus dem Wortlaut des EBM gelesen; Sätze mit Bedingungen oder Ausnahmen bleiben außen vor. Gemeldet wird die geringer bewertete Ziffer — welche weicht, entscheidet die Praxis. Paare, die eine eigene Regel prüft, erscheinen hier nicht.',
    pruefe: (fall, bestand) => {
      const jahre = alter(fall)
      const t = tabelleIm(fall.quartal)
      const treffer = new Map<string, Treffer>()
      const melde = (a: string, b: string) => {
        if (handgeprueft(a, b)) return
        const [gop, neben] = geringere(t, a, b, jahre)
        if (!treffer.has(gop)) treffer.set(gop, { gop, punkte: tabellenpunkte(t, gop, jahre), angaben: { neben } })
      }
      const imFall = [...new Set(fall.leistungen.map((l) => tabellenziffer(l.gop)).filter(inTabelle))]
      for (let i = 0; i < imFall.length; i++) {
        for (let j = i + 1; j < imFall.length; j++) {
          if (schliesstAus(t, imFall[i], imFall[j], 'fall') || schliesstAus(t, imFall[i], imFall[j], 'krankheitsfall')) melde(imFall[i], imFall[j])
        }
      }
      for (const leistungen of jeTag(fall).values()) {
        const amTag = [...new Set(leistungen.map((l) => tabellenziffer(l.gop)).filter(inTabelle))]
        for (let i = 0; i < amTag.length; i++) for (let j = i + 1; j < amTag.length; j++) if (schliesstAus(t, amTag[i], amTag[j], 'tag')) melde(amTag[i], amTag[j])
      }
      // Krankheitsfall: die Gegenziffer kann in einem der drei Vorquartale stehen.
      for (const gop of imFall) {
        const verboten = t.get(gop)?.krankheitsfall ?? []
        if (verboten.length === 0 || treffer.has(gop)) continue
        for (let zurueck = 1; zurueck <= 3; zurueck++) {
          const damals = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
          const neben = damals?.leistungen.map((l) => tabellenziffer(l.gop)).find((g) => inListe(verboten, g))
          if (neben && !handgeprueft(gop, neben)) {
            treffer.set(gop, { gop, punkte: tabellenpunkte(t, gop, jahre), angaben: { neben, bezug: verschiebeQuartal(fall.quartal, -zurueck) } })
            break
          }
        }
      }
      return [...treffer.values()]
    },
  },
  {
    id: 'EBM_AUSSCHLUSS_SITZUNG',
    fassung: 2,
    titel: 'Am selben Tag nicht nebeneinander berechnungsfähig',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM, Legende der jeweiligen Ziffer: „nicht neben den Gebührenordnungspositionen …"',
    beschreibung:
      'Zwei Ziffern stehen am selben Tag, obwohl die Legende der einen die andere ausschließt. Ohne weiteren Zusatz gilt ein solcher Ausschluss für dieselbe Sitzung: Lagen zwei getrennte Kontakte an dem Tag vor, sind beide berechnungsfähig — dann gehört die Uhrzeit (Feld 5006) in die Abrechnung. Führt die Datei an beiden Ziffern verschiedene Uhrzeiten, schweigt die Regel; sonst ist es ein Prüfauftrag. Automatisch aus dem Wortlaut des EBM gelesen; gemeldet wird die geringer bewertete Ziffer.',
    pruefe: (fall) => {
      const jahre = alter(fall)
      const t = tabelleIm(fall.quartal)
      const treffer = new Map<string, Treffer>()
      for (const leistungen of jeTag(fall).values()) {
        const amTag = [...new Set(leistungen.map((l) => tabellenziffer(l.gop)).filter(inTabelle))]
        for (let i = 0; i < amTag.length; i++) {
          for (let j = i + 1; j < amTag.length; j++) {
            const [a, b] = [amTag[i], amTag[j]]
            if (!schliesstAus(t, a, b, 'sitzung') || handgeprueft(a, b) || getrennteSitzungen(leistungen, [a], [b])) continue
            // Was schon für das ganze Quartal oder den Tag ausgeschlossen ist, meldet EBM_AUSSCHLUSS.
            if (schliesstAus(t, a, b, 'fall') || schliesstAus(t, a, b, 'tag') || schliesstAus(t, a, b, 'krankheitsfall')) continue
            const [gop, neben] = geringere(t, a, b, jahre)
            const bisher = treffer.get(gop)
            if (bisher) bisher.angaben = { ...bisher.angaben, tage: (bisher.angaben?.tage ?? 1) + 1 }
            else treffer.set(gop, { gop, punkte: tabellenpunkte(t, gop, jahre), angaben: { neben, tage: 1 } })
          }
        }
      }
      return [...treffer.values()]
    },
  },
  {
    id: 'EBM_HAEUFIGKEIT',
    fassung: 1,
    titel: 'Öfter abgerechnet, als die Legende zulässt',
    kategorie: 'ENTFERNEN',
    fundstelle: 'EBM, Abrechnungsbestimmung der jeweiligen Ziffer: „einmal / höchstens …mal im Behandlungsfall, am Behandlungstag, im Krankheitsfall"',
    beschreibung:
      'Eine Ziffer steht öfter in der Datei, als ihre Legende erlaubt — im Quartal, an einem Tag oder im Krankheitsfall (dieses Quartal und die drei geladenen davor). Die Höchstzahlen sind automatisch aus dem Wortlaut des EBM gelesen. Bei einem Kassenwechsel im Quartal sind es zwei Behandlungsfälle; solche Fälle werden für die Zählung im Quartal nicht gemeldet. Ziffern mit eigener Regel erscheinen hier nicht.',
    pruefe: (fall, bestand) => {
      const jahre = alter(fall)
      const t = tabelleIm(fall.quartal)
      const treffer: Treffer[] = []
      const eigene = new Set<string>([...EINMAL_IM_FALL, ...EINMAL_AM_TAG, '33042', '03000', '04000'])
      for (const gop of new Set(fall.leistungen.map((l) => tabellenziffer(l.gop)).filter(inTabelle))) {
        const h = t.get(gop)?.haeufigkeit
        if (!h || eigene.has(gop) || istKostenziffer(gop)) continue
        const zaehle = (f: Fall) => f.leistungen.filter((l) => tabellenziffer(l.gop) === gop).reduce((s, l) => s + l.anzahl, 0)
        let zuviel = 0
        if (h.bezug === 'f') {
          if (fall.kostentraeger.length > 1) continue
          zuviel = zaehle(fall) - h.hoechstens
        } else if (h.bezug === 't') {
          for (const leistungen of jeTag(fall).values()) {
            const amTag = leistungen.filter((l) => tabellenziffer(l.gop) === gop).reduce((s, l) => s + l.anzahl, 0)
            if (amTag > h.hoechstens) zuviel += amTag - h.hoechstens
          }
        } else {
          let gesamt = zaehle(fall)
          for (let zurueck = 1; zurueck <= 3; zurueck++) {
            const damals = bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
            if (damals) gesamt += zaehle(damals)
          }
          // Höchstens so viele melden, wie in DIESEM Quartal stehen.
          zuviel = Math.min(gesamt - h.hoechstens, zaehle(fall))
        }
        if (zuviel > 0) treffer.push({ gop, punkte: zuviel * tabellenpunkte(t, gop, jahre), angaben: { anzahl: zuviel, grenze: h.hoechstens } })
      }
      return treffer
    },
  },
  {
    id: 'EBM_ZUSCHLAG_OHNE_GRUNDLEISTUNG',
    fassung: 1,
    titel: 'Zuschlag ohne die zugehörige Leistung',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM, Legende der jeweiligen Ziffer: „Zuschlag zu der Gebührenordnungsposition …"',
    beschreibung:
      'Eine Ziffer ist laut Legende ein Zuschlag zu einer anderen, und keine der genannten Grundleistungen steht im Quartal. Manche Zuschläge dürfen in einem späteren Quartal folgen oder setzt die KV selbst zu — deshalb ein Prüfauftrag. Automatisch aus dem Wortlaut des EBM gelesen; Zuschläge zur Versicherten- und Versorgungspauschale und solche mit eigener Regel bleiben außen vor.',
    pruefe: (fall) => {
      const t = tabelleIm(fall.quartal)
      const imFall = new Set(fall.leistungen.map((l) => tabellenziffer(l.gop)))
      const eigene = new Set(['03221', '01734', '01746', '03110', '03040', '03222', '04040', '04222'])
      const treffer: Treffer[] = []
      for (const gop of imFall) {
        const grund = t.get(gop)?.zuschlagZu ?? []
        if (grund.length === 0 || eigene.has(gop) || istKostenziffer(gop)) continue
        if (grund.some((g) => /^0[34]000$|^03100$|^03030$|^04030$/.test(g.slice(0, 5)))) continue
        if ([...imFall].some((g) => inListe(grund, g))) continue
        treffer.push({ gop, punkte: tabellenpunkte(t, gop, alter(fall)), angaben: { neben: grund[0].slice(0, 5) } })
      }
      return treffer
    },
  },
  {
    id: 'EBM_GESTRICHEN',
    fassung: 1,
    titel: 'Ziffer steht nicht mehr im EBM',
    kategorie: 'ENTFERNEN',
    gueltigAb: '2027-1',
    fundstelle:
      'EBM-Gesamtfassung der KBV für das Quartal: Die Ziffer steht nicht mehr darin. Zum 1. Januar 2027: Beschlüsse des Bewertungsausschusses in der 848. und 864. Sitzung und des Erweiterten Bewertungsausschusses in der 88. Sitzung (GKV-Beitragssatzstabilisierungsgesetz)',
    beschreibung:
      'Im Fall steht eine Ziffer, die der EBM in diesem Quartal nicht mehr führt: Sie stand in einer früheren Fassung und ist seither gestrichen. Zum 1. Januar 2027 sind das unter anderem der Vermittlungszuschlag 03008, die Beratung zur Organspende 01480 und die ePA-Pauschalen 01431, 01647 und 01648. Für Leistungstage bis zum Ende des Vorquartals bleibt die Ziffer berechnungsfähig — das prüft die Regel nicht, sie sieht nur das Quartal des Falls. Ob stattdessen eine andere Ziffer in Frage kommt, sagt der EBM nicht.',
    pruefe: (fall) => {
      const jeZiffer = new Map<string, number>()
      for (const l of fall.leistungen) {
        const g = grundziffer(l.gop)
        if (inTabelle(g) && gestrichen(g, fall.quartal)) jeZiffer.set(g, (jeZiffer.get(g) ?? 0) + l.anzahl)
      }
      return [...jeZiffer].map(([gop, anzahl]) => {
        const zuletzt = gestrichen(gop, fall.quartal)!.bis as Quartal
        return { gop, punkte: anzahl * tabellenpunkte(tabelleIm(zuletzt), gop, alter(fall)), angaben: { anzahl, bezug: zuletzt } }
      })
    },
  },
  {
    id: 'DMP_DOKU_MEHRFACH',
    fassung: 3,
    titel: 'DMP-Dokumentation mehrfach',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Verträge der KVWL (Diabetes, KHK, Asthma/COPD, Osteoporose, RA): Erstdokumentation einmalig je Person, Folgedokumentation je Quartal bzw. je Halbjahr',
    beschreibung:
      'Die Folgedokumentation eines DMP steht mehr als einmal im Quartal, oder die Erstdokumentation steht mehrfach — im Quartal oder schon in einem geladenen Vorquartal. Die Erstdokumentation ist einmal abrechenbar, außer nach einer erneuten Einschreibung. Geprüft werden Diabetes Typ 1 und 2, KHK, Asthma, COPD, Osteoporose und rheumatoide Arthritis.',
    pruefe: (fall, bestand) => {
      const treffer: Treffer[] = []
      for (const p of DMP_PROGRAMME) {
        const folge = dmpAnzahl(fall, p.folge)
        if (folge > 1) treffer.push({ gop: grundziffer(p.folge.find((n) => dmpHat(fall, [n]))!), punkte: punkteAusCent((folge - 1) * DMP_BETRAG_CENT, fall.quartal), angaben: { anzahl: folge } })
        const erst = dmpAnzahl(fall, p.erst)
        if (erst === 0) continue
        const frueher = dmpFrueher(fall, bestand, p.erst, 40)
        if (erst > 1 || frueher) treffer.push({ gop: grundziffer(p.erst.find((n) => dmpHat(fall, [n]))!), punkte: punkteAusCent(DMP_BETRAG_CENT, fall.quartal), angaben: { anzahl: erst, ...(frueher ? { bezug: frueher } : {}) } })
      }
      return treffer
    },
  },
  {
    id: 'DMP_FOLGEDOKU_FAELLIG',
    fassung: 3,
    titel: 'DMP-Folgedokumentation fällig',
    kategorie: 'POTENZIAL',
    fundstelle: 'DMP-Verträge der KVWL: Folgedokumentation je Quartal oder je Halbjahr',
    beschreibung:
      'Für die Person wurde in einem geladenen Vorquartal ein DMP dokumentiert, sie war in diesem Quartal in der Praxis, und die Folgedokumentation dieses Programms fehlt — obwohl nach dem bisherigen Rhythmus (jedes Quartal oder jedes zweite) eine fällig wäre. Ohne geladene Vorquartale schweigt die Regel. Eine versäumte Dokumentation gefährdet die Teilnahme am Programm.',
    pruefe: (fall, bestand) => {
      if (kontakttage(fall) < 1) return []
      const damals = (zurueck: number) => bestand.fall(fall.patientennummer, verschiebeQuartal(fall.quartal, -zurueck))
      const treffer: Treffer[] = []
      for (const p of DMP_PROGRAMME) {
        if (dmpHat(fall, dokuVon(p))) continue
        const vor1 = dmpHat(damals(1), dokuVon(p))
        const vor2 = dmpHat(damals(2), dokuVon(p))
        // Jedes Quartal dokumentiert (zwei Vorquartale in Folge) — oder halbjährlich und das letzte Mal vor zwei Quartalen.
        const faellig = (vor1 && vor2) || (!vor1 && vor2 && bestand.istGeladen(verschiebeQuartal(fall.quartal, -1)))
        if (faellig) treffer.push({ gop: grundziffer(p.folge[0]), punkte: punkteAusCent(DMP_BETRAG_CENT, fall.quartal), angaben: { bezug: verschiebeQuartal(fall.quartal, vor1 ? -1 : -2) } })
      }
      return treffer
    },
  },
  {
    id: 'DMP_DIABETES_MOEGLICH',
    fassung: 1,
    titel: 'DMP Diabetes Typ 2: Teilnahme prüfen',
    kategorie: 'POTENZIAL',
    fundstelle: 'DMP-Vertrag Diabetes mellitus Typ 2 der KVWL; Symbolnummern 90241 (Erst-) und 90242 (Folgedokumentation)',
    beschreibung:
      'Ein Diabetes mellitus Typ 2 (E11) ist als Dauerdiagnose gesichert, und weder in diesem noch in einem geladenen Vorquartal steht eine DMP-Dokumentation. Bei halbjährlicher Dokumentation kann sie in einem nicht geladenen Quartal liegen — dann ist der Hinweis gegenstandslos. Der Betrag ist die Dokumentationspauschale; die Teilnahme bringt je nach Vertrag weitere Vergütungen.',
    pruefe: (fall, bestand) => {
      const jahre = alter(fall)
      if (jahre === null || jahre < 18 || !hat(fall, VERSICHERTENPAUSCHALEN)) return []
      if (!fall.diagnosen.some((d) => d.dauerdiagnose && d.sicherheit === 'G' && d.icd.startsWith('E11'))) return []
      if (dmpHat(fall, ALLE_DMP_DOKU) || dmpFrueher(fall, bestand, ALLE_DMP_DOKU, 3)) return []
      return [{ gop: '90241', punkte: punkteAusCent(DMP_BETRAG_CENT, fall.quartal) }]
    },
  },
  {
    id: 'DMP_DIAGNOSE_FEHLT',
    fassung: 2,
    titel: 'DMP-Dokumentation ohne Einschreibediagnose',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Verträge der KVWL (Diabetes Anlage 12 III.4, KHK Anlage 7, Asthma/COPD Anlage 10 III.2, Osteoporose Anlage 8, RA Anlage 7): keine Vergütung ohne gesicherte, endstellig kodierte Diagnose im Abrechnungszeitraum',
    beschreibung:
      'Im Quartal steht eine DMP-Dokumentation, aber keine gesicherte Diagnose der Erkrankung: Diabetes Typ 2 E11, Typ 1 E10, KHK I20–I25, Asthma J45/J46, COPD J44, Osteoporose M80–M82, rheumatoide Arthritis M05/M06. Ohne Einschreibediagnose im Abrechnungszeitraum zahlt die KVWL die Pauschale nicht. Maßgeblich ist die Positivliste der KVWL; die Kodes hier sind die Kapitel der Erkrankung. Steht beim Diabetes nur der andere Typ, ist meist Ziffer oder Diagnose vertauscht.',
    pruefe: (fall) => {
      const treffer: Treffer[] = []
      for (const p of DMP_PROGRAMME) {
        const anzahl = dmpAnzahl(fall, dokuVon(p))
        if (anzahl === 0 || hatDiagnose(fall, p.diagnose)) continue
        const anderer = p.dmp === 'DM1' || p.dmp === 'DM2' ? (p.dmp === 'DM2' ? 'E10' : 'E11') : undefined
        const gop = grundziffer(dokuVon(p).find((n) => dmpHat(fall, [n]))!)
        treffer.push({ gop, punkte: punkteAusCent(anzahl * DMP_BETRAG_CENT, fall.quartal), angaben: { anzahl, ...(anderer && hatDiagnose(fall, [anderer]) ? { neben: anderer } : {}) } })
      }
      return treffer
    },
  },
  {
    id: 'DMP_SCHULUNG_OHNE_DMP',
    fassung: 2,
    titel: 'DMP-Schulung ohne DMP-Dokumentation',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Verträge der KVWL (Diabetes Anlage 14, KHK Anlage 7, Asthma/COPD Anlage 9, Osteoporose Anlage 8, RA Anlage 7): Schulungen nur für eingeschriebene Versicherte',
    beschreibung:
      'Im Quartal steht eine Patientenschulung eines DMP oder ihre Materialpauschale, aber weder in diesem noch in den geladenen drei Vorquartalen eine Dokumentation dieses DMP. Die Schulungen sind nur für eingeschriebene Versicherte abrechenbar. Die Regel spricht nur, wenn das Vorquartal geladen ist — sonst kann die letzte Dokumentation dort liegen. Schult die Praxis auf Überweisung des koordinierenden Arztes, ist der Hinweis gegenstandslos.',
    pruefe: (fall, bestand) => {
      if (!bestand.istGeladen(verschiebeQuartal(fall.quartal, -1))) return []
      // Ein Hinweis je Person: die erste Schulung ohne Einschreibung, Betrag und Zahl aller solcher Leistungen.
      const ohne = fall.leistungen.filter((l) => {
        const s = dmpSchulung(l.gop) ?? (istMaterialpauschale(l.gop) ? schulungZuMaterial(materialVon(l.gop)) : undefined)
        if (!s) return false
        const doku = dokuDerFamilie(s.dmp)
        return !dmpHat(fall, doku) && !dmpFrueher(fall, bestand, doku, 3)
      })
      if (ohne.length === 0) return []
      const cent = ohne.reduce((summe, l) => summe + regionalCent(l.gop) * l.anzahl, 0)
      return [{ gop: grundziffer(ohne[0].gop), punkte: punkteAusCent(cent, fall.quartal), angaben: { anzahl: ohne.reduce((n, l) => n + l.anzahl, 0) } }]
    },
  },
  {
    id: 'DMP_SCHULUNG_BERECHTIGUNG',
    fassung: 1,
    titel: 'Diabetes-Schulung nur für Schwerpunktpraxen',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Vertrag Diabetes der KVWL, Anlage 14, Fußnoten ** und ***: nur DSP, diabetologisch besonders qualifizierte Ärzte (und Pädiater)',
    beschreibung:
      'Im Quartal steht eine Patientenschulung des DMP Diabetes, die nach Anlage 14 nur diabetologische Schwerpunktpraxen und diabetologisch besonders qualifizierte Ärzte abrechnen dürfen — etwa die intensivierte Insulintherapie, BGAT, HyPOS, INPUT oder die CGM-Schulungen. Eine Hausarztpraxis ohne diese Anerkennung der KVWL bekommt sie nicht vergütet. Mit Anerkennung ist der Hinweis gegenstandslos.',
    pruefe: (fall) => {
      const je = new Map<string, number>()
      for (const l of fall.leistungen) if (dmpSchulung(l.gop) && schulungsrecht(l.gop)) je.set(grundziffer(l.gop), (je.get(grundziffer(l.gop)) ?? 0) + regionalCent(l.gop) * l.anzahl)
      return [...je].map(([gop, cent]) => ({ gop, punkte: punkteAusCent(cent, fall.quartal), angaben: {} }))
    },
  },
  {
    id: 'DMP_SCHULUNG_MATERIAL_MEHRFACH',
    fassung: 2,
    titel: 'Schulungsmaterial mehrfach',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Verträge der KVWL (Diabetes Anlage 14 II.c, KHK Anlage 7 VI, Asthma/COPD Anlage 9 B.I, Osteoporose Anlage 8, RA Anlage 7): je Person grundsätzlich eine Schulung und einmal das Schulungsmaterial; eine Hypertonieschulung daneben',
    beschreibung:
      'Die Materialpauschale einer DMP-Schulung steht mehr als einmal im Quartal oder schon in einem der geladenen sieben Vorquartale — oder im Quartal stehen die Materialpauschalen zweier verschiedener Schulungen desselben DMP. Je Person ist grundsätzlich nur eine Schulung mit einmal Material abrechenbar; eine Hypertonieschulung darf daneben stehen, und eine Wiederholungsschulung frühestens acht Quartale (Asthma/COPD: drei Jahre) nach der letzten.',
    pruefe: (fall, bestand) => {
      const treffer: Treffer[] = []
      const materialien = new Map<string, number>()
      for (const l of fall.leistungen) if (istMaterialpauschale(l.gop)) materialien.set(materialVon(l.gop), (materialien.get(materialVon(l.gop)) ?? 0) + l.anzahl)
      for (const [gop, anzahl] of materialien) {
        const frueher = materialFrueher(fall, bestand, gop, 7)
        if (anzahl > 1 || frueher) treffer.push({ gop: grundziffer(gop), punkte: punkteAusCent((frueher ? anzahl : anzahl - 1) * regionalCent(gop), fall.quartal), angaben: { anzahl, ...(frueher ? { bezug: frueher } : {}) } })
      }
      const ohneHypertonie = [...materialien.keys()].filter((m) => !schulungZuMaterial(m)?.hypertonie)
      for (const [i, zweite] of ohneHypertonie.entries()) {
        const erste = ohneHypertonie.slice(0, i).find((m) => FAMILIE[schulungZuMaterial(m)!.dmp].includes(schulungZuMaterial(zweite)!.dmp))
        if (erste && !treffer.some((t) => t.gop === grundziffer(zweite)))
          treffer.push({ gop: grundziffer(zweite), punkte: punkteAusCent(regionalCent(zweite), fall.quartal), angaben: { anzahl: 1, neben: grundziffer(erste) } })
      }
      return treffer
    },
  },
  {
    id: 'DMP_SCHULUNG_NICHT_NEBEN',
    fassung: 1,
    titel: 'Diabetes-Schulung am selben Tag ausgeschlossen',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Vertrag Diabetes der KVWL, Anlage 14: CGM-Schulungen am Behandlungstag nicht neben 03355 und 13360 EBM; BGAT III nicht neben HyPOS',
    beschreibung:
      'Am selben Tag steht eine CGM-Schulung (91134, 91136, 90354) neben der Anleitung zum CGM nach EBM (03355, 13360) — am Behandlungstag nicht nebeneinander abrechenbar —, oder BGAT III neben HyPOS desselben Typs (91126/91128, 90272/90274) in derselben Sitzung.',
    pruefe: (fall) => {
      const treffer = new Map<string, Treffer>()
      for (const leistungen of jeTag(fall).values()) {
        const cent = (g: string) => leistungen.filter((l) => grundziffer(l.gop) === g).reduce((summe, l) => summe + regionalCent(l.gop) * l.anzahl, 0)
        const melde = (gop: string, neben: string) => {
          const bisher = treffer.get(gop)
          treffer.set(gop, { gop, punkte: (bisher?.punkte ?? 0) + punkteAusCent(cent(gop), fall.quartal), angaben: { neben, tage: (bisher?.angaben?.tage ?? 0) + 1 } })
        }
        const da = (g: string) => leistungen.some((l) => grundziffer(l.gop) === g && !MATERIALPAUSCHALEN.includes(l.gop))
        for (const cgm of CGM_SCHULUNGEN) {
          const ebm = ['03355', '13360'].find(da)
          if (da(cgm) && ebm) melde(cgm, ebm)
        }
        for (const [bgat, hypos] of BGAT_HYPOS) {
          if (da(bgat) && da(hypos) && !getrennteSitzungen(leistungen, [bgat], [hypos])) melde(hypos, bgat)
        }
      }
      return [...treffer.values()]
    },
  },
  {
    id: 'DMP_FREMDE_LEISTUNG',
    fassung: 1,
    titel: 'DMP-Leistung einer anderen Arztgruppe',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Verträge der KVWL: Diabetes Anlage 13 (nur DSP, Pädiater, Augenärzte); Fachärzte der 2. Versorgungsebene (Asthma/COPD 91224, KHK 90293, Osteoporose 90410, RA 90321–90324)',
    beschreibung:
      'Im Quartal steht eine DMP-Nummer, die eine Hausarztpraxis nicht abrechnet: die Betreuungspauschalen und Fallkennzeichnungen der diabetologischen Schwerpunktpraxen, der Pädiater und Augenärzte (907xx) oder eine Pauschale der Fachärzte der zweiten Versorgungsebene. Meist ist die Nummer verwechselt — etwa mit einer Dokumentation oder Schulung.',
    pruefe: (fall) => {
      const je = new Map<string, Treffer>()
      for (const l of fall.leistungen) {
        if (!FREMDE_DMP_LEISTUNGEN.has(l.gop)) continue
        const gop = grundziffer(l.gop)
        const bisher = je.get(gop)
        je.set(gop, { gop, punkte: (bisher?.punkte ?? 0) + punkteAusCent(regionalCent(l.gop) * l.anzahl, fall.quartal), angaben: { anzahl: (bisher?.angaben?.anzahl ?? 0) + l.anzahl } })
      }
      return [...je.values()]
    },
  },
  {
    id: 'DMP_HALTEPAUSCHALE_EINGETRAGEN',
    fassung: 1,
    titel: 'DMP-Haltepauschale selbst eingetragen',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Verträge der KVWL, Abschnitt III: Qualitätsmanagement Haltearbeit (90051A/90051B) zahlt die KVWL automatisch aus',
    beschreibung:
      'Im Quartal steht die Pauschale für das Qualitätsmanagement zur Haltearbeit (90051A, 90051B). Die KVWL zahlt sie von selbst aus, sobald die Dokumentationen vorliegen — sie gehört nicht in die Abrechnung der Praxis.',
    pruefe: (fall) => (dmpHat(fall, AUTOMATISCH) ? [{ gop: '90051', punkte: 0, angaben: { anzahl: dmpAnzahl(fall, AUTOMATISCH) } }] : []),
  },
  {
    id: 'DMP_BETREUUNG_FEHLT',
    fassung: 1,
    titel: 'DMP-Betreuungspauschale fehlt',
    kategorie: 'POTENZIAL',
    fundstelle: 'DMP-Verträge der KVWL: Osteoporose Anlage 8 V.B (90406, 11,00 €), rheumatoide Arthritis Anlage 7 V.B (90320, 11,00 €), je einmal im Behandlungsfall',
    beschreibung:
      'Die Person ist im DMP Osteoporose oder rheumatoide Arthritis eingeschrieben (Dokumentation in diesem oder dem Vorquartal), war persönlich in der Praxis, und die Betreuungspauschale des koordinierenden Arztes fehlt. Sie setzt ein intensives Gespräch voraus (Krankheitsverlauf, Therapie, Motivation) — ob es stattfand, zeigt die Akte. Der Tag steht nicht fest; in Frage kommen die Tage mit persönlichem Kontakt.',
    pruefe: (fall, bestand) => {
      const tage = persoenlicheTagliste(fall)
      if (tage.length === 0) return []
      const treffer: Treffer[] = []
      for (const p of DMP_PROGRAMME) {
        if (!p.betreuung || dmpHat(fall, [p.betreuung])) continue
        if (!dmpHat(fall, dokuVon(p)) && !dmpFrueher(fall, bestand, dokuVon(p), 1)) continue
        treffer.push({ gop: p.betreuung, punkte: punkteAusCent(regionalCent(p.betreuung), fall.quartal), moeglicheTage: tage })
      }
      return treffer
    },
  },
  {
    id: 'DMP_BETREUUNG_MEHRFACH',
    fassung: 1,
    titel: 'DMP-Pauschale öfter als erlaubt',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Verträge der KVWL: 90406 und 90320 einmal im Behandlungsfall; 90407 höchstens zweimal im Krankheitsfall, nicht im selben Quartal, nicht neben 03360 und nicht im Quartal der eigenen Schulung 90415',
    beschreibung:
      'Die Betreuungspauschale Osteoporose (90406) oder rheumatoide Arthritis (90320) steht mehr als einmal im Quartal — oder die Sturzanamnese im DMP Osteoporose (90407) steht mehr als einmal im Quartal, öfter als zweimal in den letzten vier Quartalen, neben der 03360 EBM im Behandlungsfall oder im Quartal einer Osteoporose-Schulung (90415).',
    pruefe: (fall, bestand) => {
      const treffer: Treffer[] = []
      for (const gop of ['90406', '90320']) {
        const anzahl = dmpAnzahl(fall, [gop])
        if (anzahl > 1) treffer.push({ gop, punkte: punkteAusCent((anzahl - 1) * regionalCent(gop), fall.quartal), angaben: { anzahl } })
      }
      const sturz = dmpAnzahl(fall, [STURZANAMNESE])
      if (sturz === 0) return treffer
      const cent = regionalCent(STURZANAMNESE)
      let davor = 0
      let bezug: Quartal | undefined
      for (let zurueck = 1; zurueck <= 3; zurueck++) {
        const quartal = verschiebeQuartal(fall.quartal, -zurueck)
        const n = dmpAnzahl(bestand.fall(fall.patientennummer, quartal), [STURZANAMNESE])
        if (n > 0) bezug ??= quartal
        davor += n
      }
      if (sturz > 1) treffer.push({ gop: STURZANAMNESE, punkte: punkteAusCent((sturz - 1) * cent, fall.quartal), angaben: { anzahl: sturz } })
      else if (davor + sturz > 2) treffer.push({ gop: STURZANAMNESE, punkte: punkteAusCent(cent, fall.quartal), angaben: { anzahl: davor + sturz, ...(bezug ? { bezug } : {}) } })
      else if (hat(fall, STURZ_EBM)) treffer.push({ gop: STURZANAMNESE, punkte: punkteAusCent(cent, fall.quartal), angaben: { neben: STURZ_EBM } })
      else if (dmpHat(fall, ['90415'])) treffer.push({ gop: STURZANAMNESE, punkte: punkteAusCent(cent, fall.quartal), angaben: { neben: '90415' } })
      return treffer
    },
  },
  {
    id: 'IMPFUNG_STANDARD_AB_60',
    fassung: 1,
    titel: 'Standardimpfungen ab 60 Jahren prüfen',
    kategorie: 'POTENZIAL',
    fundstelle: 'STIKO-Empfehlungen 2026 und Schutzimpfungs-Richtlinie: Pneumokokken und Herpes zoster ab 60, RSV ab 75; KVWL 89119, 89128, 89137',
    beschreibung:
      'Die Person ist 60 oder älter und war in der Praxis; in diesem und den geladenen Vorquartalen ist keine der Standardimpfungen ihres Alters abgerechnet, die nur ein- oder zweimal im Leben anstehen: Pneumokokken (89119), Herpes zoster (89128, zwei Dosen), ab 75 Jahren RSV (89137). Die Datei kennt den Impfpass nicht — gemeint ist: beim nächsten Besuch den Impfstatus ansehen. Je Person ein Hinweis; genannt wird die erste fehlende Impfung und wie viele es sind. Der Betrag gilt für eine Impfung.',
    pruefe: (fall, bestand) => {
      const jahre = alter(fall)
      if (jahre === null || jahre < 60) return []
      if (!hat(fall, VERSICHERTENPAUSCHALEN) && !hat(fall, VERSORGUNGSPAUSCHALE)) return []
      const offen = STANDARDIMPFUNGEN.filter((i) => jahre >= i.ab && !hat(fall, i.schon) && !inFrueherenQuartalen(fall, bestand, i.schon, 40))
      if (offen.length === 0) return []
      return [{ gop: offen[0].ziffer, punkte: impfpunkte(offen[0].ziffer, fall.quartal), angaben: { anzahl: offen.length } }]
    },
  },
  // ── Stufe 6: die 4-3-2-Regel der Chronikerpauschale vollständig ────────────
  {
    id: 'CHRONIKER_ZWEI_PERSOENLICH',
    fassung: 1,
    titel: 'Chronikerpauschale: zwei Quartale mit persönlichem Kontakt nicht belegt',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.2, Präambel: kontinuierliche ärztliche Behandlung (4-3-2-Regel)',
    beschreibung:
      'Die 03220 steht im Fall, und in drei der letzten vier Quartale gab es einen Kontakt — aber die Datei belegt nicht in zwei davon einen persönlichen. Verlangt sind zwei Quartale mit persönlichem Kontakt; einer der beiden darf eine Videosprechstunde sein, nur der dritte ein mittelbarer (Wiederholungsrezept, Telefon). Als persönlich zählt die Regel einen Tag mit einer Leistung, die einen Kontakt belegt, ohne den Videozuschlag 01450; Quartale nur mit 01430, 01435 oder Labor zählen als mittelbar. Gemeldet wird nur, wenn alle drei Vorquartale geladen sind; nicht bei H oder B an der Ziffer und nicht, wenn zwei Quartale zuvor die 03100 stand.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, CHRONIKER) || hatHKennzeichen(fall)) return []
      const k = kontinuitaet(fall, bestand)
      // Weniger als drei Quartale meldet CHRONIKER_KONTINUITAET.
      if (!k.vollstaendig || k.quartale < 3 || erfuellt432(k)) return []
      const punkte = punkteVon(CHRONIKER, null) + (hat(fall, CHRONIKER_INTENSIV) ? punkteVon(CHRONIKER_INTENSIV, null) : 0)
      return [{ gop: CHRONIKER, punkte, angaben: { quartale: k.quartale, anzahl: k.persoenlich + Math.min(1, k.video) } }]
    },
  },
  {
    id: 'CHRONIKER_OHNE_PERSOENLICHEN_KONTAKT',
    fassung: 1,
    titel: 'Chronikerpauschale ohne persönlichen Kontakt im Quartal',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.2, GOP 03220: obligater Leistungsinhalt „Persönlicher Arzt-Patienten-Kontakt"',
    beschreibung:
      'Die 03220 steht im Fall, aber die Datei zeigt in diesem Quartal keinen persönlichen Kontakt: Alle Kontakte tragen den Videozuschlag 01450, der Fall ist mit 88220 als reiner Videofall gekennzeichnet, oder es stehen nur Wiederholungsrezept, Telefon und Labor darin. Die 03220 verlangt einen persönlichen Kontakt im Quartal ihrer Berechnung; die Videosprechstunde genügt nur für eines der anderen Quartale der 4-3-2-Regel.',
    pruefe: (fall) => {
      if (!hat(fall, CHRONIKER) || persoenlicheTage(fall) > 0) return []
      const punkte = punkteVon(CHRONIKER, null) + (hat(fall, CHRONIKER_INTENSIV) ? punkteVon(CHRONIKER_INTENSIV, null) : 0)
      return [{ gop: CHRONIKER, punkte }]
    },
  },
  {
    id: 'CHRONIKER_DIESELBE_ERKRANKUNG',
    fassung: 1,
    titel: 'Chronikerpauschale: keine Diagnose über drei Quartale',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.2, Präambel: „wegen derselben gesicherten chronischen Erkrankung(en)"',
    beschreibung:
      'Die 03220 steht im Fall und die Kontakte der 4-3-2-Regel sind da — aber keine gesicherte Diagnose (gleicher dreistelliger ICD-Kode) steht in drei der letzten vier Quartale im Fall. Die drei Kontakte müssen dieselbe chronische Erkrankung betreffen. Meist fehlt nur die Dauerdiagnose in einem der Quartale. Gemeldet wird nur, wenn alle drei Vorquartale geladen sind und in jedem behandelten Quartal Diagnosen in der Datei stehen; nicht bei H oder B und nicht nach einer 03100 zwei Quartale zuvor.',
    pruefe: (fall, bestand) => {
      if (!hat(fall, CHRONIKER) || hatHKennzeichen(fall)) return []
      const k = kontinuitaet(fall, bestand)
      if (!k.vollstaendig || k.durchVersorgungspauschale || k.quartale < 3) return []
      const durchgehend = durchgehendeDiagnosen(fall, bestand)
      if (durchgehend === null || durchgehend.size > 0) return []
      return [{ gop: CHRONIKER, punkte: punkteVon(CHRONIKER, null), angaben: { quartale: k.quartale }, eintragstag: chronikerTag(fall) }]
    },
  },
  {
    id: 'INTENSIV_ZWEI_KONTAKTE',
    fassung: 2,
    titel: 'Zuschlag 03221 ohne zwei persönliche Kontakte',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.2, GOP 03221: obligater Leistungsinhalt „Mindestens zwei persönliche Arzt-Patienten-Kontakte"',
    beschreibung:
      'Der Zuschlag 03221 steht im Fall, aber die Datei zeigt weniger als zwei Tage mit persönlichem Kontakt im Quartal. Videosprechstunden (01450), Telefon und Wiederholungsrezepte zählen hier nicht. Einen zweiten Kontakt ohne abrechenbare Leistung belegt das Kontaktkennzeichen der KV (Westfalen-Lippe 91215, Bayern 99215) — jeweils nur im eigenen Bezirk; in Nordrhein, Niedersachsen und Hessen führen die Verzeichnisse der KV keine solche Nummer. Leistungen ohne Arzt-Patienten-Kontakt (Briefe, Bescheinigungen, Besuche der NäPA, Langzeit-EKG, Fallkonferenzen) zählen nicht. Zwei Kontakte am selben Tag zählen, wenn die Datei dafür verschiedene Uhrzeiten (Feld 5006) führt. Bei einem Kassenwechsel im Quartal schweigt die Regel.',
    pruefe: (fall) => {
      if (!hat(fall, CHRONIKER_INTENSIV) || kassenwechsel(fall)) return []
      const tage = persoenlicheKontakte(fall).length
      return tage >= 2 ? [] : [{ gop: CHRONIKER_INTENSIV, punkte: punkteVon(CHRONIKER_INTENSIV, null), angaben: { tage } }]
    },
  },
  {
    id: 'CHRONIKER_432_ERFUELLT',
    fassung: 1,
    titel: 'Chronikerpauschale: 4-3-2-Regel erfüllt, nie abgerechnet',
    kategorie: 'POTENZIAL',
    fundstelle: 'EBM 3.2.2, Präambel und GOP 03220',
    beschreibung:
      'Nach den geladenen Quartalen ist die 4-3-2-Regel erfüllt (drei Quartale mit Kontakt, zwei davon persönlich), eine typische chronische Erkrankung ist in drei der vier Quartale gesichert kodiert, und in diesem Quartal gab es einen persönlichen Kontakt — die 03220 steht aber weder jetzt noch in den geladenen Vorquartalen im Fall. Ob die Erkrankung für die Person lebensverändernd ist und die Kontakte sie betrafen, entscheidet die Ärztin oder der Arzt. Wo die 03220 schon einmal stand, meldet stattdessen die Regel „Chronikerpauschale fehlt".',
    pruefe: (fall, bestand) => {
      if (!hat(fall, VERSICHERTENPAUSCHALEN) || hat(fall, [CHRONIKER, CHRONIKER_INTENSIV, VERSORGUNGSPAUSCHALE])) return []
      if (!vorgeschichteGeladen(fall, bestand) || vomVorquartalAbgedeckt(fall, bestand)) return []
      if (inVorquartalen(fall, bestand, [CHRONIKER, VERSORGUNGSPAUSCHALE])) return []
      const jahre = alter(fall)
      if (jahre !== null && jahre < 18) return []
      if (fall.leistungen.some((l) => inBereichen(l.gop, CHRONIKER_NICHT_IM_FALL))) return []
      const k = kontinuitaet(fall, bestand)
      if (!erfuellt432(k) || k.durchVersorgungspauschale || persoenlicheTage(fall) < 1) return []
      const durchgehend = durchgehendeDiagnosen(fall, bestand)
      if (!durchgehend || ![...durchgehend].some((kode) => CHRONISCHE_DIAGNOSEN.some((c) => kode.startsWith(c)))) return []
      return [{ gop: CHRONIKER, punkte: punkteVon(CHRONIKER, null), angaben: { quartale: k.quartale }, eintragstag: chronikerTag(fall) }]
    },
  },
  // ── Stufe 7: Krebsfrüherkennung beim Mann (01731) ──────────────────────────
  {
    id: 'KREBSVORSORGE_MANN_VORAUSSETZUNG',
    fassung: 1,
    titel: 'Krebsfrüherkennung 01731 außerhalb der Voraussetzungen',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 1.7.2, GOP 01731; Krebsfrüherkennungs-Richtlinie Abschnitt C § 25: Männer ab 45 Jahren',
    beschreibung:
      'Die 01731 steht bei einer Person, die am Tag der Leistung jünger als 45 ist oder in der Datei als weiblich geführt wird. Die Untersuchung steht Männern ab dem 45. Geburtstag zu. Ein anderes oder fehlendes Geschlecht in der Datei wird nicht gemeldet.',
    pruefe: (fall) => {
      const leistung = fall.leistungen.find((l) => grundziffer(l.gop) === KREBSVORSORGE_MANN)
      if (!leistung) return []
      const zuJung = fall.geburtsdatum !== null && alterAm(fall.geburtsdatum, leistung.datum) < 45
      if (!zuJung && fall.geschlecht !== 'W') return []
      return [{ gop: KREBSVORSORGE_MANN, punkte: punkteVon(KREBSVORSORGE_MANN, null), angaben: zuJung ? { grenze: 45 } : {} }]
    },
  },
  {
    id: 'KREBSVORSORGE_MANN_INTERVALL',
    fassung: 1,
    titel: 'Krebsfrüherkennung 01731 zweimal im Kalenderjahr',
    kategorie: 'ENTFERNEN',
    fundstelle: 'Krebsfrüherkennungs-Richtlinie Abschnitt C § 25; GOP 01731: einmal im Kalenderjahr',
    beschreibung:
      'Die 01731 steht mehrfach im Quartal oder schon in einem früheren Quartal desselben Kalenderjahres. Der Anspruch besteht einmal je Kalenderjahr — nicht alle zwölf Monate: Dezember und Januar danach sind zulässig. Frühere Quartale werden nur geprüft, soweit sie geladen sind.',
    pruefe: (fall, bestand) => {
      const anzahl = anzahlVon(fall, KREBSVORSORGE_MANN)
      if (anzahl === 0) return []
      const punkte = punkteVon(KREBSVORSORGE_MANN, null)
      if (anzahl > 1) return [{ gop: KREBSVORSORGE_MANN, punkte: (anzahl - 1) * punkte, angaben: { anzahl } }]
      const frueher = Number(fall.quartal.slice(5)) - 1
      const bezug = frueher > 0 ? inFrueherenQuartalen(fall, bestand, KREBSVORSORGE_MANN, frueher) : null
      return bezug ? [{ gop: KREBSVORSORGE_MANN, punkte, angaben: { bezug } }] : []
    },
  },
  {
    id: 'KREBSVORSORGE_MANN_MOEGLICH',
    fassung: 1,
    titel: 'Krebsfrüherkennung beim Mann möglich',
    kategorie: 'POTENZIAL',
    fundstelle: 'Krebsfrüherkennungs-Richtlinie Abschnitt C § 25, GOP 01731: Männer ab 45 Jahren, einmal im Kalenderjahr',
    beschreibung:
      'Ein Mann ab 45 war im Quartal in der Praxis, und in diesem Kalenderjahr wurde die Krebsfrüherkennung 01731 nicht abgerechnet. Gemeldet wird nur, wenn alle früheren Quartale des Jahres geladen sind und die Praxis die 01731 überhaupt abrechnet. Ob die Untersuchung beim Urologen stattfand, weiß nur der Patient.',
    pruefe: (fall, bestand) => vorsorge(fall, bestand, [KREBSVORSORGE_MANN], KREBSVORSORGE_MANN, 0, 45, 'M'),
  },
  // ── Stufe 8: Reihenfolge im Quartal ────────────────────────────────────────
  // Leistungen, die aufeinander aufbauen, müssen in der Datei auch in dieser
  // Reihenfolge stehen: ein Zuschlag nicht vor seiner Grundleistung, eine
  // Folgeleistung nicht vor der Leistung, die sie voraussetzt. Abgerechnet wird
  // eine Ziffer an dem Tag, an dem ihr Leistungsinhalt vollständig erbracht ist
  // (EBM, Allgemeine Bestimmungen 2.1). Steht sie früher, stimmt entweder der
  // Tag nicht oder die Voraussetzung war am Tag der Abrechnung nicht erfüllt.
  {
    id: 'CHRONIKER_REIHENFOLGE',
    fassung: 2,
    titel: 'Zuschlag 03221 vor der Chronikerpauschale 03220',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.2, GOP 03221: Zuschlag zu der GOP 03220; Allgemeine Bestimmungen 2.1 (vollständige Leistungserbringung)',
    beschreibung:
      'Die zweite Chronikerpauschale 03221 steht an einem früheren Tag als die erste, 03220. Der Zuschlag baut auf der 03220 auf und kann nicht vor ihr erbracht sein. Meist ist eine der beiden am falschen Tag eingetragen — in InterARZT die Tage tauschen oder die 03221 auf den Tag des zweiten persönlichen Kontakts legen.',
    pruefe: (fall) => {
      if (kassenwechsel(fall)) return []
      const zuschlag = fruehesterTag(fall, CHRONIKER_INTENSIV)
      const basis = fruehesterTag(fall, CHRONIKER)
      if (!zuschlag || !basis || zuschlag >= basis) return []
      return [{ gop: CHRONIKER_INTENSIV, punkte: punkteVon(CHRONIKER_INTENSIV, null), angaben: { neben: CHRONIKER } }]
    },
  },
  {
    id: 'INTENSIV_VOR_ZWEITEM_KONTAKT',
    fassung: 2,
    titel: 'Zuschlag 03221 vor dem zweiten persönlichen Kontakt',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.2, GOP 03221: obligater Leistungsinhalt „Mindestens zwei persönliche Arzt-Patienten-Kontakte"; Allgemeine Bestimmungen 2.1',
    beschreibung:
      'Die Datei zeigt zwei persönliche Kontakte im Quartal, die 03221 steht aber schon am Tag des ersten — vor dem zweiten Kontakt. Vollständig erbracht ist der Zuschlag erst mit dem zweiten persönlichen Kontakt; an dessen Tag gehört er. Steht die 03221 sogar vor der 03220, meldet das die Regel „Zuschlag 03221 vor der Chronikerpauschale 03220". Gibt es keine zwei persönlichen Kontakte, meldet das „Zuschlag 03221 ohne zwei persönliche Kontakte".',
    pruefe: (fall) => {
      const zuschlag = fruehesterTag(fall, CHRONIKER_INTENSIV)
      if (!zuschlag || kassenwechsel(fall)) return []
      const basis = fruehesterTag(fall, CHRONIKER)
      if (basis && zuschlag < basis) return []
      // Mit Uhrzeiten (Feld 5006) können beide Kontakte am selben Tag liegen — dann ist das der Tag des zweiten.
      const kontakte = persoenlicheKontakte(fall)
      if (kontakte.length < 2 || zuschlag >= kontakte[1]) return []
      return [{ gop: CHRONIKER_INTENSIV, punkte: punkteVon(CHRONIKER_INTENSIV, null), angaben: { tage: kontakte.length } }]
    },
  },
  {
    id: 'CHRONIKER_VOR_VERSICHERTENPAUSCHALE',
    fassung: 1,
    titel: 'Chronikerpauschale 03220 vor der Versichertenpauschale',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.2, GOP 03220: Zuschlag zu der Versichertenpauschale nach der GOP 03000',
    beschreibung:
      'Die 03220 steht an einem früheren Tag als die Versichertenpauschale (03001–03005). Die 03220 ist ein Zuschlag zur Versichertenpauschale, und die gehört an den ersten Kontakt des Quartals — an dem Tag der 03220 hätte sie schon stehen müssen. Meist ist die Versichertenpauschale an einem späteren Kontakt eingetragen.',
    pruefe: (fall) => {
      const zuschlag = fruehesterTag(fall, CHRONIKER)
      const grund = fruehesterTag(fall, VERSICHERTENPAUSCHALEN)
      if (!zuschlag || !grund || zuschlag >= grund) return []
      return [{ gop: CHRONIKER, punkte: punkteVon(CHRONIKER, null), angaben: { neben: '03000' } }]
    },
  },
  {
    id: 'GERIATRIE_REIHENFOLGE',
    fassung: 1,
    titel: 'Betreuungskomplex 03362 vor dem Basisassessment 03360',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 3.2.4, GOP 03362: setzt das Vorliegen der Ergebnisse eines geriatrischen Basisassessments (03360) oder eines weiterführenden Assessments (30984) voraus',
    beschreibung:
      'Der Betreuungskomplex 03362 steht an einem früheren Tag als das Basisassessment 03360 im selben Quartal, und in den drei Vorquartalen ist kein Assessment (03360, 30984) abgerechnet. Die 03362 setzt die Ergebnisse des Assessments voraus — es muss vorher stattgefunden haben. Gemeldet wird nur, wenn alle drei Vorquartale geladen sind.',
    pruefe: (fall, bestand) => {
      const betreuung = fruehesterTag(fall, '03362')
      const assessment = fruehesterTag(fall, ['03360', '30984'])
      if (!betreuung || !assessment || betreuung >= assessment) return []
      for (let zurueck = 1; zurueck <= 3; zurueck++) {
        if (!bestand.istGeladen(verschiebeQuartal(fall.quartal, -zurueck))) return []
      }
      if (inVorquartalen(fall, bestand, ['03360', '30984'])) return []
      return [{ gop: '03362', punkte: punkteVon('03362', null), angaben: { neben: '03360' } }]
    },
  },
  {
    id: 'BAUCHAORTA_REIHENFOLGE',
    fassung: 1,
    titel: 'Ultraschall Bauchaorta 01748 vor der Aufklärung 01747',
    kategorie: 'PRUEFEN',
    fundstelle: 'EBM 1.7.2, GOP 01747 (Ausgabe der Versicherteninformation, Aufklärung, Veranlassung der Sonographie) und 01748; GU-RL Teil B. II.',
    beschreibung:
      'Die Ultraschalluntersuchung auf Bauchaortenaneurysmen 01748 steht an einem früheren Tag als die Aufklärung 01747 — im selben Quartal oder in einem geladenen Vorquartal. Die Aufklärung mit der Versicherteninformation geht dem Screening voraus und veranlasst es. Meist ist einer der beiden Tage falsch eingetragen.',
    pruefe: (fall, bestand) => {
      const aufklaerung = fruehesterTag(fall, BAUCHAORTA[0])
      if (!aufklaerung) return []
      const sono = fruehesterTag(fall, BAUCHAORTA[1])
      if (sono && sono < aufklaerung) return [{ gop: BAUCHAORTA[1], punkte: punkteVon(BAUCHAORTA[1], null), angaben: { neben: BAUCHAORTA[0] } }]
      if (sono) return []
      for (let zurueck = 1; zurueck <= 3; zurueck++) {
        const quartal = verschiebeQuartal(fall.quartal, -zurueck)
        const damals = bestand.fall(fall.patientennummer, quartal)
        if (damals && hat(damals, BAUCHAORTA[1])) return [{ gop: BAUCHAORTA[0], punkte: punkteVon(BAUCHAORTA[0], null), angaben: { neben: BAUCHAORTA[1], bezug: quartal } }]
      }
      return []
    },
  },
  {
    id: 'IMPFSERIE_REIHENFOLGE',
    fassung: 1,
    titel: 'Impfserie: letzte Dosis vor der ersten',
    kategorie: 'PRUEFEN',
    fundstelle: 'Symbolnummernverzeichnis der KVWL, Schutzimpfungen: Buchstaben A/V (erste Dosen bzw. unvollständige Impfserie) und B/W (letzte Dosis bzw. abgeschlossene Impfung)',
    beschreibung:
      'Im Quartal steht dieselbe Impfung mit dem Buchstaben für die letzte Dosis (B oder W) an einem früheren Tag als mit dem Buchstaben für eine erste Dosis (A oder V). Die abschließende Dosis kann nicht vor der ersten gegeben sein — meist sind die Buchstaben vertauscht. Die Buchstaben bestimmen, ob die KV die Serie als abgeschlossen führt.',
    pruefe: (fall) => {
      const treffer = new Map<string, Treffer>()
      for (const letzte of fall.leistungen) {
        if (!istImpfziffer(letzte.gop) || !/[BW]$/.test(letzte.gop) || letzte.gop.startsWith('898')) continue
        const g = grundziffer(letzte.gop)
        const erste = `${g}${letzte.gop.endsWith('B') ? 'A' : 'V'}`
        if (!fall.leistungen.some((l) => l.gop === erste && l.datum > letzte.datum)) continue
        treffer.set(g, { gop: g, punkte: impfpunkte(letzte.gop, fall.quartal) })
      }
      return [...treffer.values()]
    },
  },
  {
    id: 'DMP_REIHENFOLGE',
    fassung: 3,
    titel: 'DMP-Folgedokumentation vor der Erstdokumentation',
    kategorie: 'PRUEFEN',
    fundstelle: 'DMP-Verträge der KVWL: Erst- und Folgedokumentation je Programm (Diabetes, KHK, Asthma/COPD, Osteoporose, RA)',
    beschreibung:
      'Im Quartal steht die Folgedokumentation eines DMP an einem früheren Tag als die Erstdokumentation desselben Programms. Die Folgedokumentation setzt die Einschreibung mit der Erstdokumentation voraus. Meist ist der Tag oder die Ziffer vertauscht.',
    pruefe: (fall) => {
      const treffer: Treffer[] = []
      for (const p of DMP_PROGRAMME) {
        const tagFolge = fruehesterDmpTag(fall, p.folge)
        const tagErst = fruehesterDmpTag(fall, p.erst)
        if (tagFolge && tagErst && tagFolge < tagErst) treffer.push({ gop: grundziffer(p.folge[0]), punkte: punkteAusCent(DMP_BETRAG_CENT, fall.quartal), angaben: { neben: grundziffer(p.erst[0]) } })
      }
      return treffer
    },
  },
]
const NACH_ID = new Map(REGELN.map((r) => [r.id, r]))

export function regel(id: string): Regel | undefined {
  return NACH_ID.get(id)
}

/** Gilt die Regel in diesem Quartal? */
export function giltIm(r: Regel, quartal: Quartal): boolean {
  if (r.gueltigAb && quartal < r.gueltigAb) return false
  return !(r.gueltigBis && quartal > r.gueltigBis)
}

/**
 * Kennung des Regelwerks, festgehalten an jedem Prüflauf: Zahl der Regeln und
 * die Summe ihrer Fassungen. Ändert sich, sobald eine Regel dazukommt oder
 * ihre Logik wechselt — damit ist später nachvollziehbar, womit geprüft wurde.
 */
export const REGELWERK = `S2-${REGELN.length}-${REGELN.reduce((summe, r) => summe + r.fassung, 0)}`
