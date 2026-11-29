import { describe, expect, it } from 'vitest'
import { centVon, punkteAusCent } from './ebm'
import { hinweistext } from './konfiguration'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { REGELN } from './regeln'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/** Regeln der Stufe 4: Chroniker, Impfungen, Vorsorge und der Rest. Alle Scheine sind erfunden. */

function schein(leistungen: Testleistung[], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: '2026-3', geburtsdatum: '1980-05-05', leistungen, diagnosen: [['J06.9', 'G']], ...mehr }
}
const am = (datum: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop, charge: gop.startsWith('89') }))
function hinweise(scheine: Testschein[], pruefquartal = '2026-3'): Hinweis[] {
  const jeQuartal = new Map<string, Testschein[]>()
  for (const s of scheine) jeQuartal.set(s.quartal, [...(jeQuartal.get(s.quartal) ?? []), s])
  // Die breiten Vorschläge der Stufe 5 haben ihre eigenen Tests (stufe5.test.ts).
  return pruefe(baueBestand([...jeQuartal.keys()].sort().map((q) => leseKvdt(baueTestdatei(jeQuartal.get(q)!)))), [pruefquartal as never]).filter(
    (x) => !['IMPFUNG_STANDARD_AB_60', 'DMP_DIABETES_MOEGLICH'].includes(x.regel)
  )
}
const regeln = (h: Hinweis[]) => h.filter((x) => x.patientennummer === '1').map((x) => x.regel).sort()
const nur = (h: Hinweis[], regel: string) => h.filter((x) => x.regel === regel)

// Drittes Quartal: Dort schweigt der Vorschlag zur Grippeimpfung, und die Tests bleiben bei ihrer Regel.
const T1 = '2026-07-06'
const T2 = '2026-08-10'

describe('Chronikerpauschale und Versorgungspauschale', () => {
  it('CHRONIKER_AUSSCHLUSS: neben Psychotherapie und 32779 im Quartal, neben 03370 nur am selben Tag', () => {
    const chroniker = { dauerdiagnosen: [['E11.90', 'G']] as [string, string][] }
    expect(nur(hinweise([schein([...am(T1, '03003', '03220'), ...am(T2, '35150')], chroniker)]), 'CHRONIKER_AUSSCHLUSS')[0]).toMatchObject({
      gop: '03220', angaben: { neben: '35150' },
    })
    expect(nur(hinweise([schein(am(T1, '03003', '03220', '32779'), chroniker)]), 'CHRONIKER_AUSSCHLUSS')).toHaveLength(1)
    expect(nur(hinweise([schein(am(T1, '03003', '03220', '03370'), chroniker)]), 'CHRONIKER_AUSSCHLUSS')).toHaveLength(1)
    expect(nur(hinweise([schein([...am(T1, '03003', '03220'), ...am(T2, '03370')], chroniker)]), 'CHRONIKER_AUSSCHLUSS')).toEqual([])
    expect(nur(hinweise([schein(am(T1, '03003', '03220', '35100'), chroniker)]), 'CHRONIKER_AUSSCHLUSS')).toEqual([])
  })

  it('VSP_MOEGLICH: nur eine leichte Erkrankung, 18 bis 74 Jahre, ohne 03220', () => {
    const leicht = { dauerdiagnosen: [['I10.90', 'G']] as [string, string][] }
    const h = hinweise([schein(am(T1, '03003'), leicht)])
    expect(regeln(h)).toEqual(['VSP_MOEGLICH'])
    // 356 Punkte statt zweimal 114.
    expect(h[0]).toMatchObject({ gop: '03100', punkte: 128 })

    expect(regeln(hinweise([schein(am(T1, '03003', '03220'), leicht)]))).toEqual([])
    expect(regeln(hinweise([schein(am(T1, '03005'), { ...leicht, geburtsdatum: '1940-01-01' })]))).toEqual([])
    expect(regeln(hinweise([schein(am(T1, '03003'), { dauerdiagnosen: [['I10.91', 'G']] })]))).toEqual([])
    expect(regeln(hinweise([schein(am(T1, '03003'), { dauerdiagnosen: [['I10.90', 'V']] })]))).toEqual([])
    // Mit einer schwereren Erkrankung ist es ein Fall für die Chronikerpauschale.
    expect(regeln(hinweise([schein(am(T1, '03003'), { dauerdiagnosen: [['I10.90', 'G'], ['E11.90', 'G']] })]))).toEqual(['CHRONIKER_MOEGLICH'])
  })
})

describe('Häufigkeiten und Ausschlüsse', () => {
  it('EINMAL_IM_FALL und EINMAL_AM_TAG', () => {
    const chroniker = { dauerdiagnosen: [['E11.90', 'G']] as [string, string][] }
    const doppelt = nur(hinweise([schein([...am(T1, '03003', '03220'), ...am(T2, '03220', '03221')], chroniker)]), 'EINMAL_IM_FALL')
    expect(doppelt).toHaveLength(1)
    expect(doppelt[0]).toMatchObject({ gop: '03220', punkte: 130, angaben: { anzahl: 2 } })

    expect(nur(hinweise([schein(am(T1, '03003', '02300', '02300'))]), 'EINMAL_AM_TAG')[0]).toMatchObject({ gop: '02300', punkte: 68 })
    expect(nur(hinweise([schein([...am(T1, '03003', '02300'), ...am(T2, '02300')])]), 'EINMAL_AM_TAG')).toEqual([])
  })

  it('REZEPT_NEBEN_LEISTUNG: 01820 nur allein am Tag — Porto und Kennziffern stören nicht', () => {
    expect(regeln(hinweise([schein([...am(T1, '03003'), ...am(T2, '01820', '40110', '91215')])]))).toEqual([])
    expect(regeln(hinweise([schein(am(T1, '03003', '01820'))]))).toEqual(['REZEPT_NEBEN_LEISTUNG'])
  })

  it('BESUCH_DOPPELT und SONOGRAPHIE_HAEUFIGKEIT', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '01410', '01413'))]), 'BESUCH_DOPPELT')[0]).toMatchObject({ gop: '01410', angaben: { neben: '01413' } })
    expect(nur(hinweise([schein([...am(T1, '03003', '01410'), ...am(T2, '01411')])]), 'BESUCH_DOPPELT')).toEqual([])
    const sono = hinweise([schein([...am(T1, '03003', '33042'), ...am(T2, '33042'), ...am('2026-09-01', '33042')])])
    expect(nur(sono, 'SONOGRAPHIE_HAEUFIGKEIT')[0]).toMatchObject({ punkte: 143, angaben: { anzahl: 3 } })
  })
})

describe('Vorsorge', () => {
  it('GU_NEBEN_LABOR: meldet die Laborziffer am Tag der 01732', () => {
    const h = hinweise([schein(am(T1, '03003', '01732', '01734', '32033', '32089'))])
    expect(regeln(h)).toEqual(['GU_NEBEN_LABOR'])
    expect(h[0]).toMatchObject({ gop: '32033', angaben: { neben: '01732' } })
    expect(regeln(hinweise([schein([...am(T1, '03003', '01732', '01734'), ...am(T2, '32033')])]))).toEqual([])
  })

  it('GU_NEBEN_HAUTKREBS und Zuschläge ohne Grundleistung', () => {
    expect(regeln(hinweise([schein(am(T1, '03003', '01732', '01734', '01745'))]))).toEqual(['GU_NEBEN_HAUTKREBS'])
    const ohne = nur(hinweise([schein(am(T1, '03003', '01746'))]), 'VORSORGE_VORAUSSETZUNG')
    expect(ohne[0]).toMatchObject({ gop: '01746', angaben: { neben: '01732' } })
  })

  it('VORSORGE_VORAUSSETZUNG: Alter am Tag der Leistung', () => {
    // Wird am 20.7. 50 Jahre alt.
    const geburt = { geburtsdatum: '1976-07-20' }
    expect(nur(hinweise([schein(am(T1, '03003', '01740'), geburt)]), 'VORSORGE_VORAUSSETZUNG')[0]).toMatchObject({ gop: '01740', angaben: { grenze: 50 } })
    expect(nur(hinweise([schein([...am(T1, '03003'), ...am(T2, '01740', '01737')], geburt)]), 'VORSORGE_VORAUSSETZUNG')).toEqual([])
  })

  it('VORSORGE_INTERVALL: nur mit geladener Vorgeschichte', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '01732', '01734'))]), 'VORSORGE_INTERVALL')).toEqual([])
    const mitVorjahr = hinweise([
      schein(am('2025-08-04', '03003', '01732', '01734', '01480'), { quartal: '2025-3' }),
      schein(am(T1, '03003', '01732', '01480')),
    ])
    expect(nur(mitVorjahr, 'VORSORGE_INTERVALL').map((x) => [x.gop, x.angaben.bezug]).sort()).toEqual([['01480', '2025-3'], ['01732', '2025-3']])
    // Die 01480 aus dem vorletzten Kalenderjahr ist in Ordnung.
    const alt = hinweise([schein(am('2024-08-05', '03003', '01480'), { quartal: '2024-3' }), schein(am(T1, '03003', '01480'))])
    expect(nur(alt, 'VORSORGE_INTERVALL')).toEqual([])
  })

  it('VORSORGE_HEPATITIS: ab 35, wenn der Zuschlag fehlt', () => {
    expect(regeln(hinweise([schein(am(T1, '03003', '01732'))]))).toEqual(['VORSORGE_HEPATITIS'])
    expect(regeln(hinweise([schein(am(T1, '03003', '01732'), { geburtsdatum: '2000-01-01' })]))).toEqual([])
    const schonGehabt = hinweise([schein(am('2023-08-07', '03003', '01732', '01734'), { quartal: '2023-3' }), schein(am(T1, '03003', '01732'))])
    expect(nur(schonGehabt, 'VORSORGE_HEPATITIS')).toEqual([])
  })

  it('VORSORGE_HAUTKREBS_ZUSCHLAG: nur wenn die Praxis das Screening abrechnet', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '01732', '01734'))]), 'VORSORGE_HAUTKREBS_ZUSCHLAG')).toEqual([])
    const praxis = hinweise([schein(am(T1, '03003', '01732', '01734')), schein(am(T1, '03003', '01732', '01734', '01746'), { patientennummer: '2' })])
    expect(regeln(praxis)).toEqual(['VORSORGE_HAUTKREBS_ZUSCHLAG'])
  })
})

describe('Impfungen der KVWL', () => {
  it('IMPFUNG_UNBEKANNT: fehlender oder falscher Buchstabe, unbekannte Nummer', () => {
    expect(regeln(hinweise([schein(am(T1, '03003', '89105B'))]))).toEqual([])
    const ohneBuchstabe = hinweise([schein(am(T1, '03003', '89105'))])
    expect(regeln(ohneBuchstabe)).toEqual(['IMPFUNG_UNBEKANNT'])
    expect(ohneBuchstabe[0].angaben.grenze).toBeGreaterThan(0)
    expect(hinweistext('IMPFUNG_UNBEKANNT', '89105', ohneBuchstabe[0].angaben)).toContain('Buchstaben')
    const fremd = hinweise([schein(am(T1, '03003', '89777'))])
    expect(fremd[0]).toMatchObject({ regel: 'IMPFUNG_UNBEKANNT', angaben: { grenze: 0 } })
  })

  it('IMPFUNG_ALTER: Standardimpfungen ab 60, Ziffern „bis 17 Jahre"', () => {
    const jung = hinweise([schein(am(T1, '03003', '89111', '89128A'))])
    expect(nur(jung, 'IMPFUNG_ALTER').map((x) => [x.gop, x.angaben.grenze]).sort()).toEqual([['89111', 60], ['89128', 60]])
    expect(nur(hinweise([schein(am(T1, '03004', '89111', '89119'), { geburtsdatum: '1960-01-01' })]), 'IMPFUNG_ALTER')).toEqual([])
    expect(nur(hinweise([schein(am(T1, '03003', '89125B'))]), 'IMPFUNG_ALTER')[0]).toMatchObject({ gop: '89125', angaben: { grenze: 17 } })
    expect(nur(hinweise([schein(am(T1, '03003', '89112'))]), 'IMPFUNG_ALTER')).toEqual([])
  })

  it('IMPFUNG_DOPPELT: zweimal am Tag oder zwei Grippeimpfungen im Quartal', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '89105B', '89105B'))]), 'IMPFUNG_DOPPELT')).toHaveLength(1)
    const grippe = nur(hinweise([schein([...am(T1, '03003', '89112'), ...am(T2, '89112')])]), 'IMPFUNG_DOPPELT')
    expect(grippe[0]).toMatchObject({ gop: '89112', angaben: { anzahl: 2 } })
    expect(centVon(grippe[0].punkte, '2026-3')).toBeGreaterThan(1000)
    expect(nur(hinweise([schein([...am(T1, '03003', '89128A'), ...am(T2, '89128B')], { geburtsdatum: '1960-01-01' })]), 'IMPFUNG_DOPPELT')).toEqual([])
  })

  it('IMPFUNG_SATZUNGSLEISTUNG und IMPFSERIE_OFFEN', () => {
    expect(regeln(hinweise([schein(am(T1, '03003', '89809', '89809A'))]))).toEqual(['IMPFUNG_SATZUNGSLEISTUNG'])
    const offen = hinweise([schein(am(T1, '03004', '89128A'), { geburtsdatum: '1960-01-01' })])
    expect(regeln(offen)).toEqual(['IMPFSERIE_OFFEN'])
    expect(offen[0].punkte).toBeGreaterThan(0)
    expect(regeln(hinweise([schein([...am(T1, '03004', '89128A'), ...am(T2, '89128B')], { geburtsdatum: '1960-01-01' })]))).toEqual([])
  })

  it('IMPFUNG_GRIPPE_MOEGLICH: nur im vierten und ersten Quartal', () => {
    const alt = { geburtsdatum: '1955-01-01', quartal: '2026-4' }
    const h = hinweise([schein(am('2026-10-05', '03004'), alt)], '2026-4')
    expect(regeln(h)).toEqual(['IMPFUNG_GRIPPE_MOEGLICH'])
    expect(h[0].gop).toBe('89111')
    expect(regeln(hinweise([schein(am('2026-10-05', '03004', '89111'), alt)], '2026-4'))).toEqual([])
    // Sommer: kein Vorschlag.
    expect(regeln(hinweise([schein(am(T1, '03004'), { geburtsdatum: '1955-01-01' })]))).toEqual([])
    // Unter 60 nur mit chronischer Erkrankung — dann die Indikationsimpfung.
    const krank = hinweise([schein(am('2026-10-05', '03003', '03220'), { quartal: '2026-4', dauerdiagnosen: [['J44.19', 'G']] })], '2026-4')
    expect(nur(krank, 'IMPFUNG_GRIPPE_MOEGLICH')[0].gop).toBe('89112')
    expect(nur(hinweise([schein(am('2026-10-05', '03003'), { quartal: '2026-4' })], '2026-4'), 'IMPFUNG_GRIPPE_MOEGLICH')).toEqual([])
    // Im ersten Quartal zählt die Impfung vom Herbst.
    const herbst = hinweise(
      [schein(am('2026-11-02', '03004', '89111'), alt), schein(am('2027-01-11', '03004'), { geburtsdatum: '1955-01-01', quartal: '2027-1' })],
      '2027-1'
    )
    expect(nur(herbst, 'IMPFUNG_GRIPPE_MOEGLICH')).toEqual([])
  })

  it('rechnet Eurobeträge so in Punkte um, dass der Betrag wieder herauskommt', () => {
    expect(Math.abs(centVon(punkteAusCent(1109, '2026-4'), '2026-4') - 1109)).toBeLessThanOrEqual(7)
  })
})

describe('Regelwerk im Ganzen', () => {
  it('hat eindeutige Kennungen und zu jeder Regel Fundstelle und Beschreibung', () => {
    expect(new Set(REGELN.map((r) => r.id)).size).toBe(REGELN.length)
    for (const r of REGELN) {
      expect(r.fundstelle.length, r.id).toBeGreaterThan(5)
      expect(r.beschreibung.length, r.id).toBeGreaterThan(40)
    }
  })
})
