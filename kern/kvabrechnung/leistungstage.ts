import { belegtKontakt, grundziffer } from './regeln'
import type { Fall, Hinweis } from './typen'

/**
 * An welchem Tag ist die Ziffer eines Hinweises zu korrigieren?
 *
 * ── Zwei Fälle ──────────────────────────────────────────────────────────────
 *   Die Ziffer STEHT im Fall (entfernen, prüfen): die Tage, an denen sie
 *   abgerechnet ist — dort ist sie in InterARZT zu finden.
 *   Die Ziffer FEHLT (nachtragen, Potenzial): der letzte Tag mit einem Kontakt
 *   im Quartal — dort ließe sie sich nachtragen. Welcher Tag der richtige ist,
 *   entscheidet die Akte.
 *
 * ── Bleibt auf dem Rechner ──────────────────────────────────────────────────
 * Ein Behandlungstag ist genauer als alles, was die Hinweise sonst tragen. Die
 * Tage werden deshalb nur angezeigt, wo die Datei gelesen wurde (Programm,
 * Prüflauf im Browser). An den Server gehen sie nicht — `Pruefstation.tsx`
 * nimmt sie vor dem Senden heraus, und `eingang.ts` nähme sie nicht an.
 */

export type Tagbezug = 'ziffer' | 'kontakt'

/** Die Versichertenpauschale steht als 03001–03005 im Fall, die Regeln nennen sie 03000. */
function passt(abgerechnet: string, gop: string): boolean {
  const g = grundziffer(abgerechnet)
  if (g === gop) return true
  return /^0[34]000$/.test(gop) && /^0[34]00[1-5]$/.test(g) && g.slice(0, 4) === gop.slice(0, 4)
}

export function leistungstage(fall: Fall, gop: string): { tage: string[]; tagbezug: Tagbezug } | null {
  const der = [...new Set(fall.leistungen.filter((l) => passt(l.gop, gop)).map((l) => l.datum))].sort()
  if (der.length > 0) return { tage: der, tagbezug: 'ziffer' }
  const kontakte = fall.leistungen.filter((l) => belegtKontakt(l.gop)).map((l) => l.datum).sort()
  const letzter = kontakte.at(-1) ?? fall.leistungen.map((l) => l.datum).sort().at(-1)
  return letzter ? { tage: [letzter], tagbezug: 'kontakt' } : null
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

/** Was vor dem Datum steht: Steht die Ziffer dort — oder ließe sie sich dort nachtragen? */
export function tagvorsatz(hinweis: Pick<Hinweis, 'tagbezug'>): string {
  return hinweis.tagbezug === 'kontakt' ? 'Letzter Kontakt' : 'Abgerechnet am'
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
