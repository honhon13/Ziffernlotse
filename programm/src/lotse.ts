import type { Hinweis } from '../../kern/kvabrechnung/typen'
import type { Leistungstreffer, Leistungszuordnung } from '../../kern/ziffernvorschlag/leistungzuziffer'
import { anlasstext, ohneAufforderungen, ohneSprachmodell, plane, preistext, verwerfungsgrund, vorgeschlageneInAntwort, type Anlass, type Anleitung, type Faktenkarte, type Lotsenkontext, type Lotsenplan } from '../../kern/ziffernvorschlag/lotse'
import { anschlussfragen, beispielfragen, type Antwortthema } from '../../kern/ziffernvorschlag/beispielfragen'
import { dokumentation, type Dokumentationshilfe } from '../../kern/ziffernvorschlag/dokumentation'
import { MAX_PERSONEN, REITERTITEL, praxisfrage, type Praxisdaten, type Praxisperson, type Praxisreiter } from '../../kern/ziffernvorschlag/praxisfragen'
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
  /** Was das Feld unten gerade ist: eine Frage — oder eine Beschreibung dessen, was erbracht wurde. */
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
  const leer = { status: null, sekunden: null, vollstaendig: true, karten: [], uebernehmbar: [], ohneModell: false, erlaubt: null, gesperrt: null, hinweis: null, anleitung: null, leistung: null, textDanach: false, nachschlag: [] as Faktenkarte[], doku: [] as Dokumentationshilfe[], personen: [] as Praxisperson[], weiterePersonen: 0, reiter: null, rechnet: false, thema: KEIN_THEMA }
  const frage: Beitrag = { id, rolle: 'nutzer', text, erklaert, warum, zustand: 'fertig', ...leer }
  k.frage = ''
  k.zumEnde = true

  // Eine Frage zur eigenen Praxis: Die Zahlen kommen aus den Reitern — erst holen, dann antworten.
  const quelle = k.praxis
  const zurPraxis = anlass.art === 'frage' && quelle ? praxisfrage(text, { patientGewaehlt: kontext.patient !== null }) : null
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
    const neu = verlaufsliste(k.kontext, null)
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
  const letzte = liste.lastElementChild
  if (letzte && letzte.getBoundingClientRect().height > liste.clientHeight - 16) liste.scrollTop += letzte.getBoundingClientRect().top - liste.getBoundingClientRect().top - 8
  else liste.scrollTop = liste.scrollHeight
}

// ── Zeichnen ─────────────────────────────────────────────────────────────────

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

/** Was die Regelprüfung festgestellt hat — steht über der Erklärung des Modells, nicht von ihm geschrieben. */
function faktenkasten(gop: string, kontext: Lotsenkontext): HTMLElement | null {
  const v = kontext.vorschlaege.find((x) => x.gop === gop)
  if (!v) return null
  const preis = preistext(gop)
  return h(
    'dl',
    { class: 'lotse-fakten' },
    h('dt', {}, 'Geprüft von'),
    h('dd', {}, 'der Regelprüfung des Programms (nicht von der KI)'),
    h('dt', {}, 'Ergebnis'),
    h('dd', {}, v.text),
    h('dt', {}, 'Fundstelle'),
    h('dd', {}, v.fundstelle),
    preis ? h('dt', {}, 'Bewertung') : null,
    preis ? h('dd', {}, preis) : null
  )
}

/** Was das Programm zur Frage nachgeschlagen hat: je Ziffer eine Karte — vom Programm, nicht vom Modell geschrieben. */
function faktenkarten(karten: readonly Faktenkarte[], herkunft = 'Aus den Daten des Programms (nicht von der KI)'): HTMLElement {
  return h(
    'div',
    { class: 'lotse-karten' },
    h('p', { class: 'lotse-herkunft' }, herkunft),
    ...karten.map((karte) =>
      h(
        'div',
        { class: 'lotse-karte' },
        h('div', { class: 'lotse-titel' }, karte.gop ? h('span', { class: 'ziffer neutral' }, karte.gop) : null, karte.titel),
        h('dl', { class: 'lotse-fakten' }, ...karte.zeilen.flatMap((z) => [h('dt', {}, z.name), h('dd', {}, z.wert)]))
      )
    )
  )
}

/** Die Schritte, die das Programm vorgibt — nummeriert, weil die Reihenfolge zählt. */
function anleitungsteil(a: Anleitung): HTMLElement {
  return h('div', { class: 'lotse-anleitung' }, h('p', { class: 'lotse-herkunft' }, a.titel), h('ol', {}, ...a.schritte.map((x) => h('li', {}, ...inhalt(x)))))
}

/** Die Dokumentationshilfe zu einer Ziffer: je Abschnitt, woher die Punkte stammen — zum Abhaken beim Blick in die Akte. */
function dokukarte(d: Dokumentationshilfe): HTMLElement {
  return h(
    'div',
    { class: 'lotse-karte lotse-doku', 'data-gop': d.gop },
    h('div', { class: 'lotse-titel' }, h('span', { class: 'ziffer neutral' }, d.gop), d.titel),
    ...d.abschnitte.flatMap((a) => [h('p', { class: 'lotse-doku-titel' }, a.titel, h('span', { class: 'lotse-doku-quelle' }, a.quelle)), h('ul', { class: `lotse-haken ${a.art}` }, ...a.punkte.map((x) => h('li', {}, x)))]),
    h('p', { class: 'fuss lotse-doku-fund' }, d.fundstelle)
  )
}

/** „Für die Akte“: offen bei einer Frage danach, sonst zum Aufklappen unter der Antwort. */
function dokuteil(doku: readonly Dokumentationshilfe[], offen: boolean): HTMLElement {
  const karten = h('div', { class: 'lotse-karten lotse-dokuliste' }, h('p', { class: 'lotse-herkunft' }, 'Für die Akte · aus Legende und Regelwerk (nicht von der KI)'), ...doku.map(dokukarte))
  return offen ? karten : h('details', { class: 'lotse-mehr lotse-dokumehr' }, h('summary', {}, `Was für die ${doku.map((d) => d.gop).join(' und die ')} in die Akte gehört`), karten)
}

/** Die Patienten der Fällig-Liste zu einer Antwort — mit Namen, die nur hier in der Anzeige stehen. */
function personenteil(b: Beitrag, quelle: Praxisquelle | null): HTMLElement {
  const gesamt = b.personen.length + b.weiterePersonen
  const block = h('div', { class: 'lotse-personen' }, h('p', { class: 'lotse-herkunft' }, `${b.weiterePersonen > 0 ? `Die ersten ${b.personen.length} von ${gesamt.toLocaleString('de-DE')}` : gesamt === 1 ? 'Der Patient' : `Alle ${gesamt}`} · höchster Wert zuerst · aus der Fällig-Liste (nicht von der KI)`))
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

const mal = (anzahl: number, gop: string) => (anzahl > 1 ? `${anzahl} × ${gop}` : gop)

/** Eine Ziffer zu einer beschriebenen Leistung: was die Legende verlangt, was die Minuten ergeben — und der Knopf zum Übernehmen. */
function leistungskarte(t: Leistungstreffer, erste: boolean, kontext: Lotsenkontext, aktionen: Lotsenaktionen | null): HTMLElement {
  const f = t.fakten
  const zeilen = [
    f.obligat ? ['Muss erbracht sein', f.obligat] : null,
    f.dauer ? ['Dauer', f.dauer] : null,
    f.hoechstzahl ? ['Häufigkeit', f.hoechstzahl] : null,
    f.alter ? ['Alter', f.alter] : null,
    f.preis ? ['Bewertung', t.anzahl > 1 ? `${f.preis} je Ansatz` : f.preis] : null,
    ['Fundstelle', f.fundstelle],
  ].filter((z): z is string[] => z !== null)
  const fakten = h('dl', { class: 'lotse-fakten' }, ...zeilen.flatMap(([name, wert]) => [h('dt', {}, name), h('dd', {}, wert)]))
  const karte = h(
    'div',
    { class: `lotse-karte lotse-treffer${erste ? ' erste' : ''}${t.einwand ? ' einwand' : ''}` },
    h('div', { class: 'lotse-titel' }, h('span', { class: 'ziffer neutral' }, mal(t.anzahl, t.gop)), t.titel),
    // Die passendste Ziffer steht ausgeklappt da, die anderen auf einen Klick — so bleibt die Antwort kurz.
    erste ? fakten : h('details', { class: 'lotse-mehr' }, h('summary', {}, 'Was die Legende verlangt'), fakten)
  )
  const doku = dokumentation(t.gop, kontext.region)
  if (doku) karte.append(dokuteil([doku], false))
  if (t.rechnung) karte.append(h('p', { class: 'fuss lotse-rechnung' }, `${t.rechnung}${t.anzahl > 1 ? ` — das ergibt ${t.anzahl}-mal.` : '.'}`))
  if (t.einwand) {
    karte.append(h('p', { class: 'lotse-achtung' }, t.einwand))
    return karte
  }
  // „Schon da" richtet sich nach der Lage beim Zeichnen: Ein Klick auf den Knopf ändert sie.
  const nummer = t.gop.slice(0, 5)
  const inAuswahl = kontext.auswahl.some((a) => a.gop.slice(0, 5) === nummer)
  const heute = kontext.patient?.heute.some((g) => g.slice(0, 5) === nummer) ?? false
  if (heute) karte.append(h('p', { class: 'fuss' }, 'Steht heute schon bei diesem Patienten.'))
  else if (inAuswahl) karte.append(h('p', { class: 'fuss lotse-schon' }, '✓ Steht in der Auswahl.'))
  if (aktionen && !heute) {
    const knoepfe =
      t.varianten.length > 0
        ? t.varianten.map((v) => h('button', { class: 'knopf klein', title: `${v.gop} in die Auswahl nehmen`, click: () => aktionen.inAuswahl(v.gop, 1) }, `+ ${v.gop} · ${v.name}`))
        : inAuswahl
          ? []
          : [h('button', { class: `knopf klein${erste ? ' haupt' : ''}`, click: () => aktionen.inAuswahl(t.gop, t.anzahl) }, `+ ${mal(t.anzahl, t.gop)} in die Auswahl`)]
    if (knoepfe.length > 0) karte.append(h('div', { class: 'lotse-aktionen' }, ...knoepfe))
  }
  return karte
}

/** Die Zuordnung einer Beschreibung: je Leistung ein Block mit ihren Ziffern — und was nicht zugeordnet wurde. */
function leistungsteile(z: Leistungszuordnung, kontext: Lotsenkontext, aktionen: Lotsenaktionen | null): HTMLElement {
  const block = h('div', { class: 'lotse-leistungen' }, h('p', { class: 'lotse-herkunft' }, 'Zugeordnet vom Programm (nicht von der KI)'))
  for (const teil of z.teile) {
    const kasten = h('div', { class: 'lotse-leistung' }, h('div', { class: 'lotse-leistung-kopf' }, `„${teil.text}“`))
    if (teil.treffer.length === 0) kasten.append(h('p', { class: 'lotse-achtung lotse-offen' }, 'Nicht zugeordnet: Dazu steht keine Ziffer im hinterlegten EBM.'))
    teil.treffer.forEach((t, i) => kasten.append(leistungskarte(t, i === 0, kontext, aktionen)))
    if (teil.treffer.length > 1) kasten.insertBefore(h('p', { class: 'fuss lotse-wahl' }, `${teil.treffer.length} Ziffern kommen in Frage — die Legende entscheidet, welche zutrifft:`), kasten.children[1])
    if (teil.weitere.length > 0) kasten.append(h('p', { class: 'fuss' }, `Weitere zum Stichwort: ${teil.weitere.map((w) => `${w.gop} ${w.titel.length > 50 ? `${w.titel.slice(0, 50).replace(/\s+\S*$/, '')} …` : w.titel}`).join(' · ')}`))
    block.append(kasten)
  }
  for (const a of z.ausschluesse) block.append(h('p', { class: 'lotse-achtung lotse-ausschluss', role: 'note' }, ...inhalt(`Achtung: ${a}`)))
  return block
}

function verlaufsliste(kontext: Lotsenkontext, aktionen: Lotsenaktionen | null): HTMLElement {
  const quelle = k.praxis
  const liste = h('div', { id: 'lotse-verlauf', class: 'lotse-verlauf', 'aria-live': 'polite' })
  for (const b of k.verlauf) {
    if (b.rolle === 'nutzer') {
      // Beim Erklären und beim „Warum?" steht die Frage als Überschrift der Antwort — keine eigene Blase.
      if (!b.erklaert && !b.warum) liste.append(h('div', { class: 'lotse-blase frage' }, b.text))
      continue
    }
    const kasten = h('div', { class: 'lotse-blase antwort' })
    if (b.erklaert) {
      const v = kontext.vorschlaege.find((x) => x.gop === b.erklaert)
      kasten.append(h('div', { class: 'lotse-titel' }, h('span', { class: 'ziffer neutral' }, b.erklaert), v ? v.titel.replace(/^[^·]*·\s*/, '') : 'Erklärung'))
      const fakten = faktenkasten(b.erklaert, kontext)
      if (fakten) kasten.append(fakten)
    }
    if (b.warum) kasten.append(h('div', { class: 'lotse-titel lotse-warum' }, 'Warum dieser Hinweis?'))
    // Bei einer fertigen Antwort ohne Modell leitet der Text ein, die Karten folgen; sonst stehen die Fakten vor der Antwort der KI.
    const vorweg = b.ohneModell && !b.textDanach
    if (vorweg) kasten.append(...antworttext(b.text.split(/\n\n/)[0]))
    if (b.personen.length > 0) kasten.append(personenteil(b, quelle))
    if (b.karten.length > 0) kasten.append(faktenkarten(b.karten, b.reiter ? `Aus dem Reiter „${REITERTITEL[b.reiter]}“ (nicht von der KI)` : undefined))
    if (b.doku.length > 0 && b.thema.doku) kasten.append(dokuteil(b.doku, true))
    if (b.leistung) kasten.append(leistungsteile(b.leistung, kontext, aktionen))
    if (b.anleitung) kasten.append(anleitungsteil(b.anleitung))
    if (b.hinweis) kasten.append(h('p', { class: 'fuss lotse-hinweis' }, b.hinweis))
    // Unter Karten und Schritten des Programms steht, was die KI dazu formuliert — als solches benannt.
    // Neben den Schritten des Programms sagt die KI nicht, was zu tun ist: Ihre Aufforderungen fallen weg.
    const text = b.anleitung && !b.ohneModell ? ohneAufforderungen(b.text) : b.text
    if (b.anleitung && !b.ohneModell && (text.trim() !== '' || b.zustand === 'laeuft')) kasten.append(h('p', { class: 'lotse-herkunft lotse-ki' }, 'In einfachen Worten (von der KI formuliert)'))
    kasten.append(...antworttext(vorweg ? text.split(/\n\n/).slice(1).join('\n\n') : text))
    if (b.nachschlag.length > 0 && b.zustand !== 'laeuft') {
      kasten.append(h('details', { class: 'lotse-mehr lotse-nachschlag' }, h('summary', {}, `Was die Legende der ${b.nachschlag.map((x) => x.gop).join(' und der ')} verlangt`), faktenkarten(b.nachschlag, 'Aus dem hinterlegten EBM (nicht von der KI)')))
    }
    // Zu einem erklärten Vorschlag: was dafür in die Akte gehört, zum Aufklappen.
    if (b.doku.length > 0 && !b.thema.doku && b.zustand !== 'laeuft') kasten.append(dokuteil(b.doku, false))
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
    if (b.zustand === 'laeuft') kasten.append(h('p', { class: 'lotse-status', id: b.rechnet ? 'lotse-rechnet' : undefined }, h('span', { class: 'lotse-punkte', 'aria-hidden': 'true' }), b.status ?? 'Schreibt …'))
    if (b.zustand === 'fehler' && b.text === '' && !b.gesperrt) kasten.append(h('p', { class: 'fuss' }, b.anleitung ? 'Die Zusammenfassung der KI ist ausgeblieben — Befund, Regel und Schritte oben gelten.' : 'Keine Antwort.'))
    if (b.zustand === 'fertig') {
      if (!b.vollstaendig && !b.gesperrt) kasten.append(h('p', { class: 'fuss' }, 'Abgebrochen.'))
      if (b.erklaert) kasten.append(h('p', { class: 'lotse-achtung' }, 'Nur ansetzen, was heute erbracht und in der Akte dokumentiert ist.'))
      const vorgeschlagen = (gop: string) => kontext.vorschlaege.some((v) => v.gop === gop)
      const ziffern = b.thema.praxis ? [] : [...new Set([...(b.erklaert && vorgeschlagen(b.erklaert) ? [b.erklaert] : []), ...b.uebernehmbar.filter(vorgeschlagen), ...(b.leistung ? [] : vorgeschlageneInAntwort(b.text, kontext))])]
      if (aktionen && ziffern.length > 0) {
        kasten.append(h('div', { class: 'lotse-aktionen' }, ...ziffern.map((gop) => h('button', { class: 'knopf klein haupt', click: () => aktionen.inAuswahl(gop) }, `+ ${gop} in die Auswahl`))))
      }
      const reiter = b.reiter
      if (reiter && quelle) kasten.append(h('div', { class: 'lotse-aktionen' }, h('button', { class: 'knopf klein lotse-zum-reiter', 'data-reiter': reiter, click: () => quelle.zumReiter(reiter) }, `Reiter „${REITERTITEL[reiter]}“ öffnen`)))
      if (b.ohneModell) kasten.append(h('p', { class: 'lotse-zeit' }, 'Aus den Daten des Programms · ohne Sprachmodell'))
      else if (b.sekunden) kasten.append(h('p', { class: 'lotse-zeit' }, `Antwort in ${b.sekunden} Sek. · auf diesem Rechner`))
    }
    liste.append(kasten)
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
    h('p', { class: 'fuss' }, `${GB(s.geladen)} von ${GB(s.gesamt)} · ${s.prozent} %`)
  )
}

/**
 * Ohne Modell: sagen, was trotzdem geht, und das Laden anbieten. Der Lotse bleibt benutzbar —
 * was in den Daten des Programms feststeht, braucht kein Sprachmodell.
 */
function einrichtung(s: KiStand, kurz: boolean): HTMLElement[] {
  const bruecke = window.ziffernlotse
  const teile: HTMLElement[] = kurz
    ? [h('p', { class: 'lotse-text' }, 'Sprachmodell nicht geladen: Der Lotse antwortet aus den Daten des Programms. Ausformulierte Antworten kommen mit dem Sprachmodell.')]
    : [
        h('p', { class: 'lotse-text' }, 'Ohne Sprachmodell antwortet der KI-Lotse aus den Daten des Programms: Er erklärt Hinweise der Prüfung, ordnet beschriebene Leistungen den Ziffern zu und schlägt im hinterlegten EBM nach.'),
        h('p', { class: 'lotse-text' }, `Für ausformulierte Antworten in einfachen Worten lädt das Programm einmalig das Sprachmodell ${s.modell} herunter (${GB(s.gesamt)}, ${s.herkunft}). Es läuft vollständig auf diesem Rechner, ohne Internet; dabei werden keine Daten gesendet.`),
      ]
  if (s.zustand === 'laedt') {
    teile.push(ladeteil(s), h('div', { class: 'leiste' }, h('button', { class: 'knopf', click: () => void bruecke?.ki.ladenAbbrechen() }, 'Download anhalten'), h('span', { class: 'fuss' }, 'Er setzt später dort fort.')))
    return teile
  }
  if (s.zustand === 'fehler' && s.meldung) teile.push(h('p', { class: 'fehler', role: 'alert' }, s.meldung))
  teile.push(
    h(
      'div',
      { class: 'leiste' },
      h(
        'button',
        {
          id: 'lotse-einrichten',
          class: kurz ? 'knopf klein' : 'knopf haupt',
          click: () => {
            if (k.stand) k.stand = { ...k.stand, zustand: 'laedt', meldung: null }
            neuZeichnen()
            void bruecke?.ki.laden()
          },
        },
        s.geladen > 0 ? `Download fortsetzen (${GB(s.gesamt - s.geladen)} fehlen)` : `Sprachmodell laden (${GB(s.gesamt)})`
      )
    )
  )
  if (!kurz) teile.push(h('p', { class: 'fuss' }, 'Empfohlen: 8 GB Arbeitsspeicher. Eine Antwort dauert je nach Rechner einige Sekunden.'))
  return teile
}

/**
 * Fragen zum Anklicken: am Anfang Beispiele, die zum gewählten Patienten und zur Praxis passen — im Gespräch
 * zwei, drei, die an die letzte Antwort anschließen. Im Modus „Leistung beschreiben" sind es Beschreibungen.
 */
function schnellfragen(kontext: Lotsenkontext): string[] {
  const lage = { mitModell: k.stand?.zustand === 'bereit', mitPraxis: k.praxis !== null }
  if (k.verlauf.length === 0) return k.modus === 'leistung' ? ['Hausbesuch, 20 Minuten Gespräch, Wundversorgung', 'Check-up und Hautkrebsscreening'] : beispielfragen(kontext, lage)
  if (k.modus === 'leistung') return []
  const letzte = [...k.verlauf].reverse().find((b) => b.rolle === 'assistent')
  if (!letzte || letzte.zustand !== 'fertig') return []
  return anschlussfragen(kontext, letzte.thema, k.verlauf.filter((b) => b.rolle === 'nutzer').map((b) => b.text), lage)
}

/** Die Spalte. `bezugstext`: wie der Patient im Programm heißt — nur zur Anzeige, nichts davon geht an das Modell. `aktionen`: `null`, wo es keine Auswahl gibt (Prüfung). */
export function lotsenspalte(kontext: Lotsenkontext, schluessel: string, bezugstext: string, aktionen: Lotsenaktionen | null, praxis: Praxisquelle | null = null): HTMLElement | null {
  if (!k.offen) return null
  k.kontext = kontext
  k.praxis = praxis
  // Das Gespräch wird bei jedem Zeichnen neu gebaut — die Rollstelle bleibt, nach einer neuen Frage oder Antwort geht es ans Ende.
  const rollstand = document.getElementById('lotse-verlauf')?.scrollTop ?? 0
  requestAnimationFrame(() => {
    const liste = document.getElementById('lotse-verlauf')
    if (liste) liste.scrollTop = rollstand
    if (k.zumEnde) rolleAnsEnde()
    k.zumEnde = false
  })
  setzeBezug(schluessel)
  const bruecke = window.ziffernlotse
  const s = k.stand
  const inPruefung = kontext.ort === 'pruefung'
  const spalte = h(
    'aside',
    { id: 'lotse', class: 'lotse', 'aria-label': 'KI-Lotse' },
    h(
      'header',
      { class: 'lotse-kopf' },
      h('div', { class: 'reihe' }, h('h2', {}, '✦ KI-Lotse'), h('button', { class: 'lotse-zu', 'aria-label': 'KI-Lotse schließen', title: 'Schließen', click: () => schalteLotse() }, '✕')),
      h('span', { class: 'lotse-lokal' }, h('i', { 'aria-hidden': 'true' }), 'Läuft auf diesem Rechner · offline'),
      k.verlauf.length > 0 ? null : h('span', { class: 'klein' }, inPruefung ? 'Keine Patientendaten verlassen den PC. Was ein Hinweis bedeutet, steht im Regelwerk des Programms.' : 'Keine Patientendaten verlassen den PC. Welche Ziffern in Frage kommen, berechnet die Regelprüfung.')
    )
  )
  if (!bruecke || !s) {
    spalte.append(h('div', { class: 'lotse-innen' }, h('p', { class: 'hinweis ohne' }, 'Der KI-Lotse steht in dieser Umgebung nicht zur Verfügung.')))
    return spalte
  }
  const bereit = s.zustand === 'bereit'
  // Ohne Sprachmodell bleibt der Lotse benutzbar; das Laden steht oben — ausführlich, solange noch nichts gefragt ist.
  if (!bereit) spalte.append(h('div', { class: `lotse-innen lotse-modell${k.verlauf.length > 0 ? ' kurz' : ''}` }, ...einrichtung(s, k.verlauf.length > 0)))

  spalte.append(h('div', { class: 'lotse-bezug' }, 'Bezieht sich auf: ', h('b', {}, bezugstext)))
  if (k.verlauf.length === 0) {
    spalte.append(
      h(
        'div',
        { class: 'lotse-innen' },
        h(
          'p',
          { class: 'lotse-text' },
          inPruefung
            ? 'An jedem Hinweis steht „Warum?“: Der Lotse zeigt, was aufgefallen ist, welche Regel gilt und wie Sie es beheben. Unten können Sie zu jeder Ziffer nachfragen — oder zur Praxis: „Was hat die Prüfung in diesem Quartal gebracht?“'
            : kontext.vorschlaege.length > 0
              ? 'Bei jedem Vorschlag steht „Erklären“. Unten können Sie fragen — zu diesem Patienten, zu einer Ziffer („Was gehört für die 03230 in die Akte?“) oder zur Praxis („Wie viele Prüfzeit-Stunden habe ich noch?“) — oder beschreiben, was Sie gemacht haben: Der Lotse nennt die Ziffern dazu.'
              : 'Fragen Sie in eigenen Worten nach einer Ziffer („Was ist die Palliativziffer?“, „Was gehört für die 03230 in die Akte?“) oder nach der eigenen Praxis („Wer ist für die Vorsorge fällig?“) — oder beschreiben Sie, was Sie gemacht haben („Hausbesuch, 20 Minuten Gespräch, Wundversorgung“): Der Lotse nennt die Ziffern dazu und was dafür erbracht sein muss.'
        )
      )
    )
  }
  spalte.append(verlaufsliste(kontext, aktionen))
  if (k.meldung) spalte.append(h('p', { class: 'fehler lotse-meldung', role: 'alert' }, k.meldung))

  const laeuft = k.laeuft !== null
  const anlass = (text: string): Anlass => (k.modus === 'leistung' ? { art: 'leistung', text } : { art: 'frage', text })
  // Fragen zum Anklicken: am Anfang Beispiele zur Lage, im Gespräch die, die an die letzte Antwort anschließen.
  if (!laeuft) {
    const fragen = schnellfragen(kontext)
    if (fragen.length > 0) {
      spalte.append(
        h(
          'div',
          { class: `lotse-schnell${k.verlauf.length > 0 ? ' anschluss' : ''}`, id: 'lotse-schnell', role: 'group', 'aria-label': k.verlauf.length > 0 ? 'Fragen, die anschließen' : 'Beispielfragen' },
          k.verlauf.length > 0 ? h('span', { class: 'lotse-schnell-titel' }, 'Weiter fragen:') : null,
          ...fragen.map((f) => h('button', { click: () => stelle(anlass(f), kontext) }, f))
        )
      )
    }
  }

  const moduswahl = (wert: 'frage' | 'leistung', titel: string) =>
    h(
      'button',
      {
        id: `lotse-modus-${wert}`,
        class: 'lotse-modusknopf',
        'aria-pressed': String(k.modus === wert),
        click: () => {
          k.modus = wert
          neuZeichnen('lotse-frage')
        },
      },
      titel
    )
  const feld = h('textarea', {
    id: 'lotse-frage',
    rows: 2,
    maxlength: 1500,
    placeholder: k.modus === 'leistung' ? 'Was haben Sie gemacht? z. B. Hausbesuch, 20 Minuten Gespräch' : kontext.patient ? 'Frage zu diesem Patienten oder zu einer Ziffer …' : 'Frage zu einer Ziffer oder Regel …',
    'aria-label': k.modus === 'leistung' ? 'Erbrachte Leistungen beschreiben' : 'Frage an den KI-Lotsen',
    input: (e) => (k.frage = (e.target as HTMLTextAreaElement).value),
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
  spalte.append(
    h(
      'div',
      { class: 'lotse-eingabe' },
      h('div', { class: 'lotse-modus', role: 'group', 'aria-label': 'Was Sie eingeben' }, moduswahl('frage', 'Frage stellen'), moduswahl('leistung', 'Leistung beschreiben')),
      h(
        'div',
        { class: 'feld' },
        feld,
        laeuft
          ? h('button', { class: 'knopf', click: () => brichAb() }, 'Abbrechen')
          : h('button', { class: 'knopf haupt', id: 'lotse-fragen', click: () => k.frage.trim() && stelle(anlass(k.frage), kontext) }, k.modus === 'leistung' ? 'Ziffern finden' : 'Fragen')
      ),
      h(
        'div',
        { class: 'lotse-fuss' },
        !laeuft && k.verlauf.length > 0
          ? h(
              'button',
              {
                class: 'textknopf',
                click: () => {
                  k.verlauf = []
                  k.meldung = null
                  neuZeichnen('lotse-frage')
                },
              },
              'Neues Gespräch'
            )
          : null
      ),
      h('p', { class: 'fuss' }, 'Antworten stützen sich nur auf die Daten des Programms; jede Ziffer in einer Antwort der KI wird dagegen geprüft. Nichts wird ohne Ihren Klick eingetragen.')
    )
  )
  return spalte
}
