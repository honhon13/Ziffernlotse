import { ART_TITEL, zusammenfassung, type Neuerung, type Tourschritt } from '../../kern/produkt/neuerungen'
import { h } from './dom'
import type { Ansicht } from './seitenleiste'

/**
 * Nach einem Update: eine Karte mit dem, was neu ist (je Eintrag höchstens
 * zwei Sätze) — und, wenn neue Funktionen dabei sind, eine Tour, die nacheinander
 * zu ihnen springt, sie hervorhebt und kurz erklärt. Beides lässt sich jederzeit
 * überspringen (Knopf oder Esc).
 *
 * Karte und Tour hängen am `body`, nicht an `#wurzel`: Das Neuzeichnen der
 * Seite (`zeichne`) lässt sie stehen. Was gezeigt wird, steht in
 * `kern/produkt/neuerungen.ts`.
 */

export interface Neuerungsumfeld {
  ansicht: () => Ansicht
  geheZu: (ansicht: Ansicht) => void
  /** Karte oder Tour geschlossen — gleich wie (fertig, übersprungen, Esc). */
  fertig: () => void
}

let offen = false

export function zeigeNeuerungen(liste: readonly Neuerung[], u: Neuerungsumfeld): void {
  if (offen || liste.length === 0) return
  offen = true
  const z = zusammenfassung(liste)
  const schliesse = () => {
    offen = false
    u.fertig()
  }

  const fenster = h(
    'dialog',
    { class: 'neuerungen', 'aria-labelledby': 'neuerungen-titel' },
    h('div', { class: 'neu-marke', 'aria-hidden': 'true' }, 'Neu'),
    h('h2', { id: 'neuerungen-titel' }, z.titel),
    h(
      'ul',
      { class: 'neu-liste' },
      ...z.eintraege.map((n) => h('li', { 'data-art': n.art }, h('span', { class: `neu-art ${n.art}` }, ART_TITEL[n.art]), h('p', {}, n.kurz)))
    ),
    z.weitere ? h('p', { class: 'neu-weitere' }, z.weitere === 1 ? 'Dazu eine weitere Verbesserung.' : `Dazu ${z.weitere} weitere Verbesserungen.`) : null
  )
  const zu = (danach?: () => void) => {
    fenster.close()
    fenster.remove()
    if (danach) danach()
    else schliesse()
  }
  fenster.addEventListener('cancel', (e) => {
    e.preventDefault()
    zu()
  })
  fenster.append(
    h(
      'footer',
      {},
      z.tour.length
        ? h('button', { id: 'neuerungen-ueberspringen', class: 'knopf', click: () => zu() }, 'Überspringen')
        : null,
      z.tour.length
        ? h('button', { id: 'neuerungen-tour', class: 'knopf haupt', click: () => zu(() => starteTour(z.tour, u, schliesse)) }, 'Zeig mir, was neu ist')
        : h('button', { id: 'neuerungen-verstanden', class: 'knopf haupt', click: () => zu() }, 'Verstanden')
    )
  )
  document.body.append(fenster)
  fenster.showModal()
  ;(fenster.querySelector('.knopf.haupt') as HTMLButtonElement | null)?.focus()
}

/** Wo das Ziel eines Schritts im Fenster steht — oder `null`, dann steht die Erklärung in der Mitte. */
function findeZiel(s: Tourschritt): HTMLElement | null {
  const el = s.ziel.startsWith('reiter:') ? document.querySelector<HTMLElement>(`.seitenleiste [data-reiter="${s.ziel.slice(7)}"]`) : document.getElementById(s.ziel.slice(1))
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 ? el : null
}

function starteTour(schritte: readonly Tourschritt[], u: Neuerungsumfeld, schliesse: () => void): void {
  const vorher = u.ansicht()
  let nr = 0
  let ziel: HTMLElement | null = null
  let lauf = 0
  let zuletzt = ''

  const loch = h('div', { class: 'tour-loch', 'aria-hidden': 'true' })
  const zaehler = h('span', { class: 'tour-zaehler' })
  const titel = h('h3', { id: 'tour-titel' })
  const text = h('p', { id: 'tour-text' })
  const punkte = h('div', { class: 'tour-punkte', 'aria-hidden': 'true' }, ...schritte.map(() => h('span', {})))
  const zurueck = h('button', { id: 'tour-zurueck', class: 'knopf', click: () => gehe(nr - 1) }, 'Zurück')
  const weiter = h('button', { id: 'tour-weiter', class: 'knopf haupt', click: () => gehe(nr + 1) }, 'Weiter')
  const blase = h(
    'div',
    { class: 'tour-blase', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-titel', 'aria-describedby': 'tour-text' },
    h('div', { class: 'tour-kopf' }, zaehler, h('button', { id: 'tour-ueberspringen', class: 'tour-weg', click: () => ende() }, 'Tour überspringen')),
    titel,
    text,
    h('footer', {}, punkte, h('span', { class: 'knoepfe' }, zurueck, weiter))
  )
  // Die Ebene fängt jeden Klick ab: Während der Tour bleibt die Seite still.
  const ebene = h('div', { class: 'tour', id: 'tour' }, loch, blase)

  const taste = (e: KeyboardEvent) => {
    if (e.key === 'Escape') ende()
    else if (e.key === 'ArrowRight') gehe(nr + 1)
    else if (e.key === 'ArrowLeft' && nr > 0) gehe(nr - 1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  function ende(): void {
    cancelAnimationFrame(lauf)
    window.removeEventListener('keydown', taste, true)
    ebene.classList.add('weg')
    setTimeout(() => ebene.remove(), 220)
    if (u.ansicht() !== vorher) u.geheZu(vorher)
    schliesse()
  }

  /** Legt Loch und Blase über das Ziel; läuft jedes Bild, denn die Seite kann sich unter der Tour neu zeichnen. */
  function setze(): void {
    if (!ziel?.isConnected) ziel = findeZiel(schritte[nr])
    const breite = window.innerWidth
    const hoehe = window.innerHeight
    let lage: string
    if (ziel) {
      const r = ziel.getBoundingClientRect()
      const rand = 6
      const l = { x: r.left - rand, y: r.top - rand, b: r.width + 2 * rand, h: r.height + 2 * rand }
      const bb = blase.offsetWidth || 340
      const bh = blase.offsetHeight || 180
      let x: number
      let y: number
      if (l.x + l.b + 16 + bb <= breite - 12 && r.left < breite / 2) {
        // Rechts daneben (Seitenleiste, linke Spalte).
        x = l.x + l.b + 16
        y = l.y + l.h / 2 - bh / 2
        blase.dataset.pfeil = 'links'
      } else if (l.y + l.h + 16 + bh <= hoehe - 12) {
        x = l.x + l.b / 2 - bb / 2
        y = l.y + l.h + 16
        blase.dataset.pfeil = 'oben'
      } else {
        x = l.x + l.b / 2 - bb / 2
        y = l.y - 16 - bh
        blase.dataset.pfeil = 'unten'
      }
      x = Math.max(12, Math.min(x, breite - bb - 12))
      y = Math.max(12, Math.min(y, hoehe - bh - 12))
      lage = `${l.x}|${l.y}|${l.b}|${l.h}|${x}|${y}`
      if (lage !== zuletzt) {
        ebene.classList.remove('ohne-ziel')
        Object.assign(loch.style, { left: `${l.x}px`, top: `${l.y}px`, width: `${l.b}px`, height: `${l.h}px` })
        Object.assign(blase.style, { left: `${x}px`, top: `${y}px` })
      }
    } else {
      lage = 'mitte'
      if (lage !== zuletzt) {
        ebene.classList.add('ohne-ziel')
        delete blase.dataset.pfeil
        Object.assign(loch.style, { left: `${breite / 2}px`, top: `${hoehe / 2}px`, width: '0px', height: '0px' })
        Object.assign(blase.style, { left: `${Math.max(12, breite / 2 - (blase.offsetWidth || 340) / 2)}px`, top: `${Math.max(12, hoehe / 2 - (blase.offsetHeight || 180) / 2)}px` })
      }
    }
    zuletzt = lage
    lauf = requestAnimationFrame(setze)
  }

  function gehe(neu: number): void {
    if (neu >= schritte.length) return ende()
    if (neu < 0) return
    nr = neu
    const s = schritte[nr]
    if (s.ansicht && s.ansicht !== u.ansicht()) u.geheZu(s.ansicht as Ansicht)
    ziel = findeZiel(s)
    ziel?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    ebene.dataset.schritt = String(nr + 1)
    zaehler.textContent = `${nr + 1} von ${schritte.length}`
    titel.textContent = s.titel
    text.textContent = s.text
    punkte.querySelectorAll('span').forEach((p, i) => p.classList.toggle('an', i === nr))
    zurueck.hidden = nr === 0
    weiter.textContent = nr === schritte.length - 1 ? 'Fertig' : 'Weiter'
    // Kurz ausblenden und am neuen Ort wieder einblenden — wie ein Umblättern.
    blase.classList.remove('kommt')
    void blase.offsetWidth
    blase.classList.add('kommt')
    weiter.focus()
  }

  document.body.append(ebene)
  window.addEventListener('keydown', taste, true)
  gehe(0)
  lauf = requestAnimationFrame(setze)
}
