import { belegtKontakt, grundziffer } from './regeln'
import type { Fall, Hinweis } from './typen'

/**
 * An welchem Tag ist die Ziffer eines Hinweises zu korrigieren?
 *
 * ── Drei Fälle ──────────────────────────────────────────────────────────────
 *   Die Ziffer STEHT im Fall (entfernen, prüfen): die Tage, an denen sie
 *   abgerechnet ist — dort ist sie in InterARZT zu finden. „Abgerechnet am".
 *   Die Ziffer FEHLT, und der EBM legt ihren Tag fest (die Regel nennt ihn als
 *   `eintragstag`): etwa die 03221 am Tag des zweiten persönlichen Kontakts,
 *   ein Zuschlag zur 01732 an deren Tag. „Eintragen am".
 *   Die Ziffer FEHLT, und kein Tag ist eindeutig (eine Vorsorge, die noch
 *   aussteht, eine Impfung): Der Tag bleibt offen, genannt werden die Tage,
 *   die in Frage kommen — die Kontakttage oder, was die Regel angibt.
 *   „Eintragstag offen · in Frage". Lieber offen als ein falscher Tag.
 *
 * ── Bleibt auf dem Rechner ──────────────────────────────────────────────────
 * Ein Behandlungstag ist genauer als alles, was die Hinweise sonst tragen. Die
 * Tage werden deshalb nur angezeigt, wo die Datei gelesen wurde (Programm,
 * Prüflauf im Browser). An den Server gehen sie nicht — `Pruefstation.tsx`
 * nimmt sie vor dem Senden heraus, und `eingang.ts` nähme sie nicht an.
 */

export type Tagbezug = 'ziffer' | 'eintragen' | 'offen'

/** Die Versichertenpauschale steht als 03001–03005 im Fall, die Regeln nennen sie 03000. */
function passt(abgerechnet: string, gop: string): boolean {
  const g = grundziffer(abgerechnet)
  if (g === gop) return true
  return /^0[34]000$/.test(gop) && /^0[34]00[1-5]$/.test(g) && g.slice(0, 4) === gop.slice(0, 4)
}

export function leistungstage(fall: Fall, gop: string, treffer: { eintragstag?: string; moeglicheTage?: string[] } = {}): { tage: string[]; tagbezug: Tagbezug } | null {
  const der = [...new Set(fall.leistungen.filter((l) => passt(l.gop, gop)).map((l) => l.datum))].sort()
  if (der.length > 0) return { tage: der, tagbezug: 'ziffer' }
  if (treffer.eintragstag) return { tage: [treffer.eintragstag], tagbezug: 'eintragen' }
  const kontakte = [...new Set(fall.leistungen.filter((l) => belegtKontakt(l.gop)).map((l) => l.datum))].sort()
  const inFrage = treffer.moeglicheTage?.length ? [...treffer.moeglicheTage] : kontakte.length > 0 ? kontakte : [...new Set(fall.leistungen.map((l) => l.datum))].sort()
  return inFrage.length > 0 ? { tage: inFrage, tagbezug: 'offen' } : null
}

const kurz = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.`

/** „05.10." · „05.10., 02.11." · „05.10., 02.11. und 3 weitere" — leer, wenn der Hinweis keinen Tag hat (praxisweit). */
export function tagetext(hinweis: Pick<Hinweis, 'tage'>, hoechstens = 3): string {
  const tage = hinweis.tage ?? []
  if (tage.length === 0) return ''
  const gezeigt = tage.slice(0, hoechstens).map(kurz).join(', ')
  return tage.length > hoechstens ? `${gezeigt} und ${tage.length - hoechstens} weitere` : gezeigt
}

/** Alle Tage ausgeschrieben, für CSV und Druck: `05.10.2026, 02.11.2026`. */
export function tageAusgeschrieben(hinweis: Pick<Hinweis, 'tage'>): string {
  return (hinweis.tage ?? []).map((t) => `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}`).join(', ')
}

/** Was vor dem Datum steht: Steht die Ziffer dort, gehört sie dorthin — oder ist der Tag offen? */
export function tagvorsatz(hinweis: Pick<Hinweis, 'tagbezug'>): string {
  if (hinweis.tagbezug === 'eintragen') return 'Eintragen am'
  if (hinweis.tagbezug === 'offen') return 'Eintragstag offen · in Frage'
  return 'Abgerechnet am'
}

/**
 * Filter nach Datum: Liegt einer der Tage des Hinweises im Zeitraum? Offene
 * Grenzen (`''`) zählen nicht. Ist ein Zeitraum gesetzt, fallen Hinweise ohne
 * Tag (praxisweite) heraus — sie gehören zu keinem Datum.
 */
export function imZeitraum(hinweis: Pick<Hinweis, 'tage'>, von: string, bis: string): boolean {
  if (!von && !bis) return true
  return (hinweis.tage ?? []).some((t) => (!von || t >= von) && (!bis || t <= bis))
}

/** Nimmt die Tage heraus — so geht ein Hinweis an den Server. */
export function ohneTage<H extends Pick<Hinweis, 'tage' | 'tagbezug'>>(hinweis: H): Omit<H, 'tage' | 'tagbezug'> {
  const { tage: _tage, tagbezug: _tagbezug, ...rest } = hinweis
  return rest
}
