import { KATEGORIE_TITEL, hinweistext } from '../kvabrechnung/konfiguration'
import { tageAusgeschrieben } from '../kvabrechnung/leistungstage'
import { quartalAlsText } from '../kvabrechnung/quartal'
import { regel } from '../kvabrechnung/regeln'
import type { Hinweis, Hinweiskategorie } from '../kvabrechnung/typen'
import { zifferfakten, type Zifferfakten } from './lotsenwissen'

/**
 * „Warum?“ an einem Hinweis der Prüfung: was aufgefallen ist, welche Regel
 * dahintersteht und was jetzt zu tun ist.
 *
 * ── Alles hier weiß das Programm selbst ─────────────────────────────────────
 * Der Befund ist der Satz des Hinweises (mit den Zahlen dieses Falls), die
 * Begründung ist die Beschreibung der Regel aus dem Regelwerk, und die
 * Schritte folgen aus der Art des Hinweises und dem Tag, den die Datei nennt.
 * Das Sprachmodell kommt erst danach und fasst es in einfachen Sätzen zusammen
 * (`lotse.ts`) — fehlt es, steht die Erklärung trotzdem vollständig da.
 *
 * ── Ein Hinweis ist ein Prüfauftrag ─────────────────────────────────────────
 * Die Datei zeigt, was abgerechnet ist, nicht, was in der Akte steht. Jede
 * Anleitung beginnt deshalb in der Akte und endet nie mit „tragen Sie nach“,
 * ohne dass die Leistung erbracht und dokumentiert ist.
 *
 * ── Was das Modell davon liest ──────────────────────────────────────────────
 * Titel, Befund, Regel, Fundstelle und die Fakten der Ziffer — Zählwerte und
 * Ziffern, kein Name, keine Patientennummer, kein Geburtsdatum, kein Leistungstag.
 */

export interface Hinweiserklaerung {
  /** Die Regel: „Chronikerpauschale ohne gesicherte Diagnose“. */
  titel: string
  kategorie: Hinweiskategorie
  /** „Prüfen“, „Entfernen“ … */
  art: string
  /** Was in diesem Fall aufgefallen ist — der Satz des Hinweises. */
  befund: string
  /** Was die Regel prüft und was sie nicht wissen kann. */
  begruendung: string
  fundstelle: string
  /** Was jetzt zu tun ist — in dieser Reihenfolge. */
  schritte: string[]
  /** Die Ziffer des Hinweises und, bei einem Ausschluss, die zweite. */
  ziffern: Zifferfakten[]
  /** Ohne Patientenbezug: Der Hinweis gilt der ganzen Praxis. */
  praxisweit: boolean
}

const EINSATZ = (software: string) => (software ? `in ${software}` : 'in Ihrer Praxissoftware')

/** „am 05.10.2026“ · „an einem dieser Tage: …“ — leer, wenn der Hinweis keinen Tag nennt. */
function tagangabe(hinweis: Pick<Hinweis, 'tage' | 'tagbezug'>): string {
  const tage = hinweis.tage ?? []
  if (tage.length === 0) return ''
  const liste = tageAusgeschrieben({ tage: tage.slice(0, 4) }) + (tage.length > 4 ? ` und ${tage.length - 4} weitere` : '')
  if (hinweis.tagbezug === 'eintragen') return `am ${liste}`
  if (hinweis.tagbezug === 'offen') return tage.length === 1 ? `am ${liste} (einziger Kontakttag in der Datei)` : `an dem Tag, an dem sie erbracht wurde — in Frage ${tage.length === 1 ? 'kommt' : 'kommen'} ${liste}`
  return tage.length === 1 ? `am ${liste}` : `an den Tagen ${liste}`
}

const ABHAKEN = 'Den Hinweis hier abhaken — so bleibt sichtbar, was schon erledigt ist.'

function schritte(hinweis: Hinweis, kategorie: Hinweiskategorie, software: string, fakten: Zifferfakten | null): string[] {
  const gop = hinweis.gop
  const wo = EINSATZ(software)
  const wann = tagangabe(hinweis)
  const neben = hinweis.angaben.neben
  if (!hinweis.patientennummer) {
    // Praxisweit: Es gibt keinen einzelnen Fall zu korrigieren.
    return kategorie === 'POTENZIAL'
      ? ['Das ist kein Fehler, sondern ein Hinweis für die ganze Praxis: An keinem einzelnen Fall ist etwas zu ändern.', `Künftig daran denken, die ${gop} anzusetzen, wo die Leistung erbracht und dokumentiert ist.`, ABHAKEN]
      : [`Der Hinweis gilt der ganzen Praxis im Quartal ${quartalAlsText(hinweis.quartal)}, nicht einem einzelnen Fall.`, `Die Fälle mit der ${gop} durchsehen: Wo die Voraussetzungen der Regel nicht vorliegen, die Ziffer ${wo} entfernen.`, 'Ist alles erbracht und dokumentiert, bleibt es dabei — die Regel sagt dann nur, womit bei der Abrechnung zu rechnen ist.', ABHAKEN]
  }
  switch (kategorie) {
    case 'NACHTRAGEN':
      return [
        `In der Akte nachsehen, ob die Leistung der ${gop} ${wann ? `${wann} ` : ''}erbracht und dokumentiert ist.${fakten?.obligat ? ` Verlangt ist: ${fakten.obligat}.` : ''}`,
        `Wenn ja: die ${gop} ${wo} ${wann || 'am Tag der Leistung'} nachtragen.`,
        'Wenn nein: nichts nachtragen. Abgerechnet wird nur, was erbracht und dokumentiert ist.',
        ABHAKEN,
      ]
    case 'ENTFERNEN':
      return [
        `Den Fall ${wo} öffnen${wann ? ` — die ${gop} steht ${wann}` : ''}.`,
        neben
          ? `Die ${gop} und die ${neben} gehen so nicht zusammen: eine von beiden entfernen. Welche bleibt, richtet sich danach, was erbracht und dokumentiert ist.`
          : `Die ${gop} entfernen — oder den Eintrag so berichtigen, dass die Voraussetzung der Regel erfüllt ist (Tag, Anzahl, Kennzeichen).`,
        'Nennt die Regel eine Ausnahme, die hier zutrifft (etwa getrennte Kontakte mit Uhrzeit oder einen Kassenwechsel im Quartal), bleibt die Ziffer stehen — dann so kennzeichnen, wie die Regel es sagt.',
        ABHAKEN,
      ]
    case 'PRUEFEN':
      return [
        `Akte und Abrechnung vergleichen${wann ? ` — die ${gop} steht ${wann}` : ''}: Liegt vor, was die Regel verlangt?`,
        `Wenn nicht: den Eintrag ${wo} berichtigen — je nach Regel die Ziffer, den Tag, die Diagnose oder das Kennzeichen.`,
        'Wenn doch: nichts ändern. Die Datei zeigt nicht alles, was in der Akte steht.',
        ABHAKEN,
      ]
    case 'POTENZIAL':
      return [
        'Das ist kein Fehler: Die Abrechnung ist so in Ordnung. Der Hinweis zeigt, was zusätzlich in Frage kommen kann.',
        `Beim nächsten Kontakt prüfen, ob die Voraussetzungen der ${gop} vorliegen.${fakten?.obligat ? ` Verlangt ist: ${fakten.obligat}.` : ''}`,
        'Erst wenn die Leistung erbracht und dokumentiert ist, die Ziffer eintragen.',
        ABHAKEN,
      ]
  }
}

/** Die Erklärung zu einem Hinweis — `null`, wenn es die Regel nicht (mehr) gibt. */
export function erklaereHinweis(hinweis: Hinweis, region: string, software = ''): Hinweiserklaerung | null {
  const r = regel(hinweis.regel)
  if (!r) return null
  const fakten = zifferfakten(hinweis.gop, region, 300)
  const zweite = hinweis.angaben.neben && hinweis.angaben.neben !== hinweis.gop ? zifferfakten(hinweis.angaben.neben, region, 300) : null
  return {
    titel: r.titel,
    kategorie: r.kategorie,
    art: KATEGORIE_TITEL[r.kategorie],
    befund: hinweistext(hinweis.regel, hinweis.gop, hinweis.angaben),
    begruendung: r.beschreibung,
    fundstelle: r.fundstelle,
    schritte: schritte(hinweis, r.kategorie, software, fakten),
    ziffern: [fakten, zweite].filter((f): f is Zifferfakten => f !== null),
    praxisweit: !hinweis.patientennummer,
  }
}
