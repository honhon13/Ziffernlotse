import type { Hinweis } from '../../kern/kvabrechnung/typen'
import { koennteLeistungSein, type Leistungsteil, type Leistungstreffer, type Leistungszuordnung } from '../../kern/ziffernvorschlag/leistungzuziffer'
import { anlasstext, gliedere, ohneAufforderungen, ohneSprachmodell, plane, preistext, verwerfungsgrund, vorgeschlageneInAntwort, vorschlagsgruende, type Anlass, type Anleitung, type Faktenkarte, type Lotsenkontext, type Lotsenplan } from '../../kern/ziffernvorschlag/lotse'
import { PATIENTENFRAGE, PRAXISBEISPIELE, aktenfrage, anschlussfragen, beispielfragen, type Antwortthema } from '../../kern/ziffernvorschlag/beispielfragen'
import { dokumentation, type Dokumentationshilfe } from '../../kern/ziffernvorschlag/dokumentation'
import { MAX_PERSONEN, REITERTITEL, praxisfrage, type Kennzahl, type Praxisdaten, type Praxisperson, type Praxisreiter } from '../../kern/ziffernvorschlag/praxisfragen'
import type { Antwortstueck, KiStand } from './bruecke'
import { h } from './dom'

/**
 * Der KI-Lotse — eine Spalte neben der Zifferneingabe und neben der Prüfung.
 *
 * In der Zifferneingabe erklärt er die Vorschläge der Regelprüfung, beantwortet
 * freie Fragen zu Ziffern und ordnet beschriebene Leistungen den Ziffern zu
 * („Hausbesuch, 20 Minuten Gespräch, Wundversorgung“). In der Prüfung erklärt er
 * jeden Hinweis: „Warum?“ an der Zeile zeigt Befund, Regel und die Schritte zur
 * Behebung. Zu jeder Frage schlägt das Programm zuerst in seinen Daten nach
 * (`kern/ziffernvorschlag/lotse.ts`, `plane`): Manche Antworten stehen damit
 * fest und kommen ohne Sprachmodell (die Liste der Regelprüfung, Altersgrenzen,
 * „dazu steht nichts in den Daten“). Sonst formuliert das Sprachmodell auf
 * diesem Rechner (`programm/ki-lokal.cjs`) aus den nachgeschlagenen Fakten; die
 * stehen als Karten über seiner Antwort.
 *
 * Nennt das Modell eine Ziffer, die es nicht zu lesen bekam, wird seine Antwort
 * nicht gezeigt (`verwerfungsgrund`). Welche Ziffern in Frage kommen,
 * entscheidet nie das Modell: Übernommen wird nur per Klick, und nur Ziffern,
 * die die Regelprüfung vorgeschlagen hat — die Auswahlprüfung gilt danach wie
 * sonst.
 *
 * Ohne geladenes Sprachmodell bleibt alles, was in den Daten feststeht: die
 * Karten, die Schritte, die Zuordnung von Leistungen. Nur die ausformulierten
 * Sätze fehlen dann (`ohneSprachmodell`).
 *
 * Fragen zur eigenen Praxis („Wie viele Prüfzeit-Stunden habe ich noch?“, „Wer
 * ist für die Vorsorge fällig?“, „Was hat die Prüfung gebracht?“) beantwortet
 * der Lotse mit den Zahlen der Reiter „Prüfzeiten GKV“, „Fällig-Liste“ und
 * „Bilanz“: Das Fenster holt sie dort ab (`Praxisquelle`), gerechnet wird nicht
 * noch einmal. Namen von Patienten stehen dabei nur in der Anzeige — nie im
 * Text des Gesprächs, den ein Sprachmodell zu lesen bekommen kann.
 *
 * Zu jeder Ziffer gibt es die Dokumentationshilfe („Was gehört in die Akte?“)
 * aus Legende und Regelwerk, und unter jeder Antwort stehen zwei, drei Fragen
 * zum Anklicken, die an sie anschließen (`beispielfragen.ts`).
 *
 * ── Wie die Spalte aufgebaut ist ────────────────────────────────────────────
 * Überall dasselbe: eine Zeile Kopf, eine Zeile Bezug, dann das Ergebnis mit
 * seinem Knopf — und was man nur manchmal braucht (Wortlaut, Fundstelle, was
 * in die Akte gehört, wie gerechnet wird) zum Aufklappen darunter. Am Anfang
 * stehen vier Einstiege statt eines Erklärtextes. Unten gibt es EIN Feld: Ob
 * eine Frage oder eine Beschreibung erbrachter Leistungen darin steht, erkennt
 * das Programm (`istLeistungsbeschreibung`); liest es ein Stichwort als Frage,
 * steht unter der Antwort „Als Leistung zuordnen“. Eine kleine Marke sagt bei
 * jedem Teil, woher er stammt: „Programmdaten“ oder „von der KI formuliert“.
 *
 * Das Gespräch lebt, bis das Programm schließt, und wird nirgends gespeichert.
 * Wechselt der Patient, der Tag oder der Reiter, beginnt es neu.
 */

interface Beitrag {
  id: number
  rolle: 'nutzer' | 'assistent'
  text: string
  /** Beim Erklären: welcher Vorschlag. */
  erklaert: string | null
  /** Bei „Warum?“: der Schlüssel des Hinweises aus der Prüfung. */
  warum: string | null
  /** Schritte, die das Programm vorgibt (Behebung eines Hinweises). */
  anleitung: Anleitung | null
  /** Die Zuordnung einer Leistungsbeschreibung — je Leistung die Ziffern. */
  leistung: Leistungszuordnung | null
  /** Der ganze Text steht unter Karten und Schritten. */
  textDanach: boolean
  /** Karten zum Nachschlagen am Ende der Antwort (die Ziffern eines Hinweises). */
  nachschlag: Faktenkarte[]
  zustand: 'laeuft' | 'fertig' | 'fehler'
  status: string | null
  sekunden: number | null
  vollstaendig: boolean
  /** Was das Programm zur Frage nachgeschlagen hat — steht über der Antwort. */
  karten: Faktenkarte[]
  /** Vorschläge der Regelprüfung, die diese Antwort zum Übernehmen anbietet. */
  uebernehmbar: string[]
  /** Die Antwort steht fest und kommt ohne Sprachmodell. */
  ohneModell: boolean
  /** Die Ziffern, die das Modell nennen darf — alles, was es zu lesen bekam. */
  erlaubt: string[] | null
  /** Ziffern, die das Modell genannt hat, ohne dass sie in den Daten zur Frage stehen: Die Antwort wird nicht gezeigt. */
  gesperrt: string[] | null
  /** Ein Satz des Programms unter den Karten (weitere Ziffern zum Stichwort). */
  hinweis: string | null
  /** Was zu den Ziffern in die Akte gehört — aus Legende und Regelwerk. */
  doku: Dokumentationshilfe[]
  /** Patienten der Fällig-Liste — den Namen setzt die Anzeige dazu, im Text steht keiner. */
  personen: Praxisperson[]
  weiterePersonen: number
  /** Der Reiter, aus dem die Zahlen stammen. */
  reiter: Praxisreiter | null
  /** Die Antwort wartet auf Zahlen der Praxis (kein Sprachmodell). */
  rechnet: boolean
  /** Worum es ging — daraus ergeben sich die Anschlussfragen. */
  thema: Antwortthema
  /** So viele Absätze des Textes sind das Ergebnis — der Rest liegt zum Aufklappen darunter (`gliedere`). */
  kernabsaetze: number | undefined
  /** Die gesuchte Zahl einer Praxisfrage — steht groß über der Antwort. */
  kennzahl: Kennzahl | null
  /** Die Antwort nennt keine Daten des Programms — sie trägt keine Herkunftsmarke. */
  ohneDaten: boolean
  /** Der Text wurde als Frage gelesen, könnte aber eine Leistung beschreiben: Darunter steht „Als Leistung zuordnen“. */
  alsLeistung: boolean
}

/**
 * Die Verbindung zu den Reitern „Prüfzeiten GKV“, „Fällig-Liste“ und „Bilanz“: Der Lotse rechnet nichts selbst,
 * er holt die Zahlen dort ab.
 */
export interface Praxisquelle {
  /** Holt, was eine Frage braucht — dieselbe Rechnung wie im Reiter. */
  hole: (thema: 'pruefzeit' | 'faellig' | 'bilanz') => Promise<Praxisdaten>
  zumReiter: (reiter: Praxisreiter) => void
  /** Wie der Patient im Programm heißt — nur für die Anzeige. */
  name: (patientennummer: string) => string
  /** Öffnet die Zifferneingabe mit diesem Patienten. */
  oeffnePatient: (patientennummer: string) => void
}

export interface Lotsenaktionen {
  /** Nimmt eine Ziffer in die Auswahl (mit Auswahlprüfung) — `anzahl`-mal, wenn Minuten das ergeben. */
  inAuswahl: (gop: string, anzahl?: number) => void
}

const k = {
  offen: false,
  stand: null as KiStand | null,
  verlauf: [] as Beitrag[],
  laeuft: null as number | null,
  frage: '',
  /**
   * `leistung`: Die nächste Eingabe ist ausdrücklich eine Beschreibung dessen, was erbracht wurde (Einstieg
   * „Leistung beschreiben“). Gilt für eine Eingabe; sonst erkennt das Programm selbst, was im Feld steht.
   */
  modus: 'frage' as 'frage' | 'leistung',
  meldung: null as string | null,
  /** Für wen das Gespräch gilt (Patient und Tag) — wechselt das, beginnt es neu. */
  bezug: '',
  /** Der zuletzt gezeigte Kontext — für Antworten, die nach dem Zeichnen kommen. */
  kontext: null as Lotsenkontext | null,
  /** Nach dem nächsten Zeichnen ans Ende des Gesprächs rollen (neue Frage, fertige Antwort). */
  zumEnde: false,
  /** Die Verbindung zu den Reitern — beim Zeichnen gesetzt. */
  praxis: null as Praxisquelle | null,
  /** Der nächste Wechsel des Bezugs (Patient aus einer Antwort geöffnet) lässt das Gespräch stehen. */
  bezugHalten: false,
  /** Wie Ziffern in die Auswahl kommen — beim Zeichnen gesetzt, `null` in der Prüfung. */
  aktionen: null as Lotsenaktionen | null,
}

let neuZeichnen: (fokus?: string) => void = () => {}

export const lotseOffen = (): boolean => k.offen
/** Der Vorschlag, der gerade erklärt wird oder zuletzt erklärt wurde. */
export const erklaerterVorschlag = (): string | null => [...k.verlauf].reverse().find((b) => b.erklaert)?.erklaert ?? null
/** Der Hinweis der Prüfung, zu dem zuletzt „Warum?“ gefragt wurde (sein Schlüssel). */
export const erklaerterHinweis = (): string | null => (k.offen ? ([...k.verlauf].reverse().find((b) => b.warum)?.warum ?? null) : null)

const GB = (bytes: number) => `${(bytes / 1e9).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`

/** Einmal beim Start: Stand des Modells holen und auf Antworten hören. */
export async function ladeLotse(zeichne: (fokus?: string) => void): Promise<void> {
  neuZeichnen = zeichne
  const bruecke = window.ziffernlotse
  if (!bruecke) return
  bruecke.ki.beiAusgabe(nimmAntwort)
  bruecke.ki.beiStand((stand) => {
    const vorher = k.stand?.zustand
    k.stand = stand
    // Gelöscht (auch aus den Einstellungen): Das Gespräch gehörte zum alten Modell.
    if (stand.zustand === 'fehlt' && vorher !== 'fehlt') {
      k.verlauf = []
      k.meldung = null
      k.laeuft = null
    }
    // Während des Downloads nur den Fortschritt erneuern — sonst springt der Fokus.
    const balken = document.getElementById('lotse-laden')
    if (stand.zustand === 'laedt' && balken) balken.replaceWith(ladeteil(stand))
    else if (k.offen || stand.zustand !== vorher) neuZeichnen()
  })
  try {
    k.stand = await bruecke.ki.stand()
  } catch {
    k.stand = null
  }
}

/** Der Stand des Sprachmodells für die Einstellungen — `null`, solange er nicht bekannt ist. */
export const sprachmodellStand = (): KiStand | null => k.stand

/** Holt den Stand neu (die Einstellungen können vor der Zifferneingabe offen sein). */
export async function holeSprachmodellStand(): Promise<KiStand | null> {
  try {
    k.stand = (await window.ziffernlotse?.ki.stand()) ?? null
  } catch {
    k.stand = null
  }
  return k.stand
}

/**
 * Löscht das Sprachmodell vom Rechner (Knopf in den Einstellungen): bricht einen laufenden Download und eine
 * laufende Antwort ab und leert das Gespräch. Danach bietet der KI-Lotse wieder das Herunterladen an.
 */
export async function entferneSprachmodell(): Promise<void> {
  const bruecke = window.ziffernlotse
  if (!bruecke) return
  if (k.laeuft !== null) void bruecke.ki.abbrich(k.laeuft).catch(() => {})
  k.verlauf = []
  k.meldung = null
  k.laeuft = null
  try {
    await bruecke.ki.entfernen()
  } finally {
    await holeSprachmodellStand()
  }
}

export const sprachmodellGroesse = GB

export function schalteLotse(): void {
  k.offen = !k.offen
  if (k.offen) void window.ziffernlotse?.ki.stand().then((s) => {
    k.stand = s
    neuZeichnen(s.zustand === 'bereit' ? 'lotse-frage' : undefined)
  })
  neuZeichnen(k.offen ? 'lotse-frage' : undefined)
}

/** Für wen das Gespräch gilt: Wechselt der Bezug (Patient, Tag, Reiter), beginnt es neu — eine laufende Antwort bleibt. */
function setzeBezug(schluessel: string): void {
  if (schluessel === k.bezug) return
  k.bezug = schluessel
  // Aus einer Antwort heraus einen Patienten geöffnet: Die Liste, aus der er stammt, bleibt stehen.
  if (k.bezugHalten) {
    k.bezugHalten = false
    return
  }
  if (k.laeuft === null) {
    k.verlauf = []
    k.meldung = null
    k.modus = 'frage'
  }
}

/** „Erklären" an einem Vorschlag: Spalte öffnen und die Frage stellen. */
export function erklaere(gop: string, kontext: Lotsenkontext, schluessel: string): void {
  k.offen = true
  if (k.laeuft !== null) return neuZeichnen()
  setzeBezug(schluessel)
  stelle({ art: 'erklaeren', gop }, kontext)
}

/** „Warum?" an einem Hinweis der Prüfung: Spalte öffnen und Befund, Regel und Schritte zeigen. */
export function frageWarum(hinweis: Hinweis, kontext: Lotsenkontext, schluessel: string): void {
  k.offen = true
  if (k.laeuft !== null) return neuZeichnen()
  setzeBezug(schluessel)
  stelle({ art: 'warum', hinweis }, kontext)
  // Auf schmalen Fenstern steht die Spalte über der Liste: dorthin rollen, damit die Erklärung zu sehen ist.
  requestAnimationFrame(() => document.getElementById('lotse')?.scrollIntoView({ block: 'nearest' }))
}

// ── Fragen und Antworten ─────────────────────────────────────────────────────

const KEIN_THEMA: Antwortthema = { ziffern: [], praxis: null, doku: false, patientenliste: false }

/** Worum es in einer Antwort geht: ihre Ziffern, ihr Reiter — für die Fragen zum Anklicken darunter. */
function themaVon(plan: Lotsenplan, anlass: Anlass, praxis: Antwortthema['praxis']): Antwortthema {
  const ziffern = [
    ...(anlass.art === 'erklaeren' ? [anlass.gop] : []),
    ...(anlass.art === 'warum' ? [anlass.hinweis.gop] : []),
    ...(plan.art === 'fertig' ? (plan.doku ?? []).map((d) => d.gop) : []),
    ...plan.karten.map((x) => x.gop),
    ...(plan.art === 'fertig' ? (plan.leistung?.teile ?? []).flatMap((t) => t.treffer.slice(0, 1).map((x) => x.gop)) : []),
  ].filter((g) => g !== '')
  return {
    ziffern: [...new Set(ziffern)].slice(0, 3),
    praxis,
    doku: plan.art === 'fertig' && anlass.art === 'frage' && (plan.doku?.length ?? 0) > 0,
    patientenliste: plan.art === 'fertig' && plan.text.startsWith('Für diesen Patienten'),
  }
}

/** Eine Antwort, die feststeht — aus den Daten des Programms, ohne Sprachmodell. */
function fertigeAntwort(frage: Beitrag, plan: Extract<Lotsenplan, { art: 'fertig' }>, thema: Antwortthema): Beitrag {
  return {
    ...frage,
    rolle: 'assistent',
    zustand: 'fertig',
    status: null,
    rechnet: false,
    text: plan.text,
    karten: plan.karten,
    uebernehmbar: plan.uebernehmbar,
    ohneModell: true,
    anleitung: plan.anleitung ?? null,
    leistung: plan.leistung ?? null,
    textDanach: plan.textDanach === true,
    nachschlag: plan.nachschlag ?? [],
    doku: plan.doku ?? [],
    personen: plan.personen ?? [],
    weiterePersonen: plan.weiterePersonen ?? 0,
    reiter: plan.reiter ?? null,
    thema,
    kernabsaetze: plan.kernabsaetze,
    kennzahl: plan.kennzahl ?? null,
    ohneDaten: plan.ohneDaten === true,
  }
}

const RECHNET: Record<'pruefzeit' | 'faellig' | 'bilanz', string> = {
  pruefzeit: 'Liest die Prüfzeiten …',
  faellig: 'Rechnet die Fällig-Liste …',
  bilanz: 'Rechnet die Bilanz …',
}

function stelle(anlass: Anlass, kontext: Lotsenkontext): void {
  const bruecke = window.ziffernlotse
  if (!bruecke || k.laeuft !== null) return
  const text = anlasstext(anlass, kontext)
  if (text === '') return
  k.meldung = null
  const id = Date.now()
  // Fragen ohne brauchbare Antwort (Fehler, abgebrochen, verworfen) gehen nicht mit ins Gespräch.
  const taub = new Set(k.verlauf.filter((b) => b.rolle === 'assistent' && (b.zustand !== 'fertig' || b.text.trim() === '')).map((b) => b.id))
  const bisher = k.verlauf.filter((b) => !taub.has(b.id) && b.text.trim() !== '').map((b) => ({ rolle: b.rolle, text: b.text }))
  const verlauf = [...bisher, { rolle: 'nutzer' as const, text }]
  const erklaert = anlass.art === 'erklaeren' ? anlass.gop : null
  const warum = anlass.art === 'warum' ? anlass.hinweis.schluessel : null
  const leer = { status: null, sekunden: null, vollstaendig: true, karten: [], uebernehmbar: [], ohneModell: false, erlaubt: null, gesperrt: null, hinweis: null, anleitung: null, leistung: null, textDanach: false, nachschlag: [] as Faktenkarte[], doku: [] as Dokumentationshilfe[], personen: [] as Praxisperson[], weiterePersonen: 0, reiter: null, rechnet: false, thema: KEIN_THEMA, kernabsaetze: undefined as number | undefined, kennzahl: null, ohneDaten: false, alsLeistung: false }
  const frage: Beitrag = { id, rolle: 'nutzer', text, erklaert, warum, zustand: 'fertig', ...leer }
  k.frage = ''
  k.modus = 'frage'
  k.zumEnde = true

  // Eine Frage zur eigenen Praxis: Die Zahlen kommen aus den Reitern — erst holen, dann antworten.
  const quelle = k.praxis
  const zurPraxis = anlass.art === 'frage' && quelle ? praxisfrage(text, { patientGewaehlt: kontext.patient !== null, tagesprofil: kontext.pruefzeit?.minuten?.tag !== undefined }) : null
  if (zurPraxis && zurPraxis.thema !== 'anderes' && quelle) {
    const thema = zurPraxis.thema
    k.verlauf = [...k.verlauf, frage, { ...frage, rolle: 'assistent', text: '', zustand: 'laeuft', status: RECHNET[thema], rechnet: true, ohneModell: true }]
    k.laeuft = id
    neuZeichnen('lotse-frage')
    void quelle
      .hole(thema)
      .catch((fehler: unknown): Praxisdaten => ({ fehler: fehler instanceof Error && fehler.message ? fehler.message : 'Die Zahlen der Praxis ließen sich nicht berechnen.' }))
      .then((daten) => {
        const stelleImVerlauf = k.verlauf.findIndex((x) => x.id === id && x.rolle === 'assistent')
        // Inzwischen abgebrochen oder ein neues Gespräch: Die Antwort gilt nicht mehr.
        if (stelleImVerlauf < 0 || k.verlauf[stelleImVerlauf].zustand !== 'laeuft') return
        const plan = plane({ ...kontext, praxis: daten }, verlauf, anlass)
        if (plan.art === 'fertig') k.verlauf[stelleImVerlauf] = fertigeAntwort(frage, plan, themaVon(plan, anlass, thema))
        if (k.laeuft === id) k.laeuft = null
        k.zumEnde = true
        neuZeichnen(document.activeElement?.id === 'lotse-frage' ? 'lotse-frage' : undefined)
      })
    return
  }

  const geplant = plane(quelle ? { ...kontext, praxis: {} } : kontext, verlauf, anlass)
  // Ohne geladenes Sprachmodell bleibt, was das Programm nachgeschlagen hat.
  const plan = k.stand?.zustand === 'bereit' ? geplant : ohneSprachmodell(geplant)
  const thema = themaVon(plan, anlass, zurPraxis?.thema ?? null)
  // Als Frage gelesen, aber vielleicht eine Leistung („Hausbesuch“): Unter der Antwort steht „Als Leistung zuordnen“.
  frage.alsLeistung = anlass.art === 'frage' && !zurPraxis && !(plan.art === 'fertig' && plan.leistung) && koennteLeistungSein(text, kontext.region)
  if (plan.art === 'fertig') {
    // Die Antwort steht in den Daten des Programms — das Sprachmodell wird nicht gefragt.
    k.verlauf = [...k.verlauf, frage, fertigeAntwort(frage, plan, thema)]
    return neuZeichnen('lotse-frage')
  }
  k.verlauf = [...k.verlauf, frage, { ...frage, rolle: 'assistent', text: '', zustand: 'laeuft', status: 'Denkt nach …', karten: plan.karten, erlaubt: plan.erlaubt, hinweis: plan.hinweis, anleitung: plan.anleitung ?? null, nachschlag: plan.nachschlag ?? [], doku: plan.doku ?? [], thema }]
  k.laeuft = id
  neuZeichnen('lotse-frage')
  void bruecke.ki.frage(id, { system: plan.system, nachrichten: plan.nachrichten }).catch(() => nimmAntwort(id, { art: 'fehler', meldung: 'Die Frage ließ sich nicht stellen.' }))
}

/** „Abbrechen“: die Antwort des Sprachmodells anhalten — oder das Warten auf die Zahlen der Praxis beenden. */
function brichAb(): void {
  const id = k.laeuft
  if (id === null) return
  const b = k.verlauf.find((x) => x.id === id && x.rolle === 'assistent')
  if (b?.rechnet) {
    b.zustand = 'fertig'
    b.status = null
    b.vollstaendig = false
    k.laeuft = null
    return neuZeichnen('lotse-frage')
  }
  void window.ziffernlotse?.ki.abbrich(id)
}

/** Nennt die Antwort eine Ziffer, die das Modell nicht zu lesen bekam? Dann gilt sie nicht — und das Modell muss nicht weiterschreiben. */
function pruefeZiffern(b: Beitrag): void {
  if (b.gesperrt || !b.erlaubt) return
  const grund = verwerfungsgrund(b.text, b.erlaubt)
  if (!grund) return
  // Eine leere Liste heißt: Das Modell hat nur die Angaben abgeschrieben.
  b.gesperrt = grund.art === 'ziffern' ? grund.ziffern : []
  b.text = ''
  b.status = null
  if (b.zustand === 'laeuft') void window.ziffernlotse?.ki.abbrich(b.id).catch(() => {})
}

function nimmAntwort(id: number, stueck: Antwortstueck): void {
  const b = k.verlauf.find((x) => x.id === id && x.rolle === 'assistent')
  if (!b) return
  if (stueck.art === 'status') b.status = b.gesperrt ? null : (stueck.text ?? null)
  else if (stueck.art === 'text') {
    if (!b.gesperrt) b.text += stueck.text ?? ''
    b.status = null
  } else if (stueck.art === 'ersetze') {
    // Der Motor hat Gezeigtes als Nachdenken des Modells erkannt: Es gilt nur noch dieser Text.
    if (!b.gesperrt) b.text = stueck.text ?? ''
  } else if (stueck.art === 'ende') {
    b.zustand = 'fertig'
    b.status = null
    b.vollstaendig = stueck.vollstaendig !== false || b.gesperrt !== null
    b.sekunden = stueck.sekunden ?? null
  } else if (stueck.art === 'fehler') {
    b.zustand = 'fehler'
    b.status = null
    k.meldung = stueck.meldung ?? 'Die Antwort ist ausgeblieben.'
  }
  pruefeZiffern(b)
  if (b.zustand !== 'laeuft') {
    if (k.laeuft === id) k.laeuft = null
    if (!b.vollstaendig && b.text.trim() === '') b.zustand = 'fehler'
    k.zumEnde = true
    return neuZeichnen(document.activeElement?.id === 'lotse-frage' ? 'lotse-frage' : undefined)
  }
  // Während die Antwort läuft, nur das Gespräch erneuern — das Fragefeld behält Fokus und Inhalt.
  const alt = document.getElementById('lotse-verlauf')
  if (alt && k.kontext) {
    // Wer hochgerollt hat, um die Karten zu lesen, bleibt dort; sonst folgt die Ansicht dem Text.
    const unten = alt.scrollTop + alt.clientHeight >= alt.scrollHeight - 24
    const stelle = alt.scrollTop
    const neu = verlaufsliste(k.kontext, k.aktionen)
    alt.replaceWith(neu)
    neu.scrollTop = unten ? neu.scrollHeight : stelle
  } else neuZeichnen()
}

/**
 * Rollt zur jüngsten Antwort: ans Ende — oder, wenn sie höher ist als der sichtbare Teil (Karten und Schritte
 * vor dem Text der KI), an ihren Anfang. Wer „Warum?" fragt, liest zuerst den Befund.
 */
function rolleAnsEnde(): void {
  const liste = document.getElementById('lotse-verlauf')
  if (!liste) return
  const letzte = [...liste.querySelectorAll('.lotse-blase.antwort')].at(-1)
  if (letzte && letzte.getBoundingClientRect().height > liste.clientHeight - 16) liste.scrollTop += letzte.getBoundingClientRect().top - liste.getBoundingClientRect().top - 8
  else liste.scrollTop = liste.scrollHeight
}

// ── Zeichnen ─────────────────────────────────────────────────────────────────

/** Linienzeichnungen auf 24 × 24 — ein Pfad je Zeichen (wie in der Seitenleiste). */
const ZEICHEN = {
  person: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0',
  pruefung: 'M8 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1M9 3h6v4H9zM9 14l2 2 4-4',
  lupe: 'M11 18a7 7 0 1 0 0-14a7 7 0 0 0 0 14zM20 20l-4-4',
  akte: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
  praxis: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  hoch: 'M12 19V5M6 11l6-6 6 6',
  rechts: 'M9 6l6 6-6 6',
  unten: 'M5 9l7 7 7-7',
  plus: 'M12 5v14M5 12h14',
  zu: 'M6 6l12 12M18 6L6 18',
  haken: 'M5 12l5 5 9-10',
  halt: 'M7 7h10v10H7z',
} as const

function zeichen(name: keyof typeof ZEICHEN): SVGElement {
  const NS = 'http://www.w3.org/2000/svg'
  const bild = document.createElementNS(NS, 'svg')
  for (const [n, w] of Object.entries({ viewBox: '0 0 24 24', class: `lotse-zeichen ${name}`, 'aria-hidden': 'true' })) bild.setAttribute(n, w)
  const pfad = document.createElementNS(NS, 'path')
  pfad.setAttribute('d', ZEICHEN[name])
  bild.append(pfad)
  return bild
}

/** Woher ein Teil der Antwort stammt: aus den Daten des Programms — oder von der KI formuliert. */
const marke = (art: 'prog' | 'ki'): HTMLElement => h('span', { class: `lotse-marke ${art}`, title: art === 'prog' ? 'Aus den Daten des Programms (EBM, Regelwerk, Ihre Dateien) — nicht von der KI.' : 'Vom Sprachmodell auf diesem Rechner formuliert — aus den Angaben des Programms. Jede Ziffer darin wird gegen die Daten geprüft.' }, art === 'prog' ? 'Programmdaten' : '✦ von der KI formuliert')

/** Eine Zeile zum Aufklappen: links, was darin steht, rechts ein Stichwort (Fundstelle, Anzahl). */
function klappe(titel: string, rechts: string, inhalt: (Node | null)[], klasse = ''): HTMLElement {
  return h('details', { class: `lotse-klappe${klasse ? ` ${klasse}` : ''}` }, h('summary', {}, h('span', {}, titel), rechts ? h('small', {}, rechts) : null, zeichen('unten')), h('div', { class: 'lotse-klappinhalt' }, ...inhalt))
}

/** Eine kleine Zeile zum Aufklappen innerhalb einer Ziffernzeile („Details“, „2 andere Ziffern möglich“). */
function aufklapper(titel: string, inhalt: (Node | null)[], klasse = ''): HTMLElement {
  return h('details', { class: `lotse-auf${klasse ? ` ${klasse}` : ''}` }, h('summary', {}, titel, zeichen('unten')), ...inhalt)
}

/** Fett gesetzte Stellen (`**…**`) — mehr Auszeichnung zeigt der Lotse nicht. */
function inhalt(text: string): Node[] {
  const teile: Node[] = []
  for (const stueck of text.split(/(\*\*[^*]+\*\*)/g)) {
    if (stueck.startsWith('**') && stueck.endsWith('**') && stueck.length > 4) teile.push(h('strong', {}, stueck.slice(2, -2)))
    else if (stueck) teile.push(document.createTextNode(stueck))
  }
  return teile
}

function antworttext(text: string): HTMLElement[] {
  const bloecke: HTMLElement[] = []
  for (const block of text.split(/\n{2,}/)) {
    const zeilen = block.split('\n').filter((x) => x.trim() !== '')
    if (zeilen.length === 0) continue
    if (zeilen.every((x) => /^\s*[-•*]\s+/.test(x))) bloecke.push(h('ul', {}, ...zeilen.map((x) => h('li', {}, ...inhalt(x.replace(/^\s*[-•*]\s+/, ''))))))
    else for (const x of zeilen) bloecke.push(/^quelle:/i.test(x.trim()) ? h('p', { class: 'lotse-quelle' }, ...inhalt(x.trim())) : h('p', {}, ...inhalt(x.replace(/^#+\s*/, ''))))
  }
  return bloecke
}

const mal = (anzahl: number, gop: string) => (anzahl > 1 ? `${anzahl} × ${gop}` : gop)

/** „16,67 € laut EBM“ mal Anzahl → „33,34 €“ — oder nichts, wenn kein Betrag hinterlegt ist. */
function betrag(preis: string | null | undefined, anzahl = 1): string | null {
  const m = /^([\d.]+),(\d\d) €/.exec(preis ?? '')
  if (!m) return null
  const cent = (Number(m[1].replace(/\./g, '')) * 100 + Number(m[2])) * anzahl
  return `${(cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
}

/** Der runde Knopf, der eine Ziffer in die Auswahl nimmt — eingetragen ist damit noch nichts. */
function plusknopf(gop: string, anzahl: number, aktionen: Lotsenaktionen): HTMLElement {
  const was = `${mal(anzahl, gop)} in die Auswahl nehmen`
  return h('button', { class: 'lotse-plus', 'data-gop': gop, 'data-anzahl': anzahl, title: was, 'aria-label': was, click: () => aktionen.inAuswahl(gop, anzahl) }, zeichen('plus'))
}

/** Die Angaben einer Karte als kurze Zeilen: „Muss erbracht sein: …“. */
const angaben = (zeilen: readonly { name: string; wert: string }[]): HTMLElement => h('div', { class: 'lotse-detail' }, ...zeilen.map((z) => h('p', {}, h('b', {}, `${z.name}: `), z.wert)))

/**
 * Was das Programm zu Ziffern nachgeschlagen hat: je Ziffer eine Zeile mit Namen und Betrag — die Einzelheiten
 * (Legende, Häufigkeit, Fundstelle) liegen unter „Details“. Vorschläge der Regelprüfung haben ein Plus.
 */
function kartenliste(karten: readonly Faktenkarte[], uebernehmbar: ReadonlySet<string>, aktionen: Lotsenaktionen | null, offen = false): HTMLElement {
  return h(
    'div',
    { class: 'lotse-liste' },
    ...karten.map((karte) => {
      const geld = betrag(karte.zeilen.find((z) => z.name === 'Bewertung')?.wert)
      const plus = aktionen && uebernehmbar.has(karte.gop) ? plusknopf(karte.gop, 1, aktionen) : null
      const details = aufklapper('Details', [angaben(karte.zeilen)])
      if (offen || karten.length === 1) details.setAttribute('open', '')
      return h('div', { class: `lotse-zeile lotse-karte${plus ? '' : ' ohne-plus'}`, 'data-gop': karte.gop }, h('div', { class: 'lotse-kz' }, karte.gop ? h('span', { class: 'ziffer neutral' }, karte.gop) : null), h('span', { class: 'lotse-geld' }, geld ?? ''), plus, h('div', { class: 'lotse-name' }, karte.titel), details)
    })
  )
}

/** Die Schritte, die das Programm vorgibt — nummeriert, weil die Reihenfolge zählt. */
const schritte = (a: Anleitung): HTMLElement => h('ol', { class: 'lotse-schritte' }, ...a.schritte.map((x) => h('li', {}, h('span', {}, ...inhalt(x)))))

/** Die Dokumentationshilfe zu einer Ziffer: je Abschnitt, woher die Punkte stammen — zum Abhaken beim Blick in die Akte. */
function dokukarte(d: Dokumentationshilfe): HTMLElement {
  return h(
    'div',
    { class: 'lotse-doku', 'data-gop': d.gop },
    h('div', { class: 'lotse-titel' }, h('span', { class: 'ziffer neutral' }, d.gop), d.titel),
    ...d.abschnitte.flatMap((a) => [h('p', { class: 'lotse-doku-titel' }, a.titel, h('span', { class: 'lotse-doku-quelle' }, a.quelle)), h('ul', { class: `lotse-haken ${a.art}` }, ...a.punkte.map((x) => h('li', {}, x)))]),
    h('p', { class: 'fuss lotse-doku-fund' }, d.fundstelle)
  )
}

/** Wie viele Punkte die Legende verlangt — das Stichwort rechts an „Was gehört in die Akte?“. */
function pflichtpunkte(doku: readonly Dokumentationshilfe[]): string {
  const n = doku.flatMap((d) => d.abschnitte.filter((a) => a.art === 'erbracht' || a.art === 'dauer' || a.art === 'ausdruecklich')).reduce((s, a) => s + a.punkte.length, 0)
  return n === 0 ? '' : n === 1 ? '1 Pflichtpunkt' : `${n} Pflichtpunkte`
}

/** „Was gehört in die Akte?“ — die Liste aus Legende und Regelwerk, zum Aufklappen. */
const dokuklappe = (doku: readonly Dokumentationshilfe[]): HTMLElement => klappe(doku.length === 1 ? 'Was gehört in die Akte?' : `Was gehört für die ${doku.map((d) => d.gop).join(' und die ')} in die Akte?`, pflichtpunkte(doku), doku.map(dokukarte), 'lotse-dokumehr')

/** Die Patienten der Fällig-Liste zu einer Antwort — mit Namen, die nur hier in der Anzeige stehen. */
function personenteil(b: Beitrag, quelle: Praxisquelle | null): HTMLElement {
  const gesamt = b.personen.length + b.weiterePersonen
  const block = h('div', { class: 'lotse-personen' }, h('p', { class: 'lotse-merk' }, `${b.weiterePersonen > 0 ? `Die ersten ${b.personen.length} von ${gesamt.toLocaleString('de-DE')}` : gesamt === 1 ? 'Der Patient' : `Alle ${gesamt}`} · höchster Wert zuerst`))
  for (const p of b.personen) {
    const name = quelle?.name(p.patientennummer) || `Patientennummer ${p.patientennummer}`
    block.append(
      h(
        'div',
        { class: 'lotse-person', 'data-patient': p.patientennummer },
        h('div', { class: 'lotse-person-kopf' }, h('b', { 'data-geheim': true }, name), h('span', { class: 'fuss' }, `${p.alter} J.`), quelle ? h('button', { class: 'textknopf', title: 'Die Zifferneingabe mit diesem Patienten öffnen', click: () => {
            k.bezugHalten = true
            quelle.oeffnePatient(p.patientennummer)
          } }, 'Öffnen') : null),
        h('div', { class: 'lotse-person-posten' }, ...p.posten.slice(0, 5).map((x) => h('span', {}, h('span', { class: 'ziffer neutral' }, x.gop), x.titel)), p.posten.length > 5 ? h('span', { class: 'fuss' }, `+ ${p.posten.length - 5} weitere`) : null)
      )
    )
  }
  if (b.weiterePersonen > 0) block.append(h('p', { class: 'fuss' }, `… und ${b.weiterePersonen.toLocaleString('de-DE')} weitere im Reiter „Fällig-Liste“ (hier stehen höchstens ${MAX_PERSONEN}).`))
  return block
}

/**
 * Eine Ziffer zu einer beschriebenen Leistung: Ziffer, wofür, Betrag und das Plus zum Übernehmen. Was die Legende
 * verlangt und was in die Akte gehört, liegt unter „Details“; passen weitere Ziffern, stehen sie unter `andere`.
 */
function trefferzeile(t: Leistungstreffer, wofuer: string | null, kontext: Lotsenkontext, aktionen: Lotsenaktionen | null, andere: HTMLElement | null = null): HTMLElement {
  const f = t.fakten
  // „Schon da" richtet sich nach der Lage beim Zeichnen: Ein Klick auf das Plus ändert sie.
  const nummer = t.gop.slice(0, 5)
  const inAuswahl = kontext.auswahl.some((a) => a.gop.slice(0, 5) === nummer)
  const heute = kontext.patient?.heute.some((g) => g.slice(0, 5) === nummer) ?? false
  const plus = aktionen && !t.einwand && !heute && !inAuswahl && t.varianten.length === 0 ? plusknopf(t.gop, t.anzahl, aktionen) : null
  const zeilen = [
    f.obligat ? { name: 'Muss erbracht sein', wert: f.obligat } : null,
    f.dauer ? { name: 'Dauer', wert: f.dauer } : null,
    f.hoechstzahl ? { name: 'Häufigkeit', wert: f.hoechstzahl } : null,
    f.alter ? { name: 'Alter', wert: f.alter } : null,
    f.preis ? { name: 'Bewertung', wert: t.anzahl > 1 ? `${f.preis} je Ansatz` : f.preis } : null,
    { name: 'Fundstelle', wert: f.fundstelle },
  ].filter((z): z is { name: string; wert: string } => z !== null)
  const doku = dokumentation(t.gop, kontext.region)
  const zeile = h(
    'div',
    { class: `lotse-zeile lotse-treffer${wofuer === null ? ' neben' : ' lotse-leistung'}${t.einwand ? ' einwand' : ''}${plus ? '' : ' ohne-plus'}`, 'data-gop': t.gop },
    h('div', { class: 'lotse-kz' }, h('span', { class: 'ziffer neutral' }, mal(t.anzahl, t.gop)), wofuer ? h('span', { class: 'fuer' }, wofuer) : null),
    h('span', { class: 'lotse-geld' }, betrag(f.preis, t.anzahl) ?? ''),
    plus,
    h('div', { class: 'lotse-name' }, t.titel)
  )
  if (t.rechnung) zeile.append(h('p', { class: 'fuss lotse-rechnung' }, `${t.rechnung}${t.anzahl > 1 ? ` — das ergibt ${t.anzahl}-mal.` : '.'}`))
  if (t.einwand) zeile.append(h('p', { class: 'lotse-achtung' }, t.einwand))
  else if (heute) zeile.append(h('p', { class: 'fuss lotse-schon' }, 'Steht heute schon bei diesem Patienten.'))
  else if (inAuswahl) zeile.append(h('p', { class: 'fuss lotse-schon gut' }, '✓ Steht in der Auswahl.'))
  // Impfziffern mit Buchstaben für die Dosis: Die Praxis wählt, welche gegeben wurde.
  if (aktionen && !t.einwand && !heute && t.varianten.length > 0) zeile.append(h('div', { class: 'lotse-aktionen' }, ...t.varianten.map((v) => h('button', { class: 'knopf klein', title: `${v.gop} in die Auswahl nehmen`, click: () => aktionen.inAuswahl(v.gop, 1) }, `+ ${v.gop} · ${v.name}`))))
  zeile.append(aufklapper('Details', [angaben(zeilen), doku ? h('div', { class: 'lotse-klappen innen' }, dokuklappe([doku])) : null]))
  if (andere) zeile.append(andere)
  return zeile
}

/** Wie viele der beschriebenen Leistungen eine Ziffer bekommen haben — die Überschrift der Zuordnung. */
function zuordnungssatz(z: Leistungszuordnung): string {
  const mit = z.teile.filter((t) => t.treffer.length > 0).length
  const alle = z.teile.length
  if (alle === 1) return mit === 1 ? 'Leistung zugeordnet' : 'Leistung nicht zugeordnet'
  return mit === alle ? `Alle ${alle} Leistungen zugeordnet` : `${mit} von ${alle} Leistungen zugeordnet`
}

/** Die Zuordnung einer Beschreibung: je Leistung eine Zeile mit der passendsten Ziffer — und was nicht zugeordnet wurde. */
function leistungsliste(z: Leistungszuordnung, kontext: Lotsenkontext, aktionen: Lotsenaktionen | null): HTMLElement[] {
  const kurz = (titel: string) => (titel.length > 50 ? `${titel.slice(0, 50).replace(/\s+\S*$/, '')} …` : titel)
  const weitere = (teil: Leistungsteil) => (teil.weitere.length > 0 ? h('p', { class: 'fuss' }, `Weitere zum Stichwort: ${teil.weitere.map((w) => `${w.gop} ${kurz(w.titel)}`).join(' · ')}`) : null)
  const liste = h('div', { class: 'lotse-liste lotse-leistungen' })
  for (const teil of z.teile) {
    if (teil.treffer.length === 0) {
      liste.append(h('div', { class: 'lotse-zeile offen lotse-leistung lotse-offen', role: 'note' }, h('b', {}, `„${teil.text}“: `), 'nicht zugeordnet — keine Ziffer im hinterlegten EBM'))
      continue
    }
    const rest = teil.treffer.slice(1)
    const andere =
      rest.length > 0
        ? aufklapper(rest.length === 1 ? '1 andere Ziffer möglich' : `${rest.length} andere Ziffern möglich`, [h('p', { class: 'fuss lotse-wahl' }, 'Die Legende entscheidet, welche zutrifft:'), ...rest.map((t) => trefferzeile(t, null, kontext, aktionen)), weitere(teil)], 'lotse-andere')
        : teil.weitere.length > 0
          ? aufklapper('Weitere Ziffern zum Stichwort', [weitere(teil)], 'lotse-andere')
          : null
    liste.append(trefferzeile(teil.treffer[0], teil.text, kontext, aktionen, andere))
  }
  return [liste, ...z.ausschluesse.map((a) => h('p', { class: 'lotse-achtung lotse-ausschluss', role: 'note' }, ...inhalt(`Achtung: ${a}`)))]
}

/** „Quelle: Reiter „Bilanz“ (…)“ → „Reiter „Bilanz““ — das Stichwort rechts an der Klappe. */
function quellenkurz(text: string): string {
  const m = /^Quelle:\s*(.+)$/im.exec(text)
  if (!m) return ''
  const kurz = m[1].split(/\s*[(,]/)[0].trim()
  return kurz.length > 30 ? '' : kurz
}

/** Der Balken zur Kennzahl: bisher (kräftig) und hochgerechnet auf das Quartalsende (blass). */
function kennbalken(z: Kennzahl): HTMLElement | null {
  if (z.anteil === undefined) return null
  const prozent = (anteil: number) => `${Math.max(0, Math.min(100, Math.round(anteil * 100)))}%`
  const ueber = z.anteil > 1
  const bisher = h('i', { class: ueber ? 'rot' : '' })
  // Über die Stil-Schnittstelle gesetzt, nicht als Attribut — das erlaubt die Inhaltsrichtlinie der Seite.
  bisher.style.width = prozent(z.anteil)
  const hoch = z.hochAnteil != null && z.hochAnteil > z.anteil ? h('i', { class: `hoch${z.hochAnteil > 1 ? ' rot' : ''}` }) : null
  if (hoch) hoch.style.width = prozent(z.hochAnteil!)
  return h('div', { class: 'lotse-kennbalken', role: 'img', 'aria-label': `${Math.round(z.anteil * 100)} % der Grenze${z.hochAnteil != null ? `, hochgerechnet ${Math.round(z.hochAnteil * 100)} %` : ''}` }, hoch, bisher)
}

/** Eine Antwort — überall gleich gebaut: das Ergebnis, sein Knopf, dann die Einzelheiten zum Aufklappen. */
function antwortkasten(b: Beitrag, kontext: Lotsenkontext, aktionen: Lotsenaktionen | null, quelle: Praxisquelle | null): HTMLElement {
  const kasten = h('div', { class: 'lotse-blase antwort' })
  const laeuft = b.zustand === 'laeuft'
  const klappen: HTMLElement[] = []
  // Eine Marke je Antwort für das, was aus den Daten stammt — am ersten Teil, der es tut.
  let gesetzt = b.ohneDaten
  const prog = (): HTMLElement | null => (gesetzt ? null : ((gesetzt = true), marke('prog')))
  const oben = (...teile: (Node | null)[]): HTMLElement => h('div', { class: 'lotse-oben' }, h('div', { class: 'lotse-oben-text' }, ...teile), prog())
  const vorgeschlagen = (gop: string) => kontext.vorschlaege.some((v) => v.gop === gop)
  // Was das Programm selbst schreibt: das Ergebnis offen, Grundlage und Quelle zum Aufklappen.
  const { kern, mehr } = b.ohneModell && !b.textDanach ? gliedere(b.text, b.kernabsaetze) : { kern: '', mehr: '' }
  // Neben den Schritten des Programms sagt die KI nicht, was zu tun ist: Ihre Aufforderungen fallen weg.
  const kiText = b.ohneModell ? '' : b.anleitung ? ohneAufforderungen(b.text) : b.text
  let aufklapptext = mehr

  if (b.erklaert) {
    // ── „Erklären“ an einem Vorschlag ──
    const v = kontext.vorschlaege.find((x) => x.gop === b.erklaert)
    const preis = preistext(b.erklaert)
    kasten.append(h('div', { class: 'lotse-gop' }, h('span', { class: 'ziffer neutral' }, b.erklaert), h('b', {}, v ? v.titel.replace(/^[^·]*·\s*/, '') : 'Erklärung'), h('span', { class: 'lotse-geld' }, betrag(preis) ?? '')))
    if (v) {
      const g = vorschlagsgruende(v.text)
      kasten.append(g ? h('ul', { class: 'lotse-gruende' }, ...g.gruende.map((x) => h('li', {}, zeichen('haken'), h('span', {}, x)))) : h('p', {}, v.text))
      kasten.append(h('p', { class: 'lotse-markenzeile' }, prog(), 'Festgestellt von der Regelprüfung'))
      klappen.push(
        klappe('Wortlaut und Fundstelle', v.fundstelle.length > 26 ? '' : v.fundstelle, [
          angaben([
            { name: 'Geprüft von', wert: 'der Regelprüfung des Programms (nicht von der KI)' },
            { name: 'Ergebnis', wert: v.text },
            { name: 'Fundstelle', wert: v.fundstelle },
            ...(preis ? [{ name: 'Bewertung', wert: preis }] : []),
          ]),
        ])
      )
    }
  } else if (b.warum) {
    // ── „Warum?“ an einem Hinweis der Prüfung ──
    const karte = b.karten[0]
    const wert = (name: string) => karte?.zeilen.find((z) => z.name === name)?.wert ?? ''
    if (karte) {
      const [art, ...titel] = karte.titel.split(' · ')
      kasten.append(h('div', { class: 'lotse-gop lotse-warum' }, karte.gop ? h('span', { class: 'ziffer neutral' }, karte.gop) : null, h('b', {}, titel.join(' · ') || art)))
      kasten.append(h('p', { class: 'lotse-befund' }, wert('Aufgefallen')))
      const fund = wert('Fundstelle')
      klappen.push(klappe('Welche Regel gilt?', fund.length > 26 ? '' : fund, [angaben([...(titel.length > 0 ? [{ name: 'Art des Hinweises', wert: art }] : []), { name: 'Die Regel', wert: wert('Die Regel') }, { name: 'Fundstelle', wert: fund }])], 'lotse-regel'))
    } else kasten.append(...antworttext(b.text))
  } else {
    // ── Frage, Praxisfrage, beschriebene Leistung ──
    const absaetze = kern.split(/\n\n/).filter((a) => a !== '')
    if (b.kennzahl) {
      // Die gesuchte Zahl groß; der Satz dazu liegt mit Grundlage und Quelle unter „Wie wird gerechnet?“.
      kasten.append(h('p', { class: 'lotse-gross' }, b.kennzahl.wert), oben(h('p', { class: 'lotse-merk lotse-kenntext' }, b.kennzahl.text)))
      const balken = kennbalken(b.kennzahl)
      if (balken) kasten.append(balken)
      kasten.append(...antworttext(absaetze.slice(1).join('\n\n')))
      aufklapptext = [absaetze[0], mehr].filter(Boolean).join('\n\n')
    } else if (b.leistung) {
      kasten.append(oben(h('p', { class: 'lotse-satz' }, zuordnungssatz(b.leistung))))
      aufklapptext = [kern, mehr].filter(Boolean).join('\n\n')
    } else if (absaetze.length > 0) {
      const [erster, ...rest] = antworttext(kern)
      kasten.append(b.ohneDaten ? erster : oben(erster), ...rest)
    }
    if (b.personen.length > 0) kasten.append(personenteil(b, quelle))
    if (b.leistung) kasten.append(...leistungsliste(b.leistung, kontext, aktionen), h('p', { class: 'lotse-merk' }, 'Welche Ziffer zutrifft, entscheidet, was erbracht und in der Akte dokumentiert ist.'))
    if (b.karten.length > 0) {
      const zahlen = b.karten.filter((x) => x.gop === '')
      const ziffern = b.karten.filter((x) => x.gop !== '')
      // Die Zahlen eines Reiters stehen offen da — sie sind die Antwort.
      // Was schon groß darübersteht, steht nicht noch einmal in der Liste.
      for (const x of zahlen) kasten.append(h('dl', { class: 'lotse-werte', 'aria-label': x.titel }, ...x.zeilen.filter((z) => z.wert !== b.kennzahl?.wert).flatMap((z) => [h('dt', {}, z.name), h('dd', {}, z.wert)])))
      if (ziffern.length > 0) {
        const m = prog()
        if (m) kasten.append(h('div', { class: 'lotse-oben' }, h('div', { class: 'lotse-oben-text lotse-merk' }, ziffern.length === 1 ? 'Im hinterlegten EBM steht dazu:' : 'Im hinterlegten EBM stehen dazu:'), m))
        // Hat das Modell nichts beizutragen (nicht geladen, Antwort verworfen), stehen die Angaben offen da.
        kasten.append(kartenliste(ziffern, new Set(b.thema.praxis ? [] : b.uebernehmbar.filter(vorgeschlagen)), aktionen, b.gesperrt !== null && ziffern.length <= 2))
      }
    }
    if (b.doku.length > 0 && b.thema.doku) kasten.append(h('div', { class: 'lotse-dokuliste' }, ...b.doku.map(dokukarte)))
  }

  if (b.anleitung) kasten.append(oben(h('h3', { class: 'lotse-zwischen' }, b.anleitung.titel)), schritte(b.anleitung))
  if (b.hinweis) kasten.append(h('p', { class: 'fuss lotse-hinweis' }, b.hinweis))

  // Was die KI dazu formuliert — als solches benannt, abgesetzt von den Daten des Programms.
  if (!b.ohneModell && (kiText.trim() !== '' || laeuft)) {
    kasten.append(h('div', { class: 'lotse-ki' }, marke('ki'), ...antworttext(kiText), laeuft ? h('p', { class: 'lotse-status' }, h('span', { class: 'lotse-punkte', 'aria-hidden': 'true' }), b.status ?? 'Schreibt …') : null))
  } else if (laeuft) kasten.append(h('p', { class: 'lotse-status', id: b.rechnet ? 'lotse-rechnet' : undefined }, h('span', { class: 'lotse-punkte', 'aria-hidden': 'true' }), b.status ?? 'Schreibt …'))
  // Ohne Sprachmodell: ein Satz, was mit Modell dazukäme — klein, unter dem, was feststeht.
  if (b.ohneModell && b.textDanach) kasten.append(...antworttext(b.text).map((p) => (p.classList.add('lotse-merk'), p)))

  if (b.gesperrt) {
    kasten.append(
      h(
        'p',
        { class: 'lotse-achtung lotse-gesperrt', role: 'note' },
        b.gesperrt.length === 0
          ? `Die KI hat hier nur die Angaben des Programms abgeschrieben, statt zu antworten. Ihre Antwort wird deshalb nicht gezeigt. ${b.karten.length > 0 ? 'Verlässlich sind die Angaben oben.' : 'Bitte fragen Sie noch einmal, am besten mit der Ziffer.'}`
          : `Die KI hat ${b.gesperrt.length === 1 ? 'eine Ziffer' : 'Ziffern'} genannt (${b.gesperrt.join(', ')}), die nicht in den Daten des Programms zu dieser Frage ${b.gesperrt.length === 1 ? 'steht' : 'stehen'}. Ihre Antwort wird deshalb nicht gezeigt. ${b.karten.length > 0 ? 'Verlässlich sind die Angaben oben.' : 'Bitte fragen Sie mit dem Namen der Leistung oder mit der Ziffer.'}`
      )
    )
  }
  if (b.zustand === 'fehler' && b.text === '' && !b.gesperrt) kasten.append(h('p', { class: 'fuss' }, b.anleitung ? 'Die Zusammenfassung der KI ist ausgeblieben — Befund, Regel und Schritte oben gelten.' : 'Keine Antwort.'))

  if (b.zustand === 'fertig') {
    if (!b.vollstaendig && !b.gesperrt) kasten.append(h('p', { class: 'fuss' }, 'Abgebrochen.'))
    if (b.erklaert) kasten.append(h('p', { class: 'lotse-merk' }, 'Nur ansetzen, was heute erbracht und in der Akte dokumentiert ist.'))
    // Der Knopf zum Ergebnis: Ziffern der Regelprüfung, die nicht schon ein Plus in ihrer Zeile haben.
    const mitPlus = new Set(b.erklaert || b.warum ? [] : b.karten.map((x) => x.gop))
    const ziffern = b.thema.praxis ? [] : [...new Set([...(b.erklaert && vorgeschlagen(b.erklaert) ? [b.erklaert] : []), ...b.uebernehmbar.filter(vorgeschlagen), ...(b.leistung ? [] : vorgeschlageneInAntwort(b.text, kontext))])].filter((g) => !mitPlus.has(g))
    if (aktionen && ziffern.length > 0) kasten.append(h('div', { class: 'lotse-aktionen' }, ...ziffern.map((gop) => h('button', { class: `knopf haupt lotse-haupt${ziffern.length > 1 ? ' klein' : ''}`, 'data-gop': gop, click: () => aktionen.inAuswahl(gop) }, `+ ${gop} in die Auswahl`))))
    const reiter = b.reiter
    if (reiter && quelle) kasten.append(h('div', { class: 'lotse-aktionen' }, h('button', { class: 'knopf lotse-haupt zweit lotse-zum-reiter', 'data-reiter': reiter, click: () => quelle.zumReiter(reiter) }, `Reiter „${REITERTITEL[reiter]}“ öffnen`)))
  }

  if (!laeuft) {
    // Was man nur manchmal braucht, liegt zum Aufklappen darunter.
    if (b.doku.length > 0 && !b.thema.doku) klappen.push(dokuklappe(b.doku))
    if (b.nachschlag.length > 0) klappen.push(klappe('Was verlangt die Legende?', b.nachschlag.map((x) => x.gop).join(' · '), [kartenliste(b.nachschlag, new Set(), null, true)], 'lotse-nachschlag'))
    if (aufklapptext.trim() !== '') klappen.push(klappe(b.kennzahl || b.reiter ? 'Wie wird gerechnet?' : 'Grundlage und Quelle', quellenkurz(aufklapptext), antworttext(aufklapptext), 'lotse-grundlage'))
    if (klappen.length > 0) kasten.append(h('div', { class: 'lotse-klappen' }, ...klappen))
    if (!b.ohneModell && b.sekunden) kasten.append(h('p', { class: 'lotse-zeit' }, `Antwort in ${b.sekunden} Sek. · auf diesem Rechner`))
  }
  return kasten
}

function verlaufsliste(kontext: Lotsenkontext, aktionen: Lotsenaktionen | null): HTMLElement {
  const liste = h('div', { id: 'lotse-verlauf', class: 'lotse-verlauf', 'aria-live': 'polite' })
  for (const b of k.verlauf) {
    if (b.rolle === 'nutzer') {
      // Beim Erklären und beim „Warum?" steht die Frage als Überschrift der Antwort — keine eigene Blase.
      if (!b.erklaert && !b.warum) liste.append(h('div', { class: 'lotse-blase frage' }, b.text))
      continue
    }
    liste.append(antwortkasten(b, kontext, aktionen, k.praxis))
  }
  return liste
}

function ladeteil(s: KiStand): HTMLElement {
  const fuellung = h('span', { class: 'fuellung' })
  // Über die Stil-Schnittstelle gesetzt, nicht als Attribut — das erlaubt die Inhaltsrichtlinie der Seite.
  fuellung.style.width = `${s.prozent}%`
  return h(
    'div',
    { id: 'lotse-laden', class: 'lotse-laden' },
    h('div', { class: 'balken', role: 'progressbar', 'aria-label': 'Download des Sprachmodells', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(s.prozent) }, fuellung),
    h('p', { class: 'fuss' }, `Sprachmodell lädt: ${GB(s.geladen)} von ${GB(s.gesamt)} · ${s.prozent} %`)
  )
}

/**
 * Ohne Sprachmodell: eine Zeile, die das Laden anbietet. Der Lotse bleibt benutzbar — was in den Daten des
 * Programms feststeht, braucht kein Sprachmodell.
 */
function modellzeile(s: KiStand, amAnfang: boolean): HTMLElement {
  const bruecke = window.ziffernlotse
  const wo = `${s.modell} (${GB(s.gesamt)}, ${s.herkunft}). Es läuft vollständig auf diesem Rechner, ohne Internet; dabei werden keine Daten gesendet. Empfohlen: 8 GB Arbeitsspeicher.`
  if (s.zustand === 'laedt') {
    return h('div', { class: 'lotse-modell laedt', title: wo }, ladeteil(s), h('button', { class: 'knopf klein', title: 'Der Download setzt später dort fort.', click: () => void bruecke?.ki.ladenAbbrechen() }, 'Anhalten'))
  }
  const fort = s.geladen > 0
  return h(
    'div',
    { class: `lotse-modell${amAnfang ? '' : ' kurz'}`, title: wo },
    s.zustand === 'fehler' && s.meldung ? h('p', { class: 'fehler', role: 'alert' }, s.meldung) : null,
    h(
      'div',
      { class: 'lotse-modellzeile' },
      h('span', {}, fort ? `Sprachmodell: Download fortsetzen (${GB(s.gesamt - s.geladen)} fehlen)` : amAnfang ? `Für ausformulierte Antworten: Sprachmodell einmalig laden (${GB(s.gesamt)})` : `Ausformulierte Antworten: Sprachmodell laden (${GB(s.gesamt)})`),
      h(
        'button',
        {
          id: 'lotse-einrichten',
          class: 'knopf klein',
          click: () => {
            if (k.stand) k.stand = { ...k.stand, zustand: 'laedt', meldung: null }
            neuZeichnen()
            void bruecke?.ki.laden()
          },
        },
        fort ? 'Fortsetzen' : 'Laden'
      )
    ),
    amAnfang ? h('p', { class: 'lotse-fein' }, 'Der Lotse antwortet auch ohne: aus den Daten des Programms. Das Sprachmodell läuft danach ohne Internet auf diesem Rechner.') : null
  )
}

/** Ein Einstieg der Startansicht: Zeichen, Titel, eine Zeile dazu — ein Klick führt hin. */
function kachel(id: string, bild: keyof typeof ZEICHEN, titel: string, unter: string, klick: (() => void) | null, mehr: Node | null = null): HTMLElement {
  const innen = [h('i', { 'aria-hidden': 'true' }, zeichen(bild)), h('span', { class: 'lotse-kacheltext' }, h('b', {}, titel), h('small', {}, unter)), klick ? zeichen('rechts') : null]
  if (klick && !mehr) return h('button', { id, class: 'lotse-kachel', click: klick }, ...innen)
  return h('div', { id, class: 'lotse-kachel fest' }, ...innen, mehr)
}

/**
 * Der Anfang eines Gesprächs: vier Einstiege statt eines Erklärtextes — Leistung beschreiben, Vorschläge für
 * den Patienten (in der Prüfung: „Warum?“ an jedem Hinweis), Dokumentation, die eigene Praxis.
 */
function startansicht(kontext: Lotsenkontext, frage: (text: string) => void): HTMLElement {
  const inPruefung = kontext.ort === 'pruefung'
  const feld = () => document.getElementById('lotse-frage') as HTMLTextAreaElement | null
  const gop = kontext.auswahl[0]?.gop ?? kontext.vorschlaege[0]?.gop ?? null
  const n = kontext.vorschlaege.length
  const zumPatienten = !kontext.patient
    ? 'Erst oben einen Patienten wählen'
    : kontext.vorschlagslage === 'ohneDaten'
      ? 'Ohne Geburtsdatum gibt es keine Vorschläge'
      : n === 0
        ? 'Die Regelprüfung findet heute nichts Zusätzliches'
        : `${n} ${n === 1 ? 'Vorschlag' : 'Vorschläge'} aus der Vorgeschichte`
  const kacheln: HTMLElement[] = [
    inPruefung
      ? kachel('lotse-start-warum', 'pruefung', 'Hinweis erklären', '„Warum?“ an jeder Zeile der Liste: Befund, Regel und Schritte', null)
      : kachel('lotse-start-patient', 'person', 'Was geht bei diesem Patienten?', zumPatienten, () => frage(PATIENTENFRAGE)),
    kachel('lotse-start-leistung', 'lupe', 'Leistung beschreiben', '„Hausbesuch, 20 Minuten Gespräch“', () => {
      k.modus = 'leistung'
      neuZeichnen('lotse-frage')
    }),
    kachel('lotse-start-akte', 'akte', 'Was gehört in die Akte?', gop ? `Dokumentation zur ${gop}` : 'Dokumentation zu einer Ziffer', () => {
      if (gop) return frage(aktenfrage(gop))
      // Ohne Ziffer in Auswahl und Vorschlägen: Die Frage steht im Feld, es fehlt nur die Ziffer.
      k.modus = 'frage'
      k.frage = 'Was gehört in die Akte für die Ziffer '
      neuZeichnen('lotse-frage')
      requestAnimationFrame(() => feld()?.setSelectionRange(k.frage.length, k.frage.length))
    }),
  ]
  // In der Zifferneingabe steht „Leistung beschreiben“ zuerst — das ist dort der häufigste Weg.
  if (!inPruefung) kacheln.unshift(...kacheln.splice(1, 1))
  if (k.praxis) {
    const chip = (titel: string, text: string) => h('button', { title: text, click: () => frage(text) }, titel)
    kacheln.push(kachel('lotse-start-praxis', 'praxis', 'Meine Praxis', 'Zahlen aus den Reitern', null, h('span', { class: 'lotse-chips' }, chip('Prüfzeit', PRAXISBEISPIELE.pruefzeit), chip('Fällig-Liste', PRAXISBEISPIELE.vorsorge), chip('Bilanz', PRAXISBEISPIELE.bilanz))))
  }
  // Beispielfragen, die über die Einstiege hinausgehen — passend zur Lage.
  const schon = new Set<string>([PATIENTENFRAGE, ...Object.values(PRAXISBEISPIELE)])
  const beispiele = beispielfragen(kontext, { mitModell: k.stand?.zustand === 'bereit', mitPraxis: false })
    .filter((f) => !schon.has(f) && !(gop && f === aktenfrage(gop)))
    .slice(0, 2)
  return h(
    'div',
    { id: 'lotse-start', class: 'lotse-start' },
    h('h3', {}, 'Womit kann ich helfen?'),
    h('div', { class: 'lotse-kacheln' }, ...kacheln),
    beispiele.length > 0 ? h('div', { class: 'lotse-schnell', id: 'lotse-schnell', role: 'group', 'aria-label': 'Beispielfragen' }, h('span', { class: 'lotse-schnell-titel' }, 'Oder fragen Sie zum Beispiel:'), ...beispiele.map((f) => h('button', { click: () => frage(f) }, f))) : null
  )
}

/** Zwei, drei Fragen zum Anklicken, die an die letzte Antwort anschließen. */
function anschluss(kontext: Lotsenkontext): string[] {
  const letzte = [...k.verlauf].reverse().find((b) => b.rolle === 'assistent')
  if (!letzte || letzte.zustand !== 'fertig') return []
  return anschlussfragen(kontext, letzte.thema, k.verlauf.filter((b) => b.rolle === 'nutzer').map((b) => b.text), { mitModell: k.stand?.zustand === 'bereit', mitPraxis: k.praxis !== null })
}

/** Worauf sich das Gespräch bezieht — eine Zeile unter dem Kopf. Nur zur Anzeige, nichts davon geht an das Modell. */
export interface Lotsenbezug {
  art: 'patient' | 'pruefung'
  /** Der Patient, wie er im Programm heißt — oder „Prüfung 4/2026“. */
  fett: string
  /** Was dazugehört: der Behandlungstag, in der Prüfung der Patient des offenen Fensters. */
  rest: string
}

/** Die Spalte. `aktionen`: `null`, wo es keine Auswahl gibt (Prüfung). */
export function lotsenspalte(kontext: Lotsenkontext, schluessel: string, bezug: Lotsenbezug, aktionen: Lotsenaktionen | null, praxis: Praxisquelle | null = null): HTMLElement | null {
  if (!k.offen) return null
  k.kontext = kontext
  k.praxis = praxis
  k.aktionen = aktionen
  // Das Gespräch wird bei jedem Zeichnen neu gebaut — die Rollstelle bleibt, nach einer neuen Frage oder Antwort geht es ans Ende.
  const rollstand = document.getElementById('lotse-verlauf')?.scrollTop ?? 0
  // Was aufgeklappt war, bleibt es — auch wenn ein Klick auf ein Plus die Spalte neu zeichnet.
  const offene = [...(document.getElementById('lotse-verlauf')?.querySelectorAll('details') ?? [])].map((d) => d.open)
  requestAnimationFrame(() => {
    const liste = document.getElementById('lotse-verlauf')
    if (liste) liste.scrollTop = rollstand
    if (k.zumEnde) rolleAnsEnde()
    k.zumEnde = false
  })
  setzeBezug(schluessel)
  const bruecke = window.ziffernlotse
  const s = k.stand
  const laeuft = k.laeuft !== null
  const leer = k.verlauf.length === 0
  const neu = () => {
    k.verlauf = []
    k.meldung = null
    k.modus = 'frage'
    neuZeichnen('lotse-frage')
  }
  const spalte = h(
    'aside',
    { id: 'lotse', class: `lotse${leer ? ' am-anfang' : ''}`, 'aria-label': 'KI-Lotse' },
    h(
      'header',
      { class: 'lotse-kopf' },
      h('h2', {}, '✦ KI-Lotse'),
      h('span', { class: 'lotse-lokal', title: 'Läuft auf diesem Rechner, ohne Internet: Keine Patientendaten verlassen den PC. Antworten stützen sich nur auf die Daten des Programms; jede Ziffer in einer Antwort der KI wird dagegen geprüft.' }, h('i', { 'aria-hidden': 'true' }), 'offline auf diesem Rechner'),
      !leer && !laeuft ? h('button', { id: 'lotse-neu', class: 'lotse-kopfknopf', title: 'Neues Gespräch beginnen', click: neu }, zeichen('plus'), 'Neu') : null,
      h('button', { class: 'lotse-kopfknopf lotse-zu', 'aria-label': 'KI-Lotse schließen', title: 'Schließen', click: () => schalteLotse() }, zeichen('zu'))
    ),
    h('div', { class: 'lotse-bezug' }, zeichen(bezug.art === 'pruefung' ? 'pruefung' : 'person'), h('span', {}, h('b', {}, bezug.fett), bezug.rest ? ` · ${bezug.rest}` : ''))
  )
  if (!bruecke || !s) {
    spalte.append(h('div', { class: 'lotse-innen' }, h('p', { class: 'hinweis ohne' }, 'Der KI-Lotse steht in dieser Umgebung nicht zur Verfügung.')))
    return spalte
  }
  const anlass = (text: string): Anlass => (k.modus === 'leistung' ? { art: 'leistung', text } : { art: 'frage', text })
  const frage = (text: string) => stelle({ art: 'frage', text }, kontext)

  if (leer) spalte.append(startansicht(kontext, frage))
  else {
    const liste = verlaufsliste(kontext, aktionen)
    liste.querySelectorAll('details').forEach((d, i) => {
      if (offene[i]) d.open = true
    })
    if (!laeuft) {
      // Unter der letzten Antwort: was sich anschließend fragen lässt — und der Weg, ein Stichwort doch als Leistung zu lesen.
      const letzteFrage = [...k.verlauf].reverse().find((b) => b.rolle === 'nutzer')
      // Was schon als Klappe unter der Antwort liegt („Was gehört in die Akte?“), steht nicht noch einmal als Frage da.
      const letzte = [...k.verlauf].reverse().find((b) => b.rolle === 'assistent')
      const schonDa = new Set((letzte && !letzte.thema.doku ? letzte.doku : []).map((d) => aktenfrage(d.gop)))
      const fragen = anschluss(kontext).filter((f) => !schonDa.has(f))
      const umdeuten = letzteFrage?.alsLeistung ? h('button', { id: 'lotse-als-leistung', class: 'umdeuten', title: 'Den Text als Beschreibung erbrachter Leistungen lesen und die Ziffern dazu nennen', click: () => stelle({ art: 'leistung', text: letzteFrage.text }, kontext) }, 'Als Leistung zuordnen') : null
      if (fragen.length > 0 || umdeuten) liste.append(h('div', { class: 'lotse-schnell anschluss', id: 'lotse-schnell', role: 'group', 'aria-label': 'Fragen, die anschließen' }, umdeuten, ...fragen.map((f) => h('button', { click: () => frage(f) }, f))))
    }
    spalte.append(liste)
  }
  if (k.meldung) spalte.append(h('p', { class: 'fehler lotse-meldung', role: 'alert' }, k.meldung))
  // Ohne Sprachmodell bleibt der Lotse benutzbar; das Laden steht als eine Zeile über dem Feld.
  if (s.zustand !== 'bereit') spalte.append(modellzeile(s, leer))

  const beschreiben = k.modus === 'leistung'
  const passeHoeheAn = (f: HTMLTextAreaElement) => {
    // Das Feld wächst mit dem Text — über die Stil-Schnittstelle, das erlaubt die Inhaltsrichtlinie der Seite.
    f.style.height = 'auto'
    f.style.height = `${Math.min(f.scrollHeight, 132)}px`
  }
  const feld = h('textarea', {
    id: 'lotse-frage',
    rows: 1,
    maxlength: 1500,
    placeholder: beschreiben ? 'Was haben Sie gemacht? z. B. Hausbesuch, 20 Minuten Gespräch' : kontext.ort === 'pruefung' ? 'Frage zu einer Ziffer oder Regel …' : 'Fragen oder Leistung beschreiben …',
    'aria-label': beschreiben ? 'Erbrachte Leistungen beschreiben' : 'Frage an den KI-Lotsen oder Beschreibung erbrachter Leistungen',
    input: (e) => {
      k.frage = (e.target as HTMLTextAreaElement).value
      passeHoeheAn(e.target as HTMLTextAreaElement)
    },
    keydown: (e) => {
      const t = e as KeyboardEvent
      // Eingabetaste schickt ab; mit Umschalt gibt es eine neue Zeile.
      if (t.key === 'Enter' && !t.shiftKey) {
        e.preventDefault()
        if (k.frage.trim()) stelle(anlass(k.frage), kontext)
      }
    },
  }) as HTMLTextAreaElement
  feld.value = k.frage
  if (k.frage.includes('\n') || k.frage.length > 40) requestAnimationFrame(() => passeHoeheAn(feld))
  spalte.append(
    h(
      'div',
      { class: 'lotse-eingabe' },
      // Ausdrücklich eine Beschreibung (Einstieg „Leistung beschreiben“): gilt für diese eine Eingabe.
      beschreiben
        ? h('div', { class: 'lotse-modus', id: 'lotse-modus-leistung' }, h('span', {}, 'Leistung beschreiben: Der Lotse nennt die Ziffern dazu.'), h('button', { class: 'lotse-modus-zu', 'aria-label': 'Doch eine Frage stellen', title: 'Doch eine Frage stellen', click: () => {
            k.modus = 'frage'
            neuZeichnen('lotse-frage')
          } }, zeichen('zu')))
        : null,
      h(
        'div',
        { class: 'lotse-feld' },
        feld,
        laeuft
          ? h('button', { id: 'lotse-abbrechen', class: 'lotse-senden halt', title: 'Abbrechen', 'aria-label': 'Antwort abbrechen', click: () => brichAb() }, zeichen('halt'))
          : h('button', { id: 'lotse-fragen', class: 'lotse-senden', title: beschreiben ? 'Ziffern finden' : 'Abschicken', 'aria-label': beschreiben ? 'Ziffern finden' : 'Abschicken', click: () => k.frage.trim() && stelle(anlass(k.frage), kontext) }, zeichen('hoch'))
      ),
      h('p', { class: 'fuss' }, 'Nichts wird ohne Ihren Klick eingetragen.')
    )
  )
  return spalte
}
