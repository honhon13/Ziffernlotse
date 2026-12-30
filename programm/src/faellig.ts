import { FAELLIG_VORQUARTALE, faelliglauf, faelligsumme, filtereFaellig, type Faelligliste, type Faelligperson } from '../../kern/kvabrechnung/faelligliste'
import { euro } from '../../kern/kvabrechnung/konfiguration'
import { GRUPPENTITEL, type Vorschlagsgruppe } from '../../kern/kvabrechnung/patientenvorschlag'
import { geburtstext, namenstext, trifftPerson, vergleichePersonen } from '../../kern/kvabrechnung/personensuche'
import type { Gesamtbestand } from '../../kern/kvabrechnung/pruefung'
import { quartalAlsText, quartalVonDatum } from '../../kern/kvabrechnung/quartal'
import type { ConPaket } from '../../kern/kvabrechnung/conpaket'
import type { Profil } from '../../kern/produkt/regionen'
import type { Praxisfaellig } from '../../kern/ziffernvorschlag/praxisfragen'
import { h } from './dom'
import { leerkarte, menue, schliesseMenues } from './menue'
import { bereitePatientVor, eintragszahl, heutigerTag, personFuer, verbindeQuelle, ziffernBereit } from './ziffern'

/**
 * Reiter „Fällig-Liste": Was steht bei welchem Patienten an, wenn er das
 * nächste Mal kommt? Gerechnet wird in `kern/kvabrechnung/faelligliste.ts` —
 * mit denselben Regeln wie die Vorschläge der Zifferneingabe, für alle
 * Patienten der letzten Quartale auf einmal.
 *
 * Die Liste rechnet stückweise: Eine große Praxis braucht einige Sekunden,
 * und das Fenster soll dabei nicht stehen.
 */

const GRUPPEN: readonly Vorschlagsgruppe[] = ['impfung', 'vorsorge', 'weitere']
const GRUPPENKLASSE: Record<Vorschlagsgruppe, string> = { impfung: 'NACHTRAGEN', vorsorge: 'POTENZIAL', weitere: 'PRUEFEN' }
const ZUERST = 40
/** So viele Personen je Stück — danach bekommt das Fenster wieder Luft. */
const STUECK = 60

type Reihenfolge = 'wert' | 'name' | 'kontakt'

const f = {
  /** Der gedachte Besuchstag; `null` heißt heute. */
  tag: null as string | null,
  gruppen: new Set<Vorschlagsgruppe>(),
  nurNichtDa: false,
  mitUnsicheren: false,
  mitAusgeblendeten: false,
  suche: '',
  reihenfolge: 'wert' as Reihenfolge,
  alle: false,
  /** Wofür `liste` gerechnet ist. */
  merker: null as string | null,
  liste: null as Faelligliste | null,
  /** Läuft eine Rechnung: wie weit sie ist. */
  lauf: null as { merker: string; fertig: number; gesamt: number } | null,
  ausgeblendet: new Set<string>(),
  fehler: null as string | null,
  /** Wer auf das Ende der laufenden Rechnung wartet (der KI-Lotse). */
  wartende: [] as (() => void)[],
}

/** Die Bestände bekommen eine Nummer — so erkennt die Liste einen Versionswechsel. */
const bestandsnummern = new WeakMap<Gesamtbestand, number>()
let naechsteNummer = 1
function nummerVon(bestand: Gesamtbestand): number {
  let n = bestandsnummern.get(bestand)
  if (!n) bestandsnummern.set(bestand, (n = naechsteNummer++))
  return n
}

export interface Faelligumgebung {
  bestand: Gesamtbestand | null
  paket: ConPaket | null
  profil: Profil
  /** Die ausgeblendeten Vorschläge (`faelligschluessel`) — gespeichert im Hauptprozess, über alle Versionen. */
  ausgeblendet: readonly string[]
  /** Blendet Vorschläge aus oder wieder ein und speichert das. */
  blende: (schluessel: string[], aus: boolean) => void
  zeichne: (fokus?: string) => void
  zumUpload: () => void
  zurZifferneingabe: () => void
}

const datum = (tag: string) => tag.split('-').reverse().join('.')

function rechne(umgebung: Faelligumgebung, bestand: Gesamtbestand, tag: string, merker: string): void {
  const lauf = faelliglauf(bestand, tag, umgebung.profil, personFuer)
  const stand = { merker, fertig: 0, gesamt: lauf.nummern.length }
  f.lauf = stand
  const schritt = () => {
    // Inzwischen eine andere Version, ein anderer Tag: Diese Rechnung gilt nicht mehr.
    if (f.lauf !== stand) return
    const bis = Math.min(stand.gesamt, stand.fertig + STUECK)
    try {
      for (let i = stand.fertig; i < bis; i++) lauf.nimm(lauf.nummern[i])
    } catch {
      f.lauf = null
      f.merker = merker
      f.liste = null
      f.fehler = 'Die Fällig-Liste ließ sich nicht berechnen.'
      weckeWartende()
      return umgebung.zeichne()
    }
    stand.fertig = bis
    if (bis < stand.gesamt) {
      const balken = document.querySelector<HTMLElement>('#faellig-lauf .fuellung')
      const text = document.querySelector('#faellig-lauf .zahlen')
      // Nur den Balken erneuern — sonst zuckte die Seite bei jedem Stück.
      if (balken && text) {
        balken.style.width = `${Math.round((bis / stand.gesamt) * 100)}%`
        text.textContent = `${bis.toLocaleString('de-DE')} von ${stand.gesamt.toLocaleString('de-DE')} Patienten`
      }
      return void setTimeout(schritt, 0)
    }
    f.lauf = null
    f.merker = merker
    f.liste = lauf.ergebnis()
    f.fehler = null
    weckeWartende()
    umgebung.zeichne()
  }
  setTimeout(schritt, 0)
}

function weckeWartende(): void {
  const wartende = f.wartende
  f.wartende = []
  for (const weiter of wartende) weiter()
}

/**
 * Für den KI-Lotsen („Wer ist für die Vorsorge fällig?“): dieselbe Liste, die der Reiter zeigt — für denselben
 * Besuchstag, aus demselben Speicher. Ist sie noch nicht gerechnet, rechnet sie hier stückweise wie im Reiter.
 * `null`: keine aktive Version. Wirft, wenn die Rechnung scheitert.
 */
export async function faelligFuerLotse(umgebung: Pick<Faelligumgebung, 'bestand' | 'paket' | 'profil' | 'ausgeblendet' | 'zeichne'>): Promise<Praxisfaellig | null> {
  const { bestand, paket } = umgebung
  if (!paket || !bestand || bestand.quartale.length === 0 || !ziffernBereit()) return null
  verbindeQuelle(bestand, paket, umgebung.profil)
  const heute = heutigerTag()
  const tag = f.tag && quartalVonDatum(f.tag) ? f.tag : heute
  const merker = [nummerVon(bestand), tag, JSON.stringify(umgebung.profil), eintragszahl()].join('|')
  if (f.merker !== merker) {
    if (f.lauf?.merker !== merker) rechne({ ...umgebung, blende: () => {}, zumUpload: () => {}, zurZifferneingabe: () => {} }, bestand, tag, merker)
    await new Promise<void>((weiter) => f.wartende.push(weiter))
  }
  // Inzwischen eine andere Version oder ein anderer Tag: Diese Antwort gälte nicht mehr.
  if (f.merker !== merker || !f.liste || f.fehler) throw new Error(f.fehler ?? 'Die Fällig-Liste ließ sich nicht berechnen.')
  return { tag: f.liste.tag, seit: f.liste.seit, personen: f.liste.personen, geprueft: f.liste.geprueft, ohneDaten: f.liste.ohneDaten, ausgeblendet: umgebung.ausgeblendet }
}

function speichereCsv(personen: readonly Faelligperson[], name: (nummer: string) => string, geburt: (nummer: string) => string, tag: string): void {
  const feld = (wert: string) => `"${wert.replaceAll('"', '""')}"`
  const kopf = ['Patientennummer', 'Name', 'Geburtsdatum', 'Alter', 'Letzter Kontakt', 'Im Quartal schon da', 'Art', 'Ziffer', 'Was', 'Hinweis', 'Fundstelle', 'Betrag (Näherung, Euro)']
  const zeilen = personen.flatMap((p) =>
    p.posten.map((x) =>
      [
        `="${p.patientennummer.replaceAll('"', '')}"`,
        feld(name(p.patientennummer)),
        feld(geburtstext(geburt(p.patientennummer))),
        String(p.alter),
        feld(p.letzterKontakt ? datum(p.letzterKontakt) : ''),
        feld(p.imQuartalDa ? 'ja' : 'nein'),
        feld(GRUPPENTITEL[x.gruppe]),
        `="${x.gop}"`,
        feld(x.titel),
        feld(x.text),
        feld(x.fundstelle),
        (x.cent / 100).toFixed(2).replace('.', ','),
      ].join(';')
    )
  )
  const blob = new Blob([`﻿${[kopf.map(feld).join(';'), ...zeilen].join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' })
  const adresse = URL.createObjectURL(blob)
  const link = h('a', { href: adresse, download: `Ziffernlotse_Faellig_${tag}.csv` })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(adresse), 10_000)
}

export function faelligansicht(umgebung: Faelligumgebung): HTMLElement[] {
  const { bestand, paket, zeichne } = umgebung
  if (!paket || !bestand || bestand.quartale.length === 0) {
    return [
      leerkarte('faellig-ohne-version', 'Die Fällig-Liste entsteht aus der Vorgeschichte der Patienten in der aktiven Version eines CON-Pakets.', umgebung.zumUpload),
    ]
  }
  if (!ziffernBereit()) return [h('section', { class: 'karte' }, h('p', { class: 'hinweis ohne' }, 'Lade die gespeicherten Einträge …'))]

  verbindeQuelle(bestand, paket, umgebung.profil)
  f.ausgeblendet = new Set(umgebung.ausgeblendet)
  const heute = heutigerTag()
  const tag = f.tag && quartalVonDatum(f.tag) ? f.tag : heute
  const merker = [nummerVon(bestand), tag, JSON.stringify(umgebung.profil), eintragszahl()].join('|')
  if (f.merker !== merker && f.lauf?.merker !== merker) rechne(umgebung, bestand, tag, merker)

  const tagfeld = h('input', {
    type: 'date',
    id: 'faellig-tag',
    'aria-label': 'Besuchstag',
    value: tag,
    change: (e) => {
      const wert = (e.target as HTMLInputElement).value
      f.tag = wert && wert !== heute ? wert : null
      f.alle = false
      zeichne('faellig-tag')
    },
  })
  const kopfzeile = h(
    'div',
    { class: 'leiste' },
    h('label', { class: 'beschriftung', for: 'faellig-tag' }, 'Gedachter Besuchstag'),
    tagfeld,
    tag !== heute ? h('button', { class: 'knopf', click: () => { f.tag = null; zeichne() } }, 'Heute') : null
  )

  if (f.lauf && f.merker !== merker) {
    const fuellung = h('span', { class: 'fuellung' })
    fuellung.style.width = `${f.lauf.gesamt > 0 ? Math.round((f.lauf.fertig / f.lauf.gesamt) * 100) : 0}%`
    return [
      kopfzeile,
      h(
        'section',
        { class: 'fortschritt', id: 'faellig-lauf', role: 'status' },
        h('div', { class: 'kopfzeile' }, h('span', {}, h('b', {}, 'Die Fällig-Liste wird berechnet …')), h('span', { class: 'zahlen' }, `${f.lauf.fertig.toLocaleString('de-DE')} von ${f.lauf.gesamt.toLocaleString('de-DE')} Patienten`)),
        h('span', { class: 'balken' }, fuellung)
      ),
    ]
  }
  const liste = f.liste
  if (!liste || f.fehler) return [kopfzeile, h('p', { class: 'fehler', role: 'alert' }, f.fehler ?? 'Die Fällig-Liste ließ sich nicht berechnen.')]

  const name = (nummer: string) => namenstext(bestand.namen.get(nummer))
  const geburt = (nummer: string) => bestand.namen.get(nummer)?.geburtsdatum ?? ''

  // ── Filtern ────────────────────────────────────────────────────────────────
  const grundfilter = { nurNichtDa: f.nurNichtDa, mitUnsicheren: f.mitUnsicheren, ausgeblendet: f.ausgeblendet, mitAusgeblendeten: f.mitAusgeblendeten }
  // Die Kacheln zählen ohne die Kachelwahl — sonst stünde auf den nicht gewählten immer 0.
  const ohneGruppe = filtereFaellig(liste.personen, grundfilter)
  const gesucht = f.suche.trim().toLowerCase()
  const sichtbar = filtereFaellig(liste.personen, { ...grundfilter, gruppen: f.gruppen }).filter((p) => !gesucht || p.patientennummer.toLowerCase().includes(gesucht) || trifftPerson(p.patientennummer, bestand.namen.get(p.patientennummer), gesucht) || p.posten.some((x) => x.gop.toLowerCase().includes(gesucht)))
  const wert = (p: Faelligperson) => p.posten.reduce((s, x) => s + x.cent, 0)
  const sortiert = [...sichtbar].sort(
    f.reihenfolge === 'name'
      ? (a, b) => vergleichePersonen({ nummer: a.patientennummer, name: name(a.patientennummer), geburtsdatum: geburt(a.patientennummer) }, { nummer: b.patientennummer, name: name(b.patientennummer), geburtsdatum: geburt(b.patientennummer) })
      : f.reihenfolge === 'kontakt'
        ? (a, b) => (b.letzterKontakt ?? '').localeCompare(a.letzterKontakt ?? '') || wert(b) - wert(a)
        : (a, b) => wert(b) - wert(a) || a.patientennummer.localeCompare(b.patientennummer, 'de', { numeric: true })
  )
  const gesamt = faelligsumme(sichtbar)
  const unsichere = liste.personen.reduce((s, p) => s + p.posten.filter((x) => x.unsicher && !f.ausgeblendet.has(x.schluessel)).length, 0)
  const ausgeblendete = liste.personen.reduce((s, p) => s + p.posten.filter((x) => f.ausgeblendet.has(x.schluessel)).length, 0)

  const kacheln = h(
    'div',
    { class: 'kacheln', id: 'faellig-kacheln', role: 'group', 'aria-label': 'Nach Art filtern' },
    ...GRUPPEN.map((g) => {
      const s = faelligsumme(ohneGruppe, g)
      const aktiv = f.gruppen.has(g)
      return h(
        'button',
        {
          class: `kachel ${GRUPPENKLASSE[g]}${f.gruppen.size > 0 && !aktiv ? ' blass' : ''}`,
          'data-gruppe': g,
          'aria-pressed': String(aktiv),
          click: () => {
            if (aktiv) f.gruppen.delete(g)
            else f.gruppen.add(g)
            f.alle = false
            zeichne()
          },
        },
        h('span', { class: 'titel' }, GRUPPENTITEL[g]),
        h('span', { class: 'zahl' }, s.posten.toLocaleString('de-DE')),
        h('span', { class: 'betrag' }, `${s.personen.toLocaleString('de-DE')} ${s.personen === 1 ? 'Patient' : 'Patienten'}${s.cent > 0 ? ` · rund ${euro(s.cent)}` : ''}`)
      )
    }),
    (() => {
      const nichtDa = ohneGruppe.filter((p) => !p.imQuartalDa).length
      const aktiv = f.nurNichtDa
      return h(
        'button',
        {
          class: 'kachel neutral',
          id: 'faellig-nicht-da',
          'aria-pressed': String(aktiv),
          title: `Nur Patienten zeigen, die in ${quartalAlsText(liste.quartal)} noch nicht in der Praxis waren`,
          click: () => {
            f.nurNichtDa = !aktiv
            f.alle = false
            zeichne()
          },
        },
        h('span', { class: 'titel' }, `In ${quartalAlsText(liste.quartal)} noch nicht da`),
        h('span', { class: 'zahl' }, (aktiv ? ohneGruppe.length : nichtDa).toLocaleString('de-DE')),
        h('span', { class: 'betrag' }, aktiv ? 'Antippen: wieder alle zeigen' : 'Antippen: nur diese zeigen')
      )
    })()
  )

  const kopf = h(
    'section',
    { class: 'fortschritt', id: 'faellig-kopf' },
    h(
      'div',
      { class: 'kopfzeile' },
      h('span', {}, h('b', {}, `${gesamt.personen.toLocaleString('de-DE')} ${gesamt.personen === 1 ? 'Patient' : 'Patienten'} mit ${gesamt.posten.toLocaleString('de-DE')} ${gesamt.posten === 1 ? 'fälligen Leistung' : 'fälligen Leistungen'}`), gesamt.cent > 0 ? ` · rund ${euro(gesamt.cent)} laut EBM` : ''),
      h('span', { class: 'zahlen' }, `${liste.geprueft.toLocaleString('de-DE')} Patienten angesehen · Besuchstag ${datum(tag)}`)
    ),
    h(
      'p',
      { class: 'fuss' },
      liste.seit
        ? `Grundlage: Quartale ${quartalAlsText(liste.seit)} bis ${quartalAlsText(liste.quartal)} der aktiven Version und Ihre Einträge der Zifferneingabe. Wer in den letzten ${FAELLIG_VORQUARTALE} Quartalen vor ${quartalAlsText(liste.quartal)} nicht da war, steht nicht auf der Liste.`
        : `Für ${quartalAlsText(liste.quartal)} und die Quartale davor ist nichts geladen — die Liste kann sich nur auf wenig stützen.`
    )
  )

  const schalter = (id: string, an: boolean, text: string, setze: (an: boolean) => void, titel?: string) =>
    h(
      'label',
      { class: 'schalter', title: titel },
      h('input', {
        type: 'checkbox',
        id,
        checked: an,
        change: (e) => {
          setze((e.target as HTMLInputElement).checked)
          f.alle = false
          zeichne(id)
        },
      }),
      text
    )
  const reihenfolge = h(
    'select',
    {
      id: 'faellig-reihenfolge',
      'aria-label': 'Reihenfolge',
      change: (e) => {
        f.reihenfolge = (e.target as HTMLSelectElement).value as Reihenfolge
        zeichne('faellig-reihenfolge')
      },
    },
    ...([['wert', 'Höchster Betrag zuerst'], ['name', 'Nach Name'], ['kontakt', 'Zuletzt da gewesen zuerst']] as const).map(([w, t]) => h('option', { value: w, selected: f.reihenfolge === w }, t))
  )
  const leiste = h(
    'div',
    { class: 'leiste' },
    h('input', {
      type: 'search',
      id: 'faellig-suche',
      // Kann einen Namen enthalten — auf dem Bildschirmfoto einer Meldung unkenntlich (meldung.ts).
      'data-geheim': true,
      placeholder: 'Patientennummer, Name oder Ziffer',
      'aria-label': 'In der Fällig-Liste suchen',
      value: f.suche,
      input: (e) => {
        f.suche = (e.target as HTMLInputElement).value
        f.alle = false
        zeichne('faellig-suche')
      },
    }),
    reihenfolge,
    unsichere > 0 || f.mitUnsicheren
      ? schalter('faellig-unsicher', f.mitUnsicheren, `Auch Vorsorge mit kurzer Vorgeschichte (${unsichere.toLocaleString('de-DE')})`, (an) => (f.mitUnsicheren = an), 'Gesundheitsuntersuchung, Hautkrebs-Screening und Krebsfrüherkennung haben Fristen über Jahre. Sind ältere Quartale nicht geladen, ist der Vorschlag nur ein Anhaltspunkt.')
      : null,
    ausgeblendete > 0 || f.mitAusgeblendeten ? schalter('faellig-ausgeblendete', f.mitAusgeblendeten, `Ausgeblendete zeigen (${ausgeblendete.toLocaleString('de-DE')})`, (an) => (f.mitAusgeblendeten = an)) : null,
    // Wie in der Prüfung: ein Menü „Exportieren“ statt zweier Knöpfe in einer eigenen Zeile.
    menue(
      'faellig-ausgabe',
      'Exportieren',
      '',
      h(
        'button',
        {
          class: 'menuepunkt',
          id: 'faellig-csv',
          disabled: sortiert.length === 0,
          click: () => {
            schliesseMenues()
            speichereCsv(sortiert, name, geburt, tag)
          },
        },
        'Als CSV speichern'
      ),
      h(
        'button',
        {
          class: 'menuepunkt',
          id: 'faellig-drucken',
          disabled: sortiert.length === 0,
          click: () => {
            schliesseMenues()
            f.alle = true
            zeichne()
            setTimeout(() => window.print(), 50)
          },
        },
        'Drucken'
      )
    )
  )

  // ── Liste ──────────────────────────────────────────────────────────────────
  const gezeigt = f.alle ? sortiert : sortiert.slice(0, ZUERST)
  const karten = gezeigt.map((p) => {
    const wer = name(p.patientennummer)
    const zusatz = [wer ? `Nr. ${p.patientennummer}` : '', wer && geburt(p.patientennummer) ? `geb. ${geburtstext(geburt(p.patientennummer))}` : '', `${p.alter} Jahre`, p.letzterKontakt ? `zuletzt da am ${datum(p.letzterKontakt)}` : '', p.imQuartalDa ? '' : `in ${quartalAlsText(liste.quartal)} noch nicht da`].filter(Boolean).join(' · ')
    const summe = wert(p)
    return h(
      'section',
      { class: 'gruppe faellig-person', 'data-patient': p.patientennummer },
      h(
        'header',
        { class: 'neutral' },
        h(
          'div',
          { class: 'zeile' },
          h('h3', { 'data-geheim': true }, wer || `Patientennummer ${p.patientennummer}`),
          h('span', { class: 'summe' }, summe > 0 ? `rund ${euro(summe)}` : ''),
          h(
            'button',
            {
              class: 'knopf faellig-eintragen',
              title: 'Die Zifferneingabe mit diesem Patienten öffnen — dort lassen sich die Vorschläge mit einem Klick eintragen',
              click: () => {
                bereitePatientVor(p.patientennummer, tag)
                umgebung.zurZifferneingabe()
              },
            },
            'In der Zifferneingabe öffnen'
          )
        ),
        h('p', { 'data-geheim': true }, zusatz)
      ),
      ...p.posten.map((x) => {
        const aus = f.ausgeblendet.has(x.schluessel)
        return h(
          'div',
          { class: `zeile-h faellig-posten${aus ? ' erledigt' : ''}`, 'data-schluessel': x.schluessel, title: x.fundstelle },
          h('span', { class: `marke ${GRUPPENKLASSE[x.gruppe]}` }, GRUPPENTITEL[x.gruppe]),
          h('span', { class: 'ziffer neutral' }, x.gop),
          h('span', {}, h('span', { class: 'person' }, x.titel, x.unsicher ? h('span', { class: 'marke faellig-unsicher' }, 'kurze Vorgeschichte') : null), h('span', { class: 'text' }, x.text)),
          h(
            'span',
            { class: 'geld' },
            x.cent > 0 ? euro(x.cent) : '',
            h('button', { class: 'textknopf faellig-aus', title: aus ? 'Wieder in der Liste zeigen' : 'Nicht mehr vorschlagen — zum Beispiel andernorts erbracht oder vom Patienten abgelehnt', click: () => umgebung.blende([x.schluessel], !aus) }, aus ? 'Wieder zeigen' : 'Ausblenden')
          )
        )
      })
    )
  })

  const rest = sortiert.length - gezeigt.length
  const mehr = rest > 0 ? h('button', { class: 'mehr faellig-mehr', click: () => { f.alle = true; zeichne() } }, `Alle ${sortiert.length.toLocaleString('de-DE')} Patienten zeigen (${rest.toLocaleString('de-DE')} weitere)`) : null
  const leer =
    sortiert.length === 0
      ? h('p', { class: 'karte', id: 'faellig-leer' }, liste.personen.length === 0 ? 'Bei keinem Patienten der letzten Quartale steht etwas an.' : 'Mit dieser Auswahl steht bei niemandem etwas an.')
      : null

  const fuss = h(
    'p',
    { class: 'fuss faellig-quelle' },
    `Die Liste denkt sich für jeden Patienten einen Besuch am ${datum(tag)} und zeigt, was die Zifferneingabe dann vorschlüge — mit den Regeln der Prüfung. Wer heute einen Termin hat, steht im Praxisprogramm, nicht in der CON-Datei: Suchen Sie den Patienten hier nach Name oder Nummer. Was andernorts erbracht wurde (Impfzentrum, Facharzt), kennt die Datei nicht; die Akte entscheidet. Beträge sind Näherungen laut EBM, nicht die Auszahlung.${liste.ohneDaten > 0 ? ` ${liste.ohneDaten.toLocaleString('de-DE')} ${liste.ohneDaten === 1 ? 'Patient steht' : 'Patienten stehen'} ohne Geburtsdatum in der Datei und ${liste.ohneDaten === 1 ? 'fehlt' : 'fehlen'} deshalb.` : ''}`
  )

  return [kopfzeile, kacheln, kopf, leiste, ...karten, ...(mehr ? [h('div', { class: 'gruppe' }, mehr)] : []), ...(leer ? [leer] : []), fuss]
}
