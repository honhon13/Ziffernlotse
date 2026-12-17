import { reiter, sichtbareReiter, type Programmeinstellungen, type Reiterkennung } from '../../kern/kvabrechnung/programmoberflaeche'
import { PRODUKTNAME, PRODUKTZEILE } from '../../kern/produkt/marke'
import { h } from './dom'
import { lizenzpraxis, lizenzzeile } from './lizenz'

/**
 * Die Seitenleiste: oben die Reiter in der eingestellten Reihenfolge, unten die
 * Einstellungen. Welche Reiter es gibt, steht in `programmoberflaeche.ts`; hier
 * kommt nur ihr Symbol dazu.
 */

/** Linienzeichnungen auf 24 × 24 — ein Pfad je Symbol. */
const SYMBOLE: Record<Reiterkennung | 'einstellungen' | 'schmaler' | 'breiter' | 'sperren', string> = {
  dateiupload: 'M12 16V4M7 9l5-5 5 5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  pruefung: 'M8 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1M9 3h6v4H9zM9 14l2 2 4-4',
  faellig: 'M8 3v4M16 3v4M4 9h16M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 15l2 2 4-4',
  vorhaltepauschale: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  pruefzeiten: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',
  ziffern: 'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16',
  bilanz: 'M17 7.5A6 6 0 1 0 17 16.5M4 10.5h9M4 13.5h9',
  regelwerk: 'M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2zM5 20a2 2 0 0 0 2 2h12v-4M9 8h6M9 12h4',
  einstellungen: 'M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  schmaler: 'M14 7l-5 5 5 5',
  breiter: 'M10 7l5 5-5 5',
  sperren: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM12 15v2',
}

export function symbol(name: keyof typeof SYMBOLE): SVGElement {
  const NS = 'http://www.w3.org/2000/svg'
  const bild = document.createElementNS(NS, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '20', height: '20', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) bild.setAttribute(k, v)
  const pfad = document.createElementNS(NS, 'path')
  pfad.setAttribute('d', SYMBOLE[name])
  bild.append(pfad)
  return bild
}

export type Ansicht = Reiterkennung | 'einstellungen'

export function seitenleiste({
  einstellungen,
  aktiv,
  version,
  wechsle,
  schalteBreite,
  sperren,
}: {
  einstellungen: Programmeinstellungen
  aktiv: Ansicht
  version: string
  wechsle: (ansicht: Ansicht) => void
  schalteBreite: () => void
  /** Mit Kundenkonto: zurück zur Willkommensmaske (das Passwort öffnet wieder). `null` ohne Konto. */
  sperren: (() => void) | null
}): HTMLElement {
  const eintrag = (id: Ansicht, titel: string, hinweis: string) =>
    h(
      'button',
      {
        class: 'reiter',
        // Die Tour nach einem Update findet den Reiter hierüber (neuerungen.ts).
        'data-reiter': id,
        // Schmal zeigt die Leiste nur Symbole — dann sagt der Tooltip, was es ist.
        title: einstellungen.schmal ? titel : hinweis,
        'aria-current': aktiv === id ? 'page' : undefined,
        click: () => wechsle(id),
      },
      symbol(id),
      h('span', { class: 'name' }, titel)
    )

  return h(
    'aside',
    { class: 'seitenleiste' },
    h('div', { class: 'leistenkopf', id: 'leistenkopf' }, h('img', { src: 'icon-hell.png', alt: '' }), h('div', { class: 'name' }, h('b', {}, PRODUKTNAME), h('span', {}, einstellungen.praxisname || lizenzpraxis() || PRODUKTZEILE))),
    h('nav', { 'aria-label': 'Reiter' }, ...sichtbareReiter(einstellungen).map((id) => eintrag(id, reiter(id).titel, reiter(id).hinweis))),
    h(
      'div',
      { class: 'unten' },
      lizenzzeile(einstellungen.schmal, () => wechsle('einstellungen')),
      eintrag('einstellungen', 'Einstellungen', 'Praxis, Lizenz, Reiter, Darstellung, Updates, Daten'),
      sperren
        ? h('button', { id: 'leiste-abmelden', class: 'reiter leise', title: 'Sperren — das Programm zeigt die Willkommensmaske; mit dem Passwort geht es weiter. Sie bleiben angemeldet.', 'aria-label': 'Sperren', click: sperren }, symbol('sperren'), h('span', { class: 'name' }, 'Sperren'))
        : null,
      h('button', { class: 'reiter leise', title: einstellungen.schmal ? 'Seitenleiste verbreitern' : 'Seitenleiste auf Symbole verkleinern', 'aria-label': einstellungen.schmal ? 'Seitenleiste verbreitern' : 'Seitenleiste verkleinern', click: schalteBreite }, symbol(einstellungen.schmal ? 'breiter' : 'schmaler'), h('span', { class: 'name' }, 'Einklappen')),
      h('p', { class: 'fassung' }, einstellungen.schmal ? version : `Version ${version}`)
    )
  )
}
