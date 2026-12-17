import { TESTTAGE } from '../../kern/produkt/lizenzstand'
import { PRODUKTNAME } from '../../kern/produkt/marke'
import type { Kontoergebnis, Kontostand, Lizenzauskunft } from './bruecke'
import { h } from './dom'

/**
 * Das Kundenkonto im Fenster: die Willkommensmaske und die automatische
 * Sperre nach Inaktivität.
 *
 * Lizenz und Schlüssel verwaltet allein der Anbieter im Admin-Bereich. Die
 * Praxis bekommt nur E-Mail-Adresse und Startpasswort; beim ersten Mal legt
 * sie ihr eigenes Passwort fest. Das Programm holt sich den Schlüssel selbst
 * (`programm/konto.cjs`) — das Fenster sieht weder Schlüssel noch Ausweis.
 *
 * Die Maske liegt über dem ganzen Fenster, dahinter ist nichts zu sehen:
 *   - bei jedem Öffnen des Programms,
 *   - nach der eingestellten Zeit ohne Eingabe (Einstellungen, Standard 5 Minuten),
 *   - wenn der Rechner gesperrt wird oder schlafen geht,
 *   - auf Knopfdruck („Sperren“ in der Seitenleiste).
 * Ohne Zugangsdaten geht es nicht weiter — auch zum Testen nicht: Wer die
 * Testversion auf der Website lädt, bekommt ein Testkonto (E-Mail-Adresse und
 * Startpasswort), dessen Lizenz nach dem Testzeitraum endet.
 */

type Schritt = 'anmelden' | 'entsperren' | 'aendern' | 'vergessen' | 'code'

export const k = {
  stand: null as Kontostand | null,
  schritt: 'anmelden' as Schritt,
  email: '',
  passwort: '',
  neu: '',
  neu2: '',
  code: '',
  meldung: null as string | null,
  info: null as string | null,
  /** Warum die Maske gerade (wieder) da ist. */
  grund: null as null | 'pause',
  laeuft: false,
  abmeldenFrage: false,
  /** Auf der Maske: Statt des angemeldeten Kontos meldet sich ein anderes an (eine andere Praxis am selben Rechner). */
  anderes: false,
  loeschenFrage: false,
  loeschenFehler: null as string | null,
  abgleich: null as null | 'laeuft' | 'fertig' | 'unerreichbar',
}

export async function ladeKonto(): Promise<void> {
  try {
    k.stand = (await window.ziffernlotse?.konto?.stand()) ?? null
  } catch {
    k.stand = null
  }
  if (k.stand?.email && !k.email) k.email = k.stand.email
}

/** Liegt die Willkommensmaske gerade über dem Fenster? */
export function maskeZeigen(): boolean {
  const s = k.stand
  if (!s?.dienst) return false
  return !s.entsperrt
}

/** Die Maske zur Anmeldung vorziehen (Einstellungen, Sperrseite). */
export function oeffneAnmeldung(): void {
  k.schritt = k.stand?.angemeldet ? 'entsperren' : 'anmelden'
  k.anderes = false
  k.meldung = null
  k.info = null
  k.grund = null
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
const UHRZEIT = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function gruss(jetzt = new Date()): string {
  const stunde = jetzt.getHours()
  return stunde < 5 ? 'Guten Abend' : stunde < 11 ? 'Guten Morgen' : stunde < 18 ? 'Guten Tag' : 'Guten Abend'
}

export interface Maskenteile {
  lizenz: Lizenzauskunft | null
  /** Steht unter dem Gruß: der Name aus den Einstellungen oder aus der Lizenz. */
  praxis: string
  /** Nach der eingestellten Zeit ohne Eingabe (für den Satz auf der Maske). */
  minuten: number
  /** Geöffnet: Einstellungen und Lizenz neu laden (der Bezirk kann sich geändert haben), neu zeichnen. */
  geoeffnet: () => void
  zeichne: (fokus?: string) => void
}

function feld(id: string, titel: string, typ: string, wert: string, setze: (w: string) => void, mehr: Record<string, string | number | boolean> = {}): HTMLElement {
  const eingabe = h('input', { id, type: typ, value: wert, maxlength: 200, input: (e) => setze((e.target as HTMLInputElement).value), ...mehr })
  if (typ !== 'password') return h('div', { class: 'maskenfeld' }, h('label', { for: id }, titel), eingabe)
  // Passwort: auf Wunsch lesbar (Tippfehler sehen, statt dreimal zu raten) und ein Hinweis, wenn die Feststelltaste an ist.
  // Beides nur am Element — ein Neuzeichnen der Maske verbirgt das Passwort wieder.
  const zeigen = h(
    'button',
    {
      type: 'button',
      class: 'textknopf passwort-zeigen',
      id: `${id}-zeigen`,
      'aria-pressed': 'false',
      'aria-controls': id,
      click: () => {
        const lesbar = eingabe.type === 'password'
        eingabe.type = lesbar ? 'text' : 'password'
        zeigen.textContent = lesbar ? 'Verbergen' : 'Anzeigen'
        zeigen.setAttribute('aria-pressed', String(lesbar))
        eingabe.focus()
      },
    },
    'Anzeigen'
  )
  const feststell = h('p', { class: 'fuss feststelltaste', id: `${id}-feststell`, role: 'status', hidden: true }, 'Die Feststelltaste ist an.')
  const pruefeTaste = (e: Event) => {
    if (e instanceof KeyboardEvent && typeof e.getModifierState === 'function') feststell.hidden = !e.getModifierState('CapsLock')
  }
  eingabe.addEventListener('keydown', pruefeTaste)
  eingabe.addEventListener('keyup', pruefeTaste)
  eingabe.addEventListener('blur', () => (feststell.hidden = true))
  return h('div', { class: 'maskenfeld' }, h('label', { for: id }, titel), h('div', { class: 'passwortzeile' }, eingabe, zeigen), feststell)
}

/** Die Willkommensmaske über dem ganzen Fenster. */
export function willkommensmaske(t: Maskenteile): HTMLDialogElement {
  const bruecke = window.ziffernlotse
  const s = k.stand!
  if (!s.angemeldet) k.anderes = false
  if (s.angemeldet && k.schritt === 'anmelden' && !k.anderes) k.schritt = 'entsperren'
  /** Entsperrt wird das angemeldete Konto — alles andere ist eine Anmeldung mit E-Mail und Passwort. */
  const mitAusweis = s.angemeldet && !k.anderes
  if (!s.angemeldet && k.schritt === 'entsperren') k.schritt = 'anmelden'

  const fertig = (antwort: Kontoergebnis) => {
    k.laeuft = false
    if (antwort.ok && antwort.neuLaden) {
      // Bis eben waren die Daten des Kontos verschlüsselt und das Fenster leer: mit den geöffneten Daten neu beginnen.
      window.location.reload()
      return
    }
    if (antwort.ok) {
      leeren()
      k.anderes = false
      k.schritt = 'entsperren'
      k.meldung = null
      k.info = null
      k.grund = null
      t.geoeffnet()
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
    if (antwort.beendet) {
      // Der Dienst hat den Zugang beendet: von vorn, mit E-Mail und Passwort.
      leeren()
      k.schritt = 'anmelden'
      k.meldung = null
      void ladeKonto().then(() => t.zeichne('anmeldung-passwort'))
      return
    }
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
    if (k.schritt === 'entsperren') void bruecke.konto.entsperren({ passwort: k.passwort }).then(fertig, scheitert)
    else if (k.schritt === 'anmelden') void bruecke.konto.anmelden({ email: k.email, passwort: k.passwort }).then(fertig, scheitert)
    else if (k.schritt === 'aendern') {
      const weiter = mitAusweis ? bruecke.konto.entsperren({ passwort: k.passwort, neu: k.neu }) : bruecke.konto.anmelden({ email: k.email, passwort: k.passwort, neu: k.neu })
      void weiter.then(fertig, scheitert)
    } else if (k.schritt === 'vergessen') {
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
  const zurueckZu: Schritt = mitAusweis ? 'entsperren' : 'anmelden'

  // ── Linke Seite: der Gruß ──
  const name = t.praxis.trim()
  // Begrüßt wird, wer angemeldet ist — nicht, wer sich gerade als anderes Konto anmeldet.
  const wiederDa = mitAusweis
  const begruessung = h(
    'div',
    { class: 'gruss' },
    h('img', { src: 'icon-hell.png', alt: '', width: 72, height: 72 }),
    h('p', { class: 'produktname' }, PRODUKTNAME),
    h('h1', {}, wiederDa ? `${gruss()}${name ? ',' : ''}` : `Willkommen bei ${PRODUKTNAME}`),
    wiederDa && name ? h('p', { class: 'praxis' }, name) : null,
    h(
      'p',
      { class: 'unterzeile' },
      wiederDa ? 'Schön, dass Sie wieder da sind. Bitte geben Sie Ihr Passwort ein — dann geht es genau dort weiter, wo Sie aufgehört haben.' : 'Ihre Abrechnung prüfen, bevor sie zur KV geht. Melden Sie sich mit den Zugangsdaten an, die Sie von uns bekommen haben.'
    ),
    h(
      'ul',
      { class: 'versprechen' },
      h('li', {}, 'Patientendaten bleiben auf diesem Rechner'),
      h('li', {}, 'Lizenz und Updates kommen von selbst'),
      h('li', {}, 'Ohne Internet weiter nutzbar')
    )
  )

  // ── Rechte Seite: das Formular ──
  const form = h('form', { class: 'maskenkarte', submit: sende, novalidate: true })
  const titel = { anmelden: 'Anmelden', entsperren: 'Entsperren', aendern: 'Eigenes Passwort festlegen', vergessen: 'Passwort vergessen', code: 'Neues Passwort festlegen' }[k.schritt]
  form.append(h('h2', { id: 'anmeldung-titel', tabindex: -1 }, titel))

  if (k.grund === 'pause' && (k.schritt === 'entsperren' || k.schritt === 'anmelden')) {
    form.append(h('p', { class: 'pause', role: 'status' }, `Nach ${t.minuten === 1 ? 'einer Minute' : `${t.minuten} Minuten`} ohne Eingabe gesperrt — zum Schutz Ihrer Daten.`))
  }
  if (s.hinweis && k.schritt === 'anmelden') form.append(h('p', { class: 'warnung', role: 'alert' }, s.hinweis))

  if (k.schritt === 'entsperren') {
    form.append(
      h('p', { class: 'konto' }, h('span', { class: 'hinweis' }, 'Angemeldet als'), h('strong', { id: 'anmeldung-konto' }, s.email ?? '')),
      feld('anmeldung-passwort', 'Passwort', 'password', k.passwort, (w) => (k.passwort = w), { autocomplete: 'current-password', autofocus: true }),
      h(
        'p',
        { class: 'fuss' },
        h(
          'button',
          {
            type: 'button',
            id: 'anmeldung-vergessen',
            class: 'knopf link',
            click: () => {
              k.email = s.email ?? k.email
              wechsle('vergessen', 'anmeldung-email')
            },
          },
          'Passwort vergessen?'
        )
      )
    )
  } else if (k.schritt === 'anmelden') {
    if (k.anderes) {
      form.append(h('p', { class: 'hinweis' }, 'Jedes Konto hat auf diesem Rechner seine eigenen Daten. Nach der Anmeldung sehen Sie nur Ihre eigenen.'))
      const weitere = s.weitere ?? []
      if (weitere.length > 0) {
        form.append(
          h(
            'div',
            { class: 'kontowahl', id: 'anmeldung-kontowahl', role: 'group', 'aria-label': 'An diesem Rechner bekannte Konten' },
            h('span', { class: 'hinweis' }, 'An diesem Rechner bekannt:'),
            ...weitere.map((w) =>
              h(
                'button',
                {
                  type: 'button',
                  class: 'knopf kontoknopf',
                  'data-email': w.email,
                  'aria-pressed': String(k.email.trim().toLowerCase() === w.email.toLowerCase()),
                  click: () => {
                    k.email = w.email
                    k.meldung = null
                    t.zeichne('anmeldung-passwort')
                  },
                },
                w.name ? h('b', {}, w.name) : null,
                h('span', {}, w.email)
              )
            )
          )
        )
      }
    }
    form.append(
      feld('anmeldung-email', 'E-Mail-Adresse', 'email', k.email, (w) => (k.email = w), { autocomplete: 'username' }),
      feld('anmeldung-passwort', 'Passwort', 'password', k.passwort, (w) => (k.passwort = w), { autocomplete: 'current-password' }),
      h('p', { class: 'fuss' }, h('button', { type: 'button', id: 'anmeldung-vergessen', class: 'knopf link', click: () => wechsle('vergessen', 'anmeldung-email') }, 'Passwort vergessen?'))
    )
  } else if (k.schritt === 'aendern') {
    form.append(
      h('p', { class: 'hinweis' }, 'Bitte ersetzen Sie das Startpasswort durch ein eigenes — mindestens 12 Zeichen, ohne Ihre E-Mail-Adresse. Nur Sie kennen es danach.'),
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
  const knopfText = { anmelden: 'Anmelden', entsperren: 'Öffnen', aendern: 'Passwort speichern und öffnen', vergessen: 'Code schicken', code: 'Passwort speichern und öffnen' }[k.schritt]
  form.append(h('button', { type: 'submit', id: 'anmeldung-los', class: 'knopf haupt breit', disabled: k.laeuft }, k.laeuft ? 'Einen Moment …' : knopfText))
  if (k.schritt !== 'anmelden' && k.schritt !== 'entsperren') {
    form.append(h('button', { type: 'button', id: 'anmeldung-zurueck', class: 'knopf breit', click: () => wechsle(zurueckZu, 'anmeldung-passwort') }, 'Zurück'))
  }
  if (k.schritt === 'entsperren') {
    form.append(
      h(
        'button',
        {
          type: 'button',
          id: 'anmeldung-anderes',
          class: 'knopf breit',
          click: () => {
            k.anderes = true
            k.email = ''
            leeren()
            wechsle('anmelden', 'anmeldung-email')
          },
        },
        'Anderes Konto anmelden'
      )
    )
  }
  if (k.schritt === 'anmelden' && k.anderes) {
    form.append(
      h(
        'button',
        {
          type: 'button',
          id: 'anmeldung-zurueck',
          class: 'knopf breit',
          click: () => {
            k.anderes = false
            k.email = s.email ?? ''
            leeren()
            wechsle('entsperren', 'anmeldung-passwort')
          },
        },
        `Zurück zu ${s.email ?? 'dem angemeldeten Konto'}`
      )
    )
  }
  if (k.schritt === 'anmelden' && !s.angemeldet) {
    form.append(h('p', { class: 'fuss' }, `Noch keine Zugangsdaten? Wer die Testversion auf der Website lädt, bekommt sie per E-Mail — ${TESTTAGE} Tage kostenlos.`))
  }
  if (k.schritt === 'anmelden' || k.schritt === 'entsperren') {
    form.append(
      h(
        'p',
        { class: 'fuss sicher-zeile' },
        mitAusweis
          ? 'Ohne Internet öffnet das zuletzt verwendete Passwort. Mit Internet gleicht das Programm dabei Ihre Lizenz ab — Patientendaten gehen nicht hinaus.'
          : 'Bei der Anmeldung gehen nur E-Mail-Adresse, Passwort und KV-Bezirk an den Anbieter — keine Patientendaten. Für die erste Anmeldung braucht es Internet.'
      )
    )
  }

  return h(
    'dialog',
    {
      class: 'willkommen',
      'aria-labelledby': 'anmeldung-titel',
      // Esc schließt die Maske nie.
      cancel: (e) => e.preventDefault(),
    },
    h('div', { class: 'willkommen-innen' }, begruessung, form)
  )
}

// ── Automatisch sperren ──────────────────────────────────────────────────────

let letzteEingabe = Date.now()
let sperrTakt: ReturnType<typeof setInterval> | null = null

/**
 * Sperrt nach `minuten()` ohne Maus, Tastatur oder Rollen. Geprüft wird alle
 * paar Sekunden gegen die Uhr — so zählt auch die Zeit, in der der Rechner schlief.
 */
export function richteAutoSperreEin(minuten: () => number, sperre: () => void): void {
  const merke = () => {
    letzteEingabe = Date.now()
  }
  for (const art of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) window.addEventListener(art, merke, { capture: true, passive: true })
  window.addEventListener('scroll', merke, { capture: true, passive: true })
  if (sperrTakt) clearInterval(sperrTakt)
  sperrTakt = setInterval(() => {
    if (!k.stand?.entsperrt) {
      letzteEingabe = Date.now()
      return
    }
    if (Date.now() - letzteEingabe >= minuten() * 60_000) {
      letzteEingabe = Date.now()
      sperre()
    }
  }, 5_000)
}

/** Sperren (Inaktivität oder Knopf): die Maske kommt sofort, der Hauptprozess merkt es sich. */
export async function sperreJetzt(grund: 'pause' | null): Promise<void> {
  if (k.stand) k.stand = { ...k.stand, entsperrt: false }
  k.grund = grund
  k.schritt = 'entsperren'
  k.meldung = null
  leeren()
  await window.ziffernlotse?.konto.sperren().catch(() => undefined)
}

// ── In den Einstellungen ─────────────────────────────────────────────────────

/** Für die Karte „Lizenz“: angemeldet als …, abgleichen, abmelden — oder der Weg zur Anmeldung. */
export function kontoabschnitt(zeichne: (fokus?: string) => void, nachAenderung: () => void): HTMLElement | null {
  const s = k.stand
  if (!s?.dienst) return null
  const teil = h('div', { class: 'kontoabschnitt' }, h('h3', {}, 'Kundenkonto'))
  if (s.angemeldet) {
    const geprueft = s.geprueft ? `Zuletzt abgeglichen am ${TT_MM_JJJJ(s.geprueft)} um ${UHRZEIT(s.geprueft)}.` : 'Noch nicht abgeglichen.'
    teil.append(
      h('p', { class: 'erfolg flach', role: 'status' }, `Angemeldet als ${s.email ?? ''}`),
      h('p', { class: 'hinweis' }, `${geprueft} ${PRODUKTNAME} gleicht Lizenz, Laufzeit und KV-Bezirk bei jedem Öffnen und alle sechs Stunden mit dem Anbieter ab; ohne Internet gilt die Lizenz bis zu ihrem Datum.`)
    )
    if (k.abgleich === 'fertig') teil.append(h('p', { class: 'erfolg', role: 'status' }, 'Abgeglichen — die Lizenz ist auf dem Stand des Anbieters.'))
    if (k.abgleich === 'unerreichbar') teil.append(h('p', { class: 'warnung', role: 'status' }, 'Der Anbieter ist gerade nicht erreichbar. Besteht eine Internetverbindung?'))
    if (k.loeschenFrage) {
      teil.append(
        h(
          'div',
          { class: 'leiste unten rueckfrage' },
          h(
            'span',
            {},
            `Alle Daten von ${s.email ?? 'diesem Konto'} auf diesem Rechner löschen? Das entfernt Einstellungen, Zifferneingabe und alle CON-Versionen dieses Kontos und meldet es hier ab. Es lässt sich nicht rückgängig machen. Daten anderer Konten auf diesem Rechner bleiben unberührt.`
          ),
          h(
            'button',
            {
              id: 'konto-loeschen-ja',
              class: 'knopf gefahr',
              click: () => {
                void (window.ziffernlotse?.konto.loescheDaten() ?? Promise.resolve({ ok: false } as { ok: boolean; meldung?: string })).then((a) => {
                  k.loeschenFrage = false
                  k.loeschenFehler = a.ok ? null : (a.meldung ?? 'Die Daten ließen sich nicht löschen.')
                  if (a.ok) {
                    // Das Konto ist weg: Die Maske nennt seine Adresse nicht mehr (auch nicht kurz vor dem Neuladen).
                    k.schritt = 'anmelden'
                    k.email = ''
                  }
                  nachAenderung()
                })
              },
            },
            'Ja, alles löschen'
          ),
          h(
            'button',
            {
              class: 'knopf',
              click: () => {
                k.loeschenFrage = false
                zeichne('konto-loeschen')
              },
            },
            'Abbrechen'
          )
        )
      )
    } else if (k.abmeldenFrage) {
      teil.append(
        h(
          'div',
          { class: 'leiste unten rueckfrage' },
          h('span', {}, 'Auf diesem Rechner abmelden? Die Lizenz wird hier entfernt, Ihre Daten bleiben liegen; mit E-Mail und Passwort melden Sie sich jederzeit wieder an (dafür braucht es Internet).'),
          h(
            'button',
            {
              id: 'konto-abmelden-ja',
              class: 'knopf gefahr',
              click: () => {
                void window.ziffernlotse?.konto.abmelden().then(() => {
                  k.abmeldenFrage = false
                  k.schritt = 'anmelden'
                  nachAenderung()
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
              id: 'konto-abgleichen',
              class: 'knopf',
              disabled: k.abgleich === 'laeuft',
              click: () => {
                k.abgleich = 'laeuft'
                zeichne()
                void (window.ziffernlotse?.konto.abgleichen() ?? Promise.resolve({ erreicht: false }))
                  .catch(() => ({ erreicht: false }))
                  .then((a) => {
                    k.abgleich = a.erreicht ? 'fertig' : 'unerreichbar'
                    nachAenderung()
                  })
              },
            },
            k.abgleich === 'laeuft' ? 'Gleiche ab …' : 'Jetzt abgleichen'
          ),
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
            'Von diesem Rechner abmelden'
          ),
          h(
            'button',
            {
              id: 'konto-loeschen',
              class: 'knopf',
              click: () => {
                k.loeschenFrage = true
                k.loeschenFehler = null
                zeichne('konto-loeschen-ja')
              },
            },
            'Daten dieses Kontos löschen'
          )
        ),
        h(
          'p',
          { class: 'hinweis' },
          s.verschluesselt
            ? 'Jedes Konto hat auf diesem Rechner seinen eigenen Datenordner. CON-Dateien, Erledigt-Haken und Zifferneingabe liegen darin verschlüsselt und lassen sich nur mit Ihrem Passwort öffnen — auch nicht von einem anderen Konto an diesem Rechner.'
            : 'Jedes Konto hat auf diesem Rechner seinen eigenen Datenordner. Meldet sich auf der Willkommensmaske ein anderes Konto an, sieht es nur seine eigenen Daten.'
        )
      )
      if (k.loeschenFehler) teil.append(h('p', { class: 'fehler', role: 'alert' }, k.loeschenFehler))
    }
  } else {
    if (s.hinweis) teil.append(h('p', { class: 'warnung' }, s.hinweis))
    teil.append(
      h('p', { class: 'hinweis' }, 'Mit den Zugangsdaten vom Anbieter (E-Mail-Adresse und Passwort) kommt die Lizenz von selbst — auch jede Verlängerung und jede Umstellung.'),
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
          'Anmelden'
        )
      )
    )
  }
  return teil
}
