import { describe, expect, it } from 'vitest'
import { leseKvdt } from './kvdt'
import { baueBestand } from './pruefung'
import { aerzteIm, auffaellig, grenzenFuer, hochrechnungFuer, pruefzeiten, quartalstage, stundenKurz, stundenText } from './pruefzeiten'
import { bewerte, werktage } from '../ziffernvorschlag/zeitprofil'
import { baueTestdatei, type Testschein } from './testhilfe'

const A = '111111101'
const B = '222222201'

function bestandAus(scheine: Testschein[], aerzte: [string, string, string][] = []) {
  return baueBestand([leseKvdt(baueTestdatei(scheine, aerzte))])
}

describe('Prüfzeiten GKV', () => {
  it('liest die Arztnummer je Leistung und die Ärzte aus dem Dateikopf', () => {
    const b = bestandAus(
      [{ patientennummer: '1', quartal: '2026-2', leistungen: [{ datum: '2026-04-02', gop: '03000', lanr: A }, { datum: '2026-04-02', gop: '01410', lanr: B }] }],
      [[A, 'Anna', 'Erfunden'], [B, 'Bert', 'Probe']]
    )
    expect(b.faelleIm('2026-2')[0].leistungen.map((l) => l.lanr)).toEqual([A, B])
    expect(b.aerzte.get(A)).toBe('Anna Erfunden')
    expect(aerzteIm(b, ['2026-2'])).toHaveLength(2)
  })

  it('zählt Tages- und Quartalsprofil nach Anhang 3, die 03000 nach Altersklasse', () => {
    // 1950 geboren → 76 Jahre → 03005, 16 Min. nur Quartal; 01410 Besuch 13 Min. Tag und Quartal; Labor ohne Zeit.
    const b = bestandAus([{ patientennummer: '1', quartal: '2026-2', geburtsdatum: '1950-01-01', leistungen: [
      { datum: '2026-04-02', gop: '03000', lanr: A }, { datum: '2026-04-02', gop: '01410', lanr: A, anzahl: 2 }, { datum: '2026-04-02', gop: '32030', lanr: A },
    ] }])
    const s = pruefzeiten(b, '2026-2', A)
    expect(s.quartalMinuten).toBe(16 + 26)
    expect(s.tage).toHaveLength(1)
    expect(s.tage[0]).toMatchObject({ tag: '2026-04-02', minuten: 26 })
    expect(s.durchschnittMinuten).toBe(26)
  })

  it('trennt nach Arzt und zählt für die ganze Praxis zusammen', () => {
    const b = bestandAus([{ patientennummer: '1', quartal: '2026-2', leistungen: [{ datum: '2026-04-02', gop: '01410', lanr: A }, { datum: '2026-04-03', gop: '01410', lanr: B }] }])
    expect(pruefzeiten(b, '2026-2', A).quartalMinuten).toBe(13)
    expect(pruefzeiten(b, '2026-2', B).tage.map((t) => t.tag)).toEqual(['2026-04-03'])
    expect(pruefzeiten(b, '2026-2', null).quartalMinuten).toBe(26)
  })

  it('meldet Tage über 12 Stunden und ab drei solchen Tagen das Quartal als auffällig', () => {
    // 56 Besuche × 13 Min. = 728 Min. > 720 Min.
    const tag = (d: string) => ({ datum: d, gop: '01410', lanr: A, anzahl: 56 })
    const b = bestandAus([{ patientennummer: '1', quartal: '2026-2', leistungen: [tag('2026-04-02'), tag('2026-04-03'), { datum: '2026-04-06', gop: '01410', lanr: A, anzahl: 55 }] }])
    const g = grenzenFuer(1)
    let s = pruefzeiten(b, '2026-2', A, g)
    expect(s.ueberTage.map((t) => t.tag)).toEqual(['2026-04-02', '2026-04-03'])
    expect(auffaellig(s, g).tage).toBe(false)
    const b3 = bestandAus([{ patientennummer: '1', quartal: '2026-2', leistungen: [tag('2026-04-02'), tag('2026-04-03'), tag('2026-04-06')] }])
    s = pruefzeiten(b3, '2026-2', A, g)
    expect(auffaellig(s, g).tage).toBe(true)
  })

  it('teilt die Grenzen nach Versorgungsauftrag und vervielfacht sie für die ganze Praxis', () => {
    expect(grenzenFuer(1)).toEqual({ tag: 720, quartal: 46800 })
    expect(grenzenFuer(0.5)).toEqual({ tag: 720, quartal: 23400 })
    expect(grenzenFuer(1, 2)).toEqual({ tag: 1440, quartal: 93600 })
    expect(stundenText(234)).toBe('3 Std. 54 Min.')
    expect(stundenText(59.6)).toBe('1 Std.')
    expect(stundenKurz(234)).toBe('3:54 Std.')
    expect(stundenText(720)).toBe('12 Std.')
  })

  it('rechnet das laufende Quartal über die Werktage bis zum jüngsten Leistungstag der Datei hoch', () => {
    // Arzt A: 2.–6.11. je 10 Besuche (130 Min.); Arzt B hat noch am 13.11. abgerechnet → die Datei reicht bis dahin.
    const leistungen = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06'].map((datum) => ({ datum, gop: '01410', lanr: A, anzahl: 10 }))
    const b = bestandAus([{ patientennummer: '1', quartal: '2026-4', leistungen: [...leistungen, { datum: '2026-11-13', gop: '01410', lanr: B }] }])
    const s = pruefzeiten(b, '2026-4', A)
    expect(s.bisTag).toBe('2026-11-13')
    expect(quartalstage('2026-4')).toEqual({ beginn: '2026-10-01', ende: '2026-12-31' })
    const h = hochrechnungFuer(s, '2026-12-12')!
    expect(h.stichtag).toBe('2026-11-13')
    expect(h.werktageVergangen).toBe(werktage('2026-10-01', '2026-11-13'))
    expect(h.werktageGesamt).toBe(66)
    expect(h.minuten).toBe(Math.round((650 / h.werktageVergangen) * 66))
    // Genau wie die Zifferneingabe rechnet.
    expect(h.minuten).toBe(bewerte(leistungen.map((l) => ({ tag: l.datum, anzahl: 10, pruefzeitMinuten: 13, eignung: 'TAG_UND_QUARTAL' as const })), '2026-10-01', '2026-12-31', '2026-12-12', '2026-11-13').hochrechnung)
    // Heute vor dem letzten Leistungstag: gerechnet wird nur bis heute.
    expect(hochrechnungFuer(s, '2026-11-06')!.stichtag).toBe('2026-11-06')
    // Abgeschlossenes Quartal: keine Hochrechnung.
    expect(hochrechnungFuer(s, '2027-01-05')).toBeNull()
  })
})
