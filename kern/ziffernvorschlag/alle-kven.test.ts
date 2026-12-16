import { describe, expect, it } from 'vitest'
import { REGIONEN, STANDARDPROFIL, giltFuer, REGIONSREGELN } from '../produkt/regionen'
import { systemauftrag } from './auftrag'
import { regionalziffer, verzeichnis } from './regional'
import { IMPFKATALOG } from './regional.impfung'

/** Bezirke ohne öffentliches, maschinell lesbares Impfverzeichnis (Stand 12/2026). */
const OHNE_VERZEICHNIS = ['kvb', 'kvrlp', 'kvsaarland', 'kvbb', 'kvmv']
/** Bezirke, deren öffentliche Liste nur Nummern nennt, keine Beträge. */
const OHNE_BETRAEGE = ['kvberlin', 'kvhh', 'kvs']

describe('Alle 17 KVen', () => {
  it('jeder Bezirk ist wählbar und hat entweder ein Verzeichnis oder steht ausdrücklich ohne da', () => {
    for (const r of REGIONEN) {
      expect(r.verfuegbar, r.id).toBe(true)
      expect(verzeichnis(r.id).ziffern.length > 0, r.id).toBe(!OHNE_VERZEICHNIS.includes(r.id))
    }
  })

  it('jedes Verzeichnis nennt Quelle, Stand und Adresse und führt jede Ziffer einmal', () => {
    for (const r of REGIONEN) {
      const v = verzeichnis(r.id)
      if (v.ziffern.length === 0) continue
      expect(v.stand, r.id).toMatch(/^\d{2}\.\d{2}\.2026$/)
      expect(v.adresse, r.id).toMatch(/^https:\/\//)
      expect(v.quelle, r.id).not.toBe('')
      const gops = v.ziffern.map((z) => z.gop)
      expect(new Set(gops).size, r.id).toBe(gops.length)
      expect(gops.every((g) => /^\d{5}[A-Z]?$/.test(g)), r.id).toBe(true)
    }
  })

  it('Beträge stehen, wo die Liste sie nennt — und nur dort fehlen sie', () => {
    for (const r of REGIONEN) {
      const ziffern = verzeichnis(r.id).ziffern
      if (ziffern.length === 0) continue
      const ohne = ziffern.filter((z) => z.preisCent === null).length
      if (OHNE_BETRAEGE.includes(r.id)) expect(ohne, r.id).toBe(ziffern.length)
      else expect(ohne, r.id).toBeLessThan(10)
    }
  })

  it('jede KV hat ihre eigenen Beträge', () => {
    expect(regionalziffer('89111', 'kvsh')?.preisCent).toBe(1079)
    expect(regionalziffer('89111', 'kvt')?.preisCent).toBe(1165)
    expect(regionalziffer('89600A', 'kvbw')?.preisCent).toBe(2050)
    expect(regionalziffer('89600A', 'kvhb')?.preisCent).toBe(2357)
    expect(regionalziffer('89400', 'kvsa')?.preisCent).toBe(1441)
    // Thüringen zahlt die letzte Dosis höher.
    expect(regionalziffer('89100A', 'kvt')?.preisCent).toBe(902)
    expect(regionalziffer('89100B', 'kvt')?.preisCent).toBe(1290)
    expect(regionalziffer('89100R', 'kvt')?.preisCent).toBe(902)
  })

  it('eigene Nummern einer KV gibt es nur dort', () => {
    expect(regionalziffer('89199A', 'kvsa')).toBeDefined()
    expect(regionalziffer('89199A', 'kvt')).toBeUndefined()
    expect(regionalziffer('89102S', 'kvs')?.bezeichnung).toContain('AOK PLUS')
    expect(regionalziffer('89102S', 'kvsh')).toBeUndefined()
    expect(regionalziffer('89601', 'kvhb')?.bezeichnung).toContain('BKK')
    expect(regionalziffer('89011', 'kvt')?.bezeichnung).toContain('nicht eintragen')
    for (const r of REGIONEN) if (r.id !== 'kvwl') expect(regionalziffer('89999N', r.id), r.id).toBeUndefined()
  })

  it('der Katalog führt jede Ziffer einmal', () => {
    const gops = IMPFKATALOG.flatMap(([n, b]) => [...b].map((x) => `${n}${x === '-' ? '' : x}`))
    expect(new Set(gops).size).toBe(gops.length)
  })

  it('der KI-Auftrag nennt die KV, und ohne Verzeichnis keine Impfziffern', () => {
    for (const r of REGIONEN) {
      const auftrag = systemauftrag(r.id)
      if (r.id !== 'kvwl') expect(auftrag, r.id).not.toContain('Westfalen-Lippe')
      if (OHNE_VERZEICHNIS.includes(r.id)) expect(auftrag, r.id).toContain('nicht hinterlegt')
    }
  })

  it('die Regeln der KVWL gelten nirgends sonst', () => {
    for (const r of REGIONEN) {
      if (r.id === 'kvwl') continue
      for (const [regel, bezirk] of Object.entries(REGIONSREGELN)) if (bezirk === 'kvwl') expect(giltFuer(regel, { ...STANDARDPROFIL, region: r.id }), `${r.id} ${regel}`).toBe(false)
    }
  })
})
