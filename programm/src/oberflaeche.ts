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
import { baueBestand, fehlendeVorquartale, pruefe, type Gesamtbestand } from '../../kern/kvabrechnung/pruefung'
import { quartalAlsText, quartalsbeginn, verschiebeQuartal } from '../../kern/kvabrechnung/quartal'
import { REGELN, regel } from '../../kern/kvabrechnung/regeln'
import type { Dateiinhalt, Hinweis, Hinweiskategorie, Quartal } from '../../kern/kvabrechnung/typen'
import { imZeitraum, tageAusgeschrieben, tagetext, tagvorsatz } from '../../kern/kvabrechnung/leistungstage'
import { geburtstext, namenstext, personentext, SUCHGRUND_TEXT, suchePersonen, trifftPerson, vergleichePersonen, type Suchperson } from '../../kern/kvabrechnung/personensuche'
import { zeitraumText, type ConPaket } from '../../kern/kvabrechnung/conpaket'
import { ebmWechsel } from '../../kern/kvabrechnung/programmoberflaeche'
import { EBM_ERSTELLT, EBM_STAND } from '../../kern/ziffernvorschlag/ebmzeiten'
import { h } from './dom'
import { reiter, sichtbareReiter, startreiter, type Reiterkennung } from '../../kern/kvabrechnung/programmoberflaeche'
import { aendereEinstellungen, e as einstellungen, einstellungsansicht, ladeEinstellungen } from './einstellungen'
import { seitenleiste, type Ansicht } from './seitenleiste'
import { einrichtungsfenster, gesperrt, l as lizenz, ladeLizenz, lizenzleiste, sperrseite } from './lizenz'
import { richteMeldungEin } from './meldung'
import { k as konto, ladeKonto, maskeZeigen, richteAutoSperreEin, sperreJetzt, willkommensmaske } from './konto'
import { dateiuploadAnsicht, paketdatum, uploadkarte, vergissVergleich } from './dateiupload'
import type { Paketstand } from './bruecke'
import { bereitePatientVor, heutigerTag, ladeZiffern, ziffernansicht } from './ziffern'
import { vorhalteansicht } from './vorhaltepauschale'
import { pruefzeitansicht, pruefzeitFuerLotse, waehlePruefzeiten } from './pruefzeiten'
import { faelligansicht, faelligFuerLotse } from './faellig'
import { bilanzansicht, bilanzFuerLotse, vergissBilanz } from './bilanz'
import { menue, schliesseMenues } from './menue'
import { aerzteIm } from '../../kern/kvabrechnung/pruefzeiten'
import { LANR_REITER } from '../../kern/kvabrechnung/arztnummer'
import { aerztekarte, angemeldeterArzt, arztAusKonto, lanrleisteElement, ladeAerzte, quelle as aerztequelle, vergissEntwuerfe } from './aerzte'
import { zeigeNeuerungen } from './neuerungen'
import { NEUERUNGEN, neuerungenBeimStart, type Neuerung } from '../../kern/produkt/neuerungen'
import { REGIONSREGELN, giltFuer, praxissoftware, region } from '../../kern/produkt/regionen'
import type { Lotsenkontext } from '../../kern/ziffernvorschlag/lotse'
import { erklaerterHinweis, frageWarum, lotseOffen, lotsenspalte, schalteLotse, type Praxisquelle } from './lotse'

/**
 * Oberfläche des Programms „Ziffernlotse".
 *
 * Leser (`kvdt.ts`), Regelwerk (`regeln.ts`) und Hinweistexte
 * (`konfiguration.ts`) sind DIESELBEN Dateien wie in der Webanwendung — hier
 * steht nur, was sie auf den Bildschirm bringt. Kein Framework: Das Programm
 * soll klein bleiben und ohne Netz gebaut und geprüft werden können.
 *
 * ── Was auf dem Rechner bleibt ──────────────────────────────────────────────
 * Alles. Die Probeabrechnungen kommen als CON-Pakete über den Reiter
 * „Dateiupload" (`dateiupload.ts`); jeder Upload ist eine Version, genau eine
 * ist aktiv, und nur gegen sie läuft die Prüfung hier. Dauerhaft merkt sich
 * das Programm die Haken „erledigt" — je Version, im Datenordner auf diesem
 * Rechner (`pakete.cjs`), als Kennung aus Regel, Patientennummer, Quartal und
 * Ziffer — und die Einträge der Zifferneingabe (`ziffern.ts`): Ziffer, Tag und
 * Anzahl, ohne Patientenbezug.
 *
 * Auf Wunsch (Einstellungen, Standard: ja) liegen die Versionen auf der
 * Platte; sonst nur im Arbeitsspeicher, bis das Programm schließt. Ihre
 * Dateien sind die einzigen Patientendaten, die es speichert.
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
  /** Die Versionen (CON-Pakete) und welche aktiv ist — vom Hauptprozess. */
  stand: null as Paketstand | null,
  /** Die aktive Version, deren Dateien geladen sind. */
  aktiv: null as ConPaket | null,
  /** Einmal nach dem Update: Die bisherigen Probeabrechnungen sind jetzt Version v01. */
  migration: null as string | null,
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
  /** Haken „erledigt" der aktiven Version. */
  erledigt: new Set<string>(),
}

/** Die Haken aus der Zeit vor den CON-Paketen — sie gehen bei der Migration an Version v01. */
function ladeAlteHaken(): Set<string> {
  try {
    const roh: unknown = JSON.parse(localStorage.getItem(MERKER) ?? '[]')
    return new Set(Array.isArray(roh) ? roh.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}
/** Setzt oder nimmt Haken — gespeichert bei der aktiven Version. */
function hake(schluessel: string[], an: boolean): void {
  for (const s of schluessel) {
    if (an) zustand.erledigt.add(s)
    else zustand.erledigt.delete(s)
  }
  const id = zustand.aktiv?.id
  if (id) {
    void window.ziffernlotse?.pakete.setzeErledigt(id, schluessel, an).then((antwort) => {
      if (!antwort.ok) {
        zustand.fehler = 'Der Haken ließ sich nicht speichern. Er gilt, bis das Programm schließt.'
        zeichne()
      }
    })
  }
}

function rechne(): void {
  zustand.bestand = zustand.dateien.length > 0 ? baueBestand(zustand.dateien.map((d) => d.inhalt)) : null
  zustand.hinweise = zustand.bestand ? pruefe(zustand.bestand, zustand.gewaehlt, einstellungen.werte.profil) : []
}

function setzeAnsichtZurueck(): void {
  zustand.filter.clear()
  zustand.patient = null
  zustand.suche = ''
  zustand.von = ''
  zustand.bis = ''
  zustand.ganz.clear()
  zustand.offen.clear()
}

/** Liest eine Datei; `null`, wenn sie keine Probeabrechnung ist. */
function leseDatei(name: string, geaendert: number, daten: Uint8Array): GeleseneDatei | null {
  try {
    const inhalt = leseKvdt(dekodiereKvdt(daten))
    return { name, geaendert, inhalt, quartale: inhalt.quartale }
  } catch {
    return null
  }
}

/**
 * Lädt Stand und aktive Version aus dem Hauptprozess. Geprüft wird das
 * jüngste Quartal der aktiven Version; die älteren sind Vorgeschichte.
 */
async function ladeAktive(): Promise<void> {
  const bruecke = window.ziffernlotse
  if (!bruecke) return
  try {
    zustand.stand = await bruecke.pakete.stand()
    const id = zustand.stand.aktiv
    if (!id) {
      zustand.aktiv = null
      zustand.dateien = []
      zustand.gewaehlt = []
      zustand.erledigt = new Set()
    } else {
      const antwort = await bruecke.pakete.lade(id)
      if (!antwort.ok) {
        zustand.fehler = antwort.meldung
        zustand.aktiv = null
        zustand.dateien = []
        zustand.gewaehlt = []
      } else {
        const wechsel = zustand.aktiv?.id !== antwort.paket.id
        zustand.aktiv = antwort.paket
        zustand.erledigt = new Set(antwort.erledigt)
        if (wechsel) {
          zustand.dateien = antwort.dateien.flatMap((d) => leseDatei(d.name, d.geaendert, d.daten) ?? [])
          zustand.gewaehlt = [antwort.paket.bis]
          zustand.fehler = null
          setzeAnsichtZurueck()
        }
      }
    }
  } catch {
    zustand.fehler = 'Die CON-Pakete ließen sich nicht laden.'
  }
  rechne()
}

/** Beim Start: bisherige Probeabrechnungen einmal als Version v01 übernehmen, dann die aktive Version laden. */
async function ladePakete(): Promise<void> {
  const bruecke = window.ziffernlotse
  if (!bruecke) return
  zustand.liest = true
  zeichne()
  try {
    const alteHaken = ladeAlteHaken()
    const m = await bruecke.pakete.migriere([...alteHaken])
    if (m.ok && m.gespeichert && alteHaken.size > 0) localStorage.removeItem(MERKER)
    if (!m.ok && m.meldung) zustand.fehler = m.meldung
    await ladeAktive()
    if (m.migriert && zustand.aktiv) zustand.migration = `Ihre bisher gespeicherten Probeabrechnungen sind jetzt die Version ${zustand.aktiv.bezeichnung} — samt Ihren Haken „erledigt“. Neue Dateien laden Sie ab jetzt im Reiter „Dateiupload“ hoch.`
  } catch {
    zustand.fehler = 'Die CON-Pakete ließen sich nicht laden.'
  }
  zustand.liest = false
  zeichne()
}

/** Einstellungen → Daten: alle Versionen entfernen — auch die gespeicherten. */
function entfernePakete(): void {
  void (async () => {
    await window.ziffernlotse?.pakete.loescheAlle().catch(() => {})
    vergissVergleich()
    zustand.aktiv = null
    zustand.patient = null
    await ladeAktive()
    zeichne()
  })()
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
      ? [hinweis.patientennummer, personentext(name)].filter(Boolean).join(' · ')
      : 'Ganze Praxis'
    return [{ hinweis, kategorie: r.kategorie, cent: centVon(hinweis.punkte, hinweis.quartal), person, erledigt: zustand.erledigt.has(hinweis.schluessel) }]
  })
}

/** Zeilen in Zeitraum und Suche — mit den erledigten, auch wenn diese ausgeblendet sind. */
function zeilenImBlick(): Zeile[] {
  const gesucht = zustand.suche.trim().toLowerCase()
  return zeilen().filter(
    (z) => imZeitraum(z.hinweis, zustand.von, zustand.bis) && (!gesucht || (z.hinweis.patientennummer ? trifftPerson(z.hinweis.patientennummer, zustand.bestand?.namen.get(z.hinweis.patientennummer), gesucht) : z.person.toLowerCase().includes(gesucht)) || z.hinweis.gop.includes(gesucht))
  )
}

function sichtbareZeilen(): Zeile[] {
  return zeilenImBlick().filter((z) => zustand.erledigteZeigen || !z.erledigt)
}

/** Abgehakt-Stand einer Menge von Vorschlägen; der Prozentwert wird abgerundet, damit 100 % nur bei wirklich allem steht. */
function stand(zs: Zeile[]): { gesamt: number; erledigt: number; offen: number; prozent: number; offenCent: number; streichCent: number; mehrCent: number } {
  const offenCent = (wahl: (z: Zeile) => boolean) => zs.reduce((s, z) => s + (!z.erledigt && wahl(z) ? z.cent : 0), 0)
  const erledigt = zs.filter((z) => z.erledigt).length
  const gesamt = zs.length
  return {
    gesamt,
    erledigt,
    offen: gesamt - erledigt,
    prozent: gesamt === 0 ? 0 : Math.floor((erledigt / gesamt) * 100),
    offenCent: offenCent(() => true),
    streichCent: offenCent((z) => z.kategorie === 'ENTFERNEN'),
    mehrCent: offenCent((z) => z.kategorie !== 'ENTFERNEN'),
  }
}

/** Kurze Namen unter den Balken — die Kacheln darunter nennen die Arten ausgeschrieben. */
const BALKENNAME: Record<Hinweiskategorie, string> = { ENTFERNEN: 'Entfernen', NACHTRAGEN: 'Fehlend', PRUEFEN: 'Prüfen', POTENZIAL: 'Potenzial' }

/** Höhe jedes Balkens beim letzten Zeichnen: Ein Haken zeichnet alles neu, der Balken soll dabei sichtbar sinken. */
const letzteHoehe = new Map<string, number>()

/** Ein Balken, der mit jedem Haken sinkt: voll = alles offen, leer = alles abgehakt. */
function saeule(k: Hinweiskategorie, offen: number, gesamt: number, ort: 'fenster' | 'leiste'): HTMLElement {
  // Ein einzelner offener Hinweis unter hunderten bliebe sonst unsichtbar.
  const hoehe = offen === 0 ? 0 : Math.max(4, (offen / gesamt) * 100)
  const fuellung = h('span', { class: 'fuellung' })
  const schluessel = `${ort}.${k}`
  // Höhe über das CSSOM, nicht als style-Attribut: Die Inhaltsrichtlinie (style-src 'self') sperrt Inline-Stile.
  fuellung.style.height = `${letzteHoehe.get(schluessel) ?? hoehe}%`
  if ((letzteHoehe.get(schluessel) ?? hoehe) !== hoehe) requestAnimationFrame(() => requestAnimationFrame(() => (fuellung.style.height = `${hoehe}%`)))
  letzteHoehe.set(schluessel, hoehe)
  return h('span', { class: 'rohr' }, fuellung)
}

function haekchen(): HTMLElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  const pfad = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  pfad.setAttribute('d', 'M5 13l4.5 4.5L19 7')
  svg.append(pfad)
  const huelle = h('span', { class: 'haekchen' })
  huelle.append(svg)
  return huelle
}

/** Offen und gesamt je Art — immer über alle Vorschläge, unabhängig von Suche, Datum und Kachelwahl. */
const standJeArt = (alle: Zeile[]) => KATEGORIEN.map((k) => ({ k, ...stand(alle.filter((z) => z.kategorie === k)) }))

/** Fenster oben rechts im Reiter: was je Art noch offen ist. */
function offenfenster(alle: Zeile[]): HTMLElement {
  const zahl = (n: number) => n.toLocaleString('de-DE')
  const s = stand(alle)
  return h(
    'section',
    { class: 'offenfenster', id: 'noch-offen', 'aria-label': 'Noch offen' },
    h('header', {}, h('b', {}, 'Noch offen'), h('span', { class: 'summe' }, s.offen === 0 ? 'alles abgehakt' : `${zahl(s.offen)} von ${zahl(s.gesamt)}`)),
    h(
      'div',
      { class: 'saeulen' },
      ...standJeArt(alle).map(({ k, offen, gesamt }) => {
        const fertig = gesamt > 0 && offen === 0
        return h(
          'div',
          { class: `saeule ${k}`, role: 'img', 'data-offen': String(offen), 'data-gesamt': String(gesamt), 'aria-label': `${KATEGORIE_UEBERSCHRIFT[k]}: ${gesamt === 0 ? 'keine' : fertig ? `alle ${zahl(gesamt)} abgehakt` : `${zahl(offen)} von ${zahl(gesamt)} offen`}` },
          h('span', { class: 'n' }, fertig ? haekchen() : zahl(offen)),
          saeule(k, offen, gesamt, 'fenster'),
          h('span', { class: 'name' }, BALKENNAME[k]),
          h('span', { class: 'von' }, gesamt === 0 ? 'keine' : fertig ? 'fertig' : `von ${zahl(gesamt)}`)
        )
      })
    )
  )
}

/** Dieselben Balken als schmale Leiste über der Liste — sichtbar, sobald das Fenster nach oben hinausgerollt ist. */
function offenleiste(alle: Zeile[]): HTMLElement {
  return h(
    'div',
    // Wiederholt nur das Fenster; Vorleseprogramme brauchen es nicht doppelt.
    { class: 'offenleiste', id: 'noch-offen-leiste', 'aria-hidden': 'true' },
    h(
      'div',
      { class: 'offenleiste-innen' },
      h('b', { class: 'titel' }, 'Noch offen'),
      ...standJeArt(alle).map(({ k, offen, gesamt }) =>
        h('span', { class: `saeule ${k}` }, saeule(k, offen, gesamt, 'leiste'), h('span', { class: 'wert' }, h('b', {}, gesamt > 0 && offen === 0 ? '✓' : offen.toLocaleString('de-DE')), h('small', {}, BALKENNAME[k])))
      ),
      h('b', { class: 'prozent' }, `${stand(alle).prozent} % erledigt`)
    )
  )
}

/**
 * Nach jedem Zeichnen und beim Rollen: Die Leiste steht nur da, solange das Fenster nicht zu sehen ist —
 * und erst, wenn sie oben haftet. Vorher läge sie auf den Kacheln (zwischen Titel und Ergebnis kann ein Hinweis stehen).
 */
function richteOffenleiste(): void {
  const fenster = document.getElementById('noch-offen')
  const leiste = document.getElementById('noch-offen-leiste')
  if (!fenster || !leiste) return
  leiste.classList.toggle('sichtbar', fenster.getBoundingClientRect().bottom < 0 && leiste.getBoundingClientRect().top < 1)
}

/**
 * Links unter dem Titel: wie viel schon abgehakt ist und welche Beträge offen bleiben.
 * Zählt auch ausgeblendete Erledigte mit, beachtet aber Kachelwahl, Datum und Suche — also genau den Ausschnitt, den man abarbeitet.
 */
function pruefstand(imBlick: Zeile[]): HTMLElement {
  const s = stand(imBlick.filter((z) => imFilter(z.kategorie)))
  const eingeschraenkt = [zustand.suche.trim() && 'Suche', (zustand.von || zustand.bis) && 'Datum'].filter(Boolean)
  const ausschnitt = [
    zustand.filter.size > 0 && KATEGORIEN.filter((k) => zustand.filter.has(k)).map((k) => KATEGORIE_UEBERSCHRIFT[k]).join(' + '),
    eingeschraenkt.length > 0 && `nach ${eingeschraenkt.join(' und ')}`,
  ].filter(Boolean)
  // Die Prüfung läuft über die ganze Datei, die Bilanz nur über die eigene LANR — das steht hier, sobald es einen Unterschied macht.
  const lanr = lanrInDatei().length
  const praxisweit = angemeldeterArzt() && lanr >= 2 ? lanr : 0
  return h(
    'div',
    { class: 'pruefstand', id: 'pruefstand' },
    h('b', { class: 'gross' }, `${s.prozent} % erledigt`),
    h(
      'span',
      { class: 'zahlen' },
      s.gesamt === 0
        ? 'Keine Vorschläge in dieser Auswahl'
        : s.offen === 0
          ? `Alle ${s.gesamt.toLocaleString('de-DE')} abgehakt`
          : `${s.erledigt.toLocaleString('de-DE')} abgehakt · ${s.offen.toLocaleString('de-DE')} offen`,
      ausschnitt.length ? ` · nur ${ausschnitt.join(', ')}` : ''
    ),
    // Zwei Summen statt einer: Was gestrichen würde, ist kein Honorar, das noch zu holen wäre.
    s.streichCent > 0 || s.mehrCent > 0
      ? h(
          'dl',
          { class: 'betraege' },
          ...(s.streichCent > 0 ? [h('dt', {}, 'Streichrisiko'), h('dd', {}, `rund ${euro(s.streichCent)}`)] : []),
          ...(s.mehrCent > 0 ? [h('dt', {}, 'Mögliches Mehrhonorar'), h('dd', {}, `rund ${euro(s.mehrCent)}`)] : [])
        )
      : null,
    praxisweit ? h('p', { class: 'fuss', id: 'pruefung-praxisweit' }, `Gezählt ist die ganze Praxisdatei (${praxisweit} LANR). Die Bilanz rechnet nur mit Ihren eigenen Leistungen.`) : null
  )
}

/** Titel des Reiters; liegt ein Prüfergebnis vor, links der Stand und oben rechts das Fenster „Noch offen“. */
function pruefkopf(): HTMLElement {
  const titel = seitentitel('pruefung')
  const alle = zustand.bestand && zustand.gewaehlt.length > 0 ? zeilen() : []
  if (alle.length === 0) return titel
  titel.classList.add('mit-stand')
  titel.replaceChildren(h('div', { class: 'links' }, ...titel.children, pruefstand(zeilenImBlick())), offenfenster(alle))
  return titel
}

function speichereCsv(): void {
  const feld = (wert: string) => `"${wert.replaceAll('"', '""')}"`
  const kopf = ['Art', 'Ziffer', 'Datum', 'Datum ist', 'Patientennummer', 'Name', 'Geburtsdatum', 'Quartal', 'Hinweis', 'Regel', 'Fundstelle', 'Betrag (Näherung, Euro)', 'Erledigt']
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
      feld(namenstext(name)),
      feld(geburtstext(name?.geburtsdatum)),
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
  // Halb Getipptes in der Karte „Ärztinnen und Ärzte“ gilt nicht über die Einstellungen hinaus.
  if (ansicht !== 'einstellungen') vergissEntwuerfe()
  // Für „Beim Start öffnen: zuletzt benutzter Reiter".
  if (ansicht !== 'einstellungen') aendereEinstellungen({ ...einstellungen.werte, zuletzt: ansicht })
  zeichne()
  window.scrollTo(0, 0)
  // Was sich an den Versionen geändert hat (Upload, Aktivierung, Vergleich), gilt sofort.
  // Die Bilanz rechnet beim Öffnen neu: Haken und Versionen können sich geändert haben.
  vergissBilanz()
  if ((ansicht === 'pruefung' || ansicht === 'dateiupload' || ansicht === 'faellig' || ansicht === 'vorhaltepauschale' || ansicht === 'pruefzeiten') && window.ziffernlotse) void ladeAktive().then(() => zeichne())
}

const seitentitel = (id: Reiterkennung) => h('div', { class: 'seitentitel' }, h('h1', {}, reiter(id).titel), h('p', { class: 'fuss' }, reiter(id).hinweis))

/**
 * Was jeder Reiter zeichnet. Ein neuer Reiter braucht hier einen Eintrag (und
 * seinen in `programmoberflaeche.ts`) — TypeScript meldet, wenn einer fehlt.
 */
const ANSICHTEN: Record<Reiterkennung, () => { abschnitte: (HTMLElement | null)[]; fenster?: HTMLDialogElement | null }> = {
  dateiupload: () => ({
    abschnitte: [
      seitentitel('dateiupload'),
      ...dateiuploadAnsicht({
        stand: zustand.stand,
        zeichne,
        neuLaden: ladeAktive,
        zurPruefung: () => wechsle('pruefung'),
      }),
    ],
  }),
  pruefung: () => {
    const kopf = [pruefkopf(), zustand.migration ? migrationshinweis() : null]
    const inhalt = [paketkarte(), ergebnis()]
    // Mit offenem KI-Lotsen: links die Liste, rechts der Lotse. Ist das Patientenfenster offen, steht er dort.
    const spalte = zustand.patient ? null : pruefspalte()
    return { abschnitte: spalte ? [...kopf, h('div', { class: 'lotse-raster' }, h('div', { class: 'lotse-links' }, ...inhalt), spalte)] : [...kopf, ...inhalt] }
  },
  vorhaltepauschale: () => ({
    abschnitte: [
      seitentitel('vorhaltepauschale'),
      ...vorhalteansicht({
        bestand: zustand.bestand,
        aktiv: zustand.aktiv !== null,
        version: zustand.aktiv?.id ?? null,
        region: einstellungen.werte.profil.region,
        zeichne,
        zumUpload: () => wechsle('dateiupload'),
        angaben: einstellungen.werte.praxisangaben,
        lanrInDatei: lanrImJuengstenQuartal(),
        zuDenEinstellungen: zuEinstellungsfeld,
      }),
    ],
  }),
  pruefzeiten: () => ({
    abschnitte: [
      seitentitel('pruefzeiten'),
      ...pruefzeitansicht({
        bestand: zustand.bestand,
        aktiv: zustand.aktiv !== null,
        zeichne,
        zumUpload: () => wechsle('dateiupload'),
        zuDenAerzten,
        // Für den Kalender: nur, was noch offen ist.
        hinweise: zustand.hinweise.filter((x) => !zustand.erledigt.has(x.schluessel)),
        region: einstellungen.werte.profil.region,
        zurPruefung: (nummer) => {
          wechsle('pruefung')
          oeffnePatient(nummer)
        },
      }),
    ],
  }),
  faellig: () => ({
    abschnitte: [
      seitentitel('faellig'),
      ...faelligansicht({
        bestand: zustand.bestand,
        paket: zustand.aktiv,
        profil: einstellungen.werte.profil,
        ausgeblendet: zustand.stand?.faelligAus ?? [],
        blende: blendeFaellig,
        zeichne,
        zumUpload: () => wechsle('dateiupload'),
        zurZifferneingabe: () => wechsle('ziffern'),
      }),
    ],
  }),
  ziffern: () =>
    ziffernansicht(
      zustand.bestand,
      zustand.aktiv,
      einstellungen.werte.profil,
      (quartal, lanr) => {
        waehlePruefzeiten(quartal, lanr)
        wechsle('pruefzeiten')
      },
      PRAXISQUELLE
    ),
  bilanz: () => ({
    abschnitte: [seitentitel('bilanz'), ...bilanzansicht({ tarifId: lizenz.stand?.tarif ?? null, zeichne, zumUpload: () => wechsle('dateiupload'), zurPruefung: () => wechsle('pruefung') })],
  }),
  regelwerk: () => ({ abschnitte: [seitentitel('regelwerk'), regelwerk()] }),
}

/** Fällig-Liste: Vorschläge ausblenden oder wieder zeigen — sofort im Fenster, gespeichert im Hauptprozess. */
function blendeFaellig(schluessel: string[], aus: boolean): void {
  if (zustand.stand) {
    const menge = new Set(zustand.stand.faelligAus ?? [])
    for (const s of schluessel) {
      if (aus) menge.add(s)
      else menge.delete(s)
    }
    zustand.stand = { ...zustand.stand, faelligAus: [...menge] }
  }
  zeichne()
  void window.ziffernlotse?.pakete.setzeFaelligAus(schluessel, aus).catch(() => {})
}

/** Reiter, die mit der aktiven Version rechnen — oben steht, welche es ist. */
const VERSIONS_REITER: readonly Reiterkennung[] = ['pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern']

/**
 * Eine Zeile der Bezugsleiste: gegen welche Version der Reiter rechnet. Die
 * Dateien selbst stehen nur im Reiter „Dateiupload“ — hier reicht der Name
 * und der Weg dorthin.
 */
function versionsteil(id: Reiterkennung): HTMLElement | null {
  const p = zustand.aktiv
  if (!p || !VERSIONS_REITER.includes(id)) return null
  const b = zustand.bestand
  const geprueft = zustand.gewaehlt[0]
  const wofuer =
    id === 'pruefung' && geprueft && b
      ? `geprüft wird ${quartalAlsText(geprueft)}${b.quartale.length > 1 ? `, davor ${b.quartale.length - 1} ${b.quartale.length === 2 ? 'Quartal' : 'Quartale'} Vorgeschichte` : ''}`
      : `Quartale ${zeitraumText(p.von, p.bis)}`
  return h(
    'div',
    { class: 'bezug-zeile', role: 'status', id: 'aktive-version', 'data-quartale': String(b?.quartale.length ?? 0), title: `hochgeladen am ${paketdatum(p)}` },
    h('span', { class: 'was' }, h('span', { class: 'beschriftung' }, 'Aktive Version: '), h('b', { class: 'bezeichnung' }, p.bezeichnung), h('span', { class: 'fuss' }, ` · ${wofuer}`)),
    h('button', { class: 'textknopf', id: 'version-wechseln', click: () => wechsle('dateiupload') }, 'Im Dateiupload wechseln')
  )
}

/** Unter dem Titel jedes Reiters, der mit Daten rechnet: die aktive Version mit Link dorthin, wo man sie wechselt — und zur LANR nur, was zu tun oder zu wissen ist (der Arzt selbst steht rechts oben). */
function bezugsleiste(id: Reiterkennung): HTMLElement | null {
  const version = versionsteil(id)
  const lanr = LANR_REITER.includes(id) ? lanrleisteElement(id, lanrInDatei(), zuDenAerzten) : null
  if (!version && !lanr) return null
  // Fehlen die Ärzte, steht der Hinweis groß und für sich.
  if (lanr && !lanr.classList.contains('bezug-zeile')) return h('div', { id: 'bezug' }, version ? h('div', { class: 'bezug' }, version) : null, lanr)
  return h('div', { class: 'bezug', id: 'bezug' }, version, lanr)
}

function migrationshinweis(): HTMLElement {
  return h(
    'div',
    { class: 'aktualisierung', role: 'status' },
    h('div', {}, h('strong', {}, 'Neu: Reiter „Dateiupload“'), zustand.migration ?? ''),
    h(
      'button',
      {
        class: 'knopf',
        click: () => {
          zustand.migration = null
          zeichne()
        },
      },
      'Verstanden'
    )
  )
}

/** Die Quartale der aktiven Version und ihre Rolle — oder, ohne aktive Version, der Weg zum Upload. */
function paketkarte(): HTMLElement | null {
  const karte = h('section', { class: 'karte dateien' })
  if (zustand.fehler) karte.append(h('p', { class: 'fehler', role: 'alert' }, zustand.fehler))
  if (!zustand.aktiv) {
    karte.append(
      h('h2', {}, zustand.liest ? 'Lade …' : 'Keine Version aktiv'),
      zustand.liest
        ? ''
        : h(
            'div',
            { class: 'ohne-version', id: 'keine-version' },
            h('p', {}, 'Geprüft wird immer die aktive Version eines CON-Pakets — die .con-Dateien der letzten 4 Quartale. Noch ist keine aktiv.'),
            h('button', { class: 'knopf haupt oben', id: 'zum-upload', click: () => wechsle('dateiupload') }, 'Zum Dateiupload')
          )
    )
    return karte
  }

  // Welche Version geprüft wird, steht in der Bezugsleiste; hier nur, was die Prüfung einschränkt.
  const b = zustand.bestand
  const hinweise: HTMLElement[] = []
  if (b) {
    const fehlend = zustand.gewaehlt[0] ? fehlendeVorquartale(b, zustand.gewaehlt[0]) : []
    if (fehlend.length > 0) {
      hinweise.push(
        h('p', { class: 'warnung', role: 'status' }, `Für die Prüfung von ${quartalAlsText(zustand.gewaehlt[0])} fehlt die Vorgeschichte: ${fehlend.map(quartalAlsText).join(', ')}. Bitte im Reiter „Dateiupload“ ein vollständiges CON-Paket hochladen — bis dahin melden die Regeln, die zurückblicken (Chronikerpauschale, Vorsorge-Fristen, Krankheitsfall), weniger. Sie raten nicht.`)
      )
    }
    if (zustand.stand && !zustand.stand.speichert) hinweise.push(h('p', { class: 'fuss oben' }, 'Die Versionen werden nicht gespeichert — nach dem Schließen sind sie weg (Einstellungen → Daten).'))
    if (b.uebersprungen > 0) hinweise.push(h('p', { class: 'fuss oben' }, `${b.uebersprungen} Schein(e) aus Notfalldienst, Vertretung oder belegärztlicher Behandlung wurden nicht geprüft.`))
    for (const w of new Set(b.warnungen)) hinweise.push(h('p', { class: 'fuss' }, w))
  }
  if (!zustand.fehler && hinweise.length === 0) return null
  karte.classList.add('eng')
  karte.append(...hinweise)
  return karte
}

// ── KI-Lotse in der Prüfung: „Warum?“ an jedem Hinweis ───────────────────────

const PRUEF_BEZUG = 'pruefung'

/** Die Lage für den KI-Lotsen in der Prüfung: kein Patient, keine Auswahl — nur Bezirk, Tag und der Name der Praxissoftware. */
function pruefkontext(): Lotsenkontext {
  const profil = einstellungen.werte.profil
  return { tag: new Date().toISOString().slice(0, 10), region: profil.region, patient: null, auswahl: [], vorschlaege: [], pruefzeit: null, ort: 'pruefung', software: praxissoftware(profil.praxissoftware)?.name ?? '' }
}

/**
 * Die Verbindung des KI-Lotsen zu den Reitern „Prüfzeiten GKV“, „Fällig-Liste“ und „Bilanz“ — für Fragen zur
 * eigenen Praxis. Jede Zahl kommt aus der Rechnung des Reiters selbst (`…FuerLotse`), nichts wird hier neu gerechnet.
 */
const PRAXISQUELLE: Praxisquelle = {
  hole: async (thema) => {
    if (thema === 'pruefzeit') return { pruefzeit: pruefzeitFuerLotse(zustand.bestand, zustand.aktiv !== null) }
    if (thema === 'faellig') {
      return { faellig: await faelligFuerLotse({ bestand: zustand.bestand, paket: zustand.aktiv, profil: einstellungen.werte.profil, ausgeblendet: zustand.stand?.faelligAus ?? [], zeichne }) }
    }
    return { bilanz: await bilanzFuerLotse(lizenz.stand?.tarif ?? null) }
  },
  zumReiter: (reiter) => wechsle(reiter),
  name: (nummer) => (zustand.bestand ? namenstext(zustand.bestand.namen.get(nummer)) : ''),
  oeffnePatient: (nummer) => {
    bereitePatientVor(nummer, heutigerTag())
    if (zustand.ansicht === 'ziffern') zeichne()
    else wechsle('ziffern')
  },
}

/** Die Spalte des KI-Lotsen neben der Prüfung — `null`, solange er zu ist. */
function pruefspalte(): HTMLElement | null {
  if (!lotseOffen()) return null
  const wer = zustand.patient && zustand.bestand ? namenstext(zustand.bestand.namen.get(zustand.patient)) || `Patientennummer ${zustand.patient}` : null
  return lotsenspalte(pruefkontext(), PRUEF_BEZUG, { art: 'pruefung', fett: `Prüfung ${zustand.gewaehlt.map(quartalAlsText).join(', ')}`, rest: wer ?? '' }, null, PRAXISQUELLE)
}

/**
 * „Warum?“ an einer Hinweiszeile: Der KI-Lotse zeigt, was aufgefallen ist, welche Regel gilt und wie man es
 * behebt. An das Sprachmodell gehen dabei nur Regel, Ziffer und Zählwerte — kein Name, keine Nummer, kein Tag.
 */
function warumknopf(z: Zeile): HTMLElement {
  const erklaert = erklaerterHinweis() === z.hinweis.schluessel
  return h(
    'button',
    {
      class: `warum${erklaert ? ' erklaert' : ''}`,
      title: `Warum meldet die Prüfung das? Der KI-Lotse erklärt den Hinweis zur ${z.hinweis.gop} und wie er zu beheben ist.`,
      'aria-label': `Warum? Hinweis zur ${z.hinweis.gop} erklären`,
      click: (e) => {
        e.stopPropagation()
        frageWarum(z.hinweis, pruefkontext(), PRUEF_BEZUG)
      },
    },
    erklaert ? '✦ Erklärt' : '✦ Warum?'
  )
}

function ergebnis(): HTMLElement | null {
  if (!zustand.bestand || zustand.gewaehlt.length === 0) return null
  const alle = zeilen()
  const imBlick = zeilenImBlick()
  const sichtbar = imBlick.filter((z) => zustand.erledigteZeigen || !z.erledigt)
  // Was geprüft wird, steht in der Bezugsleiste; die Kacheln darunter zählen die Vorschläge.
  const karte = h('section', { class: 'pruefergebnis', id: 'pruefergebnis', 'aria-label': `${alle.length.toLocaleString('de-DE')} Vorschläge für ${zustand.gewaehlt.map(quartalAlsText).join(', ')}` })
  if (alle.length === 0) {
    karte.append(h('p', { class: 'karte' }, 'Die Prüfung hat nichts zu beanstanden und nichts vorzuschlagen.'))
    return karte
  }

  const summe = (k: Hinweiskategorie) => {
    const z = sichtbar.filter((x) => x.kategorie === k)
    return { anzahl: z.length, cent: z.reduce((s, x) => s + x.cent, 0) }
  }

  // Der Stand steht oben im Titel (pruefkopf); die Kacheln zählen je Art und sind zugleich der Filter.
  karte.append(offenleiste(alle))
  karte.append(
    h(
      'div',
      { class: 'kacheln', role: 'group', 'aria-label': 'Nach Art filtern' },
      ...KATEGORIEN.map((k) => {
        const s = summe(k)
        const aktiv = zustand.filter.has(k)
        return h(
          'button',
          {
            class: `kachel ${k}${zustand.filter.size > 0 && !aktiv ? ' blass' : ''}`,
            'aria-pressed': String(aktiv),
            title: `${KATEGORIE_ERKLAERUNG[k]} Antippen zeigt nur diese Art.`,
            click: () => {
              if (aktiv) zustand.filter.delete(k)
              else zustand.filter.add(k)
              zeichne()
            },
          },
          h('span', { class: 'titel' }, KATEGORIE_UEBERSCHRIFT[k]),
          h('span', { class: 'zahl' }, s.anzahl.toLocaleString('de-DE')),
          h('span', { class: 'betrag' }, s.cent > 0 ? `rund ${euro(s.cent)}` : 'ohne Betrag')
        )
      })
    )
  )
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
  // Eine Werkzeugleiste: Suche, Erledigte, Gliederung — Zeitraum und Ausgabe stecken in je einem Menü.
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
  const zeitraum = zustand.von || zustand.bis ? `Zeitraum: ${zustand.von ? datumKurz(zustand.von) : '…'} – ${zustand.bis ? datumKurz(zustand.bis) : '…'}` : 'Zeitraum'
  karte.append(
    h(
      'div',
      { class: 'leiste werkzeuge' },
      suchfeld,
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
      menue('zeitraum', zeitraum, zustand.von || zustand.bis ? 'gesetzt' : '', datumsfilter()),
      menue(
        'ausgabe',
        'Exportieren',
        '',
        h('button', { class: 'menuepunkt', id: 'als-csv', click: () => { schliesseMenues(); speichereCsv() } }, 'Als CSV speichern'),
        h('button', { class: 'menuepunkt', id: 'drucken', click: () => { schliesseMenues(); drucke() } }, 'Drucken')
      ),
      h('span', { class: 'gliederung', role: 'group', 'aria-label': 'Gliederung der Liste' }, gliederung('regel', 'Nach Regel'), gliederung('patient', 'Nach Patient')),
      h(
        'button',
        { id: 'pruef-lotse', class: lotseOffen() ? 'knopf lotse-an' : 'knopf', 'aria-pressed': String(lotseOffen()), title: 'Der KI-Lotse erklärt Hinweise („Warum?“ an jeder Zeile) und beantwortet Fragen zu Ziffern.', click: () => schalteLotse() },
        lotseOffen() ? '✦ KI-Lotse schließen' : '✦ KI-Lotse'
      )
    )
  )

  // Gleich unter der Suche, vor den Listen: Wer gesucht wird und keinen Vorschlag hat, soll nicht erst ganz unten auftauchen.
  karte.append(suchauskunft())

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
    const abschnitt = h(
      'section',
      { class: 'gruppe' },
      h(
        'header',
        { class: k },
        // Zahl und Betrag stehen schon in der Kachel — hier nur, was die Art bedeutet.
        h('h3', {}, KATEGORIE_UEBERSCHRIFT[k]),
        h('p', {}, KATEGORIE_ERKLAERUNG[k])
      )
    )
    if (sortiert.length === 0) abschnitt.append(h('p', { class: 'leer' }, zustand.suche || zustand.von || zustand.bis ? 'Kein Treffer zu Suche und Datum.' : 'Nichts gefunden.'))

    for (const g of sortiert) {
      const r = regel(g.regelId)
      const alleZeigen = zustand.ganz.has(g.regelId)
      const gezeigt = alleZeigen ? g.zs : g.zs.slice(0, ZEILEN_ZUERST)
      const offen = zustand.offen.has(g.regelId) || Boolean(zustand.suche)
      // Steht in jeder Zeile derselbe Satz, steht er einmal oben in der Regel — die Zeilen zeigen nur noch, wen und wann.
      const texte = new Set(gezeigt.map((z) => hinweistext(z.hinweis.regel, z.hinweis.gop, z.hinweis.angaben)))
      const gemeinsam = texte.size === 1 && gezeigt.length > 1 ? [...texte][0] : null
      const einQuartal = zustand.gewaehlt.length === 1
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
        gemeinsam ? h('p', { class: 'regeltext' }, gemeinsam) : null,
        // Die Regel selbst, ohne in den Reiter „Regelwerk“ zu wechseln.
        r
          ? h(
              'details',
              { class: 'regel-ansehen', open: regelGezeigt.has(g.regelId), toggle: (e) => ((e.target as HTMLDetailsElement).open ? regelGezeigt.add(g.regelId) : regelGezeigt.delete(g.regelId)) },
              h('summary', {}, 'Regel ansehen'),
              h('p', {}, r.beschreibung),
              h('p', { class: 'fund' }, r.fundstelle)
            )
          : null,
        h(
          'div',
          { class: 'zeilen' },
          ...gezeigt.map((z) =>
            h(
              'div',
              { class: `zeile-h${z.erledigt ? ' erledigt' : ''}${erklaerterHinweis() === z.hinweis.schluessel ? ' erklaert' : ''}` },
              h('input', {
                type: 'checkbox',
                checked: z.erledigt,
                'aria-label': `${z.hinweis.gop} bei ${z.person} erledigt`,
                title: 'Erledigt',
                change: (e) => {
                  hake([z.hinweis.schluessel], (e.target as HTMLInputElement).checked)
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
                gemeinsam ? null : h('span', { class: 'text' }, hinweistext(z.hinweis.regel, z.hinweis.gop, z.hinweis.angaben)),
                wann(z.hinweis)
              ),
              h('span', { class: 'geld' }, z.cent > 0 ? euro(z.cent) : '', einQuartal ? null : h('small', {}, quartalAlsText(z.hinweis.quartal))),
              warumknopf(z)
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

/** Welches Menü der Werkzeugleiste offen ist — es bleibt offen, wenn die Seite neu zeichnet. */
const datumKurz = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.`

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
    h('span', { class: 'beschriftung' }, 'Leistungstag'),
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
  /** Unterscheidet Gleichnamige (JJJJ-MM-TT). */
  geburtsdatum?: string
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
      p = { nummer, name: namenstext(n), ...(n?.geburtsdatum ? { geburtsdatum: n.geburtsdatum } : {}), zeilen: [], offen: 0, cent: 0 }
      je.set(nummer, p)
    }
    p.zeilen.push(z)
    if (!z.erledigt) {
      p.offen++
      p.cent += z.cent
    }
  }
  // Gleichnamige stehen nach Geburtsdatum getrennt untereinander.
  const nachName = vergleichePersonen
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
          h('span', { class: 'was' }, h('button', { class: 'person personknopf', 'data-geheim': true, title: 'Abgerechnete Ziffern dieser Person zeigen', click: () => oeffnePatient(p.nummer) }, [p.nummer, p.name, p.name && p.geburtsdatum ? `geb. ${geburtstext(p.geburtsdatum)}` : ''].filter(Boolean).join(' · ')), h('span', {}, p.gleichnamige > 0 ? `Gleicher Name wie ${p.gleichnamige === 1 ? 'eine weitere Person' : `${p.gleichnamige} weitere Personen`} — am Geburtsdatum unterscheiden. ` : '', zusatz(p))),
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
      h('div', {}, h('h2', { id: 'patient-titel', 'data-geheim': true }, namenstext(name) || `Patientennummer ${nummer}`), h('p', { 'data-geheim': true }, `Patientennummer ${nummer}`, geburt ? ` · geboren ${geburtstext(geburt)}` : '')),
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
        h('span', { class: 'wer', 'data-geheim': true }, h('b', {}, p.name || `Patientennummer ${p.nummer}`), h('span', {}, p.name ? [`Nr. ${p.nummer}`, p.geburtsdatum ? `geb. ${geburtstext(p.geburtsdatum)}` : ''].filter(Boolean).join(' · ') : '')),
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
    { class: `zeile-h${z.erledigt ? ' erledigt' : ''}${erklaerterHinweis() === z.hinweis.schluessel ? ' erklaert' : ''}` },
    h('input', {
      type: 'checkbox',
      checked: z.erledigt,
      'aria-label': `${z.hinweis.gop} erledigt`,
      title: 'Erledigt',
      change: (e) => {
        hake([z.hinweis.schluessel], (e.target as HTMLInputElement).checked)
        zeichne()
      },
    }),
    zifferknopf(z.hinweis.gop, z.kategorie),
    h('span', {}, mitRegel && h('span', { class: 'person' }, r?.titel ?? z.hinweis.regel), h('span', { class: 'text' }, hinweistext(z.hinweis.regel, z.hinweis.gop, z.hinweis.angaben)), wann(z.hinweis)),
    h('span', { class: 'geld' }, z.cent > 0 ? euro(z.cent) : '', h('small', {}, quartalAlsText(z.hinweis.quartal))),
    warumknopf(z)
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
        h('h2', { id: 'patient-titel', 'data-geheim': true }, namenstext(name) || `Patientennummer ${nummer}`),
        h('p', { 'data-geheim': true }, `Patientennummer ${nummer}`, geburt ? ` · geboren ${geburtstext(geburt)}` : '')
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
  // Mit offenem KI-Lotsen steht er rechts neben den Hinweisen der Person — „Warum?“ wirkt so auch hier.
  const spalte = pruefspalte()
  if (spalte) {
    fenster.classList.add('mit-lotse')
    fenster.append(h('div', { class: 'patient-raster' }, inhalt, spalte))
  } else fenster.append(inhalt)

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
            hake(alle.map((z) => z.hinweis.schluessel), true)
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

/** In der Prüfung aufgeklappte „Regel ansehen“ — bleibt über das Neuzeichnen stehen. */
const regelGezeigt = new Set<string>()

function regelwerk(): HTMLElement {
  // Gezeigt wird, was für den eingestellten KV-Bezirk und die Fachgruppe gilt — dasselbe, was die Prüfung anwendet.
  const profil = einstellungen.werte.profil
  const geltend = REGELN.filter((r) => giltFuer(r.id, profil))
  const bezirk = region(profil.region)
  const treffer = h('span', { class: 'beschriftung', id: 'regelwerk-treffer', role: 'status' }, '')
  // Die Suche blendet nur aus (kein Neuzeichnen): So bleibt der Cursor im Feld.
  const suche = h('input', {
    id: 'regelwerk-suche',
    type: 'search',
    autocomplete: 'off',
    placeholder: 'Ziffer, Stichwort oder Fundstelle',
    'aria-label': 'Im Regelwerk suchen',
    input: (ereignis) => {
      const worte = (ereignis.target as HTMLInputElement).value.toLocaleLowerCase('de').split(/\s+/).filter(Boolean)
      let sichtbar = 0
      for (const abschnitt of karte.querySelectorAll<HTMLElement>('.regelgruppe')) {
        let hier = 0
        for (const eintrag of abschnitt.querySelectorAll<HTMLElement>('.regel')) {
          const passt = worte.every((w) => (eintrag.dataset.text ?? '').includes(w))
          eintrag.hidden = !passt
          if (passt) hier++
        }
        abschnitt.hidden = hier === 0
        sichtbar += hier
      }
      treffer.textContent = worte.length === 0 ? '' : sichtbar === 0 ? 'Keine Regel gefunden.' : `${sichtbar} von ${geltend.length} Regeln`
    },
  })
  const karte = h(
    'section',
    { class: 'karte' },
    h('h2', {}, `Regelwerk — ${geltend.length} Regeln`),
    h('p', { class: 'hinweis' }, `Jede Regel ist von Hand aus dem EBM oder aus dem Verzeichnis der KV abgeleitet. Ein Hinweis ist ein Prüfauftrag, kein Befund. Eingestellt ist der KV-Bezirk ${bezirk?.name ?? profil.region}; Regeln, die nur dort gelten, sind gekennzeichnet.`),
    h('div', { class: 'leiste' }, suche, treffer)
  )
  for (const k of KATEGORIEN) {
    const regeln = geltend.filter((x) => x.kategorie === k)
    if (regeln.length === 0) continue
    const abschnitt = h('div', { class: 'regelgruppe', 'data-kategorie': k }, h('h3', {}, `${KATEGORIE_UEBERSCHRIFT[k]} (${regeln.length})`))
    for (const r of regeln) {
      const nurHier = REGIONSREGELN[r.id] ? h('span', { class: 'marke bezirk' }, `nur ${bezirk?.kurz ?? profil.region}`) : null
      abschnitt.append(h('div', { class: 'regel', 'data-text': `${r.titel} ${r.fundstelle} ${r.beschreibung}`.toLocaleLowerCase('de') }, h('span', { class: `marke ${k}` }, KATEGORIE_TITEL[k]), nurHier, h('b', {}, r.titel), h('p', { class: 'fund' }, r.fundstelle), h('p', {}, r.beschreibung)))
    }
    karte.append(abschnitt)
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

/** Was nach dem Öffnen der Maske noch zu zeigen ist (die Karte „Was ist neu“). */
let nachDemOeffnen: (() => void) | null = null

/** Nach dem Öffnen der Maske: Der Bezirk kann sich mit der Lizenz geändert haben — alles neu laden. */
function geoeffnet(): void {
  void ladeEinstellungen()
    .then(() => Promise.all([ladeLizenz(), ladeKonto()]))
    .then(() => {
      rechne()
      zeichne()
      const danach = nachDemOeffnen
      nachDemOeffnen = null
      danach?.()
    })
}

/** Die Willkommensmaske über dem ganzen Fenster — dahinter wird nichts gezeichnet. */
function zeichneMaske(wurzel: HTMLElement, fokus?: string): void {
  // Offene Fenster außerhalb der Wurzel (Neuerungen, Meldung) schließen: Hinter der Maske bleibt nichts stehen.
  for (const offen of document.querySelectorAll<HTMLDialogElement>('body > dialog[open]')) offen.close()
  document.body.classList.add('verriegelt')
  const maske = willkommensmaske({
    lizenz: lizenz.stand,
    // Ein Login, ein Arzt: Die Maske grüßt den Arzt dieses Kontos, sonst die Praxis.
    praxis: konto.stand?.arzt?.name || einstellungen.werte.praxisname || lizenz.stand?.kunde || '',
    minuten: einstellungen.werte.sperreMinuten,
    geoeffnet,
    zeichne,
  })
  wurzel.replaceChildren(maske)
  maske.showModal()
  const feld = document.getElementById(fokus ?? (document.getElementById('anmeldung-email') && !konto.email ? 'anmeldung-email' : 'anmeldung-passwort')) as HTMLInputElement | null
  ;(feld ?? document.getElementById('anmeldung-los'))?.focus()
}

function zeichne(fokus?: string): void {
  const wurzel = document.getElementById('wurzel')!
  if (maskeZeigen()) {
    zeichneMaske(wurzel, fokus)
    return
  }
  document.body.classList.remove('verriegelt')
  const rollstand = window.scrollY
  // Ein ausgeblendeter Reiter kann nicht offen bleiben.
  if (zustand.ansicht !== 'einstellungen' && !sichtbareReiter(einstellungen.werte).includes(zustand.ansicht)) zustand.ansicht = sichtbareReiter(einstellungen.werte)[0]
  const zurLizenz = () => wechsle('einstellungen')
  const seite = h('main', { class: 'seite' }, kopfleiste(), umzugsleiste(), aktualisierungsleiste(), zustand.ansicht === 'einstellungen' ? null : lizenzleiste(zurLizenz), ebmhinweis())
  let ziffernfenster: HTMLDialogElement | null = null
  if (zustand.ansicht === 'einstellungen') {
    seite.append(
      ...einstellungsansicht({
        zeichne,
        lanrInDatei: lanrImJuengstenQuartal(),
        version: PROGRAMM_VERSION,
        regeln: REGELN.length,
        erledigt: zustand.erledigt.size,
        loescheErledigt: () => {
          zustand.erledigt.clear()
          if (zustand.aktiv) void window.ziffernlotse?.pakete.loescheErledigt(zustand.aktiv.id).catch(() => {})
        },
        ebm: { stand: EBM_STAND, erstellt: EBM_ERSTELLT },
        abrechnungen: zustand.stand?.pakete.length ?? 0,
        // Eingeschaltet: Was nur im Arbeitsspeicher lag, kommt jetzt auf die Platte.
        speichereAbrechnungen: () => {
          void window.ziffernlotse?.pakete.sichere().then(() => ladeAktive()).then(() => zeichne()).catch(() => {})
        },
        // Ausgeschaltet: Die Dateien verschwinden von der Platte, die Versionen bleiben bis zum Schließen.
        vergissAbrechnungen: () => {
          void window.ziffernlotse?.pakete.nurImArbeitsspeicher().then(() => ladeAktive()).then(() => zeichne()).catch(() => {})
        },
        loescheAbrechnungen: entfernePakete,
        profilGeaendert: () => {
          rechne()
        },
        geheZu: wechsle,
        // Die jüngste Neuerung, samt Tour — der Weg zurück, wer sie nach dem Update übersprungen hat.
        zeigeNeuerungen: NEUERUNGEN.length ? () => neuerungenZeigen(NEUERUNGEN.slice(-1)) : null,
      })
    )
  } else if (gesperrt() && zustand.ansicht !== 'regelwerk') {
    // Testzeitraum vorbei oder Lizenz abgelaufen: Prüfung und Zifferneingabe ruhen, das Regelwerk bleibt lesbar.
    seite.append(seitentitel(zustand.ansicht), sperrseite(zurLizenz, zeichne))
  } else {
    const ansicht = ANSICHTEN[zustand.ansicht]()
    const abschnitte = ansicht.abschnitte.filter((a): a is HTMLElement => !!a)
    // Unter dem Titel: aktive Version und Ärzte aus den Einstellungen — oder der Weg dorthin.
    const bezug = bezugsleiste(zustand.ansicht)
    if (bezug) {
      const nachTitel = abschnitte.findIndex((a) => a.classList.contains('seitentitel')) + 1
      abschnitte.splice(nachTitel, 0, bezug)
    }
    for (const abschnitt of abschnitte) seite.append(abschnitt)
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
      sperren: konto.stand?.angemeldet ? () => void sperreJetzt(null).then(() => zeichne()) : null,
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
    zeichne,
    {
      aerzte: () => aerztekarte(zeichne),
      aerzteZahl: () => aerztequelle.aerzte().length,
      aerzteAusKonto: arztAusKonto,
      upload: () => uploadkarte({ stand: zustand.stand, zeichne, neuLaden: ladeAktive, zurPruefung: () => wechsle('pruefung') }),
      hatVersion: () => zustand.aktiv !== null,
    }
  )
  if (einrichtung) {
    wurzel.append(einrichtung)
    einrichtung.showModal()
  }
  window.scrollTo(0, rollstand)
  richteOffenleiste()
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

/**
 * Rechts oben: wer angemeldet ist — ein Login, ein Arzt. Ein Klick führt zur Karte mit
 * Name, LANR und Versorgungsauftrag in den Einstellungen. Ohne Kundenkonto (Entwicklung)
 * steht hier der eingetragene Arzt, sonst nichts.
 */
function kopfleiste(): HTMLElement | null {
  const a = angemeldeterArzt()
  const mitKonto = arztAusKonto() && konto.stand?.angemeldet === true
  if (!a && !mitKonto) return null
  // Kürzel aus Vor- und Nachname, ohne Titel („Dr. med. Anna Beispiel“ → „AB“).
  const woerter = (a?.name ?? '').split(/[\s-]+/).filter((w) => w && !/^(dr|prof|med|dent|dipl)\.?$/i.test(w))
  const kuerzel = [woerter[0], woerter.length > 1 ? woerter[woerter.length - 1] : undefined].map((w) => w?.[0]?.toUpperCase() ?? '').join('')
  return h(
    'div',
    { class: 'kopfleiste' },
    h(
      'button',
      {
        class: a ? 'angemeldet' : 'angemeldet fehlt',
        id: 'angemeldeter-arzt',
        title: a ? `Angemeldet: ${a.name}, LANR ${a.lanr}${konto.stand?.email ? ` (${konto.stand.email})` : ''}` : 'Für dieses Konto ist noch kein Arzt hinterlegt',
        click: () => zuEinstellungsfeld('aerzte'),
      },
      h('span', { class: 'kuerzel', 'aria-hidden': 'true' }, a ? kuerzel || '?' : '!'),
      h('span', { class: 'wer' }, h('b', { id: 'angemeldeter-name' }, a ? a.name : 'Kein Arzt im Konto'), h('small', {}, a ? `LANR ${a.lanr}` : (konto.stand?.email ?? '')))
    )
  )
}

/** Die LANR in der aktiven Version: aus den Köpfen der Dateien und an den Leistungen. */
function lanrInDatei(): string[] {
  const b = zustand.bestand
  if (!b) return []
  return [...new Set([...b.aerzte.keys(), ...aerzteIm(b, b.quartale)])]
}

/** Wie viele LANR im jüngsten (geprüften) Quartal der aktiven Version Leistungen haben — 0 ohne Version. */
function lanrImJuengstenQuartal(): number {
  const b = zustand.bestand
  const juengstes = b ? [...b.quartale].sort().at(-1) : undefined
  return b && juengstes ? aerzteIm(b, [juengstes]).length : 0
}

/** Aus einem Reiter in die Einstellungen, zu einem Feld (es kommt in den Blick und bekommt den Cursor). */
function zuEinstellungsfeld(id: string | (() => string)): void {
  wechsle('einstellungen')
  const feld = document.getElementById(typeof id === 'string' ? id : id()) as HTMLElement | null
  ;(feld?.closest('.karte') ?? feld)?.scrollIntoView({ block: 'start' })
  feld?.focus({ preventScroll: true })
}

/** Aus einem Reiter in die Einstellungen, zur Karte mit dem Arzt. */
function zuDenAerzten(): void {
  // Erst nach dem Wechsel steht fest, ob schon jemand eingetragen ist (mit Konto: das Formular am Konto).
  zuEinstellungsfeld(() => (arztAusKonto() ? (aerztequelle.aerzte().length ? 'kontoarzt-lanr' : 'kontoarzt-name') : document.getElementById('arzt-lanr-0') ? 'arzt-lanr-0' : 'arzt-neu-name'))
}

/** Karte (und Tour) mit dem, was neu ist; danach gilt alles Bekannte als gesehen. */
function neuerungenZeigen(liste: readonly Neuerung[]): void {
  zeigeNeuerungen(liste, {
    ansicht: () => zustand.ansicht,
    geheZu: wechsle,
    fertig: () => {
      const neueste = NEUERUNGEN.at(-1)?.kennung ?? null
      if (neueste && einstellungen.werte.neuerungGesehen !== neueste) aendereEinstellungen({ ...einstellungen.werte, neuerungGesehen: neueste })
    },
  })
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
  await Promise.all([ladeLizenz(), ladeKonto()])
  // Neuer Schlüssel vom Admin (Tarif, Laufzeit, Bezirk), Zugang beendet oder Rechner gesperrt: neu laden und zeichnen.
  window.ziffernlotse?.konto?.beiAenderung(() => {
    void ladeEinstellungen()
      .then(() => Promise.all([ladeLizenz(), ladeKonto()]))
      .then(() => {
        rechne()
        zeichne()
      })
  })
  // Nach der eingestellten Zeit ohne Eingabe: sperren (Willkommensmaske).
  richteAutoSperreEin(
    () => einstellungen.werte.sperreMinuten,
    () => void sperreJetzt('pause').then(() => zeichne())
  )
  // Die Ärzte (LANR) vor dem ersten Bild — jeder Reiter zeigt sie oben; ändern sie sich, zeichnet alles neu.
  await ladeAerzte()
  aerztequelle.abonniere(() => zeichne())
  zustand.ansicht = startreiter(einstellungen.werte)
  // Beim allerersten Start gibt es nichts zu melden — nur merken, welcher EBM hinterlegt ist.
  // Lief das Programm schon (ein EBM ist vermerkt), bevor es sich Neuerungen merkte? Dann ist es ein Update.
  const neu = neuerungenBeimStart(einstellungen.werte.neuerungGesehen, einstellungen.werte.ebmGesehen !== null)
  if (!einstellungen.werte.ebmGesehen) aendereEinstellungen({ ...einstellungen.werte, ebmGesehen: `${EBM_STAND}|${EBM_ERSTELLT}` })
  // Beim allerersten Start nur merken; sonst erst als gesehen vermerken, wenn die Karte zu ist.
  if (neu.zeigen.length === 0 && neu.gesehen !== einstellungen.werte.neuerungGesehen) aendereEinstellungen({ ...einstellungen.werte, neuerungGesehen: neu.gesehen })
  zeichne()
  // Nach einem Update: zeigen, was neu ist — aber nicht über die Einrichtung (die kommt zuerst; dann beim nächsten Start).
  // Liegt die Willkommensmaske darüber, erst nach dem Öffnen.
  if (neu.zeigen.length && einstellungen.werte.eingerichtet) {
    if (maskeZeigen()) nachDemOeffnen = () => neuerungenZeigen(neu.zeigen)
    else neuerungenZeigen(neu.zeigen)
  }
  window.addEventListener('scroll', richteOffenleiste, { passive: true })
  window.addEventListener('resize', richteOffenleiste, { passive: true })
  void ladeZiffern(zeichne)
  void ladePakete()
  // Der Käfer unten rechts: Fehler melden, Wünsche äußern (meldung.ts).
  richteMeldungEin(() => ({
    ansicht: zustand.ansicht === 'einstellungen' ? 'Einstellungen' : reiter(zustand.ansicht).titel,
    lizenz: lizenz.stand?.zustand ?? '',
    ebm: EBM_STAND,
  }))
})
