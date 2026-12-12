import { pruefeAuswahl, pruefeZiffer, zaehleBeiPerson, type Person } from '../../kern/kvabrechnung/auswahlpruefung'
import { findePersonen, geburtstext, personentext } from '../../kern/kvabrechnung/personensuche'
import { GRUPPENTITEL, vorschlaegeFuerPatient } from '../../kern/kvabrechnung/patientenvorschlag'
import { quartalAlsText, quartalVonDatum } from '../../kern/kvabrechnung/quartal'
import type { Gesamtbestand } from '../../kern/kvabrechnung/pruefung'
import type { ConPaket } from '../../kern/kvabrechnung/conpaket'
import type { Quartal } from '../../kern/kvabrechnung/typen'
import { ALTERSKLASSEN, ALTERSZIFFERN, zaehleLeistungen, type Tagesziffer } from '../../kern/ziffernvorschlag/abrechnung'
import { ebmPreisCent } from '../../kern/ziffernvorschlag/ebmpreise'
import { sucheEbm } from '../../kern/ziffernvorschlag/ebmsuche'
import { STANDARDPROFIL, aktiveRegion, region, type Profil } from '../../kern/produkt/regionen'
import { EBM_STAND, istEbmZiffer } from '../../kern/ziffernvorschlag/ebmzeiten'
import { MAX_ZEICHEN, pruefeEingabe } from '../../kern/ziffernvorschlag/eingabe'
import {
  anonymePatienten,
  anonymerName,
  bestandVon,
  istAnonymerPatient,
  leererStand,
  leseLokalenStand,
  loescheEintrag,
  neueAnonymeKennung,
  personenfall,
  quartalsbild,
  quartalsgrenzen,
  setzeZurueck,
  tagesbild,
  trageEin,
  vorschaubasis,
  zeitVon,
  type Arztbezug,
  type Grundlage,
  type LokalerStand,
  type Quartalsbild,
} from '../../kern/ziffernvorschlag/lokal'
import {
  AUFFAELLIGE_TAGE,
  EIGNUNGEN,
  EIGNUNG_TITEL,
  QUARTALSGRENZE,
  TAGESGRENZE,
  alsDauer,
  alsEuro,
  ampelVon,
  leseUebernahme,
  leseVorschlaege,
  ohneZiffernzeilen,
  quartalsminuten,
  vorschau,
  type Eignung,
  type Uebernahmeposten,
} from '../../kern/ziffernvorschlag/zeitprofil'
import { arztbezeichnung, versorgungsumfang } from '../../kern/kvabrechnung/arztnummer'
import { aerzteIm, grenzenFuer } from '../../kern/kvabrechnung/pruefzeiten'
import { quelle as aerztequelle } from './aerzte'
import type { Antwortstueck } from './bruecke'
import { h } from './dom'
import { kiFrei, l } from './lizenz'

/**
 * Die Zifferneingabe im Programm „Ziffernlotse".
 *
 * Dieselbe Rechnung wie in der Webanwendung (`zeitprofil.ts`, `abrechnung.ts`,
 * die Suche im hinterlegten EBM) — nur liegt der Stand nicht in einer
 * Datenbank, sondern in einer Datei im Datenordner dieses Rechners
 * (`lokal.ts`, `dienste.cjs`). Er bleibt beim Schließen und bei Updates.
 *
 * ── Was den Rechner verlässt ────────────────────────────────────────────────
 * Vom Eintragen, Suchen und Rechnen: nichts. Einzig die KI-Frage geht hinaus —
 * der Text, den jemand in das Fragefeld tippt, auf Knopfdruck, über die
 * Dienst von Ziffernlotse an die Claude-API. Das Gespräch wird nirgends
 * gespeichert, auch hier nicht: Es lebt, bis das Programm schließt.
 */

/** Eine Zeile der Auswahl, bevor sie eingetragen ist. */
interface Auswahlzeile {
  nr: number
  gop: string
  bezeichnung: string
  anzahl: number
  /** Altersklasse 1 bis 5 — nur bei der Versichertenpauschale. */
  klasse: string
  /** Für Ziffern außerhalb des EBM: Prüfzeit und Eignung von Hand. */
  minuten: string
  eignung: Eignung | ''
}

interface Gespraechsbeitrag {
  id: number
  rolle: 'nutzer' | 'assistent'
  /** Der Text, wie er kam — bei Antworten mit den Maschinenzeilen der Ziffern. */
  text: string
  sucht: string | null
  quellen: string[]
  zustand: 'laeuft' | 'fertig' | 'fehler'
  vollstaendig: boolean
  gruendlich: boolean
}

const heuteInBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const ERSATZSPEICHER = 'ziffernlotse.zifferneingabe'

const z = {
  stand: leererStand(),
  bereit: false,
  /** Was beim Laden auffiel — einmal sagen. */
  lademeldung: null as string | null,
  speicherfehler: null as string | null,
  quartal: quartalVonDatum(heuteInBerlin())!,
  tag: heuteInBerlin(),
  suchtext: '',
  auswahl: [] as Auswahlzeile[],
  naechste: 1,
  meldung: null as { gut: boolean; text: string } | null,
  kiOffen: false,
  frage: '',
  gespraech: [] as Gespraechsbeitrag[],
  laeuft: null as number | null,
  kiMeldung: null as string | null,
  zuruecksetzen: false,
  mitAbrechnung: false,
  /**
   * Der gewählte Patient: seine Nummer aus der CON-Datei oder eine anonyme
   * Kennung (`neu-3`). Pflicht zum Eintragen — `null`: noch keiner gewählt.
   */
  patient: null as string | null,
  patientensuche: '',
  /** LANR der Ärztin, für die eingetragen wird — die Prüfzeiten gelten je Arzt. `null`: keine Ärzte bekannt. */
  arzt: null as string | null,
}

let neuZeichnen: (fokus?: string) => void = () => {}

/** Das aktive CON-Paket, wie es die Ansicht zuletzt bekam. */
const quelle = { bestand: null as Gesamtbestand | null, paket: null as ConPaket | null, profil: STANDARDPROFIL as Profil }

/** Gezählt wird je Bestand und Quartal einmal — nicht bei jedem Tastendruck. */
const gezaehlt = new WeakMap<Gesamtbestand, Map<string, Tagesziffer[]>>()

/**
 * Die Zählwerte des aktiven CON-Pakets für ein Quartal — frisch aus den
 * Dateien, nichts davon wird gespeichert. `null`: Das Paket hat das Quartal
 * nicht.
 *
 * Stand der Zählwerte ist das Datum der Datei (bei der Ausgabe aus dem
 * Praxisprogramm entstanden), höchstens der Zeitpunkt des Hochladens: Was
 * danach von Hand eingetragen wird, kann nicht in der Datei stehen.
 */
function ausPaket(q: Quartal, lanr: string | null = z.arzt): Grundlage | null {
  const { bestand, paket } = quelle
  if (!bestand || !paket || !bestand.quartale.includes(q)) return null
  let jeQuartal = gezaehlt.get(bestand)
  if (!jeQuartal) gezaehlt.set(bestand, (jeQuartal = new Map()))
  const schluessel = `${q}|${lanr ?? ''}`
  let ziffern = jeQuartal.get(schluessel)
  if (!ziffern) {
    const { beginn, ende } = quartalsgrenzen(q)
    // Die Prüfzeiten gelten je Arzt: nur seine Leistungen zählen.
    const faelle = bestand.faelleIm(q)
    ziffern = zaehleLeistungen(lanr ? faelle.map((f) => ({ ...f, leistungen: f.leistungen.filter((l) => l.lanr === lanr) })) : faelle, beginn, ende)
    jeQuartal.set(schluessel, ziffern)
  }
  const hochgeladen = Date.parse(paket.hochgeladen)
  const datei = paket.dateien.find((d) => d.quartal === q)?.geaendert
  const stand = datei && Number.isFinite(datei) && datei > 0 && !(datei > hochgeladen) ? datei : hochgeladen
  return { art: 'paket', bezeichnung: paket.bezeichnung, stand: new Date(Number.isFinite(stand) ? stand : 0).toISOString(), ziffern }
}

/** „Müller, Anna" — oder die Nummer, wenn die Datei keinen Namen nennt; „Neuer Patient 3" bei anonym angelegten. */
function personenname(nummer: string): string {
  if (istAnonymerPatient(nummer)) return anonymerName(nummer)
  // Mit Geburtsdatum — sonst wären Gleichnamige nicht auseinanderzuhalten.
  return personentext(quelle.bestand?.namen.get(nummer)) || `Nr. ${nummer}`
}

/**
 * Die gewählte Person, wie die Auswahlprüfung sie zählt: ihre Leistungen aus
 * dem aktiven CON-Paket und die eigenen Einträge für sie, die noch nicht in der
 * Datei stehen können.
 */
function gewaehltePerson(): Person | null {
  return z.patient ? personFuer(z.patient) : null
}

/** Der letzte Leistungstag der Zählwerte — je Liste einmal gesucht (die Fällig-Liste fragt für jede Person). */
const letzteTage = new WeakMap<readonly Tagesziffer[], string | null>()
function letzterTag(ziffern: readonly Tagesziffer[]): string | null {
  if (!letzteTage.has(ziffern)) letzteTage.set(ziffern, ziffern.reduce<string | null>((max, x) => (max === null || x.tag > max ? x.tag : max), null))
  return letzteTage.get(ziffern) ?? null
}

/** Eine Person mit ihren Leistungen aus dem aktiven CON-Paket und den eigenen Einträgen — auch für die Fällig-Liste. */
export function personFuer(nummer: string): Person {
  return {
    bezeichnung: personenname(nummer),
    fall: (q) => {
      // Für die Person zählt die ganze Praxis — nicht nur der gewählte Arzt.
      const g = ausPaket(q, null)
      const abgedecktBis = g ? letzterTag(g.ziffern) : null
      return personenfall(z.stand, nummer, q, quelle.bestand?.fall(nummer, q), g ? { abgedecktBis, stand: g.stand } : null)
    },
  }
}

/** Für die Fällig-Liste: Das aktive Paket gilt, auch wenn die Zifferneingabe noch nicht offen war. */
export function verbindeQuelle(bestand: Gesamtbestand | null, paket: ConPaket | null, profil: Profil): void {
  quelle.bestand = paket ? bestand : null
  quelle.paket = paket
  quelle.profil = profil
}

/** Sind die gespeicherten Einträge geladen? */
export const ziffernBereit = (): boolean => z.bereit

/** Wie viele Einträge es gibt — ändert sich die Zahl, rechnet die Fällig-Liste neu. */
export const eintragszahl = (): number => z.stand.eintraege.length

/** Aus der Fällig-Liste: die Zifferneingabe für diesen Patienten und Tag vorbereiten. */
export function bereitePatientVor(nummer: string, tag: string): void {
  const heute = heuteInBerlin()
  waehleTag(tag <= heute ? tag : heute)
  z.patient = nummer
  z.patientensuche = ''
  z.meldung = null
}

export const heutigerTag = (): string => heuteInBerlin()

/** Wählt einen Tag — und das Quartal, in dem er liegt. */
function waehleTag(tag: string): void {
  z.tag = tag
  z.quartal = quartalVonDatum(tag) ?? z.quartal
  z.meldung = null
}

/**
 * Die Ärzte, für die eingetragen werden kann: zuerst die aus den
 * Einstellungen, dann Arztnummern, die nur in der aktiven Version stehen.
 * Setzt `z.arzt` auf einen davon.
 */
function aerzteliste(): string[] {
  const eingestellt = aerztequelle.aerzte().map((a) => a.lanr)
  const ausDatei = quelle.bestand ? aerzteIm(quelle.bestand, quelle.bestand.quartale).filter((nr) => !eingestellt.includes(nr)) : []
  const liste = [...eingestellt, ...ausDatei]
  if (!z.arzt || !liste.includes(z.arzt)) z.arzt = liste[0] ?? null
  return liste
}

const arztname = (lanr: string) => {
  const a = aerztequelle.aerzte().find((x) => x.lanr === lanr)
  return a ? a.name : arztbezeichnung([], lanr, quelle.bestand?.aerzte.get(lanr) ?? '')
}

/** Für wen das Profil gerechnet wird — mit seiner Quartalsgrenze nach Versorgungsauftrag. */
function arztbezug(): Arztbezug {
  if (!z.arzt) return {}
  return { lanr: z.arzt, quartalsgrenze: grenzenFuer(versorgungsumfang(aerztequelle.aerzte(), z.arzt) ?? 1).quartal }
}

/** Verschiebt einen `JJJJ-MM-TT`-Tag um ganze Tage. */
const verschobenerTag = (tag: string, tage: number) => new Date(Date.parse(tag) + tage * 86_400_000).toISOString().slice(0, 10)

// ── Laden und Speichern ──────────────────────────────────────────────────────

export async function ladeZiffern(zeichne: (fokus?: string) => void): Promise<void> {
  neuZeichnen = zeichne
  const bruecke = window.ziffernlotse
  try {
    if (bruecke) {
      const { daten, quelle } = await bruecke.ziffern.lade()
      z.stand = leseLokalenStand(daten)
      if (quelle === 'sicherung') z.lademeldung = 'Die gespeicherte Datei war nicht lesbar. Geladen ist die Sicherung — der Stand vor der letzten Änderung.'
      if (quelle === 'unlesbar') z.lademeldung = 'Die gespeicherte Datei der Zifferneingabe war nicht lesbar, und es gibt keine Sicherung. Die Zifferneingabe beginnt leer.'
      bruecke.ki.beiAusgabe(nimmAntwort)
    } else {
      z.stand = leseLokalenStand(JSON.parse(localStorage.getItem(ERSATZSPEICHER) ?? 'null'))
    }
  } catch {
    z.lademeldung = 'Die gespeicherten Einträge ließen sich nicht laden.'
  }
  z.bereit = true
  zeichne()
}

async function sichere(): Promise<void> {
  try {
    const bruecke = window.ziffernlotse
    if (bruecke) {
      const antwort = await bruecke.ziffern.speichere(z.stand)
      z.speicherfehler = antwort.ok ? null : (antwort.meldung ?? 'Der Stand ließ sich nicht speichern.')
    } else {
      localStorage.setItem(ERSATZSPEICHER, JSON.stringify(z.stand))
      z.speicherfehler = null
    }
  } catch {
    z.speicherfehler = 'Der Stand ließ sich nicht speichern.'
  }
  if (z.speicherfehler) neuZeichnen()
}

function aendereStand(neu: LokalerStand): void {
  z.stand = neu
  void sichere()
}

// ── Auswahl ──────────────────────────────────────────────────────────────────

const istAltersziffer = (gop: string) => (ALTERSZIFFERN as readonly string[]).includes(gop)
/** Die Ziffer, die eingetragen wird: die Versichertenpauschale mit ihrer Altersklasse. */
const zielziffer = (a: Auswahlzeile) => (istAltersziffer(a.gop) && a.klasse ? `${a.gop.slice(0, 4)}${a.klasse}` : a.gop)

/** Der fertige Posten — oder der Grund, warum die Zeile noch nicht eingetragen werden kann. */
function postenVon(a: Auswahlzeile): { posten: Uebernahmeposten } | { fehlt: string } {
  if (istAltersziffer(a.gop) && !a.klasse) return { fehlt: `Bei der ${a.gop} bitte das Alter wählen — ihre Prüfzeit hängt davon ab.` }
  const gop = zielziffer(a)
  const zeit = zeitVon(z.stand, gop)
  if (istEbmZiffer(gop)) {
    if (!zeit) return { fehlt: `Für die ${gop} ist im EBM ${EBM_STAND} keine Prüfzeit hinterlegt.` }
    return { posten: { gop, bezeichnung: zeit.bezeichnung, anzahl: a.anzahl, pruefzeitMinuten: zeit.pruefzeitMinuten, eignung: zeit.eignung } }
  }
  const minuten = Number(a.minuten)
  if (a.minuten.trim() === '' || !Number.isInteger(minuten) || minuten < 0 || minuten > 600) return { fehlt: `Bitte die Prüfzeit für ${gop} angeben (0 bis 600 Minuten).` }
  if (!a.eignung) return { fehlt: `Bitte für ${gop} angeben, in welches Profil die Zeit zählt.` }
  return { posten: { gop, bezeichnung: a.bezeichnung.trim().slice(0, 160), anzahl: a.anzahl, pruefzeitMinuten: minuten, eignung: a.eignung } }
}

/** Die Auswahl, wie die Prüfung sie sieht: Ziffer (mit Altersklasse, wenn gewählt) und Anzahl. */
const alsPosten = (auswahl: readonly Auswahlzeile[]) => auswahl.map((a) => ({ gop: zielziffer(a), anzahl: a.anzahl }))

/**
 * Lässt eine Änderung der Auswahl nur zu, wenn sie laut EBM und KVWL zulässig
 * ist (`auswahlpruefung.ts`). Sonst bleibt die Auswahl, wie sie war, und die
 * Meldung sagt, warum.
 */
function nurZulaessig(neu: Auswahlzeile[], betrifft: string): boolean {
  const person = gewaehltePerson()
  const urteil = pruefeAuswahl(alsPosten(neu), z.tag, person)
  // Was schon vorher gesperrt gewesen wäre (etwa nach einem Wechsel des EBM), hindert nicht am Aufräumen.
  const vorher = new Set(pruefeAuswahl(alsPosten(z.auswahl), z.tag, person).sperren.map((s) => s.text))
  const neueSperren = urteil.sperren.filter((s) => !vorher.has(s.text))
  if (neueSperren.length === 0) return true
  z.meldung = { gut: false, text: `${betrifft} nicht übernommen — ${neueSperren.map((s) => s.text).join(' ')}` }
  return false
}

/** Nimmt eine Ziffer in die Auswahl — sofern sie und die Kombination zulässig sind. `false`: verhindert. */
function fuegeHinzu(gop: string, bezeichnung = ''): boolean {
  const sauber = gop.toUpperCase()
  z.meldung = null
  const einzeln = pruefeZiffer(sauber)
  if (einzeln.sperre) {
    z.meldung = { gut: false, text: einzeln.sperre }
    return false
  }
  const schon = z.auswahl.find((a) => a.gop === sauber && !istAltersziffer(sauber))
  if (schon) {
    if (schon.anzahl >= 200 || !nurZulaessig(z.auswahl.map((a) => (a === schon ? { ...a, anzahl: a.anzahl + 1 } : a)), `Eine weitere ${sauber}`)) return false
    schon.anzahl++
    return true
  }
  const zeit = zeitVon(z.stand, sauber)
  const zeile: Auswahlzeile = {
    nr: z.naechste++,
    gop: sauber,
    bezeichnung: zeit?.bezeichnung || bezeichnung,
    anzahl: 1,
    klasse: '',
    minuten: zeit ? String(zeit.pruefzeitMinuten) : '',
    eignung: zeit?.eignung ?? '',
  }
  if (!nurZulaessig([...z.auswahl, zeile], `Die ${sauber} wurde`)) return false
  z.auswahl.push(zeile)
  return true
}

function trageAuswahlEin(): void {
  const heute = heuteInBerlin()
  if (!z.patient) {
    z.meldung = { gut: false, text: 'Nicht eingetragen — bitte zuerst den Patienten wählen oder „+ Neuer Patient“ anlegen.' }
    return neuZeichnen('patientensuche')
  }
  const posten: Uebernahmeposten[] = []
  for (const a of z.auswahl) {
    const p = postenVon(a)
    if ('fehlt' in p) {
      z.meldung = { gut: false, text: p.fehlt }
      return neuZeichnen()
    }
    posten.push(p.posten)
  }
  // Letzte Kontrolle: Der Tag kann sich seit der Auswahl geändert haben.
  const urteil = pruefeAuswahl(alsPosten(z.auswahl), z.tag, gewaehltePerson())
  if (urteil.sperren.length > 0) {
    z.meldung = { gut: false, text: `Nicht eingetragen — ${urteil.sperren.map((s) => s.text).join(' ')}` }
    return neuZeichnen()
  }
  const gelesen = leseUebernahme({ tag: z.tag, posten }, heute)
  if (!gelesen.ok) {
    z.meldung = { gut: false, text: gelesen.meldung }
    return neuZeichnen()
  }
  const fuer = z.patient ? ` — ${personenname(z.patient)}` : ''
  aendereStand(trageEin(z.stand, gelesen.tag, gelesen.posten, () => crypto.randomUUID(), new Date(), z.patient, z.arzt))
  z.quartal = quartalVonDatum(gelesen.tag) ?? z.quartal
  z.auswahl = []
  z.suchtext = ''
  // Der nächste Kontakt ist meist eine andere Person — die Wahl gilt für eine Eintragung.
  z.patient = null
  z.patientensuche = ''
  z.meldung = { gut: true, text: `${gelesen.posten.length === 1 ? '1 Ziffer' : `${gelesen.posten.length} Ziffern`} für ${datum(gelesen.tag, true)} eingetragen${fuer}.` }
  neuZeichnen('ziffernsuche')
}

// ── KI-Frage ─────────────────────────────────────────────────────────────────

const klartext = (b: Gespraechsbeitrag) => ohneZiffernzeilen(b.text).trim()

function nimmAntwort(id: number, stueck: Antwortstueck): void {
  const beitrag = z.gespraech.find((b) => b.id === id && b.rolle === 'assistent')
  if (!beitrag) return
  if (stueck.art === 'text' && stueck.text) {
    beitrag.text += stueck.text
    beitrag.sucht = null
  } else if (stueck.art === 'suche') {
    beitrag.sucht = stueck.anfrage ?? ''
  } else if (stueck.art === 'quellen') {
    for (const q of stueck.quellen ?? []) if (!beitrag.quellen.includes(q.titel)) beitrag.quellen.push(q.titel)
  } else if (stueck.art === 'ende') {
    beitrag.zustand = 'fertig'
    beitrag.vollstaendig = stueck.vollstaendig !== false
    beitrag.sucht = null
  } else if (stueck.art === 'fehler') {
    beitrag.zustand = 'fehler'
    beitrag.sucht = null
    z.kiMeldung = stueck.meldung ?? 'Die Antwort ist ausgeblieben.'
    // Ein abgewiesener Code gilt nicht mehr — dann wieder das Feld zum Eintragen zeigen.
  }
  if (beitrag.zustand !== 'laeuft') {
    if (z.laeuft === id) z.laeuft = null
    return neuZeichnen()
  }
  // Während die Antwort läuft, nur das Gespräch erneuern — das Fragefeld behält Fokus und Inhalt.
  const alt = document.getElementById('ki-gespraech')
  if (alt) {
    alt.replaceWith(gespraechsliste())
    rolleAnsEnde()
  } else neuZeichnen()
}

function rolleAnsEnde(): void {
  document.getElementById('ki-gespraech')?.lastElementChild?.scrollIntoView({ block: 'nearest' })
}

function stelleFrage(text: string, gruendlich: boolean, bisher: Gespraechsbeitrag[]): void {
  const bruecke = window.ziffernlotse
  if (!bruecke || z.laeuft !== null) return
  const pruefung = pruefeEingabe(text)
  if (!pruefung.ok) {
    z.kiMeldung = pruefung.meldung
    return neuZeichnen('ki-frage')
  }
  z.kiMeldung = null
  const id = Date.now()
  const verlauf = [...bisher.filter((b) => b.zustand === 'fertig' && klartext(b) !== '').map((b) => ({ rolle: b.rolle, text: b.rolle === 'assistent' ? klartext(b) : b.text })), { rolle: 'nutzer' as const, text: text.trim() }]
  const leer = { sucht: null, quellen: [], vollstaendig: true, gruendlich }
  z.gespraech = [...bisher, { id, rolle: 'nutzer', text: text.trim(), zustand: 'fertig', ...leer }, { id, rolle: 'assistent', text: '', zustand: 'laeuft', ...leer }]
  z.laeuft = id
  z.frage = ''
  neuZeichnen('ki-frage')
  rolleAnsEnde()
  void bruecke.ki.frage(id, verlauf, gruendlich).catch(() => nimmAntwort(id, { art: 'fehler', meldung: 'Die Frage ließ sich nicht stellen.' }))
}

// ── Zeichnen ─────────────────────────────────────────────────────────────────

const datum = (tag: string, lang = false) =>
  new Date(`${tag}T00:00:00Z`).toLocaleDateString('de-DE', { timeZone: 'UTC', weekday: lang ? 'long' : 'short', day: '2-digit', month: '2-digit', ...(lang ? { year: 'numeric' } : {}) })

function balken(wert: number, grenze: number): HTMLElement {
  const fuellung = h('span', { class: ampelVon(wert, grenze) })
  // Über die Stil-Schnittstelle gesetzt, nicht als Attribut — das erlaubt die Inhaltsrichtlinie der Seite.
  fuellung.style.width = `${Math.min(100, grenze > 0 ? (wert / grenze) * 100 : 0)}%`
  return h('span', { class: 'balken', 'aria-hidden': 'true' }, fuellung)
}

function preisText(gop: string, anzahl: number): string {
  const cent = ebmPreisCent(gop)
  if (cent === null) return ''
  return anzahl > 1 ? ` · ${anzahl} × ${alsEuro(cent)} = ${alsEuro(cent * anzahl)}` : ` · ${alsEuro(cent)}`
}

function suchtreffer(): HTMLElement | null {
  const text = z.suchtext.trim()
  if (text.length < 3) return null
  const treffer = sucheEbm([text.slice(0, 120)], 8)
  const direkt = /^\d{5}[A-Za-z]?$/.test(text) ? text.toUpperCase() : null
  const liste = h('ul', { class: 'treffer', 'aria-label': 'Suchergebnisse' })
  for (const l of treffer) {
    const zeit = l.zeit
    const cent = ebmPreisCent(l.gop) ?? l.preisCent ?? null
    // Was die Praxis nicht abrechnen darf, steht in der Liste — ausgegraut und mit dem Grund.
    const sperre = pruefeZiffer(l.gop).sperre
    if (sperre) {
      liste.append(h('li', { class: 'gesperrt' }, h('span', { class: 'ziffer neutral' }, l.gop), h('span', { class: 'was' }, h('b', {}, l.titel), h('span', {}, sperre))))
      continue
    }
    liste.append(
      h(
        'li',
        {},
        h(
          'button',
          {
            class: 'trefferknopf',
            click: () => {
              fuegeHinzu(l.gop, l.titel)
              neuZeichnen('ziffernsuche')
            },
          },
          h('span', { class: 'ziffer neutral' }, l.gop),
          h('span', { class: 'was' }, h('b', {}, l.titel), h('span', {}, [zeit ? `${zeit.pruefzeitMinuten} Min. · ${EIGNUNG_TITEL[zeit.eignung]}` : istAltersziffer(l.gop) ? 'Prüfzeit nach Alter' : 'ohne Prüfzeit', cent !== null ? alsEuro(cent) : null, l.regional ? (region(l.region ?? '')?.kurz ?? null) : null].filter(Boolean).join(' · '))),
          h('span', { class: 'plus', 'aria-hidden': 'true' }, '+')
        )
      )
    )
  }
  // Eine eingetippte Ziffer, die die Suche nicht kennt: Für den EBM gibt es sie dann nicht — das sagt die
  // Meldung beim Übernehmen. Nur eine regionale Nummer (8…, 9…) lässt sich von Hand eintragen.
  const einwand = direkt && !treffer.some((l) => l.gop === direkt) ? pruefeZiffer(direkt) : null
  if (einwand?.sperre && liste.childElementCount === 0) return h('p', { class: 'fehler' }, einwand.sperre)
  if (direkt && einwand && !einwand.sperre) {
    liste.append(
      h(
        'li',
        {},
        h(
          'button',
          {
            class: 'trefferknopf',
            click: () => {
              fuegeHinzu(direkt)
              neuZeichnen('ziffernsuche')
            },
          },
          h('span', { class: 'ziffer neutral' }, direkt),
          h('span', { class: 'was' }, h('b', {}, `Regionale Nummer, nicht im hinterlegten Verzeichnis der ${region(aktiveRegion())?.kurz ?? 'KV'}`), h('span', {}, 'Eintragen — Prüfzeit und Profil dann von Hand')),
          h('span', { class: 'plus', 'aria-hidden': 'true' }, '+')
        )
      )
    )
  }
  if (liste.childElementCount === 0) return h('p', { class: 'fuss oben' }, 'Nichts gefunden. Anderes Stichwort versuchen — oder unten die KI fragen.')
  return liste
}

function auswahlliste(): HTMLElement | null {
  if (z.auswahl.length === 0) return null
  const liste = h('ul', { class: 'auswahl', 'aria-label': 'Ausgewählte Ziffern' })
  for (const a of z.auswahl) {
    const gop = zielziffer(a)
    const fest = istEbmZiffer(gop)
    const zeit = zeitVon(z.stand, gop)
    const aendere = (teil: Partial<Auswahlzeile>, fokus?: string) => {
      Object.assign(a, teil)
      z.meldung = null
      neuZeichnen(fokus)
    }
    const zeile = h(
      'li',
      {},
      h('span', { class: 'ziffer neutral' }, gop),
      h(
        'span',
        { class: 'was' },
        h('b', {}, zeit?.bezeichnung || a.bezeichnung || (fest ? 'Versichertenpauschale' : 'Ziffer außerhalb des EBM')),
        fest && zeit ? h('span', {}, `${zeit.pruefzeitMinuten} Min. · ${EIGNUNG_TITEL[zeit.eignung]}${preisText(gop, a.anzahl)}`) : null
      ),
      h(
        'span',
        { class: 'zaehler' },
        h('button', { class: 'knopf klein', 'aria-label': `${gop}: eine weniger`, disabled: a.anzahl <= 1, click: () => aendere({ anzahl: a.anzahl - 1 }) }, '−'),
        h('b', { 'aria-label': 'Anzahl' }, `${a.anzahl}`),
        h(
          'button',
          {
            class: 'knopf klein',
            'aria-label': `${gop}: eine mehr`,
            disabled: a.anzahl >= 200,
            click: () => {
              z.meldung = null
              if (nurZulaessig(z.auswahl.map((x) => (x === a ? { ...x, anzahl: x.anzahl + 1 } : x)), `Eine weitere ${gop}`)) a.anzahl++
              neuZeichnen()
            },
          },
          '+'
        )
      ),
      h(
        'button',
        {
          class: 'knopf klein',
          'aria-label': `${gop} aus der Auswahl nehmen`,
          click: () => {
            z.auswahl = z.auswahl.filter((x) => x !== a)
            z.meldung = null
            neuZeichnen('ziffernsuche')
          },
        },
        '✕'
      )
    )
    if (istAltersziffer(a.gop)) {
      const wahl = h('select', { 'aria-label': `Alter für ${a.gop}`, change: (e) => aendere({ klasse: (e.target as HTMLSelectElement).value }) }, h('option', { value: '' }, 'Alter wählen …'))
      ALTERSKLASSEN.forEach((titel, i) => wahl.append(h('option', { value: String(i + 1), selected: a.klasse === String(i + 1) }, titel)))
      zeile.append(h('span', { class: 'zusatz' }, wahl))
    } else if (!fest) {
      const eignung = h('select', { 'aria-label': `Profil für ${gop}`, change: (e) => aendere({ eignung: (e.target as HTMLSelectElement).value as Eignung | '' }) }, h('option', { value: '' }, 'Zählt in … wählen'))
      for (const e of EIGNUNGEN) eignung.append(h('option', { value: e, selected: a.eignung === e }, EIGNUNG_TITEL[e]))
      zeile.append(
        h(
          'span',
          { class: 'zusatz' },
          h('label', {}, 'Prüfzeit ', h('input', { type: 'number', min: 0, max: 600, step: 1, inputmode: 'numeric', class: 'minuten', value: a.minuten, 'aria-label': `Prüfzeit für ${gop} in Minuten`, input: (e) => (a.minuten = (e.target as HTMLInputElement).value), change: () => neuZeichnen() }), ' Min.'),
          eignung,
          h('span', { class: 'fuss' }, 'Nicht im EBM — die Praxis hinterlegt die Zeit einmal; beim nächsten Mal ist sie vorbelegt.')
        )
      )
    }
    liste.append(zeile)
  }
  return liste
}

/** Wählt einen Patienten für die nächste Eintragung. */
function waehlePatient(nummer: string): void {
  z.patient = nummer
  z.patientensuche = ''
  z.meldung = null
  neuZeichnen('ziffernsuche')
}

/** Ein Treffer der Patientensuche: Kennung, Name, Zusatz. */
function patiententreffer(nummer: string, name: string, zusatz: string, gleichnamig = false): HTMLElement {
  return h(
    'li',
    {},
    h(
      'button',
      { class: `trefferknopf${gleichnamig ? ' gleichnamig' : ''}`, click: () => waehlePatient(nummer) },
      h('span', { class: 'ziffer neutral' }, istAnonymerPatient(nummer) ? 'neu' : nummer),
      h('span', { class: 'was' }, h('b', {}, name), h('span', {}, zusatz)),
      h('span', { class: 'plus', 'aria-hidden': 'true' }, '+')
    )
  )
}

/**
 * Die Wahl des Patienten — Pflicht vor dem Eintragen: aus dem aktiven
 * CON-Paket, oder als „Neuer Patient" anonym angelegt (nur eine laufende
 * Kennung, kein Name, keine Daten).
 */
function patientenzeile(): HTMLElement {
  const zeile = h('div', { class: 'leiste' }, h('span', { class: 'beschriftung' }, 'Patient'))
  if (z.patient) {
    const nummer = z.patient
    const name = personenname(nummer)
    zeile.append(h('b', {}, name))
    if (istAnonymerPatient(nummer)) zeile.append(h('span', { class: 'fuss' }, 'anonym — nur auf diesem Rechner'))
    else if (!name.startsWith('Nr. ')) zeile.append(h('span', { class: 'fuss' }, `Nr. ${nummer}`))
    zeile.append(
      h(
        'button',
        {
          class: 'knopf klein',
          'aria-label': 'Anderen Patienten wählen',
          click: () => {
            z.patient = null
            z.patientensuche = ''
            z.meldung = null
            neuZeichnen('patientensuche')
          },
        },
        '✕ anderen wählen'
      )
    )
    return zeile
  }
  const bestand = quelle.bestand
  const quartal = quartalVonDatum(z.tag)
  zeile.append(
    h('input', {
      id: 'patientensuche',
      type: 'search',
      placeholder: bestand ? 'Name, Geburtsdatum oder Patientennummer aus der CON-Datei' : 'Neuer Patient 1, 2 …',
      'aria-label': 'Patient suchen',
      autocomplete: 'off',
      value: z.patientensuche,
      input: (e) => {
        z.patientensuche = (e.target as HTMLInputElement).value
        neuZeichnen('patientensuche')
      },
    }),
    h(
      'button',
      {
        class: 'knopf klein',
        title: 'Für jemanden, der noch in keiner CON-Datei steht — ohne Name und ohne weitere Angaben.',
        click: () => waehlePatient(neueAnonymeKennung(z.stand)),
      },
      '+ Neuer Patient'
    )
  )

  const gesucht = z.patientensuche.trim().toLowerCase()
  const anonyme = anonymePatienten(z.stand, quartal)
  // Ohne Suche: die zuletzt neu angelegten — für den nächsten Kontakt derselben Person.
  const anonymeTreffer = gesucht ? anonyme.filter((k) => anonymerName(k).toLowerCase().includes(gesucht) || k.slice(4) === gesucht) : anonyme.slice(0, 3)
  const treffer = bestand ? findePersonen(bestand, z.patientensuche, quartal) : []

  const teile: HTMLElement[] = [zeile]
  if (!bestand) teile.push(h('p', { class: 'fuss oben' }, 'Keine CON-Datei aktiv (Reiter Dateiupload) — Patienten lassen sich nur als „Neuer Patient“ anlegen.'))
  if (treffer.length === 0 && anonymeTreffer.length === 0) {
    if (gesucht.length >= 2) teile.push(h('p', { class: 'fuss oben' }, bestand ? 'Niemand in der aktiven CON-Datei gefunden — sonst „+ Neuer Patient“.' : 'Niemand gefunden — sonst „+ Neuer Patient“.'))
    return teile.length === 1 ? zeile : h('div', {}, ...teile)
  }
  const liste = h('ul', { class: 'treffer', 'aria-label': 'Gefundene Patienten' })
  for (const t of treffer) {
    const geburt = t.geburtsdatum ? `geb. ${geburtstext(t.geburtsdatum)}` : 'ohne Geburtsdatum in der Datei'
    const schein = t.imQuartal ? `Schein im Quartal ${quartalAlsText(quartal!)}` : 'kein Schein in diesem Quartal'
    const gleich = t.gleichnamige > 0 ? `gleicher Name wie ${t.gleichnamige === 1 ? 'eine weitere Person' : `${t.gleichnamige} weitere`} — bitte am Geburtsdatum unterscheiden` : ''
    liste.append(patiententreffer(t.nummer, t.name ? `${t.name} · ${geburt}` : 'ohne Namen in der Datei', [schein, gleich].filter(Boolean).join(' · '), t.gleichnamige > 0))
  }
  for (const k of anonymeTreffer) liste.append(patiententreffer(k, anonymerName(k), 'anonym angelegt, schon Einträge in diesem Quartal'))
  teile.push(liste)
  return h('div', {}, ...teile)
}

/**
 * Vorschläge zum gewählten Patienten: was aus seiner Vorgeschichte im aktiven
 * CON-Paket heute zusätzlich in Frage kommt — Impfungen, Vorsorge,
 * Pauschalen (`patientenvorschlag.ts`, dieselben Regeln wie die Prüfung).
 * Ein Klick nimmt die Ziffer in die Auswahl; die Auswahlprüfung gilt wie sonst.
 */
function vorschlagsliste(): HTMLElement | null {
  const nummer = z.patient
  const person = gewaehltePerson()
  if (!nummer || !person) return null
  const ergebnis = vorschlaegeFuerPatient(nummer, person, quelle.bestand, alsPosten(z.auswahl), z.tag, quelle.profil)
  const kopf = h('h3', { class: 'vorschlagstitel' }, 'Vorschläge aus der Vorgeschichte')
  if (ergebnis.ohneDaten) {
    const warum = istAnonymerPatient(nummer) ? 'Für einen neu angelegten Patienten' : 'Ohne Geburtsdatum in der CON-Datei'
    return h('div', { class: 'vorschlaege' }, kopf, h('p', { class: 'fuss' }, `${warum} gibt es keine Vorschläge — Alter und frühere Quartale sind nicht bekannt.`))
  }
  const quellen = ergebnis.seit ? `Grundlage: Quartale ${quartalAlsText(ergebnis.seit)} bis ${quartalAlsText(quartalVonDatum(z.tag)!)} der aktiven CON-Datei und Ihre Einträge.` : 'Grundlage: nur das laufende Quartal — frühere Quartale sind nicht geladen.'
  const fuss = h('p', { class: 'fuss' }, `${quellen} Was andernorts erbracht wurde (Impfzentrum, Facharzt), steht nicht darin: Vorschläge sind Hinweise, keine Feststellung — die Akte entscheidet.`)
  if (ergebnis.vorschlaege.length === 0) return h('div', { class: 'vorschlaege' }, kopf, h('p', { class: 'fuss' }, 'Nichts Zusätzliches gefunden.'), fuss)
  const liste = h('ul', { class: 'treffer', 'aria-label': 'Vorschläge für den Patienten' })
  for (const v of ergebnis.vorschlaege) {
    liste.append(
      h(
        'li',
        {},
        h(
          'button',
          {
            class: 'trefferknopf',
            title: v.fundstelle,
            click: () => {
              fuegeHinzu(v.gop)
              neuZeichnen('ziffernsuche')
            },
          },
          h('span', { class: 'ziffer neutral' }, v.gop),
          h('span', { class: 'was vorschlag' }, h('b', {}, `${GRUPPENTITEL[v.gruppe]} · ${v.titel}`), h('span', {}, v.text)),
          h('span', { class: 'plus', 'aria-hidden': 'true' }, '+')
        )
      )
    )
  }
  return h('div', { class: 'vorschlaege' }, kopf, liste, fuss)
}

/** Für welchen Arzt eingetragen wird — nur zu sehen, wenn es mehr als einen gibt. */
function arztzeile(): HTMLElement | null {
  const liste = aerzteliste()
  if (liste.length < 2) return null
  return h(
    'div',
    { class: 'leiste' },
    h('label', { class: 'beschriftung', for: 'ziffern-arzt' }, 'Arzt'),
    h(
      'select',
      {
        id: 'ziffern-arzt',
        change: (e) => {
          z.arzt = (e.target as HTMLSelectElement).value
          z.meldung = null
          neuZeichnen('ziffern-arzt')
        },
      },
      ...liste.map((nr) => h('option', { value: nr, selected: nr === z.arzt }, arztname(nr).includes(nr) ? arztname(nr) : `${arztname(nr)} (LANR ${nr})`))
    )
  )
}

function eintragskarte(heute: string): HTMLElement {
  const suche = h('input', {
    id: 'ziffernsuche',
    type: 'search',
    placeholder: 'Ziffer oder Stichwort — z. B. 03230 oder „Gespräch“',
    'aria-label': 'Ziffer oder Stichwort suchen',
    autocomplete: 'off',
    value: z.suchtext,
    input: (e) => {
      z.suchtext = (e.target as HTMLInputElement).value
      neuZeichnen('ziffernsuche')
    },
    keydown: (e) => {
      if ((e as KeyboardEvent).key !== 'Enter') return
      const text = z.suchtext.trim()
      // Eine eingetippte Ziffer kommt mit der Eingabetaste gleich in die Auswahl.
      if (/^\d{5}[A-Za-z]?$/.test(text)) {
        const treffer = sucheEbm([text], 1)[0]
        fuegeHinzu(text, treffer?.gop === text.toUpperCase() ? treffer.titel : '')
        z.suchtext = ''
        neuZeichnen('ziffernsuche')
      }
    },
  })

  const tagfeld = h('input', {
    type: 'date',
    'aria-label': 'Behandlungstag',
    value: z.tag,
    max: heute,
    change: (e) => {
      const wert = (e.target as HTMLInputElement).value
      if (wert && wert <= heute) waehleTag(wert)
      neuZeichnen()
    },
  })
  const gestern = verschobenerTag(heute, -1)
  const tagknopf = (tag: string, titel: string) =>
    h(
      'button',
      {
        class: 'knopf klein',
        'aria-pressed': String(z.tag === tag),
        click: () => {
          waehleTag(tag)
          neuZeichnen()
        },
      },
      titel
    )
  const schritt = (tage: number, titel: string, zeichen: string) =>
    h(
      'button',
      {
        class: 'knopf klein',
        'aria-label': titel,
        title: titel,
        disabled: tage > 0 && z.tag >= heute,
        click: () => {
          waehleTag(verschobenerTag(z.tag, tage))
          neuZeichnen()
        },
      },
      zeichen
    )

  const karte = h(
    'section',
    { class: 'karte eintragen' },
    h('h2', {}, 'Ziffern eintragen'),
    h(
      'p',
      {
        class: 'hinweis',
        title: `Eine Auswahl ist ein Kontakt: Übernommen wird nur, was EBM ${EBM_STAND} und ${region(aktiveRegion())?.kurz ?? 'KV'} zusammen zulassen. Die Eingabe zählt, wie oft Ziffern mit Höchstzahl beim Patienten im Quartal schon stehen, und schlägt aus seinen letzten Quartalen vor, was zusätzlich in Frage kommt.`,
      },
      'Arzt, Tag, Patient und Ziffer wählen — übernommen wird nur, was EBM und KV zusammen zulassen.'
    ),
    arztzeile(),
    h('div', { class: 'leiste' }, h('span', { class: 'beschriftung' }, 'Tag'), schritt(-1, 'Vortag', '‹'), tagfeld, schritt(1, 'Folgetag', '›'), tagknopf(heute, 'Heute'), tagknopf(gestern, 'Gestern')),
    patientenzeile(),
    h('div', { class: 'leiste' }, suche),
    suchtreffer(),
    auswahlliste(),
    vorschlagsliste()
  )

  // Vorschau: Was bewirkt die Auswahl, bevor sie eingetragen ist?
  const fertige = z.auswahl.map(postenVon).flatMap((p) => ('posten' in p ? [p.posten] : []))
  const tagesquartal = quartalVonDatum(z.tag)
  const bezug = arztbezug()
  const basis = vorschaubasis(z.stand, z.tag, heute, tagesquartal ? ausPaket(tagesquartal) : null, bezug)
  if (basis && fertige.length > 0) {
    if (basis.abgedecktBis && z.tag <= basis.abgedecktBis) {
      karte.append(h('p', { class: 'hinweis ohne' }, `Die CON-Datei deckt den ${datum(z.tag, true)} schon ab. Was Sie jetzt eintragen, kommt zu ihren Leistungen hinzu — bitte nur, was dort noch fehlt.`))
    }
    const v = vorschau(basis, fertige)
    karte.append(h('p', { class: 'vorschau' }, `Danach${z.arzt ? ` für ${arztname(z.arzt)}` : ''}: Tag ${alsDauer(v.tagMinuten)} von 12 Std. · Quartal ${alsDauer(v.quartal)} von ${alsDauer(bezug.quartalsgrenze ?? QUARTALSGRENZE)}`))
    for (const w of v.warnungen) karte.append(h('p', { class: w.stufe === 'ueber' ? 'fehler' : 'warnung' }, w.text))
  }
  for (const hinweis of pruefeAuswahl(alsPosten(z.auswahl), z.tag).hinweise) karte.append(h('p', { class: 'warnung' }, hinweis.text))
  // Mit Person: wie oft die Ziffern mit Höchstzahl bei ihr schon stehen.
  const person = gewaehltePerson()
  if (person && tagesquartal) {
    for (const zaehlung of zaehleBeiPerson(alsPosten(z.auswahl), z.tag, tagesquartal, person)) {
      if (zaehlung.bisher.length === 0) continue
      karte.append(h('p', { class: zaehlung.danach > zaehlung.grenze.hoechstens ? 'fehler' : 'warnung' }, zaehlung.text))
    }
  }
  if (z.auswahl.length > 0 && !z.patient) karte.append(h('p', { class: 'warnung' }, 'Zum Eintragen fehlt noch der Patient — oben aus der CON-Datei wählen oder „+ Neuer Patient“ anlegen.'))
  if (z.meldung) karte.append(h('p', { class: z.meldung.gut ? 'erfolg' : 'fehler', role: z.meldung.gut ? 'status' : 'alert' }, z.meldung.text))
  if (z.speicherfehler) karte.append(h('p', { class: 'fehler', role: 'alert' }, `${z.speicherfehler} Die Einträge gelten nur, bis das Programm schließt.`))

  karte.append(
    h(
      'div',
      { class: 'leiste unten' },
      h('button', { class: 'knopf haupt gross', disabled: z.auswahl.length === 0 || !z.patient, click: trageAuswahlEin }, z.auswahl.length > 1 ? `${z.auswahl.length} Ziffern eintragen` : 'Eintragen'),
      h(
        'button',
        {
          class: 'knopf',
          'aria-expanded': String(z.kiOffen),
          click: () => {
            z.kiOffen = !z.kiOffen
            neuZeichnen(z.kiOffen && kiFrei() ? 'ki-frage' : undefined)
          },
        },
        z.kiOffen ? 'KI-Frage schließen' : '✨ KI fragen'
      ),
      h('span', { class: 'fuss' }, 'Unklar, welche Ziffer passt? Die KI schlägt aus dem EBM vor.')
    )
  )
  return karte
}

/** Fett gesetzte Stellen (`**…**`) — mehr Auszeichnung schreibt die KI nicht. */
function absatz(text: string): HTMLElement {
  const p = h('p', {})
  for (const stueck of text.split(/(\*\*[^*]+\*\*)/g)) {
    if (stueck.startsWith('**') && stueck.endsWith('**') && stueck.length > 4) p.append(h('strong', {}, stueck.slice(2, -2)))
    else if (stueck) p.append(stueck)
  }
  return p
}

function gespraechsliste(): HTMLElement {
  const liste = h('div', { id: 'ki-gespraech', class: 'gespraech', 'aria-live': 'polite' })
  for (const b of z.gespraech) {
    if (b.rolle === 'nutzer') {
      liste.append(h('div', { class: 'beitrag frage' }, h('p', {}, b.text)))
      continue
    }
    const kasten = h('div', { class: 'beitrag antwort' })
    const text = klartext(b)
    for (const block of text.split(/\n{2,}/)) {
      const zeilen = block.split('\n').filter((x) => x.trim() !== '')
      if (zeilen.length === 0) continue
      if (zeilen.every((x) => /^\s*[-•*]\s+/.test(x))) kasten.append(h('ul', {}, ...zeilen.map((x) => h('li', {}, ...absatz(x.replace(/^\s*[-•*]\s+/, '')).childNodes))))
      else for (const x of zeilen) kasten.append(absatz(x.replace(/^#+\s*/, '')))
    }
    if (b.zustand === 'laeuft') kasten.append(h('p', { class: 'fuss' }, b.sucht !== null ? `Schlägt im EBM nach${b.sucht ? `: ${b.sucht}` : ''} …` : text === '' ? 'Denkt nach …' : 'Schreibt …'))
    if (b.zustand === 'fehler' && text === '') kasten.append(h('p', { class: 'fuss' }, 'Keine Antwort.'))
    if (b.zustand === 'fertig') {
      if (!b.vollstaendig) kasten.append(h('p', { class: 'fuss' }, 'Die Antwort wurde vorzeitig beendet.'))
      const vorschlaege = leseVorschlaege(b.text)
      if (vorschlaege.length > 0) {
        kasten.append(
          h(
            'div',
            { class: 'vorschlaege' },
            h('span', { class: 'beschriftung' }, 'In die Auswahl:'),
            ...vorschlaege.map((v) =>
              h(
                'button',
                {
                  class: 'knopf klein',
                  title: v.bezeichnung,
                  click: () => {
                    fuegeHinzu(v.gop, v.bezeichnung)
                    neuZeichnen()
                  },
                },
                `+ ${v.gop}`
              )
            )
          )
        )
      }
      if (b.quellen.length > 0) kasten.append(h('p', { class: 'fuss' }, `Nachgeschlagen: ${b.quellen.slice(0, 6).join(' · ')}`))
      if (b.gruendlich) kasten.append(h('p', { class: 'fuss' }, 'Gründlich geprüft.'))
    }
    liste.append(kasten)
  }
  return liste
}

function kikarte(): HTMLElement | null {
  if (!z.kiOffen) return null
  const karte = h('section', { class: 'karte ki' }, h('h2', {}, 'KI fragen'))
  if (!window.ziffernlotse) {
    karte.append(h('p', { class: 'hinweis ohne' }, 'Die KI-Frage steht in dieser Umgebung nicht zur Verfügung.'))
    return karte
  }

  if (!kiFrei()) {
    const stand = l.stand
    karte.append(
      h(
        'p',
        { class: 'hinweis ohne' },
        stand?.ki && !stand.dienst
          ? 'Ihre Lizenz enthält die KI-Frage, in dieser Fassung des Programms ist aber kein Dienst dafür eingerichtet.'
          : 'Die KI-Frage gehört zum Tarif Pro: Sie beschreiben einen Fall in eigenen Worten und bekommen Ziffernvorschläge mit Fundstelle im EBM. Die Zifferneingabe arbeitet auch ohne sie. Eine Lizenz im Tarif Pro tragen Sie unter Einstellungen → Lizenz ein.'
      )
    )
    return karte
  }

  karte.append(
    h(
      'div',
      { class: 'sicher eng' },
      h('span', { 'aria-hidden': 'true' }, '↗'),
      h('div', {}, h('strong', {}, 'Diese Frage verlässt den Rechner'), 'Ihr Text geht über den Dienst von Ziffernlotse an die Claude-API von Anthropic — nur er, nichts aus einer Probeabrechnung. Bitte ohne Namen, Geburtsdatum und Nummern beschreiben, zum Beispiel: „Patientin, 54 Jahre, Erstgespräch 20 Minuten wegen Rückenschmerzen“. Gespeichert wird das Gespräch nirgends.')
    )
  )
  if (z.gespraech.length > 0) karte.append(gespraechsliste())

  const laeuft = z.laeuft !== null
  const feld = h('textarea', {
    id: 'ki-frage',
    rows: 3,
    maxlength: MAX_ZEICHEN,
    placeholder: z.gespraech.length > 0 ? 'Nachfrage …' : 'Was wurde gemacht? Leistung, Alter, Anlass, Dauer …',
    'aria-label': 'Frage an die KI',
    input: (e) => (z.frage = (e.target as HTMLTextAreaElement).value),
    keydown: (e) => {
      const t = e as KeyboardEvent
      // Eingabetaste schickt ab; mit Umschalt gibt es eine neue Zeile.
      if (t.key === 'Enter' && !t.shiftKey) {
        e.preventDefault()
        stelleFrage(z.frage, false, z.gespraech)
      }
    },
  })
  feld.value = z.frage
  karte.append(feld)
  if (z.kiMeldung) karte.append(h('p', { class: 'fehler', role: 'alert' }, z.kiMeldung))

  const letzte = z.gespraech.at(-1)
  const letzteFrage = z.gespraech.at(-2)
  karte.append(
    h(
      'div',
      { class: 'leiste unten' },
      laeuft
        ? h('button', { class: 'knopf', click: () => void window.ziffernlotse?.ki.abbrich(z.laeuft!) }, 'Abbrechen')
        : h('button', { class: 'knopf haupt', click: () => stelleFrage(z.frage, false, z.gespraech) }, 'Fragen'),
      !laeuft && letzte?.rolle === 'assistent' && letzte.zustand === 'fertig' && !letzte.gruendlich && letzteFrage
        ? h('button', { class: 'knopf', title: 'Dieselbe Frage noch einmal mit dem größeren Modell', click: () => stelleFrage(letzteFrage.text, true, z.gespraech.slice(0, -2)) }, 'Gründlicher prüfen')
        : null,
      !laeuft && z.gespraech.length > 0
        ? h(
            'button',
            {
              class: 'knopf',
              click: () => {
                z.gespraech = []
                z.kiMeldung = null
                neuZeichnen('ki-frage')
              },
            },
            'Neues Gespräch'
          )
        : null,
    )
  )
  return karte
}

/** Die Leistungen eines Tages: aus der CON-Datei und von Hand, die eigenen mit Knopf zum Löschen. */
function postenliste(posten: Quartalsbild['verbund']['posten']): HTMLElement {
  const liste = h('ul', { class: 'tagesziffern' })
  const sortiert = [...posten].sort((a, b) => (a.herkunft === b.herkunft ? 0 : a.herkunft === 'abrechnung' ? -1 : 1) || quartalsminuten(b) - quartalsminuten(a) || a.gop.localeCompare(b.gop))
  for (const p of sortiert) {
    liste.append(
      h(
        'li',
        {},
        h('span', { class: 'ziffer neutral' }, p.gop),
        h('span', { class: 'was' }, h('b', {}, `${p.anzahl > 1 ? `${p.anzahl} × ` : ''}${p.bezeichnung || 'Ziffer außerhalb des EBM'}`), h('span', {}, `${p.anzahl > 1 ? `${p.anzahl} × ` : ''}${p.pruefzeitMinuten} Min. · ${EIGNUNG_TITEL[p.eignung]}${preisText(p.gop, p.anzahl)}`)),
        p.id
          ? h(
              'button',
              {
                class: 'knopf klein',
                'aria-label': `${p.gop} am ${datum(p.tag)} löschen`,
                click: () => {
                  aendereStand(loescheEintrag(z.stand, p.id!))
                  z.meldung = null
                  neuZeichnen()
                },
              },
              'Löschen'
            )
          : h('span', { class: 'fuss' }, 'CON-Datei')
      )
    )
  }
  return liste
}

/** Eine Kachel wie im Reiter „Prüfzeiten GKV“ — mit Balken bis zur Grenze. */
function zeitkachel({ id }: { id: string }, titel: string, wert: string, ampel: string, anteil: { wert: number; grenze: number } | null, ...unter: (string | null)[]): HTMLElement {
  return h(
    'div',
    { class: `pz-kachel pz-${ampel}`, id },
    h('span', { class: 'titel' }, titel),
    h('b', { class: 'wert' }, wert),
    anteil ? balken(anteil.wert, anteil.grenze) : null,
    ...unter.filter((u): u is string => !!u).map((u) => h('span', { class: 'unter' }, u))
  )
}

/**
 * Die Prüfzeiten des gewählten Arztes: Kacheln für den gewählten Tag, das
 * Quartal bisher, die Hochrechnung auf das Quartalsende (nur im laufenden
 * Quartal) und die Tage über 12 Stunden. Darunter die Leistungen des Tages —
 * aus der CON-Datei des aktiven Pakets und den Einträgen von Hand, die den Tag
 * weiterführen. Alle Tage stehen im Reiter „Prüfzeiten GKV“.
 */
function tagesprofilkarte(bild: Quartalsbild, grenze: number, heute: string, zuPruefzeiten: ((quartal: Quartal, lanr: string | null) => void) | null): HTMLElement {
  const t = tagesbild(bild, z.tag)
  const s = bild.stand
  const ueber = s.tageUeberGrenze.length
  const istLaufend = heute >= bild.beginn && heute <= bild.ende
  const fuerWen = z.arzt ? ` · ${arztname(z.arzt)}` : ''
  const prozent = (wert: number) => `${Math.round((wert / Math.max(1, grenze)) * 100)} % der Grenze`
  const hochText = s.warnungen.find((w) => w.text.startsWith('Hochgerechnet'))?.text ?? null

  const kacheln = h(
    'div',
    // Die ausführlichen Warnungen als Tooltip — die Kacheln nennen schon die Zahlen und färben sich.
    { class: `pz-kacheln zeitkacheln${istLaufend ? '' : ' ohne-hochrechnung'}`, id: 'zeitkacheln', title: s.warnungen.map((w) => w.text).join('\n') || undefined },
    zeitkachel({ id: 'kachel-tag' }, `Tagesprofil ${z.tag === heute ? 'heute' : datum(z.tag)}`, alsDauer(t.minuten), ampelVon(t.minuten, TAGESGRENZE), { wert: t.minuten, grenze: TAGESGRENZE }, `von 12 Std. · Quartal +${alsDauer(t.quartalsminuten)}`),
    zeitkachel({ id: 'kachel-quartal' }, `Quartalsprofil ${quartalAlsText(bild.quartal)}${istLaufend ? ' bisher' : ''}`, alsDauer(s.quartal), ampelVon(s.quartal, grenze), { wert: s.quartal, grenze }, `von ${alsDauer(grenze)} · ${prozent(s.quartal)}`),
    istLaufend
      ? zeitkachel(
          { id: 'kachel-hochrechnung' },
          'Hochrechnung Quartalsende',
          s.hochrechnung === null ? '—' : alsDauer(s.hochrechnung),
          ampelVon(s.hochrechnung ?? 0, grenze),
          { wert: s.hochrechnung ?? 0, grenze },
          s.hochrechnung === null ? 'Noch nichts gezählt' : `Nach Werktagen, wenn es so weiterläuft · ${prozent(s.hochrechnung)}`,
          hochText
        )
      : null,
    // Der dritte Tag IST die Auffälligkeit (rot); der zweite ist der letzte freie (gelb).
    zeitkachel({ id: 'kachel-uebertage' }, 'Tage über 12 Stunden', String(ueber), ampelVon(ueber >= AUFFAELLIGE_TAGE ? AUFFAELLIGE_TAGE : ueber === AUFFAELLIGE_TAGE - 1 ? AUFFAELLIGE_TAGE * 0.8 : ueber, AUFFAELLIGE_TAGE), null, `Auffällig ab ${AUFFAELLIGE_TAGE} Tagen im Quartal`)
  )

  const karte = h(
    'section',
    { class: 'karte', id: 'tagesprofil' },
    h('div', { class: 'kartenkopf' }, h('h2', {}, `Prüfzeiten${fuerWen}`), zuPruefzeiten ? h('button', { class: 'textknopf', id: 'zu-pruefzeiten', click: () => zuPruefzeiten(bild.quartal, z.arzt) }, 'Alle Tage in Prüfzeiten GKV') : null),
    kacheln,
    h('h3', {}, `Leistungen am ${datum(z.tag, true)}`)
  )
  const teile: string[] = []
  if (bild.grundlage) teile.push(t.abgedeckt ? `${alsDauer(t.ausDatei)} aus der CON-Datei` : 'die CON-Datei reicht nur bis ' + datum(bild.verbund.abgedecktBis!, true))
  teile.push(`${alsDauer(t.vonHand)} von Hand eingetragen`)
  karte.append(h('p', { class: 'fuss' }, `Tagesprofil ${alsDauer(t.minuten)}, davon ${teile.join(' · ')}.`))

  if (t.posten.length === 0) karte.append(h('p', { class: 'hinweis ohne' }, bild.grundlage ? 'An diesem Tag steht nichts mit Prüfzeit in der CON-Datei, und von Hand ist nichts eingetragen.' : 'An diesem Tag ist nichts eingetragen. Mit einem aktiven CON-Paket im Reiter „Dateiupload“ erscheinen hier die abgerechneten Leistungen des Tages.'))
  else karte.append(postenliste(t.posten))
  return karte
}

function grundlagenkarte(bild: Quartalsbild): HTMLElement {
  // Eingeklappt: Wer wissen will, woher die Zeiten kommen, klappt auf. Fehlen Prüfzeiten, sagt es die Zeile.
  const karte = h(
    'details',
    { class: 'karte grundlage', id: 'grundlage' },
    h('summary', {}, h('b', {}, 'Woher die Zeiten kommen'), bild.verbund.luecken.length > 0 ? h('span', { class: 'fuss' }, ` · ${bild.verbund.luecken.length === 1 ? '1 Ziffer' : `${bild.verbund.luecken.length} Ziffern`} ohne Prüfzeit`) : null),
    h('p', { class: 'hinweis' }, `Die Leistungen der CON-Dateien des aktiven Pakets machen das Profil vollständig: wie oft jede Ziffer an jedem Tag steht — ohne Patientenbezug, ${z.arzt ? `nur die Leistungen von ${arztname(z.arzt)}` : 'über die ganze Praxis'}. Was Sie danach von Hand eintragen, kommt hinzu.`)
  )
  const g = bild.grundlage
  if (!g || !bild.verbund.abgedecktBis) {
    karte.append(
      h('p', { class: 'fuss' }, quelle.paket ? `Das aktive CON-Paket (${quelle.paket.bezeichnung}) enthält das Quartal ${quartalAlsText(bild.quartal)} nicht. Das Profil besteht aus den Einträgen von Hand.` : 'Kein CON-Paket aktiv. Das Profil besteht aus den Einträgen von Hand — mit einem aktiven Paket im Reiter „Dateiupload“ kommen die abgerechneten Leistungen dazu.')
    )
    return karte
  }
  const v = bild.verbund
  const anteil = v.leistungen > 0 ? Math.floor((v.mitZeit / v.leistungen) * 100) : 100
  const standText = new Date(g.stand).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  const woher = g.art === 'paket' ? `Aktives CON-Paket ${g.bezeichnung} (Datei vom ${standText})` : `Früher übernommene Zählwerte vom ${standText} — das aktive CON-Paket enthält dieses Quartal nicht`
  karte.append(
    h(
      'p',
      { class: 'vorschau' },
      `${woher}: Leistungen bis ${datum(v.abgedecktBis!, true)}. ${v.leistungen.toLocaleString('de-DE')} Leistungen, davon ${anteil} % mit Prüfzeit gerechnet.` +
        (v.weitergefuehrt > 0 ? ` ${v.weitergefuehrt === 1 ? '1 Eintrag von Hand führt' : `${v.weitergefuehrt} Einträge von Hand führen`} Tage der Datei weiter.` : '') +
        (v.ueberdeckt > 0 ? ` ${v.ueberdeckt === 1 ? '1 Eintrag von Hand stammt' : `${v.ueberdeckt} Einträge von Hand stammen`} von vor dem Stand der Datei und ${v.ueberdeckt === 1 ? 'zählt' : 'zählen'} nicht doppelt — die Leistung steht schon in ihr.` : '')
    )
  )
  if (v.luecken.length > 0) {
    const fremd = v.luecken.filter((l) => !istEbmZiffer(l.gop))
    karte.append(
      h('p', { class: 'warnung' }, `Für ${v.luecken.length} ${v.luecken.length === 1 ? 'Ziffer' : 'Ziffern'} fehlt die Prüfzeit — sie fehlen in allen Summen: ${v.luecken.slice(0, 12).map((l) => `${l.gop} (${l.anzahl}×)`).join(', ')}${v.luecken.length > 12 ? ' …' : ''}. Meist sind das regionale Ziffern, Kennzeichnungen und Sachkosten ohne ärztliche Zeit.`)
    )
    if (fremd.length > 0) {
      karte.append(
        h(
          'div',
          { class: 'leiste unten' },
          h(
            'button',
            {
              class: 'knopf',
              click: () => {
                const zeiten = { ...z.stand.zeiten }
                for (const l of fremd) zeiten[l.gop] = { bezeichnung: '', pruefzeitMinuten: 0, eignung: 'KEINE' }
                aendereStand({ ...z.stand, zeiten })
                neuZeichnen()
              },
            },
            `${fremd.length} ${fremd.length === 1 ? 'Ziffer' : 'Ziffern'} außerhalb des EBM mit 0 Minuten hinterlegen`
          ),
          h('span', { class: 'fuss' }, 'Dann gelten sie als gerechnet.')
        )
      )
    }
  }
  return karte
}

function ruecksetzkarte(): HTMLElement {
  const b = bestandVon(z.stand)
  const leer = b.eintraege === 0 && b.abrechnungen === 0
  return h(
    'section',
    { class: 'karte' },
    h('h2', {}, 'Werte zurücksetzen'),
    h('p', { class: 'hinweis' }, `Löscht alle eingetragenen Ziffern — über alle Quartale. Gespeichert sind derzeit ${b.eintraege.toLocaleString('de-DE')} ${b.eintraege === 1 ? 'Eintrag' : 'Einträge'}${b.abrechnungen > 0 ? ` und die Zählwerte von ${b.abrechnungen} ${b.abrechnungen === 1 ? 'Quartal' : 'Quartalen'} Probeabrechnung` : ''}.`),
    h(
      'button',
      {
        id: 'zuruecksetzen',
        class: 'knopf gefahr',
        disabled: leer,
        click: () => {
          z.zuruecksetzen = true
          z.mitAbrechnung = false
          neuZeichnen()
        },
      },
      'Werte zurücksetzen'
    ),
    leer ? h('p', { class: 'fuss oben' }, 'Es ist nichts gespeichert.') : null
  )
}

function ruecksetzfenster(): HTMLDialogElement | null {
  if (!z.zuruecksetzen) return null
  const b = bestandVon(z.stand)
  const schliesse = () => {
    z.zuruecksetzen = false
    neuZeichnen()
  }
  const fenster = h(
    'dialog',
    {
      class: 'frage',
      'aria-labelledby': 'ruecksetz-titel',
      // Auch die Escape-Taste schließt — dann den Zustand nachziehen.
      close: () => {
        if (z.zuruecksetzen) schliesse()
      },
    },
    h('h2', { id: 'ruecksetz-titel' }, 'Werte zurücksetzen?'),
    h('p', {}, `Gelöscht ${b.eintraege === 1 ? 'wird 1 eingetragene Ziffer' : `werden ${b.eintraege.toLocaleString('de-DE')} eingetragene Ziffern`} aus allen Quartalen. Das lässt sich nicht rückgängig machen. Die von der Praxis hinterlegten Prüfzeiten bleiben.`)
  )
  if (b.abrechnungen > 0) {
    fenster.append(
      h(
        'label',
        { class: 'schalter' },
        h('input', { type: 'checkbox', checked: z.mitAbrechnung, change: (e) => (z.mitAbrechnung = (e.target as HTMLInputElement).checked) }),
        h('span', {}, `Auch die Zählwerte der Probeabrechnung löschen (${b.abrechnungen} ${b.abrechnungen === 1 ? 'Quartal' : 'Quartale'})`, h('small', {}, 'Sie kommen wieder, wenn die .CON-Datei geladen und übernommen wird.'))
      )
    )
  }
  fenster.append(
    h(
      'footer',
      {},
      h('button', { class: 'knopf', autofocus: true, click: schliesse }, 'Abbrechen'),
      h(
        'button',
        {
          id: 'zuruecksetzen-bestaetigen',
          class: 'knopf gefahr voll',
          click: () => {
            const vorher = bestandVon(z.stand)
            aendereStand(setzeZurueck(z.stand, z.mitAbrechnung))
            z.auswahl = []
            z.zuruecksetzen = false
            z.meldung = { gut: true, text: `Zurückgesetzt: ${vorher.eintraege.toLocaleString('de-DE')} ${vorher.eintraege === 1 ? 'Eintrag' : 'Einträge'}${z.mitAbrechnung && vorher.abrechnungen > 0 ? ` und die Zählwerte von ${vorher.abrechnungen} ${vorher.abrechnungen === 1 ? 'Quartal' : 'Quartalen'}` : ''} gelöscht.` }
            neuZeichnen()
          },
        },
        'Endgültig zurücksetzen'
      )
    )
  )
  return fenster
}

/** Die Ansicht „Zifferneingabe": ihre Abschnitte und, wenn offen, das Fenster zum Zurücksetzen. */
export function ziffernansicht(
  bestand: Gesamtbestand | null,
  paket: ConPaket | null,
  profil: Profil = STANDARDPROFIL,
  /** Springt in „Prüfzeiten GKV“ — auf dieses Quartal und diesen Arzt. */
  zuPruefzeiten: ((quartal: Quartal, lanr: string | null) => void) | null = null
): { abschnitte: (HTMLElement | null)[]; fenster: HTMLDialogElement | null } {
  verbindeQuelle(bestand, paket, profil)
  if (!z.bereit) return { abschnitte: [h('section', { class: 'karte' }, h('p', { class: 'hinweis ohne' }, 'Lade die gespeicherten Einträge …'))], fenster: null }

  const heute = heuteInBerlin()
  if (z.tag > heute) z.tag = heute
  // Das Quartal folgt dem gewählten Tag.
  z.quartal = quartalVonDatum(z.tag) ?? quartalVonDatum(heute)!
  aerzteliste()
  const bezug = arztbezug()
  const bild = quartalsbild(z.stand, z.quartal, heute, ausPaket(z.quartal), bezug)

  const kopfzeile = h(
    'div',
    // „seitentitel“: Darunter setzt die Oberfläche die Bezugsleiste (aktive Version, Ärzte).
    { class: 'ziffernkopf seitentitel' },
    h('div', {}, h('h2', {}, 'Zifferneingabe'), h('p', { class: 'fuss' }, `Ziffern eintragen · Prüfzeiten je Arzt laut EBM ${EBM_STAND} · auf diesem Rechner gespeichert`))
  )

  return {
    abschnitte: [
      kopfzeile,
      z.lademeldung ? h('p', { class: 'warnung', role: 'alert' }, z.lademeldung) : null,
      eintragskarte(heute),
      tagesprofilkarte(bild, bezug.quartalsgrenze ?? QUARTALSGRENZE, heute, zuPruefzeiten),
      kikarte(),
      grundlagenkarte(bild),
      ruecksetzkarte(),
    ],
    fenster: ruecksetzfenster(),
  }
}
