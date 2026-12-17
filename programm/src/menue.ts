import { h } from './dom'

/**
 * Aufklappbare Menüs der Werkzeugleisten (Zeitraum, Exportieren) — in der Prüfung und in der Fällig-Liste dieselben.
 * Es ist höchstens eines offen; der Zustand übersteht das Neuzeichnen.
 */
let offenesMenue: string | null = null

/** Ein aufklappbares Menü der Werkzeugleiste (Zeitraum, Exportieren). */
export function menue(id: string, titel: string, klasse: string, ...inhalt: HTMLElement[]): HTMLElement {
  const klappe = h(
    'details',
    {
      class: `menue ${klasse}`.trim(),
      id: `menue-${id}`,
      open: offenesMenue === id,
      toggle: () => {
        if (klappe.open) offenesMenue = id
        else if (offenesMenue === id) offenesMenue = null
      },
    },
    h('summary', { class: 'knopf' }, titel, h('span', { class: 'pfeil', 'aria-hidden': 'true' }, '▾')),
    h('div', { class: 'menueinhalt' }, ...inhalt)
  )
  return klappe
}

export function schliesseMenues(): void {
  offenesMenue = null
  for (const m of document.querySelectorAll<HTMLDetailsElement>('details.menue[open]')) m.open = false
}
// Ein Klick daneben schließt ein offenes Menü — wie bei einem Menü üblich.
document.addEventListener('click', (e) => {
  if (offenesMenue && !(e.target as Element | null)?.closest?.('details.menue')) schliesseMenues()
})

/** Die Karte eines Reiters, solange keine Version aktiv ist: überall derselbe Aufbau, nur der eine Satz nennt, wozu der Reiter sie braucht. */
export function leerkarte(id: string, wozu: string, zumUpload: () => void, titel = 'Keine Version aktiv', fehlt = 'Noch ist keine aktiv.'): HTMLElement {
  return h('section', { class: 'karte', id }, h('h2', {}, titel), h('p', {}, `${wozu} ${fehlt}`), h('button', { class: 'knopf haupt oben', click: zumUpload }, 'Zum Dateiupload'))
}
