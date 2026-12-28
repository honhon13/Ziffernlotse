import { describe, expect, it } from 'vitest'
import { REGELN } from '../kvabrechnung/regeln'
import type { Hinweis } from '../kvabrechnung/typen'
import { erklaereHinweis } from './hinweiserklaerung'

const hinweis = (regel: string, gop: string, anders: Partial<Hinweis> = {}): Hinweis => ({ schluessel: `${regel}|5|2027-1|${gop}`, regel, patientennummer: '5', quartal: '2027-1', gop, punkte: 100, angaben: {}, ...anders })

describe('„Warum?“ an einem Hinweis: Befund, Regel, Schritte', () => {
  it('nennt den Satz des Hinweises, die Beschreibung der Regel und ihre Fundstelle', () => {
    const e = erklaereHinweis(hinweis('CHRONIKER_OHNE_DIAGNOSE', '03220'), 'kvwl', 'InterARZT')!
    expect(e.titel).toBe('Chronikerpauschale ohne gesicherte Diagnose')
    expect(e.art).toBe('Prüfen')
    expect(e.befund).toBe('Die 03220 steht im Fall, aber keine gesicherte Diagnose (G).')
    expect(e.begruendung).toContain('ICD-10-GM')
    expect(e.fundstelle).toContain('03220')
    expect(e.ziffern.map((f) => f.gop)).toEqual(['03220'])
  })

  it('beginnt bei einer fehlenden Ziffer in der Akte und nennt den Tag zum Eintragen', () => {
    const e = erklaereHinweis(hinweis('CHRONIKER_FEHLT', '03220', { tage: ['2027-01-11'], tagbezug: 'eintragen' }), 'kvwl', 'InterARZT')!
    expect(e.schritte[0]).toMatch(/^In der Akte nachsehen, ob die Leistung der 03220 am 11\.01\.2027 erbracht und dokumentiert ist\./)
    expect(e.schritte[1]).toBe('Wenn ja: die 03220 in InterARZT am 11.01.2027 nachtragen.')
    expect(e.schritte[2]).toContain('nichts nachtragen')
    expect(e.schritte.at(-1)).toContain('abhaken')
  })

  it('lässt den Tag offen, wo die Datei ihn nicht festlegt', () => {
    const e = erklaereHinweis(hinweis('VP_FEHLT', '03000', { tage: ['2027-01-11', '2027-02-02'], tagbezug: 'offen' }), 'kvwl', 'InterARZT')!
    expect(e.schritte[1]).toContain('an dem Tag, an dem sie erbracht wurde — in Frage kommen 11.01.2027, 02.02.2027')
  })

  it('nennt bei einem Ausschluss beide Ziffern und überlässt die Wahl der Akte', () => {
    const e = erklaereHinweis(hinweis('GERIATRIE_NEBEN_DEMENZTEST', '03360', { angaben: { neben: '03242' }, tage: ['2027-01-11'], tagbezug: 'ziffer' }), 'kvwl', 'InterARZT')!
    expect(e.art).toBe('Entfernen')
    expect(e.ziffern.map((f) => f.gop)).toEqual(['03360', '03242'])
    expect(e.schritte[0]).toBe('Den Fall in InterARZT öffnen — die 03360 steht am 11.01.2027.')
    expect(e.schritte[1]).toContain('Die 03360 und die 03242 gehen so nicht zusammen: eine von beiden entfernen.')
    expect(e.schritte[1]).toContain('erbracht und dokumentiert')
  })

  it('sagt bei einem Potenzial, dass es kein Fehler ist', () => {
    const e = erklaereHinweis(hinweis('VORSORGE_HAUTKREBS', '01745'), 'kvwl', 'InterARZT')!
    expect(e.schritte[0]).toContain('kein Fehler')
    expect(e.schritte.join(' ')).toContain('Erst wenn die Leistung erbracht und dokumentiert ist')
  })

  it('schickt bei praxisweiten Hinweisen nicht in einen einzelnen Fall', () => {
    const e = erklaereHinweis(hinweis('GESPRAECH_BUDGET', '03230', { patientennummer: '', angaben: { anzahl: 900, faelle: 1000, grenze: 800 } }), 'kvwl', 'InterARZT')!
    expect(e.praxisweit).toBe(true)
    expect(e.schritte[0]).toContain('ganzen Praxis im Quartal 1/2027')
  })

  it('nennt die Praxissoftware beim Namen — oder allgemein, wenn keiner bekannt ist', () => {
    expect(erklaereHinweis(hinweis('VP_MEHRFACH', '03000'), 'kvwl', '')!.schritte[0]).toContain('in Ihrer Praxissoftware')
  })

  it('hat für jede Regel des Regelwerks eine Erklärung mit Schritten, die in der Akte oder beim Befund beginnen', () => {
    for (const r of REGELN) {
      for (const praxisweit of [false, true]) {
        const e = erklaereHinweis(hinweis(r.id, '03230', { patientennummer: praxisweit ? '' : '5' }), 'kvwl', 'InterARZT')
        expect(e, r.id).not.toBeNull()
        expect(e!.schritte.length, r.id).toBeGreaterThanOrEqual(3)
        expect(e!.befund.length, r.id).toBeGreaterThan(10)
        // Keine Anleitung sagt einfach „nachtragen": Vorher steht immer die Akte oder die Bedingung „erbracht und dokumentiert".
        if (r.kategorie === 'NACHTRAGEN' && !praxisweit) expect(e!.schritte[0], r.id).toMatch(/^In der Akte nachsehen/)
      }
    }
  })

  it('kennt eine Regel nicht mehr: keine Erklärung', () => {
    expect(erklaereHinweis(hinweis('GIBT_ES_NICHT', '03230'), 'kvwl')).toBeNull()
  })
})
