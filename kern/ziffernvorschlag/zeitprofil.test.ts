import { describe, expect, it } from 'vitest'
import {
  QUARTALSGRENZE,
  TAGESGRENZE,
  alsDauer,
  bewerte,
  istZiffernzeile,
  leseUebernahme,
  leseVorschlaege,
  ohneZiffernzeilen,
  stufeVon,
  ampelVon,
  vorschau,
  werktage,
  type Vorschaubasis,
  type Zeiteintrag,
} from './zeitprofil'

const Q4 = { beginn: '2026-10-01', ende: '2026-12-31' }
const e = (tag: string, minuten: number, eignung: Zeiteintrag['eignung'] = 'TAG_UND_QUARTAL', anzahl = 1): Zeiteintrag => ({
  tag,
  anzahl,
  pruefzeitMinuten: minuten,
  eignung,
})

describe('bewerte', () => {
  it('zählt Leistungen in beide Profile, Pauschalen nur ins Quartal, Delegierbares gar nicht', () => {
    const stand = bewerte(
      [e('2026-11-23', 10, 'TAG_UND_QUARTAL', 3), e('2026-11-23', 15, 'NUR_QUARTAL', 2), e('2026-11-23', 5, 'KEINE', 9)],
      Q4.beginn,
      Q4.ende,
      '2026-11-23'
    )
    expect(stand.heute).toBe(30)
    expect(stand.quartal).toBe(60)
    expect(stand.tage).toEqual([{ tag: '2026-11-23', tagesprofil: 30, quartalsprofil: 60, eintraege: 3 }])
  })

  it('fasst nach Monaten zusammen und nennt den höchsten Tag', () => {
    const stand = bewerte([e('2026-10-05', 100), e('2026-10-06', 300), e('2026-11-02', 50), e('2026-11-02', 20, 'NUR_QUARTAL')], Q4.beginn, Q4.ende, '2026-11-23')
    expect(stand.monate.map((m) => [m.monat, m.tagesprofil, m.quartalsprofil])).toEqual([
      ['2026-10', 400, 400],
      ['2026-11', 50, 70],
    ])
    expect(stand.monate[0].hoechsterTag).toEqual({ tag: '2026-10-06', minuten: 300 })
    expect(stand.quartal).toBe(470)
  })

  it('lässt Einträge anderer Quartale weg', () => {
    expect(bewerte([e('2026-09-30', 500), e('2027-01-02', 500)], Q4.beginn, Q4.ende, '2026-11-23').quartal).toBe(0)
  })

  it('warnt vor der Tagesgrenze und meldet sie erst darüber — genau 12 Stunden sind nicht darüber', () => {
    const bei = (minuten: number) => bewerte([e('2026-11-23', minuten)], Q4.beginn, Q4.ende, '2026-11-23')
    expect(bei(500).warnungen).toEqual([])
    expect(bei(600).warnungen.map((w) => w.stufe)).toEqual(['vorwarnung'])
    expect(bei(TAGESGRENZE).tageUeberGrenze).toEqual([])
    expect(bei(TAGESGRENZE + 1).tageUeberGrenze).toEqual(['2026-11-23'])
    expect(bei(TAGESGRENZE + 1).warnungen[0].stufe).toBe('ueber')
  })

  it('macht aus dem dritten Tag über 12 Stunden die Auffälligkeit', () => {
    const tage = ['2026-10-05', '2026-10-06', '2026-10-07']
    const zwei = bewerte(tage.slice(0, 2).map((t) => e(t, 721)), Q4.beginn, Q4.ende, '2026-11-23')
    expect(zwei.warnungen.map((w) => w.stufe)).toEqual(['vorwarnung'])
    expect(zwei.warnungen[0].text).toContain('ein weiterer Tag')
    const drei = bewerte(tage.map((t) => e(t, 721)), Q4.beginn, Q4.ende, '2026-11-23')
    expect(drei.warnungen.map((w) => w.stufe)).toEqual(['ueber'])
  })

  it('rechnet über Werktage hoch und warnt, wenn die Hochrechnung 780 Stunden übersteigt', () => {
    // 1. bis 23. Oktober 2026: 17 Werktage von 66 im Quartal.
    expect(werktage('2026-10-01', '2026-10-23')).toBe(17)
    expect(werktage(Q4.beginn, Q4.ende)).toBe(66)
    const stand = bewerte([e('2026-10-23', 17 * 600, 'NUR_QUARTAL')], Q4.beginn, Q4.ende, '2026-10-23')
    expect(stand.hochrechnung).toBe(66 * 600)
    expect(stand.warnungen).toEqual([])
    const zuViel = bewerte([e('2026-10-23', 17 * 720, 'NUR_QUARTAL')], Q4.beginn, Q4.ende, '2026-10-23')
    expect(zuViel.hochrechnung).toBeGreaterThan(QUARTALSGRENZE)
    expect(zuViel.warnungen.map((w) => w.stufe)).toEqual(['vorwarnung'])
    expect(zuViel.warnungen[0].text).toContain('Hochgerechnet')
  })

  it('rechnet ein abgeschlossenes Quartal nicht hoch und meldet dort keine „heute"-Warnung', () => {
    const stand = bewerte([e('2026-11-23', 800)], Q4.beginn, Q4.ende, '2027-02-01')
    expect(stand.hochrechnung).toBeNull()
    expect(stand.heute).toBe(0)
    expect(stand.warnungen.every((w) => !w.text.startsWith('Heute'))).toBe(true)
  })

  it('meldet das überschrittene Quartal', () => {
    const stand = bewerte([e('2026-12-30', QUARTALSGRENZE + 60, 'NUR_QUARTAL')], Q4.beginn, Q4.ende, '2026-12-30')
    expect(stand.warnungen.some((w) => w.stufe === 'ueber' && w.text.includes('780'))).toBe(true)
  })
})

describe('vorschau', () => {
  const basis: Vorschaubasis = { tag: '2026-11-23', tagMinuten: 690, quartal: 20_000, tageUeber: 2, laufend: true, werktageVergangen: 38, werktageGesamt: 66 }

  it('rechnet die Auswahl auf den Stand auf', () => {
    const v = vorschau(basis, [{ anzahl: 2, pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' }, { anzahl: 1, pruefzeitMinuten: 15, eignung: 'NUR_QUARTAL' }])
    expect(v.tagMinuten).toBe(710)
    expect(v.quartal).toBe(20_035)
    expect(v.tageUeber).toBe(2)
    expect(v.hochrechnung).toBe(Math.round((20_035 / 38) * 66))
  })

  it('zählt den Tag als weiteren Tag über 12 Stunden, sobald die Auswahl ihn darüber hebt', () => {
    const v = vorschau(basis, [{ anzahl: 4, pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' }])
    expect(v.tagMinuten).toBe(730)
    expect(v.tageUeber).toBe(3)
    expect(v.warnungen[0].stufe).toBe('ueber')
    expect(v.warnungen[0].text).toContain('3. Tag')
  })

  it('zählt einen Tag, der schon darüber lag, nicht doppelt', () => {
    const v = vorschau({ ...basis, tagMinuten: 800 }, [{ anzahl: 1, pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' }])
    expect(v.tageUeber).toBe(2)
    expect(v.warnungen[0].text).toContain('liegt schon über 12 Stunden')
    expect(v.warnungen[0].text).not.toContain('Es wäre')
  })

  it('rechnet außerhalb des laufenden Quartals nicht hoch', () => {
    expect(vorschau({ ...basis, laufend: false, werktageVergangen: 0 }, []).hochrechnung).toBeNull()
  })
})

describe('Ziffern aus der Antwort', () => {
  const antwort = `**03230** – Problemorientiertes Gespräch. Passt.\n\n**03360** – Basisassessment.\n\nZIFFER|03230|Problemorientiertes ärztliches Gespräch|10|TQ\nZIFFER|03360|Hausärztlich-geriatrisches Basisassessment|?|?\nZIFFER|03000|Versichertenpauschale|15|Q`

  it('liest die Maschinenzeilen', () => {
    expect(leseVorschlaege(antwort)).toEqual([
      { gop: '03230', bezeichnung: 'Problemorientiertes ärztliches Gespräch', pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' },
      { gop: '03360', bezeichnung: 'Hausärztlich-geriatrisches Basisassessment', pruefzeitMinuten: null, eignung: null },
      { gop: '03000', bezeichnung: 'Versichertenpauschale', pruefzeitMinuten: 15, eignung: 'NUR_QUARTAL' },
    ])
  })

  it('nimmt ohne Maschinenzeilen die fett gesetzten Ziffern — dann ohne Zeit', () => {
    expect(leseVorschlaege('**01410** – Besuch eines Kranken. Der Besuch war nötig.\n**01410** – noch einmal')).toEqual([
      { gop: '01410', bezeichnung: 'Besuch eines Kranken', pruefzeitMinuten: null, eignung: null },
    ])
    expect(leseVorschlaege('Dazu finde ich keine Ziffer.')).toEqual([])
  })

  it('überliest kaputte Zeilen und nimmt jede Ziffer einmal', () => {
    expect(leseVorschlaege('ZIFFER|0323|x|10|TQ\nZIFFER|03230|a|10|XX\nZIFFER|03230|a|10|K\nZIFFER|03230|b|99|TQ')).toEqual([
      { gop: '03230', bezeichnung: 'a', pruefzeitMinuten: 10, eignung: 'KEINE' },
    ])
  })

  it('zeigt die Maschinenzeilen nicht — auch nicht halb angekommen', () => {
    expect(ohneZiffernzeilen(antwort)).toBe('**03230** – Problemorientiertes Gespräch. Passt.\n\n**03360** – Basisassessment.\n')
    for (const halb of ['ZIFFER', 'ZIFF', 'ZIFFER|032', 'ZIFFER|03230|Gespr']) expect(istZiffernzeile(halb), halb).toBe(true)
    for (const text of ['Zu klären:', 'Ziffer 03230 passt', '**03230**']) expect(istZiffernzeile(text), text).toBe(false)
  })
})

describe('leseUebernahme', () => {
  const posten = { gop: '03230', bezeichnung: ' Gespräch ', anzahl: 2, pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' }
  const lies = (roh: unknown) => leseUebernahme(roh, '2026-11-23')

  it('nimmt eine saubere Auswahl an', () => {
    expect(lies({ tag: '2026-11-23', posten: [posten], fremd: 1 })).toEqual({ ok: true, tag: '2026-11-23', posten: [{ ...posten, bezeichnung: 'Gespräch' }] })
  })

  it('weist ab, was nicht passt', () => {
    for (const roh of [
      null,
      { tag: '2026-11-24', posten: [posten] },
      { tag: '2026-02-01', posten: [posten] },
      { tag: '23.11.2026', posten: [posten] },
      { tag: '2026-11-23', posten: [] },
      { tag: '2026-11-23', posten: [{ ...posten, gop: '3230' }] },
      { tag: '2026-11-23', posten: [{ ...posten, anzahl: 0 }] },
      { tag: '2026-11-23', posten: [{ ...posten, anzahl: 1.5 }] },
      { tag: '2026-11-23', posten: [{ ...posten, pruefzeitMinuten: NaN }] },
      { tag: '2026-11-23', posten: [{ ...posten, pruefzeitMinuten: 601 }] },
      { tag: '2026-11-23', posten: [{ ...posten, eignung: '' }] },
      { tag: '2026-11-23', posten: Array.from({ length: 21 }, () => posten) },
    ]) {
      expect(lies(roh).ok, JSON.stringify(roh)).toBe(false)
    }
  })
})

describe('Darstellung', () => {
  it('schreibt Dauern in Stunden und Minuten', () => {
    expect(alsDauer(0)).toBe('0 Std.')
    expect(alsDauer(252)).toBe('4 Std. 12 Min.')
    expect(alsDauer(720)).toBe('12 Std.')
    expect(alsDauer(QUARTALSGRENZE)).toBe('780 Std.')
  })

  it('stuft nach dem Anteil an der Grenze ein', () => {
    expect(stufeVon(100, 720)).toBe('ruhig')
    expect(stufeVon(576, 720)).toBe('vorwarnung')
    expect(stufeVon(720, 720)).toBe('vorwarnung')
    expect(stufeVon(721, 720)).toBe('ueber')
  })

  it('färbt den Balken vor der Grenze: ab 75 % gelb, ab 90 % rot', () => {
    expect(ampelVon(539, 720)).toBe('gruen')
    expect(ampelVon(540, 720)).toBe('gelb') // 9 Stunden
    expect(ampelVon(647, 720)).toBe('gelb')
    expect(ampelVon(648, 720)).toBe('rot') // 10 Std. 48 Min.
    expect(ampelVon(720, 720)).toBe('rot')
    expect(ampelVon(900, 720)).toBe('rot')
    expect(ampelVon(35_100, 46_800)).toBe('gelb') // 585 Stunden im Quartal
    expect(ampelVon(42_120, 46_800)).toBe('rot') // 702 Stunden
  })
})
