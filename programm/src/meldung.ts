import { h } from './dom'

/**
 * Fehler melden und Wünsche äußern — der Käfer unten rechts.
 *
 * ── Ablauf ──────────────────────────────────────────────────────────────────
 * 1. Klick auf den Käfer: Das Fenster macht alles unkenntlich, was eine Person
 *    erkennen lässt (`[data-geheim]`: Namen, Patientennummern, Geburtstage,
 *    das Suchfeld), blendet den Käfer aus — und der Hauptprozess nimmt ein
 *    Bild DIESES Fensters auf (`capturePage`, kein Bild des Bildschirms).
 * 2. Ein Fenster zeigt das Bild. Mit dem Finger oder der Maus lassen sich
 *    Pfeile setzen und weitere Stellen schwärzen. Dazu: Fehler oder Wunsch,
 *    Beschreibung, auf Wunsch eine E-Mail für Rückfragen.
 * 3. „Senden" gibt Text und das bearbeitete Bild (JPEG) an den Hauptprozess,
 *    der es an den Produktdienst schickt (`dienste.cjs`). Das Fenster selbst
 *    bleibt ohne Verbindung.
 *
 * Gesendet wird nur, was die Praxis in der Vorschau gesehen hat; das Bild
 * lässt sich abwählen. Ohne Dienst (ein Bau ohne Adresse) gibt es keinen Käfer.
 */

type Art = 'fehler' | 'wunsch'
type Form = { art: 'pfeil' | 'schwarz'; x1: number; y1: number; x2: number; y2: number }

export interface Meldekontext {
  /** Der geöffnete Reiter, lesbar („Prüfung"). */
  ansicht: string
  /** Zustand der Lizenz (test, aktiv …). */
  lizenz: string
  ebm: string
}

const KONTAKT = 'ziffernlotse.meldung.kontakt'
const MAX_BILD_ZEICHEN = 2_900_000
const MAX_BREITE = 1600

const SYMBOL_KAEFER = 'M9 7.5V7a3 3 0 0 1 6 0v.5M7 10a5 5 0 0 1 10 0v4a5 5 0 0 1-10 0zM12 10v9M3 13h4M17 13h4M4 19l3-2M20 19l-3-2M4 7l3 2M20 7l-3 2'
const SYMBOL_PFEIL = 'M5 19L19 5M19 5h-8M19 5v8'
const SYMBOL_SCHWARZ = 'M4 7h16v10H4z'

function zeichen(pfad: string, gefuellt = false): SVGElement {
  const NS = 'http://www.w3.org/2000/svg'
  const bild = document.createElementNS(NS, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '20', height: '20', fill: gefuellt ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) bild.setAttribute(k, v)
  const p = document.createElementNS(NS, 'path')
  p.setAttribute('d', pfad)
  bild.append(p)
  return bild
}

const naechstesBild = () => new Promise<void>((fertig) => requestAnimationFrame(() => requestAnimationFrame(() => fertig())))

function lies(schluessel: string): string {
  try {
    return localStorage.getItem(schluessel) ?? ''
  } catch {
    return ''
  }
}
function merke(schluessel: string, wert: string): void {
  try {
    if (wert) localStorage.setItem(schluessel, wert)
    else localStorage.removeItem(schluessel)
  } catch {
    /* Dann eben beim nächsten Mal neu eintippen. */
  }
}

/** Zeichnet einen Pfeil von (x1|y1) nach (x2|y2) — Spitze am Ziel. */
function pfeil(c: CanvasRenderingContext2D, f: Form, staerke: number): void {
  const winkel = Math.atan2(f.y2 - f.y1, f.x2 - f.x1)
  const spitze = staerke * 4.2
  c.save()
  c.strokeStyle = '#e11d48'
  c.fillStyle = '#e11d48'
  c.lineWidth = staerke
  c.lineCap = 'round'
  // Ein heller Rand, damit der Pfeil auf jedem Grund zu sehen ist.
  c.shadowColor = 'rgba(255,255,255,0.9)'
  c.shadowBlur = staerke
  c.beginPath()
  c.moveTo(f.x1, f.y1)
  c.lineTo(f.x2 - Math.cos(winkel) * spitze * 0.8, f.y2 - Math.sin(winkel) * spitze * 0.8)
  c.stroke()
  c.beginPath()
  c.moveTo(f.x2, f.y2)
  c.lineTo(f.x2 - spitze * Math.cos(winkel - 0.45), f.y2 - spitze * Math.sin(winkel - 0.45))
  c.lineTo(f.x2 - spitze * Math.cos(winkel + 0.45), f.y2 - spitze * Math.sin(winkel + 0.45))
  c.closePath()
  c.fill()
  c.restore()
}

/** Die Zeichenfläche: Bild, darauf Pfeile und schwarze Flächen. */
function zeichenflaeche(quelle: HTMLImageElement, geaendert: () => void) {
  const breite = Math.min(MAX_BREITE, quelle.naturalWidth)
  const hoehe = Math.round((quelle.naturalHeight * breite) / quelle.naturalWidth)
  const flaeche = h('canvas', { class: 'malflaeche', width: breite, height: hoehe, 'aria-label': 'Bildschirmfoto — hier Pfeile setzen oder Stellen schwärzen' })
  const c = flaeche.getContext('2d')!
  const formen: Form[] = []
  let werkzeug: Form['art'] = 'pfeil'
  let laufend: Form | null = null
  const staerke = Math.max(4, Math.round(breite / 260))

  const male = () => {
    c.drawImage(quelle, 0, 0, breite, hoehe)
    for (const f of laufend ? [...formen, laufend] : formen) {
      if (f.art === 'schwarz') {
        c.fillStyle = '#000'
        c.fillRect(Math.min(f.x1, f.x2), Math.min(f.y1, f.y2), Math.abs(f.x2 - f.x1), Math.abs(f.y2 - f.y1))
      } else pfeil(c, f, staerke)
    }
  }
  const punkt = (e: PointerEvent) => {
    const r = flaeche.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * breite, y: ((e.clientY - r.top) / r.height) * hoehe }
  }
  flaeche.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    try {
      flaeche.setPointerCapture(e.pointerId)
    } catch {
      /* Ohne Festhalten geht es auch — nur nicht über den Rand hinaus. */
    }
    const p = punkt(e)
    laufend = { art: werkzeug, x1: p.x, y1: p.y, x2: p.x, y2: p.y }
  })
  flaeche.addEventListener('pointermove', (e) => {
    if (!laufend) return
    const p = punkt(e)
    laufend.x2 = p.x
    laufend.y2 = p.y
    male()
  })
  const ende = () => {
    if (!laufend) return
    // Ein Antippen ohne Ziehen setzt nichts.
    if (Math.hypot(laufend.x2 - laufend.x1, laufend.y2 - laufend.y1) > staerke * 2) formen.push(laufend)
    laufend = null
    male()
    geaendert()
  }
  flaeche.addEventListener('pointerup', ende)
  flaeche.addEventListener('pointercancel', ende)
  male()

  return {
    flaeche,
    waehle: (art: Form['art']) => {
      werkzeug = art
    },
    werkzeug: () => werkzeug,
    anzahl: () => formen.length,
    zurueck: () => {
      formen.pop()
      male()
      geaendert()
    },
    leeren: () => {
      formen.length = 0
      male()
      geaendert()
    },
    /** Das fertige Bild als JPEG — wird es zu groß, mit weniger Qualität. */
    alsJpeg: (): string | null => {
      for (const qualitaet of [0.85, 0.7, 0.55]) {
        const daten = flaeche.toDataURL('image/jpeg', qualitaet)
        if (daten.length <= MAX_BILD_ZEICHEN) return daten
      }
      return null
    },
  }
}

/** Das Fenster zum Melden. `bild`: die Aufnahme als Daten-Adresse, oder `null`, wenn keine gelang. */
function meldefenster(bild: string | null, kontext: Meldekontext): HTMLDialogElement {
  let art: Art = 'fehler'
  let mitBild = bild !== null
  let sendet = false

  const fehlerzeile = h('p', { class: 'fehler', role: 'alert', hidden: true })
  const zeigeFehler = (text: string) => {
    fehlerzeile.textContent = text
    fehlerzeile.hidden = !text
  }

  const artknopf = (wert: Art, titel: string, unter: string) =>
    h(
      'button',
      {
        type: 'button',
        class: 'artwahl',
        'aria-pressed': String(art === wert),
        click: (e) => {
          art = wert
          for (const k of fenster.querySelectorAll('.artwahl')) k.setAttribute('aria-pressed', String(k === e.currentTarget))
          beschreibung.placeholder = art === 'fehler' ? 'Was ist passiert, und was hätten Sie erwartet? Wenn möglich: Welche Ziffer oder Regel betrifft es?' : 'Was wünschen Sie sich, und wobei würde es Ihnen helfen?'
          titel_.textContent = art === 'fehler' ? 'Fehler melden' : 'Wunsch äußern'
        },
      },
      h('b', {}, titel),
      h('small', {}, unter)
    )

  const titel_ = h('h2', { id: 'meldung-titel' }, 'Fehler melden')
  const beschreibung = h('textarea', {
    id: 'meldung-text',
    rows: 4,
    maxlength: 4000,
    placeholder: 'Was ist passiert, und was hätten Sie erwartet? Wenn möglich: Welche Ziffer oder Regel betrifft es?',
    'aria-label': 'Beschreibung',
    input: () => zeigeFehler(''),
  })
  const kontakt = h('input', { type: 'email', id: 'meldung-kontakt', value: lies(KONTAKT), placeholder: 'name@praxis.de', autocomplete: 'email', maxlength: 200 })

  // ── Bild ──
  const bildteil = h('div', { class: 'bildteil' })
  let flaeche: ReturnType<typeof zeichenflaeche> | null = null
  if (bild) {
    const quelle = new Image()
    quelle.addEventListener('load', () => {
      flaeche = zeichenflaeche(quelle, () => {
        rueck.disabled = !flaeche || flaeche.anzahl() === 0
        leer.disabled = rueck.disabled
      })
      bildteil.querySelector('.malrahmen')?.append(flaeche.flaeche)
    })
    quelle.src = bild

    const werkzeugknopf = (wert: Form['art'], titel: string, pfad: string, gefuellt: boolean) =>
      h(
        'button',
        {
          type: 'button',
          class: 'knopf werkzeug',
          'aria-pressed': String(wert === 'pfeil'),
          click: (e) => {
            flaeche?.waehle(wert)
            for (const k of bildteil.querySelectorAll('.werkzeug')) k.setAttribute('aria-pressed', String(k === e.currentTarget))
          },
        },
        zeichen(pfad, gefuellt),
        titel
      )
    const rueck = h('button', { type: 'button', class: 'knopf', disabled: true, click: () => flaeche?.zurueck() }, 'Rückgängig')
    const leer = h('button', { type: 'button', class: 'knopf', disabled: true, click: () => flaeche?.leeren() }, 'Alles entfernen')
    const schalter = h('input', {
      type: 'checkbox',
      checked: true,
      change: (e) => {
        mitBild = (e.target as HTMLInputElement).checked
        bildteil.classList.toggle('aus', !mitBild)
      },
    })
    bildteil.append(
      h('label', { class: 'schalter' }, schalter, h('span', {}, h('b', {}, 'Bildschirmfoto mitsenden'), h('small', {}, 'Ein Bild dieses Programmfensters, so wie es eben aussah.'))),
      h(
        'div',
        { class: 'datenschutz' },
        h('strong', {}, 'Bitte prüfen Sie das Bild auf Patientendaten.'),
        ' Namen, Patientennummern und Geburtstage hat das Programm grau abgedeckt. Steht noch etwas darauf, das eine Person erkennen lässt, schwärzen Sie es bitte — oder senden Sie ohne Bild.'
      ),
      h('div', { class: 'werkzeuge', role: 'toolbar', 'aria-label': 'Werkzeuge' }, werkzeugknopf('pfeil', 'Pfeil', SYMBOL_PFEIL, false), werkzeugknopf('schwarz', 'Schwärzen', SYMBOL_SCHWARZ, true), h('span', { class: 'abstand' }), rueck, leer),
      h('div', { class: 'malrahmen' }),
      h('p', { class: 'fuss' }, 'Ziehen Sie mit Maus oder Finger: ein Pfeil zeigt auf die Stelle, „Schwärzen" deckt eine Fläche ab.')
    )
  } else {
    bildteil.append(h('p', { class: 'fuss' }, 'Ein Bildschirmfoto ließ sich nicht aufnehmen — die Meldung geht ohne Bild.'))
  }

  const senden = h('button', { type: 'submit', class: 'knopf haupt' }, 'Senden')
  const abbrechen = h('button', { type: 'button', class: 'knopf', click: () => fenster.close() }, 'Abbrechen')

  const formular = h(
    'form',
    {
      method: 'dialog',
      submit: (e) => {
        e.preventDefault()
        void schicke()
      },
    },
    h('header', {}, h('div', {}, titel_, h('p', {}, 'Ihre Meldung geht an das Team von Ziffernlotse. Danke, dass Sie helfen, das Programm besser zu machen.')), h('button', { type: 'button', class: 'knopf', 'aria-label': 'Schließen', click: () => fenster.close() }, '✕')),
    h(
      'div',
      { class: 'inhalt' },
      h('div', { class: 'artwahlen', role: 'group', 'aria-label': 'Art der Meldung' }, artknopf('fehler', 'Fehler', 'Etwas stimmt nicht oder geht nicht'), artknopf('wunsch', 'Wunsch', 'Eine Idee oder etwas, das fehlt')),
      h('label', { class: 'feld', for: 'meldung-text' }, 'Beschreibung'),
      beschreibung,
      h('div', { class: 'warnung' }, 'Bitte keine Namen, Geburtsdaten oder Versichertennummern in den Text schreiben.'),
      bildteil,
      h('label', { class: 'feld', for: 'meldung-kontakt' }, 'E-Mail für Rückfragen ', h('small', {}, '(freiwillig)')),
      kontakt,
      fehlerzeile
    ),
    h('footer', {}, h('span', { class: 'ort' }, `Version und Reiter („${kontext.ansicht}") werden mitgeschickt.`), abbrechen, senden)
  )

  const fenster = h(
    'dialog',
    {
      class: 'meldung',
      'aria-labelledby': 'meldung-titel',
      close: () => fenster.remove(),
      // Ein versehentlicher Klick neben das Fenster soll eine halb geschriebene Meldung nicht verwerfen.
      cancel: (e) => {
        if (sendet || (beschreibung.value.trim() && !window.confirm('Die Meldung verwerfen?'))) e.preventDefault()
      },
    },
    formular
  )

  async function schicke(): Promise<void> {
    if (sendet) return
    const text = beschreibung.value.trim()
    if (text.length < 3) {
      zeigeFehler(art === 'fehler' ? 'Bitte kurz beschreiben, was nicht stimmt.' : 'Bitte kurz beschreiben, was Sie sich wünschen.')
      beschreibung.focus()
      return
    }
    const adresse = kontakt.value.trim()
    if (adresse && !/^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(adresse)) {
      zeigeFehler('Die E-Mail-Adresse sieht nicht richtig aus.')
      kontakt.focus()
      return
    }
    const jpeg = mitBild && flaeche ? flaeche.alsJpeg() : null
    if (mitBild && flaeche && !jpeg) {
      zeigeFehler('Das Bild ist zu groß. Bitte ohne Bild senden.')
      return
    }
    sendet = true
    senden.disabled = true
    senden.textContent = 'Wird gesendet …'
    zeigeFehler('')
    try {
      const antwort = await window.ziffernlotse!.meldung.sende({
        art,
        text,
        bild: jpeg,
        kontakt: adresse,
        umgebung: { ansicht: kontext.ansicht, lizenz: kontext.lizenz, ebm: kontext.ebm, fenster: `${window.innerWidth}×${window.innerHeight}` },
      })
      if (!antwort.ok) throw new Error(antwort.meldung ?? 'Die Meldung ließ sich nicht senden.')
      merke(KONTAKT, adresse)
      formular.replaceChildren(
        h(
          'div',
          { class: 'danke' },
          zeichen('M5 12.5l4.5 4.5L19 7.5'),
          h('h2', { id: 'meldung-titel' }, 'Danke — angekommen.'),
          h('p', {}, art === 'fehler' ? `Ihre Fehlermeldung hat die Nummer ${antwort.nr}. Wir sehen sie uns an${adresse ? ' und melden uns bei Rückfragen per E-Mail' : ''}.` : `Ihr Wunsch hat die Nummer ${antwort.nr}. Wir lesen jeden Wunsch.`),
          h('button', { type: 'button', class: 'knopf haupt', click: () => fenster.close() }, 'Schließen')
        )
      )
    } catch (fehler) {
      zeigeFehler(fehler instanceof Error ? fehler.message : 'Die Meldung ließ sich nicht senden.')
      senden.disabled = false
      senden.textContent = 'Noch einmal senden'
    } finally {
      sendet = false
    }
  }

  return fenster
}

/** Setzt den Käfer unten rechts ins Fenster — außerhalb dessen, was `zeichne` neu baut. */
export function richteMeldungEin(kontext: () => Meldekontext): void {
  const bruecke = window.ziffernlotse?.meldung
  if (!bruecke) return
  void bruecke.verfuegbar().then((ja) => {
    if (!ja || document.querySelector('.kaefer')) return
    let oeffnet = false
    const knopf = h(
      'button',
      {
        type: 'button',
        class: 'kaefer',
        title: 'Fehler melden oder Wunsch äußern',
        'aria-label': 'Fehler melden oder Wunsch äußern',
        click: async () => {
          if (oeffnet || document.querySelector('dialog.meldung')) return
          oeffnet = true
          // Für die Aufnahme: Personen unkenntlich, Käfer weg — dann ein Bild dieses Fensters.
          document.body.classList.add('fuer-foto')
          let bild: string | null = null
          try {
            await naechstesBild()
            const antwort = await bruecke.bildschirmfoto()
            bild = antwort.ok ? antwort.bild : null
          } catch {
            bild = null
          } finally {
            document.body.classList.remove('fuer-foto')
            oeffnet = false
          }
          const fenster = meldefenster(bild, kontext())
          document.body.append(fenster)
          fenster.showModal()
          fenster.querySelector<HTMLTextAreaElement>('#meldung-text')?.focus()
        },
      },
      zeichen(SYMBOL_KAEFER)
    )
    document.body.append(knopf)
  })
}
