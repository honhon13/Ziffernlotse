import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REITERKENNUNGEN } from '../kvabrechnung/programmoberflaeche'
import { NEUERUNGEN, TOUR_HOECHSTENS, neuerungenBeimStart, saetze, zusammenfassung, type Neuerung } from './neuerungen'

const ansichten = [...REITERKENNUNGEN, 'einstellungen'] as string[]
const quelltext = (() => {
  const ordner = join(__dirname, '..', '..', 'programm', 'src')
  return readdirSync(ordner)
    .filter((d) => d.endsWith('.ts'))
    .map((d) => readFileSync(join(ordner, d), 'utf8'))
    .join('\n')
})()

describe('die gepflegte Liste', () => {
  it('hat eindeutige Kennungen, aufsteigend nach Datum', () => {
    expect(new Set(NEUERUNGEN.map((n) => n.kennung)).size).toBe(NEUERUNGEN.length)
    for (const n of NEUERUNGEN) {
      expect(n.datum, n.kennung).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(n.kennung.startsWith(n.datum), n.kennung).toBe(true)
    }
    const daten = NEUERUNGEN.map((n) => n.datum)
    expect(daten).toEqual([...daten].sort())
  })

  it('sagt in höchstens zwei Sätzen, was neu ist', () => {
    for (const n of NEUERUNGEN) {
      expect(saetze(n.kurz), n.kennung).toBeGreaterThanOrEqual(1)
      expect(saetze(n.kurz), n.kennung).toBeLessThanOrEqual(2)
      expect(n.kurz.length, n.kennung).toBeLessThanOrEqual(300)
    }
  })

  it('führt nur bei neuen Funktionen durch das Programm — dort immer', () => {
    for (const n of NEUERUNGEN) {
      if (n.art === 'funktion') expect(n.tour?.length, n.kennung).toBeGreaterThan(0)
      else expect(n.tour, n.kennung).toBeUndefined()
    }
  })

  it('zeigt in der Tour nur auf Reiter und Elemente, die es gibt', () => {
    for (const s of NEUERUNGEN.flatMap((n) => n.tour ?? [])) {
      if (s.ansicht !== undefined) expect(ansichten, s.titel).toContain(s.ansicht)
      if (s.ziel.startsWith('reiter:')) expect(ansichten, s.titel).toContain(s.ziel.slice(7))
      else {
        expect(s.ziel, s.titel).toMatch(/^#[a-z0-9-]+$/)
        expect(quelltext.includes(`id: '${s.ziel.slice(1)}'`), `${s.ziel} steht in programm/src`).toBe(true)
      }
      expect(s.titel.length).toBeLessThanOrEqual(40)
      expect(saetze(s.text), s.titel).toBeLessThanOrEqual(2)
    }
  })
})

describe('saetze', () => {
  it('zählt Sätze, nicht Abkürzungen', () => {
    expect(saetze('Ein Satz.')).toBe(1)
    expect(saetze('Erster Satz. Zweiter Satz!')).toBe(2)
    expect(saetze('Zum Beispiel z. B. die 03000 und Nr. 5 gelten.')).toBe(1)
    expect(saetze('Neu: „Reiter“. Dazu mehr.')).toBe(2)
    expect(saetze('Eins. Zwei. Drei.')).toBe(3)
  })
})

const n = (kennung: string, art: Neuerung['art'] = 'fehlerbehebung', tour?: Neuerung['tour']): Neuerung => ({ kennung, datum: kennung.slice(0, 10), art, kurz: `${kennung}.`, tour })
const liste = [n('2027-01-01-a'), n('2027-02-01-b', 'funktion', [{ ziel: 'reiter:pruefung', titel: 'B', text: 'B.' }]), n('2027-03-01-c', 'regeln')]

describe('neuerungenBeimStart', () => {
  it('zeigt beim allerersten Start nichts und merkt sich die neueste', () => {
    expect(neuerungenBeimStart(null, false, liste)).toEqual({ zeigen: [], gesehen: '2027-03-01-c' })
  })

  it('zeigt alles, was nach dem zuletzt gesehenen kam — auch über mehrere übersprungene Fassungen', () => {
    expect(neuerungenBeimStart('2027-01-01-a', true, liste).zeigen.map((x) => x.kennung)).toEqual(['2027-02-01-b', '2027-03-01-c'])
    expect(neuerungenBeimStart('2027-02-01-b', true, liste).zeigen.map((x) => x.kennung)).toEqual(['2027-03-01-c'])
  })

  it('zeigt nichts, wenn alles gesehen ist', () => {
    expect(neuerungenBeimStart('2027-03-01-c', true, liste)).toEqual({ zeigen: [], gesehen: '2027-03-01-c' })
  })

  it('zeigt einem Programm, das vor dieser Funktion schon lief, die ganze Liste', () => {
    expect(neuerungenBeimStart(null, true, liste).zeigen).toHaveLength(3)
  })

  it('zeigt bei einer unbekannten Kennung nichts und zählt neu', () => {
    expect(neuerungenBeimStart('gibt-es-nicht', true, liste)).toEqual({ zeigen: [], gesehen: '2027-03-01-c' })
  })

  it('kommt mit einer leeren Liste zurecht', () => {
    expect(neuerungenBeimStart(null, true, [])).toEqual({ zeigen: [], gesehen: null })
  })
})

describe('zusammenfassung', () => {
  it('nennt eine Fassung anders als mehrere', () => {
    expect(zusammenfassung([liste[0]]).titel).toBe('Neu in dieser Version')
    expect(zusammenfassung(liste).titel).toBe('Neu seit Ihrem letzten Update')
  })

  it('zeigt die neuesten zuerst und höchstens vier', () => {
    const viele = Array.from({ length: 6 }, (_, i) => n(`2027-0${i + 1}-01-x`))
    const z = zusammenfassung(viele)
    expect(z.eintraege.map((x) => x.kennung)).toEqual(['2027-06-01-x', '2027-05-01-x', '2027-04-01-x', '2027-03-01-x'])
    expect(z.weitere).toBe(2)
  })

  it('reiht die Tour in der Reihenfolge der Funktionen und begrenzt sie', () => {
    expect(zusammenfassung(liste).tour.map((s) => s.titel)).toEqual(['B'])
    const lang = Array.from({ length: 5 }, (_, i) => n(`2027-0${i + 1}-01-f`, 'funktion', [{ ziel: 'reiter:pruefung', titel: `${i}a`, text: '.' }, { ziel: 'reiter:pruefung', titel: `${i}b`, text: '.' }]))
    const tour = zusammenfassung(lang).tour
    expect(tour).toHaveLength(TOUR_HOECHSTENS)
    expect(tour[0].titel).toBe('0a')
  })
})
