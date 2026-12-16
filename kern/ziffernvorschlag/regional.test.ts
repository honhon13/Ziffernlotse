import { describe, expect, it } from 'vitest'
import { ebmPreisCent } from './ebmpreise'
import { fundstelle, legende, sucheEbm } from './ebmsuche'
import { ebmZeit, istEbmZiffer } from './ebmzeiten'
import { regionalvarianten, regionalziffer, regionalziffern } from './regional'
import { DMP_SCHULUNGEN } from './regional.dmp'
import { fundstellenZu, neueWerkzeugbank } from './werkzeuge'
import { systemauftrag } from './auftrag'
import { mitRegion } from '../produkt/regionen'

describe('Impfziffern der KVWL', () => {
  it('führt jede Ziffer einmal, im Format der Abrechnung', () => {
    const ziffern = regionalziffern('kvwl').map((z) => z.gop)
    expect(new Set(ziffern).size).toBe(ziffern.length)
    expect(ziffern.every((g) => /^(89|90|91)\d{3}[A-Z]?$/.test(g))).toBe(true)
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

describe('DMP-Ziffern Diabetes der KVWL', () => {
  it('kennt Dokumentation, Schulungen und Materialpauschalen mit Vergütung', () => {
    expect(regionalziffer('90241')).toMatchObject({ preisCent: 1000 })
    expect(regionalziffer('91112')?.bezeichnung).toContain('Typ 1 — Folgedokumentation')
    expect(regionalziffer('90249')).toMatchObject({ preisCent: 2700 })
    expect(regionalziffer('90249E')?.bezeichnung).toContain('Einzelschulung')
    expect(regionalziffer('90247T')?.bezeichnung).toContain('Verzögerungsinsulin')
    expect(regionalziffer('91117U')).toMatchObject({ preisCent: 10000 })
    expect(regionalziffer('90250')?.bezeichnung).toContain('Materialpauschale')
    expect(regionalziffer('90354')?.bezeichnung).toContain('nur Schwerpunktpraxen')
    expect(regionalziffer('90249')?.bezeichnung).not.toContain('nur Schwerpunktpraxen')
    expect(ebmPreisCent('90244N')).toBe(3000)
  })

  it('kennt die übrigen Programme und die Leistungen anderer Arztgruppen', () => {
    expect(regionalziffer('91221A')?.bezeichnung).toContain('Asthma bronchiale — Erstdokumentation')
    expect(regionalziffer('91222C')?.bezeichnung).toContain('COPD — Folgedokumentation')
    expect(regionalziffer('90281')?.bezeichnung).toContain('Koronare Herzkrankheit')
    expect(regionalziffer('90401')?.bezeichnung).toContain('Osteoporose')
    expect(regionalziffer('90310')?.bezeichnung).toContain('Rheumatoide Arthritis')
    expect(regionalziffer('91234')).toMatchObject({ preisCent: 5200 })
    expect(regionalziffer('90330E')?.bezeichnung).toContain('Einzelschulung')
    expect(regionalziffer('90764')?.bezeichnung).toContain('nur diabetologische Schwerpunktpraxen')
    expect(regionalziffer('90763A')).toMatchObject({ preisCent: 23000 })
    expect(regionalziffer('90775B')).toMatchObject({ preisCent: 1650 })
    expect(regionalziffer('90761C')?.bezeichnung).toContain('Krebserkrankung')
    expect(regionalziffer('90324')?.bezeichnung).toContain('Fachärzte')
    expect(regionalziffer('90051A')?.bezeichnung).toContain('nicht in die Abrechnung eintragen')
    expect(fundstelle(legende('91230')!)).toMatch(/Asthma bronchiale und COPD der KVWL, Anlage 9/)
  })

  it('jede Schulung hat eine Materialpauschale, die es gibt', () => {
    for (const s of DMP_SCHULUNGEN) if (s.material) expect(regionalziffer(s.material)?.bezeichnung, s.nummer).toContain('Materialpauschale')
  })

  it('steht in der Suche und nennt den DMP-Vertrag als Fundstelle', () => {
    expect(sucheEbm(['Diabetes Schulung ohne Insulin'], 10).map((l) => l.gop)).toContain('90249')
    expect(fundstelle(legende('90249')!)).toMatch(/^DMP-Vertrag Diabetes der KVWL, Anlage 14 .*SNR 90249$/)
    const text = neueWerkzeugbank().fuehreAus('ebm_ziffer', { gops: ['90242'] })
    expect(text).toContain('regionale DMP-Ziffer der KVWL, nicht EBM, 10,00 €')
    expect(fundstellenZu('ZIFFER|90249|Schulung|?|?')[0].url).toContain('Anlage_14.pdf')
  })
})

describe('Regionale Ziffern je Bezirk', () => {
  it('Bayern hat (noch) kein Verzeichnis — und erbt keines aus Westfalen-Lippe', () => {
    expect(regionalziffern('kvb')).toEqual([])
    expect(regionalziffer('89111', 'kvb')).toBeUndefined()
    expect(regionalvarianten('89100', 'kvb')).toEqual([])
    expect(ebmZeit('89111', 'kvb')).toBeUndefined()
    expect(mitRegion('kvb', () => ebmPreisCent('89111'))).toBeNull()
    expect(mitRegion('kvb', () => legende('89111'))).toBeUndefined()
  })

  it('die Suche findet nur die Impfziffern des Bezirks', () => {
    expect(sucheEbm(['Grippeimpfung'], 10, 'kvwl').some((l) => l.regional)).toBe(true)
    expect(sucheEbm(['Grippeimpfung'], 10, 'kvb').some((l) => l.regional)).toBe(false)
    expect(sucheEbm(['89111'], 10, 'kvb')).toEqual([])
  })

  it('KI-Werkzeuge und Fundstellen folgen dem Bezirk der Lizenz', () => {
    expect(neueWerkzeugbank('kvb').fuehreAus('ebm_ziffer', { gops: ['89111'] })).toContain('steht nicht im EBM')
    expect(fundstellenZu('ZIFFER|89111|Grippe|?|?', 'kvb')).toEqual([])
  })

  it('der Auftrag an das Modell nennt den Bezirk und erfindet keine bayerischen Impfziffern', () => {
    expect(systemauftrag('kvwl')).toContain('KV Westfalen-Lippe')
    const bayern = systemauftrag('kvb')
    expect(bayern).toContain('KV Bayerns')
    expect(bayern).not.toContain('Westfalen-Lippe')
    expect(bayern).toContain('nicht hinterlegt')
  })
})
