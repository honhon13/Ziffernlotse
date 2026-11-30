import { describe, expect, it } from 'vitest'
import { MERKMALE } from './lizenzstand'
import { TARIFE, preisJahr, preistext, tarif, tarifVon } from './tarife'

describe('Tarife', () => {
  it('Basis kostet 50 €, Pro 80 € je Monat', () => {
    expect(tarif('basis').preisMonat).toBe(50)
    expect(tarif('pro').preisMonat).toBe(80)
  })

  it('abgerechnet wird jährlich: 600 € und 960 €', () => {
    expect(preisJahr(tarif('basis'))).toBe(600)
    expect(preisJahr(tarif('pro'))).toBe(960)
  })

  it('nur Pro enthält die KI-Frage', () => {
    expect(tarif('basis').merkmale).toEqual([])
    expect(tarif('pro').merkmale).toEqual(['ki'])
  })

  it('Pro enthält alles aus Basis', () => {
    expect(tarif('pro').leistungen[0]).toBe('Alles aus Basis')
    for (const m of tarif('basis').merkmale) expect(tarif('pro').merkmale).toContain(m)
  })

  it('jeder Tarif nennt nur Zusätze, die eine Lizenz kennt', () => {
    for (const t of TARIFE) for (const m of t.merkmale) expect(MERKMALE).toContain(m)
  })

  it('der Tarif folgt aus den Zusätzen einer Lizenz — auch bei Lizenzen von vor den Tarifen', () => {
    expect(tarifVon([]).id).toBe('basis')
    expect(tarifVon(['ki']).id).toBe('pro')
    expect(tarifVon(['unbekannt']).id).toBe('basis')
  })

  it('Preise lesen sich deutsch', () => {
    expect(preistext(50)).toBe('50 €')
    expect(preistext(79.5)).toBe('79,50 €')
  })
})
