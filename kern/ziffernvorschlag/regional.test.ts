import { describe, expect, it } from 'vitest'
import { ebmPreisCent } from './ebmpreise'
import { fundstelle, legende, sucheEbm } from './ebmsuche'
import { ebmZeit, istEbmZiffer } from './ebmzeiten'
import { REGIONALZIFFERN, regionalvarianten, regionalziffer } from './regional'
import { fundstellenZu, neueWerkzeugbank } from './werkzeuge'

describe('Impfziffern der KVWL', () => {
  it('führt jede Ziffer einmal, im Format der Abrechnung', () => {
    const ziffern = REGIONALZIFFERN.map((z) => z.gop)
    expect(new Set(ziffern).size).toBe(ziffern.length)
    expect(ziffern.every((g) => /^89\d{3}[A-Z]?$/.test(g))).toBe(true)
    expect(ziffern.length).toBeGreaterThan(150)
  })

  it('kennt Bezeichnung und Vergütung', () => {
    expect(regionalziffer('89111')).toMatchObject({ bezeichnung: 'Impfung Influenza (Grippe) — Standardimpfung', preisCent: 1109 })
    expect(regionalziffer('89100A')?.bezeichnung).toContain('erste Dosen')
    expect(regionalziffer('89100R')?.bezeichnung).toContain('Auffrischung')
    expect(regionalziffer('89600B')?.preisCent).toBe(2429)
    expect(regionalziffer('89812')?.preisCent).toBeNull()
    expect(regionalziffer('89806C')?.bezeichnung).toContain('Satzungsleistung einzelner Krankenkassen')
  })

  it('findet eine Nummer auch ohne Buchstaben — so zählt sie die Probeabrechnung', () => {
    expect(regionalziffer('89100')?.gop).toBe('89100A')
    expect(regionalvarianten('89100').map((z) => z.gop)).toEqual(['89100A', '89100B', '89100R'])
    expect(regionalziffer('03230')).toBeUndefined()
    expect(regionalziffer('89100Z')).toBeUndefined()
  })

  it('zählt ohne Prüfzeit und lässt sich nicht überschreiben', () => {
    expect(ebmZeit('89111')).toMatchObject({ pruefzeitMinuten: 0, eignung: 'KEINE', regional: true })
    expect(ebmZeit('89100A')?.regional).toBe(true)
    expect(ebmZeit('03230')?.regional).toBeUndefined()
    expect(istEbmZiffer('89111')).toBe(true)
    expect(ebmPreisCent('89111')).toBe(1109)
    expect(ebmPreisCent('89116B')).toBe(1316)
  })

  it('steht in der Suche — auch unter den Wörtern des Alltags', () => {
    const gops = (text: string, n = 8) => sucheEbm([text], n).map((l) => l.gop)
    expect(gops('Grippeimpfung')).toEqual(expect.arrayContaining(['89111', '89112']))
    expect(gops('Tetanus Auffrischung')[0]).toBe('89124R')
    expect(gops('Gürtelrose Impfung')).toEqual(expect.arrayContaining(['89128A', '89128B']))
    expect(gops('89100')).toEqual(['89100A', '89100B', '89100R'])
    expect(gops('89100B')).toEqual(['89100B'])
    // Die Impfziffern verdrängen die Ziffern des EBM nicht.
    expect(gops('Hausbesuch')[0]).toBe('01410')
  })

  it('nennt als Fundstelle das Verzeichnis der KVWL', () => {
    expect(fundstelle(legende('89111')!)).toMatch(/^Symbolnummernverzeichnis der KVWL \(Stand \d{2}\.\d{2}\.\d{4}\), SNR 89111$/)
    const quellen = fundstellenZu('ZIFFER|89111|Grippe|?|?\nZIFFER|89100A|Diphtherie|?|?')
    expect(quellen).toHaveLength(2)
    expect(quellen.every((q) => q.url.startsWith('https://www.kvwl.de/'))).toBe(true)
  })

  it('liefert sie dem Modell mit Vergütung und dem Hinweis, dass es keine EBM-Ziffer ist', () => {
    const text = neueWerkzeugbank().fuehreAus('ebm_ziffer', { gops: ['89111', '89100a'] })
    expect(text).toContain('GOP 89111 — Impfung Influenza (Grippe) — Standardimpfung — regionale Impfziffer der KVWL, nicht EBM, 11,09 €')
    expect(text).toContain('GOP 89100A')
  })
})
