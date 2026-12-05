import { describe, expect, it } from 'vitest'
import { leseKvdt } from './kvdt'
import { baueBestand } from './pruefung'
import { aerzteIm, auffaellig, grenzenFuer, pruefzeiten, stundenText } from './pruefzeiten'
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
    expect(stundenText(234)).toBe('3,9 h')
    expect(stundenText(720)).toBe('12 h')
  })
})
