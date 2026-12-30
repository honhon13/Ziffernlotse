import { describe, expect, it } from 'vitest'
import type { Faelligperson } from '../kvabrechnung/faelligliste'
import { MAX_PERSONEN, praxisantwort, praxisfrage, type Praxisbilanz, type Praxisfaellig, type Praxispruefzeit, istTagesfrage } from './praxisfragen'

const frage = (text: string, patientGewaehlt = false) => praxisfrage(text, { patientGewaehlt })

const posten = (nr: string, regel: string, gop: string, titel: string, gruppe: 'vorsorge' | 'impfung' | 'weitere', anders: object = {}) =>
  ({ regel, gop, titel, text: titel, fundstelle: 'EBM', gruppe, unsicher: false, schluessel: `${regel}|${nr}|${gop}`, cent: 1000, ...anders }) as unknown as Faelligperson['posten'][number]
const person = (nr: string, ...p: Faelligperson['posten']): Faelligperson => ({ patientennummer: nr, alter: 60 + Number(nr), letzterKontakt: '2026-10-01', imQuartalDa: false, posten: p })

const faellig = (personen: Faelligperson[], ausgeblendet: string[] = []): Praxisfaellig => ({ tag: '2026-11-20', seit: '2026-1', personen, geprueft: 40, ohneDaten: 0, ausgeblendet })
const liste = () =>
  faellig([
    person('1', posten('1', 'VORSORGE_HAUTKREBS', '01745', 'Hautkrebs-Screening möglich', 'vorsorge'), posten('1', 'IMPFUNG_GRIPPE_MOEGLICH', '89111', 'Grippeimpfung möglich', 'impfung')),
    person('2', posten('2', 'VORSORGE_GESUNDHEITSUNTERSUCHUNG', '01732', 'Gesundheitsuntersuchung möglich', 'vorsorge')),
    person('3', posten('3', 'IMPFUNG_GRIPPE_MOEGLICH', '89111', 'Grippeimpfung möglich', 'impfung')),
    person('4', posten('4', 'VORSORGE_GESUNDHEITSUNTERSUCHUNG', '01732', 'Gesundheitsuntersuchung möglich', 'vorsorge', { unsicher: true })),
  ])

const pruefzeit = (anders: Partial<Praxispruefzeit> = {}): Praxispruefzeit => ({
  quartal: '2026-4',
  laufend: true,
  arzt: 'Anna Erfunden',
  umfang: 'voller Versorgungsauftrag',
  minuten: 373 * 60 + 13,
  grenze: 780 * 60,
  tagesgrenze: 720,
  tageUeber: 2,
  hoch: { minuten: 473 * 60 + 42, werktageVergangen: 40, werktageGesamt: 64, stichtag: '2026-11-20' },
  bisTag: '2026-11-20',
  ...anders,
})

describe('Fragen zur eigenen Praxis: erkennen', () => {
  it('erkennt Prüfzeit, Fällig-Liste und Bilanz', () => {
    expect(frage('Wie viele Prüfzeit-Stunden habe ich noch?')?.thema).toBe('pruefzeit')
    expect(frage('Wer ist für die Vorsorge fällig?')).toMatchObject({ thema: 'faellig', gruppe: 'vorsorge' })
    expect(frage('Wer ist für eine Impfung fällig?')).toMatchObject({ thema: 'faellig', gruppe: 'impfung' })
    expect(frage('Was hat die Prüfung in diesem Quartal gebracht?')?.thema).toBe('bilanz')
  })

  it('lässt Fragen zu einer Ziffer und zum gewählten Patienten in Ruhe', () => {
    expect(frage('Welche Prüfzeit hat das problemorientierte Gespräch?')).toBeNull()
    expect(frage('Wie viele Minuten hat die 03230?')).toBeNull()
    expect(frage('Was ist bei diesem Patienten fällig?', true)).toBeNull()
    expect(frage('Welche Ziffern kann ich bei diesem Patienten noch setzen?', true)).toBeNull()
  })

  it('erkennt, was das Programm nicht rechnet', () => {
    expect(frage('Wie hoch ist mein Umsatz in diesem Quartal?')?.thema).toBe('anderes')
    expect(frage('Wie viele Fälle habe ich?')?.thema).toBe('anderes')
  })
})

describe('Fragen zur eigenen Praxis: antworten mit den Zahlen der Reiter', () => {
  it('Prüfzeit: Stand, Grenze, was frei ist, Hochrechnung, für wen', () => {
    const a = praxisantwort(frage('Wie viele Prüfzeit-Stunden habe ich noch?')!, { pruefzeit: pruefzeit() })
    expect(a.text).toContain('373 Std. 13 Min.')
    expect(a.text).toContain('780 Std.')
    expect(a.text).toContain('406 Std. 47 Min.')
    expect(a.text).toContain('Quelle: Reiter „Prüfzeiten GKV“')
    expect(a.reiter).toBe('pruefzeiten')
    // Die große Zahl ist dieselbe wie im Text — nichts Eigenes.
    expect(a.kennzahl?.wert).toBe('406 Std. 47 Min.')
    expect(a.kennzahl?.anteil).toBeGreaterThan(0)
    expect(a.kernabsaetze).toBe(1)
    const karte = a.karten.map((k) => k.zeilen.map((z) => `${z.name} ${z.wert}`).join('\n')).join('\n')
    expect(karte).toContain('473 Std. 42 Min.')
    expect(karte).toContain('Anna Erfunden')
  })

  it('Prüfzeit über der Grenze: sagt es, statt eine negative Zahl zu nennen', () => {
    const a = praxisantwort(frage('Wie viele Prüfzeit-Stunden habe ich noch?')!, { pruefzeit: pruefzeit({ minuten: 800 * 60 }) })
    expect(a.text).toMatch(/über/)
    expect(a.text).not.toMatch(/-\d+ Std/)
  })

  it('ohne aktive Version oder ohne Verbindung zum Reiter: offen gesagt', () => {
    const f = frage('Wie viele Prüfzeit-Stunden habe ich noch?')!
    expect(praxisantwort(f, { pruefzeit: null }).text).toMatch(/Dateiupload|aktive/)
    expect(praxisantwort(f, {}).karten).toEqual([])
    expect(praxisantwort(f, { fehler: 'Die Rechnung ist gescheitert.' }).text).toContain('gescheitert')
  })

  it('Fällig-Liste: zählt wie der Reiter ohne Schalter — ohne Unsichere und Ausgeblendete', () => {
    const f = frage('Wer ist für die Vorsorge fällig?')!
    const a = praxisantwort(f, { faellig: liste() })
    expect(a.text).toContain('Für Vorsorge sind **2 Patienten** fällig')
    expect(a.personen.map((p) => p.patientennummer)).toEqual(['1', '2'])
    expect(a.personen[0].posten.map((p) => p.gop)).toEqual(['01745'])
    expect(a.text).toContain('20.11.2026')
    expect(a.text).toContain('die Akte entscheidet')
    expect(a.reiter).toBe('faellig')
    const aus = praxisantwort(f, { faellig: faellig(liste().personen as Faelligperson[], ['VORSORGE_HAUTKREBS|1|01745']) })
    expect(aus.text).toContain('Für Vorsorge ist **1 Patient** fällig')
  })

  it('Fällig-Liste: ein Wort aus dem Titel grenzt ein, ein unbekannter Anlass wird nicht mit allen beantwortet', () => {
    const haut = praxisantwort(frage('Wer ist für das Hautkrebsscreening fällig?')!, { faellig: liste() })
    expect(haut.personen.map((p) => p.patientennummer)).toEqual(['1'])
    const fremd = praxisantwort(frage('Wer ist für die Darmspiegelung fällig?')!, { faellig: liste() })
    expect(fremd.text).toContain('führt die Fällig-Liste nichts')
    expect(fremd.personen).toEqual([])
  })

  it('Fällig-Liste: höchstens acht Patienten in der Antwort, der Rest wird gezählt', () => {
    const viele = faellig(Array.from({ length: 11 }, (_, i) => person(String(i + 1), posten(String(i + 1), 'IMPFUNG_GRIPPE_MOEGLICH', '89111', 'Grippeimpfung möglich', 'impfung'))))
    const a = praxisantwort(frage('Wer ist für eine Impfung fällig?')!, { faellig: viele })
    expect(a.text).toContain('**11 Patienten**')
    expect(a.personen).toHaveLength(MAX_PERSONEN)
    expect(a.weiterePersonen).toBe(3)
  })

  it('Fällig-Liste: der Text nennt keine Patientennummer — die Liste setzt das Fenster dazu', () => {
    const a = praxisantwort(frage('Wer ist fällig?')!, { faellig: faellig([person('4711', posten('4711', 'IMPFUNG_GRIPPE_MOEGLICH', '89111', 'Grippeimpfung möglich', 'impfung'))]) })
    expect(a.text).not.toContain('4711')
    expect(a.personen[0].patientennummer).toBe('4711')
  })

  it('Bilanz: umgesetzt, offen und der Vergleich mit der Lizenz', () => {
    const wert = (anzahl: number, cent: number) => ({ anzahl, cent })
    const leer = { bestaetigt: wert(0, 0), abgehakt: wert(0, 0), offen: wert(0, 0) }
    const b: Praxisbilanz = {
      bilanz: { quartal: '2026-4', versionen: [{ id: 'a', bezeichnung: 'v1', hochgeladen: '2026-11-01' }], mehr: { bestaetigt: wert(2, 4000), abgehakt: wert(1, 1500), offen: wert(3, 3681) }, vermieden: leer, pruefen: leer, umgesetztCent: 5500, regeln: [] } as unknown as Praxisbilanz['bilanz'],
      vergleich: { tarif: 'ziffernlotse', angenommen: true, lizenzCent: 29700, saldoCent: 5500 - 29700, faktor: 0.2 } as unknown as Praxisbilanz['vergleich'],
      tarifname: 'Ziffernlotse',
    }
    const a = praxisantwort(frage('Was hat die Prüfung in diesem Quartal gebracht?')!, { bilanz: b })
    expect(a.text).toContain('55,00 €')
    expect(a.text).toContain('Quelle: Reiter „Bilanz“')
    expect(a.karten.map((k) => k.zeilen.map((z) => `${z.name} ${z.wert}`).join('\n')).join('\n')).toContain('36,81 €')
    expect(a.reiter).toBe('bilanz')
    expect(a.kennzahl?.wert).toBe('55,00 €')
  })

  it('Umsatz und Fallzahlen: sagt offen, dass das Programm das nicht rechnet', () => {
    const a = praxisantwort(frage('Wie hoch ist mein Umsatz in diesem Quartal?')!, {})
    expect(a.text).toMatch(/nicht/)
    expect(a.karten).toEqual([])
    expect(a.personen).toEqual([])
  })
})

describe('Fragen zum Tagesprofil', () => {
  it('erkennt die Frage nach der Zeit des Tages — nicht die nach einer Ziffer oder dem Quartal', () => {
    expect(istTagesfrage('Wie viel Zeit bleibt mir heute noch bis zur Tagesgrenze?')).toBe(true)
    expect(istTagesfrage('Wie viel Zeit habe ich heute schon verbraucht?')).toBe(true)
    expect(istTagesfrage('Wie viele Minuten braucht die 03230 heute?')).toBe(false)
    expect(istTagesfrage('Wie viele Prüfzeit-Stunden habe ich noch?')).toBe(false)
  })
})
