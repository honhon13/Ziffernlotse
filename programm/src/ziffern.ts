import { pruefeAuswahl, pruefeZiffer } from '../../kern/kvabrechnung/auswahlpruefung'
import { quartalAlsText, quartalVonDatum, verschiebeQuartal } from '../../kern/kvabrechnung/quartal'
import type { Gesamtbestand } from '../../kern/kvabrechnung/pruefung'
import type { Quartal } from '../../kern/kvabrechnung/typen'
import { ALTERSKLASSEN, ALTERSZIFFERN, zaehleLeistungen } from '../../kern/ziffernvorschlag/abrechnung'
import { ebmPreisCent } from '../../kern/ziffernvorschlag/ebmpreise'
import { sucheEbm } from '../../kern/ziffernvorschlag/ebmsuche'
import { aktiveRegion, region } from '../../kern/produkt/regionen'
import { EBM_STAND, istEbmZiffer } from '../../kern/ziffernvorschlag/ebmzeiten'
import { MAX_ZEICHEN, pruefeEingabe } from '../../kern/ziffernvorschlag/eingabe'
import {
  bestandVon,
  leererStand,
  leseLokalenStand,
  loescheEintrag,
  quartalsbild,
  quartalsgrenzen,
  setzeZurueck,
  trageEin,
  uebernehmeAbrechnung,
  vorschaubasis,
  zeitVon,
  type LokalerStand,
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
}

let neuZeichnen: (fokus?: string) => void = () => {}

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
  const urteil = pruefeAuswahl(alsPosten(neu), z.tag)
  // Was schon vorher gesperrt gewesen wäre (etwa nach einem Wechsel des EBM), hindert nicht am Aufräumen.
  const vorher = new Set(pruefeAuswahl(alsPosten(z.auswahl), z.tag).sperren.map((s) => s.text))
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
  const urteil = pruefeAuswahl(alsPosten(z.auswahl), z.tag)
  if (urteil.sperren.length > 0) {
    z.meldung = { gut: false, text: `Nicht eingetragen — ${urteil.sperren.map((s) => s.text).join(' ')}` }
    return neuZeichnen()
  }
  const gelesen = leseUebernahme({ tag: z.tag, posten }, heute)
  if (!gelesen.ok) {
    z.meldung = { gut: false, text: gelesen.meldung }
    return neuZeichnen()
  }
  aendereStand(trageEin(z.stand, gelesen.tag, gelesen.posten, () => crypto.randomUUID()))
  z.quartal = quartalVonDatum(gelesen.tag) ?? z.quartal
  z.auswahl = []
  z.suchtext = ''
  z.meldung = { gut: true, text: `${gelesen.posten.length === 1 ? '1 Ziffer' : `${gelesen.posten.length} Ziffern`} für ${datum(gelesen.tag, true)} eingetragen.` }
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

function kennzahl(titel: string, wert: number, grenze: number, text: string, fuss: string): HTMLElement {
  return h('div', { class: `kennzahl ${ampelVon(wert, grenze)}` }, h('p', { class: 'titel' }, titel), h('p', { class: 'wert' }, text), balken(wert, grenze), h('p', { class: 'fussnote' }, fuss))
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
      if (wert) z.tag = wert
      z.meldung = null
      neuZeichnen()
    },
  })
  const gestern = new Date(Date.parse(heute) - 86_400_000).toISOString().slice(0, 10)
  const tagknopf = (tag: string, titel: string) =>
    h(
      'button',
      {
        class: 'knopf klein',
        'aria-pressed': String(z.tag === tag),
        click: () => {
          z.tag = tag
          neuZeichnen()
        },
      },
      titel
    )

  const karte = h(
    'section',
    { class: 'karte eintragen' },
    h('h2', {}, 'Ziffern eintragen'),
    h('p', { class: 'hinweis' }, `Kein Patient — nur Ziffer, Tag und Anzahl. Eine Auswahl ist ein Kontakt: Übernommen wird nur, was EBM ${EBM_STAND} und KVWL zusammen zulassen.`),
    h('div', { class: 'leiste' }, h('span', { class: 'beschriftung' }, 'Tag'), tagfeld, tagknopf(heute, 'Heute'), tagknopf(gestern, 'Gestern')),
    h('div', { class: 'leiste' }, suche),
    suchtreffer(),
    auswahlliste()
  )

  // Vorschau: Was bewirkt die Auswahl, bevor sie eingetragen ist?
  const fertige = z.auswahl.map(postenVon).flatMap((p) => ('posten' in p ? [p.posten] : []))
  const basis = vorschaubasis(z.stand, z.tag, heute)
  if (basis && fertige.length > 0) {
    if (basis.abgedecktBis && z.tag <= basis.abgedecktBis) {
      karte.append(h('p', { class: 'warnung' }, `Die Probeabrechnung deckt den ${datum(z.tag, true)} schon ab (bis ${datum(basis.abgedecktBis, true)}). Ein Eintrag für diesen Tag wird gespeichert, zählt im Profil aber nicht zusätzlich.`))
    } else {
      const v = vorschau(basis, fertige)
      karte.append(h('p', { class: 'vorschau' }, `Danach: Tag ${alsDauer(v.tagMinuten)} von 12 Std. · Quartal ${alsDauer(v.quartal)} von 780 Std.`))
      for (const w of v.warnungen) karte.append(h('p', { class: w.stufe === 'ueber' ? 'fehler' : 'warnung' }, w.text))
    }
  }
  for (const hinweis of pruefeAuswahl(alsPosten(z.auswahl), z.tag).hinweise) karte.append(h('p', { class: 'warnung' }, hinweis.text))
  if (z.meldung) karte.append(h('p', { class: z.meldung.gut ? 'erfolg' : 'fehler', role: z.meldung.gut ? 'status' : 'alert' }, z.meldung.text))
  if (z.speicherfehler) karte.append(h('p', { class: 'fehler', role: 'alert' }, `${z.speicherfehler} Die Einträge gelten nur, bis das Programm schließt.`))

  karte.append(
    h(
      'div',
      { class: 'leiste unten' },
      h('button', { class: 'knopf haupt gross', disabled: z.auswahl.length === 0, click: trageAuswahlEin }, z.auswahl.length > 1 ? `${z.auswahl.length} Ziffern eintragen` : 'Eintragen'),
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

function tagekarte(bild: ReturnType<typeof quartalsbild>, heute: string): HTMLElement {
  const karte = h('section', { class: 'karte' }, h('h2', {}, 'Eingetragen nach Tagen'), h('p', { class: 'hinweis' }, 'Anklicken zeigt die Ziffern des Tages. Ins Tagesprofil zählen nur Leistungen mit der Eignung „Tages- und Quartalsprofil“.'))
  if (bild.stand.tage.length === 0) {
    karte.append(h('p', { class: 'fuss' }, 'In diesem Quartal ist noch nichts eingetragen.'))
    return karte
  }
  const liste = h('div', { class: 'tage' })
  for (const t of bild.stand.tage) {
    const inhalt = h('ul', { class: 'tagesziffern' })
    /** Erst beim Aufklappen füllen — mit einer Probeabrechnung sind es viele Zeilen je Tag. */
    const fuelle = () => {
      if (inhalt.childElementCount > 0) return
      const posten = bild.verbund.posten.filter((p) => p.tag === t.tag).sort((a, b) => quartalsminuten(b) - quartalsminuten(a) || a.gop.localeCompare(b.gop))
      for (const p of posten) {
        inhalt.append(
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
              : h('span', { class: 'fuss' }, 'Abrechnung')
          )
        )
      }
    }
    const klappe = h(
      'details',
      {
        class: 'tag',
        open: t.tag === heute,
        toggle: () => {
          if (klappe.open) fuelle()
        },
      },
      h('summary', {}, h('b', { class: 'wann' }, datum(t.tag)), balken(t.tagesprofil, TAGESGRENZE), h('span', { class: `dauer ${ampelVon(t.tagesprofil, TAGESGRENZE)}` }, alsDauer(t.tagesprofil)), h('span', { class: 'fuss quartalsanteil' }, `Quartal +${alsDauer(t.quartalsprofil)}`), h('span', { class: 'pfeil', 'aria-hidden': 'true' }, '⌄')),
      inhalt
    )
    if (klappe.open) fuelle()
    liste.append(klappe)
  }
  karte.append(liste)
  return karte
}

function monatskarte(bild: ReturnType<typeof quartalsbild>): HTMLElement | null {
  if (bild.stand.monate.length === 0) return null
  const zeile = (name: string, tag: string, quartal: string, hoechster: string, ueber: string, klasse = '') => h('tr', { class: klasse }, h('td', {}, name), h('td', { class: 'zahl' }, tag), h('td', { class: 'zahl' }, quartal), h('td', { class: 'zahl' }, hoechster), h('td', { class: 'zahl' }, ueber))
  return h(
    'section',
    { class: 'karte' },
    h('h2', {}, 'Nach Monaten'),
    h('p', { class: 'hinweis ohne' }, 'Für Monate gibt es keine Grenze der KV — die Tabelle zeigt, wie sich das Quartal verteilt.'),
    h(
      'table',
      { class: 'monate' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Monat'), h('th', { class: 'zahl' }, 'Tagesprofil'), h('th', { class: 'zahl' }, 'Quartalsprofil'), h('th', { class: 'zahl' }, 'Höchster Tag'), h('th', { class: 'zahl' }, 'Tage über 12 Std.'))),
      h(
        'tbody',
        {},
        ...bild.stand.monate.map((m) =>
          zeile(
            new Date(`${m.monat}-01T00:00:00Z`).toLocaleDateString('de-DE', { timeZone: 'UTC', month: 'long', year: 'numeric' }),
            alsDauer(m.tagesprofil),
            alsDauer(m.quartalsprofil),
            m.hoechsterTag ? `${alsDauer(m.hoechsterTag.minuten)} (${datum(m.hoechsterTag.tag)})` : '—',
            String(m.tageUeberGrenze)
          )
        ),
        zeile(`Quartal ${quartalAlsText(bild.quartal)}`, alsDauer(bild.stand.monate.reduce((s, m) => s + m.tagesprofil, 0)), alsDauer(bild.stand.quartal), '', String(bild.stand.tageUeberGrenze.length), 'summe')
      )
    )
  )
}

function abrechnungskarte(bild: ReturnType<typeof quartalsbild>, bestand: Gesamtbestand | null): HTMLElement | null {
  const geladen = bestand?.quartale ?? []
  if (geladen.length === 0 && !bild.abrechnung) return null
  const karte = h('section', { class: 'karte' }, h('h2', {}, 'Probeabrechnung als Grundlage'), h('p', { class: 'hinweis' }, 'Die Zählwerte einer geladenen .CON-Datei machen das Profil vollständig: wie oft jede Ziffer an jedem Tag steht — ohne Patientenbezug. Für die Tage danach zählen die Einträge von Hand.'))

  if (bild.abrechnung && bild.verbund.abgedecktBis) {
    const v = bild.verbund
    const anteil = v.leistungen > 0 ? Math.floor((v.mitZeit / v.leistungen) * 100) : 100
    karte.append(
      h(
        'p',
        { class: 'vorschau' },
        `Quartal ${quartalAlsText(bild.quartal)}: Probeabrechnung bis ${datum(v.abgedecktBis!, true)}, übernommen am ${new Date(bild.abrechnung.uebernommenAm).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}. ${v.leistungen.toLocaleString('de-DE')} Leistungen, davon ${anteil} % mit Prüfzeit gerechnet.` +
          (v.ueberdeckt > 0 ? ` ${v.ueberdeckt === 1 ? '1 eigener Eintrag liegt' : `${v.ueberdeckt} eigene Einträge liegen`} an abgedeckten Tagen und ${v.ueberdeckt === 1 ? 'zählt' : 'zählen'} nicht zusätzlich.` : '')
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
  }

  const knoepfe = h('div', { class: 'leiste unten' })
  for (const q of geladen) {
    knoepfe.append(
      h(
        'button',
        {
          class: 'knopf',
          click: () => {
            const { beginn, ende } = quartalsgrenzen(q)
            const ziffern = zaehleLeistungen(bestand!.faelleIm(q), beginn, ende)
            aendereStand(uebernehmeAbrechnung(z.stand, q, ziffern, new Date()))
            z.quartal = q
            z.meldung = null
            neuZeichnen()
          },
        },
        `Zählwerte ${quartalAlsText(q)} ${z.stand.abrechnung[q] ? 'erneuern' : 'übernehmen'}`
      )
    )
  }
  if (geladen.length > 0) karte.append(knoepfe)
  else karte.append(h('p', { class: 'fuss oben' }, 'Zum Erneuern die .CON-Datei im Reiter „Prüfung“ laden.'))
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
export function ziffernansicht(bestand: Gesamtbestand | null): { abschnitte: (HTMLElement | null)[]; fenster: HTMLDialogElement | null } {
  if (!z.bereit) return { abschnitte: [h('section', { class: 'karte' }, h('p', { class: 'hinweis ohne' }, 'Lade die gespeicherten Einträge …'))], fenster: null }

  const heute = heuteInBerlin()
  const laufendes = quartalVonDatum(heute)!
  if (z.quartal > laufendes) z.quartal = laufendes
  if (z.tag > heute) z.tag = heute
  const istLaufend = z.quartal === laufendes
  const bild = quartalsbild(z.stand, z.quartal, heute)
  const s = bild.stand
  const ueber = s.tageUeberGrenze.length

  const wechsle = (schritte: number) => () => {
    z.quartal = verschiebeQuartal(z.quartal, schritte)
    neuZeichnen()
  }
  const kopfzeile = h(
    'div',
    { class: 'ziffernkopf' },
    h('div', {}, h('h2', {}, 'Zifferneingabe'), h('p', { class: 'fuss' }, `Zeitprofil der Praxis · Prüfzeiten laut EBM ${EBM_STAND} · auf diesem Rechner gespeichert`)),
    h(
      'nav',
      { 'aria-label': 'Quartal' },
      h('button', { class: 'knopf', 'aria-label': 'Vorheriges Quartal', click: wechsle(-1) }, '‹'),
      h('b', {}, `Quartal ${quartalAlsText(z.quartal)}`),
      h('button', { class: 'knopf', 'aria-label': 'Nächstes Quartal', disabled: istLaufend, click: wechsle(1) }, '›')
    )
  )

  const kennzahlen = h(
    'div',
    { class: 'kennzahlen' },
    istLaufend ? kennzahl('Heute — Tagesprofil', s.heute, TAGESGRENZE, alsDauer(s.heute), 'Grenze: 12 Stunden') : null,
    kennzahl('Quartalsprofil', s.quartal, QUARTALSGRENZE, alsDauer(s.quartal), 'Grenze: 780 Stunden'),
    istLaufend ? kennzahl('Hochrechnung Quartalsende', s.hochrechnung ?? 0, QUARTALSGRENZE, s.hochrechnung === null ? '—' : alsDauer(s.hochrechnung), 'Nach Werktagen, wenn es so weiterläuft') : null,
    // Der dritte Tag IST die Auffälligkeit (rot); der zweite ist der letzte freie (gelb).
    kennzahl('Tage über 12 Stunden', ueber >= AUFFAELLIGE_TAGE ? AUFFAELLIGE_TAGE : ueber === AUFFAELLIGE_TAGE - 1 ? AUFFAELLIGE_TAGE * 0.8 : ueber, AUFFAELLIGE_TAGE, String(ueber), `Auffällig ab ${AUFFAELLIGE_TAGE} Tagen im Quartal`)
  )

  return {
    abschnitte: [
      kopfzeile,
      z.lademeldung ? h('p', { class: 'warnung', role: 'alert' }, z.lademeldung) : null,
      ...s.warnungen.map((w) => h('p', { class: w.stufe === 'ueber' ? 'fehler' : 'warnung' }, w.text)),
      kennzahlen,
      eintragskarte(heute),
      kikarte(),
      tagekarte(bild, heute),
      monatskarte(bild),
      abrechnungskarte(bild, bestand),
      ruecksetzkarte(),
    ],
    fenster: ruecksetzfenster(),
  }
}
