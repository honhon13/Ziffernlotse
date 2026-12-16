/**
 * Die Lizenz — es gibt seit Dezember 2026 nur noch EINE, die alles enthält.
 *
 * Website, AGB, Programm und das Werkzeug zum Ausstellen lesen von hier. Was
 * eine Lizenz freischaltet, steht als Zusätze im Schlüssel (`MERKMALE` in
 * `lizenzstand.ts`); die eine Lizenz enthält alle Zusätze. Darum braucht der
 * Lizenzschlüssel kein eigenes Feld für den Tarif, und Schlüssel, die vorher
 * ausgestellt wurden, gelten unverändert weiter.
 *
 * Früher gab es Basis (50 €) und Pro (80 €, mit KI-Frage). In der Datenbank
 * des Adminbereichs stehen an alten Lizenzen und Zahlungen noch die Kennungen
 * `basis` und `pro`; `tarifName` macht daraus einen lesbaren Namen. Neue
 * Lizenzen tragen `lizenz`.
 *
 * Preise sind Nettopreise je Ärztin oder Arzt (ein Login, eine Lizenz) und Monat; das Produkt richtet sich an
 * Praxen, nicht an Verbraucher. Abgerechnet wird JÄHRLICH im Voraus
 * (`preisJahr`): Eine Lizenz gilt ein Jahr, ein Schlüssel je Jahr.
 */

import type { Merkmal } from './lizenzstand'

export type TarifId = 'lizenz'

export interface Tarif {
  id: TarifId
  name: string
  /** Euro je Ärztin oder Arzt (Login) und Monat, netto. */
  preisMonat: number
  /** Zusätze, die die Lizenz enthält. */
  merkmale: readonly Merkmal[]
  /** Ein Satz, für wen die Lizenz gedacht ist. */
  fuer: string
  leistungen: readonly string[]
}

export const LIZENZ: Tarif = {
  id: 'lizenz',
  name: 'Ziffernlotse',
  preisMonat: 99,
  merkmale: ['ki'],
  fuer: 'Eine Lizenz mit allem je Ärztin oder Arzt — jedes Login mit eigenen, getrennten Daten, ohne Zusatzpakete.',
  leistungen: [
    'Prüfung der Probeabrechnung (.CON) mit allen Regeln',
    'CON-Pakete in Versionen: hochladen, aktivieren und vergleichen',
    'Vorhaltepauschale: die zehn Kriterien je Quartal (KV Westfalen-Lippe)',
    'Prüfzeiten GKV: Tages- und Quartalsprofil je Arzt',
    'Zifferneingabe mit Tagesprofil aus den CON-Dateien',
    'Fällig-Liste: was bei welchem Patienten beim nächsten Besuch ansteht',
    'Bilanz: was die Hinweise im Quartal gebracht haben, in Euro',
    'KI-Lotse in der Zifferneingabe: erklärt Vorschläge und beantwortet Fragen — läuft auf dem Rechner, ohne Cloud',
    'Alle Updates — neue EBM-Fassungen und neue Regeln',
    'Arbeitet ohne Verbindung: Abrechnungsdaten bleiben auf dem Rechner',
  ],
}

/** Alle Tarife, die man heute kaufen kann — genau einer. */
export const TARIFE: readonly Tarif[] = [LIZENZ]

/** Abrechnungszeitraum in Monaten — ein Jahr. */
export const ABRECHNUNG_MONATE = 12

/** Euro je Jahr, netto — so viel wird je Abrechnung fällig. */
export const preisJahr = (t: Tarif = LIZENZ): number => t.preisMonat * ABRECHNUNG_MONATE

/**
 * Der Tarif zu einer gespeicherten Kennung. Es gibt nur noch die eine Lizenz;
 * alte Kennungen (`basis`, `pro`) ergeben ebenfalls sie.
 */
export const tarif = (_id?: string | null): Tarif => LIZENZ

/**
 * Die Merkmale im Schlüssel einer gespeicherten Lizenz: die des Tarifs, bei einer
 * Testlizenz (Quelle `test`) dazu `test` — dann endet sie ohne Kulanzfrist.
 */
export const merkmaleVon = (l: { tarif: string; quelle: string }): Merkmal[] => [...tarif(l.tarif).merkmale, ...(l.quelle === 'test' ? (['test'] as const) : [])]

/** Welcher Tarif zu den Zusätzen einer Lizenz gehört — immer die eine Lizenz. */
export function tarifVon(_merkmale: readonly string[]): Tarif {
  return LIZENZ
}

/** Kennung, wie sie an Lizenzen und Zahlungen gespeichert wird — auch die alten. */
export type GespeicherterTarif = TarifId | 'basis' | 'pro'

/** Kennungen aus der Zeit vor der Umstellung, wie sie in der Datenbank stehen. */
export const ALTE_TARIFE: Readonly<Record<string, { name: string; preisMonat: number }>> = {
  basis: { name: 'Basis (bis 12/2026)', preisMonat: 50 },
  pro: { name: 'Pro (bis 12/2026)', preisMonat: 80 },
}

/** Lesbarer Name zu einer gespeicherten Kennung, auch für alte Lizenzen. */
export const tarifName = (id: string | null | undefined): string => (id && ALTE_TARIFE[id] ? ALTE_TARIFE[id].name : LIZENZ.name)

/** Monatspreis (netto, Euro) zu einer gespeicherten Kennung: alte Abos laufen zu ihrem alten Preis weiter. */
export const preisMonatVon = (id: string | null | undefined): number => (id && ALTE_TARIFE[id] ? ALTE_TARIFE[id].preisMonat : LIZENZ.preisMonat)

/** „99 €" — ohne Nachkommastellen, wenn es keine gibt. */
export function preistext(euro: number): string {
  return `${euro.toLocaleString('de-DE', { minimumFractionDigits: Number.isInteger(euro) ? 0 : 2, maximumFractionDigits: 2 })} €`
}
