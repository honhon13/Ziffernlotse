import { describe, expect, it } from 'vitest'
import { REGELN } from '../kvabrechnung/regeln'
import { FACHGRUPPEN, PRAXISSOFTWARE, REGIONEN, REGIONSREGELN, STANDARDPROFIL, VERFUEGBARE_REGIONEN, aktiveRegion, giltFuer, leseProfil, mitRegion } from './regionen'

describe('Regionen und Geltung', () => {
  it('führt 17 KV-Bezirke mit eindeutigen Kennungen', () => {
    expect(REGIONEN).toHaveLength(17)
    expect(new Set(REGIONEN.map((r) => r.id)).size).toBe(17)
  })

  it('das Standardprofil ist verfügbar', () => {
    expect(REGIONEN.find((r) => r.id === STANDARDPROFIL.region)?.verfuegbar).toBe(true)
    expect(FACHGRUPPEN.find((f) => f.id === STANDARDPROFIL.fachgruppe)?.verfuegbar).toBe(true)
    expect(PRAXISSOFTWARE.some((p) => p.id === STANDARDPROFIL.praxissoftware)).toBe(true)
  })

  it('jede regionale Zuordnung nennt eine Regel und einen Bezirk, die es gibt', () => {
    const ids = new Set(REGELN.map((r) => r.id))
    for (const [regel, bezirk] of Object.entries(REGIONSREGELN)) {
      expect(ids.has(regel), regel).toBe(true)
      expect(REGIONEN.some((r) => r.id === bezirk), bezirk).toBe(true)
    }
  })

  it('jede Regel, deren Fundstelle die KVWL nennt, ist Westfalen-Lippe zugeordnet', () => {
    // Die Wache für später: Wer eine Regel aus dem Verzeichnis der KVWL schreibt, muss sie zuordnen.
    const offen = REGELN.filter((r) => /KVWL|Westfalen-Lippe/.test(r.fundstelle) && REGIONSREGELN[r.id] !== 'kvwl').map((r) => r.id)
    expect(offen).toEqual([])
  })

  it('bundesweite Regeln gelten überall, regionale nur in ihrem Bezirk', () => {
    const anderswo = { ...STANDARDPROFIL, region: 'kvsh' }
    expect(giltFuer('VP_MEHRFACH', STANDARDPROFIL)).toBe(true)
    expect(giltFuer('VP_MEHRFACH', anderswo)).toBe(true)
    expect(giltFuer('DMP_DOKU_MEHRFACH', STANDARDPROFIL)).toBe(true)
    expect(giltFuer('DMP_DOKU_MEHRFACH', anderswo)).toBe(false)
  })

  it('alle 17 KVen sind verfügbar, Profile für Bayern bleiben erhalten', () => {
    expect(VERFUEGBARE_REGIONEN.map((r) => r.id)).toEqual(REGIONEN.map((r) => r.id))
    expect(VERFUEGBARE_REGIONEN).toHaveLength(17)
    expect(leseProfil({ region: 'kvb', fachgruppe: 'hausarzt', praxissoftware: 'interarzt' }).region).toBe('kvb')
  })

  it('Kontaktkennzeichen nur mit Fundstelle der eigenen KV — keine Nummer in zwei Bezirken', () => {
    const kennzeichen = REGIONEN.flatMap((r) => (r.kontaktkennzeichen ? [r.kontaktkennzeichen.gop] : []))
    expect(new Set(kennzeichen).size).toBe(kennzeichen.length)
    for (const r of REGIONEN) if (r.kontaktkennzeichen) expect(r.kontaktkennzeichen.quelle).toContain(r.kurz)
  })

  it('setzeRegion nimmt nur verfügbare Bezirke, mitRegion stellt zurück', () => {
    const vorher = aktiveRegion()
    expect(mitRegion('kvb', () => aktiveRegion())).toBe('kvb')
    expect(mitRegion('kvsh', () => aktiveRegion())).toBe('kvsh')
    expect(mitRegion('kvxx', () => aktiveRegion())).toBe(STANDARDPROFIL.region)
    expect(aktiveRegion()).toBe(vorher)
  })

  it('für eine Fachgruppe ohne Regelwerk gilt nichts', () => {
    expect(giltFuer('VP_MEHRFACH', { ...STANDARDPROFIL, fachgruppe: 'facharzt' })).toBe(false)
  })

  it('liest Profile tolerant: Unbekanntes fällt auf den Standard', () => {
    expect(leseProfil(null)).toEqual(STANDARDPROFIL)
    expect(leseProfil({ region: 'kvxx', fachgruppe: 'x', praxissoftware: 'andere' })).toEqual({ ...STANDARDPROFIL, praxissoftware: 'andere' })
  })
})
