import { personentext } from '../../kern/kvabrechnung/personensuche'
import type { Gesamtbestand } from '../../kern/kvabrechnung/pruefung'
import { AUFFAELLIGE_TAGE, aerzteIm, auffaellig, grenzenFuer, hochrechnungFuer, pruefzeiten, stundenKurz, stundenText, type Prueftag } from '../../kern/kvabrechnung/pruefzeiten'
import { quartalAlsText, quartalVonDatum, verschiebeQuartal } from '../../kern/kvabrechnung/quartal'
import type { Quartal } from '../../kern/kvabrechnung/typen'
import { EBM_STAND } from '../../kern/ziffernvorschlag/ebmzeiten'
import { UMFANG_TITEL, arztbezeichnung, eigeneLanr, versorgungsumfang } from '../../kern/kvabrechnung/arztnummer'
import { kalender as baueKalender, type Kalendertag } from '../../kern/kvabrechnung/kalender'
import { KATEGORIE_TITEL } from '../../kern/kvabrechnung/konfiguration'
import { regel } from '../../kern/kvabrechnung/regeln'
import type { Hinweis } from '../../kern/kvabrechnung/typen'
import { arztAusKonto, quelle as aerztequelle } from './aerzte'
import { h } from './dom'
import { leerkarte } from './menue'
import { gemerktesQuartal, merkeQuartal, quartalsknoepfe } from './quartalswahl'
import type { Praxispruefzeit } from '../../kern/ziffernvorschlag/praxisfragen'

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
  /** Im Kalender gewählter Tag, `JJJJ-MM-TT`; `''` = keiner. */
  tag: string
  /** Unterreiter: die Kacheln mit Diagrammen oder der Kalender. */
  ansicht: 'kacheln' | 'kalender'
}

const filter: Filter = { quartal: null, arzt: null, monat: '', nurUeber: false, tag: '', ansicht: 'kacheln' }

/** Öffnet die Ansicht auf einem Quartal und Arzt — für den Sprung aus der Zifferneingabe. */
export function waehlePruefzeiten(quartal: Quartal, lanr: string | null): void {
  filter.quartal = quartal
  merkeQuartal(quartal)
  filter.arzt = lanr ?? ''
  filter.monat = ''
  filter.tag = ''
  filter.ansicht = 'kacheln'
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
      // Die Achse zählt in vollen Stunden — kurz, damit sie links nicht abgeschnitten wird.
      svg('text', { x: links - 8, y: y(wert) + 4, class: 'pz-achse', 'text-anchor': 'end' }, `${Math.round(wert / 60).toLocaleString('de-DE')} h`)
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

/**
 * Der Stand, den der Reiter zeigt: Quartal, Arzt, Grenzen, Profil, Hochrechnung — aus den Filtern des Reiters.
 * Der KI-Lotse fragt denselben Stand ab (`pruefzeitFuerLotse`), damit seine Antwort mit dem Reiter übereinstimmt.
 */
function berechne(bestand: Gesamtbestand) {
  const quartale = [...bestand.quartale].sort()
  // Was in einem anderen Reiter gewählt wurde, gilt auch hier.
  const gemerkt = gemerktesQuartal(quartale)
  if (gemerkt && gemerkt !== filter.quartal) {
    filter.quartal = gemerkt
    filter.monat = ''
    filter.tag = ''
  }
  if (!filter.quartal || !quartale.includes(filter.quartal)) {
    filter.quartal = quartale[quartale.length - 1]
    filter.monat = ''
    filter.tag = ''
  }
  const quartal = filter.quartal
  // Ein Login, ein Arzt: Gezählt wird nur die LANR dieses Logins — andere Ärzte der Praxis haben ihr eigenes Login.
  // Ohne hinterlegte LANR bleiben alle aus der Datei wählbar (die Leiste oben sagt, was fehlt).
  const mitLogin = aerztequelle.aerzte().length > 0
  const aerzte = eigeneLanr(aerztequelle.aerzte(), aerzteIm(bestand, quartale))
  // Standard: der Arzt mit den meisten Leistungen — die Profile gelten je Arzt.
  if (filter.arzt === null || (filter.arzt !== '' && !aerzte.includes(filter.arzt)) || (mitLogin && filter.arzt === '')) filter.arzt = aerzte[0] ?? ''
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
  return { quartale, quartal, mitLogin, aerzte, lanr, arztname, grenzen, umfangtext, stand, ergebnis, heute, laufendes, hoch }
}

/** Für den KI-Lotsen („Wie viele Prüfzeit-Stunden habe ich noch?“): die Zahlen dieses Reiters — `null` ohne aktive Version. */
export function pruefzeitFuerLotse(bestand: Gesamtbestand | null, aktiv: boolean): Praxispruefzeit | null {
  if (!aktiv || !bestand || bestand.quartale.length === 0) return null
  const l = berechne(bestand)
  return {
    quartal: l.quartal,
    laufend: l.quartal === l.laufendes,
    arzt: l.lanr ? l.arztname(l.lanr) : null,
    umfang: l.lanr ? `Versorgungsauftrag ${l.umfangtext}` : `${l.umfangtext}`,
    minuten: l.stand.quartalMinuten,
    grenze: l.grenzen.quartal,
    tagesgrenze: l.grenzen.tag,
    tageUeber: l.stand.ueberTage.length,
    hoch: l.hoch ? { minuten: l.hoch.minuten, werktageVergangen: l.hoch.werktageVergangen, werktageGesamt: l.hoch.werktageGesamt, stichtag: l.hoch.stichtag } : null,
    bisTag: l.stand.bisTag,
  }
}

export function pruefzeitansicht({
  bestand,
  aktiv,
  zeichne,
  zumUpload,
  zuDenAerzten,
  hinweise = [],
  region = 'kvwl',
  zurPruefung,
}: {
  bestand: Gesamtbestand | null
  aktiv: boolean
  zeichne: () => void
  zumUpload: () => void
  /** Der Versorgungsauftrag steht je Arzt in den Einstellungen. */
  zuDenAerzten: () => void
  /** Offene (nicht abgehakte) Hinweise der Prüfung — für die Markierungen im Kalender. */
  hinweise?: readonly Hinweis[]
  /** KV-Bezirk — bestimmt die Feiertage. */
  region?: string
  /** Öffnet einen Patienten im Reiter „Prüfung". */
  zurPruefung?: (patientennummer: string) => void
}): HTMLElement[] {
  if (!aktiv || !bestand || bestand.quartale.length === 0) {
    return [
      leerkarte('pz-ohne-version', 'Die Prüfzeiten werden aus der aktiven Version eines CON-Pakets berechnet.', zumUpload),
    ]
  }

  const { quartale, quartal, mitLogin, aerzte, lanr, arztname, grenzen, umfangtext, stand, ergebnis, heute, laufendes, hoch } = berechne(bestand)
  const monate = monateVon(quartal)
  if (filter.monat && !monate.includes(filter.monat)) filter.monat = ''

  // ── Quartal: dieselbe Knopfreihe wie in Vorhaltepauschale und Bilanz ──
  const quartalswahl = quartalsknoepfe(
    quartale,
    quartal,
    (q) => {
      filter.quartal = q
      filter.monat = ''
      filter.tag = ''
      zeichne()
    },
    { id: 'pz-quartal', zusatz: (q) => (q === laufendes ? ' (laufend)' : '') }
  )

  // ── Filter: wer, wann, wie fein — der Versorgungsauftrag bestimmt die Grenze ──
  const filterleiste = h(
    'div',
    { class: 'pz-filterleiste', role: 'group', 'aria-label': 'Filter' },
    // Mit Login gibt es nichts zu wählen: Der Arzt steht rechts oben. Die Auswahl bleibt nur ohne hinterlegte LANR.
    mitLogin && aerzte.length <= 1
      ? null
      : auswahl('pz-arzt', 'Arzt', filter.arzt ?? '', [...aerzte.map((nr) => [nr, arztname(nr)] as [string, string]), ...(mitLogin ? [] : [['', `Ganze Praxis${aerzte.length > 1 ? ` (${aerzte.length} Ärzte)` : ''}`] as [string, string]])], (w) => {
          filter.arzt = w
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
      h('span', { class: 'pz-wert' }, umfangtext, h('button', { class: 'textknopf', id: 'pz-umfang-aendern', click: zuDenAerzten }, arztAusKonto() ? 'ansehen' : 'ändern'))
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
    // Ein Paket hat meist nur vier Quartale — das Vorjahr steht nur da, wenn die Version es enthält.
    quartale.includes(verschiebeQuartal(quartal, -4)) ? vergleichszeile('Vorjahr', verschiebeQuartal(quartal, -4)) : null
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
        merkeQuartal(q)
        filter.quartal = q
        filter.monat = ''
        filter.tag = ''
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
        mitLogin ? h('li', {}, 'Die Profile gelten je Arzt: Gezählt werden nur die Leistungen mit der LANR dieses Logins.') : h('li', {}, 'Die Profile gelten je Arzt. „Ganze Praxis“ zählt alle zusammen und vervielfacht die Grenzen mit der Zahl der Ärzte (§ 8 Abs. 6).'),
        h('li', {}, `Prüfzeiten und Profile nach Anhang 3 des EBM ${EBM_STAND}. Die 03000 rechnet mit der Zeit ihrer Altersklasse. Notdienst-, Vertretungs- und belegärztliche Scheine sind nicht eingelesen.`),
        stand.ohneZeit.length > 0 ? h('li', {}, `Ohne Prüfzeit im Anhang 3 und deshalb nicht gezählt: ${stand.ohneZeit.length} Ziffern (regionale Symbolnummern, Kennzeichnungen), z. B. ${stand.ohneZeit.slice(0, 6).join(', ')}.`) : null
      )
    )
  )

  // ── Unterreiter: die bisherige Ansicht mit Kacheln oder der Kalender ─────────
  const reiter = (wert: Filter['ansicht'], { id }: { id: string }, titel: string) =>
    h(
      'button',
      {
        class: 'pz-unterreiter',
        id,
        role: 'tab',
        type: 'button',
        'aria-selected': String(filter.ansicht === wert),
        click: () => {
          filter.ansicht = wert
          zeichne()
        },
      },
      titel
    )
  const umschalter = h('div', { class: 'pz-ansichten', role: 'tablist', 'aria-label': 'Ansicht' }, reiter('kacheln', { id: 'pz-ansicht-kacheln' }, 'Kachelansicht'), reiter('kalender', { id: 'pz-ansicht-kalender' }, 'Kalenderansicht'))

  if (filter.ansicht === 'kalender') {
    // Kalender: wer war wann da, und was fällt an dem Tag auf.
    return [umschalter, quartalswahl, filterleiste, kalenderansicht({ bestand, quartal, lanr, stand, grenzeTag: grenzen.tag, hinweise, region, monate: filter.monat ? [filter.monat] : monate, zeichne, name, zurPruefung })]
  }
  return [umschalter, quartalswahl, filterleiste, kacheln, h('div', { class: 'pz-diagramme' }, quartalskarte, tageskarte), listenkarte]
}

const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const patienten = (n: number) => `${zahl(n)} Patient${n === 1 ? '' : 'en'}`

/** Stufe der Einfärbung nach Anteil am Tageslimit: 1–3 Blau, gelb ab 90 %, rot darüber. */
function stufeVon(minuten: number, grenze: number): string {
  if (minuten <= 0) return ''
  const anteil = minuten / grenze
  return anteil > 1 ? 'k-rot' : anteil >= 0.9 ? 'k-gelb' : anteil >= 0.6 ? 'k-3' : anteil >= 0.3 ? 'k-2' : 'k-1'
}

/**
 * Monatskalender aus den Leistungstagen der aktiven Version: je Tag die Zahl
 * der Patienten und das Tagesprofil (Farbe), Marken für offene Prüfhinweise,
 * ungewöhnlich volle Tage und Leistungen an Wochenende oder Feiertag. Ein
 * Klick auf einen Tag zeigt darunter die Patienten mit ihren Ziffern.
 * Gerechnet wird in `kern/kvabrechnung/kalender.ts`.
 */
function kalenderansicht({
  bestand,
  quartal,
  lanr,
  stand,
  grenzeTag,
  hinweise,
  region,
  monate,
  zeichne,
  name,
  zurPruefung,
}: {
  bestand: Gesamtbestand
  quartal: Quartal
  lanr: string | null
  stand: ReturnType<typeof pruefzeiten>
  grenzeTag: number
  hinweise: readonly Hinweis[]
  region: string
  monate: string[]
  zeichne: () => void
  name: (nr: string) => string
  zurPruefung?: (patientennummer: string) => void
}): HTMLElement {
  const k = baueKalender(bestand, quartal, lanr, { stand, hinweise, region })
  const jeTag = new Map(k.tage.map((t) => [t.tag, t]))
  if (filter.tag && !monate.some((m) => filter.tag.startsWith(m))) filter.tag = ''
  const gross = monate.length === 1
  const imBlick = k.tage.filter((t) => monate.some((m) => t.tag.startsWith(m)))
  const zahlen = {
    hinweise: imBlick.filter((t) => t.hinweise.length > 0).length,
    voll: imBlick.filter((t) => t.vielePatienten).length,
    frei: imBlick.filter((t) => t.frei && t.patienten.length > 0).length,
  }
  const waehle = (tag: string) => {
    filter.tag = filter.tag === tag ? '' : tag
    zeichne()
  }

  const zelle = (t: Kalendertag) => {
    const marken: HTMLElement[] = []
    if (t.hinweise.length > 0) marken.push(h('span', { class: 'k-marke k-hinweis', title: `${t.hinweise.length} offene Prüfhinweise an diesem Tag` }, gross ? `${t.hinweise.length} Hinweis${t.hinweise.length === 1 ? '' : 'e'}` : String(t.hinweise.length)))
    if (t.vielePatienten) marken.push(h('span', { class: 'k-marke k-voll', title: `Ungewöhnlich viele Patienten (üblich: ${zahl(k.ueblich ?? 0)})` }, gross ? 'viele Patienten' : '▲'))
    if (t.frei && t.patienten.length > 0) marken.push(h('span', { class: 'k-marke k-frei', title: `Leistungen an ${t.feiertag ?? (t.wochentag === 0 ? 'einem Sonntag' : 'einem Samstag')}` }, gross ? (t.feiertag ? 'Feiertag' : 'Wochenende') : '●'))
    const titel = [
      tagLang(t.tag),
      t.feiertag,
      t.patienten.length ? `${patienten(t.patienten.length)}, ${zahl(t.leistungen)} Leistungen` : 'keine Leistungen',
      t.minuten ? `${stundenText(t.minuten)} Tagesprofil` : null,
    ].filter(Boolean).join(' · ')
    const klassen = ['k-tag', stufeVon(t.minuten, grenzeTag), t.frei ? 'k-frei-tag' : '', t.patienten.length === 0 && t.hinweise.length === 0 ? 'k-leer' : '', filter.tag === t.tag ? 'gewaehlt' : ''].filter(Boolean).join(' ')
    const leer = t.patienten.length === 0 && t.hinweise.length === 0
    return h(
      leer ? 'div' : 'button',
      { class: klassen, 'data-tag': t.tag, title: titel, ...(leer ? {} : { type: 'button', 'aria-pressed': filter.tag === t.tag ? 'true' : 'false', click: () => waehle(t.tag) }) },
      h('span', { class: 'k-zeile' }, h('span', { class: 'k-nr' }, String(Number(t.tag.slice(8)))), !gross && marken.length ? h('span', { class: 'k-marken' }, ...marken) : null),
      gross && t.feiertag ? h('span', { class: 'k-feiertag' }, t.feiertag) : null,
      t.patienten.length ? h('span', { class: 'k-pat' }, gross ? patienten(t.patienten.length) : zahl(t.patienten.length)) : null,
      gross && t.minuten ? h('span', { class: 'k-std' }, stundenKurz(t.minuten)) : null,
      gross && marken.length ? h('span', { class: 'k-marken' }, ...marken) : null
    )
  }

  const monatsblatt = (m: string) => {
    const tage = k.tage.filter((t) => t.tag.startsWith(m))
    const versatz = (tage[0].wochentag + 6) % 7
    return h(
      'div',
      { class: 'k-monat', 'data-monat': m },
      h('h3', {}, `${MONATE[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`),
      h(
        'div',
        { class: 'k-raster', role: 'grid', 'aria-label': `${MONATE[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` },
        ...WOCHENTAGE.map((w, i) => h('span', { class: `k-kopf${i >= 5 ? ' k-we' : ''}` }, w)),
        ...Array.from({ length: versatz }, () => h('span', { class: 'k-luecke' })),
        ...tage.map(zelle)
      )
    )
  }

  const legende = h(
    'div',
    { class: 'k-legende' },
    h('span', {}, h('i', { class: 'k-punkt k-1' }), h('i', { class: 'k-punkt k-2' }), h('i', { class: 'k-punkt k-3' }), ' Tagesprofil'),
    h('span', {}, h('i', { class: 'k-punkt k-gelb' }), ` ab 90 % von ${stundenText(grenzeTag)}`),
    h('span', {}, h('i', { class: 'k-punkt k-rot' }), ` über ${stundenText(grenzeTag)}`),
    h('span', {}, h('span', { class: 'k-marke k-hinweis' }, gross ? 'Hinweis' : '2'), ` offene Prüfhinweise (${zahl(zahlen.hinweise)} Tage)`),
    h('span', {}, h('span', { class: 'k-marke k-voll' }, gross ? 'viele Patienten' : '▲'), ` ungewöhnlich voll (${zahl(zahlen.voll)})`),
    h('span', {}, h('span', { class: 'k-marke k-frei' }, gross ? 'Wochenende' : '●'), ` Leistungen an Wochenende/Feiertag (${zahl(zahlen.frei)})`)
  )

  const gewaehlt = filter.tag ? jeTag.get(filter.tag) : undefined
  return h(
    'section',
    { class: 'karte', id: 'pz-kalender' },
    h('h2', {}, `Kalender · ${monate.length === 1 ? `${MONATE[Number(monate[0].slice(5)) - 1]} ${monate[0].slice(0, 4)}` : quartalAlsText(quartal)}`),
    h(
      'p',
      { class: 'hinweis' },
      `Je Tag die Patienten, für die an dem Tag eine Ziffer abgerechnet ist${lanr ? ' (nur dieser Arzt)' : ''}; die Farbe zeigt das Tagesprofil. Ein Klick auf einen Tag zeigt die Patienten mit ihren Ziffern. ${k.ueblich !== null ? `Üblich sind ${zahl(k.ueblich)} Patienten an einem Werktag; ab ${zahl(k.vielAb ?? 0)} gilt ein Tag als ungewöhnlich voll.` : ''}`
    ),
    legende,
    h('div', { class: `k-monate${gross ? ' gross' : ''}` }, ...monate.map(monatsblatt)),
    gewaehlt ? tagesdetail(gewaehlt, { grenzeTag, name, zurPruefung, schliessen: () => waehle(gewaehlt.tag) }) : h('p', { class: 'fuss oben', id: 'k-ohne-tag' }, 'Wählen Sie einen Tag, um zu sehen, wer da war.'),
    h(
      'p',
      { class: 'fuss oben' },
      'Nur Tage mit abgerechneten Ziffern; Uhrzeiten stehen in der CON-Datei nur bei wenigen Ziffern, ein Besuch ohne Ziffer fehlt. Prüfhinweise gibt es nur für das geprüfte Quartal und nur, wenn ihr Tag feststeht; abgehakte zählen nicht. Feiertage nach dem eingestellten KV-Bezirk.'
    )
  )
}

function tagesdetail(
  t: Kalendertag,
  { grenzeTag, name, zurPruefung, schliessen }: { grenzeTag: number; name: (nr: string) => string; zurPruefung?: (nr: string) => void; schliessen: () => void }
): HTMLElement {
  const mitHinweis = new Set(t.hinweise.map((x) => x.patientennummer))
  const kopf = [
    patienten(t.patienten.length),
    `${zahl(t.leistungen)} Leistung${t.leistungen === 1 ? '' : 'en'}`,
    t.minuten ? `${stundenText(t.minuten)} Tagesprofil${t.minuten > grenzeTag ? ` (${stundenText(t.minuten - grenzeTag)} über dem Limit)` : ''}` : null,
    t.feiertag,
  ].filter(Boolean).join(' · ')
  const ziffertext = (p: Kalendertag['patienten'][number]) => p.ziffern.map((z) => (z.anzahl > 1 ? `${z.gop} ×${z.anzahl}` : z.gop)).join(', ')
  const hinweiszeile = (x: Hinweis) => {
    const r = regel(x.regel)
    return h(
      'li',
      {},
      h('span', { class: `k-kat k-kat-${(r?.kategorie ?? 'PRUEFEN').toLowerCase()}` }, r ? KATEGORIE_TITEL[r.kategorie] : 'Hinweis'),
      h('b', {}, x.gop),
      ` ${r?.titel ?? x.regel} · ${x.patientennummer ? name(x.patientennummer) : 'Ganze Praxis'}`,
      zurPruefung && x.patientennummer ? h('button', { class: 'textknopf', click: () => zurPruefung(x.patientennummer) }, 'In der Prüfung öffnen') : null
    )
  }
  return h(
    'div',
    { class: 'k-detail', id: 'k-detail', 'data-tag': t.tag },
    h('div', { class: 'k-detail-kopf' }, h('h3', {}, tagLang(t.tag)), h('span', { class: 'fuss' }, kopf), h('button', { class: 'textknopf', id: 'k-detail-schliessen', click: schliessen }, 'Schließen')),
    t.hinweise.length === 0
      ? null
      : h(
          'div',
          { class: 'k-detail-hinweise' },
          h('h4', {}, `Offene Prüfhinweise (${zahl(t.hinweise.length)})`),
          ...[t.hinweise.slice(0, 5), t.hinweise.slice(5)].map((teil, i) => {
            if (teil.length === 0) return null
            const liste = h('ul', {}, ...teil.map(hinweiszeile))
            return i === 0 ? liste : h('details', {}, h('summary', {}, `${zahl(teil.length)} weitere Hinweise`), liste)
          })
        ),

    t.patienten.length === 0
      ? h('p', { class: 'fuss oben' }, 'An diesem Tag ist keine Ziffer abgerechnet.')
      : h(
          'table',
          { class: 'k-tabelle' },
          h('thead', {}, h('tr', {}, h('th', { class: 'k-sp-patient' }, 'Patient'), h('th', {}, 'Ziffern'), h('th', { class: 'zahl k-sp-zeit' }, 'Prüfzeit'))),
          h(
            'tbody',
            {},
            ...t.patienten.map((p) =>
              h(
                'tr',
                { 'data-patient': p.patientennummer, class: mitHinweis.has(p.patientennummer) ? 'k-mit-hinweis' : '' },
                h('td', { title: name(p.patientennummer) }, name(p.patientennummer)),
                h('td', { class: 'k-ziffern', title: ziffertext(p) }, ziffertext(p)),
                h('td', { class: 'zahl' }, p.minuten ? `${zahl(p.minuten)} Min.` : '—')
              )
            )
          )
        )
  )
}
