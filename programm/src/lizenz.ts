import { KULANZTAGE, TESTTAGE } from '../../kern/produkt/lizenzstand'
import { PRODUKTNAME } from '../../kern/produkt/marke'
import { tarif } from '../../kern/produkt/tarife'
import { FACHGRUPPEN, PRAXISSOFTWARE, REGIONEN, praxissoftware, type Profil } from '../../kern/produkt/regionen'
import type { Programmeinstellungen } from '../../kern/kvabrechnung/programmoberflaeche'
import type { Lizenzauskunft } from './bruecke'
import { h } from './dom'
import { k as konto, kontoabschnitt, ladeKonto, oeffneAnmeldung } from './konto'

/**
 * Lizenz und Einrichtung im Fenster.
 *
 * Das Fenster kennt den Lizenzschlüssel nicht — nur, was gilt
 * (`Lizenzauskunft`). Eingetragen und geprüft wird im Hauptprozess, ohne
 * Verbindung nach außen (`programm/lizenz.cjs`).
 *
 * Gesperrt (Testzeitraum vorbei, Lizenz abgelaufen) sind Prüfung und
 * Zifferneingabe. Regelwerk und Einstellungen bleiben offen: Dort lässt sich
 * die Lizenz eintragen, und dort lassen sich die gespeicherten Daten löschen.
 */

export const l = {
  stand: null as Lizenzauskunft | null,
  eingabe: '',
  meldung: null as string | null,
  laeuft: false,
  entfernenFrage: false,
  kiAuskunft: null as { gut: boolean; text: string } | null,
  kiPrueft: false,
}

export async function ladeLizenz(): Promise<void> {
  try {
    l.stand = (await window.ziffernlotse?.lizenz.stand()) ?? null
  } catch {
    l.stand = null
  }
}

/** Prüfung und Zifferneingabe sind gesperrt. Ohne Hauptprozess (Entwicklung im Browser) nie. */
export const gesperrt = (): boolean => l.stand?.gesperrt === true
/** Die KI-Frage steht zur Verfügung: Die Lizenz enthält sie, und dieser Bau kennt einen Dienst. */
export const kiFrei = (): boolean => l.stand?.ki === true && l.stand.dienst

const TT_MM_JJJJ = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}`
const tage = (n: number) => (n === 1 ? '1 Tag' : `${n} Tage`)

/** Die Zeile in der Seitenleiste — ein Klick führt zu den Einstellungen. */
export function lizenzzeile(schmal: boolean, oeffne: () => void): HTMLElement | null {
  const s = l.stand
  if (!s) return null
  const art = s.gesperrt ? 'zu' : s.zustand === 'aktiv' ? 'gut' : 'bald'
  const kurz = s.zustand === 'aktiv' ? 'Lizenz' : s.zustand === 'test' ? `Test · ${s.tage}` : s.zustand === 'kulanz' ? `Frist · ${s.tage}` : 'Gesperrt'
  // Die Leiste ist schmal: hier die knappe Fassung, der ganze Satz steht im Tooltip und in den Einstellungen.
  const knapp = s.zustand === 'aktiv' ? `Lizenz bis ${TT_MM_JJJJ(s.bis!)}` : s.zustand === 'test' ? `Test: noch ${tage(s.tage)}` : s.zustand === 'kulanz' ? `Frist: noch ${tage(s.tage)}` : s.zustand === 'abgelaufen' ? 'Lizenz abgelaufen' : 'Testzeitraum beendet'
  return h('button', { class: `lizenzzeile ${art}`, title: s.text, 'aria-label': s.text, click: oeffne }, h('i', { 'aria-hidden': 'true' }), h('span', {}, schmal ? kurz : knapp))
}

/** Oben auf der Seite, wenn bald etwas ausläuft. */
export function lizenzleiste(oeffne: () => void): HTMLElement | null {
  const s = l.stand
  if (!s || s.gesperrt) return null
  let titel: string | null = null
  let text = ''
  if (s.zustand === 'kulanz') {
    titel = `Die Lizenz ist am ${TT_MM_JJJJ(s.bis!)} abgelaufen`
    text = `${PRODUKTNAME} bleibt noch ${tage(s.tage)} nutzbar. Bitte den Schlüssel der Verlängerung eintragen.`
  } else if (s.zustand === 'test' && s.tage <= 7) {
    titel = `Der Testzeitraum endet in ${s.tage === 1 ? 'einem Tag' : `${s.tage} Tagen`}`
    text = 'Danach sind Prüfung und Zifferneingabe gesperrt, bis eine Lizenz eingetragen ist.'
  } else if (s.zustand === 'aktiv' && s.tage <= 14) {
    titel = `Die Lizenz läuft am ${TT_MM_JJJJ(s.bis!)} ab`
    text = `Danach bleibt ${PRODUKTNAME} noch ${KULANZTAGE} Tage nutzbar.`
  }
  if (!titel) return null
  return h('div', { class: 'aktualisierung lizenzhinweis', role: 'status' }, h('div', {}, h('strong', {}, titel), text), h('button', { class: 'knopf', click: oeffne }, 'Zur Lizenz'))
}

/** Was statt Prüfung und Zifferneingabe steht, wenn gesperrt ist. */
export function sperrseite(oeffne: () => void, anmelden?: () => void): HTMLElement {
  const s = l.stand!
  const abgelaufen = s.zustand === 'abgelaufen'
  return h(
    'section',
    { class: 'karte sperre' },
    h('h2', {}, abgelaufen ? 'Die Lizenz ist abgelaufen' : 'Der Testzeitraum ist beendet'),
    h(
      'p',
      {},
      abgelaufen
        ? `Die Lizenz für „${s.kunde}“ galt bis zum ${TT_MM_JJJJ(s.bis!)}. Prüfung und Zifferneingabe sind gesperrt, bis die Verlängerung da ist${konto.stand?.angemeldet ? ' — mit Kundenkonto kommt sie von selbst, sobald der Anbieter verlängert hat' : ''}.`
        : `${PRODUKTNAME} lässt sich ${TESTTAGE} Tage kostenlos nutzen. Diese Zeit ist vorbei: Prüfung und Zifferneingabe sind gesperrt, bis eine Lizenz eingetragen ist.`
    ),
    h('p', { class: 'hinweis' }, 'Ihre Daten sind unverändert auf diesem Rechner: die Einträge der Zifferneingabe, die Erledigt-Haken und gespeicherte Probeabrechnungen. In den Einstellungen lassen sie sich ansehen (Datenordner) und löschen.'),
    h(
      'div',
      { class: 'leiste unten' },
      konto.stand?.dienst && !konto.stand.angemeldet && anmelden
        ? h(
            'button',
            {
              id: 'sperre-anmelden',
              class: 'knopf haupt',
              click: () => {
                oeffneAnmeldung()
                anmelden()
              },
            },
            'Mit Kundenkonto anmelden'
          )
        : null,
      h('button', { class: konto.stand?.dienst && !konto.stand.angemeldet && anmelden ? 'knopf' : 'knopf haupt', click: oeffne }, 'Lizenz eintragen')
    )
  )
}

/** Die Karte „Lizenz" in den Einstellungen. */
export function lizenzkarte(zeichne: (fokus?: string) => void): HTMLElement {
  const karte = h('section', { class: 'karte', id: 'lizenz' }, h('h2', {}, 'Lizenz'))
  const s = l.stand
  if (!s) {
    karte.append(h('p', { class: 'hinweis' }, 'Die Lizenz lässt sich in dieser Umgebung nicht prüfen.'))
    return karte
  }
  karte.append(
    h(
      'p',
      { class: 'hinweis' },
      `Die Lizenz wird auf diesem Rechner geprüft. ${konto.stand?.dienst ? `Mit Kundenkonto fragt ${PRODUKTNAME} etwa alle 30 Tage beim Anbieter nach, ob sie noch gilt; mit einem eingetragenen Schlüssel meldet es sich dafür nirgends.` : `${PRODUKTNAME} meldet sich dafür nirgends.`} Ohne Lizenz läuft das Programm ${TESTTAGE} Tage zum Testen.`
    )
  )
  karte.append(h('p', { class: s.gesperrt ? 'fehler flach' : s.zustand === 'aktiv' ? 'erfolg flach' : 'vorschau flach', role: 'status' }, s.text))

  if (s.nr) {
    karte.append(
      h(
        'dl',
        { class: 'angaben' },
        h('dt', {}, 'Praxis'),
        h('dd', {}, s.kunde ?? ''),
        h('dt', {}, 'Lizenznummer'),
        h('dd', {}, s.nr),
        h('dt', {}, 'Tarif'),
        h('dd', {}, s.tarif ? tarif(s.tarif).name : ''),
        h('dt', {}, 'Gültig bis'),
        h('dd', {}, TT_MM_JJJJ(s.bis!)),
        h('dt', {}, 'KI-Frage'),
        h('dd', {}, s.ki ? (s.dienst ? 'enthalten' : 'enthalten — in dieser Fassung des Programms aber ohne Dienst') : s.zustand === 'aktiv' ? `nicht enthalten (nur im Tarif ${tarif('pro').name})` : 'ruht, bis die Lizenz verlängert ist')
      )
    )
  } else if (s.unpassend) {
    karte.append(h('p', { class: 'warnung' }, 'Es ist ein Lizenzschlüssel eingetragen, der hier nicht gilt: Er gehört zu einem anderen KV-Bezirk oder ist mit einem Schlüssel unterschrieben, den diese Fassung nicht mehr kennt.'))
  }

  if (!s.annahme) {
    karte.append(h('p', { class: 'warnung' }, 'Diese Fassung des Programms nimmt noch keine Lizenzen an. Sobald eine neuere erscheint, lässt sich hier der Schlüssel eintragen.'))
    return karte
  }

  // Kundenkonto: angemeldet (Lizenz kommt vom Dienst) — oder der Weg zur Anmeldung.
  const kontoTeil = kontoabschnitt(zeichne, () => {
    void Promise.all([ladeLizenz(), ladeKonto()]).then(() => zeichne())
  })
  if (kontoTeil) karte.append(kontoTeil)
  // Angemeldet: Der Schlüssel kommt vom Dienst — kein Feld zum Eintragen, kein Entfernen (dafür „Abmelden“).
  const mitKonto = konto.stand?.angemeldet === true
  if (kontoTeil && !mitKonto) karte.append(h('h3', {}, 'Oder: Lizenzschlüssel'))

  const trage = async () => {
    const bruecke = window.ziffernlotse
    if (!bruecke || l.laeuft) return
    l.laeuft = true
    l.meldung = null
    try {
      const antwort = await bruecke.lizenz.setze(l.eingabe)
      if (antwort.ok) {
        l.stand = antwort.stand
        l.eingabe = ''
        l.kiAuskunft = null
      } else l.meldung = antwort.meldung
    } catch {
      l.meldung = 'Die Lizenz ließ sich nicht prüfen.'
    }
    l.laeuft = false
    zeichne(l.meldung ? 'lizenz-eingabe' : undefined)
  }

  karte.append(
    mitKonto ? '' : h('label', { class: 'beschriftung', for: 'lizenz-eingabe' }, s.nr ? 'Neuen Lizenzschlüssel eintragen (Verlängerung)' : 'Lizenzschlüssel'),
    mitKonto
      ? ''
      : h('textarea', {
      id: 'lizenz-eingabe',
      class: 'code lizenzfeld',
      rows: 3,
      placeholder: 'ZL1-…',
      autocomplete: 'off',
      spellcheck: 'false',
      input: (ereignis) => {
        l.eingabe = (ereignis.target as HTMLTextAreaElement).value
        const knopf = document.getElementById('lizenz-eintragen') as HTMLButtonElement | null
        if (knopf) knopf.disabled = l.eingabe.trim() === ''
      },
    }),
    mitKonto ? '' : h('p', { class: 'fuss' }, 'Den Schlüssel vollständig einfügen (Strg+V bzw. ⌘V) — von „ZL1-“ bis zum letzten Zeichen. Zeilenumbrüche stören nicht.'),
    h(
      'div',
      { class: 'leiste unten' },
      mitKonto ? null : h('button', { id: 'lizenz-eintragen', class: 'knopf haupt', disabled: l.laeuft || l.eingabe.trim() === '', click: () => void trage() }, l.laeuft ? 'Prüfe …' : 'Lizenz eintragen'),
      s.ki && s.dienst
        ? h(
            'button',
            {
              id: 'ki-pruefen',
              class: 'knopf',
              disabled: l.kiPrueft,
              click: () => {
                l.kiPrueft = true
                zeichne()
                void (window.ziffernlotse?.lizenz.pruefeKi() ?? Promise.resolve({ ok: false, meldung: 'Nicht verfügbar.' }))
                  .catch(() => ({ ok: false, meldung: 'Der Dienst ließ sich nicht fragen.' }) as { ok: boolean; meldung?: string; eingerichtet?: boolean })
                  .then((antwort) => {
                    l.kiPrueft = false
                    l.kiAuskunft = antwort.ok
                      ? antwort.eingerichtet === false
                        ? { gut: false, text: 'Der Dienst nimmt die Lizenz an, die KI ist dort aber noch nicht eingerichtet.' }
                        : { gut: true, text: 'Der Dienst nimmt die Lizenz an. Die KI-Frage steht in der Zifferneingabe bereit.' }
                      : { gut: false, text: antwort.meldung ?? 'Der Dienst nimmt die Lizenz nicht an.' }
                    zeichne('ki-pruefen')
                  })
              },
            },
            l.kiPrueft ? 'Frage den Dienst …' : 'KI-Verbindung prüfen'
          )
        : null,
      (s.nr || s.unpassend) && !mitKonto
        ? l.entfernenFrage
          ? null
          : h(
              'button',
              {
                id: 'lizenz-entfernen',
                class: 'knopf',
                click: () => {
                  l.entfernenFrage = true
                  zeichne('lizenz-entfernen-ja')
                },
              },
              'Lizenz von diesem Rechner entfernen'
            )
        : null
    )
  )
  // Der Text des Feldes wird gesetzt, nicht als Attribut geschrieben.
  const feld = karte.querySelector('#lizenz-eingabe') as HTMLTextAreaElement | null
  if (feld) feld.value = l.eingabe
  if (l.entfernenFrage) {
    karte.append(
      h(
        'div',
        { class: 'leiste unten rueckfrage' },
        h('span', {}, 'Die Lizenz von diesem Rechner entfernen? Der Schlüssel selbst bleibt gültig und lässt sich wieder eintragen.'),
        h(
          'button',
          {
            id: 'lizenz-entfernen-ja',
            class: 'knopf gefahr',
            click: () => {
              void window.ziffernlotse?.lizenz.entferne().then((antwort) => {
                l.stand = antwort.stand
                l.entfernenFrage = false
                l.kiAuskunft = null
                zeichne()
              })
            },
          },
          'Ja, entfernen'
        ),
        h(
          'button',
          {
            class: 'knopf',
            click: () => {
              l.entfernenFrage = false
              zeichne('lizenz-entfernen')
            },
          },
          'Abbrechen'
        )
      )
    )
  }
  if (l.meldung) karte.append(h('p', { class: 'fehler', role: 'alert' }, l.meldung))
  if (l.kiAuskunft) karte.append(h('p', { class: l.kiAuskunft.gut ? 'erfolg' : 'warnung', role: 'status' }, l.kiAuskunft.text))
  return karte
}

// ── Praxis: KV-Bezirk, Fachgruppe, Praxissoftware ────────────────────────────

function auswahl(id: string, titel: string, gewaehlt: string, eintraege: { id: string; name: string; frei: boolean }[], aendere: (id: string) => void): HTMLElement {
  const feld = h('select', { id, change: (ereignis) => aendere((ereignis.target as HTMLSelectElement).value) })
  for (const eintrag of eintraege) feld.append(h('option', { value: eintrag.id, selected: eintrag.id === gewaehlt, disabled: !eintrag.frei }, eintrag.frei ? eintrag.name : `${eintrag.name} — in Vorbereitung`))
  return h('div', { class: 'feldzeile' }, h('label', { class: 'beschriftung', for: id }, titel), feld)
}

/** Die drei Auswahlfelder — in der Einrichtung und in den Einstellungen dieselben. */
export function profilfelder(profil: Profil, aendere: (profil: Profil, fokus: string) => void, vorsatz = 'profil'): HTMLElement {
  const system = praxissoftware(profil.praxissoftware)
  return h(
    'div',
    { class: 'profil' },
    auswahl(
      `${vorsatz}-region`,
      'KV-Bezirk',
      profil.region,
      REGIONEN.map((r) => ({ id: r.id, name: `${r.name} (${r.kurz})`, frei: r.verfuegbar })),
      (region) => aendere({ ...profil, region }, `${vorsatz}-region`)
    ),
    auswahl(
      `${vorsatz}-fachgruppe`,
      'Fachgruppe',
      profil.fachgruppe,
      FACHGRUPPEN.map((f) => ({ id: f.id, name: f.name, frei: f.verfuegbar })),
      (fachgruppe) => aendere({ ...profil, fachgruppe }, `${vorsatz}-fachgruppe`)
    ),
    auswahl(
      `${vorsatz}-software`,
      'Praxissoftware',
      profil.praxissoftware,
      PRAXISSOFTWARE.map((p) => ({ id: p.id, name: p.name, frei: true })),
      (software) => aendere({ ...profil, praxissoftware: software }, `${vorsatz}-software`)
    ),
    system && !system.geprueft
      ? h('p', { class: 'warnung' }, 'Die Probeabrechnung ist bei allen Systemen dieselbe Dateiart (KVDT) und sollte sich lesen lassen. Erprobt ist der Leser bisher an Dateien aus InterARZT — bitte die ersten Ergebnisse besonders aufmerksam prüfen und Auffälligkeiten melden.')
      : null
  )
}

// ── Einrichtung beim ersten Start ────────────────────────────────────────────

const einrichtung = { praxisname: '', profil: null as Profil | null, verstanden: false, schritt: 1 as 1 | 2 | 3 }

/** Was die Schritte 2 und 3 zeigen — die Karten der Einstellungen und des Dateiuploads, unverändert. */
export interface Einrichtungsteile {
  /** Ärztinnen und Ärzte mit LANR (speichert sofort, wie in den Einstellungen). */
  aerzte: () => HTMLElement
  aerzteZahl: () => number
  /** Das Hochladen der CON-Dateien (wie im Reiter „Dateiupload“). */
  upload: () => HTMLElement
  /** Ist schon eine Version aktiv? */
  hatVersion: () => boolean
}

const SCHRITTE = ['Praxis', 'Ärztinnen und Ärzte', 'Probeabrechnung'] as const

/**
 * Das Fenster des ersten Starts; `null`, sobald die Einrichtung abgeschlossen
 * ist. Drei Schritte bis zur ersten Prüfung: Praxis (mit dem Hinweis zur
 * Verantwortung), Ärzte mit LANR, CON-Dateien. Die Schritte 2 und 3 lassen
 * sich überspringen — dann erinnert der Reiter daran, was fehlt.
 */
export function einrichtungsfenster(werte: Programmeinstellungen, uebernimm: (neu: Programmeinstellungen) => void, zeichne: (fokus?: string) => void, teile: Einrichtungsteile | null = null): HTMLDialogElement | null {
  if (werte.eingerichtet) return null
  const profil = einrichtung.profil ?? werte.profil
  const schritte = teile ? 3 : 1
  const schritt = Math.min(einrichtung.schritt, schritte)
  const geheZu = (n: 1 | 2 | 3, fokus?: string) => {
    einrichtung.schritt = n
    zeichne(fokus)
  }
  const abschliessen = () => uebernimm({ ...werte, profil, praxisname: einrichtung.praxisname.trim().slice(0, 80), eingerichtet: true })

  const zurueck = schritt > 1 ? h('button', { id: 'einrichtung-zurueck', class: 'knopf', click: () => geheZu((schritt - 1) as 1 | 2) }, 'Zurück') : null
  let weiter: HTMLButtonElement
  if (schritt < schritte) {
    const ohneAerzte = schritt === 2 && teile !== null && teile.aerzteZahl() === 0
    weiter = h('button', { id: 'einrichtung-weiter', class: ohneAerzte ? 'knopf' : 'knopf haupt', disabled: !einrichtung.verstanden, click: () => geheZu((schritt + 1) as 2 | 3, 'einrichtung-titel') }, ohneAerzte ? 'Später eintragen' : 'Weiter')
  } else {
    const fertig = !teile || teile.hatVersion()
    weiter = h('button', { id: 'einrichtung-fertig', class: fertig ? 'knopf haupt' : 'knopf', disabled: !einrichtung.verstanden, click: abschliessen }, !teile ? 'Loslegen' : fertig ? 'Fertig — zur Prüfung' : 'Später hochladen')
  }

  const fortschritt = teile
    ? h(
        'ol',
        { class: 'einrichtungsschritte', 'aria-label': `Schritt ${schritt} von ${schritte}` },
        ...SCHRITTE.map((titel, i) => h('li', { class: i + 1 === schritt ? 'jetzt' : i + 1 < schritt ? 'erledigt' : '', 'aria-current': i + 1 === schritt ? 'step' : undefined }, h('span', { class: 'nummer' }, i + 1 < schritt ? '✓' : String(i + 1)), titel))
      )
    : null

  const inhalt = h('div', { class: 'inhalt' })
  if (schritt === 1) {
    inhalt.append(
      h('img', { src: 'icon.png', alt: '', width: 56, height: 56 }),
      h('h2', { id: 'einrichtung-titel', tabindex: -1 }, `Willkommen bei ${PRODUKTNAME}`),
      fortschritt ?? '',
      h('p', { class: 'hinweis' }, `${teile ? 'In drei Schritten zur ersten Prüfung: Praxis, Ärzte, Probeabrechnung.' : 'Drei Angaben, damit die Prüfung zu Ihrer Praxis passt.'} Alles lässt sich später in den Einstellungen ändern. ${PRODUKTNAME} läuft ${TESTTAGE} Tage zum Testen — ohne Anmeldung.`),
      h(
        'div',
        { class: 'feldzeile' },
        h('label', { class: 'beschriftung', for: 'einrichtung-praxis' }, 'Name der Praxis (freiwillig)'),
        h('input', { id: 'einrichtung-praxis', type: 'text', maxlength: 80, autocomplete: 'off', value: einrichtung.praxisname, placeholder: 'steht in der Seitenleiste', input: (ereignis) => (einrichtung.praxisname = (ereignis.target as HTMLInputElement).value) })
      ),
      profilfelder(
        profil,
        (neu, fokus) => {
          einrichtung.profil = neu
          zeichne(fokus)
        },
        'einrichtung'
      ),
      h(
        'div',
        { class: 'sicher eng' },
        h('span', { 'aria-hidden': 'true' }, '🔒'),
        h('div', {}, h('strong', {}, 'Die Abrechnung bleibt auf diesem Rechner'), 'Probeabrechnungen werden hier gelesen und ausgewertet und verlassen den Rechner nicht. Nach außen geht nur die Frage nach einem Update — ohne Daten —, mit Kundenkonto die Anmeldung und, auf Knopfdruck, der Text einer KI-Frage, falls Ihre Lizenz sie enthält.')
      ),
      h(
        'label',
        { class: 'schalter' },
        h('input', {
          id: 'einrichtung-verstanden',
          type: 'checkbox',
          checked: einrichtung.verstanden,
          change: (ereignis) => {
            einrichtung.verstanden = (ereignis.target as HTMLInputElement).checked
            weiter.disabled = !einrichtung.verstanden
          },
        }),
        h('span', {}, 'Hinweise sind Prüfaufträge, keine Befunde', h('small', {}, `${PRODUKTNAME} zeigt, was nach dem hinterlegten Regelwerk auffällt oder möglich wäre. Ob eine Ziffer gestrichen oder nachgetragen wird, entscheidet die Praxis anhand der Akte — die Verantwortung für die Abrechnung bleibt bei ihr.`))
      )
    )
  } else if (schritt === 2 && teile) {
    inhalt.append(
      h('h2', { id: 'einrichtung-titel', tabindex: -1 }, 'Ärztinnen und Ärzte der Praxis'),
      fortschritt ?? '',
      h('p', { class: 'hinweis' }, 'Geprüft wird die Abrechnung dieser Ärzte; die Prüfzeiten gelten je LANR. Wer jetzt keine LANR zur Hand hat, trägt sie später in den Einstellungen ein.'),
      teile.aerzte()
    )
  } else if (teile) {
    inhalt.append(
      h('h2', { id: 'einrichtung-titel', tabindex: -1 }, 'Die Probeabrechnung hochladen'),
      fortschritt ?? '',
      h('p', { class: 'hinweis' }, teile.hatVersion() ? 'Die Version ist aktiv. Mit „Fertig“ öffnet das Ergebnis der Prüfung.' : 'Die .con-Dateien der letzten vier Quartale aus der Praxissoftware — danach öffnet gleich das Ergebnis der Prüfung.'),
      teile.upload()
    )
  }
  inhalt.append(h('div', { class: 'leiste unten' }, zurueck ?? '', weiter))

  const fenster = h(
    'dialog',
    {
      class: `einrichtung schritt-${schritt}`,
      'aria-labelledby': 'einrichtung-titel',
      // Ohne Einrichtung geht es nicht weiter — Esc schließt das Fenster nicht.
      cancel: (ereignis) => ereignis.preventDefault(),
    },
    inhalt
  )
  return fenster
}
