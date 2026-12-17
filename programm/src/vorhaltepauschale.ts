import { rechneHoch } from '../../kern/kvabrechnung/hochrechnung'
import type { Gesamtbestand } from '../../kern/kvabrechnung/pruefung'
import { quartalAlsText, quartalVonDatum, quartalsbeginn, verschiebeQuartal } from '../../kern/kvabrechnung/quartal'
import type { Quartal } from '../../kern/kvabrechnung/typen'
import {
  ANGABEKRITERIEN,
  IMPFUNGEN_MINDESTENS,
  KRITERIEN_AB,
  QUALITAETSZIRKEL_KVWL,
  bewerteVorhaltepauschale,
  einstufung,
  faelleBisNaechsterGroesse,
  giltKriterienregel,
  kennzahlenVon,
  praxisgroesse,
  qualitaetszirkelVermerkt,
  type Einstufung,
} from '../../kern/kvabrechnung/vorhaltepauschale'
import { bagVorschlag, hausaerzteVorschlag, type Praxisangaben } from '../../kern/kvabrechnung/programmoberflaeche'
import { h } from './dom'
import { gemerktesQuartal, quartalsknoepfe, vergissQuartal } from './quartalswahl'

/**
 * Reiter „Vorhaltepauschale": die zehn Kriterien der hausärztlichen
 * Vorhaltepauschale (03040 mit den Zuschlägen 03041/03042) für ein Quartal der
 * aktiven Version. Gerechnet wird in `kern/kvabrechnung/vorhaltepauschale.ts`;
 * hier steht nur die Darstellung.
 *
 * Die zwei Kriterien, die nicht in der Abrechnung stehen (Zusammenarbeit,
 * Sprechzeiten), und die Zahl der Hausärzte gibt die Praxis an — NUR in den
 * Einstellungen (Karte „Praxis“, `praxisangaben` in einstellungen.json). Hier
 * stehen sie zum Lesen, mit dem Weg dorthin.
 */

/** Das gewählte Quartal; `null` heißt das jüngste der aktiven Version. */
let gewaehlt: Quartal | null = null
/** Zu welcher Version die Wahl gehört — nach einem Versionswechsel gilt wieder das jüngste Quartal. */
let gewaehltIn: string | null = null

const prozent = (anteil: number) => `${(anteil * 100).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} %`
const zahl = (n: number) => n.toLocaleString('de-DE')

/** „1 Impfung", „7 Impfungen". */
const menge = (n: number, [eins, mehr]: readonly [string, string]) => `${zahl(n)} ${n === 1 ? eins : mehr}`

const EINSTUFUNG_TEXT: Record<Einstufung, string> = { erfuellt: 'erfüllt', knapp: 'knapp', fern: 'weit entfernt' }

/** Tag im laufenden Quartal — „Tag 65 von 92"; `null`, wenn das Quartal nicht läuft. */
function quartalstag(quartal: Quartal, heute = new Date()): { tag: number; von: number } | null {
  const iso = `${heute.getFullYear()}-${String(heute.getMonth() + 1).padStart(2, '0')}-${String(heute.getDate()).padStart(2, '0')}`
  if (quartalVonDatum(iso) !== quartal) return null
  const tagIn = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86_400_000
  const beginn = tagIn(quartalsbeginn(quartal))
  const ende = tagIn(quartalsbeginn(verschiebeQuartal(quartal, 1)))
  return { tag: tagIn(iso) - beginn + 1, von: ende - beginn }
}

function balken(anteil: number, schwelle: number, text: string): HTMLElement {
  const wert = schwelle > 0 ? Math.min(100, Math.round((anteil / schwelle) * 100)) : 0
  const fuellung = h('span', { class: 'fuellung' })
  // Breite über das CSSOM: Die Inhaltsrichtlinie sperrt Inline-Stile.
  fuellung.style.width = `${wert}%`
  return h('span', { class: 'balken', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(wert), 'aria-label': text }, fuellung)
}

export function vorhalteansicht({
  bestand,
  aktiv,
  version,
  region,
  zeichne,
  zumUpload,
  angaben: a,
  lanrInDatei,
  zuDenEinstellungen,
}: {
  bestand: Gesamtbestand | null
  aktiv: boolean
  /** Id der aktiven Version. */
  version: string | null
  region: string
  zeichne: () => void
  zumUpload: () => void
  /** Aus den Einstellungen — die einzige Stelle, an der sie sich ändern lassen. */
  angaben: Praxisangaben
  /** Wie viele LANR im jüngsten Quartal der aktiven Version Leistungen haben. */
  lanrInDatei: number
  zuDenEinstellungen: (feld: string) => void
}): HTMLElement[] {
  if (region !== 'kvwl') {
    return [
      h(
        'section',
        { class: 'karte', id: 'vp-nur-kvwl' },
        h('h2', {}, 'Vorerst nur für Westfalen-Lippe'),
        h('p', {}, 'Die Auswertung der Vorhaltepauschale folgt den Regeln und Symbolnummern der KV Westfalen-Lippe (Qualitätszirkel 99305, Palliativvertrag, Impfziffern). Für andere KV-Bezirke ist sie noch nicht eingerichtet.')
      ),
    ]
  }
  if (!aktiv || !bestand || bestand.quartale.length === 0) {
    return [
      h(
        'section',
        { class: 'karte', id: 'vp-ohne-version' },
        h('h2', {}, 'Keine Version aktiv'),
        h('p', {}, 'Die Kriterien werden aus der aktiven Version eines CON-Pakets berechnet. Noch ist keine aktiv.'),
        h('button', { class: 'knopf haupt oben', click: zumUpload }, 'Zum Dateiupload')
      ),
    ]
  }

  const quartale = [...bestand.quartale].sort()
  if (gewaehltIn !== version) {
    // Eine andere Version: wieder beim jüngsten Quartal beginnen — auch in den anderen Reitern.
    if (gewaehltIn !== null) vergissQuartal()
    gewaehlt = null
    gewaehltIn = version
  }
  gewaehlt = gemerktesQuartal(quartale) ?? gewaehlt
  if (!gewaehlt || !quartale.includes(gewaehlt)) gewaehlt = quartale[quartale.length - 1]
  const quartal = gewaehlt

  const k = kennzahlenVon(bestand, quartal)
  const qzVermerkt = qualitaetszirkelVermerkt(bestand, quartal)
  const zusammenarbeit = a.bag || qzVermerkt
  const stand = bewerteVorhaltepauschale(k, quartal, { zusammenarbeit, sprechzeiten: a.sprechzeiten })
  const laeuft = quartalstag(quartal)
  // Hochrechnung nur im laufenden Quartal, mit der Fallzahl des Vorquartals (sonst Vorjahr) aus derselben Version.
  const frueheres = [verschiebeQuartal(quartal, -1), verschiebeQuartal(quartal, -4)].find((q) => quartale.includes(q))
  const hoch = laeuft && frueheres ? rechneHoch(k, quartal, { zusammenarbeit, sprechzeiten: a.sprechzeiten }, { quartal: frueheres, faelle: kennzahlenVon(bestand, frueheres).faelle }) : null

  // ── Quartal ────────────────────────────────────────────────────────────────
  const wahl = quartalsknoepfe(quartale, quartal, (q) => {
    gewaehlt = q
    zeichne()
  })

  // ── Kopf: wie viele Kriterien, welche Stufe ──────────────────────────────────
  const stufentext = stand.zuschlag
    ? `Zuschlag ${stand.zuschlag} (+${stand.zuschlagPunkte} Punkte je Behandlungsfall)`
    : 'Kein Zuschlag — dafür braucht es mindestens 2 Kriterien'
  const naechste =
    stand.bisNaechsteStufe === 0
      ? 'Höchste Stufe erreicht.'
      : `Noch ${stand.bisNaechsteStufe} ${stand.bisNaechsteStufe === 1 ? 'Kriterium' : 'Kriterien'} bis zur ${stand.zuschlag ? '03042 (+30 Punkte)' : '03041 (+10 Punkte)'}.`
  const kopf = h(
    'section',
    { class: `fortschritt vp-kopf${stand.zuschlag === '03042' ? ' fertig' : ''}`, id: 'vp-kopf' },
    h(
      'div',
      { class: 'kopfzeile' },
      h('span', {}, h('b', {}, `Aktuell ${stand.erfuellt} von 10 Kriterien erfüllt`), ` · ${quartalAlsText(quartal)}`),
      h('span', { class: 'zahlen' }, laeuft ? `Abrechnungsquartal · Tag ${laeuft.tag} von ${laeuft.von}` : `${zahl(k.faelle)} Behandlungsfälle`)
    ),
    balken(stand.erfuellt, 10, `${stand.erfuellt} von 10 Kriterien erfüllt`),
    h('p', { class: 'vp-stufe' }, h('b', {}, stufentext), ` ${naechste}`),
    laeuft ? h('p', { class: 'fuss' }, `${zahl(k.faelle)} Behandlungsfälle bisher.`) : null
  )

  const warnungen: HTMLElement[] = []
  if (!giltKriterienregel(quartal)) {
    warnungen.push(h('p', { class: 'warnung', role: 'status' }, `Die zehn Kriterien gelten erst ab ${quartalAlsText(KRITERIEN_AB)}. Für ${quartalAlsText(quartal)} zeigt die Tabelle nur, wie die Praxis nach heutiger Regel dastünde.`))
  }
  if (stand.abschlagDroht) {
    warnungen.push(
      h(
        'p',
        { class: 'fehler', role: 'status', id: 'vp-impfabschlag' },
        `Abschlag droht: ${zahl(k.impfungen)} Schutzimpfungen in diesem Quartal — unter ${IMPFUNGEN_MINDESTENS} kürzt die KV die Vorhaltepauschale um 40 %. Ausgenommen sind diabetologische, HIV- und Substitutions-Schwerpunktpraxen (mehr als 20 % der Patienten).`
      )
    )
  }

  // ── Tabelle ────────────────────────────────────────────────────────────────
  const zeilen = stand.kriterien.map((s) => {
    const stufe = einstufung(s)
    const aussicht = hoch?.kriterien.find((x) => x.nummer === s.nummer)
    const hinweise = [
      // Die Ziffernliste ist lang und selten gefragt: eingeklappt, ein Klick zeigt sie.
      h('details', { class: 'vp-ziffern' }, h('summary', {}, 'Welche Ziffern zählen?'), h('span', {}, `Beinhaltet ${s.ziffern}`)),
      h('span', {}, `Erbracht: ${menge(s.anzahl, s.einheit)}; nötig bei ${zahl(k.faelle)} Behandlungsfällen: ${menge(s.noetig, s.einheit)}.`),
      aussicht && hoch && hoch.faelle > k.faelle
        ? h('span', {}, aussicht.fehlt === 0 ? `Reicht auch bei rund ${zahl(hoch.faelle)} Fällen bis Quartalsende.` : `Bei rund ${zahl(hoch.faelle)} Fällen bis Quartalsende (${hoch.basis ? `wie ${quartalAlsText(hoch.basis)}` : 'Stand heute'}) fehlen ${zahl(aussicht.fehlt)}.`)
        : null,
    ]
    return h(
      'tr',
      { class: `vp-zeile vp-${stufe}`, 'data-kriterium': String(s.nummer) },
      h('td', { class: 'vp-name' }, h('b', {}, s.titel), h('small', {}, ...hinweise)),
      h('td', { class: 'zahl' }, prozent(s.anteil)),
      h('td', { class: 'zahl' }, prozent(s.schwelle)),
      s.erfuellt
        ? h(
            'td',
            { class: 'vp-differenz vp-darueber' },
            h('b', {}, s.ueber > 0 ? `+${zahl(s.ueber)}` : '±0'),
            h('small', {}, s.ueber === 0 ? 'genau am Ziel' : `${s.ueber === 1 ? s.einheit[0] : s.einheit[1]} über dem Ziel`)
          )
        : h('td', { class: 'vp-differenz vp-fehlt' }, h('b', {}, `−${zahl(s.fehlt)}`), h('small', {}, s.fehlt === 1 ? `${s.einheit[0]} fehlt noch` : `${s.einheit[1]} fehlen noch`)),
      h('td', { class: 'vp-balken' }, balken(s.anteil, s.schwelle, `${s.titel}: ${prozent(s.anteil)} von ${prozent(s.schwelle)}`)),
      h('td', {}, h('span', { class: `vp-marke vp-${stufe}` }, EINSTUFUNG_TEXT[stufe]))
    )
  })

  /** Was in den Einstellungen steht — zum Lesen, mit dem Weg dorthin. */
  const angabe = (id: string, an: boolean, text: string, feld: string) =>
    h('span', { class: 'vp-angabe', id }, h('span', {}, `${an ? '✓' : '—'} ${text}: ${an ? 'ja' : 'nein'} (Einstellungen → Praxis)`), h('button', { class: 'textknopf', id: `${id}-aendern`, click: () => zuDenEinstellungen(feld) }, 'Ändern'))

  const [zusammen, sprech] = ANGABEKRITERIEN
  const angabezeilen = [
    h(
      'tr',
      { class: `vp-zeile ${zusammenarbeit ? 'vp-erfuellt' : 'vp-offen'}`, 'data-kriterium': String(zusammen.nummer) },
      h(
        'td',
        { class: 'vp-name', colspan: 5 },
        h('b', {}, 'Zusammenarbeit Hausärzte'),
        h(
          'small',
          {},
          h('span', {}, zusammen.erklaerung),
          h('span', {}, qzVermerkt ? `Erfüllt: Die ${QUALITAETSZIRKEL_KVWL} (Qualitätszirkel) steht in ${quartalAlsText(quartal)}.` : `Nachweis bei der KVWL: Symbolnummer ${QUALITAETSZIRKEL_KVWL} am letzten Tag des Quartals bei einem beliebigen GKV-Patienten (mindestens zwei Qualitätszirkel in 12 Monaten). In ${quartalAlsText(quartal)} steht sie nicht.`),
          angabe('vp-bag', a.bag, 'Fachgleiche (Teil-)Berufsausübungsgemeinschaft oder angestellte Hausärzte', 'praxis-bag'),
          !zusammenarbeit && bagVorschlag(a, lanrInDatei)
            ? h(
                'span',
                { class: 'vp-angabe', id: 'vp-bag-vorschlag' },
                h('span', {}, `In der aktiven Version haben ${lanrInDatei.toLocaleString('de-DE')} LANR Leistungen — bei einer fachgleichen BAG oder angestellten Hausärzten ist dieses Kriterium erfüllt.`),
                h('button', { class: 'textknopf', id: 'vp-bag-pruefen', click: () => zuDenEinstellungen('praxis-bag') }, 'In den Einstellungen prüfen')
              )
            : null,
        )
      ),
      h('td', {}, h('span', { class: `vp-marke ${zusammenarbeit ? 'vp-erfuellt' : 'vp-offen'}` }, zusammenarbeit ? 'erfüllt' : 'nicht angegeben'))
    ),
    h(
      'tr',
      { class: `vp-zeile ${a.sprechzeiten ? 'vp-erfuellt' : 'vp-offen'}`, 'data-kriterium': String(sprech.nummer) },
      h(
        'td',
        { class: 'vp-name', colspan: 5 },
        h('b', {}, 'Sprechstunden / Praxisöffnungszeiten'),
        h(
          'small',
          {},
          h('span', {}, `${sprech.erklaerung} Am Stück mindestens 60 Minuten, persönlich am Praxissitz.`),
          h('span', {}, 'Gemeldet werden die Zeiten im Mitgliederportal der KVWL (App „Sprechstundenzeiten und Praxiszeiten“) — maßgeblich sind die personenbezogenen Sprechzeiten, nicht die Öffnungszeiten.'),
          angabe('vp-sprechzeiten', a.sprechzeiten, 'Die Praxis bietet diese Sprechzeiten an', 'praxis-sprechzeiten')
        )
      ),
      h('td', {}, h('span', { class: `vp-marke ${a.sprechzeiten ? 'vp-erfuellt' : 'vp-offen'}` }, a.sprechzeiten ? 'erfüllt' : 'nicht angegeben'))
    ),
  ]

  const tabelle = h(
    'section',
    { class: 'karte', id: 'vp-kriterien' },
    h('h2', {}, 'Übersicht aller Kriterien'),
    h('p', { class: 'fuss', id: 'vp-reihenfolge' }, stand.erfuellt >= 10 ? 'Alle Kriterien sind erfüllt.' : `Oben stehen die ${10 - stand.erfuellt} offenen Kriterien, darunter die erfüllten.`),
    h('p', { class: 'hinweis' }, 'Anteil = abgerechnete Leistungen geteilt durch die hausärztlichen Behandlungsfälle des Quartals. Gezählt wird jede Leistung, nicht jede Person; je Kriterium genügt eine der genannten Ziffern. „Fehlt / darüber“ nennt die Leistungen, die bei der heutigen Fallzahl bis zum Ziel fehlen oder darüber hinaus erbracht sind.'),
    h(
      'table',
      { class: 'vp-tabelle' },
      h('thead', {}, h('tr', {}, h('th', { class: 'vp-name' }, 'Kriterium'), h('th', { class: 'zahl' }, 'Aktueller Wert'), h('th', { class: 'zahl' }, 'Benötigt'), h('th', { class: 'vp-differenz' }, 'Fehlt / darüber'), h('th', {}, 'Fortschritt'), h('th', { class: 'vp-stand' }, 'Stand'))),
      // Offene Kriterien zuerst — das ist, woran noch zu arbeiten ist; die erfüllten folgen darunter. Innerhalb bleibt die Reihenfolge der KV.
      h('tbody', {}, ...[...zeilen, ...angabezeilen].sort((x, y) => Number(x.classList.contains('vp-erfuellt')) - Number(y.classList.contains('vp-erfuellt'))))
    )
  )

  // ── Praxisgröße ────────────────────────────────────────────────────────────
  const groesse = praxisgroesse(k.faelle, a.hausaerzte)
  const vorschlag = hausaerzteVorschlag(a, lanrInDatei)
  const bisGroesse = faelleBisNaechsterGroesse(k.faelle, a.hausaerzte)
  const praxis = h(
    'section',
    { class: 'karte', id: 'vp-praxisgroesse' },
    h('h2', {}, 'Praxisgröße'),
    h('p', { class: 'hinweis' }, 'Die Fallzahl je Hausarzt verändert die 03040 selbst: über 1.200 Fälle +9 Punkte, unter 400 Fälle −13 Punkte.'),
    h(
      'p',
      { class: 'vp-feld', id: 'vp-hausaerzte' },
      h('span', {}, `Hausärztinnen und Hausärzte in der Praxis: ${a.hausaerzte.toLocaleString('de-DE')} (Einstellungen → Praxis)`),
      h('button', { class: 'textknopf', id: 'vp-hausaerzte-aendern', click: () => zuDenEinstellungen('praxis-hausaerzte') }, 'Ändern')
    ),
    vorschlag !== null
      ? h(
          'p',
          { class: 'warnung', id: 'vp-hausaerzte-vorschlag', role: 'status' },
          `In der aktiven Version haben ${vorschlag.toLocaleString('de-DE')} LANR Leistungen, eingetragen ist 1 Hausarzt. Stimmt die Zahl nicht, ist die Fallzahl je Hausarzt darunter zu hoch gerechnet. `,
          h('button', { class: 'textknopf', id: 'vp-hausaerzte-pruefen', click: () => zuDenEinstellungen('praxis-hausaerzte') }, 'In den Einstellungen prüfen')
        )
      : null,
    h(
      'p',
      { class: groesse.punkte < 0 ? 'warnung' : groesse.punkte > 0 ? 'erfolg' : 'fuss oben' },
      `Rund ${zahl(groesse.jeArzt)} Behandlungsfälle je Hausarzt in ${quartalAlsText(quartal)}: ${groesse.punkte > 0 ? '+9 Punkte auf die 03040.' : groesse.punkte < 0 ? '−13 Punkte auf die 03040.' : 'kein Auf- oder Abschlag.'}`
    ),
    bisGroesse
      ? h(
          'p',
          { class: 'fuss', id: 'vp-faelle-fehlen' },
          bisGroesse.punkte > 0
            ? `Bis zum Zuschlag von +9 Punkten fehlen noch ${zahl(bisGroesse.fehlen)} Behandlungsfälle (über 1.200 je Hausarzt).`
            : `Bis der Abschlag von −13 Punkten entfällt, fehlen noch ${zahl(bisGroesse.fehlen)} ${bisGroesse.fehlen === 1 ? 'Behandlungsfall' : 'Behandlungsfälle'} (400 je Hausarzt).`
        )
      : null
  )

  const fuss = h(
    'p',
    { class: 'fuss vp-quelle' },
    `Regel: Beschluss des Bewertungsausschusses (792. Sitzung, 19.08.2025), gültig ab 1. Januar 2026, wie KVWL und KBV ihn veröffentlichen (kvwl.de → Abrechnung/Honorar → Vorhaltepauschale). Die Behandlungsfälle sind eine Näherung: Fälle mit mindestens einem Kontakttag; Notdienst, Vertretung und belegärztliche Scheine sind nicht dabei. Die KV zählt nach Präambel 3.1 Nr. 10 EBM — knapp über einer Schwelle heißt: nachrechnen. Eingerechnet sind die Leistungen des Palliativvertrags der KVWL (Anlagen 6 und 7, Fassung ab 01.01.2026) und die COVID-19-Impfungen.`
  )

  return [wahl, kopf, ...warnungen, tabelle, praxis, fuss]
}
