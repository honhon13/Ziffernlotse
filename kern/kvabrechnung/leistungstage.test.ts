import { describe, expect, it } from 'vitest'
import { leseHinweis } from './eingang'
import { leseKvdt } from './kvdt'
import { imZeitraum, leistungstage, ohneTage, tageAusgeschrieben, tagetext, tagvorsatz } from './leistungstage'
import { baueBestand, pruefe } from './pruefung'
import { baueTestdatei, type Testschein } from './testhilfe'

/** Das Datum, an dem die Ziffer eines Hinweises zu korrigieren ist. Alle Scheine sind erfunden. */

function schein(leistungen: [string, string][], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: '2026-4', geburtsdatum: '1970-05-05', leistungen: leistungen.map(([datum, gop]) => ({ datum, gop })), diagnosen: [['I25.19', 'G']], dauerdiagnosen: [['I25.19', 'G']], ...mehr }
}
const hinweise = (s: Testschein) => pruefe(baueBestand([leseKvdt(baueTestdatei([s]))]), ['2026-4'])
const fall = (s: Testschein) => baueBestand([leseKvdt(baueTestdatei([s]))]).faelleIm('2026-4')[0]

describe('Leistungstage eines Hinweises', () => {
  it('nennt die Tage, an denen die Ziffer steht', () => {
    const f = fall(schein([['2026-10-05', '03004'], ['2026-10-05', '02300'], ['2026-11-02', '02300'], ['2026-11-02', '02300']]))
    expect(leistungstage(f, '02300')).toEqual({ tage: ['2026-10-05', '2026-11-02'], tagbezug: 'ziffer' })
    // Die Versichertenpauschale steht mit ihrer Altersklasse im Fall, die Regeln nennen sie 03000.
    expect(leistungstage(f, '03000')).toEqual({ tage: ['2026-10-05'], tagbezug: 'ziffer' })
  })

  it('lässt den Tag einer fehlenden Ziffer offen, wenn die Regel keinen festlegt — und nennt die Kontakttage', () => {
    const f = fall(schein([['2026-10-05', '03004'], ['2026-11-02', '03230'], ['2026-11-20', '32030'], ['2026-12-01', '01430']]))
    expect(leistungstage(f, '01745')).toEqual({ tage: ['2026-10-05', '2026-11-02'], tagbezug: 'offen' })
    expect(leistungstage(f, '01745', { moeglicheTage: ['2026-11-02'] })).toEqual({ tage: ['2026-11-02'], tagbezug: 'offen' })
    // Ohne jeden Kontakt: die Tage mit irgendeiner Leistung.
    expect(leistungstage(fall(schein([['2026-11-20', '32030']])), '03220')).toEqual({ tage: ['2026-11-20'], tagbezug: 'offen' })
  })

  it('nennt den Eintragstag, wo die Regel ihn festlegt — die abgerechnete Ziffer geht vor', () => {
    const f = fall(schein([['2026-10-05', '03004'], ['2026-11-02', '02300']]))
    expect(leistungstage(f, '03221', { eintragstag: '2026-11-02' })).toEqual({ tage: ['2026-11-02'], tagbezug: 'eintragen' })
    expect(leistungstage(f, '02300', { eintragstag: '2026-10-05' })).toEqual({ tage: ['2026-11-02'], tagbezug: 'ziffer' })
  })

  it('steht an jedem Hinweis zu einer Person — und an keinem praxisweiten', () => {
    // 03220 mit zwei Kontakttagen: Der Zuschlag 03221 fehlt (grün); die 02300 steht zweimal am Tag (rot).
    const h = hinweise(schein([['2026-10-05', '03004'], ['2026-10-05', '03220'], ['2026-11-02', '03230'], ['2026-11-02', '02300'], ['2026-11-02', '02300']]))
    const fehlt = h.find((x) => x.regel === 'INTENSIV_FEHLT')!
    expect(fehlt).toMatchObject({ gop: '03221', tage: ['2026-11-02'], tagbezug: 'eintragen' })
    const doppelt = h.find((x) => x.regel === 'EINMAL_AM_TAG')!
    expect(doppelt).toMatchObject({ gop: '02300', tage: ['2026-11-02'], tagbezug: 'ziffer' })
    for (const x of h) expect(Boolean(x.tage?.length), x.regel).toBe(x.patientennummer !== '')
  })

  it('schreibt die Tage kurz und ausgeschrieben', () => {
    expect(tagetext({ tage: ['2026-10-05'] })).toBe('05.10.')
    expect(tagetext({ tage: ['2026-10-05', '2026-11-02', '2026-11-09', '2026-12-01', '2026-12-08'] })).toBe('05.10., 02.11., 09.11. und 2 weitere')
    expect(tagetext({})).toBe('')
    expect(tageAusgeschrieben({ tage: ['2026-10-05', '2026-11-02'] })).toBe('05.10.2026, 02.11.2026')
    expect(tagvorsatz({ tagbezug: 'ziffer' })).toBe('Abgerechnet am')
    expect(tagvorsatz({ tagbezug: 'eintragen' })).toBe('Eintragen am')
    expect(tagvorsatz({ tagbezug: 'offen' })).toBe('Eintragstag offen · in Frage')
  })

  it('filtert nach Zeitraum', () => {
    const h = { tage: ['2026-10-05', '2026-11-02'] }
    expect(imZeitraum(h, '', '')).toBe(true)
    expect(imZeitraum(h, '2026-11-01', '')).toBe(true)
    expect(imZeitraum(h, '2026-11-03', '')).toBe(false)
    expect(imZeitraum(h, '', '2026-10-04')).toBe(false)
    expect(imZeitraum(h, '2026-10-05', '2026-10-05')).toBe(true)
    expect(imZeitraum(h, '2026-10-06', '2026-11-01')).toBe(false)
    // Praxisweite Hinweise haben keinen Tag: Mit gesetztem Zeitraum fallen sie heraus, ohne bleiben sie.
    expect(imZeitraum({}, '', '')).toBe(true)
    expect(imZeitraum({}, '2026-10-01', '')).toBe(false)
  })

  it('geht nicht an den Server', () => {
    const [h] = hinweise(schein([['2026-10-05', '03004'], ['2026-10-05', '02300'], ['2026-10-05', '02300']])).filter((x) => x.regel === 'EINMAL_AM_TAG')
    expect(h.tage).toEqual(['2026-10-05'])
    const bereinigt = ohneTage(h)
    expect('tage' in bereinigt || 'tagbezug' in bereinigt).toBe(false)
    expect(JSON.stringify(bereinigt)).not.toContain('2026-10-05')
    // Und käme doch einer an, nähme der Eingang die Tage nicht an.
    const gelesen = leseHinweis({ ...h, patientennummer: 'PS0123456789ABCDEF', schluessel: h.schluessel.replace('|1|', '|PS0123456789ABCDEF|') })
    expect(gelesen).not.toBeNull()
    expect(JSON.stringify(gelesen)).not.toContain('2026-10-05')
  })
})
