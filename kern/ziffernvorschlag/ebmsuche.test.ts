import { describe, expect, it } from 'vitest'
import { LEGENDEN_ANZAHL, fundstelle, hausarztuebersicht, legende, normalisiere, sucheEbm } from './ebmsuche'

const gops = (begriffe: string[], n = 6) => sucheEbm(begriffe, n).map((l) => l.gop)

describe('Suche im hinterlegten EBM', () => {
  it('kennt den Wortlaut der hausärztlichen Ziffern samt Fundstelle', () => {
    expect(LEGENDEN_ANZAHL).toBeGreaterThan(400)
    const l = legende('03230')!
    expect(l.text).toContain('Gespräch von mindestens 10 Minuten')
    expect(l.punkte).toBeGreaterThan(50)
    expect(fundstelle(l)).toMatch(/^EBM \d\/\d{4}, GOP 03230, Seite \d+$/)
    expect(l.zeit?.pruefzeitMinuten).toBe(10)
  })

  it('führt keine Ziffern anderer Fachgruppen', () => {
    expect(legende('04230')).toBeUndefined()
    expect(legende('13250')).toBeUndefined()
  })

  it('nennt für die Versichertenpauschale keine einzelne Punktzahl', () => {
    expect(legende('03000')?.punkte).toBeNull()
  })

  it('findet Ziffern über Wörter des Praxisalltags', () => {
    expect(gops(['Hausbesuch'])).toContain('01410')
    expect(gops(['problemorientiertes Gespräch'])[0]).toBe('03230')
    expect(gops(['Ultraschall Abdomen'])).toContain('33042')
    expect(gops(['geriatrisches Basisassessment'])[0]).toBe('03360')
    expect(gops(['Gesundheitsuntersuchung'])).toContain('01732')
    expect(gops(['Langzeit-EKG'])).toEqual(expect.arrayContaining(['03322']))
  })

  it('stellt eine genannte Ziffer nach vorn', () => {
    expect(gops(['03220 Chroniker'])[0]).toBe('03220')
    expect(gops(['01413'])).toEqual(['01413'])
  })

  it('findet nichts zu leeren oder nichtssagenden Begriffen', () => {
    expect(sucheEbm([''])).toEqual([])
    expect(sucheEbm(['der die das'])).toEqual([])
  })

  it('löst Umlaute auf', () => {
    expect(normalisiere('Ärztliches Gespräch, Größe')).toBe('aerztliches gespraech groesse')
  })

  it('gibt dem Modell eine Übersicht des Kapitels 3 mit', () => {
    const uebersicht = hausarztuebersicht()
    expect(uebersicht).toContain('03230 Problemorientiertes ärztliches Gespräch')
    expect(uebersicht.split('\n').length).toBeGreaterThan(30)
    expect(uebersicht.length).toBeLessThan(8000)
  })
})
