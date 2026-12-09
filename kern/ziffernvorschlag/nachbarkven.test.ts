import { describe, expect, it } from 'vitest'
import { REGIONSREGELN, STANDARDPROFIL, VERFUEGBARE_REGIONEN, giltFuer, mitRegion, region } from '../produkt/regionen'
import { belegtKontakt } from '../kvabrechnung/regeln'
import { systemauftrag } from './auftrag'
import { ebmPreisCent } from './ebmpreise'
import { fundstelle, legende, sucheEbm } from './ebmsuche'
import { regionalziffer, regionalziffern, verzeichnis } from './regional'
import { fundstellenZu, neueWerkzeugbank } from './werkzeuge'

/** Nordrhein, Niedersachsen und Hessen — die Nachbarn der KVWL. */
const NACHBARN = ['kvno', 'kvn', 'kvhessen'] as const

describe('Nachbar-KVen der KVWL', () => {
  it('sind im Profil wählbar', () => {
    for (const id of NACHBARN) expect(region(id)?.verfuegbar, id).toBe(true)
    expect(VERFUEGBARE_REGIONEN.map((r) => r.id)).toEqual(expect.arrayContaining(['kvwl', ...NACHBARN]))
  })

  it('jede hat ein eigenes Impfverzeichnis mit Quelle, Stand und Adresse', () => {
    for (const id of NACHBARN) {
      const v = verzeichnis(id)
      expect(v.region, id).toBe(id)
      expect(v.stand, id).toMatch(/^\d{2}\.\d{2}\.2026$/)
      expect(v.adresse, id).toMatch(/^https:\/\//)
      const ziffern = v.ziffern.map((z) => z.gop)
      expect(new Set(ziffern).size, id).toBe(ziffern.length)
      expect(ziffern.every((g) => /^(89|90)\d{3}[A-Z]?$/.test(g)), id).toBe(true)
      expect(ziffern.length, id).toBeGreaterThan(120)
      expect(v.ziffern.every((z) => z.preisCent !== null && z.preisCent > 0), id).toBe(true)
    }
  })

  it('jede KV hat ihre eigenen Beträge', () => {
    expect(regionalziffer('89100A', 'kvno')?.preisCent).toBe(921)
    expect(regionalziffer('89100A', 'kvn')?.preisCent).toBe(949)
    expect(regionalziffer('89100A', 'kvhessen')?.preisCent).toBe(843)
    expect(regionalziffer('89111', 'kvno')?.preisCent).toBe(1109)
    expect(regionalziffer('89111', 'kvn')?.preisCent).toBe(1068)
    expect(regionalziffer('89600A', 'kvhessen')?.preisCent).toBe(2530)
    expect(mitRegion('kvn', () => ebmPreisCent('89140'))).toBe(1039)
  })

  it('Nummern, die es nur in einem Bezirk gibt, erbt kein anderer', () => {
    // KVWL: Impfberatung 89999N, DMP 90241; Hessen: 89116Z, 90127; Nordrhein: 89090, 89123; Niedersachsen: 89110C.
    for (const id of NACHBARN) {
      expect(regionalziffer('89999N', id), id).toBeUndefined()
      expect(regionalziffer('90241', id), id).toBeUndefined()
    }
    expect(regionalziffer('89116Z', 'kvhessen')).toBeDefined()
    expect(regionalziffer('89116Z', 'kvno')).toBeUndefined()
    expect(regionalziffer('90127A', 'kvhessen')).toBeDefined()
    expect(regionalziffer('90127A', 'kvwl')).toBeUndefined()
    expect(regionalziffer('89090', 'kvno')?.preisCent).toBe(400)
    expect(regionalziffer('89090', 'kvn')).toBeUndefined()
    expect(regionalziffer('89110C', 'kvn')?.bezeichnung).toContain('nur AOK')
    // 90250 ist in Westfalen-Lippe eine DMP-Materialpauschale, in Niedersachsen eine Kennzeichnung.
    expect(regionalziffer('90250', 'kvn')).toBeUndefined()
  })

  it('Suche, Fundstelle und KI-Werkzeuge folgen dem Bezirk', () => {
    expect(sucheEbm(['Grippeimpfung'], 10, 'kvno').some((l) => l.regional)).toBe(true)
    expect(fundstelle(legende('89111', 'kvhessen')!)).toBe('Hessenspezifische GOP der KV Hessen (Stand 30.09.2026), GOP 89111')
    expect(neueWerkzeugbank('kvn').fuehreAus('ebm_ziffer', { gops: ['89111'] })).toContain('regionale Impfziffer der KVN, nicht EBM, 10,68 €')
    expect(fundstellenZu('ZIFFER|89111|Grippe|?|?', 'kvno')[0].url).toContain('kvno.de')
  })

  it('der Auftrag an das Modell nennt die KV und keine DMP-Ziffern, die nicht hinterlegt sind', () => {
    for (const [id, name] of [['kvno', 'KV Nordrhein'], ['kvn', 'KV Niedersachsen'], ['kvhessen', 'KV Hessen']] as const) {
      const auftrag = systemauftrag(id)
      expect(auftrag, id).toContain(name)
      expect(auftrag, id).not.toContain('Westfalen-Lippe')
      expect(auftrag, id).toContain(`Impfziffern der ${name}`)
      expect(auftrag, id).not.toContain('DMP-Ziffern der')
    }
    expect(systemauftrag('kvwl')).toContain('DMP-Ziffern der KV Westfalen-Lippe')
  })

  it('die Regeln der KVWL gelten dort nicht, die bundesweiten schon', () => {
    for (const id of NACHBARN) {
      const profil = { ...STANDARDPROFIL, region: id }
      for (const [regel, bezirk] of Object.entries(REGIONSREGELN)) if (bezirk === 'kvwl') expect(giltFuer(regel, profil), `${id} ${regel}`).toBe(false)
      expect(giltFuer('EBM_AUSSCHLUSS', profil), id).toBe(true)
    }
  })

  it('das Kontaktkennzeichen 91215 der KVWL belegt dort keinen Kontakt', () => {
    expect(mitRegion('kvwl', () => belegtKontakt('91215'))).toBe(true)
    for (const id of NACHBARN) expect(mitRegion(id, () => belegtKontakt('91215')), id).toBe(false)
  })
})
