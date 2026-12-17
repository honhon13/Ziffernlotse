import { quartalAlsText } from '../../kern/kvabrechnung/quartal'
import type { Quartal } from '../../kern/kvabrechnung/typen'
import { h } from './dom'

/**
 * Eine Quartalswahl für alle Reiter mit Quartalsbezug (Vorhaltepauschale,
 * Prüfzeiten GKV, Bilanz): dieselben Knöpfe, und die Wahl gilt beim
 * Reiterwechsel weiter. Gemerkt wird nur, was die Praxis selbst gewählt hat —
 * ohne Wahl zeigt jeder Reiter das jüngste Quartal. Die Prüfung bleibt beim
 * geprüften Quartal, die Zifferneingabe folgt dem gewählten Tag.
 */

let gemerkt: Quartal | null = null

/** Das zuletzt gewählte Quartal — oder `null`, wenn es hier nicht zur Wahl steht (oder noch nichts gewählt ist). */
export function gemerktesQuartal(quartale?: readonly Quartal[]): Quartal | null {
  return gemerkt && (!quartale || quartale.includes(gemerkt)) ? gemerkt : null
}

export function merkeQuartal(quartal: Quartal): void {
  gemerkt = quartal
}

/** Nach einem Wechsel der Version oder des Kontos beginnt die Wahl wieder beim jüngsten Quartal. */
export function vergissQuartal(): void {
  gemerkt = null
}

/** Die Knopfreihe: ältestes Quartal links, das gewählte gedrückt. */
export function quartalsknoepfe(quartale: readonly Quartal[], gewaehlt: Quartal, waehle: (q: Quartal) => void, mehr: { id?: string; gesperrt?: boolean; zusatz?: (q: Quartal) => string } = {}): HTMLElement {
  return h(
    'div',
    { class: 'leiste vp-quartale', role: 'group', 'aria-label': 'Quartal', ...(mehr.id ? { id: mehr.id } : {}), 'data-wert': gewaehlt },
    ...[...quartale].sort().map((q) =>
      h(
        'button',
        {
          class: 'knopf',
          'data-quartal': q,
          'aria-pressed': q === gewaehlt ? 'true' : 'false',
          disabled: mehr.gesperrt === true,
          click: () => {
            merkeQuartal(q)
            waehle(q)
          },
        },
        `${quartalAlsText(q)}${mehr.zusatz?.(q) ?? ''}`
      )
    )
  )
}
