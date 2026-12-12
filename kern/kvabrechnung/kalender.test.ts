import { describe, expect, it } from 'vitest'
import { feiertage, kalender, ostersonntag } from './kalender'
import { leseKvdt } from './kvdt'
import { baueBestand } from './pruefung'
import { pruefzeiten } from './pruefzeiten'
import { baueTestdatei, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

const A = '111111101'
const B = '222222201'

const bestandAus = (scheine: Testschein[]) => baueBestand([leseKvdt(baueTestdatei(scheine))])
const hinweis = (teil: Partial<Hinweis>): Hinweis => ({ schluessel: 'x', regel: 'r', patientennummer: '1', quartal: '2026-4', gop: '03230', punkte: 0, angaben: {}, ...teil })

describe('Feiertage', () => {
  it('rechnet Ostern richtig', () => {
    expect(ostersonntag(2024)).toBe('2024-03-31')
    expect(ostersonntag(2025)).toBe('2025-04-20')
    expect(ostersonntag(2026)).toBe('2026-04-05')
    expect(ostersonntag(2027)).toBe('2027-03-28')
  })

  it('kennt bundesweite und landesweite Feiertage', () => {
    const nrw = feiertage(2026, 'kvwl')
    expect(nrw.get('2026-04-03')).toBe('Karfreitag')
    expect(nrw.get('2026-06-04')).toBe('Fronleichnam')
    expect(nrw.get('2026-11-01')).toBe('Allerheiligen')
    expect(nrw.has('2026-10-31')).toBe(false)
    const nds = feiertage(2026, 'kvn')
    expect(nds.get('2026-10-31')).toBe('Reformationstag')
    expect(nds.has('2026-06-04')).toBe(false)
    expect(feiertage(2026, 'kvs').get('2026-11-18')).toBe('Buß- und Bettag')
    expect(feiertage(2026, 'kvberlin').get('2026-03-08')).toBe('Internationaler Frauentag')
    expect(feiertage(2026, 'kvt').get('2026-09-20')).toBe('Weltkindertag')
    expect(feiertage(2026, 'kvb').get('2026-01-06')).toBe('Heilige Drei Könige')
  })
})

describe('Kalender', () => {
  it('zeigt je Tag die Patienten mit Ziffern und Tagesprofil, alle Tage des Quartals', () => {
    const b = bestandAus([
      { patientennummer: '1', quartal: '2026-4', leistungen: [{ datum: '2026-10-05', gop: '01410', lanr: A }, { datum: '2026-10-05', gop: '03230', lanr: A, anzahl: 2 }] },
      { patientennummer: '2', quartal: '2026-4', leistungen: [{ datum: '2026-10-05', gop: '32030', lanr: B }] },
    ])
    const k = kalender(b, '2026-4', null, { stand: pruefzeiten(b, '2026-4', null), region: 'kvwl' })
    expect(k.tage).toHaveLength(92)
    const tag = k.tage.find((t) => t.tag === '2026-10-05')!
    expect(tag.patienten.map((p) => p.patientennummer)).toEqual(['1', '2'])
    expect(tag.patienten[0].ziffern).toEqual([{ gop: '01410', anzahl: 1 }, { gop: '03230', anzahl: 2 }])
    expect(tag.leistungen).toBe(4)
    expect(tag.minuten).toBe(tag.patienten[0].minuten + tag.patienten[1].minuten)
    expect(tag.patienten[0].minuten).toBeGreaterThan(0)
    // Nur Arzt B: Patient 1 fehlt.
    const nurB = kalender(b, '2026-4', B, { stand: pruefzeiten(b, '2026-4', B), region: 'kvwl' })
    expect(nurB.tage.find((t) => t.tag === '2026-10-05')!.patienten.map((p) => p.patientennummer)).toEqual(['2'])
  })

  it('markiert Wochenenden und Feiertage', () => {
    const b = bestandAus([{ patientennummer: '1', quartal: '2026-4', leistungen: [{ datum: '2026-10-03', gop: '01410', lanr: A }] }])
    const k = kalender(b, '2026-4', null, { stand: pruefzeiten(b, '2026-4', null), region: 'kvwl' })
    const einheit = k.tage.find((t) => t.tag === '2026-10-03')!
    expect(einheit).toMatchObject({ feiertag: 'Tag der Deutschen Einheit', frei: true, wochentag: 6 })
    expect(k.tage.find((t) => t.tag === '2026-10-05')!.frei).toBe(false)
  })

  it('setzt offene Hinweise mit festem Tag an den Tag — beim Arzt nur, wenn er den Patienten an dem Tag hatte', () => {
    const b = bestandAus([{ patientennummer: '1', quartal: '2026-4', leistungen: [{ datum: '2026-10-05', gop: '03000', lanr: A }, { datum: '2026-10-06', gop: '03230', lanr: B }] }])
    const hinweise = [
      hinweis({ tage: ['2026-10-05'], tagbezug: 'eintragen' }),
      hinweis({ schluessel: 'y', tage: ['2026-10-06', '2026-10-07'], tagbezug: 'offen' }),
      hinweis({ schluessel: 'z', tage: ['2026-10-06'], tagbezug: 'ziffer', quartal: '2026-3' }),
    ]
    const ganz = kalender(b, '2026-4', null, { stand: pruefzeiten(b, '2026-4', null), hinweise, region: 'kvwl' })
    expect(ganz.tage.filter((t) => t.hinweise.length).map((t) => t.tag)).toEqual(['2026-10-05'])
    const nurB = kalender(b, '2026-4', B, { stand: pruefzeiten(b, '2026-4', B), hinweise, region: 'kvwl' })
    expect(nurB.tage.filter((t) => t.hinweise.length)).toHaveLength(0)
  })

  it('erkennt ungewöhnlich volle Tage am Median der Werktage', () => {
    const leistungen = (tag: string, n: number, start: number): Testschein[] =>
      Array.from({ length: n }, (_, i) => ({ patientennummer: String(start + i), quartal: '2026-4', leistungen: [{ datum: tag, gop: '03230', lanr: A }] }))
    // Fünf Werktage mit je 10 Patienten, einer mit 20 → üblich 10, viel ab 15.
    const scheine = [...['05', '06', '07', '08', '09'].flatMap((d, i) => leistungen(`2026-10-${d}`, 10, i * 100)), ...leistungen('2026-10-12', 20, 1000)]
    const b = bestandAus(scheine)
    const k = kalender(b, '2026-4', null, { stand: pruefzeiten(b, '2026-4', null), region: 'kvwl' })
    expect(k.ueblich).toBe(10)
    expect(k.vielAb).toBe(15)
    expect(k.tage.filter((t) => t.vielePatienten).map((t) => t.tag)).toEqual(['2026-10-12'])
  })
})
