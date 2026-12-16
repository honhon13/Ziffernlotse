import { describe, expect, it } from 'vitest'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'

/**
 * Regeln, die nach dem Abgleich mit Dr. Clever (Dezember 2026) angepasst
 * wurden: 03221 allein an einem Tag, Geriatrie, Versorgungspauschale und das
 * Labor der Gesundheitsuntersuchung. Alle Scheine sind erfunden.
 */

const T1 = '2026-10-05'
const T2 = '2026-11-02'
const VOR: Record<string, string> = { '2026-1': '2026-02-02', '2026-2': '2026-05-04', '2026-3': '2026-08-03' }
const KHK: [string, string][] = [['I25.19', 'G']]

const am = (datum: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop }))
function schein(leistungen: Testleistung[], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: '2026-4', geburtsdatum: '1950-05-05', leistungen, diagnosen: KHK, dauerdiagnosen: KHK, ...mehr }
}

/** Prüft Q4/2026; eine zweite Person sorgt dafür, dass jedes Quartal geladen ist und die Praxis Labor abrechnet. */
function regeln(scheine: Testschein[], praefix: string): string[] {
  const quartale = [...Object.keys(VOR), '2026-4']
  const dateien = quartale.map((q) =>
    leseKvdt(
      baueTestdatei([
        ...scheine.filter((s) => s.quartal === q),
        schein(am(VOR[q] ?? T1, '03003', '32880', '32881', '32882'), { patientennummer: '99', quartal: q, geburtsdatum: '1990-01-01', diagnosen: [['J06.9', 'G']], dauerdiagnosen: [] }),
      ])
    )
  )
  return pruefe(baueBestand(dateien), ['2026-4'])
    .filter((h) => h.patientennummer === '1' && h.regel.startsWith(praefix))
    .map((h) => `${h.regel}:${h.gop}`)
    .sort()
}
const vorher = (gops = ['03004', '03220']) => Object.entries(VOR).map(([q, tag]) => schein(am(tag, ...gops), { quartal: q }))

describe('03221 an einem eigenen Tag', () => {
  it('ein Tag nur mit der 03221 zählt als zweiter Kontakt', () => {
    expect(regeln([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '03221')])], 'INTENSIV_')).toEqual([])
  })
  it('auf einem Rezepttag nicht', () => {
    expect(regeln([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '01820', '03221')])], 'INTENSIV_')).toEqual(['INTENSIV_ZWEI_KONTAKTE:03221'])
  })
  it('03221 fehlt auch, wenn beide Kontakte vor dem Tag der 03220 lagen', () => {
    expect(regeln([...vorher(), schein([...am(T1, '03004'), ...am('2026-10-20', '91215'), ...am(T2, '03220')])], 'INTENSIV_')).toEqual(['INTENSIV_FEHLT:03221'])
  })
})

describe('Geriatrie', () => {
  const alt = { geburtsdatum: '1940-01-01' }
  it('schlägt ein zweites Basisassessment vor, solange im Krankheitsfall erst eines steht', () => {
    const q3 = schein(am(VOR['2026-3'], '03004', '03360'), { ...alt, quartal: '2026-3', diagnosen: [['R26.8', 'G']] })
    expect(regeln([q3, schein(am(T1, '03005'), { ...alt, diagnosen: [['R26.8', 'G']] })], 'GERIATRIE_ASSESSMENT')).toEqual(['GERIATRIE_ASSESSMENT_MOEGLICH:03360'])
    const q2 = schein(am(VOR['2026-2'], '03004', '03360'), { ...alt, quartal: '2026-2' })
    expect(regeln([q2, q3, schein(am(T1, '03005'), { ...alt, diagnosen: [['R26.8', 'G']] })], 'GERIATRIE_ASSESSMENT')).toEqual([])
  })
  it('nimmt das Syndrom aus einem Vorquartal und kennt Depression und chronischen Schmerz', () => {
    const q3 = schein(am(VOR['2026-3'], '03004'), { ...alt, quartal: '2026-3', diagnosen: [['F32.1', 'G']] })
    expect(regeln([q3, schein(am(T1, '03005'), { ...alt, diagnosen: [['I10.90', 'G']] })], 'GERIATRIE_ASSESSMENT')).toEqual(['GERIATRIE_ASSESSMENT_MOEGLICH:03360'])
    expect(regeln([schein(am(T1, '03005'), { ...alt, diagnosen: [['R52.2', 'G']] })], 'GERIATRIE_ASSESSMENT')).toEqual(['GERIATRIE_ASSESSMENT_MOEGLICH:03360'])
  })
  it('unter 70 nur mit Demenz oder Parkinson', () => {
    const jung = { geburtsdatum: '1962-01-01' }
    expect(regeln([schein(am(T1, '03004'), { ...jung, diagnosen: [['R26.8', 'G']] })], 'GERIATRIE_ASSESSMENT')).toEqual([])
    expect(regeln([schein(am(T1, '03004'), { ...jung, diagnosen: [['G30.1', 'G']] })], 'GERIATRIE_ASSESSMENT')).toEqual(['GERIATRIE_ASSESSMENT_MOEGLICH:03360'])
  })
  it('03362 möglich mit einem Basisassessment aus einem Vorquartal', () => {
    const q3 = schein(am(VOR['2026-3'], '03004', '03360'), { ...alt, quartal: '2026-3' })
    expect(regeln([q3, schein([...am(T1, '03005'), ...am(T2, '03230')], alt)], 'GERIATRIE_BETREUUNG')).toEqual(['GERIATRIE_BETREUUNG_MOEGLICH:03362'])
  })
})

describe('Versorgungspauschale möglich', () => {
  const ohneChroniker = (diagnosen: [string, string][], dauerdiagnosen: [string, string][]) =>
    regeln([schein(am(T1, '03004'), { geburtsdatum: '1970-01-01', diagnosen, dauerdiagnosen })], 'VSP_MOEGLICH')
  it('bei genau einer der vier Erkrankungen', () => {
    expect(ohneChroniker([], [['I10.90', 'G']])).toEqual(['VSP_MOEGLICH:03100'])
  })
  it('nicht bei zweien, etwa Hypertonie und Hyperlipidämie', () => {
    expect(ohneChroniker([], [['I10.90', 'G'], ['E78.0', 'G']])).toEqual([])
  })
  it('nicht neben einer schwereren Erkrankung ohne Dauerkennzeichen', () => {
    expect(ohneChroniker([['I50.13', 'G']], [['I10.90', 'G']])).toEqual([])
  })
})

describe('Labor der Gesundheitsuntersuchung', () => {
  it('schlägt 32880 bis 32882 vor, wenn die 01732 ab 35 ohne Labor steht', () => {
    expect(regeln([schein(am(T1, '03004', '01732'), { geburtsdatum: '1970-01-01' })], 'GU_LABOR')).toEqual([
      'GU_LABOR_FEHLT:32880',
      'GU_LABOR_FEHLT:32881',
      'GU_LABOR_FEHLT:32882',
    ])
  })
  it('schweigt, wenn eine davon schon steht oder die Person jünger als 35 ist', () => {
    expect(regeln([schein([...am(T1, '03004', '01732'), ...am(T2, '32882')], { geburtsdatum: '1970-01-01' })], 'GU_LABOR')).toEqual([])
    expect(regeln([schein(am(T1, '03003', '01732'), { geburtsdatum: '2000-01-01' })], 'GU_LABOR')).toEqual([])
  })
})
