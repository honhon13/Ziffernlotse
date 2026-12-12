import { personentext } from '../../kern/kvabrechnung/personensuche'
import type { Gesamtbestand } from '../../kern/kvabrechnung/pruefung'
import { AUFFAELLIGE_TAGE, aerzteIm, auffaellig, grenzenFuer, hochrechnungFuer, pruefzeiten, stundenText, type Prueftag } from '../../kern/kvabrechnung/pruefzeiten'
import { quartalAlsText, quartalVonDatum, verschiebeQuartal } from '../../kern/kvabrechnung/quartal'
import type { Quartal } from '../../kern/kvabrechnung/typen'
import { EBM_STAND } from '../../kern/ziffernvorschlag/ebmzeiten'
import { UMFANG_TITEL, arztbezeichnung, versorgungsumfang } from '../../kern/kvabrechnung/arztnummer'
import { quelle as aerztequelle } from './aerzte'
import { h } from './dom'

/**
 * Reiter „Prüfzeiten GKV": Tages- und Quartalsprofil der Plausibilitäts-
 * prüfung aus der aktiven Version — je Arzt oder für die ganze Praxis, mit
 * Balken je Quartal und je Tag. Gerechnet wird in
 * `kern/kvabrechnung/pruefzeiten.ts`; hier steht nur die Darstellung.
 *
 * Die Diagramme sind SVG mit Attributen (keine Inline-Stile — die
 * Inhaltsrichtlinie sperrt sie). Jeder Balken trägt einen Tooltip (`<title>`),
 * und unter den Diagrammen steht dieselbe Zahl als Tabelle.
 */

const NS = 'http://www.w3.org/2000/svg'

interface Filter {
  quartal: Quartal | null
  /** LANR; `''` = ganze Praxis. */
  arzt: string | null
  /** `JJJJ-MM`; `''` = ganzes Quartal. */
  monat: string
  nurUeber: boolean
}

const filter: Filter = { quartal: null, arzt: null, monat: '', nurUeber: false }

/** Öffnet die Ansicht auf einem Quartal und Arzt — für den Sprung aus der Zifferneingabe. */
export function waehlePruefzeiten(quartal: Quartal, lanr: string | null): void {
  filter.quartal = quartal
  filter.arzt = lanr ?? ''
  filter.monat = ''
}

const zahl = (n: number) => n.toLocaleString('de-DE')
/** Heute in Deutschland, `JJJJ-MM-TT` — davon hängt ab, welches Quartal läuft. */
const heuteInBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
/** Farbe einer Kachel am Anteil der Grenze: rot darüber, gelb ab 90 %. */
const ampelVon = (anteil: number) => (anteil > 100 ? 'rot' : anteil >= 90 ? 'gelb' : 'gruen')
const tagKurz = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.`
const tagLang = (tag: string) => new Date(`${tag}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
function monateVon(quartal: Quartal): string[] {
  const jahr = quartal.slice(0, 4)
  const erster = (Number(quartal.slice(5)) - 1) * 3 + 1
  return [0, 1, 2].map((i) => `${jahr}-${String(erster + i).padStart(2, '0')}`)
}

function svg(tag: string, attribute: Record<string, string | number>, ...kinder: (SVGElement | string)[]): SVGElement {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attribute)) el.setAttribute(k, String(v))
  for (const kind of kinder) el.append(kind)
  return el
}

/** Ein runder Wert für die oberste Achsenmarke. */
function achsenmaximum(wert: number): number {
  const stufen = [1, 2, 2.5, 3, 4, 5, 6, 8, 10]
  const basis = 10 ** Math.floor(Math.log10(Math.max(wert, 1)))
  return (stufen.find((s) => s * basis >= wert) ?? 10) * basis
}

/** Balken oben abgerundet (4 px), unten auf der Grundlinie gerade. */
function balkenpfad(x: number, y: number, b: number, hoehe: number): string {
  const r = Math.min(4, b / 2, hoehe)
  return `M${x},${y + hoehe}V${y + r}Q${x},${y} ${x + r},${y}H${x + b - r}Q${x + b},${y} ${x + b},${y + r}V${y + hoehe}Z`
}

interface Balken {
  schluessel: string
  beschriftung: string
  /** Minuten. */
  wert: number
  tooltip: string
  ueber: boolean
  gewaehlt?: boolean
  klick?: () => void
  /** Hochgerechneter Wert (Minuten) — als gestrichelter Umriss hinter dem Balken. */
  prognose?: number
}

/**
 * Ein Balkendiagramm in Stunden: eine Achse, eine Grenzlinie, auf Wunsch eine
 * gestrichelte Durchschnittslinie. Beschriftet wird jeder `jeder`-te Balken.
 */
function balkendiagramm({
  balken,
  grenze,
  grenzText,
  schnitt,
  hoehe = 240,
  jeder = 1,
  titel,
  breite = 720,
}: {
  balken: Balken[]
  grenze: number
  grenzText: string
  schnitt?: number
  hoehe?: number
  jeder?: number
  titel: string
  /** Breite des Koordinatensystems: kleiner für schmale Karten, damit die Schrift lesbar bleibt. */
  breite?: number
}): SVGElement {
  const links = 52
  const rechts = 12
  const oben = 18
  const unten = 26
  const flaeche = hoehe - oben - unten
  const max = achsenmaximum(Math.max(grenze * 1.08, ...balken.map((b) => Math.max(b.wert, b.prognose ?? 0))) / 60) * 60
  const y = (minuten: number) => oben + flaeche - (minuten / max) * flaeche
  const feld = (breite - links - rechts) / Math.max(1, balken.length)
  const b = Math.max(2, Math.min(56, feld - 2))

  const bild = svg('svg', { viewBox: `0 0 ${breite} ${hoehe}`, class: 'pz-diagramm', role: 'img', 'aria-label': titel })
  // Achse: fünf Marken, dezent.
  for (let i = 0; i <= 4; i++) {
    const wert = (max / 4) * i
    bild.append(
      svg('line', { x1: links, x2: breite - rechts, y1: y(wert), y2: y(wert), class: 'pz-gitter' }),
      svg('text', { x: links - 8, y: y(wert) + 4, class: 'pz-achse', 'text-anchor': 'end' }, stundenText(wert))
    )
  }
  balken.forEach((eintrag, i) => {
    const x = links + i * feld + (feld - b) / 2
    const hoeheBalken = Math.max(eintrag.wert > 0 ? 1 : 0, (eintrag.wert / max) * flaeche)
    const gruppe = svg('g', { class: `pz-balken${eintrag.ueber ? ' ueber' : ''}${eintrag.gewaehlt === false ? ' blass' : ''}`, 'data-schluessel': eintrag.schluessel })
    // Die Trefferfläche ist das ganze Feld, nicht nur der Balken.
    gruppe.append(svg('title', {}, eintrag.tooltip), svg('rect', { x: links + i * feld, y: oben, width: feld, height: flaeche, class: 'pz-treffer' }))
    if (eintrag.prognose && eintrag.prognose > eintrag.wert) {
      const hoeheProg = (eintrag.prognose / max) * flaeche
      gruppe.append(svg('path', { d: balkenpfad(x, y(0) - hoeheProg, b, hoeheProg), class: `pz-prognose${eintrag.prognose > grenze ? ' ueber' : ''}` }))
    }
    if (hoeheBalken > 0) gruppe.append(svg('path', { d: balkenpfad(x, y(0) - hoeheBalken, b, hoeheBalken) }))
    if (eintrag.klick) {
      gruppe.setAttribute('tabindex', '0')
      gruppe.setAttribute('role', 'button')
      gruppe.addEventListener('click', eintrag.klick)
      gruppe.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') eintrag.klick!()
      })
    }
    bild.append(gruppe)
    if (i % jeder === 0) bild.append(svg('text', { x: links + i * feld + feld / 2, y: hoehe - 8, class: 'pz-achse', 'text-anchor': jeder > 1 ? 'start' : 'middle' }, eintrag.beschriftung))
  })
  // Grenze und Durchschnitt über den Balken.
  bild.append(
    svg('line', { x1: links, x2: breite - rechts, y1: y(grenze), y2: y(grenze), class: 'pz-grenze' }),
    svg('text', { x: breite - rechts, y: y(grenze) - 5, class: 'pz-linientext', 'text-anchor': 'end' }, grenzText)
  )
  if (schnitt !== undefined && schnitt > 0) {
    bild.append(
      svg('line', { x1: links, x2: breite - rechts, y1: y(schnitt), y2: y(schnitt), class: 'pz-schnitt' }),
      svg('text', { x: links + 6, y: y(schnitt) - 5, class: 'pz-linientext' }, `Durchschnitt (${stundenText(schnitt)})`)
    )
  }
  return bild
}

function auswahl(id: string, beschriftung: string, wert: string, optionen: [string, string][], aendern: (wert: string) => void): HTMLElement {
  const feld = h('select', { id, change: (e: Event) => aendern((e.target as HTMLSelectElement).value) }, ...optionen.map(([w, text]) => h('option', { value: w, selected: w === wert }, text)))
  return h('label', { class: 'pz-filter' }, h('span', {}, beschriftung), feld)
}

export function pruefzeitansicht({
  bestand,
  aktiv,
  zeichne,
  zumUpload,
  zuDenAerzten,
}: {
  bestand: Gesamtbestand | null
  aktiv: boolean
  zeichne: () => void
  zumUpload: () => void
  /** Der Versorgungsauftrag steht je Arzt in den Einstellungen. */
  zuDenAerzten: () => void
}): HTMLElement[] {
  if (!aktiv || !bestand || bestand.quartale.length === 0) {
    return [
      h(
        'section',
        { class: 'karte', id: 'pz-ohne-version' },
        h('h2', {}, 'Keine Version aktiv'),
        h('p', {}, 'Die Prüfzeiten werden aus der aktiven Version eines CON-Pakets berechnet. Noch ist keine aktiv.'),
        h('button', { class: 'knopf haupt oben', click: zumUpload }, 'Zum Dateiupload')
      ),
    ]
  }

  const quartale = [...bestand.quartale].sort()
  if (!filter.quartal || !quartale.includes(filter.quartal)) {
    filter.quartal = quartale[quartale.length - 1]
    filter.monat = ''
  }
  const quartal = filter.quartal
  const aerzte = aerzteIm(bestand, quartale)
  // Standard: der Arzt mit den meisten Leistungen — die Profile gelten je Arzt.
  if (filter.arzt === null || (filter.arzt !== '' && !aerzte.includes(filter.arzt))) filter.arzt = aerzte[0] ?? ''
  const lanr = filter.arzt || null
  // Name und LANR kommen aus den Einstellungen; der Name aus dem Dateikopf hilft nur bei einer LANR, die dort fehlt.
  const arztname = (nr: string) => arztbezeichnung(aerztequelle.aerzte(), nr, bestand.aerzte.get(nr) ?? '')
  // Der Versorgungsauftrag steht je Arzt in den Einstellungen; ohne Eintrag gilt voll. Ganze Praxis: die Summe.
  const umfangVon = (nr: string) => versorgungsumfang(aerztequelle.aerzte(), nr) ?? 1
  const umfaenge = lanr ? [umfangVon(lanr)] : aerzte.length ? aerzte.map(umfangVon) : [1]
  const summe = umfaenge.reduce((s, u) => s + u, 0)
  const grenzen = grenzenFuer(summe / umfaenge.length, umfaenge.length)
  const umfangtext = lanr
    ? `${UMFANG_TITEL[String(umfangVon(lanr))]}${versorgungsumfang(aerztequelle.aerzte(), lanr) === null ? ' (nicht hinterlegt)' : ''}`
    : `${summe.toLocaleString('de-DE')} volle Aufträge`
  const stand = pruefzeiten(bestand, quartal, lanr, grenzen)
  const ergebnis = auffaellig(stand, grenzen)
  // Hochrechnung nur im laufenden Quartal — dieselbe Rechnung wie in der Zifferneingabe.
  const heute = heuteInBerlin()
  const laufendes = quartalVonDatum(heute)
  const hoch = hochrechnungFuer(stand, heute)
  const monate = monateVon(quartal)
  if (filter.monat && !monate.includes(filter.monat)) filter.monat = ''

  // ── Filter: wer, wann, wie fein — der Versorgungsauftrag bestimmt die Grenze ──
  const filterleiste = h(
    'div',
    { class: 'pz-filterleiste', role: 'group', 'aria-label': 'Filter' },
    auswahl('pz-arzt', 'Arzt', filter.arzt ?? '', [...aerzte.map((nr) => [nr, arztname(nr)] as [string, string]), ['', `Ganze Praxis${aerzte.length > 1 ? ` (${aerzte.length} Ärzte)` : ''}`]], (w) => {
      filter.arzt = w
      zeichne()
    }),
    auswahl('pz-quartal', 'Quartal', quartal, [...quartale].reverse().map((q) => [q, `${quartalAlsText(q)}${q === laufendes ? ' (laufend)' : ''}`]), (w) => {
      filter.quartal = w
      filter.monat = ''
      zeichne()
    }),
    auswahl('pz-monat', 'Zeitraum', filter.monat, [['', 'ganzes Quartal'], ...monate.map((m) => [m, MONATE[Number(m.slice(5)) - 1]] as [string, string])], (w) => {
      filter.monat = w
      zeichne()
    }),
    h(
      'div',
      { class: 'pz-filter pz-umfang', id: 'pz-umfang' },
      h('span', {}, 'Versorgungsauftrag'),
      h('span', { class: 'pz-wert' }, umfangtext, h('button', { class: 'textknopf', id: 'pz-umfang-aendern', click: zuDenAerzten }, 'ändern'))
    )
  )

  // ── Kacheln: erst das Quartal (Stand, Hochrechnung), dann die Tage, dann der Vergleich ──
  const anteilVon = (minuten: number) => (grenzen.quartal > 0 ? Math.round((minuten / grenzen.quartal) * 100) : 0)
  const anteil = anteilVon(stand.quartalMinuten)
  const grenzText = `Grenze ${stundenText(grenzen.quartal)}${lanr ? '' : ` (${aerzte.length} × ${stundenText(grenzen.quartal / Math.max(1, aerzte.length))})`}`
  const quartalskachel = h(
    'div',
    { class: `pz-kachel gross pz-${ampelVon(anteil)}`, id: 'pz-quartalsprofil' },
    h('span', { class: 'titel' }, hoch ? 'Quartalsprofil bisher' : 'Quartalsprofil'),
    h('b', { class: 'wert' }, stundenText(stand.quartalMinuten)),
    h('span', { class: 'pz-marke' }, `${anteil} % der Grenze`),
    h('span', { class: 'unter' }, `${grenzText} · ${ergebnis.quartal ? 'überschritten' : 'eingehalten'}`)
  )
  const hochAnteil = hoch ? anteilVon(hoch.minuten) : 0
  const hochkachel = hoch
    ? h(
        'div',
        { class: `pz-kachel gross pz-${ampelVon(hochAnteil)}`, id: 'pz-hochrechnung', title: 'Was bis zum Stand der Datei zusammenkam, geteilt durch die vergangenen Werktage, mal alle Werktage des Quartals — wenn es so weiterläuft wie bisher. Feiertage zählen als Werktage.' },
        h('span', { class: 'titel' }, 'Hochrechnung Quartalsende'),
        h('b', { class: 'wert' }, stundenText(hoch.minuten)),
        h('span', { class: 'pz-marke' }, `${hochAnteil} % der Grenze`),
        h('span', { class: 'unter' }, `Nach ${hoch.werktageVergangen} von ${hoch.werktageGesamt} Werktagen (Stand ${tagKurz(hoch.stichtag)}) · ${hoch.minuten > grenzen.quartal ? 'würde überschritten' : 'bliebe eingehalten'}`)
      )
    : null
  const tagekachel = h(
    'div',
    { class: `pz-kachel pz-${ergebnis.tage ? 'rot' : stand.ueberTage.length > 0 ? 'gelb' : 'gruen'}`, id: 'pz-uebertage' },
    h('span', { class: 'titel' }, 'Tage über dem Tageslimit'),
    h('b', { class: 'wert' }, zahl(stand.ueberTage.length)),
    h('span', { class: 'unter' }, `über ${stundenText(grenzen.tag)} am Tag`),
    h('span', { class: 'unter' }, ergebnis.tage ? `auffällig: ab ${AUFFAELLIGE_TAGE} Tagen` : stand.ueberTage.length > 0 ? `auffällig erst ab ${AUFFAELLIGE_TAGE} Tagen` : 'an allen Tagen eingehalten')
  )
  const vergleichszeile = (titel: string, q: Quartal) => {
    const da = quartale.includes(q)
    const wert = da ? pruefzeiten(bestand, q, lanr, grenzen).quartalMinuten : 0
    const diff = stand.quartalMinuten - wert
    return h(
      'div',
      { class: 'pz-vergleich', 'data-vergleich': titel },
      h('span', {}, `${titel} ${quartalAlsText(q)}`),
      h('b', {}, da ? stundenText(wert) : '—'),
      h('span', { class: 'unter' }, da ? `${diff >= 0 ? '+' : '−'}${stundenText(Math.abs(diff))} jetzt` : 'nicht in der Version')
    )
  }
  const vergleichskachel = h(
    'div',
    { class: 'pz-kachel', id: 'pz-vergleich' },
    h('span', { class: 'titel' }, 'Vergleich Quartalsprofil'),
    vergleichszeile('Vorquartal', verschiebeQuartal(quartal, -1)),
    vergleichszeile('Vorjahr', verschiebeQuartal(quartal, -4))
  )
  const kacheln = h('div', { class: `pz-kacheln${hoch ? '' : ' ohne-hochrechnung'}` }, quartalskachel, hochkachel, tagekachel, vergleichskachel)

  // ── Diagramm: Quartale ─────────────────────────────────────────────────────
  const quartalsbalken = quartale.map((q) => {
    const wert = q === quartal ? stand.quartalMinuten : pruefzeiten(bestand, q, lanr, grenzen).quartalMinuten
    const prognose = q === quartal ? hoch?.minuten : q === laufendes ? (hochrechnungFuer(pruefzeiten(bestand, q, lanr, grenzen), heute)?.minuten ?? undefined) : undefined
    return {
      schluessel: q,
      beschriftung: quartalAlsText(q),
      wert,
      prognose,
      ueber: wert > grenzen.quartal,
      gewaehlt: q === quartal,
      tooltip: `${quartalAlsText(q)}: ${stundenText(wert)} Quartalsprofil${prognose ? `, hochgerechnet ${stundenText(prognose)}` : ''} (Grenze ${stundenText(grenzen.quartal)})`,
      klick: () => {
        filter.quartal = q
        filter.monat = ''
        zeichne()
      },
    }
  })
  const quartalskarte = h(
    'section',
    { class: 'karte', id: 'pz-quartale' },
    h('h2', {}, 'Quartalsprüfzeit je Quartal'),
    h('p', { class: 'hinweis' }, `Alle Quartale der aktiven Version. Ein Klick auf einen Balken wählt das Quartal.${laufendes && quartale.includes(laufendes) ? ' Gestrichelt: die Hochrechnung des laufenden Quartals.' : ''}`),
    balkendiagramm({ balken: quartalsbalken, grenze: grenzen.quartal, grenzText: `Grenze (${stundenText(grenzen.quartal)})`, titel: 'Quartalsprüfzeit je Quartal', breite: 400, hoehe: 260 })
  )

  // ── Diagramm: Tage ─────────────────────────────────────────────────────────
  const imZeitraum = (t: Prueftag) => !filter.monat || t.tag.startsWith(filter.monat)
  const tage = stand.tage.filter(imZeitraum)
  const tagesbalken = tage.map((t) => ({
    schluessel: t.tag,
    beschriftung: tagKurz(t.tag),
    wert: t.minuten,
    ueber: t.minuten > grenzen.tag,
    tooltip: `${tagLang(t.tag)}: ${stundenText(t.minuten)} Tagesprofil, ${zahl(t.posten.length)} Leistungen`,
  }))
  const tageskarte = h(
    'section',
    { class: 'karte', id: 'pz-tage' },
    h('h2', {}, `Tagesprüfzeit je Tag · ${filter.monat ? `${MONATE[Number(filter.monat.slice(5)) - 1]} ${filter.monat.slice(0, 4)}` : quartalAlsText(quartal)}`),
    h('p', { class: 'hinweis' }, 'Nur Leistungen, die nach Anhang 3 ins Tagesprofil zählen; Tage ohne solche Leistungen fehlen. Rot: über dem Tageslimit.'),
    tage.length === 0
      ? h('p', { class: 'fuss oben' }, 'Keine Leistungen mit Tagesprüfzeit in diesem Zeitraum.')
      : balkendiagramm({ balken: tagesbalken, grenze: grenzen.tag, grenzText: `Tageslimit (${stundenText(grenzen.tag)})`, schnitt: stand.durchschnittMinuten, jeder: Math.max(1, Math.ceil(tage.length / 12)), titel: 'Tagesprüfzeit je Tag' }),
    tage.length === 0
      ? null
      : h(
          'details',
          { class: 'pz-tabelle' },
          h('summary', {}, 'Als Tabelle'),
          h(
            'table',
            {},
            h('thead', {}, h('tr', {}, h('th', {}, 'Tag'), h('th', { class: 'zahl' }, 'Tagesprofil'), h('th', { class: 'zahl' }, 'Leistungen'))),
            h('tbody', {}, ...tage.map((t) => h('tr', { class: t.minuten > grenzen.tag ? 'pz-zeile-ueber' : '' }, h('td', {}, tagLang(t.tag)), h('td', { class: 'zahl' }, stundenText(t.minuten)), h('td', { class: 'zahl' }, zahl(t.posten.length)))))
          )
        )
  )

  // ── Leistungen an Tagen über dem Limit ──────────────────────────────────────
  const ueber = stand.ueberTage.filter(imZeitraum)
  const name = (nr: string) => {
    return [nr, personentext(bestand.namen.get(nr))].filter(Boolean).join(' · ')
  }
  const listenkarte = h(
    'section',
    { class: 'karte', id: 'pz-ueberschreitungen' },
    h('h2', {}, 'Leistungen an Tagen mit überschrittener Tagesprüfzeit'),
    ueber.length === 0
      ? h('p', { class: 'erfolg flach', id: 'pz-keine-ueberschreitung' }, `Die Tagesprüfzeit wurde ${filter.monat ? 'in diesem Monat' : 'im Quartal'} an allen Tagen eingehalten.`)
      : h(
          'div',
          {},
          h(
            'label',
            { class: 'schalter' },
            h('input', { type: 'checkbox', id: 'pz-nur-groesste', checked: filter.nurUeber, change: (e: Event) => { filter.nurUeber = (e.target as HTMLInputElement).checked; zeichne() } }),
            h('span', {}, 'Je Tag nur die Leistungen mit der meisten Zeit (die ersten zehn)')
          ),
          ...ueber.map((t) =>
            h(
              'details',
              { class: 'pz-tag', open: true, 'data-tag': t.tag },
              h('summary', {}, h('b', {}, tagLang(t.tag)), ` · ${stundenText(t.minuten)} · ${stundenText(t.minuten - grenzen.tag)} über dem Limit`),
              h(
                'table',
                {},
                h('thead', {}, h('tr', {}, h('th', {}, 'Ziffer'), h('th', {}, 'Patient'), h('th', { class: 'zahl' }, 'Anzahl'), h('th', { class: 'zahl' }, 'Prüfzeit'))),
                h('tbody', {}, ...(filter.nurUeber ? t.posten.slice(0, 10) : t.posten).map((p) => h('tr', {}, h('td', {}, h('b', {}, p.gop)), h('td', {}, name(p.patientennummer)), h('td', { class: 'zahl' }, zahl(p.anzahl)), h('td', { class: 'zahl' }, `${zahl(p.minuten)} Min.`))))
              )
            )
          )
        ),
    h(
      'div',
      { class: 'pz-hinweise' },
      h('h3', {}, 'Hinweise'),
      h(
        'ul',
        {},
        h('li', {}, `Eine Überschreitung ist kein Abrechnungsfehler. Sie ist ein Aufgreifkriterium: Ab ${AUFFAELLIGE_TAGE} Tagen über 12 Stunden oder einem Quartalsprofil über 780 Stunden sieht die KV genauer hin (Abrechnungsprüfungs-Richtlinien § 8 Abs. 4).`),
        h('li', {}, 'Prüfen Sie an diesen Tagen: Stimmen Datum und Arzt (LANR) jeder Leistung? Wurden Leistungen einer Vertretung oder einer anderen Ärztin unter dieser Nummer erfasst? Ist eine Ziffer doppelt?'),
        h('li', {}, 'Die Profile gelten je Arzt. „Ganze Praxis“ zählt alle zusammen und vervielfacht die Grenzen mit der Zahl der Ärzte (§ 8 Abs. 6).'),
        h('li', {}, `Prüfzeiten und Profile nach Anhang 3 des EBM ${EBM_STAND}. Die 03000 rechnet mit der Zeit ihrer Altersklasse. Notdienst-, Vertretungs- und belegärztliche Scheine sind nicht eingelesen.`),
        stand.ohneZeit.length > 0 ? h('li', {}, `Ohne Prüfzeit im Anhang 3 und deshalb nicht gezählt: ${stand.ohneZeit.length} Ziffern (regionale Symbolnummern, Kennzeichnungen), z. B. ${stand.ohneZeit.slice(0, 6).join(', ')}.`) : null
      )
    )
  )

  return [filterleiste, kacheln, h('div', { class: 'pz-diagramme' }, quartalskarte, tageskarte), listenkarte]
}
