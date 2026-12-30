import { BILANZSTAND_TITEL, lizenzvergleich, type Bilanz, type Bilanzrichtung, type Bilanzstand, type Bilanzwert } from '../../kern/kvabrechnung/bilanz'
import { euro } from '../../kern/kvabrechnung/konfiguration'
import { quartalAlsText } from '../../kern/kvabrechnung/quartal'
import { regel } from '../../kern/kvabrechnung/regeln'
import type { Quartal } from '../../kern/kvabrechnung/typen'
import { tarif, type TarifId } from '../../kern/produkt/tarife'
import type { Praxisbilanz } from '../../kern/ziffernvorschlag/praxisfragen'
import { h } from './dom'
import { leerkarte } from './menue'
import { gemerktesQuartal, quartalsknoepfe } from './quartalswahl'

/**
 * Reiter „Bilanz": Was haben die Hinweise der Prüfung in einem Quartal
 * gebracht — in Euro, neben dem Preis der Lizenz? Gerechnet wird in
 * `kern/kvabrechnung/bilanz.ts`, aus ALLEN Versionen des Quartals; die
 * Versionen liest der Hauptprozess (`pakete.cjs`).
 */

const b = {
  /** Das gewählte Quartal; `null` heißt das der aktiven Version. */
  quartal: null as Quartal | null,
  quartale: [] as Quartal[],
  bilanz: null as Bilanz | null,
  unlesbar: [] as string[],
  /** Ein Login, ein Arzt: die LANR, auf die die Bilanz beschränkt ist (leer: ganze Praxis). */
  lanr: [] as string[],
  laedt: false,
  geladen: false,
  fehler: null as string | null,
}

/** Holt die Bilanz neu — beim Öffnen des Reiters und nach der Wahl eines Quartals. */
export async function ladeBilanz(zeichne: () => void): Promise<void> {
  const bruecke = window.ziffernlotse
  if (!bruecke || b.laedt) return
  b.laedt = true
  zeichne()
  try {
    // Was in einem anderen Reiter gewählt wurde, gilt auch hier — sofern es zu diesem Quartal Versionen gibt (sonst nimmt der Hauptprozess das der aktiven Version).
    const antwort = await bruecke.pakete.bilanz(gemerktesQuartal() ?? b.quartal ?? undefined)
    if (antwort.ok) {
      b.quartale = antwort.quartale
      b.bilanz = antwort.bilanz
      b.unlesbar = antwort.unlesbar
      b.lanr = antwort.lanr ?? []
      b.fehler = null
    } else b.fehler = antwort.meldung
  } catch {
    b.fehler = 'Die Bilanz ließ sich nicht berechnen.'
  }
  b.laedt = false
  b.geladen = true
  zeichne()
}

/**
 * Für den KI-Lotsen („Was hat die Prüfung gebracht?“): die Bilanz desselben Quartals, das der Reiter zeigt —
 * frisch aus dem Hauptprozess, denn Haken und Versionen können sich geändert haben. `null`: keine Version.
 */
export async function bilanzFuerLotse(tarifId: TarifId | null): Promise<Praxisbilanz | null> {
  const bruecke = window.ziffernlotse
  if (!bruecke) return null
  const antwort = await bruecke.pakete.bilanz(gemerktesQuartal() ?? b.quartal ?? undefined)
  if (!antwort.ok) throw new Error(antwort.meldung)
  if (!antwort.bilanz) return null
  const vergleich = lizenzvergleich(antwort.bilanz, tarifId)
  return { bilanz: antwort.bilanz, vergleich, tarifname: tarif(vergleich.tarif).name }
}

/** Nach einem Wechsel des Reiters oder der Versionen gilt die alte Bilanz nicht mehr. */
export function vergissBilanz(): void {
  b.geladen = false
}

const zahl = (n: number) => n.toLocaleString('de-DE')
const RICHTUNG_TITEL: Record<Bilanzrichtung, string> = { mehr: 'Zusätzliches Honorar (Nachtragen, Potenzial)', vermieden: 'Vermiedene Kürzungen (Entfernen)', pruefen: 'Zu prüfen' }
const STAENDE: readonly Bilanzstand[] = ['bestaetigt', 'abgehakt', 'offen']

export function bilanzansicht({ tarifId, zeichne, zumUpload, zurPruefung }: { tarifId: TarifId | null; zeichne: () => void; zumUpload: () => void; zurPruefung: () => void }): HTMLElement[] {
  if (!b.geladen && !b.laedt) void ladeBilanz(zeichne)
  if (b.fehler) return [h('p', { class: 'fehler', role: 'alert' }, b.fehler)]
  const bilanz = b.bilanz
  if (!bilanz) {
    if (!b.geladen) return [h('section', { class: 'karte', role: 'status' }, h('p', { class: 'hinweis ohne' }, 'Die Bilanz wird berechnet …'))]
    return [
      leerkarte('bilanz-ohne-version', 'Die Bilanz rechnet mit den Versionen Ihrer CON-Pakete und den Haken „erledigt“ aus der Prüfung.', zumUpload, 'Noch keine Version', 'Noch ist keine Version hochgeladen.'),
    ]
  }

  const wahl = quartalsknoepfe(
    b.quartale,
    bilanz.quartal,
    (q) => {
      b.quartal = q
      void ladeBilanz(zeichne)
    },
    { gesperrt: b.laedt }
  )

  const vergleich = lizenzvergleich(bilanz, tarifId)
  const tarifname = tarif(vergleich.tarif).name
  const umgesetzt = bilanz.umgesetztCent
  const vermieden = bilanz.vermieden.bestaetigt.cent + bilanz.vermieden.abgehakt.cent
  const offen = bilanz.mehr.offen.cent
  // Vor dem ersten Haken wäre „0 € gebracht“ und „es fehlen 297 €“ das Erste, was eine neue Praxis liest — dann steht das Mögliche vorn.
  const faktor = vergleich.faktor
  const amAnfang = faktor === null
  const verhaeltnis =
    faktor === null
      ? offen > 0
        ? 'Noch ist nichts abgehakt: Haken Sie in der Prüfung ab, was Sie nachgetragen haben – ab dann steht hier, was Ziffernlotse gebracht hat.'
        : 'Noch ist nichts umgesetzt: Haken Sie in der Prüfung ab, was Sie nachgetragen haben.'
      : faktor >= 1
        ? `Das ist das ${faktor.toLocaleString('de-DE', { maximumFractionDigits: 1 })}-Fache des Lizenzpreises für dieses Quartal.`
        : `Das sind ${Math.round(faktor * 100)} % des Lizenzpreises für dieses Quartal.`

  const kopf = h(
    'section',
    { class: `fortschritt bilanz-kopf${vergleich.saldoCent >= 0 ? ' fertig' : ''}`, id: 'bilanz-kopf', 'data-am-anfang': String(amAnfang), 'data-umgesetzt-cent': String(umgesetzt), 'data-lizenz-cent': String(vergleich.lizenzCent) },
    h('div', { class: 'kopfzeile' }, h('span', {}, h('b', {}, amAnfang && offen > 0 ? `Möglich in ${quartalAlsText(bilanz.quartal)}: rund ${euro(offen)} zusätzliches Honorar` : `Ziffernlotse hat Ihnen in ${quartalAlsText(bilanz.quartal)} rund ${euro(umgesetzt)} gebracht`)), h('span', { class: 'zahlen' }, `Lizenz ${tarifname}: ${euro(vergleich.lizenzCent)} im Quartal`)),
    h('p', { class: 'vp-stufe' }, h('b', {}, verhaeltnis), vergleich.angenommen ? ` Sie sind im Testzeitraum — gerechnet ist mit dem Preis der Lizenz (${tarif(vergleich.tarif).preisMonat} € im Monat, netto).` : ''),
    h('p', { class: 'fuss' }, 'Gezählt ist zusätzliches Honorar aus Hinweisen „Nachtragen“ und „Potenzial“, die umgesetzt sind. Vermiedene Kürzungen stehen daneben und sind nicht eingerechnet.')
  )

  const kachel = (id: string, klasse: string, titel: string, cent: number, unten: string, click?: () => void) =>
    h(click ? 'button' : 'div', { class: `kachel ${klasse}${click ? '' : ' ruhig'}`, id, ...(click ? { click } : {}) }, h('span', { class: 'titel' }, titel), h('span', { class: 'zahl' }, `rund ${euro(cent)}`), h('span', { class: 'betrag' }, unten))
  const anzahl = (w: Bilanzwert, ...mehr: Bilanzwert[]) => [w, ...mehr].reduce((s, x) => s + x.anzahl, 0)
  const kacheln = h(
    'div',
    { class: 'kacheln', id: 'bilanz-kacheln' },
    kachel('bilanz-mehr', 'NACHTRAGEN', 'Zusätzliches Honorar', umgesetzt, `${zahl(anzahl(bilanz.mehr.bestaetigt, bilanz.mehr.abgehakt))} Hinweise umgesetzt`),
    kachel('bilanz-vermieden', 'ENTFERNEN', 'Kürzungen vermieden', vermieden, `${zahl(anzahl(bilanz.vermieden.bestaetigt, bilanz.vermieden.abgehakt))} Ziffern entfernt`),
    kachel('bilanz-offen', 'POTENZIAL', 'Noch offen', offen, `${zahl(bilanz.mehr.offen.anzahl)} Hinweise — zur Prüfung`, zurPruefung),
    kachel('bilanz-lizenz', 'neutral', `Lizenz ${tarifname}`, vergleich.lizenzCent, amAnfang ? 'Der Vergleich beginnt mit dem ersten Haken' : vergleich.saldoCent >= 0 ? `Überschuss rund ${euro(vergleich.saldoCent)}` : `Es fehlen rund ${euro(-vergleich.saldoCent)}`)
  )

  const zeile = (richtung: Bilanzrichtung) => {
    const werte = bilanz[richtung]
    return h(
      'tr',
      { 'data-richtung': richtung },
      h('td', { class: 'vp-name' }, h('b', {}, RICHTUNG_TITEL[richtung])),
      ...STAENDE.map((s) => h('td', { class: 'zahl', 'data-stand': s }, h('b', {}, zahl(werte[s].anzahl)), richtung !== 'pruefen' && werte[s].cent > 0 ? h('small', {}, `rund ${euro(werte[s].cent)}`) : null))
    )
  }
  const tabelle = h(
    'section',
    { class: 'karte', id: 'bilanz-tabelle' },
    h('h2', {}, 'Was aus den Hinweisen geworden ist'),
    h(
      'p',
      { class: 'hinweis' },
      '„In der Datei bestätigt“: Der Hinweis stand in einer früheren Version des Quartals und steht in der jüngsten nicht mehr — die Korrektur ist in der Probeabrechnung angekommen. „Abgehakt“: Sie haben ihn in der Prüfung als erledigt markiert; die nächste Datei zeigt, ob er verschwindet.'
    ),
    h(
      'table',
      { class: 'vp-tabelle bilanz-tabelle' },
      h('thead', {}, h('tr', {}, h('th', { class: 'vp-name' }, 'Art'), ...STAENDE.map((s) => h('th', { class: 'zahl' }, BILANZSTAND_TITEL[s])))),
      h('tbody', {}, zeile('mehr'), zeile('vermieden'), zeile('pruefen'))
    )
  )

  const regeln =
    bilanz.regeln.length > 0
      ? h(
          'section',
          { class: 'karte', id: 'bilanz-regeln' },
          h('h2', {}, 'Womit das meiste erreicht wurde'),
          h(
            'ul',
            { class: 'bilanz-regeln' },
            ...bilanz.regeln.map((r) =>
              h('li', {}, h('span', { class: `marke ${r.richtung === 'mehr' ? 'NACHTRAGEN' : 'ENTFERNEN'}` }, r.richtung === 'mehr' ? 'Honorar' : 'Kürzung vermieden'), h('span', { class: 'was' }, regel(r.regel)?.titel ?? r.regel), h('span', { class: 'geld' }, `${zahl(r.anzahl)}× · rund ${euro(r.cent)}`))
            )
          )
        )
      : null

  const eine = bilanz.versionen.length === 1
  const grundlage = h(
    'section',
    { class: 'karte', id: 'bilanz-versionen' },
    h('h2', {}, 'Grundlage'),
    h('p', {}, `${bilanz.versionen.length === 1 ? 'Eine Version' : `${zahl(bilanz.versionen.length)} Versionen`} für ${quartalAlsText(bilanz.quartal)}: ${bilanz.versionen.map((v) => v.bezeichnung).join(', ')}.`),
    eine ? h('p', { class: 'fuss oben' }, 'Mit einer einzigen Version zählen nur Ihre Haken. Laden Sie später im Quartal eine neuere Probeabrechnung hoch, bestätigt die Datei selbst, was umgesetzt ist.') : null,
    b.lanr.length > 0
      ? h('p', { class: 'fuss oben', id: 'bilanz-lanr' }, `Gezählt werden nur Hinweise zu Patienten, bei denen LANR ${b.lanr.join(', ')} (dieses Login) im Quartal Leistungen hat. Hinweise zur ganzen Praxis gehören keinem einzelnen Arzt und zählen hier nicht — die Prüfung zeigt sie weiter.`)
      : null,
    b.unlesbar.length > 0 ? h('p', { class: 'warnung', role: 'status' }, `Nicht eingerechnet, weil die Dateien sich nicht lesen ließen: ${b.unlesbar.join(', ')}.`) : null
  )

  const fuss = h(
    'p',
    { class: 'fuss bilanz-quelle' },
    'Alle Beträge sind Näherungen laut EBM: Punkte mal Orientierungswert. Was die KV auszahlt, hängt an Budgets, Abstaffelungen und Zuschlägen — das Gespräch 03230 etwa ist kontingentiert. Ein Hinweis kann auch aus anderen Gründen aus der Datei verschwinden, etwa wenn eine Leistung ohnehin nachgetragen worden wäre. Die Bilanz ist deshalb eine Größenordnung, keine Abrechnung. Lizenzpreise netto.'
  )

  return [wahl, kopf, kacheln, tabelle, ...(regeln ? [regeln] : []), grundlage, fuss]
}
