import { describe, expect, it } from 'vitest'
import { PROGRAMMREITER, bagVorschlag, ebmWechsel, hausaerzteVorschlag, leseEinstellungen, setzeSichtbar, sichtbareReiter, standardeinstellungen, startreiter, verschiebe } from './programmoberflaeche'

describe('Einstellungen des Programms', () => {
  it('beginnt mit allen Reitern in der hinterlegten Reihenfolge', () => {
    const e = standardeinstellungen()
    expect(sichtbareReiter(e)).toEqual(PROGRAMMREITER.map((r) => r.id))
    expect(startreiter(e)).toBe('pruefung')
    expect(leseEinstellungen(JSON.parse(JSON.stringify(e)))).toEqual(e)
  })

  it('liest tolerant: Unbekanntes fällt weg, Fehlendes kommt aus dem Standard', () => {
    for (const unsinn of [null, undefined, 3, 'x', [], { reihenfolge: 'nein', ausgeblendet: 7, start: {}, schrift: 'riesig' }]) expect(leseEinstellungen(unsinn)).toEqual(standardeinstellungen())
    // Eine ältere Datei kennt einen neuen Reiter noch nicht: Er kommt an seinen Platz im Standard. Ein abgeschaffter fällt weg.
    const alt = leseEinstellungen({ reihenfolge: ['ziffern', 'gibt-es-nicht', 'ziffern', 'pruefung'], ausgeblendet: ['gibt-es-nicht'], start: 'gibt-es-nicht' })
    expect(alt.reihenfolge).toEqual(['faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern', 'dateiupload', 'pruefung', 'bilanz', 'regelwerk'])
    expect(alt.ausgeblendet).toEqual([])
    expect(alt.start).toBe('pruefung')
    // Die Reihenfolge vor diesem Release: Der Dateiupload steht vor der Prüfung.
    // Die Vorhaltepauschale kommt nach der Prüfung dazu, vor die Zifferneingabe.
    expect(leseEinstellungen({ reihenfolge: ['pruefung', 'ziffern', 'regelwerk'] }).reihenfolge).toEqual(['dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern', 'bilanz', 'regelwerk'])
    expect(leseEinstellungen({ reihenfolge: ['dateiupload', 'pruefung', 'ziffern', 'regelwerk'] }).reihenfolge).toEqual(['dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern', 'bilanz', 'regelwerk'])
    // Fällig-Liste und Bilanz kommen in einer Datei von vor ihrem Release an ihren Platz: nach der Prüfung und vor das Regelwerk.
    expect(leseEinstellungen({ reihenfolge: ['dateiupload', 'pruefung', 'vorhaltepauschale', 'pruefzeiten', 'ziffern', 'regelwerk'] }).reihenfolge).toEqual(['dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern', 'bilanz', 'regelwerk'])
    expect(leseEinstellungen({ reihenfolge: ['regelwerk', 'ziffern'] }).reihenfolge).toEqual(['bilanz', 'regelwerk', 'dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern'])
    // Alles ausgeblendet gibt es nicht.
    expect(sichtbareReiter(leseEinstellungen({ ausgeblendet: ['dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern', 'bilanz', 'regelwerk'] }))).toHaveLength(8)
    // Ein ausgeblendeter Reiter kann nicht der feste Start sein.
    expect(leseEinstellungen({ ausgeblendet: ['pruefung'], start: 'pruefung' }).start).toBe('dateiupload')
  })

  it('verschiebt Reiter und bleibt an den Rändern stehen', () => {
    let e = verschiebe(standardeinstellungen(), 'ziffern', -1)
    expect(e.reihenfolge).toEqual(['dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'ziffern', 'pruefzeiten', 'bilanz', 'regelwerk'])
    for (let i = 0; i < 4; i++) e = verschiebe(e, 'ziffern', -1)
    expect(e.reihenfolge).toEqual(['ziffern', 'dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'bilanz', 'regelwerk'])
    expect(verschiebe(e, 'ziffern', -1)).toBe(e)
    for (let i = 0; i < 7; i++) e = verschiebe(e, 'ziffern', 1)
    expect(e.reihenfolge).toEqual(['dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'bilanz', 'regelwerk', 'ziffern'])
    expect(verschiebe(e, 'ziffern', 1)).toBe(e)
  })

  it('blendet aus, aber nie den letzten Reiter', () => {
    let e = setzeSichtbar(standardeinstellungen(), 'pruefung', false)
    expect(sichtbareReiter(e)).toEqual(['dateiupload', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern', 'bilanz', 'regelwerk'])
    // Der feste Startreiter weicht aus.
    expect(e.start).toBe('dateiupload')
    e = setzeSichtbar(e, 'regelwerk', false)
    e = setzeSichtbar(e, 'dateiupload', false)
    e = setzeSichtbar(e, 'vorhaltepauschale', false)
    e = setzeSichtbar(e, 'pruefzeiten', false)
    e = setzeSichtbar(e, 'faellig', false)
    e = setzeSichtbar(e, 'bilanz', false)
    expect(setzeSichtbar(e, 'ziffern', false)).toBe(e)
    expect(sichtbareReiter(setzeSichtbar(e, 'pruefung', true))).toEqual(['pruefung', 'ziffern'])
  })

  it('öffnet mit dem festen oder dem zuletzt benutzten Reiter', () => {
    const e = { ...standardeinstellungen(), start: 'zuletzt' as const }
    expect(startreiter(e)).toBe('pruefung')
    expect(startreiter({ ...e, zuletzt: 'ziffern' })).toBe('ziffern')
    // Der zuletzt benutzte ist inzwischen ausgeblendet: der erste sichtbare.
    expect(startreiter(setzeSichtbar({ ...e, zuletzt: 'ziffern' }, 'ziffern', false))).toBe('pruefung')
    expect(startreiter({ ...standardeinstellungen(), start: 'regelwerk' })).toBe('regelwerk')
  })

  it('merkt sich, ob Probeabrechnungen gespeichert werden — Standard: ja', () => {
    expect(standardeinstellungen().abrechnungenSpeichern).toBe(true)
    expect(leseEinstellungen({}).abrechnungenSpeichern).toBe(true)
    expect(leseEinstellungen({ abrechnungenSpeichern: false }).abrechnungenSpeichern).toBe(false)
    expect(leseEinstellungen({ abrechnungenSpeichern: 'nein' }).abrechnungenSpeichern).toBe(true)
  })

  it('erkennt eine neue EBM-Fassung — und schweigt beim ersten Start', () => {
    expect(ebmWechsel(null, '4/2026', '01.10.2026')).toBeNull()
    expect(ebmWechsel('4/2026|01.10.2026', '4/2026', '01.10.2026')).toBeNull()
    expect(ebmWechsel('4/2026|01.10.2026', '1/2027', '02.01.2027')).toEqual({ bisher: '4/2026', jetzt: '1/2027' })
    // Dasselbe Quartal, von der KBV berichtigt neu herausgegeben.
    expect(ebmWechsel('4/2026|01.10.2026', '4/2026', '15.11.2026')).toEqual({ bisher: '4/2026 (Fassung vom 01.10.2026)', jetzt: '4/2026 (Fassung vom 15.11.2026)' })
    expect(leseEinstellungen({ ebmGesehen: '4/2026|01.10.2026' }).ebmGesehen).toBe('4/2026|01.10.2026')
    expect(leseEinstellungen({ ebmGesehen: 7 }).ebmGesehen).toBeNull()
    expect(leseEinstellungen({ neuerungGesehen: '2026-12-07-neuerungen' }).neuerungGesehen).toBe('2026-12-07-neuerungen')
    expect(leseEinstellungen({ neuerungGesehen: ['x'] }).neuerungGesehen).toBeNull()
  })

  it('schlägt die Zahl der LANR aus der Datei als Hausärzte vor — nur solange die Vorgabe 1 unbestätigt steht', () => {
    const vorgabe = standardeinstellungen().praxisangaben
    expect(hausaerzteVorschlag(vorgabe, 3)).toBe(3)
    expect(hausaerzteVorschlag(vorgabe, 80)).toBe(50)
    for (const zahl of [0, 1, 2.5, NaN]) expect(hausaerzteVorschlag(vorgabe, zahl)).toBeNull()
    expect(hausaerzteVorschlag({ ...vorgabe, hausaerzte: 2 }, 3)).toBeNull()
    expect(hausaerzteVorschlag({ ...vorgabe, hausaerzteBestaetigt: true }, 3)).toBeNull()
    // Die Bestätigung gilt nur für die 1 und wird tolerant gelesen.
    expect(leseEinstellungen({ praxisangaben: { hausaerzte: 1, hausaerzteBestaetigt: true } }).praxisangaben).toEqual({ hausaerzte: 1, bag: false, sprechzeiten: false, hausaerzteBestaetigt: true })
    expect(leseEinstellungen({ praxisangaben: { hausaerzte: 3, hausaerzteBestaetigt: true } }).praxisangaben).toEqual({ hausaerzte: 3, bag: false, sprechzeiten: false })
    expect(leseEinstellungen({ praxisangaben: { hausaerzte: 1, hausaerzteBestaetigt: 'ja' } }).praxisangaben).toEqual({ hausaerzte: 1, bag: false, sprechzeiten: false })
  })

  it('weist bei mehreren LANR auf den fehlenden BAG-Haken hin — bis er gesetzt oder abgelehnt ist', () => {
    const vorgabe = { hausaerzte: 1, bag: false, sprechzeiten: false }
    expect(bagVorschlag(vorgabe, 2)).toBe(true)
    for (const zahl of [0, 1, 1.5, NaN]) expect(bagVorschlag(vorgabe, zahl)).toBe(false)
    expect(bagVorschlag({ ...vorgabe, bag: true }, 3)).toBe(false)
    expect(bagVorschlag({ ...vorgabe, bagBestaetigt: true }, 3)).toBe(false)
    // Die Ablehnung gilt nur ohne Haken.
    expect(leseEinstellungen({ praxisangaben: { bagBestaetigt: true } }).praxisangaben).toEqual({ hausaerzte: 1, bag: false, sprechzeiten: false, bagBestaetigt: true })
    expect(leseEinstellungen({ praxisangaben: { bag: true, bagBestaetigt: true } }).praxisangaben).toEqual({ hausaerzte: 1, bag: true, sprechzeiten: false })
  })

  it('führt die Praxisangaben der Vorhaltepauschale — tolerant gelesen, in Grenzen', () => {
    expect(standardeinstellungen().praxisangaben).toEqual({ hausaerzte: 1, bag: false, sprechzeiten: false })
    expect(leseEinstellungen({ praxisangaben: { hausaerzte: 2.5, bag: true, sprechzeiten: true } }).praxisangaben).toEqual({ hausaerzte: 2.5, bag: true, sprechzeiten: true })
    // Auf halbe Stellen gerundet; außerhalb von 1 bis 50 gilt 1.
    expect(leseEinstellungen({ praxisangaben: { hausaerzte: 2.3 } }).praxisangaben.hausaerzte).toBe(2.5)
    for (const falsch of [0, 0.5, 51, 'drei', null, -1]) expect(leseEinstellungen({ praxisangaben: { hausaerzte: falsch } }).praxisangaben.hausaerzte).toBe(1)
    expect(leseEinstellungen({ praxisangaben: { bag: 'ja', sprechzeiten: 1 } }).praxisangaben).toEqual({ hausaerzte: 1, bag: false, sprechzeiten: false })
    const e = { ...standardeinstellungen(), praxisangaben: { hausaerzte: 3, bag: true, sprechzeiten: false } }
    expect(leseEinstellungen(JSON.parse(JSON.stringify(e)))).toEqual(e)
  })
})
