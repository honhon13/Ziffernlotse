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
  giltKriterienregel,
  kennzahlenVon,
  praxisgroesse,
  qualitaetszirkelVermerkt,
  type Einstufung,
} from '../../kern/kvabrechnung/vorhaltepauschale'
import { h } from './dom'

/**
 * Reiter „Vorhaltepauschale": die zehn Kriterien der hausärztlichen
 * Vorhaltepauschale (03040 mit den Zuschlägen 03041/03042) für ein Quartal der
 * aktiven Version. Gerechnet wird in `kern/kvabrechnung/vorhaltepauschale.ts`;
 * hier steht nur die Darstellung.
 *
 * Die zwei Kriterien, die nicht in der Abrechnung stehen (Zusammenarbeit,
 * Sprechzeiten), und die Zahl der Hausärzte gibt die Praxis an — sie bleiben
 * auf diesem Rechner (localStorage), ohne Patientenbezug.
 */

const MERKER = 'ziffernlotse.vorhaltepauschale'

interface Angaben {
  /** Fachgleiche (Teil-)BAG oder Praxis mit angestellten Hausärzten — dann braucht es die 99305 nicht. */
  bag: boolean
  /** Qualitätszirkel von Hand angehakt (z. B. in Bayern, wo es die 99305 nicht gibt). */
  qualitaetszirkel: boolean
  sprechzeiten: boolean
  hausaerzte: number
}

function ladeAngaben(): Angaben {
  try {
    const r = JSON.parse(localStorage.getItem(MERKER) ?? '{}') as Record<string, unknown>
    const zahl = Number(r.hausaerzte)
    return {
      bag: r.bag === true,
      qualitaetszirkel: r.qualitaetszirkel === true,
      sprechzeiten: r.sprechzeiten === true,
      hausaerzte: Number.isFinite(zahl) && zahl >= 1 && zahl <= 50 ? Math.round(zahl * 10) / 10 : 1,
    }
  } catch {
    return { bag: false, qualitaetszirkel: false, sprechzeiten: false, hausaerzte: 1 }
  }
}

let angaben: Angaben | null = null
/** Das gewählte Quartal; `null` heißt das jüngste der aktiven Version. */
let gewaehlt: Quartal | null = null

function merke(neu: Partial<Angaben>): void {
  angaben = { ...(angaben ?? ladeAngaben()), ...neu }
  try {
    localStorage.setItem(MERKER, JSON.stringify(angaben))
  } catch {
    // Ohne Speicher gilt die Angabe, bis das Programm schließt.
  }
}

const prozent = (anteil: number) => `${(anteil * 100).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} %`
const zahl = (n: number) => n.toLocaleString('de-DE')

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
  region,
  zeichne,
  zumUpload,
}: {
  bestand: Gesamtbestand | null
  aktiv: boolean
  region: string
  zeichne: () => void
  zumUpload: () => void
}): HTMLElement[] {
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

  const a = (angaben ??= ladeAngaben())
  const quartale = [...bestand.quartale].sort()
  if (!gewaehlt || !quartale.includes(gewaehlt)) gewaehlt = quartale[quartale.length - 1]
  const quartal = gewaehlt

  const k = kennzahlenVon(bestand, quartal, region)
  const qzVermerkt = qualitaetszirkelVermerkt(bestand, quartal, region)
  const zusammenarbeit = a.bag || qzVermerkt || a.qualitaetszirkel
  const stand = bewerteVorhaltepauschale(k, quartal, { zusammenarbeit, sprechzeiten: a.sprechzeiten })
  const laeuft = quartalstag(quartal)
  // Hochrechnung nur im laufenden Quartal, mit der Fallzahl des Vorquartals (sonst Vorjahr) aus derselben Version.
  const frueheres = [verschiebeQuartal(quartal, -1), verschiebeQuartal(quartal, -4)].find((q) => quartale.includes(q))
  const hoch = laeuft && frueheres ? rechneHoch(k, quartal, { zusammenarbeit, sprechzeiten: a.sprechzeiten }, { quartal: frueheres, faelle: kennzahlenVon(bestand, frueheres, region).faelle }) : null

  // ── Quartal ────────────────────────────────────────────────────────────────
  const wahl = h(
    'div',
    { class: 'leiste vp-quartale', role: 'group', 'aria-label': 'Quartal' },
    ...quartale.map((q) =>
      h(
        'button',
        {
          class: 'knopf',
          'aria-pressed': q === quartal ? 'true' : 'false',
          click: () => {
            gewaehlt = q
            zeichne()
          },
        },
        quartalAlsText(q)
      )
    )
  )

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
    const fehlt = Math.max(0, s.noetig - s.anzahl)
    const aussicht = hoch?.kriterien.find((x) => x.nummer === s.nummer)
    const hinweise = [
      h('span', { class: 'vp-ziffern' }, `Beinhaltet ${s.ziffern}`),
      s.erfuellt
        ? h('span', {}, `${zahl(s.anzahl)} von ${zahl(s.noetig)} nötigen Leistungen erbracht.`)
        : h('span', { class: 'vp-fehlt' }, `Bei aktueller Behandlungsfallzahl fehlen bis zum Ziel noch ${zahl(fehlt)} ${fehlt === 1 ? 'Leistung' : 'Leistungen'} (${zahl(s.anzahl)} von ${zahl(s.noetig)}).`),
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
      h('td', { class: 'vp-balken' }, balken(s.anteil, s.schwelle, `${s.titel}: ${prozent(s.anteil)} von ${prozent(s.schwelle)}`)),
      h('td', {}, h('span', { class: `vp-marke vp-${stufe}` }, EINSTUFUNG_TEXT[stufe]))
    )
  })

  const haken = (id: string, an: boolean, gesperrt: boolean, aendern: (an: boolean) => void, text: string) =>
    h('label', { class: 'vp-haken' }, h('input', { type: 'checkbox', id, checked: an, disabled: gesperrt, change: (e: Event) => aendern((e.target as HTMLInputElement).checked) }), h('span', {}, text))

  const [zusammen, sprech] = ANGABEKRITERIEN
  const angabezeilen = [
    h(
      'tr',
      { class: `vp-zeile ${zusammenarbeit ? 'vp-erfuellt' : 'vp-offen'}`, 'data-kriterium': String(zusammen.nummer) },
      h(
        'td',
        { class: 'vp-name', colspan: 4 },
        h('b', {}, 'Zusammenarbeit Hausärzte'),
        h(
          'small',
          {},
          h('span', {}, zusammen.erklaerung),
          region === 'kvwl'
            ? h('span', {}, qzVermerkt ? `Erfüllt: Die ${QUALITAETSZIRKEL_KVWL} (Qualitätszirkel) steht in ${quartalAlsText(quartal)}.` : `Nachweis bei der KVWL: Symbolnummer ${QUALITAETSZIRKEL_KVWL} am letzten Tag des Quartals bei einem beliebigen GKV-Patienten (mindestens zwei Qualitätszirkel in 12 Monaten). In ${quartalAlsText(quartal)} steht sie nicht.`)
            : null,
          haken('vp-bag', a.bag, false, (an) => { merke({ bag: an }); zeichne() }, 'Fachgleiche (Teil-)Berufsausübungsgemeinschaft oder angestellte Hausärzte'),
          region === 'kvwl' ? null : haken('vp-qz', a.qualitaetszirkel, false, (an) => { merke({ qualitaetszirkel: an }); zeichne() }, 'Regelmäßige Teilnahme an Qualitätszirkeln')
        )
      ),
      h('td', {}, h('span', { class: `vp-marke ${zusammenarbeit ? 'vp-erfuellt' : 'vp-offen'}` }, zusammenarbeit ? 'erfüllt' : 'nicht angegeben'))
    ),
    h(
      'tr',
      { class: `vp-zeile ${a.sprechzeiten ? 'vp-erfuellt' : 'vp-offen'}`, 'data-kriterium': String(sprech.nummer) },
      h(
        'td',
        { class: 'vp-name', colspan: 4 },
        h('b', {}, 'Sprechstunden / Praxisöffnungszeiten'),
        h(
          'small',
          {},
          h('span', {}, `${sprech.erklaerung} Am Stück mindestens 60 Minuten, persönlich am Praxissitz.`),
          region === 'kvwl' ? h('span', {}, 'Gemeldet werden die Zeiten im Mitgliederportal der KVWL (App „Sprechstundenzeiten und Praxiszeiten“) — maßgeblich sind die personenbezogenen Sprechzeiten, nicht die Öffnungszeiten.') : null,
          haken('vp-sprechzeiten', a.sprechzeiten, false, (an) => { merke({ sprechzeiten: an }); zeichne() }, 'Die Praxis bietet diese Sprechzeiten an')
        )
      ),
      h('td', {}, h('span', { class: `vp-marke ${a.sprechzeiten ? 'vp-erfuellt' : 'vp-offen'}` }, a.sprechzeiten ? 'erfüllt' : 'nicht angegeben'))
    ),
  ]

  const tabelle = h(
    'section',
    { class: 'karte', id: 'vp-kriterien' },
    h('h2', {}, 'Übersicht aller Kriterien'),
    h('p', { class: 'hinweis' }, 'Anteil = abgerechnete Leistungen geteilt durch die hausärztlichen Behandlungsfälle des Quartals. Gezählt wird jede Leistung, nicht jede Person; je Kriterium genügt eine der genannten Ziffern.'),
    h(
      'table',
      { class: 'vp-tabelle' },
      h('thead', {}, h('tr', {}, h('th', { class: 'vp-name' }, 'Kriterium'), h('th', { class: 'zahl' }, 'Aktueller Wert'), h('th', { class: 'zahl' }, 'Benötigt'), h('th', {}, 'Fortschritt'), h('th', { class: 'vp-stand' }, 'Stand'))),
      h('tbody', {}, ...zeilen, ...angabezeilen)
    )
  )

  // ── Praxisgröße ────────────────────────────────────────────────────────────
  const groesse = praxisgroesse(k.faelle, a.hausaerzte)
  const praxis = h(
    'section',
    { class: 'karte', id: 'vp-praxisgroesse' },
    h('h2', {}, 'Praxisgröße'),
    h('p', { class: 'hinweis' }, 'Die Fallzahl je Hausarzt verändert die 03040 selbst: über 1.200 Fälle +9 Punkte, unter 400 Fälle −13 Punkte.'),
    h(
      'label',
      { class: 'vp-feld' },
      h('span', {}, 'Hausärztinnen und Hausärzte in der Praxis'),
      h('input', {
        type: 'number',
        id: 'vp-hausaerzte',
        min: '1',
        max: '50',
        step: '0.5',
        value: String(a.hausaerzte),
        change: (e: Event) => {
          const wert = Number((e.target as HTMLInputElement).value)
          if (Number.isFinite(wert) && wert >= 1 && wert <= 50) merke({ hausaerzte: wert })
          zeichne()
        },
      })
    ),
    h(
      'p',
      { class: groesse.punkte < 0 ? 'warnung' : groesse.punkte > 0 ? 'erfolg' : 'fuss oben' },
      `Rund ${zahl(groesse.jeArzt)} Behandlungsfälle je Hausarzt in ${quartalAlsText(quartal)}: ${groesse.punkte > 0 ? '+9 Punkte auf die 03040.' : groesse.punkte < 0 ? '−13 Punkte auf die 03040.' : 'kein Auf- oder Abschlag.'}`
    )
  )

  const fuss = h(
    'p',
    { class: 'fuss vp-quelle' },
    `Regel: Beschluss des Bewertungsausschusses (792. Sitzung, 19.08.2025), gültig ab 1. Januar 2026, wie KVWL und KBV ihn veröffentlichen (kvwl.de → Abrechnung/Honorar → Vorhaltepauschale). Die Behandlungsfälle sind eine Näherung: Fälle mit mindestens einem Kontakttag; Notdienst, Vertretung und belegärztliche Scheine sind nicht dabei. Die KV zählt nach Präambel 3.1 Nr. 10 EBM — knapp über einer Schwelle heißt: nachrechnen.${region === 'kvwl' ? ' Leistungen des Palliativvertrags der KVWL (Anlagen 6 und 7) zählen bei der KV zu den Kriterien 1 und 2, sind hier aber noch nicht eingerechnet.' : ''}`
  )

  return [wahl, kopf, ...warnungen, tabelle, praxis, fuss]
}
