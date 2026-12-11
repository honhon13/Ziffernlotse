import { TESTTAGE } from '../../kern/produkt/lizenzstand'
import { PRODUKTNAME } from '../../kern/produkt/marke'
import type { Kontoergebnis, Kontostand, Lizenzauskunft } from './bruecke'
import { h } from './dom'

/**
 * Die Anmeldung mit dem Kundenkonto im Fenster.
 *
 * E-Mail und Startpasswort vergibt der Anbieter bei der Lizenzvergabe. Beim
 * ersten Mal legt die Praxis ihr eigenes Passwort fest; danach holt sich das
 * Programm den Lizenzschlüssel selbst (`programm/konto.cjs`). Das Fenster
 * sieht weder den Schlüssel noch den Ausweis des Rechners.
 *
 * Das Anmeldefenster erscheint beim Start, solange keine Lizenz eingetragen
 * ist und
 *   - das Programm zum ersten Mal läuft (vor der Einrichtung),
 *   - der Testzeitraum vorbei ist, oder
 *   - der Dienst die Anmeldung beendet hat (Zugang beendet, neu anmelden).
 * Während des Testzeitraums lässt es sich überspringen. Ein Lizenzschlüssel
 * (der bisherige Weg) gilt weiter — „Ich habe einen Lizenzschlüssel“ führt
 * in die Einstellungen.
 */

type Schritt = 'anmelden' | 'aendern' | 'vergessen' | 'code'

export const k = {
  stand: null as Kontostand | null,
  /** Von Hand geöffnet (Einstellungen, Sperrseite). */
  offen: false,
  /** In dieser Sitzung übersprungen. */
  uebersprungen: false,
  schritt: 'anmelden' as Schritt,
  email: '',
  passwort: '',
  neu: '',
  neu2: '',
  code: '',
  meldung: null as string | null,
  info: null as string | null,
  laeuft: false,
  abmeldenFrage: false,
}

export async function ladeKonto(): Promise<void> {
  try {
    k.stand = (await window.ziffernlotse?.konto?.stand()) ?? null
  } catch {
    k.stand = null
  }
  if (k.stand?.email && !k.email) k.email = k.stand.email
}

/** Soll das Anmeldefenster jetzt zu sehen sein? */
export function anmeldungZeigen(lizenz: Lizenzauskunft | null, eingerichtet: boolean): boolean {
  const s = k.stand
  if (!s?.dienst || s.angemeldet || !lizenz) return false
  if (k.offen) return true
  if (k.uebersprungen || lizenz.nr !== null || lizenz.unpassend) return false
  return !eingerichtet || lizenz.gesperrt || s.hinweis !== null
}

/** Öffnet das Anmeldefenster von Hand. */
export function oeffneAnmeldung(): void {
  k.offen = true
  k.uebersprungen = false
  k.schritt = 'anmelden'
  k.meldung = null
  k.info = null
}

const leeren = () => {
  k.passwort = ''
  k.neu = ''
  k.neu2 = ''
  k.code = ''
}

const TT_MM_JJJJ = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`
}

export interface Anmeldeteile {
  lizenz: Lizenzauskunft
  /** Nach erfolgreicher Anmeldung: Lizenz neu laden, ggf. den KV-Bezirk übernehmen, neu zeichnen. */
  angemeldet: (bezirkGewechselt: string | null) => void
  /** „Ich habe einen Lizenzschlüssel“: in die Einstellungen zur Lizenz. */
  zumSchluessel: () => void
  zeichne: (fokus?: string) => void
}

function feld(id: string, titel: string, typ: string, wert: string, setze: (w: string) => void, mehr: Record<string, string | number | boolean> = {}): HTMLElement {
  return h(
    'div',
    { class: 'feldzeile' },
    h('label', { class: 'beschriftung', for: id }, titel),
    h('input', { id, type: typ, value: wert, maxlength: 200, input: (e) => setze((e.target as HTMLInputElement).value), ...mehr })
  )
}

/** Das Anmeldefenster; `null`, wenn es nicht zu sehen sein soll. */
export function anmeldefenster(t: Anmeldeteile, eingerichtet: boolean): HTMLDialogElement | null {
  if (!anmeldungZeigen(t.lizenz, eingerichtet)) return null
  const bruecke = window.ziffernlotse
  const s = k.stand!
  const test = t.lizenz.zustand === 'test'

  const fertig = (antwort: Kontoergebnis) => {
    k.laeuft = false
    if (antwort.ok) {
      leeren()
      k.offen = false
      k.schritt = 'anmelden'
      k.meldung = null
      k.info = null
      t.angemeldet(antwort.bezirkGewechselt)
      return
    }
    if (antwort.mussAendern) {
      if (k.schritt !== 'aendern') k.meldung = null
      k.schritt = 'aendern'
      if (antwort.meldung) k.meldung = antwort.meldung
      t.zeichne('anmeldung-neu')
      return
    }
    k.meldung = antwort.meldung ?? 'Die Anmeldung hat nicht geklappt.'
    t.zeichne(k.schritt === 'code' ? 'anmeldung-code' : 'anmeldung-passwort')
  }
  const scheitert = () => fertig({ ok: false, meldung: 'Die Anmeldung ließ sich nicht durchführen.' })

  const sende = (e: Event) => {
    e.preventDefault()
    if (!bruecke?.konto || k.laeuft) return
    k.meldung = null
    if ((k.schritt === 'aendern' || k.schritt === 'code') && k.neu !== k.neu2) {
      k.meldung = 'Die beiden neuen Passwörter stimmen nicht überein.'
      t.zeichne('anmeldung-neu2')
      return
    }
    if ((k.schritt === 'aendern' || k.schritt === 'code') && k.neu.length < 12) {
      k.meldung = 'Das neue Passwort braucht mindestens 12 Zeichen.'
      t.zeichne('anmeldung-neu')
      return
    }
    k.laeuft = true
    t.zeichne()
    if (k.schritt === 'anmelden') void bruecke.konto.anmelden({ email: k.email, passwort: k.passwort }).then(fertig, scheitert)
    else if (k.schritt === 'aendern') void bruecke.konto.anmelden({ email: k.email, passwort: k.passwort, neu: k.neu }).then(fertig, scheitert)
    else if (k.schritt === 'vergessen') {
      void bruecke.konto.code(k.email).then(
        (a) => {
          k.laeuft = false
          if (a.ok) {
            k.schritt = 'code'
            k.info = `Wenn zu ${k.email.trim()} ein Konto gehört, ist jetzt eine E-Mail mit einem Code unterwegs. Er gilt 30 Minuten.`
            t.zeichne('anmeldung-code')
          } else {
            k.meldung = a.meldung ?? 'Der Code ließ sich nicht anfordern.'
            t.zeichne('anmeldung-email')
          }
        },
        scheitert
      )
    } else void bruecke.konto.zuruecksetzen({ email: k.email, code: k.code, neu: k.neu }).then(fertig, scheitert)
  }

  const wechsle = (schritt: Schritt, fokus: string) => {
    k.schritt = schritt
    k.meldung = null
    k.info = null
    t.zeichne(fokus)
  }

  const form = h('form', { class: 'inhalt', submit: sende, novalidate: true })
  form.append(h('img', { src: 'icon.png', alt: '', width: 56, height: 56 }))
  const titel = { anmelden: `Bei ${PRODUKTNAME} anmelden`, aendern: 'Eigenes Passwort festlegen', vergessen: 'Passwort vergessen', code: 'Neues Passwort festlegen' }[k.schritt]
  form.append(h('h2', { id: 'anmeldung-titel', tabindex: -1 }, titel))

  if (k.schritt === 'anmelden') {
    if (s.hinweis) form.append(h('p', { class: 'warnung', role: 'alert' }, s.hinweis))
    form.append(
      h('p', { class: 'hinweis' }, `Mit der E-Mail-Adresse und dem Passwort, die Sie vom Anbieter bekommen haben. ${PRODUKTNAME} holt sich die Lizenz dann selbst — einen Schlüssel müssen Sie nicht eintragen.`),
      feld('anmeldung-email', 'E-Mail-Adresse', 'email', k.email, (w) => (k.email = w), { autocomplete: 'username' }),
      feld('anmeldung-passwort', 'Passwort', 'password', k.passwort, (w) => (k.passwort = w), { autocomplete: 'current-password' }),
      h(
        'p',
        { class: 'fuss' },
        h('button', { type: 'button', id: 'anmeldung-vergessen', class: 'knopf link', click: () => wechsle('vergessen', 'anmeldung-email') }, 'Passwort vergessen?'),
        ' · ',
        h(
          'button',
          {
            type: 'button',
            id: 'anmeldung-schluessel',
            class: 'knopf link',
            click: () => {
              k.offen = false
              k.uebersprungen = true
              t.zumSchluessel()
            },
          },
          'Ich habe einen Lizenzschlüssel'
        )
      )
    )
  } else if (k.schritt === 'aendern') {
    form.append(
      h('p', { class: 'hinweis' }, 'Sie melden sich zum ersten Mal an. Bitte ersetzen Sie das Startpasswort durch ein eigenes — mindestens 12 Zeichen, ohne Ihre E-Mail-Adresse. Nur Sie kennen es danach.'),
      feld('anmeldung-neu', 'Neues Passwort', 'password', k.neu, (w) => (k.neu = w), { autocomplete: 'new-password' }),
      feld('anmeldung-neu2', 'Wiederholen', 'password', k.neu2, (w) => (k.neu2 = w), { autocomplete: 'new-password' })
    )
  } else if (k.schritt === 'vergessen') {
    form.append(
      h('p', { class: 'hinweis' }, 'Wir schicken Ihnen einen Code per E-Mail. Damit legen Sie hier ein neues Passwort fest.'),
      feld('anmeldung-email', 'E-Mail-Adresse', 'email', k.email, (w) => (k.email = w), { autocomplete: 'username' })
    )
  } else {
    if (k.info) form.append(h('p', { class: 'erfolg', role: 'status' }, k.info))
    form.append(
      feld('anmeldung-code', 'Code aus der E-Mail', 'text', k.code, (w) => (k.code = w), { autocomplete: 'one-time-code', spellcheck: 'false' }),
      feld('anmeldung-neu', 'Neues Passwort', 'password', k.neu, (w) => (k.neu = w), { autocomplete: 'new-password' }),
      feld('anmeldung-neu2', 'Wiederholen', 'password', k.neu2, (w) => (k.neu2 = w), { autocomplete: 'new-password' })
    )
  }

  if (k.meldung) form.append(h('p', { class: 'fehler', role: 'alert' }, k.meldung))
  form.append(
    h(
      'div',
      { class: 'sicher eng' },
      h('span', { 'aria-hidden': 'true' }, '🔒'),
      h('div', {}, h('strong', {}, 'Nur die Anmeldung geht ins Internet'), `An den Anbieter gehen E-Mail-Adresse, Passwort und KV-Bezirk — keine Patientendaten. Danach läuft ${PRODUKTNAME} auch ohne Internet; etwa alle 30 Tage prüft es im Hintergrund, ob die Lizenz noch gilt.`)
    )
  )

  const knopfText = { anmelden: 'Anmelden', aendern: 'Passwort speichern und anmelden', vergessen: 'Code schicken', code: 'Passwort speichern und anmelden' }[k.schritt]
  const links: HTMLElement[] = []
  if (k.schritt !== 'anmelden') links.push(h('button', { type: 'button', id: 'anmeldung-zurueck', class: 'knopf', click: () => wechsle('anmelden', 'anmeldung-passwort') }, 'Zurück'))
  else {
    if (test || k.offen) {
      links.push(
        h(
          'button',
          {
            type: 'button',
            id: 'anmeldung-testen',
            class: 'knopf',
            click: () => {
              k.offen = false
              k.uebersprungen = true
              k.meldung = null
              t.zeichne()
            },
          },
          k.offen ? 'Abbrechen' : `Ohne Anmeldung testen (noch ${t.lizenz.tage === 1 ? '1 Tag' : `${t.lizenz.tage} Tage`})`
        )
      )
    }
  }
  form.append(h('div', { class: 'leiste unten' }, ...links, h('button', { type: 'submit', id: 'anmeldung-los', class: 'knopf haupt', disabled: k.laeuft }, k.laeuft ? 'Einen Moment …' : knopfText)))
  if (k.schritt === 'anmelden' && !test && !k.offen && t.lizenz.zustand === 'testende') {
    form.append(h('p', { class: 'fuss' }, `Der Testzeitraum von ${TESTTAGE} Tagen ist vorbei. Mit der Anmeldung geht es weiter; Ihre Daten auf diesem Rechner bleiben, wie sie sind.`))
  }

  return h(
    'dialog',
    {
      class: 'anmeldung',
      'aria-labelledby': 'anmeldung-titel',
      // Esc schließt nur, wo es auch einen Knopf zum Schließen gibt.
      cancel: (e) => {
        e.preventDefault()
        if (test || k.offen) {
          k.offen = false
          k.uebersprungen = true
          t.zeichne()
        }
      },
    },
    form
  )
}

/** Für die Karte „Lizenz“ in den Einstellungen: angemeldet als …, abmelden — oder der Weg zur Anmeldung. */
export function kontoabschnitt(zeichne: (fokus?: string) => void, nachAbmeldung: () => void): HTMLElement | null {
  const s = k.stand
  if (!s?.dienst) return null
  const teil = h('div', { class: 'kontoabschnitt' }, h('h3', {}, 'Kundenkonto'))
  if (s.angemeldet) {
    teil.append(
      h('p', { class: 'erfolg flach', role: 'status' }, `Angemeldet als ${s.email ?? ''}`),
      h('p', { class: 'hinweis' }, `Die Lizenz kommt über Ihr Kundenkonto — Verlängerungen auch. ${s.geprueft ? `Zuletzt geprüft am ${TT_MM_JJJJ(s.geprueft)}.` : ''} ${PRODUKTNAME} fragt etwa alle 30 Tage im Hintergrund nach; ohne Internet läuft es weiter.`)
    )
    if (k.abmeldenFrage) {
      teil.append(
        h(
          'div',
          { class: 'leiste unten rueckfrage' },
          h('span', {}, 'Auf diesem Rechner abmelden? Die Lizenz wird hier entfernt; mit E-Mail und Passwort melden Sie sich jederzeit wieder an.'),
          h(
            'button',
            {
              id: 'konto-abmelden-ja',
              class: 'knopf gefahr',
              click: () => {
                void window.ziffernlotse?.konto.abmelden().then(() => {
                  k.abmeldenFrage = false
                  k.uebersprungen = true
                  nachAbmeldung()
                })
              },
            },
            'Ja, abmelden'
          ),
          h(
            'button',
            {
              class: 'knopf',
              click: () => {
                k.abmeldenFrage = false
                zeichne('konto-abmelden')
              },
            },
            'Abbrechen'
          )
        )
      )
    } else {
      teil.append(
        h(
          'div',
          { class: 'leiste unten' },
          h(
            'button',
            {
              id: 'konto-abmelden',
              class: 'knopf',
              click: () => {
                k.abmeldenFrage = true
                zeichne('konto-abmelden-ja')
              },
            },
            'Abmelden'
          )
        )
      )
    }
  } else {
    if (s.hinweis) teil.append(h('p', { class: 'warnung' }, s.hinweis))
    teil.append(
      h('p', { class: 'hinweis' }, 'Haben Sie vom Anbieter eine E-Mail-Adresse und ein Passwort bekommen? Dann melden Sie sich an — die Lizenz kommt danach von selbst, auch jede Verlängerung.'),
      h(
        'div',
        { class: 'leiste unten' },
        h(
          'button',
          {
            id: 'konto-anmelden',
            class: 'knopf haupt',
            click: () => {
              oeffneAnmeldung()
              zeichne('anmeldung-email')
            },
          },
          'Mit Kundenkonto anmelden'
        )
      )
    )
  }
  return teil
}
