/**
 * Baut ERFUNDENE Probeabrechnungen im Aufbau von InterARZT — nur für die Tests.
 *
 * Die Anwendung selbst lädt keine erfundenen Dateien mehr; diese Datei wird
 * von keiner Seite eingebunden. Erfunden, nicht anonymisiert: Namen sind
 * Platzhalter, Nummern fortlaufend, Diagnosen willkürlich gesetzt.
 */

export interface Testleistung {
  /** `JJJJ-MM-TT` */
  datum: string
  gop: string
  anzahl?: number
  /** Schreibt Feld 5003 (Betriebsstätte des Facharztes) mit einer erfundenen Nummer. */
  vermittelt?: boolean
  /** Schreibt Feld 5010 (Chargennummer) mit einer erfundenen Nummer. */
  charge?: boolean
  /** Schreibt Feld 5006 (Uhrzeit, `HHMM`). */
  uhrzeit?: string
  /** Arztnummer in Feld 5099; ohne Angabe 999999900. */
  lanr?: string
}

export interface Testschein {
  patientennummer: string
  /** `JJJJ-Q` */
  quartal: string
  name?: string
  vorname?: string
  /** `JJJJ-MM-TT` */
  geburtsdatum?: string
  geschlecht?: string
  kostentraeger?: string
  satzart?: string
  leistungen: Testleistung[]
  /** `[ICD, Sicherheit]` */
  diagnosen?: [string, string][]
  /** Dauerdiagnosen, wie InterARZT sie schreibt (Felder 3673/3674). */
  dauerdiagnosen?: [string, string][]
}

function feld(kennung: string, inhalt: string): string {
  // Länge = 3 (Länge) + 4 (Kennung) + Inhalt + 2 (CR LF).
  return `${String(inhalt.length + 9).padStart(3, '0')}${kennung}${inhalt}\r\n`
}

const kompakt = (datum: string) => datum.replaceAll('-', '')

/** Baut den Text einer .CON-Datei aus den angegebenen Scheinen. */
export function baueTestdatei(scheine: readonly Testschein[], aerzte: readonly (readonly [string, string, string])[] = []): string {
  let text = feld('8000', 'con0') + feld('9103', '20260101') + feld('8000', 'besa') + feld('0201', '999999900')
  // Ärzte der Betriebsstätte: [LANR, Vorname, Name] in den Feldern 0212, 0220, 0221.
  for (const [lanr, vorname, name] of aerzte) text += feld('0212', lanr) + feld('0220', vorname) + feld('0221', name)
  text += feld('8000', 'adt0')

  for (const s of scheine) {
    const [jahr, q] = s.quartal.split('-')
    text += feld('8000', s.satzart ?? '0101')
    text += feld('3000', s.patientennummer)
    text += feld('3101', s.name ?? 'Testperson')
    text += feld('3102', s.vorname ?? `Nr${s.patientennummer}`)
    text += feld('3103', kompakt(s.geburtsdatum ?? '1970-01-01'))
    text += feld('3110', s.geschlecht ?? 'W')
    text += feld('4101', `${q}${jahr}`)
    text += feld('4111', s.kostentraeger ?? '109999999')

    for (const [icd, sicherheit] of s.dauerdiagnosen ?? []) {
      text += feld('3673', icd) + feld('3674', sicherheit)
    }

    let tag = ''
    for (const l of s.leistungen) {
      if (l.datum !== tag) {
        tag = l.datum
        text += feld('5000', kompakt(tag))
      }
      text += feld('5001', l.gop)
      // Wie InterARZT: Betriebsstätte und Arztnummer an jeder Leistung.
      text += feld('5098', '999999900') + feld('5099', l.lanr ?? '999999900')
      if (l.vermittelt) text += feld('5003', '999999901')
      if (l.charge) text += feld('5010', 'TEST0001')
      if (l.uhrzeit) text += feld('5006', l.uhrzeit)
      if (l.anzahl && l.anzahl > 1) text += feld('5005', String(l.anzahl).padStart(2, '0'))
    }
    for (const [icd, sicherheit] of s.diagnosen ?? []) {
      text += feld('6001', icd)
      text += feld('6003', sicherheit)
    }
  }

  return text + feld('8000', 'adt9') + feld('8000', 'con9')
}
