import { describe, expect, it } from 'vitest'
import { dateistand, dateistandText, waehleDateien } from './dateiwahl'

/** Je Quartal bleibt die jüngste Probeabrechnung. Die Dateinamen sind erfunden. */

const d = (name: string, quartale: string[], geaendert = 0) => ({ name, geaendert, quartale: quartale as never[] })

describe('Stand einer Probeabrechnung', () => {
  it('liest Datum und Uhrzeit aus dem Dateinamen von InterARZT', () => {
    expect(dateistand('Z01000000000_27.11.2026_13.41.CON', 5)).toBe(Date.UTC(2026, 10, 27, 13, 41))
    expect(dateistand('Abrechnung 03.01.2027.con', 5)).toBe(Date.UTC(2027, 0, 3))
    expect(dateistandText('Z01000000000_27.11.2026_13.41.CON', 5)).toBe('27.11.2026, 13:41')
  })

  it('nimmt sonst den Zeitpunkt der letzten Änderung', () => {
    expect(dateistand('quartal.CON', 1234)).toBe(1234)
    // Kein echtes Datum im Namen.
    expect(dateistand('x_45.13.2026.CON', 1234)).toBe(1234)
    expect(dateistandText('quartal.CON', new Date(2026, 10, 5, 8, 7).getTime())).toBe('05.11.2026, 08:07')
  })
})

describe('Auswahl der Probeabrechnungen', () => {
  it('ersetzt die gespeicherte Fassung durch eine neuere desselben Quartals', () => {
    const alt = d('Z_20.11.2026_09.00.CON', ['2026-4'])
    const neu = d('Z_27.11.2026_13.41.CON', ['2026-4'])
    const wahl = waehleDateien([alt, neu])
    expect(wahl.behalten).toEqual([neu])
    expect(wahl.verdraengt).toEqual([{ datei: alt, durch: neu }])
  })

  it('übernimmt eine ältere Fassung nicht — gleich in welcher Reihenfolge sie kommt', () => {
    const gespeichert = d('Z_27.11.2026_13.41.CON', ['2026-4'])
    const aelter = d('Z_20.11.2026_09.00.CON', ['2026-4'])
    expect(waehleDateien([gespeichert, aelter]).behalten).toEqual([gespeichert])
    expect(waehleDateien([gespeichert, aelter]).verdraengt[0]).toMatchObject({ datei: aelter, durch: gespeichert })
  })

  it('erkennt bei gleichem Namen die neuere am Änderungsdatum', () => {
    const alt = d('abrechnung.CON', ['2026-4'], 1000)
    const neu = d('abrechnung.CON', ['2026-4'], 2000)
    expect(waehleDateien([alt, neu]).behalten).toEqual([neu])
    expect(waehleDateien([neu, alt]).behalten).toEqual([neu])
    // Gleichstand: Die neu hinzugekommene gewinnt.
    const gleich = d('abrechnung.CON', ['2026-4'], 2000)
    expect(waehleDateien([neu, gleich]).behalten[0]).toBe(gleich)
  })

  it('behält je Quartal eine Datei und ordnet die älteste zuerst', () => {
    const q3 = d('Z_05.10.2026_08.00.CON', ['2026-3'])
    const q4 = d('Z_27.11.2026_13.41.CON', ['2026-4'])
    const q2 = d('Z_03.07.2026_08.00.CON', ['2026-2'])
    const wahl = waehleDateien([q4, q2, q3])
    expect(wahl.behalten).toEqual([q2, q3, q4])
    expect(wahl.verdraengt).toEqual([])
  })

  it('behält eine Datei, solange sie ein Quartal gewinnt', () => {
    // Eine Datei mit zwei Quartalen; nur eines davon gibt es jünger.
    const beide = d('Z_05.10.2026_08.00.CON', ['2026-3', '2026-4'])
    const q4 = d('Z_27.11.2026_13.41.CON', ['2026-4'])
    expect(waehleDateien([beide, q4]).behalten).toEqual([beide, q4])
    expect(waehleDateien([beide, q4]).verdraengt).toEqual([])
  })
})
