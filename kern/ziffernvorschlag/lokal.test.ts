import { describe, expect, it } from 'vitest'
import {
  bestandVon,
  leererStand,
  leseLokalenStand,
  loescheEintrag,
  quartalsbild,
  quartalsgrenzen,
  setzeZurueck,
  trageEin,
  uebernehmeAbrechnung,
  vorschaubasis,
  zeitVon,
} from './lokal'

/** Die Zifferneingabe des Programms: ein Objekt statt einer Datenbank. */

const zaehler = () => {
  let n = 0
  return () => `id-${++n}`
}
const posten = (gop: string, anzahl = 1, pruefzeitMinuten = 10) => ({ gop, bezeichnung: `Ziffer ${gop}`, anzahl, pruefzeitMinuten, eignung: 'TAG_UND_QUARTAL' as const })

describe('Lokaler Stand der Zifferneingabe', () => {
  it('kennt die Grenzen eines Quartals', () => {
    expect(quartalsgrenzen('2026-4')).toEqual({ beginn: '2026-10-01', ende: '2026-12-31' })
    expect(quartalsgrenzen('2024-1')).toEqual({ beginn: '2024-01-01', ende: '2024-03-31' })
  })

  it('trägt ein, rechnet Tag, Monat und Quartal und löscht einzelne Einträge', () => {
    let stand = trageEin(leererStand(), '2026-11-27', [posten('03230', 3), posten('01100', 1, 0)], zaehler())
    stand = trageEin(stand, '2026-10-05', [posten('03230', 2)], () => 'okt')
    const bild = quartalsbild(stand, '2026-4', '2026-11-28')
    expect(bild.stand.quartal).toBe(50)
    expect(bild.stand.tage.map((t) => [t.tag, t.tagesprofil])).toEqual([['2026-11-27', 30], ['2026-10-05', 20]])
    expect(bild.stand.monate.map((m) => [m.monat, m.quartalsprofil])).toEqual([['2026-10', 20], ['2026-11', 30]])
    expect(bild.stand.hochrechnung).toBeGreaterThan(50)
    // Ein anderes Quartal sieht davon nichts.
    expect(quartalsbild(stand, '2026-3', '2026-11-28').stand.quartal).toBe(0)
    expect(quartalsbild(loescheEintrag(stand, 'okt'), '2026-4', '2026-11-28').stand.quartal).toBe(30)
  })

  it('übersteht Speichern und Laden unverändert', () => {
    let stand = trageEin(leererStand(), '2026-11-27', [posten('03230', 3), posten('88888', 2, 5)], zaehler())
    stand = uebernehmeAbrechnung(stand, '2026-4', [{ tag: '2026-10-02', gop: '03230', anzahl: 12 }], new Date('2026-11-28T10:00:00Z'))
    expect(leseLokalenStand(JSON.parse(JSON.stringify(stand)))).toEqual(stand)
  })

  it('liest tolerant: Unbrauchbares fällt weg, der Rest bleibt', () => {
    const gut = { id: 'a', tag: '2026-11-27', gop: '03230', bezeichnung: 'Gespräch', anzahl: 1, pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' }
    const gelesen = leseLokalenStand({
      eintraege: [gut, { ...gut }, { ...gut, id: 'b', tag: '2026-13-45' }, { ...gut, id: 'c', anzahl: 0 }, { ...gut, id: 'd', gop: 'ABC' }, { ...gut, id: 'e', eignung: 'IRGENDWAS' }, null, 'x'],
      zeiten: { '88888': { bezeichnung: 'Regional', pruefzeitMinuten: 5, eignung: 'KEINE' }, '03230': { bezeichnung: 'falsch', pruefzeitMinuten: 99, eignung: 'KEINE' }, kaputt: 1 },
      abrechnung: {
        '2026-4': { uebernommenAm: 'kein Datum', ziffern: [{ tag: '2026-10-02', gop: '03230', anzahl: 4 }, { tag: '2026-07-02', gop: '03230', anzahl: 4 }, { tag: '2026-10-03', gop: '0323', anzahl: 1 }] },
        unsinn: { ziffern: [] },
      },
    })
    expect(gelesen.eintraege.map((e) => e.id)).toEqual(['a'])
    // Für Ziffern des EBM gibt es keine Zeit der Praxis.
    expect(Object.keys(gelesen.zeiten)).toEqual(['88888'])
    expect(gelesen.abrechnung['2026-4']?.ziffern).toEqual([{ tag: '2026-10-02', gop: '03230', anzahl: 4 }])
    expect(Object.keys(gelesen.abrechnung)).toEqual(['2026-4'])
    for (const unsinn of [null, undefined, 7, 'text', [], { eintraege: 'nein', zeiten: [], abrechnung: 3 }]) expect(leseLokalenStand(unsinn)).toEqual(leererStand())
  })

  it('nimmt die Prüfzeit aus dem EBM und merkt sich die der Praxis für fremde Ziffern', () => {
    const stand = trageEin(leererStand(), '2026-11-27', [posten('88888', 1, 7)], zaehler())
    expect(zeitVon(stand, '88888')).toMatchObject({ pruefzeitMinuten: 7 })
    expect(zeitVon(stand, '03230')?.pruefzeitMinuten).toBeGreaterThan(0)
    // Die Versichertenpauschale ohne Altersklasse hat keine Zeit.
    expect(zeitVon(stand, '03000')).toBeUndefined()
    expect(zeitVon(stand, '77777')).toBeUndefined()
  })

  it('verbindet die Probeabrechnung mit den eigenen Einträgen', () => {
    let stand = uebernehmeAbrechnung(leererStand(), '2026-4', [{ tag: '2026-10-02', gop: '03230', anzahl: 12 }, { tag: '2026-11-20', gop: '99999', anzahl: 3 }], new Date('2026-11-21T08:00:00Z'))
    // Ein eigener Eintrag an einem abgedeckten Tag zählt nicht doppelt, einer danach schon.
    stand = trageEin(stand, '2026-11-10', [posten('03230', 5)], zaehler())
    stand = trageEin(stand, '2026-11-25', [posten('03230', 1)], zaehler())
    const bild = quartalsbild(stand, '2026-4', '2026-11-28')
    expect(bild.verbund.abgedecktBis).toBe('2026-11-20')
    expect(bild.verbund.ueberdeckt).toBe(1)
    expect(bild.verbund.luecken).toEqual([{ gop: '99999', anzahl: 3 }])
    const minuten = zeitVon(stand, '03230')!.pruefzeitMinuten
    expect(bild.stand.quartal).toBe(12 * minuten + 10)
    expect(vorschaubasis(stand, '2026-11-25', '2026-11-28')).toMatchObject({ tagMinuten: 10, laufend: true, abgedecktBis: '2026-11-20' })
    expect(vorschaubasis(stand, 'kein Tag', '2026-11-28')).toBeNull()
    // Leere Zählwerte entfernen die Probeabrechnung des Quartals.
    expect(uebernehmeAbrechnung(stand, '2026-4', [], new Date()).abrechnung).toEqual({})
  })

  it('setzt zurück: Einträge immer, Zählwerte auf Wunsch, Prüfzeiten nie', () => {
    let stand = trageEin(leererStand(), '2026-11-27', [posten('03230'), posten('88888', 1, 7)], zaehler())
    stand = uebernehmeAbrechnung(stand, '2026-4', [{ tag: '2026-10-02', gop: '03230', anzahl: 12 }], new Date())
    expect(bestandVon(stand)).toEqual({ eintraege: 2, abrechnungen: 1, zeiten: 1 })
    expect(bestandVon(setzeZurueck(stand, false))).toEqual({ eintraege: 0, abrechnungen: 1, zeiten: 1 })
    expect(bestandVon(setzeZurueck(stand, true))).toEqual({ eintraege: 0, abrechnungen: 0, zeiten: 1 })
    // Der alte Stand bleibt unberührt.
    expect(stand.eintraege).toHaveLength(2)
  })
})
