import { quartalAusKvdt, quartalVonDatum } from './quartal'
import type { Dateiinhalt, Diagnose, Fall, Leistung, Personenname, Quartal } from './typen'

/**
 * Liest eine Probeabrechnung im KVDT-Format (.CON).
 *
 * ── Das Format ──────────────────────────────────────────────────────────────
 * Jede Zeile ist ein Feld: drei Ziffern Länge, vier Ziffern Feldkennung, dann
 * der Inhalt (KBV, „Datensatzbeschreibung KVDT"). Ein Satz beginnt mit Feld
 * 8000 (Satzart). Gelesen werden nur die Sätze der ambulanten Behandlung
 * (0101) und der Überweisung (0102) — Belegarzt (0103) und Notfalldienst
 * (0104) folgen eigenen Regeln und werden gezählt, aber nicht geprüft.
 *
 * ── Läuft im Browser ────────────────────────────────────────────────────────
 * Diese Datei darf nichts importieren, was nur auf dem Server existiert. Die
 * .CON wird auf dem Praxisrechner gelesen und nirgendwohin geschickt — das ist
 * die Grundlage des Datenschutzkonzepts dieses Moduls und kein Detail der
 * Umsetzung.
 *
 * ── Nachsichtig lesen, nichts erfinden ──────────────────────────────────────
 * Unbekannte Felder werden überlesen; die Längenangabe wird nicht geprüft
 * (dafür gibt es das Prüfmodul der KBV im Praxissystem). Was fehlt, fehlt:
 * Ein Schein ohne Patientennummer wird übersprungen und nicht einer geratenen
 * Person zugeordnet.
 */

const SATZART = '8000'

const GEPRUEFTE_SATZARTEN = new Set(['0101', '0102'])
const UEBERSPRUNGENE_SATZARTEN = new Set(['0103', '0104'])

/**
 * Ein Datum der Datei → `JJJJ-MM-TT`.
 *
 * KVDT schreibt `JJJJMMTT`; ältere Exporte und manche Felder `TTMMJJJJ`. Die
 * Form ist am Inhalt erkennbar: Kein Jahr beginnt mit einem gültigen
 * Tag-Monat-Paar, solange es zwischen 1900 und 2099 liegt.
 */
export function datumAusKvdt(wert: string): string | null {
  const roh = wert.trim()
  if (!/^\d{8}$/.test(roh)) return null

  const alsJmt = { j: roh.slice(0, 4), m: roh.slice(4, 6), t: roh.slice(6, 8) }
  const alsTmj = { t: roh.slice(0, 2), m: roh.slice(2, 4), j: roh.slice(4, 8) }
  const gueltig = (d: { j: string; m: string; t: string }) => {
    const jahr = Number(d.j)
    const monat = Number(d.m)
    const tag = Number(d.t)
    // Tag 00 lässt KVDT für ein unbekanntes Geburtsdatum zu.
    return jahr >= 1900 && jahr <= 2099 && monat >= 1 && monat <= 12 && tag >= 0 && tag <= 31
  }

  const d = gueltig(alsJmt) ? alsJmt : gueltig(alsTmj) ? alsTmj : null
  return d ? `${d.j}-${d.m}-${d.t === '00' ? '01' : d.t}` : null
}

/**
 * Entschlüsselt die Bytes der Datei.
 *
 * Die KVDT-Beschreibung nennt ISO-8859-15 — InterARZT schreibt die
 * Probeabrechnung aber als UTF-8, und zwar OHNE Kennung am Dateianfang (BOM).
 * Deshalb wird nicht geraten, sondern geprüft: Lässt sich die Datei fehlerfrei
 * als UTF-8 lesen, ist sie es. Ein Text mit Umlauten in ISO-8859-15 ist so gut
 * wie nie gültiges UTF-8 und fällt auf die alte Lesart zurück.
 */
export function dekodiereKvdt(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('iso-8859-15').decode(bytes)
  }
}

interface Schein {
  satzart: string
  patientennummer: string
  quartal: Quartal | null
  geburtsdatum: string | null
  geschlecht: string | null
  kostentraeger: string | null
  name: string
  vorname: string
  leistungen: Leistung[]
  diagnosen: Diagnose[]
}

function leererSchein(satzart: string): Schein {
  return {
    satzart,
    patientennummer: '',
    quartal: null,
    geburtsdatum: null,
    geschlecht: null,
    kostentraeger: null,
    name: '',
    vorname: '',
    leistungen: [],
    diagnosen: [],
  }
}

/**
 * Liest den Text einer .CON-Datei.
 *
 * Mehrere Scheine einer Person im selben Quartal werden zu EINEM Fall
 * zusammengeführt (siehe `Fall` in `typen.ts`).
 */
export function leseKvdt(text: string): Dateiinhalt {
  const faelle = new Map<string, Fall>()
  const namen = new Map<string, Personenname>()
  const quartale = new Set<Quartal>()
  const warnungen: string[] = []
  let uebersprungen = 0
  let ohneNummer = 0
  let ohneQuartal = 0

  /** Quartal aus dem Kopf des Datenpakets (Feld 9204) — Rückfall für Scheine ohne 4101. */
  let paketquartal: Quartal | null = null
  /** Ärzte aus dem Kopf (besa): LANR → „Vorname Name". */
  const aerzte = new Map<string, string>()
  let kopfarzt: string | null = null

  let schein: Schein | null = null
  let leistungstag: string | null = null
  let leistung: Leistung | null = null
  let diagnose: Diagnose | null = null

  const schliesseAb = () => {
    if (!schein) return
    const s = schein
    schein = null

    if (!s.patientennummer) {
      ohneNummer++
      return
    }

    // Ohne Quartalsangabe entscheidet der erste Leistungstag — er liegt im
    // Abrechnungsquartal, sonst stünde der Schein nicht in dieser Datei.
    const quartal =
      s.quartal ?? paketquartal ?? (s.leistungen[0] ? quartalVonDatum(s.leistungen[0].datum) : null)
    if (!quartal) {
      ohneQuartal++
      return
    }
    quartale.add(quartal)

    if (s.name || s.vorname) {
      // Das Geburtsdatum gehört zum Namen: Nur so lassen sich Gleichnamige auseinanderhalten.
      const geburtsdatum = s.geburtsdatum ?? namen.get(s.patientennummer)?.geburtsdatum ?? null
      namen.set(s.patientennummer, { name: s.name, vorname: s.vorname, ...(geburtsdatum ? { geburtsdatum } : {}) })
    }

    const schluessel = `${s.patientennummer}|${quartal}`
    const fall = faelle.get(schluessel)
    if (!fall) {
      faelle.set(schluessel, {
        patientennummer: s.patientennummer,
        quartal,
        geburtsdatum: s.geburtsdatum,
        geschlecht: s.geschlecht,
        kostentraeger: s.kostentraeger ? [s.kostentraeger] : [],
        scheine: 1,
        leistungen: s.leistungen,
        diagnosen: s.diagnosen,
      })
      return
    }

    fall.scheine++
    fall.geburtsdatum ??= s.geburtsdatum
    fall.geschlecht ??= s.geschlecht
    if (s.kostentraeger && !fall.kostentraeger.includes(s.kostentraeger)) {
      fall.kostentraeger.push(s.kostentraeger)
    }
    fall.leistungen.push(...s.leistungen)
    fall.diagnosen.push(...s.diagnosen)
  }

  let anfang = 0
  while (anfang < text.length) {
    let ende = text.indexOf('\n', anfang)
    if (ende === -1) ende = text.length
    let zeile = text.slice(anfang, ende)
    anfang = ende + 1
    if (zeile.endsWith('\r')) zeile = zeile.slice(0, -1)
    if (zeile.length < 7) continue

    const kennung = zeile.slice(3, 7)
    const inhalt = zeile.slice(7).trim()

    if (kennung === SATZART) {
      schliesseAb()
      leistungstag = null
      leistung = null
      diagnose = null
      if (GEPRUEFTE_SATZARTEN.has(inhalt)) schein = leererSchein(inhalt)
      else if (UEBERSPRUNGENE_SATZARTEN.has(inhalt)) uebersprungen++
      continue
    }

    if (!schein) {
      if (kennung === '9204') paketquartal = quartalAusKvdt(inhalt) ?? paketquartal
      else if (kennung === '0212') {
        kopfarzt = /^\d{9}$/.test(inhalt) ? inhalt : null
        if (kopfarzt && !aerzte.has(kopfarzt)) aerzte.set(kopfarzt, '')
      } else if ((kennung === '0220' || kennung === '0221') && kopfarzt && inhalt) {
        aerzte.set(kopfarzt, [aerzte.get(kopfarzt), inhalt].filter(Boolean).join(' '))
      }
      continue
    }

    switch (kennung) {
      case '3000':
        schein.patientennummer = inhalt
        break
      case '3101':
        schein.name = inhalt
        break
      case '3102':
        schein.vorname = inhalt
        break
      case '3103':
        schein.geburtsdatum = datumAusKvdt(inhalt)
        break
      case '3110':
        schein.geschlecht = inhalt || null
        break
      case '4101':
        schein.quartal = quartalAusKvdt(inhalt)
        break
      case '4111':
        schein.kostentraeger = inhalt || null
        break
      case '5000':
        leistungstag = datumAusKvdt(inhalt)
        leistung = null
        break
      case '5001':
        if (leistungstag && inhalt) {
          leistung = { datum: leistungstag, gop: inhalt.toUpperCase(), anzahl: 1 }
          schein.leistungen.push(leistung)
        } else {
          leistung = null
        }
        break
      // Felder zur einzelnen Leistung. Gemerkt wird nur, DASS sie gefüllt sind:
      // Die Betriebsstättennummer des Facharztes und die Chargennummer selbst
      // braucht keine Regel.
      case '5003':
        if (leistung && inhalt) leistung.vermittelt = true
        break
      case '5010':
        if (leistung && inhalt) leistung.charge = true
        break
      case '5099':
        if (leistung && /^\d{9}$/.test(inhalt)) leistung.lanr = inhalt
        break
      case '5006':
        if (leistung && /^\d{4}$/.test(inhalt)) leistung.uhrzeit = inhalt
        break
      case '5005': {
        const anzahl = Number.parseInt(inhalt, 10)
        if (leistung && Number.isInteger(anzahl) && anzahl >= 1 && anzahl <= 99) leistung.anzahl = anzahl
        break
      }
      case '6001':
        diagnose = inhalt ? { icd: inhalt.toUpperCase(), sicherheit: null, dauerdiagnose: false } : null
        if (diagnose) schein.diagnosen.push(diagnose)
        break
      case '3673':
        diagnose = inhalt ? { icd: inhalt.toUpperCase(), sicherheit: null, dauerdiagnose: true } : null
        if (diagnose) schein.diagnosen.push(diagnose)
        break
      case '6003':
      case '3674':
        if (diagnose) diagnose.sicherheit = inhalt.toUpperCase() || null
        break
    }
  }
  schliesseAb()

  if (ohneNummer > 0) {
    warnungen.push(`${ohneNummer} Schein(e) ohne Patientennummer wurden nicht geprüft.`)
  }
  if (ohneQuartal > 0) {
    warnungen.push(`${ohneQuartal} Schein(e) ließen sich keinem Quartal zuordnen.`)
  }

  return {
    quartale: [...quartale].sort(),
    faelle: [...faelle.values()],
    namen,
    uebersprungen,
    warnungen,
    aerzte,
  }
}
