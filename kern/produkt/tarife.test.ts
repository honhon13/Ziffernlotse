import { describe, expect, it } from 'vitest'
import { MERKMALE } from './lizenzstand'
import { LIZENZ, TARIFE, merkmaleVon, preisJahr, preistext, tarif, tarifName, tarifVon } from './tarife'

describe('Lizenz', () => {
  it('es gibt genau eine Lizenz, 99 € je Monat', () => {
    expect(TARIFE).toHaveLength(1)
    expect(LIZENZ.preisMonat).toBe(99)
  })

  it('abgerechnet wird jährlich: 1.188 €', () => {
    expect(preisJahr()).toBe(1188)
  })

  it('die Lizenz enthält alle Zusätze (außer dem Kennzeichen der Testlizenz)', () => {
    expect([...LIZENZ.merkmale].sort()).toEqual(MERKMALE.filter((m) => m !== 'test').sort())
  })

  it('eine Testlizenz bekommt zusätzlich das Merkmal test', () => {
    expect(merkmaleVon({ tarif: 'lizenz', quelle: 'test' }).sort()).toEqual(['ki', 'test'])
    expect(merkmaleVon({ tarif: 'lizenz', quelle: 'paddle' })).toEqual(['ki'])
    expect(merkmaleVon({ tarif: 'basis', quelle: 'manuell' })).toEqual(['ki'])
  })

  it('alte Kennungen und Zusätze ergeben die eine Lizenz', () => {
    expect(tarif('basis')).toBe(LIZENZ)
    expect(tarif('pro')).toBe(LIZENZ)
    expect(tarifVon([])).toBe(LIZENZ)
    expect(tarifVon(['ki'])).toBe(LIZENZ)
  })

  it('alte Lizenzen behalten in der Verwaltung ihren Namen', () => {
    expect(tarifName('basis')).toBe('Basis (bis 12/2026)')
    expect(tarifName('pro')).toBe('Pro (bis 12/2026)')
    expect(tarifName('lizenz')).toBe('Ziffernlotse')
  })

  it('Preise lesen sich deutsch', () => {
    expect(preistext(99)).toBe('99 €')
    expect(preistext(1188)).toBe('1.188 €')
    expect(preistext(79.5)).toBe('79,50 €')
  })
})
