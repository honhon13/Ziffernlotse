/**
 * Die Tarife — Basis und Pro — an EINER Stelle.
 *
 * Website, AGB, Programm und das Werkzeug zum Ausstellen lesen von hier. Ein
 * Tarif ist nichts anderes als eine Lizenz mit bestimmten Zusätzen
 * (`MERKMALE` in `lizenzstand.ts`): Pro ist Basis mit dem Zusatz „ki". Darum
 * braucht der Lizenzschlüssel kein eigenes Feld für den Tarif, und Schlüssel,
 * die vor den Tarifen ausgestellt wurden, gelten unverändert weiter.
 *
 * Preise sind Nettopreise je Praxis und Monat; das Produkt richtet sich an
 * Praxen, nicht an Verbraucher. Abgerechnet wird JÄHRLICH im Voraus
 * (`preisJahr`): Eine Lizenz gilt ein Jahr, ein Schlüssel je Jahr. So muss
 * die Praxis nur einmal im Jahr einen neuen Schlüssel eintragen, und das
 * Programm braucht für die Lizenz weiterhin keine Verbindung.
 */

import type { Merkmal } from './lizenzstand'

export type TarifId = 'basis' | 'pro'

export interface Tarif {
  id: TarifId
  name: string
  /** Euro je Praxis und Monat, netto. */
  preisMonat: number
  /** Zusätze, die eine Lizenz dieses Tarifs enthält. */
  merkmale: readonly Merkmal[]
  /** Ein Satz, für wen der Tarif gedacht ist. */
  fuer: string
  leistungen: readonly string[]
}

const GEMEINSAM = [
  'Prüfung der Probeabrechnung (.CON) mit allen Regeln',
  'CON-Pakete in Versionen: hochladen, aktivieren und vergleichen',
  'Vorhaltepauschale: die zehn Kriterien je Quartal (KV Westfalen-Lippe)',
  'Prüfzeiten GKV: Tages- und Quartalsprofil je Arzt',
  'Zifferneingabe mit Tagesprofil aus den CON-Dateien',
  'Fällig-Liste: was bei welchem Patienten beim nächsten Besuch ansteht',
  'Bilanz: was die Hinweise im Quartal gebracht haben, in Euro',
  'Alle Updates — neue EBM-Fassungen und neue Regeln',
  'Arbeitet ohne Verbindung: Abrechnungsdaten bleiben auf dem Rechner',
] as const

export const TARIFE: readonly Tarif[] = [
  {
    id: 'basis',
    name: 'Basis',
    preisMonat: 50,
    merkmale: [],
    fuer: 'Die Prüfung der Probeabrechnung — vollständig auf dem Rechner der Praxis.',
    leistungen: GEMEINSAM,
  },
  {
    id: 'pro',
    name: 'Pro',
    preisMonat: 80,
    merkmale: ['ki'],
    fuer: 'Alles aus Basis, dazu die KI-Frage für Fälle, bei denen die passende Ziffer nicht auf der Hand liegt.',
    leistungen: [
      'Alles aus Basis',
      'KI-Frage: einen Fall in eigenen Worten beschreiben, Ziffernvorschläge mit Fundstelle im EBM erhalten',
      'Auf Wunsch eine gründlichere Antwort für knifflige Fälle',
      'Nur der getippte Text geht hinaus, nur auf Knopfdruck — nie die Probeabrechnung',
    ],
  },
]

/** Abrechnungszeitraum in Monaten — ein Jahr. */
export const ABRECHNUNG_MONATE = 12

/** Euro je Jahr, netto — so viel wird je Abrechnung fällig. */
export const preisJahr = (t: Tarif): number => t.preisMonat * ABRECHNUNG_MONATE

export const tarif = (id: TarifId): Tarif => TARIFE.find((t) => t.id === id)!

/** Welcher Tarif zu den Zusätzen einer Lizenz gehört: Pro, sobald die KI enthalten ist. */
export function tarifVon(merkmale: readonly string[]): Tarif {
  return merkmale.includes('ki') ? tarif('pro') : tarif('basis')
}

/** „50 €" — ohne Nachkommastellen, wenn es keine gibt. */
export function preistext(euro: number): string {
  return `${euro.toLocaleString('de-DE', { minimumFractionDigits: Number.isInteger(euro) ? 0 : 2, maximumFractionDigits: 2 })} €`
}
