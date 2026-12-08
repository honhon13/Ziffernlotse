import { describe, expect, it } from 'vitest'
import { MAX_TAGESZIFFERN, leseTagesziffern, verbinde, zaehleLeistungen } from './abrechnung'
import { bewerte, werktage } from './zeitprofil'

const Q4 = { beginn: '2026-10-01', ende: '2026-12-31' }

describe('zaehleLeistungen', () => {
  const faelle = [
    { leistungen: [{ datum: '2026-10-05', gop: '03000', anzahl: 1 }, { datum: '2026-10-05', gop: '03230', anzahl: 2 }] },
    { leistungen: [{ datum: '2026-10-05', gop: '03230H', anzahl: 1 }, { datum: '2026-10-06', gop: '03000', anzahl: 1 }] },
    { leistungen: [{ datum: '2026-09-30', gop: '03000', anzahl: 1 }, { datum: '2026-10-07', gop: 'ABCDE', anzahl: 1 }, { datum: 'kaputt', gop: '03000', anzahl: 1 }] },
  ]

  it('addiert über alle Scheine je Tag und Ziffer, mit Multiplikator und ohne Zusatzbuchstabe', () => {
    expect(zaehleLeistungen(faelle, Q4.beginn, Q4.ende)).toEqual([
      { tag: '2026-10-05', gop: '03000', anzahl: 1 },
      { tag: '2026-10-05', gop: '03230', anzahl: 3 },
      { tag: '2026-10-06', gop: '03000', anzahl: 1 },
    ])
  })

  it('gibt nichts weiter, woran eine Person hinge', () => {
    const mitPerson = [{ patientennummer: '4711', name: 'Muster', leistungen: [{ datum: '2026-10-05', gop: '03000', anzahl: 1 }] }]
    expect(JSON.stringify(zaehleLeistungen(mitPerson, Q4.beginn, Q4.ende))).not.toMatch(/4711|Muster/)
  })
})

describe('leseTagesziffern', () => {
  const zeile = { tag: '2026-10-05', gop: '03230', anzahl: 3 }
  const lies = (roh: unknown) => leseTagesziffern(roh, Q4.beginn, Q4.ende)

  it('nimmt saubere Zählwerte an und lässt Fremdes fallen', () => {
    expect(lies([{ ...zeile, patientennummer: '4711' }])).toEqual({ ok: true, zeilen: [zeile] })
    expect(lies([])).toEqual({ ok: true, zeilen: [] })
  })

  it('weist ab, was nicht passt', () => {
    for (const roh of [
      null,
      'x',
      [{ ...zeile, tag: '2026-09-30' }],
      [{ ...zeile, tag: '2027-01-01' }],
      [{ ...zeile, tag: '2026-13-45' }],
      [{ ...zeile, gop: '03230H' }],
      [{ ...zeile, gop: '3230' }],
      [{ ...zeile, anzahl: 0 }],
      [{ ...zeile, anzahl: 2.5 }],
      [{ ...zeile, anzahl: '3' }],
      [zeile, zeile],
      Array.from({ length: MAX_TAGESZIFFERN + 1 }, () => zeile),
    ]) {
      expect(lies(roh).ok, JSON.stringify(roh)?.slice(0, 60)).toBe(false)
    }
  })
})

describe('verbinde', () => {
  const zeiten = new Map([
    ['03230', { bezeichnung: 'Gespräch', pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' as const }],
    ['03000', { bezeichnung: 'Versichertenpauschale', pruefzeitMinuten: 15, eignung: 'NUR_QUARTAL' as const }],
  ])
  const gezaehlt = [
    { tag: '2026-10-05', gop: '03230', anzahl: 30 },
    { tag: '2026-10-05', gop: '03000', anzahl: 40 },
    { tag: '2026-10-06', gop: '32001', anzahl: 12 },
    { tag: '2026-10-06', gop: '40110', anzahl: 50 },
  ]
  const eigener = (tag: string, id: string) => ({ id, tag, gop: '03230', bezeichnung: 'Gespräch', anzahl: 2, pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' as const })

  it('rechnet die Probeabrechnung mit den hinterlegten Zeiten und nennt, was fehlt', () => {
    const v = verbinde(gezaehlt, zeiten, [])
    expect(v.abgedecktBis).toBe('2026-10-06')
    expect(v.leistungen).toBe(132)
    expect(v.mitZeit).toBe(70)
    expect(v.luecken).toEqual([{ gop: '40110', anzahl: 50 }, { gop: '32001', anzahl: 12 }])
    const stand = bewerte(v.posten, Q4.beginn, Q4.ende, '2026-10-07')
    expect(stand.tage.find((t) => t.tag === '2026-10-05')).toMatchObject({ tagesprofil: 300, quartalsprofil: 900 })
  })

  it('zählt eigene Einträge nur für die Tage nach der Probeabrechnung', () => {
    const v = verbinde(gezaehlt, zeiten, [eigener('2026-10-05', 'a'), eigener('2026-10-06', 'b'), eigener('2026-10-07', 'c')])
    expect(v.ueberdeckt).toBe(2)
    expect(v.posten.filter((p) => p.herkunft === 'eigen').map((p) => p.id)).toEqual(['c'])
    // Der 5.10. zählt genau einmal — die 30 Gespräche der Abrechnung, nicht 32.
    expect(bewerte(v.posten, Q4.beginn, Q4.ende, '2026-10-07').tage.find((t) => t.tag === '2026-10-05')?.tagesprofil).toBe(300)
  })

  it('führt einen Tag der Datei weiter: Einträge nach dem Stand der Datei zählen obendrauf, ältere nicht doppelt', () => {
    const mit = (tag: string, id: string, eingetragenAm?: string) => ({ ...eigener(tag, id), ...(eingetragenAm ? { eingetragenAm } : {}) })
    const v = verbinde(
      gezaehlt,
      zeiten,
      [mit('2026-10-05', 'vorher', '2026-10-05T09:00:00Z'), mit('2026-10-05', 'ohne'), mit('2026-10-05', 'danach', '2026-10-06T19:00:00Z'), mit('2026-10-07', 'spaeter')],
      '2026-10-06T18:00:00Z'
    )
    expect(v.ueberdeckt).toBe(2)
    expect(v.weitergefuehrt).toBe(1)
    expect(v.posten.filter((p) => p.herkunft === 'eigen').map((p) => p.id)).toEqual(['danach', 'spaeter'])
    // 30 Gespräche aus der Datei plus 2 von Hand.
    expect(bewerte(v.posten, Q4.beginn, Q4.ende, '2026-10-07').tage.find((t) => t.tag === '2026-10-05')?.tagesprofil).toBe(320)
  })

  it('nimmt ohne Probeabrechnung alle eigenen Einträge', () => {
    const v = verbinde([], zeiten, [eigener('2026-10-05', 'a')])
    expect(v.abgedecktBis).toBeNull()
    expect(v.ueberdeckt).toBe(0)
    expect(v.posten).toHaveLength(1)
    expect(v.luecken).toEqual([])
  })
})

describe('Hochrechnung mit älterer Probeabrechnung', () => {
  it('teilt durch die Werktage bis zum letzten Tag mit Daten, nicht bis heute', () => {
    const eintrag = { tag: '2026-10-23', anzahl: 1, pruefzeitMinuten: 17 * 600, eignung: 'NUR_QUARTAL' as const }
    const bisHeute = bewerte([eintrag], Q4.beginn, Q4.ende, '2026-11-20')
    const bisStand = bewerte([eintrag], Q4.beginn, Q4.ende, '2026-11-20', '2026-10-23')
    expect(bisStand.hochrechnung).toBe(66 * 600)
    expect(bisHeute.hochrechnung).toBe(Math.round(((17 * 600) / werktage(Q4.beginn, '2026-11-20')) * 66))
    expect(bisStand.hochrechnung!).toBeGreaterThan(bisHeute.hochrechnung!)
  })
})
