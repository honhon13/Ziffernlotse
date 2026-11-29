import { describe, expect, it } from 'vitest'
import { mitAltersklasse, verbinde, zaehleLeistungen } from './abrechnung'
import { PREISE_ANZAHL, ebmPreisCent } from './ebmpreise'
import { alsEuro } from './zeitprofil'
import { EBM_ANZAHL, EBM_STAND, ebmZeit, istEbmZiffer } from './ebmzeiten'

describe('Prüfzeiten des EBM (Anhang 3)', () => {
  it('führt die Fassung und eine plausible Zahl an Ziffern', () => {
    expect(EBM_STAND).toMatch(/^\d\/\d{4}$/)
    expect(EBM_ANZAHL).toBeGreaterThan(2000)
  })

  it('kennt die Zeiten der hausärztlichen Ziffern', () => {
    expect(ebmZeit('03230')).toMatchObject({ pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' })
    expect(ebmZeit('01410')).toMatchObject({ pruefzeitMinuten: 13, eignung: 'TAG_UND_QUARTAL' })
    expect(ebmZeit('03220')).toMatchObject({ pruefzeitMinuten: 8, eignung: 'NUR_QUARTAL' })
    expect(ebmZeit('03360')).toMatchObject({ pruefzeitMinuten: 4, eignung: 'NUR_QUARTAL' })
    expect(ebmZeit('03362')).toMatchObject({ pruefzeitMinuten: 9, eignung: 'NUR_QUARTAL' })
    expect(ebmZeit('01732')).toMatchObject({ pruefzeitMinuten: 15, eignung: 'TAG_UND_QUARTAL' })
    expect(ebmZeit('35100')).toMatchObject({ pruefzeitMinuten: 15, eignung: 'TAG_UND_QUARTAL' })
  })

  it('führt Ziffern ohne Prüfzeit mit 0 Minuten und ohne Eignung', () => {
    expect(ebmZeit('03040')).toMatchObject({ pruefzeitMinuten: 0, eignung: 'KEINE' })
    expect(ebmZeit('03010')).toMatchObject({ pruefzeitMinuten: 0, eignung: 'KEINE' })
  })

  it('gibt der Versichertenpauschale nur je Altersklasse eine Zeit', () => {
    expect(ebmZeit('03000')).toBeUndefined()
    expect(istEbmZiffer('03000')).toBe(true)
    expect(istEbmZiffer('99123')).toBe(false)
    expect([1, 2, 3, 4, 5].map((k) => ebmZeit(`0300${k}`)?.pruefzeitMinuten)).toEqual([16, 11, 9, 11, 16])
    expect(ebmZeit('03003')?.eignung).toBe('NUR_QUARTAL')
    expect(ebmZeit('04005')?.pruefzeitMinuten).toBe(16)
  })

  it('liest auch Ziffern mit Buchstaben am Ende und kennt Fremdes nicht', () => {
    expect(ebmZeit('03230A')?.pruefzeitMinuten).toBe(10)
    expect(ebmZeit('99999')).toBeUndefined()
  })

  it('rechnet Labor und Kostenpauschalen ohne Zeit (Anmerkung 1 des Anhangs)', () => {
    expect(ebmZeit('32030')).toMatchObject({ pruefzeitMinuten: 0, eignung: 'KEINE' })
    expect(ebmZeit('40110')).toMatchObject({ pruefzeitMinuten: 0, eignung: 'KEINE' })
  })
})

describe('Altersklassen der Versichertenpauschale', () => {
  it('ordnet nach den Grenzen des EBM zu', () => {
    expect(mitAltersklasse('03000', 3)).toBe('03001')
    expect(mitAltersklasse('03000', 4)).toBe('03002')
    expect(mitAltersklasse('03000', 17)).toBe('03002')
    expect(mitAltersklasse('03000', 18)).toBe('03003')
    expect(mitAltersklasse('03000', 53)).toBe('03003')
    expect(mitAltersklasse('03000', 54)).toBe('03004')
    expect(mitAltersklasse('03000', 74)).toBe('03004')
    expect(mitAltersklasse('03000', 75)).toBe('03005')
    expect(mitAltersklasse('04000', 2)).toBe('04001')
  })

  it('lässt andere Ziffern und Fälle ohne Alter unverändert', () => {
    expect(mitAltersklasse('03230', 80)).toBe('03230')
    expect(mitAltersklasse('03000', null)).toBe('03000')
  })

  it('zählt die Pauschale aus der Abrechnung in ihrer Altersklasse — ohne das Geburtsdatum weiterzugeben', () => {
    const zeilen = zaehleLeistungen(
      [
        { geburtsdatum: '1946-05-01', leistungen: [{ datum: '2026-10-05', gop: '03000', anzahl: 1 }] },
        { geburtsdatum: '1990-12-24', leistungen: [{ datum: '2026-10-05', gop: '03000', anzahl: 1 }, { datum: '2026-10-05', gop: '03230', anzahl: 1 }] },
        { geburtsdatum: null, leistungen: [{ datum: '2026-10-05', gop: '03000', anzahl: 1 }] },
      ],
      '2026-10-01',
      '2026-12-31'
    )
    expect(zeilen).toEqual(
      expect.arrayContaining([
        { tag: '2026-10-05', gop: '03005', anzahl: 1 },
        { tag: '2026-10-05', gop: '03003', anzahl: 1 },
        { tag: '2026-10-05', gop: '03000', anzahl: 1 },
        { tag: '2026-10-05', gop: '03230', anzahl: 1 },
      ])
    )
    expect(JSON.stringify(zeilen)).not.toContain('1946')
  })

  it('rechnet die Abrechnung mit den festen Zeiten — nur die Pauschale ohne Alter bleibt Lücke', () => {
    const verbund = verbinde(
      [
        { tag: '2026-10-05', gop: '03005', anzahl: 2 },
        { tag: '2026-10-05', gop: '03230', anzahl: 3 },
        { tag: '2026-10-05', gop: '03000', anzahl: 1 },
      ],
      { get: ebmZeit },
      []
    )
    expect(verbund.luecken.map((l) => l.gop)).toEqual(['03000'])
    expect(verbund.posten.reduce((s, p) => s + p.anzahl * p.pruefzeitMinuten, 0)).toBe(2 * 16 + 3 * 10)
  })
})

describe('Preise laut EBM', () => {
  it('kennt den Preis der Ziffern in Cent', () => {
    expect(PREISE_ANZAHL).toBeGreaterThan(2500)
    // Keine festen Beträge: Der Orientierungswert ändert sich jedes Jahr, und
    // diese Tests müssen auch die nächste Fassung der KBV durchlassen.
    for (const gop of ['03230', '01410', '03220', '01732']) {
      expect(ebmPreisCent(gop), gop).toBeGreaterThan(300)
      expect(ebmPreisCent(gop), gop).toBeLessThan(20_000)
    }
    expect(ebmPreisCent('01410')).toBeGreaterThan(ebmPreisCent('01413')!)
    expect(ebmPreisCent('03230A')).toBe(ebmPreisCent('03230'))
  })

  it('führt die Versichertenpauschale nur je Altersklasse', () => {
    expect(ebmPreisCent('03000')).toBeNull()
    const klassen = [1, 2, 3, 4, 5].map((k) => ebmPreisCent(`0300${k}`)!)
    expect(klassen.every((cent) => cent > 500 && cent < 10_000)).toBe(true)
    // Die Jüngsten und die Ältesten sind am höchsten bewertet, die Mitte am niedrigsten.
    expect(Math.min(...klassen)).toBe(klassen[2])
  })

  it('kennt Fremdes nicht und schreibt Beträge deutsch', () => {
    expect(ebmPreisCent('99123')).toBeNull()
    expect(alsEuro(1631)).toBe('16,31 €')
    expect(alsEuro(123456)).toBe('1.234,56 €')
  })
})
