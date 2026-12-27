import { describe, expect, it } from 'vitest'
import { pruefeAuswahl, pruefeZiffer } from './auswahlpruefung'
import { hinweistext } from './konfiguration'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { pruefzeiten } from './pruefzeiten'
import { ausschlussbezug, hoechstzahl } from './regeln'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'
import { EBM_STAND } from '../ziffernvorschlag/ebmzeiten'
import { plane, type Lotsenkontext } from '../ziffernvorschlag/lotse'

/**
 * Wechsel der EBM-Fassung zum 1. Januar 2027: Ein Fall wird nach dem EBM
 * seines Quartals geprüft. Gestrichen sind unter anderem 03008, 03010 und
 * 03020 (Bewertungsausschuss, 848. und 864. Sitzung), 01480 (848. Sitzung)
 * sowie 01431, 01647 und 01648 (Erweiterter Bewertungsausschuss, 88. Sitzung).
 * Alle Scheine sind erfunden.
 */

const am = (datum: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop }))
const schein = (quartal: string, leistungen: Testleistung[], anders: Partial<Testschein> = {}): Testschein => ({ patientennummer: '1', quartal, geburtsdatum: '1960-05-05', leistungen, diagnosen: [['I10.90', 'G']], ...anders })
function hinweise(scheine: Testschein[], pruefquartal: string) {
  const bestand = baueBestand([leseKvdt(baueTestdatei(scheine))])
  return pruefe(bestand, [pruefquartal])
}
const nur = <T extends { regel: string }>(liste: T[], regel: string) => liste.filter((h) => h.regel === regel)

describe('EBM-Wechsel: Regeln je Quartal', () => {
  it('hinterlegt ist der EBM 1/2027 oder ein späterer', () => {
    const [q, jahr] = EBM_STAND.split('/').map(Number)
    expect(jahr * 10 + q).toBeGreaterThanOrEqual(20271)
  })

  it('EBM_GESTRICHEN: meldet gestrichene Ziffern ab 1/2027, nicht in 4/2026', () => {
    const neu = hinweise([schein('2027-1', [...am('2027-01-11', '03003', '03008', '01480'), { datum: '2027-01-11', gop: '01647', anzahl: 2 }])], '2027-1')
    expect(nur(neu, 'EBM_GESTRICHEN').map((h) => [h.gop, h.angaben.anzahl, h.angaben.bezug]).sort()).toEqual([['01480', 1, '2026-4'], ['01647', 2, '2026-4'], ['03008', 1, '2026-4']])
    // Bewertet mit den Punkten, die die Ziffer zuletzt hatte: 03008 131 Punkte, 01647 15 Punkte.
    expect(nur(neu, 'EBM_GESTRICHEN').find((h) => h.gop === '03008')?.punkte).toBe(131)
    expect(nur(neu, 'EBM_GESTRICHEN').find((h) => h.gop === '01647')?.punkte).toBe(30)
    expect(hinweistext('EBM_GESTRICHEN', '03008', { anzahl: 1, bezug: '2026-4' })).toContain('zuletzt im EBM 4/2026')

    const alt = hinweise([schein('2026-4', am('2026-10-05', '03003', '03008', '01480', '01647'))], '2026-4')
    expect(nur(alt, 'EBM_GESTRICHEN')).toEqual([])
  })

  it('zu einer gestrichenen Ziffer gibt es keinen zweiten Hinweis', () => {
    // 01480 im Vorjahr und wieder im Januar 2027: früher „vor Ablauf der Frist“ — jetzt nur noch „gestrichen“.
    const h = hinweise([schein('2026-3', am('2026-08-04', '03003', '01480')), schein('2027-1', am('2027-01-11', '03003', '01480'))], '2027-1')
    expect(h.filter((x) => x.gop === '01480').map((x) => x.regel)).toEqual(['EBM_GESTRICHEN'])
  })

  it('der Vermittlungszuschlag 03008 ohne Feld 5003 wird nur bis 4/2026 gemeldet', () => {
    expect(nur(hinweise([schein('2026-4', am('2026-10-05', '03003', '03008'))], '2026-4'), 'VERMITTLUNG_OHNE_FACHARZT')).toHaveLength(1)
    expect(nur(hinweise([schein('2027-1', am('2027-01-11', '03003', '03008'))], '2027-1'), 'VERMITTLUNG_OHNE_FACHARZT')).toEqual([])
  })

  it('Ausschlüsse und Höchstzahlen gelten nach der Fassung des Quartals', () => {
    // EBM 4/2026: 01647 und 01648 im Behandlungsfall nicht nebeneinander. Im EBM 1/2027 gibt es beide nicht mehr.
    expect(ausschlussbezug('01647', '01648', '2026-4')).toBe('fall')
    expect(ausschlussbezug('01647', '01648', '2027-1')).toBeNull()
    expect(ausschlussbezug('01647', '01648')).toBeNull()
    const alt = hinweise([schein('2026-4', am('2026-10-05', '03003', '01647', '01648'))], '2026-4')
    expect(nur(alt, 'EBM_AUSSCHLUSS').map((h) => h.gop)).toEqual(['01647'])
    // Was sich nicht geändert hat, gilt in beiden Quartalen gleich.
    expect(hoechstzahl('03360', '2026-4')).toEqual(hoechstzahl('03360', '2027-1'))
    expect(ausschlussbezug('03230', '35100', '2026-4')).toBe(ausschlussbezug('03230', '35100', '2027-1'))
  })
})

describe('EBM-Wechsel: Prüfzeiten GKV', () => {
  it('rechnet 4/2026 mit den Zeiten des EBM 4/2026', () => {
    // 01480: 5 Minuten im Tages- und Quartalsprofil; 01647: 1 Minute nur im Quartalsprofil — beide zum 1.1.2027 gestrichen.
    const bestand = baueBestand([
      leseKvdt(baueTestdatei([schein('2026-4', am('2026-10-05', '01480', '01647')), schein('2027-1', am('2027-01-11', '01480', '01647'), { patientennummer: '2' })])),
    ])
    const alt = pruefzeiten(bestand, '2026-4', null)
    expect(alt.quartalMinuten).toBe(6)
    expect(alt.tage.map((t) => [t.tag, t.minuten])).toEqual([['2026-10-05', 5]])
    expect(alt.ohneZeit).toEqual([])
    // Im Januar 2027 gibt es die Ziffern nicht mehr: keine Zeit, und sie stehen unter den Ziffern ohne Zeile.
    const neu = pruefzeiten(bestand, '2027-1', null)
    expect(neu.quartalMinuten).toBe(0)
    expect(neu.ohneZeit).toEqual(['01480', '01647'])
  })
})

describe('EBM-Wechsel: Zifferneingabe', () => {
  it('lässt eine gestrichene Ziffer für einen Tag im alten Quartal zu und sperrt sie im neuen', () => {
    expect(pruefeZiffer('03008', '2026-4')).toEqual({})
    expect(pruefeZiffer('03008', '2027-1').sperre).toMatch(/gestrichen.*zuletzt im EBM 4\/2026/)
    expect(pruefeZiffer('03008').sperre).toMatch(/gestrichen/)
    expect(pruefeAuswahl([{ gop: '03003', anzahl: 1 }, { gop: '03008', anzahl: 1 }], '2026-12-15').sperren).toEqual([])
    expect(pruefeAuswahl([{ gop: '03003', anzahl: 1 }, { gop: '03008', anzahl: 1 }], '2027-01-11').sperren.map((s) => s.gop)).toEqual(['03008'])
    // Eine Ziffer, die es nie gab, heißt weiter „gibt es nicht“ — mit der Fassung des Quartals.
    expect(pruefeZiffer('03999', '2026-4').sperre).toContain('EBM 4/2026 nicht')
    expect(pruefeZiffer('03999', '2027-1').sperre).toContain(`EBM ${EBM_STAND} nicht`)
    // Neu zum 1. Januar 2027 (02370): im alten Quartal noch nicht da.
    expect(pruefeZiffer('02370', '2026-4').sperre).toContain('EBM 4/2026 nicht')
    expect(pruefeZiffer('02370', '2027-1')).toEqual({})
  })
})

describe('EBM-Wechsel: KI-Lotse', () => {
  it('sagt zu einer gestrichenen Ziffer, dass und seit wann sie gestrichen ist — ohne Sprachmodell', () => {
    const kontext: Lotsenkontext = { tag: '2027-01-11', region: 'kvwl', patient: null, pruefzeit: null, auswahl: [], vorschlaege: [] }
    const plan = plane(kontext, [{ rolle: 'nutzer', text: 'Kann ich die 03008 noch abrechnen?' }], { art: 'frage', text: 'Kann ich die 03008 noch abrechnen?' })
    expect(plan.art).toBe('fertig')
    if (plan.art !== 'fertig') return
    expect(plan.text).toContain('**03008**')
    expect(plan.text).toContain('gestrichen')
    expect(plan.text).toContain('EBM 4/2026')
    expect(plan.uebernehmbar).toEqual([])
  })
})
