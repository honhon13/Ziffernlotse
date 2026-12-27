import { anlasstext, plane, preistext, verwerfungsgrund, vorgeschlageneInAntwort, type Anlass, type Faktenkarte, type Lotsenkontext } from '../../kern/ziffernvorschlag/lotse'
import type { Antwortstueck, KiStand } from './bruecke'
import { h } from './dom'

/**
 * Der KI-Lotse in der Zifferneingabe — eine Spalte neben der Eingabe.
 *
 * Er erklärt die Vorschläge der Regelprüfung und beantwortet freie Fragen zu
 * Ziffern. Zu jeder Frage schlägt das Programm zuerst in seinen Daten nach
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
 * Das Gespräch lebt, bis das Programm schließt, und wird nirgends gespeichert.
 * Wechselt der Patient oder der Tag, beginnt es neu.
 */

interface Beitrag {
  id: number
  rolle: 'nutzer' | 'assistent'
  text: string
  /** Beim Erklären: welcher Vorschlag. */
  erklaert: string | null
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
}

export interface Lotsenaktionen {
  /** Nimmt eine vorgeschlagene Ziffer in die Auswahl (mit Auswahlprüfung). */
  inAuswahl: (gop: string) => void
}

const k = {
  offen: false,
  stand: null as KiStand | null,
  verlauf: [] as Beitrag[],
  laeuft: null as number | null,
  frage: '',
  meldung: null as string | null,
  /** Für wen das Gespräch gilt (Patient und Tag) — wechselt das, beginnt es neu. */
  bezug: '',
  /** Der zuletzt gezeigte Kontext — für Antworten, die nach dem Zeichnen kommen. */
  kontext: null as Lotsenkontext | null,
  /** Nach dem nächsten Zeichnen ans Ende des Gesprächs rollen (neue Frage, fertige Antwort). */
  zumEnde: false,
}

let neuZeichnen: (fokus?: string) => void = () => {}

export const lotseOffen = (): boolean => k.offen
/** Der Vorschlag, der gerade erklärt wird oder zuletzt erklärt wurde. */
export const erklaerterVorschlag = (): string | null => [...k.verlauf].reverse().find((b) => b.erklaert)?.erklaert ?? null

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

/** „Erklären" an einem Vorschlag: Spalte öffnen und die Frage stellen. */
export function erklaere(gop: string, kontext: Lotsenkontext): void {
  k.offen = true
  if (k.stand?.zustand !== 'bereit' || k.laeuft !== null) return neuZeichnen()
  stelle({ art: 'erklaeren', gop }, kontext)
}

// ── Fragen und Antworten ─────────────────────────────────────────────────────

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
  const plan = plane(kontext, [...bisher, { rolle: 'nutzer', text }], anlass)
  const erklaert = anlass.art === 'erklaeren' ? anlass.gop : null
  const leer = { status: null, sekunden: null, vollstaendig: true, karten: [], uebernehmbar: [], ohneModell: false, erlaubt: null, gesperrt: null, hinweis: null }
  const frage: Beitrag = { id, rolle: 'nutzer', text, erklaert, zustand: 'fertig', ...leer }
  k.frage = ''
  k.zumEnde = true
  if (plan.art === 'fertig') {
    // Die Antwort steht in den Daten des Programms — das Sprachmodell wird nicht gefragt.
    k.verlauf = [...k.verlauf, frage, { ...frage, rolle: 'assistent', text: plan.text, karten: plan.karten, uebernehmbar: plan.uebernehmbar, ohneModell: true }]
    return neuZeichnen('lotse-frage')
  }
  k.verlauf = [...k.verlauf, frage, { ...frage, rolle: 'assistent', text: '', zustand: 'laeuft', status: 'Denkt nach …', karten: plan.karten, erlaubt: plan.erlaubt, hinweis: plan.hinweis }]
  k.laeuft = id
  neuZeichnen('lotse-frage')
  void bruecke.ki.frage(id, { system: plan.system, nachrichten: plan.nachrichten }).catch(() => nimmAntwort(id, { art: 'fehler', meldung: 'Die Frage ließ sich nicht stellen.' }))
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
    alt.replaceWith(verlaufsliste(k.kontext, null))
    rolleAnsEnde()
  } else neuZeichnen()
}

function rolleAnsEnde(): void {
  const liste = document.getElementById('lotse-verlauf')
  if (liste) liste.scrollTop = liste.scrollHeight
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
function faktenkarten(karten: readonly Faktenkarte[]): HTMLElement {
  return h(
    'div',
    { class: 'lotse-karten' },
    h('p', { class: 'lotse-herkunft' }, 'Aus den Daten des Programms (nicht von der KI)'),
    ...karten.map((karte) =>
      h(
        'div',
        { class: 'lotse-karte' },
        h('div', { class: 'lotse-titel' }, h('span', { class: 'ziffer neutral' }, karte.gop), karte.titel),
        h('dl', { class: 'lotse-fakten' }, ...karte.zeilen.flatMap((z) => [h('dt', {}, z.name), h('dd', {}, z.wert)]))
      )
    )
  )
}

function verlaufsliste(kontext: Lotsenkontext, aktionen: Lotsenaktionen | null): HTMLElement {
  const liste = h('div', { id: 'lotse-verlauf', class: 'lotse-verlauf', 'aria-live': 'polite' })
  for (const b of k.verlauf) {
    if (b.rolle === 'nutzer') {
      // Beim Erklären steht die Frage als Überschrift der Antwort — keine eigene Blase.
      if (!b.erklaert) liste.append(h('div', { class: 'lotse-blase frage' }, b.text))
      continue
    }
    const kasten = h('div', { class: 'lotse-blase antwort' })
    if (b.erklaert) {
      const v = kontext.vorschlaege.find((x) => x.gop === b.erklaert)
      kasten.append(h('div', { class: 'lotse-titel' }, h('span', { class: 'ziffer neutral' }, b.erklaert), v ? v.titel.replace(/^[^·]*·\s*/, '') : 'Erklärung'))
      const fakten = faktenkasten(b.erklaert, kontext)
      if (fakten) kasten.append(fakten)
    }
    // Bei einer fertigen Antwort ohne Modell leitet der Text ein, die Karten folgen; sonst stehen die Fakten vor der Antwort der KI.
    if (b.ohneModell) kasten.append(...antworttext(b.text.split(/\n\n/)[0]))
    if (b.karten.length > 0) kasten.append(faktenkarten(b.karten))
    if (b.hinweis) kasten.append(h('p', { class: 'fuss lotse-hinweis' }, b.hinweis))
    kasten.append(...antworttext(b.ohneModell ? b.text.split(/\n\n/).slice(1).join('\n\n') : b.text))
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
    if (b.zustand === 'laeuft') kasten.append(h('p', { class: 'lotse-status' }, h('span', { class: 'lotse-punkte', 'aria-hidden': 'true' }), b.status ?? 'Schreibt …'))
    if (b.zustand === 'fehler' && b.text === '' && !b.gesperrt) kasten.append(h('p', { class: 'fuss' }, 'Keine Antwort.'))
    if (b.zustand === 'fertig') {
      if (!b.vollstaendig && !b.gesperrt) kasten.append(h('p', { class: 'fuss' }, 'Abgebrochen.'))
      if (b.erklaert) kasten.append(h('p', { class: 'lotse-achtung' }, 'Nur ansetzen, was heute erbracht und in der Akte dokumentiert ist.'))
      const vorgeschlagen = (gop: string) => kontext.vorschlaege.some((v) => v.gop === gop)
      const ziffern = [...new Set([...(b.erklaert && vorgeschlagen(b.erklaert) ? [b.erklaert] : []), ...b.uebernehmbar.filter(vorgeschlagen), ...vorgeschlageneInAntwort(b.text, kontext)])]
      if (aktionen && ziffern.length > 0) {
        kasten.append(h('div', { class: 'lotse-aktionen' }, ...ziffern.map((gop) => h('button', { class: 'knopf klein haupt', click: () => aktionen.inAuswahl(gop) }, `+ ${gop} in die Auswahl`))))
      }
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

/** Ohne Modell: erklären, was der Lotse ist, und das Laden anbieten. */
function einrichtung(s: KiStand): HTMLElement[] {
  const bruecke = window.ziffernlotse
  const teile: HTMLElement[] = [
    h('p', { class: 'lotse-text' }, 'Der KI-Lotse erklärt die Vorschläge der Regelprüfung in einfachen Worten und beantwortet Fragen zu Ziffern aus dem hinterlegten EBM. Er läuft vollständig auf diesem Rechner, ohne Internet.'),
    h('p', { class: 'lotse-text' }, `Dafür lädt das Programm einmalig das Sprachmodell ${s.modell} herunter (${GB(s.gesamt)}, ${s.herkunft}). Dabei werden keine Daten gesendet.`),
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
          class: 'knopf haupt',
          click: () => {
            if (k.stand) k.stand = { ...k.stand, zustand: 'laedt', meldung: null }
            neuZeichnen()
            void bruecke?.ki.laden()
          },
        },
        s.geladen > 0 ? `Download fortsetzen (${GB(s.gesamt - s.geladen)} fehlen)` : `Sprachmodell laden (${GB(s.gesamt)})`
      )
    ),
    h('p', { class: 'fuss' }, 'Empfohlen: 8 GB Arbeitsspeicher. Eine Antwort dauert je nach Rechner einige Sekunden.')
  )
  return teile
}

/** Schnellfragen, die zur Lage passen. */
function schnellfragen(kontext: Lotsenkontext): string[] {
  const fragen: string[] = []
  if (kontext.patient) fragen.push('Welche Ziffern kann ich bei diesem Patienten noch setzen?')
  if (kontext.patient && kontext.vorschlaege.length > 1) fragen.push('Welcher Vorschlag ist heute am wichtigsten?')
  if (kontext.auswahl.length > 0) fragen.push(`Was muss für die ${kontext.auswahl[0].gop} dokumentiert sein?`)
  if (!kontext.patient) fragen.push('Wie viele Minuten braucht das problemorientierte Gespräch?', 'Welche Ziffern gibt es ab 35 Jahren?')
  if (kontext.pruefzeit) fragen.push('Wie steht es um die Prüfzeit?')
  return fragen.slice(0, 3)
}

/** Die Spalte. `name`: wie der Patient im Programm heißt — nur zur Anzeige, nichts davon geht an das Modell. */
export function lotsenspalte(kontext: Lotsenkontext, schluessel: string, bezugstext: string, aktionen: Lotsenaktionen): HTMLElement | null {
  if (!k.offen) return null
  k.kontext = kontext
  // Das Gespräch wird bei jedem Zeichnen neu gebaut — die Rollstelle bleibt, nach einer neuen Frage oder Antwort geht es ans Ende.
  const rollstand = document.getElementById('lotse-verlauf')?.scrollTop ?? 0
  requestAnimationFrame(() => {
    const liste = document.getElementById('lotse-verlauf')
    if (liste) liste.scrollTop = k.zumEnde ? liste.scrollHeight : rollstand
    k.zumEnde = false
  })
  if (schluessel !== k.bezug) {
    k.bezug = schluessel
    if (k.laeuft === null) {
      k.verlauf = []
      k.meldung = null
    }
  }
  const bruecke = window.ziffernlotse
  const s = k.stand
  const spalte = h(
    'aside',
    { id: 'lotse', class: 'lotse', 'aria-label': 'KI-Lotse' },
    h(
      'header',
      { class: 'lotse-kopf' },
      h('div', { class: 'reihe' }, h('h2', {}, '✦ KI-Lotse'), h('button', { class: 'lotse-zu', 'aria-label': 'KI-Lotse schließen', title: 'Schließen', click: () => schalteLotse() }, '✕')),
      h('span', { class: 'lotse-lokal' }, h('i', { 'aria-hidden': 'true' }), 'Läuft auf diesem Rechner · offline'),
      h('span', { class: 'klein' }, 'Keine Patientendaten verlassen den PC. Welche Ziffern in Frage kommen, berechnet die Regelprüfung.')
    )
  )
  if (!bruecke || !s) {
    spalte.append(h('div', { class: 'lotse-innen' }, h('p', { class: 'hinweis ohne' }, 'Der KI-Lotse steht in dieser Umgebung nicht zur Verfügung.')))
    return spalte
  }
  if (s.zustand !== 'bereit') {
    spalte.append(h('div', { class: 'lotse-innen' }, ...einrichtung(s)))
    return spalte
  }

  spalte.append(h('div', { class: 'lotse-bezug' }, 'Bezieht sich auf: ', h('b', {}, bezugstext)))
  if (k.verlauf.length === 0) {
    spalte.append(
      h(
        'div',
        { class: 'lotse-innen' },
        h('p', { class: 'lotse-text' }, kontext.vorschlaege.length > 0
            ? 'Bei jedem Vorschlag steht „Erklären“. Oder fragen Sie unten in eigenen Worten, zum Beispiel: „Welche Ziffern kann ich bei diesem Patienten noch setzen?“'
            : 'Fragen Sie in eigenen Worten nach einer Ziffer, zum Beispiel: „Was ist die Palliativziffer?“ oder „Welche Ziffern gibt es ab 35 Jahren?“. Mit gewähltem Patienten nennt der Lotse auch, was die Regelprüfung für ihn vorschlägt.')
      )
    )
  }
  spalte.append(verlaufsliste(kontext, aktionen))
  if (k.meldung) spalte.append(h('p', { class: 'fehler lotse-meldung', role: 'alert' }, k.meldung))

  const laeuft = k.laeuft !== null
  if (!laeuft) {
    const fragen = schnellfragen(kontext)
    if (fragen.length > 0) spalte.append(h('div', { class: 'lotse-schnell' }, ...fragen.map((f) => h('button', { click: () => stelle({ art: 'frage', text: f }, kontext) }, f))))
  }

  const feld = h('textarea', {
    id: 'lotse-frage',
    rows: 2,
    maxlength: 1500,
    placeholder: kontext.patient ? 'Frage zu diesem Patienten oder zu einer Ziffer …' : 'Frage zu einer Ziffer oder Regel …',
    'aria-label': 'Frage an den KI-Lotsen',
    input: (e) => (k.frage = (e.target as HTMLTextAreaElement).value),
    keydown: (e) => {
      const t = e as KeyboardEvent
      // Eingabetaste schickt ab; mit Umschalt gibt es eine neue Zeile.
      if (t.key === 'Enter' && !t.shiftKey) {
        e.preventDefault()
        if (k.frage.trim()) stelle({ art: 'frage', text: k.frage }, kontext)
      }
    },
  }) as HTMLTextAreaElement
  feld.value = k.frage
  spalte.append(
    h(
      'div',
      { class: 'lotse-eingabe' },
      h(
        'div',
        { class: 'feld' },
        feld,
        laeuft
          ? h('button', { class: 'knopf', click: () => void bruecke.ki.abbrich(k.laeuft!) }, 'Abbrechen')
          : h('button', { class: 'knopf haupt', id: 'lotse-fragen', click: () => k.frage.trim() && stelle({ art: 'frage', text: k.frage }, kontext) }, 'Fragen')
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
