import { centVon } from '../../kern/kvabrechnung/ebm'
import {
  KATEGORIEN,
  KATEGORIE_ERKLAERUNG,
  KATEGORIE_TITEL,
  KATEGORIE_UEBERSCHRIFT,
  euro,
  hinweistext,
} from '../../kern/kvabrechnung/konfiguration'
import { dekodiereKvdt, leseKvdt } from '../../kern/kvabrechnung/kvdt'
import { baueBestand, fehlendeVorquartale, juengstesQuartal, pruefe, type Gesamtbestand } from '../../kern/kvabrechnung/pruefung'
import { quartalAlsText, quartalsbeginn, verschiebeQuartal } from '../../kern/kvabrechnung/quartal'
import { REGELN, regel } from '../../kern/kvabrechnung/regeln'
import type { Dateiinhalt, Hinweis, Hinweiskategorie, Quartal } from '../../kern/kvabrechnung/typen'
import { imZeitraum, tageAusgeschrieben, tagetext, tagvorsatz } from '../../kern/kvabrechnung/leistungstage'
import { SUCHGRUND_TEXT, suchePersonen, type Suchperson } from '../../kern/kvabrechnung/personensuche'
import { dateistandText, waehleDateien } from '../../kern/kvabrechnung/dateiwahl'
import { ebmWechsel } from '../../kern/kvabrechnung/programmoberflaeche'
import { EBM_ERSTELLT, EBM_STAND } from '../../kern/ziffernvorschlag/ebmzeiten'
import { h } from './dom'
import { reiter, sichtbareReiter, startreiter, type Reiterkennung } from '../../kern/kvabrechnung/programmoberflaeche'
import { aendereEinstellungen, e as einstellungen, einstellungsansicht, ladeEinstellungen } from './einstellungen'
import { seitenleiste, type Ansicht } from './seitenleiste'
import { einrichtungsfenster, gesperrt, l as lizenz, ladeLizenz, lizenzleiste, sperrseite } from './lizenz'
import { richteMeldungEin } from './meldung'
import { ladeZiffern, ziffernansicht } from './ziffern'
import { REGIONSREGELN, giltFuer, region } from '../../kern/produkt/regionen'

/**
 * Oberfläche des Programms „Ziffernlotse".
 *
 * Leser (`kvdt.ts`), Regelwerk (`regeln.ts`) und Hinweistexte
 * (`konfiguration.ts`) sind DIESELBEN Dateien wie in der Webanwendung — hier
 * steht nur, was sie auf den Bildschirm bringt. Kein Framework: Das Programm
 * soll klein bleiben und ohne Netz gebaut und geprüft werden können.
 *
 * ── Was auf dem Rechner bleibt ──────────────────────────────────────────────
 * Alles. Die Datei wird gelesen und wieder vergessen, sobald das Fenster
 * schließt. Dauerhaft merkt sich das Programm die Haken „erledigt" — im
 * eigenen Datenordner auf diesem Rechner, als Kennung aus Regel,
 * Patientennummer, Quartal und Ziffer — und die Einträge der Zifferneingabe
 * (`ziffern.ts`): Ziffer, Tag und Anzahl, ohne Patientenbezug.
 *
 * Auf Wunsch (Einstellungen, Standard: ja) bewahrt das Programm außerdem die
 * geladenen Probeabrechnungen selbst auf — je Quartal die jüngste Fassung,
 * im Datenordner dieses Rechners (`dienste.cjs`). Das sind die einzigen
 * Patientendaten, die es speichert.
 */

declare const PROGRAMM_VERSION: string

/** Stand der Aktualisierung, wie der Hauptprozess ihn meldet. */
interface Aktualisierung {
  phase: 'verfuegbar' | 'laedt' | 'installiert' | 'fehler'
  version: string
  /** Die Downloadseite des Dienstes im Browser — der Ausweg, wenn es hier nicht geht. */
  seite: string | null
  /** Adresse, die die Installation im Programm anstößt; fehlt sie, bleibt nur die Seite. */
  installieren: string | null
  prozent: number
  meldung: string
  /** Bringt die Version einen neueren EBM mit, steht hier sein Stand („1/2027"). */
  ebm?: string | null
}

interface GeleseneDatei {
  name: string
  geaendert: number
  inhalt: Dateiinhalt
  /** Die Datei selbst — zum Speichern auf diesem Rechner. */
  daten: Uint8Array
  /** Für `waehleDateien`. */
  quartale: readonly Quartal[]
}

const MERKER = 'ziffernlotse.erledigt'
const ZEILEN_ZUERST = 25

const zustand = {
  ansicht: 'pruefung' as Ansicht,
  dateien: [] as GeleseneDatei[],
  bestand: null as Gesamtbestand | null,
  gewaehlt: [] as Quartal[],
  hinweise: [] as Hinweis[],
  /** Gewählte Arten; leer heißt alle. Mehrere zugleich zeigen deren Vereinigung. */
  filter: new Set<Hinweiskategorie>(),
  /** Die Liste nach Regel gebündelt oder je Patient. */
  gliederung: 'regel' as 'regel' | 'patient',
  reihenfolge: 'offen' as 'offen' | 'name' | 'nummer' | 'betrag',
  /** Patientennummer, deren Fenster offen ist. */
  patient: null as string | null,
  /**
   * Die Reihenfolge der Patienten, wie sie beim Öffnen des Fensters war. Wer
   * abhakt, rutscht in der Liste nach hinten — „Nächster" soll trotzdem zum
   * nächsten der ursprünglichen Reihe führen.
   */
  reihe: [] as string[],
  kopiert: false,
  kopierfehler: false,
  suche: '',
  /** Was beim Laden auffiel: ersetzte und nicht übernommene Fassungen. */
  dateimeldungen: [] as string[],
  /** Filter nach Leistungstag (`JJJJ-MM-TT`); leer heißt offen. */
  von: '',
  bis: '',
  erledigteZeigen: true,
  ganz: new Set<string>(),
  offen: new Set<string>(),
  fehler: null as string | null,
  /** Vom Hauptprozess gemeldet: Es gibt eine neuere Fassung. */
  aktualisierung: null as Aktualisierung | null,
  /** Das Programm ist eben in den Ordner „Programme" gezogen — woher? */
  umzug: null as 'abbild' | 'kopie' | null,
  liest: false,
  erledigt: ladeErledigt(),
}

function ladeErledigt(): Set<string> {
  try {
    const roh: unknown = JSON.parse(localStorage.getItem(MERKER) ?? '[]')
    return new Set(Array.isArray(roh) ? roh.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}
function merkeErledigt(): void {
  try {
    localStorage.setItem(MERKER, JSON.stringify([...zustand.erledigt]))
  } catch {
    /* Ohne Speicher gelten die Haken bis zum Schließen. */
  }
}

function rechne(): void {
  zustand.bestand = zustand.dateien.length > 0 ? baueBestand(zustand.dateien.map((d) => d.inhalt)) : null
  zustand.hinweise = zustand.bestand ? pruefe(zustand.bestand, zustand.gewaehlt, einstellungen.werte.profil) : []
}

/** Liest eine Datei; `null`, wenn sie keine Probeabrechnung ist. */
function leseDatei(name: string, geaendert: number, daten: Uint8Array): GeleseneDatei | null {
  try {
    const inhalt = leseKvdt(dekodiereKvdt(daten))
    return { name, geaendert, inhalt, daten, quartale: inhalt.quartale }
  } catch {
    return null
  }
}

/**
 * Nimmt neue Dateien zu den geladenen dazu und behält je Quartal die jüngste
 * Fassung (`dateiwahl.ts`). Was weicht, wird auch auf der Platte entfernt; was
 * neu bleibt, wird gespeichert — sofern die Einstellung das will.
 */
function uebernimm(neue: GeleseneDatei[], vomSpeicher = false): void {
  const { behalten, verdraengt } = waehleDateien([...zustand.dateien, ...neue])
  // Zwei Fassungen desselben Namens können nicht nebeneinander gespeichert werden: Die jüngere bleibt.
  const jeName = new Map<string, GeleseneDatei>()
  for (const d of behalten) jeName.set(d.name, d)
  const bleibt = behalten.filter((d) => jeName.get(d.name) === d)

  zustand.dateimeldungen = verdraengt.map(({ datei, durch }) => {
    const quartale = datei.quartale.map(quartalAlsText).join(', ')
    return neue.includes(datei)
      ? `„${datei.name}“ (Stand ${dateistandText(datei.name, datei.geaendert)}) ist älter als die vorhandene Fassung von ${quartale} (Stand ${dateistandText(durch.name, durch.geaendert)}) und wurde nicht übernommen.`
      : `${quartale}: Die neuere Fassung vom ${dateistandText(durch.name, durch.geaendert)} ersetzt die vom ${dateistandText(datei.name, datei.geaendert)}.`
  })

  const bruecke = window.ziffernlotse
  if (bruecke && einstellungen.werte.abrechnungenSpeichern && !vomSpeicher) {
    const weg = zustand.dateien.filter((d) => !bleibt.includes(d) && !bleibt.some((x) => x.name === d.name)).map((d) => d.name)
    void (async () => {
      if (weg.length > 0) await bruecke.abrechnungen.loesche(weg)
      for (const d of bleibt.filter((x) => neue.includes(x))) {
        const antwort = await bruecke.abrechnungen.speichere({ name: d.name, geaendert: d.geaendert, daten: d.daten })
        if (!antwort.ok) {
          zustand.fehler = antwort.meldung ?? 'Die Probeabrechnung ließ sich nicht speichern.'
          zeichne()
        }
      }
    })().catch(() => {
      zustand.fehler = 'Die Probeabrechnungen ließen sich nicht speichern. Sie gelten, bis das Programm schließt.'
      zeichne()
    })
  }

  zustand.dateien = bleibt
  const quartale = [...new Set(zustand.dateien.flatMap((d) => d.inhalt.quartale))].sort()
  // Geprüft wird immer das jüngste geladene Quartal; alle älteren sind Vorgeschichte.
  const juengstes = juengstesQuartal(quartale)
  zustand.gewaehlt = juengstes ? [juengstes] : []
  zustand.filter.clear()
  zustand.patient = null
  zustand.suche = ''
  zustand.von = ''
  zustand.bis = ''
  zustand.ganz.clear()
  zustand.offen.clear()
  rechne()
}

async function lies(auswahl: FileList | File[]): Promise<void> {
  const liste = [...auswahl].filter((d) => d.size > 0)
  if (liste.length === 0) return
  zustand.fehler = null
  zustand.liest = true
  zeichne()

  const gelesen: GeleseneDatei[] = []
  for (const datei of liste) {
    const eine = leseDatei(datei.name, datei.lastModified, new Uint8Array(await datei.arrayBuffer()))
    if (eine) gelesen.push(eine)
    else zustand.fehler = `„${datei.name}“ ließ sich nicht lesen.`
  }
  if (gelesen.length > 0 && gelesen.every((d) => d.quartale.length === 0)) zustand.fehler = 'In den Dateien wurden keine Scheine gefunden. Sind es Probeabrechnungen (.CON)?'
  uebernimm(gelesen.filter((d) => d.quartale.length > 0))
  zustand.liest = false
  zeichne()
}

/** Beim Start: die auf diesem Rechner gespeicherten Probeabrechnungen wieder laden. */
async function ladeGespeicherteAbrechnungen(): Promise<void> {
  const bruecke = window.ziffernlotse
  if (!bruecke || !einstellungen.werte.abrechnungenSpeichern) return
  try {
    const gespeichert = await bruecke.abrechnungen.lade()
    if (gespeichert.length === 0) return
    const gelesen = gespeichert.flatMap((d) => leseDatei(d.name, d.geaendert, d.daten) ?? [])
    uebernimm(gelesen.filter((d) => d.quartale.length > 0), true)
    zustand.dateimeldungen = []
    zeichne()
  } catch {
    zustand.fehler = 'Die gespeicherten Probeabrechnungen ließen sich nicht laden.'
    zeichne()
  }
}

/** Entfernt alle geladenen Probeabrechnungen — auch die gespeicherten. */
function entferneAbrechnungen(): void {
  zustand.dateien = []
  zustand.gewaehlt = []
  zustand.fehler = null
  zustand.patient = null
  zustand.dateimeldungen = []
  void window.ziffernlotse?.abrechnungen.loescheAlle().catch(() => {})
  rechne()
  zeichne()
}

interface Zeile {
  hinweis: Hinweis
  kategorie: Hinweiskategorie
  cent: number
  person: string
  erledigt: boolean
}

function zeilen(): Zeile[] {
  const namen = zustand.bestand?.namen
  return zustand.hinweise.flatMap((hinweis) => {
    const r = regel(hinweis.regel)
    if (!r) return []
    const name = namen?.get(hinweis.patientennummer)
    const person = hinweis.patientennummer
      ? [hinweis.patientennummer, name ? [name.name, name.vorname].filter(Boolean).join(', ') : ''].filter(Boolean).join(' · ')
      : 'Ganze Praxis'
    return [{ hinweis, kategorie: r.kategorie, cent: centVon(hinweis.punkte, hinweis.quartal), person, erledigt: zustand.erledigt.has(hinweis.schluessel) }]
  })
}

/** Zeilen in Zeitraum und Suche — mit den erledigten, auch wenn diese ausgeblendet sind. */
function zeilenImBlick(): Zeile[] {
  const gesucht = zustand.suche.trim().toLowerCase()
  return zeilen().filter(
    (z) => imZeitraum(z.hinweis, zustand.von, zustand.bis) && (!gesucht || z.person.toLowerCase().includes(gesucht) || z.hinweis.gop.includes(gesucht))
  )
}

function sichtbareZeilen(): Zeile[] {
  return zeilenImBlick().filter((z) => zustand.erledigteZeigen || !z.erledigt)
}

/** Abgehakt-Stand einer Menge von Vorschlägen; der Prozentwert wird abgerundet, damit 100 % nur bei wirklich allem steht. */
function stand(zs: Zeile[]): { gesamt: number; erledigt: number; offen: number; prozent: number; offenCent: number } {
  const erledigt = zs.filter((z) => z.erledigt).length
  const gesamt = zs.length
  return {
    gesamt,
    erledigt,
    offen: gesamt - erledigt,
    prozent: gesamt === 0 ? 0 : Math.floor((erledigt / gesamt) * 100),
    offenCent: zs.reduce((s, z) => s + (z.erledigt ? 0 : z.cent), 0),
  }
}

function balken(prozent: number, beschriftung: string): HTMLElement {
  const fuellung = h('span', { class: 'fuellung' })
  // Breite über das CSSOM, nicht als style-Attribut: Die Inhaltsrichtlinie (style-src 'self') sperrt Inline-Stile.
  fuellung.style.width = `${prozent}%`
  return h('span', { class: 'balken', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(prozent), 'aria-label': beschriftung }, fuellung)
}

/**
 * Fortschritt unter den Kacheln: wie viel der gewählten Arten schon abgehakt ist und wie viel offen bleibt.
 * Zählt auch ausgeblendete Erledigte mit, beachtet aber Kachelwahl, Datum und Suche — also genau den Ausschnitt, den man abarbeitet.
 */
function fortschritt(imBlick: Zeile[]): HTMLElement {
  const s = stand(imBlick.filter((z) => imFilter(z.kategorie)))
  const auswahl = zustand.filter.size === 0 ? 'Alle Vorschläge' : KATEGORIEN.filter((k) => zustand.filter.has(k)).map((k) => KATEGORIE_UEBERSCHRIFT[k]).join(' + ')
  const eingeschraenkt = [zustand.suche.trim() && 'Suche', (zustand.von || zustand.bis) && 'Datum'].filter(Boolean)
  return h(
    'div',
    { class: `fortschritt${s.gesamt > 0 && s.offen === 0 ? ' fertig' : ''}` },
    h(
      'div',
      { class: 'kopfzeile' },
      h('span', { class: 'fortschrittstitel' }, h('b', {}, `${s.prozent} % erledigt`), ` · ${auswahl}${eingeschraenkt.length ? ` (nach ${eingeschraenkt.join(' und ')})` : ''}`),
      h(
        'span',
        { class: 'zahlen' },
        s.gesamt === 0
          ? 'Keine Vorschläge in dieser Auswahl'
          : s.offen === 0
            ? `Alle ${s.gesamt.toLocaleString('de-DE')} abgehakt`
            : `${s.erledigt.toLocaleString('de-DE')} abgehakt · ${s.offen.toLocaleString('de-DE')} offen${s.offenCent > 0 ? ` (rund ${euro(s.offenCent)})` : ''}`
      )
    ),
    balken(s.prozent, `${s.prozent} Prozent erledigt`)
  )
}

function speichereCsv(): void {
  const feld = (wert: string) => `"${wert.replaceAll('"', '""')}"`
  const kopf = ['Art', 'Ziffer', 'Datum', 'Datum ist', 'Patientennummer', 'Name', 'Quartal', 'Hinweis', 'Regel', 'Fundstelle', 'Betrag (Näherung, Euro)', 'Erledigt']
  const namen = zustand.bestand?.namen
  const daten = zeilen().map((z) => {
    const r = regel(z.hinweis.regel)
    const name = namen?.get(z.hinweis.patientennummer)
    return [
      feld(KATEGORIE_UEBERSCHRIFT[z.kategorie]),
      `="${z.hinweis.gop}"`,
      feld(tageAusgeschrieben(z.hinweis)),
      feld(z.hinweis.tage?.length ? tagvorsatz(z.hinweis) : ''),
      z.hinweis.patientennummer ? `="${z.hinweis.patientennummer.replaceAll('"', '')}"` : feld('Praxisweit'),
      feld(name ? [name.name, name.vorname].filter(Boolean).join(', ') : ''),
      feld(quartalAlsText(z.hinweis.quartal)),
      feld(hinweistext(z.hinweis.regel, z.hinweis.gop, z.hinweis.angaben)),
      feld(r?.titel ?? z.hinweis.regel),
      feld(r?.fundstelle ?? ''),
      (z.cent / 100).toFixed(2).replace('.', ','),
      feld(z.erledigt ? 'ja' : ''),
    ].join(';')
  })
  const blob = new Blob([`﻿${[kopf.map(feld).join(';'), ...daten].join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' })
  const adresse = URL.createObjectURL(blob)
  const link = h('a', { href: adresse, download: `Ziffernlotse_${zustand.gewaehlt.join('_') || 'Ergebnis'}.csv` })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(adresse), 10_000)
}

function drucke(): void {
  for (const g of zeilenGruppen()) {
    zustand.offen.add(g)
    zustand.ganz.add(g)
  }
  zeichne()
  setTimeout(() => window.print(), 50)
}
function zeilenGruppen(): string[] {
  return [...new Set(zustand.hinweise.map((x) => x.regel))]
}

// ── Zeichnen ─────────────────────────────────────────────────────────────────

function wechsle(ansicht: Ansicht): void {
  zustand.ansicht = ansicht
  // Für „Beim Start öffnen: zuletzt benutzter Reiter".
  if (ansicht !== 'einstellungen') aendereEinstellungen({ ...einstellungen.werte, zuletzt: ansicht })
  zeichne()
  window.scrollTo(0, 0)
}

const seitentitel = (id: Reiterkennung) => h('div', { class: 'seitentitel' }, h('h1', {}, reiter(id).titel), h('p', { class: 'fuss' }, reiter(id).hinweis))

/**
 * Was jeder Reiter zeichnet. Ein neuer Reiter braucht hier einen Eintrag (und
 * seinen in `programmoberflaeche.ts`) — TypeScript meldet, wenn einer fehlt.
 */
const ANSICHTEN: Record<Reiterkennung, () => { abschnitte: (HTMLElement | null)[]; fenster?: HTMLDialogElement | null }> = {
  pruefung: () => ({
    abschnitte: [
      seitentitel('pruefung'),
      h(
        'div',
        { class: 'sicher' },
        h('span', { 'aria-hidden': 'true' }, '🔒'),
        h('div', {}, h('strong', {}, 'Alles bleibt auf diesem Rechner'), 'Die Probeabrechnung wird hier gelesen und ausgewertet und verlässt den Rechner nicht. Gespeichert werden — nur auf diesem Rechner — die Haken „erledigt“, die Zifferneingabe und, wenn eingeschaltet, die geladenen Probeabrechnungen. Nach außen geht die Frage, ob es eine neuere Fassung gibt — ohne Daten. Und, nur auf Knopfdruck in der Zifferneingabe, der Text einer KI-Frage.')
      ),
      dateikarte(),
      ergebnis(),
    ],
  }),
  ziffern: () => ziffernansicht(zustand.bestand),
  regelwerk: () => ({ abschnitte: [seitentitel('regelwerk'), regelwerk()] }),
}

function dateikarte(): HTMLElement {
  const feld = h('input', {
    type: 'file',
    multiple: true,
    accept: '.con,.CON',
    hidden: true,
    'aria-label': 'Probeabrechnungen auswählen',
    change: (e) => {
      const ziel = e.target as HTMLInputElement
      if (ziel.files) void lies(ziel.files)
      ziel.value = ''
    },
  })
  const ablage = h(
    'div',
    {
      class: 'ablage',
      dragover: (e) => {
        e.preventDefault()
        ablage.classList.add('zieht')
      },
      dragleave: () => ablage.classList.remove('zieht'),
      drop: (e) => {
        e.preventDefault()
        ablage.classList.remove('zieht')
        const dateien = (e as DragEvent).dataTransfer?.files
        if (dateien && !zustand.liest) void lies(dateien)
      },
    },
    h('p', {}, zustand.liest ? 'Lese …' : '.CON-Dateien aus InterARZT hierher ziehen oder auswählen.'),
    feld,
    h('button', { class: 'knopf haupt', disabled: zustand.liest, click: () => feld.click() }, zustand.dateien.length > 0 ? 'Weitere Dateien hinzufügen' : 'Dateien auswählen'),
    zustand.dateien.length > 0 &&
      h(
        'button',
        {
          class: 'knopf',
          disabled: zustand.liest,
          click: entferneAbrechnungen,
        },
        'Alle entfernen'
      )
  )

  const karte = h(
    'section',
    { class: 'karte dateien' },
    h('h2', {}, '1 · Probeabrechnung laden'),
    h('p', { class: 'hinweis' }, 'Das laufende Quartal und mindestens die drei Quartale davor — vier Dateien oder mehr. Geprüft wird immer nur das jüngste Quartal; die älteren sind die Vorgeschichte, mit der die Regeln zu Chronikerpauschale, Vorsorge-Fristen und Krankheitsfall urteilen.'),
    ablage
  )
  if (zustand.fehler) karte.append(h('p', { class: 'fehler', role: 'alert' }, zustand.fehler))
  for (const meldung of zustand.dateimeldungen) karte.append(h('p', { class: 'vorschau', role: 'status' }, meldung))

  const b = zustand.bestand
  if (b) {
    const herkunft = new Map<Quartal, GeleseneDatei>()
    for (const d of zustand.dateien) for (const q of d.inhalt.quartale) herkunft.set(q, d)
    karte.append(
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, h('th', { class: 'b-quartal' }, 'Quartal'), h('th', {}, 'Datei'), h('th', { class: 'b-stand' }, 'Stand'), h('th', { class: 'zahl b-faelle' }, 'Fälle'), h('th', { class: 'b-pruefen' }, 'Rolle'))),
        h(
          'tbody',
          {},
          ...b.quartale.map((q) =>
            h(
              'tr',
              {},
              h('td', {}, h('b', {}, quartalAlsText(q))),
              h('td', { class: 'dateiname' }, herkunft.get(q)?.name ?? ''),
              h('td', { class: 'stand' }, herkunft.get(q) ? dateistandText(herkunft.get(q)!.name, herkunft.get(q)!.geaendert) : ''),
              h('td', { class: 'zahl' }, b.faelleIm(q).length.toLocaleString('de-DE')),
              h('td', {}, zustand.gewaehlt.includes(q) ? h('span', { class: 'rolle prueft' }, 'wird geprüft') : h('span', { class: 'rolle' }, 'Vorgeschichte'))
            )
          )
        )
      )
    )
    const fehlend = zustand.gewaehlt[0] ? fehlendeVorquartale(b, zustand.gewaehlt[0]) : []
    if (fehlend.length > 0) {
      karte.append(
        h('p', { class: 'warnung', role: 'status' }, `Für die Prüfung von ${quartalAlsText(zustand.gewaehlt[0])} fehlt die Vorgeschichte: ${fehlend.map(quartalAlsText).join(', ')}. Bitte diese ${fehlend.length === 1 ? 'Datei' : 'Dateien'} hinzufügen — bis dahin melden die Regeln, die zurückblicken (Chronikerpauschale, Vorsorge-Fristen, Krankheitsfall), weniger. Sie raten nicht.`)
      )
    } else if (zustand.gewaehlt[0]) {
      karte.append(h('p', { class: 'erfolg' }, `Geprüft wird ${quartalAlsText(zustand.gewaehlt[0])} mit vollständiger Vorgeschichte (${b.quartale.length} Quartale geladen). Zu den älteren Quartalen gibt es keine Vorschläge.`))
    }
    karte.append(
      h(
        'p',
        { class: 'fuss oben' },
        !window.ziffernlotse
          ? ''
          : einstellungen.werte.abrechnungenSpeichern
            ? 'Die Dateien sind auf diesem Rechner gespeichert und beim nächsten Start wieder da. Eine neuere Fassung desselben Quartals ersetzt die gespeicherte. Abschalten und löschen: Einstellungen → Daten.'
            : 'Die Dateien werden nicht gespeichert — nach dem Schließen sind sie weg (Einstellungen → Daten).'
      )
    )
    if (b.uebersprungen > 0) karte.append(h('p', { class: 'fuss oben' }, `${b.uebersprungen} Schein(e) aus Notfalldienst, Vertretung oder belegärztlicher Behandlung wurden nicht geprüft.`))
    for (const w of new Set(b.warnungen)) karte.append(h('p', { class: 'fuss' }, w))
  }
  return karte
}

function ergebnis(): HTMLElement | null {
  if (!zustand.bestand || zustand.gewaehlt.length === 0) return null
  const alle = zeilen()
  const imBlick = zeilenImBlick()
  const sichtbar = imBlick.filter((z) => zustand.erledigteZeigen || !z.erledigt)
  const karte = h(
    'section',
    {},
    h('div', { class: 'karte eng' }, h('h2', {}, '2 · Optimierung der Ziffern'), h('p', { class: 'hinweis ohne' }, `${alle.length.toLocaleString('de-DE')} Vorschläge für ${zustand.gewaehlt.map(quartalAlsText).join(', ')} — rot entfernen, grün fehlt, gelb prüfen, lila Potenzial.`))
  )
  if (alle.length === 0) {
    karte.append(h('p', { class: 'karte' }, 'Die Prüfung hat nichts zu beanstanden und nichts vorzuschlagen.'))
    return karte
  }

  const summe = (k: Hinweiskategorie) => {
    const z = sichtbar.filter((x) => x.kategorie === k)
    return { anzahl: z.length, cent: z.reduce((s, x) => s + x.cent, 0) }
  }

  karte.append(
    h(
      'div',
      { class: 'kacheln', role: 'group', 'aria-label': 'Nach Art filtern' },
      ...KATEGORIEN.map((k) => {
        const s = summe(k)
        const st = stand(imBlick.filter((z) => z.kategorie === k))
        const aktiv = zustand.filter.has(k)
        return h(
          'button',
          {
            class: `kachel ${k}${zustand.filter.size > 0 && !aktiv ? ' blass' : ''}`,
            'aria-pressed': String(aktiv),
            click: () => {
              if (aktiv) zustand.filter.delete(k)
              else zustand.filter.add(k)
              zeichne()
            },
          },
          h('span', { class: 'titel' }, KATEGORIE_UEBERSCHRIFT[k]),
          h('span', { class: 'zahl' }, s.anzahl.toLocaleString('de-DE')),
          h('span', { class: 'betrag' }, s.cent > 0 ? `rund ${euro(s.cent)}` : 'ohne Betrag'),
          st.gesamt > 0 && h('span', { class: 'kachelstand' }, balken(st.prozent, `${KATEGORIE_UEBERSCHRIFT[k]}: ${st.prozent} Prozent erledigt`), h('span', {}, st.offen === 0 ? 'alles erledigt' : `${st.prozent} % · ${st.offen.toLocaleString('de-DE')} offen`))
        )
      })
    )
  )
  karte.append(fortschritt(imBlick))
  // Mehrere Kacheln lassen sich zugleich wählen; wer gewählt hat, soll mit einem Griff zurück zu allen.
  if (zustand.filter.size > 0) {
    karte.append(
      h(
        'div',
        { class: 'leiste' },
        h('span', { class: 'beschriftung' }, `Gezeigt: ${KATEGORIEN.filter((k) => zustand.filter.has(k)).map((k) => KATEGORIE_UEBERSCHRIFT[k]).join(' + ')} — weitere Kacheln antippen, um sie dazuzunehmen.`),
        h('button', { class: 'knopf', click: () => { zustand.filter.clear(); zeichne() } }, 'Alle zeigen')
      )
    )
  }

  const suchfeld = h('input', {
    type: 'search',
    id: 'suche',
    // Kann einen Namen enthalten — auf dem Bildschirmfoto einer Meldung unkenntlich (meldung.ts).
    'data-geheim': true,
    placeholder: 'Patientennummer, Name oder Ziffer',
    'aria-label': 'In der Liste suchen',
    value: zustand.suche,
    input: (e) => {
      zustand.suche = (e.target as HTMLInputElement).value
      zeichne('suche')
    },
  })
  karte.append(
    h(
      'div',
      { class: 'leiste' },
      suchfeld,
      datumsfilter(),
      h(
        'label',
        { class: 'schalter' },
        h('input', {
          type: 'checkbox',
          checked: zustand.erledigteZeigen,
          change: (e) => {
            zustand.erledigteZeigen = (e.target as HTMLInputElement).checked
            zeichne()
          },
        }),
        'Erledigte zeigen'
      ),
      h('button', { class: 'knopf', click: speichereCsv }, 'Als CSV speichern'),
      h('button', { class: 'knopf', click: drucke }, 'Drucken')
    )
  )

  // Zwei Blicke auf dieselben Vorschläge: nach Regel — oder je Patient, zum Abarbeiten in InterARZT.
  const gliederung = (wert: 'regel' | 'patient', titel: string) =>
    h(
      'button',
      {
        class: 'knopf',
        'aria-pressed': String(zustand.gliederung === wert),
        click: () => {
          zustand.gliederung = wert
          zeichne()
        },
      },
      titel
    )
  // Gleich unter der Suche, vor den Listen: Wer gesucht wird und keinen Vorschlag hat, soll nicht erst ganz unten auftauchen.
  karte.append(suchauskunft())
  karte.append(h('div', { class: 'leiste', role: 'group', 'aria-label': 'Gliederung der Liste' }, h('span', { class: 'beschriftung' }, 'Anzeigen'), gliederung('regel', 'Nach Regel'), gliederung('patient', 'Nach Patient')))

  if (zustand.gliederung === 'patient') {
    karte.append(patientenliste(sichtbar))
    karte.append(fusszeile())
    return karte
  }

  for (const k of KATEGORIEN) {
    if (!imFilter(k)) continue
    const gruppen = new Map<string, Zeile[]>()
    for (const z of sichtbar) if (z.kategorie === k) gruppen.set(z.hinweis.regel, [...(gruppen.get(z.hinweis.regel) ?? []), z])
    const sortiert = [...gruppen.entries()]
      .map(([regelId, zs]) => ({ regelId, zs: zs.sort((a, b) => b.cent - a.cent || a.person.localeCompare(b.person, 'de', { numeric: true })), cent: zs.reduce((s, z) => s + z.cent, 0) }))
      .sort((a, b) => b.cent - a.cent || b.zs.length - a.zs.length)
    const s = summe(k)

    const abschnitt = h(
      'section',
      { class: 'gruppe' },
      h(
        'header',
        { class: k },
        h('div', { class: 'zeile' }, h('h3', {}, `${KATEGORIE_UEBERSCHRIFT[k]} (${s.anzahl.toLocaleString('de-DE')})`), s.cent > 0 && h('span', { class: 'summe' }, `rund ${euro(s.cent)}`)),
        h('p', {}, KATEGORIE_ERKLAERUNG[k])
      )
    )
    if (sortiert.length === 0) abschnitt.append(h('p', { class: 'leer' }, zustand.suche || zustand.von || zustand.bis ? 'Kein Treffer zu Suche und Datum.' : 'Nichts gefunden.'))

    for (const g of sortiert) {
      const r = regel(g.regelId)
      const alleZeigen = zustand.ganz.has(g.regelId)
      const gezeigt = alleZeigen ? g.zs : g.zs.slice(0, ZEILEN_ZUERST)
      const offen = zustand.offen.has(g.regelId) || Boolean(zustand.suche)
      const klappe = h(
        'details',
        { class: `klappe ${k}`, open: offen, toggle: (e) => ((e.target as HTMLDetailsElement).open ? zustand.offen.add(g.regelId) : zustand.offen.delete(g.regelId)) },
        h(
          'summary',
          {},
          h('span', { class: 'punkt' }),
          h('span', { class: 'name' }, h('b', {}, r?.titel ?? g.regelId), h('span', {}, r?.fundstelle ?? '')),
          h('span', { class: 'anzahl' }, h('b', {}, `${g.zs.length.toLocaleString('de-DE')}×`), g.cent > 0 && h('span', {}, euro(g.cent))),
          h('span', { class: 'pfeil', 'aria-hidden': 'true' }, '▾')
        ),
        h(
          'div',
          { class: 'zeilen' },
          ...gezeigt.map((z) =>
            h(
              'div',
              { class: `zeile-h${z.erledigt ? ' erledigt' : ''}` },
              h('input', {
                type: 'checkbox',
                checked: z.erledigt,
                'aria-label': `${z.hinweis.gop} bei ${z.person} erledigt`,
                title: 'Erledigt',
                change: (e) => {
                  if ((e.target as HTMLInputElement).checked) zustand.erledigt.add(z.hinweis.schluessel)
                  else zustand.erledigt.delete(z.hinweis.schluessel)
                  merkeErledigt()
                  zeichne()
                },
              }),
              zifferknopf(z.hinweis.gop, k),
              h(
                'span',
                {},
                z.hinweis.patientennummer
                  ? h('button', { class: 'person personknopf', 'data-geheim': true, title: 'Alle Ziffern dieser Person zeigen', click: () => oeffnePatient(z.hinweis.patientennummer) }, z.person)
                  : h('span', { class: 'person', 'data-geheim': true }, z.person),
                h('span', { class: 'text' }, hinweistext(z.hinweis.regel, z.hinweis.gop, z.hinweis.angaben)),
                wann(z.hinweis)
              ),
              h('span', { class: 'geld' }, z.cent > 0 ? euro(z.cent) : '', h('small', {}, quartalAlsText(z.hinweis.quartal)))
            )
          )
        )
      )
      if (!alleZeigen && g.zs.length > ZEILEN_ZUERST) {
        klappe.append(
          h(
            'button',
            {
              class: 'mehr',
              click: () => {
                zustand.ganz.add(g.regelId)
                zustand.offen.add(g.regelId)
                zeichne()
              },
            },
            `Alle ${g.zs.length.toLocaleString('de-DE')} anzeigen`
          )
        )
      }
      abschnitt.append(klappe)
    }
    karte.append(abschnitt)
  }

  karte.append(fusszeile())
  return karte
}

/** „von – bis": zeigt nur Vorschläge, deren Leistungstag im Zeitraum liegt. */
function datumsfilter(): HTMLElement {
  const grenzen = zustand.gewaehlt.length > 0 ? { min: quartalsbeginn(zustand.gewaehlt[0]), max: letzterTag(zustand.gewaehlt.at(-1)!) } : {}
  const feld = (id: 'von' | 'bis', titel: string) =>
    h('input', {
      id: `datum-${id}`,
      type: 'date',
      'aria-label': `Leistungstag ${titel}`,
      value: zustand[id],
      ...grenzen,
      change: (e) => {
        zustand[id] = (e.target as HTMLInputElement).value
        // Vertauschte Grenzen ordnen, statt eine leere Liste zu zeigen.
        if (zustand.von && zustand.bis && zustand.von > zustand.bis) [zustand.von, zustand.bis] = [zustand.bis, zustand.von]
        zeichne(`datum-${id}`)
      },
    })
  return h(
    'span',
    { class: 'datumsfilter', role: 'group', 'aria-label': 'Nach Datum filtern' },
    h('span', { class: 'beschriftung' }, 'Datum'),
    feld('von', 'von'),
    h('span', { 'aria-hidden': 'true' }, '–'),
    feld('bis', 'bis'),
    (zustand.von || zustand.bis) &&
      h(
        'button',
        {
          class: 'knopf klein',
          'aria-label': 'Datumsfilter aufheben',
          title: 'Datumsfilter aufheben',
          click: () => {
            zustand.von = ''
            zustand.bis = ''
            zeichne('datum-von')
          },
        },
        '✕'
      )
  )
}

const letzterTag = (quartal: Quartal) => new Date(Date.parse(quartalsbeginn(verschiebeQuartal(quartal, 1))) - 86_400_000).toISOString().slice(0, 10)

/** Die Ziffer als Knopf: Ein Klick legt sie in die Zwischenablage — zum Einfügen in InterARZT. */
function zifferknopf(gop: string, kategorie: Hinweiskategorie): HTMLElement {
  const knopf = h(
    'button',
    {
      class: `ziffer ${kategorie} zifferknopf`,
      title: `${gop} kopieren`,
      'aria-label': `Ziffer ${gop} kopieren`,
      click: (e) => {
        e.stopPropagation()
        void inZwischenablage(gop).then((gelungen) => {
          // Die Rückmeldung steht kurz auf dem Knopf selbst — ohne die Liste neu zu zeichnen.
          knopf.textContent = gelungen ? 'kopiert' : 'Fehler'
          knopf.classList.add('gemeldet')
          setTimeout(() => {
            knopf.textContent = gop
            knopf.classList.remove('gemeldet')
          }, 1100)
        })
      },
    },
    gop
  )
  return knopf
}

/**
 * „Abgerechnet am 05.10.", „Eintragen am 02.11." oder „Eintragstag offen · in
 * Frage 05.10., 02.11." — leer bei praxisweiten Hinweisen. Der Tag zum
 * Eintragen ist hervorgehoben: Er ist eine Anweisung, kein Hinweis auf den
 * letzten Kontakt.
 */
function wann(hinweis: Hinweis): HTMLElement | null {
  const text = tagetext(hinweis)
  const klasse = hinweis.tagbezug === 'eintragen' ? 'wann eintragen' : 'wann'
  return text ? h('span', { class: klasse, title: tageAusgeschrieben(hinweis) }, `${tagvorsatz(hinweis)} ${text}`) : null
}

function fusszeile(): HTMLElement {
  return h(
    'p',
    { class: 'fuss' },
    `Beträge: Punkte mal Orientierungswert, ohne regionale Zu- und Abschläge. „${KATEGORIE_TITEL.NACHTRAGEN}“ und „${KATEGORIE_TITEL.POTENZIAL}“ sind Vorschläge — abrechnen lässt sich nur, was erbracht und in der Akte dokumentiert ist.`
  )
}

// ── Je Patient ───────────────────────────────────────────────────────────────

interface Patient {
  nummer: string
  name: string
  zeilen: Zeile[]
  offen: number
  cent: number
}

/** Bündelt Zeilen je Patientennummer; praxisweite Hinweise gehören zu niemandem. */
function patientenAus(zs: Zeile[]): Patient[] {
  const namen = zustand.bestand?.namen
  const je = new Map<string, Patient>()
  for (const z of zs) {
    const nummer = z.hinweis.patientennummer
    if (!nummer) continue
    let p = je.get(nummer)
    if (!p) {
      const n = namen?.get(nummer)
      p = { nummer, name: n ? [n.name, n.vorname].filter(Boolean).join(', ') : '', zeilen: [], offen: 0, cent: 0 }
      je.set(nummer, p)
    }
    p.zeilen.push(z)
    if (!z.erledigt) {
      p.offen++
      p.cent += z.cent
    }
  }
  const nachName = (a: Patient, b: Patient) => (a.name || '\uffff').localeCompare(b.name || '\uffff', 'de') || a.nummer.localeCompare(b.nummer, 'de', { numeric: true })
  const ordnung: Record<typeof zustand.reihenfolge, (a: Patient, b: Patient) => number> = {
    offen: (a, b) => b.offen - a.offen || b.cent - a.cent || nachName(a, b),
    betrag: (a, b) => b.cent - a.cent || nachName(a, b),
    name: nachName,
    nummer: (a, b) => a.nummer.localeCompare(b.nummer, 'de', { numeric: true }),
  }
  return [...je.values()].sort(ordnung[zustand.reihenfolge])
}

/** Ob eine Art durch die gewählten Kacheln durchkommt; ohne Wahl kommen alle durch. */
function imFilter(k: Hinweiskategorie): boolean {
  return zustand.filter.size === 0 || zustand.filter.has(k)
}

/** Die Patienten in der Reihenfolge, in der die Liste sie gerade zeigt — für „Nächster". */
function sichtbarePatienten(): Patient[] {
  return patientenAus(sichtbareZeilen().filter((z) => imFilter(z.kategorie)))
}

/** Wie viele Personen die Auskunft höchstens zeigt — mehr heißt: genauer suchen. */
const AUSKUNFT_HOECHSTENS = 30

/**
 * Personen, die die Suche trifft, die aber in der Liste fehlen — mit dem Grund:
 * geprüft und ohne Vorschlag, nur in der Vorgeschichte, alles abgehakt, außerhalb
 * des Datumsfilters. Die Liste zeigt Vorschläge, keine Personen; ohne diese
 * Auskunft sähe „in Ordnung" aus wie „steht nicht in der Datei".
 */
function suchauskunft(): HTMLElement | '' {
  const pruefquartal = zustand.gewaehlt[0]
  if (!zustand.bestand || !pruefquartal) return ''
  const personen = suchePersonen({
    bestand: zustand.bestand,
    pruefquartal,
    suche: zustand.suche,
    hinweise: zustand.hinweise,
    istErledigt: (hinweis) => zustand.erledigt.has(hinweis.schluessel),
    erledigteSichtbar: zustand.erledigteZeigen,
    von: zustand.von,
    bis: zustand.bis,
  })
  if (personen.length === 0) return ''

  const zusatz = (p: Suchperson): string => {
    if (p.grund === 'nur-vorgeschichte') return `Zuletzt in ${p.quartale.slice(0, 3).map(quartalAlsText).join(', ')} — zu älteren Quartalen gibt es keine Vorschläge.`
    if (p.grund === 'alles-erledigt') return `${p.verborgen} ${p.verborgen === 1 ? 'Vorschlag ist' : 'Vorschläge sind'} abgehakt und ausgeblendet.`
    if (p.grund === 'ausserhalb-datum') return `${p.verborgen} ${p.verborgen === 1 ? 'Vorschlag liegt' : 'Vorschläge liegen'} an anderen Tagen.`
    if (p.grund === 'ohne-vorschlag') return `Schein in ${quartalAlsText(pruefquartal)} geprüft, nichts zu beanstanden und nichts vorzuschlagen.`
    return 'Solche Scheine prüft das Programm nicht.'
  }
  const abhilfe = (p: Suchperson): HTMLElement | null => {
    if (p.grund === 'alles-erledigt') {
      return h(
        'button',
        {
          class: 'knopf klein',
          click: () => {
            zustand.erledigteZeigen = true
            zeichne('suche')
          },
        },
        'Erledigte zeigen'
      )
    }
    if (p.grund === 'ausserhalb-datum') {
      return h(
        'button',
        {
          class: 'knopf klein',
          click: () => {
            zustand.von = ''
            zustand.bis = ''
            zeichne('suche')
          },
        },
        'Datumsfilter aufheben'
      )
    }
    return null
  }

  return h(
    'section',
    { class: 'karte auskunft', 'aria-label': 'Weitere Personen zur Suche' },
    h('h2', {}, `Zur Suche in der Datei, aber nicht in der Liste (${personen.length.toLocaleString('de-DE')})`),
    h('p', { class: 'hinweis' }, 'Die Liste zeigt Vorschläge. Diese Personen stehen in den geladenen Dateien, haben aber gerade keinen sichtbaren — hier steht, warum.'),
    h(
      'ul',
      { class: 'auskunftsliste' },
      ...personen.slice(0, AUSKUNFT_HOECHSTENS).map((p) =>
        h(
          'li',
          {},
          h('span', { class: `grund ${p.grund}` }, SUCHGRUND_TEXT[p.grund]),
          h('span', { class: 'was' }, h('button', { class: 'person personknopf', 'data-geheim': true, title: 'Abgerechnete Ziffern dieser Person zeigen', click: () => oeffnePatient(p.nummer) }, [p.nummer, p.name].filter(Boolean).join(' · ')), h('span', {}, zusatz(p))),
          abhilfe(p)
        )
      )
    ),
    personen.length > AUSKUNFT_HOECHSTENS ? h('p', { class: 'fuss oben' }, `… und ${(personen.length - AUSKUNFT_HOECHSTENS).toLocaleString('de-DE')} weitere. Bitte genauer suchen.`) : null
  )
}

/** Das Fenster zu einer Person ohne Vorschlag: was im geprüften Quartal abgerechnet ist — oder wo ihr letzter Schein liegt. */
function fensterOhneVorschlag(nummer: string): HTMLDialogElement {
  const b = zustand.bestand!
  const pruefquartal = zustand.gewaehlt[0]
  const name = b.namen.get(nummer)
  const fall = pruefquartal ? b.fall(nummer, pruefquartal) : undefined
  const frueher = b.quartale.filter((q) => q !== pruefquartal && b.fall(nummer, q)).sort().reverse()
  const geburt = fall?.geburtsdatum ?? frueher.map((q) => b.fall(nummer, q)?.geburtsdatum).find(Boolean)

  const fenster = h(
    'dialog',
    {
      class: 'patient',
      'aria-labelledby': 'patient-titel',
      close: () => {
        zustand.patient = null
      },
      click: (e) => {
        if (e.target === fenster) fenster.close()
      },
    },
    h(
      'header',
      {},
      h('div', {}, h('h2', { id: 'patient-titel', 'data-geheim': true }, name ? [name.name, name.vorname].filter(Boolean).join(', ') : `Patientennummer ${nummer}`), h('p', { 'data-geheim': true }, `Patientennummer ${nummer}`, geburt ? ` · geboren ${geburt.split('-').reverse().join('.')}` : '')),
      h('button', { class: 'knopf', click: () => void kopiere(nummer) }, zustand.kopiert ? 'Kopiert ✓' : zustand.kopierfehler ? 'Kopieren nicht möglich' : 'Nummer kopieren'),
      h('button', { class: 'knopf', 'aria-label': 'Schließen', click: () => fenster.close() }, '✕')
    ),
    h(
      'p',
      { class: 'stand' },
      fall
        ? `Keine Vorschläge — der Schein in ${quartalAlsText(pruefquartal)} ist geprüft und unauffällig.`
        : frueher.length > 0
          ? `Kein Schein im geprüften Quartal ${quartalAlsText(pruefquartal)}. Zuletzt in ${quartalAlsText(frueher[0])}.`
          : 'Zu dieser Person wurde kein Schein geprüft.'
    )
  )

  const inhalt = h('div', { class: 'inhalt' })
  const quartal = fall ? pruefquartal : frueher[0]
  const gezeigt = quartal ? b.fall(nummer, quartal) : undefined
  if (gezeigt && quartal) {
    const jeTag = new Map<string, Map<string, number>>()
    for (const l of gezeigt.leistungen) {
      const tag = jeTag.get(l.datum) ?? new Map<string, number>()
      tag.set(l.gop, (tag.get(l.gop) ?? 0) + l.anzahl)
      jeTag.set(l.datum, tag)
    }
    inhalt.append(
      h(
        'section',
        { class: 'gruppe' },
        h('header', {}, h('div', { class: 'zeile' }, h('h3', {}, `Abgerechnet in ${quartalAlsText(quartal)}${fall ? '' : ' (Vorgeschichte)'}`))),
        h(
          'div',
          { class: 'zeilen' },
          ...[...jeTag.keys()].sort().map((tag) =>
            h(
              'div',
              { class: 'zeile-h abgerechnet' },
              h('span', { class: 'tag' }, tag.split('-').reverse().join('.')),
              h('span', { class: 'ziffernreihe' }, ...[...jeTag.get(tag)!].sort(([x], [y]) => x.localeCompare(y)).map(([gop, anzahl]) => h('span', { class: 'ziffer neutral' }, anzahl > 1 ? `${anzahl} × ${gop}` : gop)))
            )
          )
        )
      )
    )
  }
  fenster.append(inhalt, h('footer', {}, h('span', { class: 'ort' }, ''), h('button', { class: 'knopf haupt', click: () => fenster.close() }, 'Schließen')))
  return fenster
}

function oeffnePatient(nummer: string): void {
  if (!zustand.patient || !zustand.reihe.includes(nummer)) {
    const reihe = sichtbarePatienten().map((p) => p.nummer)
    zustand.reihe = reihe.includes(nummer) ? reihe : [nummer, ...reihe]
  }
  zustand.patient = nummer
  zustand.kopiert = false
  zustand.kopierfehler = false
  zeichne()
}

function zaehlmarken(zs: Zeile[]): HTMLElement {
  return h(
    'span',
    { class: 'marken' },
    ...KATEGORIEN.map((k) => {
      const n = zs.filter((z) => z.kategorie === k && !z.erledigt).length
      return n > 0 && h('span', { class: `marke ${k}`, title: KATEGORIE_UEBERSCHRIFT[k] }, `${n} ${KATEGORIE_TITEL[k]}`)
    })
  )
}

function patientenliste(sichtbar: Zeile[]): HTMLElement {
  const patienten = patientenAus(sichtbar.filter((z) => imFilter(z.kategorie)))
  const praxis = sichtbar.filter((z) => !z.hinweis.patientennummer && imFilter(z.kategorie))

  const wahl = h(
    'select',
    {
      'aria-label': 'Reihenfolge',
      change: (e) => {
        zustand.reihenfolge = (e.target as HTMLSelectElement).value as typeof zustand.reihenfolge
        zeichne()
      },
    },
    ...(
      [
        ['offen', 'Meiste offene Vorschläge zuerst'],
        ['betrag', 'Höchster Betrag zuerst'],
        ['name', 'Nach Name'],
        ['nummer', 'Nach Patientennummer'],
      ] as const
    ).map(([wert, titel]) => h('option', { value: wert, selected: zustand.reihenfolge === wert }, titel))
  )

  const abschnitt = h(
    'section',
    { class: 'gruppe' },
    h(
      'header',
      { class: 'neutral' },
      h('div', { class: 'zeile' }, h('h3', {}, `Patienten (${patienten.length.toLocaleString('de-DE')})`), wahl),
      h('p', {}, 'Ein Klick öffnet alle Ziffern dieser Person — einmal in InterARZT suchen, alles abarbeiten.')
    )
  )
  if (patienten.length === 0) abschnitt.append(h('p', { class: 'leer' }, zustand.suche || zustand.von || zustand.bis ? 'Kein Treffer zu Suche und Datum.' : 'Nichts gefunden.'))

  const alleZeigen = zustand.ganz.has('patienten')
  for (const p of alleZeigen ? patienten : patienten.slice(0, 100)) {
    abschnitt.append(
      h(
        'button',
        { class: `patientzeile${p.offen === 0 ? ' erledigt' : ''}`, click: () => oeffnePatient(p.nummer) },
        h('span', { class: 'wer', 'data-geheim': true }, h('b', {}, p.name || `Patientennummer ${p.nummer}`), h('span', {}, p.name ? `Nr. ${p.nummer}` : '')),
        zaehlmarken(p.zeilen),
        h('span', { class: 'anzahl' }, h('b', {}, p.offen === 0 ? 'erledigt' : `${p.offen} offen`), p.cent > 0 && h('span', {}, euro(p.cent))),
        h('span', { class: 'pfeil', 'aria-hidden': 'true' }, '›')
      )
    )
  }
  if (!alleZeigen && patienten.length > 100) {
    abschnitt.append(
      h(
        'button',
        {
          class: 'mehr',
          click: () => {
            zustand.ganz.add('patienten')
            zeichne()
          },
        },
        `Alle ${patienten.length.toLocaleString('de-DE')} anzeigen`
      )
    )
  }

  const huelle = h('div', {}, abschnitt)
  if (praxis.length > 0) {
    huelle.append(
      h(
        'section',
        { class: 'gruppe' },
        h('header', { class: 'neutral' }, h('div', { class: 'zeile' }, h('h3', {}, `Ganze Praxis (${praxis.length})`)), h('p', {}, 'Hinweise, die nicht zu einer einzelnen Person gehören.')),
        h('div', { class: 'zeilen' }, ...praxis.map((z) => hinweiszeile(z, false)))
      )
    )
  }
  return huelle
}

/** Eine Hinweiszeile mit Haken — im Patientenfenster und bei den praxisweiten Hinweisen. */
function hinweiszeile(z: Zeile, mitRegel: boolean): HTMLElement {
  const r = regel(z.hinweis.regel)
  return h(
    'div',
    { class: `zeile-h${z.erledigt ? ' erledigt' : ''}` },
    h('input', {
      type: 'checkbox',
      checked: z.erledigt,
      'aria-label': `${z.hinweis.gop} erledigt`,
      title: 'Erledigt',
      change: (e) => {
        if ((e.target as HTMLInputElement).checked) zustand.erledigt.add(z.hinweis.schluessel)
        else zustand.erledigt.delete(z.hinweis.schluessel)
        merkeErledigt()
        zeichne()
      },
    }),
    zifferknopf(z.hinweis.gop, z.kategorie),
    h('span', {}, mitRegel && h('span', { class: 'person' }, r?.titel ?? z.hinweis.regel), h('span', { class: 'text' }, hinweistext(z.hinweis.regel, z.hinweis.gop, z.hinweis.angaben)), wann(z.hinweis)),
    h('span', { class: 'geld' }, z.cent > 0 ? euro(z.cent) : '', h('small', {}, quartalAlsText(z.hinweis.quartal)))
  )
}

/** Legt Text in die Zwischenablage; sagt, ob es gelungen ist. */
async function inZwischenablage(text: string): Promise<boolean> {
  let gelungen = false
  try {
    await navigator.clipboard.writeText(text)
    gelungen = true
  } catch {
    // Der alte Weg über ein unsichtbares Feld. Es muss IM offenen Fenster
    // liegen: Alles außerhalb eines modalen Dialogs lässt sich nicht markieren.
    const feld = h('textarea', { class: 'unsichtbar', readonly: true }, text)
    ;(document.querySelector('dialog[open]') ?? document.body).append(feld)
    feld.focus()
    feld.select()
    try {
      gelungen = document.execCommand('copy')
    } catch {
      gelungen = false
    }
    feld.remove()
  }
  return gelungen
}

async function kopiere(text: string): Promise<void> {
  const gelungen = await inZwischenablage(text)
  // „Kopiert" steht nur da, wenn es stimmt.
  zustand.kopiert = gelungen
  zustand.kopierfehler = !gelungen
  zeichne()
}

/**
 * Das Fenster zu einer Person: alle ihre Ziffern auf einen Blick.
 *
 * Zeigt ALLE Vorschläge der Person — auch die, die Filter oder Suche in der
 * Liste gerade ausblenden. Wer die Akte einmal offen hat, soll alles sehen.
 */
function patientenfenster(): HTMLDialogElement | null {
  const nummer = zustand.patient
  if (!nummer || !zustand.bestand) return null
  const alle = zeilen().filter((z) => z.hinweis.patientennummer === nummer)
  // Aus der Auskunft zur Suche: eine Person ohne (sichtbaren) Vorschlag.
  if (alle.length === 0) return fensterOhneVorschlag(nummer)
  const name = zustand.bestand.namen.get(nummer)
  const geburt = zustand.gewaehlt.map((q) => zustand.bestand!.fall(nummer, q)?.geburtsdatum).find(Boolean)
  const offen = alle.filter((z) => !z.erledigt)

  const reihe = zustand.reihe
  const stelle = reihe.indexOf(nummer)
  const davor = stelle > 0 ? reihe[stelle - 1] : null
  const danach = stelle >= 0 && stelle < reihe.length - 1 ? reihe[stelle + 1] : null

  const fenster = h(
    'dialog',
    {
      class: 'patient',
      'aria-labelledby': 'patient-titel',
      close: () => {
        zustand.patient = null
      },
      // Klick neben das Fenster schließt es.
      click: (e) => {
        if (e.target === fenster) fenster.close()
      },
    },
    h(
      'header',
      {},
      h(
        'div',
        {},
        h('h2', { id: 'patient-titel', 'data-geheim': true }, name ? [name.name, name.vorname].filter(Boolean).join(', ') : `Patientennummer ${nummer}`),
        h('p', { 'data-geheim': true }, `Patientennummer ${nummer}`, geburt ? ` · geboren ${geburt.split('-').reverse().join('.')}` : '')
      ),
      h('button', { class: 'knopf', click: () => void kopiere(nummer) }, zustand.kopiert ? 'Kopiert ✓' : zustand.kopierfehler ? 'Kopieren nicht möglich' : 'Nummer kopieren'),
      h('button', { class: 'knopf', 'aria-label': 'Schließen', click: () => fenster.close() }, '✕')
    ),
    h('p', { class: 'stand' }, offen.length === 0 ? 'Alles erledigt.' : `${offen.length} von ${alle.length} offen`, offen.length > 0 ? ` · rund ${euro(offen.reduce((s, z) => s + z.cent, 0))}` : '', ' ', zaehlmarken(alle))
  )

  const inhalt = h('div', { class: 'inhalt' })
  for (const k of KATEGORIEN) {
    const zs = alle.filter((z) => z.kategorie === k).sort((a, b) => a.hinweis.gop.localeCompare(b.hinweis.gop))
    if (zs.length === 0) continue
    inhalt.append(h('section', { class: 'gruppe' }, h('header', { class: k }, h('div', { class: 'zeile' }, h('h3', {}, `${KATEGORIE_UEBERSCHRIFT[k]} (${zs.length})`))), h('div', { class: 'zeilen' }, ...zs.map((z) => hinweiszeile(z, true)))))
  }
  fenster.append(inhalt)

  const geheZu = (ziel: string | null) => () => {
    if (ziel) oeffnePatient(ziel)
  }
  fenster.append(
    h(
      'footer',
      {},
      h('button', { class: 'knopf', disabled: !davor, click: geheZu(davor) }, '‹ Vorheriger'),
      h('span', { class: 'ort' }, stelle >= 0 ? `${stelle + 1} von ${reihe.length}` : ''),
      h(
        'button',
        {
          class: 'knopf',
          disabled: offen.length === 0,
          click: () => {
            for (const z of alle) zustand.erledigt.add(z.hinweis.schluessel)
            merkeErledigt()
            zeichne()
          },
        },
        'Alle abhaken'
      ),
      h('button', { class: 'knopf haupt', disabled: !danach, click: geheZu(danach) }, 'Nächster ›')
    )
  )
  return fenster
}

function regelwerk(): HTMLElement {
  // Gezeigt wird, was für den eingestellten KV-Bezirk und die Fachgruppe gilt — dasselbe, was die Prüfung anwendet.
  const profil = einstellungen.werte.profil
  const geltend = REGELN.filter((r) => giltFuer(r.id, profil))
  const bezirk = region(profil.region)
  const karte = h(
    'section',
    { class: 'karte' },
    h('h2', {}, `Regelwerk — ${geltend.length} Regeln`),
    h('p', { class: 'hinweis' }, `Jede Regel ist von Hand aus dem EBM oder aus dem Verzeichnis der KV abgeleitet. Ein Hinweis ist ein Prüfauftrag, kein Befund. Eingestellt ist der KV-Bezirk ${bezirk?.name ?? profil.region}; Regeln, die nur dort gelten, sind gekennzeichnet.`)
  )
  for (const k of KATEGORIEN) {
    for (const r of geltend.filter((x) => x.kategorie === k)) {
      const nurHier = REGIONSREGELN[r.id] ? h('span', { class: 'marke bezirk' }, `nur ${bezirk?.kurz ?? profil.region}`) : null
      karte.append(h('div', { class: 'regel' }, h('span', { class: `marke ${k}` }, KATEGORIE_TITEL[k]), nurHier, h('b', {}, r.titel), h('p', { class: 'fund' }, r.fundstelle), h('p', {}, r.beschreibung)))
    }
  }
  return karte
}

function umzugsleiste(): HTMLElement | null {
  if (!zustand.umzug) return null
  return h(
    'div',
    { class: 'aktualisierung umzug', role: 'status' },
    h(
      'div',
      {},
      h('strong', {}, 'Ziffernlotse liegt jetzt im Ordner „Programme“'),
      zustand.umzug === 'abbild'
        ? 'Bitte künftig von dort starten — zum Beispiel ins Dock legen. Das geladene Abbild können Sie auswerfen und löschen. Updates erneuern ab jetzt dieses eine Programm.'
        : 'Bitte künftig von dort starten — zum Beispiel ins Dock legen. Die geladene Kopie liegt im Papierkorb. Updates erneuern ab jetzt dieses eine Programm.'
    ),
    h(
      'button',
      {
        class: 'knopf',
        click: () => {
          zustand.umzug = null
          zeichne()
        },
      },
      'Verstanden'
    )
  )
}

/** Nach einer Aktualisierung: Der hinterlegte EBM ist ein anderer als beim letzten Mal. */
function ebmhinweis(): HTMLElement | null {
  const wechsel = ebmWechsel(einstellungen.werte.ebmGesehen, EBM_STAND, EBM_ERSTELLT)
  if (!wechsel) return null
  return h(
    'div',
    { class: 'aktualisierung ebm', role: 'status' },
    h('div', {}, h('strong', {}, `Neuer EBM geladen: ${wechsel.jetzt}`), `Bisher galt ${wechsel.bisher}. Prüfzeiten, Preise und Regeln rechnen ab jetzt mit der neuen Fassung.`),
    h(
      'button',
      {
        id: 'ebm-verstanden',
        class: 'knopf haupt',
        click: () => {
          aendereEinstellungen({ ...einstellungen.werte, ebmGesehen: `${EBM_STAND}|${EBM_ERSTELLT}` })
          zeichne()
        },
      },
      'Verstanden'
    )
  )
}

function aktualisierungsleiste(): HTMLElement | null {
  const a = zustand.aktualisierung
  if (!a) return null
  const wegenEbm = a.ebm ? `Neuer EBM ${a.ebm}: ` : ''
  // Gewöhnliche Links: Der Hauptprozess fängt sie ab — der eine beginnt die
  // Installation, der andere öffnet die Downloadseite im Browser.
  const zurSeite = a.seite && h('a', { class: 'knopf', href: a.seite }, 'Über die Website laden')

  if (a.phase === 'laedt') {
    return h(
      'div',
      { class: 'aktualisierung', role: 'status' },
      h('div', {}, h('strong', {}, `${wegenEbm}Version ${a.version} wird geladen … ${a.prozent} %`), a.ebm ? 'Das Programm startet danach von selbst neu.' : 'Das Programm kann währenddessen weiter benutzt werden.'),
      h('progress', { max: 100, value: a.prozent, 'aria-label': 'Fortschritt des Downloads' })
    )
  }
  if (a.phase === 'installiert') {
    return h('div', { class: 'aktualisierung', role: 'status' }, h('div', {}, h('strong', {}, `${wegenEbm}Version ${a.version} wird installiert`), 'Das Programm schließt sich gleich und startet neu.'))
  }
  if (a.phase === 'fehler') {
    return h(
      'div',
      { class: 'aktualisierung gescheitert', role: 'alert' },
      h('div', {}, h('strong', {}, a.ebm ? `Neuer EBM ${a.ebm}: Das Update ließ sich nicht von selbst installieren` : 'Das Update ließ sich nicht installieren'), a.meldung),
      h('span', { class: 'knoepfe' }, a.installieren && h('a', { class: 'knopf', href: a.installieren }, 'Noch einmal versuchen'), zurSeite)
    )
  }
  return h(
    'div',
    { class: 'aktualisierung', role: 'status' },
    h('div', {}, h('strong', {}, a.ebm ? `Neuer EBM ${a.ebm} verfügbar` : 'Update verfügbar'), a.ebm ? `Version ${a.version} bringt die neue Fassung des EBM mit — hinterlegt ist ${EBM_STAND}.` : `Version ${a.version} steht bereit — installiert ist ${PROGRAMM_VERSION}.`),
    a.installieren ? h('a', { class: 'knopf haupt', href: a.installieren }, 'Update installieren') : a.seite && h('a', { class: 'knopf haupt', href: a.seite }, 'Neue Version laden')
  )
}

function zeichne(fokus?: string): void {
  const wurzel = document.getElementById('wurzel')!
  const rollstand = window.scrollY
  // Ein ausgeblendeter Reiter kann nicht offen bleiben.
  if (zustand.ansicht !== 'einstellungen' && !sichtbareReiter(einstellungen.werte).includes(zustand.ansicht)) zustand.ansicht = sichtbareReiter(einstellungen.werte)[0]
  const zurLizenz = () => wechsle('einstellungen')
  const seite = h('main', { class: 'seite' }, umzugsleiste(), aktualisierungsleiste(), zustand.ansicht === 'einstellungen' ? null : lizenzleiste(zurLizenz), ebmhinweis())
  let ziffernfenster: HTMLDialogElement | null = null
  if (zustand.ansicht === 'einstellungen') {
    seite.append(
      ...einstellungsansicht({
        zeichne,
        version: PROGRAMM_VERSION,
        regeln: REGELN.length,
        erledigt: zustand.erledigt.size,
        loescheErledigt: () => {
          zustand.erledigt.clear()
          merkeErledigt()
        },
        ebm: { stand: EBM_STAND, erstellt: EBM_ERSTELLT },
        abrechnungen: zustand.dateien.length,
        // Eingeschaltet, während schon Dateien geladen sind: Die kommen jetzt auf die Platte.
        speichereAbrechnungen: () => {
          for (const d of zustand.dateien) void window.ziffernlotse?.abrechnungen.speichere({ name: d.name, geaendert: d.geaendert, daten: d.daten }).catch(() => {})
        },
        loescheAbrechnungen: entferneAbrechnungen,
        profilGeaendert: () => {
          rechne()
        },
        geheZu: wechsle,
      })
    )
  } else if (gesperrt() && zustand.ansicht !== 'regelwerk') {
    // Testzeitraum vorbei oder Lizenz abgelaufen: Prüfung und Zifferneingabe ruhen, das Regelwerk bleibt lesbar.
    seite.append(seitentitel(zustand.ansicht), sperrseite(zurLizenz))
  } else {
    const ansicht = ANSICHTEN[zustand.ansicht]()
    for (const abschnitt of ansicht.abschnitte) if (abschnitt) seite.append(abschnitt)
    ziffernfenster = ansicht.fenster ?? null
  }
  const rahmen = h(
    'div',
    { class: einstellungen.werte.schmal ? 'rahmen schmal' : 'rahmen' },
    seitenleiste({
      einstellungen: einstellungen.werte,
      aktiv: zustand.ansicht,
      version: PROGRAMM_VERSION,
      wechsle,
      schalteBreite: () => {
        aendereEinstellungen({ ...einstellungen.werte, schmal: !einstellungen.werte.schmal })
        zeichne()
      },
    }),
    seite
  )

  // Das Patientenfenster wird mit neu gezeichnet; seine Rollposition bleibt erhalten.
  const altesFenster = document.querySelector('dialog.patient .inhalt')
  const fensterRollstand = altesFenster?.scrollTop ?? 0
  const fenster = zustand.ansicht === 'pruefung' && !gesperrt() ? patientenfenster() : null
  if (!fenster) zustand.patient = null
  wurzel.replaceChildren(rahmen)
  if (fenster) {
    wurzel.append(fenster)
    fenster.showModal()
    const inhalt = fenster.querySelector('.inhalt')
    if (inhalt && altesFenster) inhalt.scrollTop = fensterRollstand
  }
  if (ziffernfenster) {
    wurzel.append(ziffernfenster)
    ziffernfenster.showModal()
  }
  // Beim ersten Start: KV-Bezirk, Fachgruppe, Praxissoftware — und der Hinweis zur Verantwortung.
  const einrichtung = einrichtungsfenster(
    einstellungen.werte,
    (neu) => {
      aendereEinstellungen(neu)
      rechne()
      void ladeLizenz().then(() => zeichne())
    },
    zeichne
  )
  if (einrichtung) {
    wurzel.append(einrichtung)
    einrichtung.showModal()
  }
  window.scrollTo(0, rollstand)
  if (fokus) {
    const feld = document.getElementById(fokus) as HTMLInputElement | null
    feld?.focus()
    // Nicht jedes Feld kennt eine Schreibmarke (Knöpfe, Datumsfelder).
    try {
      feld?.setSelectionRange(feld.value.length, feld.value.length)
    } catch {
      /* Dann bleibt es beim Fokus. */
    }
  }
}

// Eine fallengelassene Datei darf das Fenster nicht zu ihr navigieren lassen.
window.addEventListener('dragover', (e) => e.preventDefault())
window.addEventListener('drop', (e) => e.preventDefault())

// Der Hauptprozess meldet den Stand der Aktualisierung. Übernommen wird nur, was
// nach Versionsnummer und nach den Adressen des Dienstes aussieht — alles andere
// wird verworfen, damit nichts Untergeschobenes in die Leiste gelangt.
window.addEventListener('kv-umzug', (e) => {
  const woher = (e as CustomEvent<unknown>).detail
  if (woher !== 'abbild' && woher !== 'kopie') return
  zustand.umzug = woher
  zeichne()
})

window.addEventListener('kv-aktualisierung', (e) => {
  const d = (e as CustomEvent<Record<string, unknown>>).detail
  if (typeof d?.version !== 'string' || !/^\d+(\.\d+){1,3}$/.test(d.version)) return
  const phase = d.phase
  if (phase !== 'verfuegbar' && phase !== 'laedt' && phase !== 'installiert' && phase !== 'fehler') return
  // Nur https-Adressen des Dienstes in der bekannten Form — der Hauptprozess öffnet ohnehin nur seine eigenen.
  const adresse = (wert: unknown, anfang: string) => (typeof wert === 'string' && new RegExp(`^https://[a-z0-9.-]+/\\?${anfang}=(windows|mac)(#laden)?$`, 'i').test(wert) ? wert : null)
  const seite = adresse(d.seite, 'laden')
  if ((phase === 'verfuegbar' || phase === 'fehler') && !seite) return
  zustand.aktualisierung = {
    phase,
    version: d.version,
    seite,
    installieren: adresse(d.installieren, 'installieren'),
    prozent: typeof d.prozent === 'number' ? Math.max(0, Math.min(100, Math.round(d.prozent))) : 0,
    meldung: typeof d.meldung === 'string' ? d.meldung.slice(0, 200) : '',
    ebm: typeof d.ebm === 'string' && /^[1-4]\/\d{4}$/.test(d.ebm) ? d.ebm : null,
  }
  // Während des Downloads nur die Leiste erneuern — sonst zuckte die ganze Seite bei jedem Prozent.
  const alt = document.querySelector('.aktualisierung:not(.umzug)')
  const neu = aktualisierungsleiste()
  if (alt && neu && !zustand.patient) alt.replaceWith(neu)
  else zeichne()
})

// Erst die Einstellungen (Startreiter, Darstellung), dann zeichnen — sonst
// spränge das Fenster nach dem ersten Bild um.
void ladeEinstellungen().then(async () => {
  await ladeLizenz()
  zustand.ansicht = startreiter(einstellungen.werte)
  // Beim allerersten Start gibt es nichts zu melden — nur merken, welcher EBM hinterlegt ist.
  if (!einstellungen.werte.ebmGesehen) aendereEinstellungen({ ...einstellungen.werte, ebmGesehen: `${EBM_STAND}|${EBM_ERSTELLT}` })
  zeichne()
  void ladeZiffern(zeichne)
  void ladeGespeicherteAbrechnungen()
  // Der Käfer unten rechts: Fehler melden, Wünsche äußern (meldung.ts).
  richteMeldungEin(() => ({
    ansicht: zustand.ansicht === 'einstellungen' ? 'Einstellungen' : reiter(zustand.ansicht).titel,
    lizenz: lizenz.stand?.zustand ?? '',
    ebm: EBM_STAND,
  }))
})
