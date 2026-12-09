import { describe, expect, it } from 'vitest'
import { REGIONSREGELN, STANDARDPROFIL, aktiveRegion, giltFuer, type Profil } from '../produkt/regionen'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { REGELN } from './regeln'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/**
 * Bayern (KVB) neben Westfalen-Lippe (KVWL): Die bundeseinheitlichen Regeln des
 * EBM gelten in beiden Bezirken gleich, die regionalen nur in ihrem eigenen.
 * Alle Scheine sind erfunden.
 */

const KVWL: Profil = STANDARDPROFIL
const KVB: Profil = { ...STANDARDPROFIL, region: 'kvb' }

function schein(leistungen: Testleistung[], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: '2026-3', geburtsdatum: '1980-05-05', leistungen, diagnosen: [['J06.9', 'G']], ...mehr }
}
const am = (datum: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop, charge: gop.startsWith('89') }))
function hinweise(scheine: Testschein[], profil: Profil, pruefquartal = '2026-3'): Hinweis[] {
  const jeQuartal = new Map<string, Testschein[]>()
  for (const s of scheine) jeQuartal.set(s.quartal, [...(jeQuartal.get(s.quartal) ?? []), s])
  return pruefe(baueBestand([...jeQuartal.keys()].sort().map((q) => leseKvdt(baueTestdatei(jeQuartal.get(q)!)))), [pruefquartal as never], profil)
}
const nur = (h: Hinweis[], regel: string) => h.filter((x) => x.regel === regel && x.patientennummer === '1')
const T1 = '2026-07-06'
const T2 = '2026-08-10'
const chroniker = { dauerdiagnosen: [['I25.19', 'G']] as [string, string][] }

describe('Geltung der Regeln: KVWL und KVB getrennt', () => {
  it('jede regionale Regel gehört genau einem Bezirk — keine gilt in beiden', () => {
    for (const r of REGELN) {
      const bezirke = [KVWL, KVB].filter((p) => giltFuer(r.id, p)).length
      expect(bezirke, r.id).toBe(REGIONSREGELN[r.id] ? 1 : 2)
    }
  })

  it('die Regeln der KVWL gelten in Bayern nicht', () => {
    const kvwl = Object.entries(REGIONSREGELN).filter(([, b]) => b === 'kvwl').map(([id]) => id)
    expect(kvwl.length).toBeGreaterThan(0)
    for (const id of kvwl) expect(giltFuer(id, KVB), id).toBe(false)
  })

  it('jede Regel, deren Fundstelle die KVB nennt, ist Bayern zugeordnet', () => {
    const offen = REGELN.filter((r) => /\bKVB\b|Bayern/.test(r.fundstelle) && REGIONSREGELN[r.id] !== 'kvb').map((r) => r.id)
    expect(offen).toEqual([])
  })

  it('ohne regionale Nummern sind die Hinweise in beiden Bezirken dieselben', () => {
    const scheine = [schein([...am(T1, '03003', '03220', '03230', '03230', '03230'), ...am(T2, '03230', '01732')], chroniker)]
    const ohneBezirk = (h: Hinweis[]) => h.map((x) => `${x.regel}:${x.gop}`).sort()
    expect(ohneBezirk(hinweise(scheine, KVB))).toEqual(ohneBezirk(hinweise(scheine, KVWL)))
    expect(hinweise(scheine, KVB).length).toBeGreaterThan(0)
  })

  it('DMP- und Impfregeln der KVWL schweigen in Bayern', () => {
    const scheine = [schein(am(T1, '03003', '90242', '90242', '89100'))]
    expect(nur(hinweise(scheine, KVWL), 'DMP_DOKU_MEHRFACH')).toHaveLength(1)
    expect(nur(hinweise(scheine, KVWL), 'IMPFUNG_UNBEKANNT')).toHaveLength(1)
    const bayern = hinweise(scheine, KVB)
    expect(bayern.filter((h) => REGIONSREGELN[h.regel])).toEqual([])
  })

  it('stellt nach der Prüfung den vorigen Bezirk wieder her', () => {
    const vorher = aktiveRegion()
    hinweise([schein(am(T1, '03003'))], KVB)
    expect(aktiveRegion()).toBe(vorher)
  })
})

describe('Kontaktkennzeichen je Bezirk', () => {
  it('KVB 99215 belegt in Bayern einen weiteren Kontakt, die 91215 der KVWL dort nicht', () => {
    expect(nur(hinweise([schein([...am(T1, '03003', '03220'), ...am(T2, '99215')], chroniker)], KVB), 'INTENSIV_FEHLT')).toHaveLength(1)
    expect(nur(hinweise([schein([...am(T1, '03003', '03220'), ...am(T2, '91215')], chroniker)], KVB), 'INTENSIV_FEHLT')).toEqual([])
  })

  it('in Westfalen-Lippe umgekehrt', () => {
    expect(nur(hinweise([schein([...am(T1, '03003', '03220'), ...am(T2, '91215')], chroniker)], KVWL), 'INTENSIV_FEHLT')).toHaveLength(1)
    expect(nur(hinweise([schein([...am(T1, '03003', '03220'), ...am(T2, '99215')], chroniker)], KVWL), 'INTENSIV_FEHLT')).toEqual([])
  })
})

describe('Kennzeichen der Chronikerpauschale', () => {
  const vorher = ['2026-1', '2026-2', '2026-3'].map((quartal) => schein([], { quartal, leistungen: [] }))
  const mit = (gop: string, profil: Profil) =>
    nur(hinweise([...vorher, schein(am('2026-10-15', '03003', gop), { quartal: '2026-4', diagnosen: [['E11.90', 'G']] })], profil, '2026-4'), 'CHRONIKER_KONTINUITAET')

  it('H (bundesweit) gilt in beiden Bezirken', () => {
    expect(mit('03220', KVB)).toHaveLength(1)
    expect(mit('03220H', KVB)).toEqual([])
    expect(mit('03220H', KVWL)).toEqual([])
  })

  it('B (Betriebsstättenwechsel) kennt nur die KVWL', () => {
    expect(mit('03220B', KVWL)).toEqual([])
    expect(mit('03220B', KVB)).toHaveLength(1)
  })
})
