import { describe, expect, it } from 'vitest'
import { hinweistext } from './konfiguration'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { regel } from './regeln'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/**
 * Stufe 8: Reihenfolge im Quartal — ein Zuschlag nicht vor seiner
 * Grundleistung, eine Folgeleistung nicht vor ihrer Voraussetzung. Alle
 * Scheine sind erfunden.
 */

const REIHENFOLGE = [
  'CHRONIKER_REIHENFOLGE',
  'INTENSIV_VOR_ZWEITEM_KONTAKT',
  'CHRONIKER_VOR_VERSICHERTENPAUSCHALE',
  'GERIATRIE_REIHENFOLGE',
  'BAUCHAORTA_REIHENFOLGE',
  'IMPFSERIE_REIHENFOLGE',
  'DMP_REIHENFOLGE',
]

const T1 = '2026-10-05'
const T2 = '2026-11-02'
const T3 = '2026-12-07'
const VORQUARTALE: Record<string, string> = { '2026-1': '2026-02-02', '2026-2': '2026-05-04', '2026-3': '2026-08-03' }
const KHK: [string, string][] = [['I25.19', 'G']]

const am = (datum: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop, charge: gop.startsWith('89') }))
function schein(leistungen: Testleistung[], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: '2026-4', geburtsdatum: '1950-05-05', geschlecht: 'M', leistungen, diagnosen: KHK, dauerdiagnosen: KHK, ...mehr }
}
/** Prüft 2026-4. Die drei Vorquartale gelten als geladen, solange `geladen` sie nicht weglässt. */
function hinweise(scheine: Testschein[], geladen = Object.keys(VORQUARTALE)): Hinweis[] {
  const quartale = [...geladen, '2026-4']
  const dateien = quartale.map((q) =>
    leseKvdt(baueTestdatei([...scheine.filter((s) => s.quartal === q), schein(am(VORQUARTALE[q] ?? T1, '03003'), { patientennummer: '99', quartal: q, geburtsdatum: '1990-01-01' })]))
  )
  return pruefe(baueBestand(dateien), ['2026-4' as never]).filter((h) => h.patientennummer === '1' && REIHENFOLGE.includes(h.regel))
}
const namen = (h: Hinweis[]) => h.map((x) => x.regel).sort()

describe('Chronikerpauschalen 03220 und 03221 in der richtigen Reihenfolge', () => {
  it('schweigt, wenn die 03221 am Tag des zweiten persönlichen Kontakts steht', () => {
    expect(hinweise([schein([...am(T1, '03004', '03220'), ...am(T2, '03221')])])).toEqual([])
    // Auch ein späterer Tag ist in Ordnung.
    expect(hinweise([schein([...am(T1, '03004', '03220'), ...am(T2, '03230'), ...am(T3, '03221')])])).toEqual([])
  })

  it('meldet die 03221 vor der 03220', () => {
    const h = hinweise([schein([...am(T1, '03004', '03221'), ...am(T2, '03220')])])
    expect(namen(h)).toEqual(['CHRONIKER_REIHENFOLGE'])
    expect(h[0]).toMatchObject({ gop: '03221', angaben: { neben: '03220' }, tage: [T1], tagbezug: 'ziffer' })
    expect(regel('CHRONIKER_REIHENFOLGE')?.kategorie).toBe('PRUEFEN')
    expect(hinweistext(h[0].regel, h[0].gop, h[0].angaben)).toContain('vor der ersten')
  })

  it('meldet die 03221 am Tag des ersten Kontakts, wenn der zweite erst später war', () => {
    const h = hinweise([schein([...am(T1, '03004', '03220', '03221'), ...am(T2, '03230')])])
    expect(namen(h)).toEqual(['INTENSIV_VOR_ZWEITEM_KONTAKT'])
    expect(h[0]).toMatchObject({ gop: '03221', angaben: { tage: 2 }, tage: [T1] })
    expect(hinweistext(h[0].regel, h[0].gop, h[0].angaben)).toContain('zweiten')
    // Ein Video- oder Telefonkontakt zählt nicht als zweiter persönlicher — dann urteilt „ohne zwei persönliche Kontakte".
    expect(hinweise([schein([...am(T1, '03004', '03220', '03221'), ...am(T2, '03230', '01450')])])).toEqual([])
  })

  it('meldet die 03220 vor der Versichertenpauschale', () => {
    const h = hinweise([schein([...am(T1, '03230', '03220'), ...am(T2, '03004', '03221')])])
    expect(namen(h)).toEqual(['CHRONIKER_VOR_VERSICHERTENPAUSCHALE'])
    expect(h[0]).toMatchObject({ gop: '03220', angaben: { neben: '03000' } })
    // Am selben Tag ist es richtig.
    expect(hinweise([schein([...am(T1, '03004', '03220'), ...am(T2, '03221')])])).toEqual([])
  })
})

describe('Geriatrie: Betreuungskomplex nach dem Assessment', () => {
  const ALT = { geburtsdatum: '1940-01-01' }

  it('meldet die 03362 vor der 03360 im selben Quartal', () => {
    const h = hinweise([schein([...am(T1, '03005', '03362'), ...am(T2, '03360')], ALT)])
    expect(namen(h)).toEqual(['GERIATRIE_REIHENFOLGE'])
    expect(h[0]).toMatchObject({ gop: '03362', angaben: { neben: '03360' }, tage: [T1] })
  })

  it('schweigt bei richtiger Reihenfolge, nach einem Assessment im Vorquartal und ohne geladene Vorquartale', () => {
    expect(hinweise([schein([...am(T1, '03005', '03360'), ...am(T2, '03362')], ALT)])).toEqual([])
    const vorher = schein(am(VORQUARTALE['2026-2'], '03005', '03360'), { ...ALT, quartal: '2026-2' })
    expect(hinweise([vorher, schein([...am(T1, '03005', '03362'), ...am(T2, '03360')], ALT)])).toEqual([])
    expect(hinweise([schein([...am(T1, '03005', '03362'), ...am(T2, '03360')], ALT)], ['2026-3'])).toEqual([])
  })
})

describe('Bauchaorten-Screening: Aufklärung vor dem Ultraschall', () => {
  it('meldet die 01748 vor der 01747 im selben Quartal', () => {
    const h = hinweise([schein([...am(T1, '03005', '01748'), ...am(T2, '01747')])])
    expect(namen(h)).toEqual(['BAUCHAORTA_REIHENFOLGE'])
    expect(h[0]).toMatchObject({ gop: '01748', angaben: { neben: '01747' }, tage: [T1] })
  })

  it('meldet die 01747, wenn der Ultraschall schon in einem Vorquartal stand', () => {
    const vorher = schein(am(VORQUARTALE['2026-3'], '03005', '01748'), { quartal: '2026-3' })
    const h = hinweise([vorher, schein(am(T1, '03005', '01747'))])
    expect(namen(h)).toEqual(['BAUCHAORTA_REIHENFOLGE'])
    expect(h[0]).toMatchObject({ gop: '01747', angaben: { neben: '01748', bezug: '2026-3' } })
    expect(hinweistext(h[0].regel, h[0].gop, h[0].angaben)).toContain('3/2026')
  })

  it('schweigt bei richtiger Reihenfolge', () => {
    expect(hinweise([schein([...am(T1, '03005', '01747'), ...am(T2, '01748')])])).toEqual([])
    expect(hinweise([schein(am(T1, '03005', '01747', '01748'))])).toEqual([])
  })
})

describe('Impfserie und DMP: Erstes vor dem Folgenden', () => {
  it('meldet die letzte Dosis vor der ersten', () => {
    const h = hinweise([schein([...am(T1, '03005', '89128B'), ...am(T3, '89128A')])])
    expect(namen(h)).toEqual(['IMPFSERIE_REIHENFOLGE'])
    expect(h[0].gop).toBe('89128')
    expect(h[0].punkte).toBeGreaterThan(0)
    expect(hinweise([schein([...am(T1, '03005', '89128A'), ...am(T3, '89128B')])])).toEqual([])
  })

  it('meldet die DMP-Folgedokumentation vor der Erstdokumentation desselben Programms', () => {
    const h = hinweise([schein([...am(T1, '03005', '90242'), ...am(T2, '90241')])])
    expect(namen(h)).toEqual(['DMP_REIHENFOLGE'])
    expect(h[0]).toMatchObject({ gop: '90242', angaben: { neben: '90241' } })
    // Ein anderes Programm ist keine Verwechslung.
    expect(hinweise([schein([...am(T1, '03005', '90282'), ...am(T2, '90241')])])).toEqual([])
  })
})

describe('Beratung zur Darmkrebs-Früherkennung (01740)', () => {
  // Eine zweite Person mit 01740 zeigt, dass die Praxis die Beratung abrechnet.
  const andere = schein(am(T1, '03004', '01740'), { patientennummer: '50', geburtsdatum: '1970-01-01' })
  const darm = (scheine: Testschein[]) => {
    const dateien = [leseKvdt(baueTestdatei([...scheine, andere]))]
    return pruefe(baueBestand(dateien), ['2026-4' as never]).filter((h) => h.patientennummer === '1' && h.regel === 'VORSORGE_DARMKREBS_BERATUNG')
  }

  it('schlägt die 01740 zwischen 50 und 54 vor', () => {
    const h = darm([schein(am(T1, '03004'), { geburtsdatum: '1974-03-01' })])
    expect(h).toHaveLength(1)
    expect(h[0]).toMatchObject({ gop: '01740', angaben: { quartale: 1 } })
    expect(regel('VORSORGE_DARMKREBS_BERATUNG')?.kategorie).toBe('POTENZIAL')
    expect(hinweistext(h[0].regel, h[0].gop, h[0].angaben)).toContain('einmal im Leben')
  })

  it('schweigt unter 50, ab 55, mit 01740 im Fall und ohne persönlichen Kontakt', () => {
    expect(darm([schein(am(T1, '03003'), { geburtsdatum: '1980-03-01' })])).toEqual([])
    expect(darm([schein(am(T1, '03004'), { geburtsdatum: '1960-03-01' })])).toEqual([])
    expect(darm([schein(am(T1, '03004', '01740'), { geburtsdatum: '1974-03-01' })])).toEqual([])
    expect(darm([schein(am(T1, '03004', '01450'), { geburtsdatum: '1974-03-01' })])).toEqual([])
  })
})
