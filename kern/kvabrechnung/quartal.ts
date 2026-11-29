import type { Quartal } from './typen'

/**
 * Quartalsrechnung. Ein Quartal ist `JJJJ-Q` und damit als Text sortierbar —
 * `'2026-4' < '2027-1'` stimmt ohne Umrechnung.
 */

const FORM = /^(\d{4})-([1-4])$/

export function istQuartal(wert: unknown): wert is Quartal {
  return typeof wert === 'string' && FORM.test(wert)
}

/** `QJJJJ` aus der KVDT-Datei (Feld 4101/9204) → `JJJJ-Q`. */
export function quartalAusKvdt(wert: string): Quartal | null {
  const treffer = /^([1-4])(\d{4})$/.exec(wert.trim())
  return treffer ? `${treffer[2]}-${treffer[1]}` : null
}

/** Das Quartal eines Leistungstags `JJJJ-MM-TT`. */
export function quartalVonDatum(datum: string): Quartal | null {
  const treffer = /^(\d{4})-(\d{2})-\d{2}$/.exec(datum)
  if (!treffer) return null
  const monat = Number(treffer[2])
  if (monat < 1 || monat > 12) return null
  return `${treffer[1]}-${Math.ceil(monat / 3)}`
}

function zerlege(quartal: Quartal): { jahr: number; q: number } {
  const treffer = FORM.exec(quartal)
  if (!treffer) throw new Error(`Kein Quartal: ${quartal}`)
  return { jahr: Number(treffer[1]), q: Number(treffer[2]) }
}

/** Verschiebt um `schritte` Quartale; negativ geht zurück. */
export function verschiebeQuartal(quartal: Quartal, schritte: number): Quartal {
  const { jahr, q } = zerlege(quartal)
  const laufend = jahr * 4 + (q - 1) + schritte
  return `${Math.floor(laufend / 4)}-${(laufend % 4) + 1}`
}

export function jahrVon(quartal: Quartal): number {
  return zerlege(quartal).jahr
}

/** Erster Tag des Quartals als `JJJJ-MM-TT`. */
export function quartalsbeginn(quartal: Quartal): string {
  const { jahr, q } = zerlege(quartal)
  return `${jahr}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`
}

/** `4/2026` — die Schreibweise der Praxis und von InterARZT. */
export function quartalAlsText(quartal: Quartal): string {
  const { jahr, q } = zerlege(quartal)
  return `${q}/${jahr}`
}

/**
 * Vollendete Lebensjahre am Stichtag. Beide als `JJJJ-MM-TT`.
 *
 * Als Textvergleich und ohne `Date`: Ein `Date` rechnet in der Zeitzone des
 * Rechners, und ein Geburtstag am 1. Januar läge für jemanden westlich von
 * Greenwich am 31. Dezember.
 */
export function alterAm(geburtsdatum: string, stichtag: string): number {
  const jahre = Number(stichtag.slice(0, 4)) - Number(geburtsdatum.slice(0, 4))
  return stichtag.slice(5) < geburtsdatum.slice(5) ? jahre - 1 : jahre
}

/**
 * Ab wann ein Hinweis dieses Quartals gelöscht wird: vier Quartale nach dem
 * Ende des Abrechnungsquartals, also mit Beginn des fünften Quartals danach.
 * Für `2026-4` ist das der 1. Januar 2028.
 */
export function loeschtermin(quartal: Quartal): Date {
  return new Date(`${quartalsbeginn(verschiebeQuartal(quartal, 5))}T00:00:00.000Z`)
}
