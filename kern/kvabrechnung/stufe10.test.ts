import { describe, expect, it } from 'vitest'
import { pruefeAuswahl } from './auswahlpruefung'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/**
 * Stufe 10: das problemorientierte Gespräch 03230 am Wortlaut des EBM 4/2026 —
 * Sitzung und Uhrzeit, Notfall, Ausschlüsse aus der Tabelle und das
 * Gesprächsbudget nach Präambel 3.1 Nr. 9 und 10. Alle Scheine sind erfunden.
 */

const T1 = '2026-10-05'
const T2 = '2026-11-02'

const am = (datum: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop }))
const um = (datum: string, uhrzeit: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop, uhrzeit }))
function schein(leistungen: Testleistung[], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: '2026-4', geburtsdatum: '1970-05-05', leistungen, diagnosen: [['F43.2', 'G']], ...mehr }
}
const alle = (scheine: Testschein[]): Hinweis[] => pruefe(baueBestand([leseKvdt(baueTestdatei(scheine))]), ['2026-4'])
const hinweise = (scheine: Testschein[], nummer = '1') => alle(scheine).filter((h) => h.patientennummer === nummer)
const regeln = (scheine: Testschein[]) => hinweise(scheine).map((h) => h.regel).filter((r) => r.startsWith('GESPRAECH_') || r.startsWith('EBM_')).sort()

describe('03230 neben 35100 und 35110: dieselbe Sitzung', () => {
  it('meldet das Gespräch am Tag der Psychosomatik, wenn die Datei keine getrennten Uhrzeiten zeigt', () => {
    expect(regeln([schein(am(T1, '03004', '03230', '35110'))])).toEqual(['GESPRAECH_NEBEN_PSYCHOSOMATIK'])
    expect(regeln([schein(um(T1, '0900', '03004', '03230', '35100'))])).toEqual(['GESPRAECH_NEBEN_PSYCHOSOMATIK'])
    // Nur eine der beiden Ziffern mit Uhrzeit: kein Beleg für zwei Kontakte.
    expect(regeln([schein([...um(T1, '0900', '03004', '03230'), ...am(T1, '35100')])])).toEqual(['GESPRAECH_NEBEN_PSYCHOSOMATIK'])
  })

  it('schweigt bei getrennten Kontakten mit verschiedenen Uhrzeiten und an verschiedenen Tagen', () => {
    expect(regeln([schein([...um(T1, '0900', '03004', '03230'), ...um(T1, '1600', '35100')])])).toEqual([])
    expect(regeln([schein([...am(T1, '03004', '03230'), ...am(T2, '35110')])])).toEqual([])
  })
})

describe('03230 im Notfall', () => {
  it('meldet das Gespräch am Tag einer Notfallpauschale — auch zu anderer Uhrzeit', () => {
    const h = hinweise([schein([...um(T1, '0900', '03004', '03230'), ...um(T1, '2100', '01214')])])
    expect(h.filter((x) => x.regel.startsWith('GESPRAECH_')).map((x) => x.regel)).toEqual(['GESPRAECH_IM_NOTFALL'])
    expect(h.find((x) => x.regel === 'GESPRAECH_IM_NOTFALL')).toMatchObject({ gop: '03230', punkte: 128, angaben: { anzahl: 1, tage: 1 } })
    expect(regeln([schein([...am(T1, '03004', '03230'), ...am(T2, '01210')])])).not.toContain('GESPRAECH_IM_NOTFALL')
  })

  it('sperrt die Auswahl in der Zifferneingabe', () => {
    expect(pruefeAuswahl([{ gop: '03230', anzahl: 1 }, { gop: '01216', anzahl: 1 }], T1).sperren.map((e) => e.text).join(' ')).toContain('Notfall')
  })
})

describe('03230: Ausschlüsse aus dem Wortlaut', () => {
  it('Palliativ- und Kooperationsziffern nur in derselben Sitzung — mit getrennten Uhrzeiten schweigt die Tabelle', () => {
    expect(regeln([schein(am(T1, '03004', '03230', '37302'))])).toEqual(['EBM_AUSSCHLUSS_SITZUNG'])
    expect(regeln([schein(am(T1, '03004', '03230', '03372', '01410'))])).toEqual(['EBM_AUSSCHLUSS_SITZUNG'])
    expect(regeln([schein([...um(T1, '0900', '03004', '03230'), ...um(T1, '1500', '01410', '03372')])])).toEqual([])
    expect(regeln([schein([...am(T1, '03004', '03230'), ...am(T2, '37302')])])).toEqual([])
  })

  it('Psychotherapie der Abschnitte 35.2.1 und 35.2.2 nur in derselben Sitzung', () => {
    expect(regeln([schein(am(T1, '03004', '03230', '35401'))])).toEqual(['EBM_AUSSCHLUSS_SITZUNG'])
  })

  it('die Schmerztherapie 30700 im ganzen Behandlungsfall', () => {
    const h = hinweise([schein([...am(T1, '03004', '03230'), ...am(T2, '30700')])]).filter((x) => x.regel === 'EBM_AUSSCHLUSS')
    expect(h).toHaveLength(1)
    expect(h[0].gop).toBe('03230')
  })
})

describe('Gesprächsbudget nach Präambel 3.1 Nr. 9 und 10', () => {
  const praxis = (scheine: Testschein[]) => alle(scheine).filter((h) => h.patientennummer === '' && h.regel === 'GESPRAECH_BUDGET')

  it('zählt Fälle ohne persönlichen Kontakt mit, nicht aber reine Labor- und Kostenfälle', () => {
    const h = praxis([
      schein(am(T1, '03004', '03230', '03230')),
      // Nur Wiederholungsrezept: ein Behandlungsfall nach § 21 BMV-Ä.
      schein(am(T1, '01430'), { patientennummer: '2' }),
      // Nur Labor bzw. nur Kostenpauschale: zählt nicht.
      schein(am(T1, '32025'), { patientennummer: '3' }),
      schein(am(T1, '40110'), { patientennummer: '4' }),
    ])
    expect(h).toHaveLength(1)
    // Zwei Fälle → 128 Punkte Budget, zwei Gespräche → 256 Punkte.
    expect(h[0]).toMatchObject({ gop: '03230', punkte: 128, angaben: { anzahl: 2, faelle: 2, grenze: 1 } })
  })

  it('zählt einen Kassenwechsel als zwei Behandlungsfälle', () => {
    const h = praxis([
      schein(am(T1, '03004', '03230'), { kostentraeger: '101575519' }),
      schein(am(T2, '03004'), { kostentraeger: '104212505' }),
    ])
    // Zwei Behandlungsfälle → 128 Punkte: Das eine Gespräch passt hinein.
    expect(h).toEqual([])
  })
})

describe('Eintragstag der Vorschläge', () => {
  const KHK: [string, string][] = [['I25.19', 'G']]
  const VOR: Record<string, string> = { '2026-1': '2026-02-02', '2026-2': '2026-05-04', '2026-3': '2026-08-03' }
  const vorher = (gops: string[]) => Object.entries(VOR).map(([q, tag]) => schein(am(tag, ...gops), { quartal: q, diagnosen: KHK, dauerdiagnosen: KHK }))
  const mitVorgeschichte = (jetzt: Testschein, gops = ['03004', '03220']) =>
    pruefe(baueBestand(Object.keys(VOR).concat('2026-4').map((q) => leseKvdt(baueTestdatei([...vorher(gops), jetzt].filter((s) => s.quartal === q))))), ['2026-4']).filter((h) => h.patientennummer === '1')

  it('03221 am Tag des zweiten persönlichen Kontakts — nicht am letzten Kontakt, nicht vor der 03220', () => {
    const T3 = '2026-12-07'
    const h = mitVorgeschichte(schein([...am(T1, '03004', '03220'), ...am(T2, '03230'), ...am(T3, '02300')], { diagnosen: KHK, dauerdiagnosen: KHK }))
    expect(h.find((x) => x.regel === 'INTENSIV_FEHLT')).toMatchObject({ tage: [T2], tagbezug: 'eintragen' })
    // Steht die 03220 erst am dritten Kontakt, gehört die 03221 dorthin.
    const spaet = mitVorgeschichte(schein([...am(T1, '03004'), ...am(T2, '03230'), ...am(T3, '03220')], { diagnosen: KHK, dauerdiagnosen: KHK }))
    expect(spaet.find((x) => x.regel === 'INTENSIV_FEHLT')).toMatchObject({ tage: [T3], tagbezug: 'eintragen' })
  })

  it('03220 am ersten persönlichen Kontakt ab der Versichertenpauschale — Rezept- und Videotage zählen nicht', () => {
    const h = mitVorgeschichte(schein([...am('2026-10-01', '01430'), ...am(T1, '03004'), ...am(T2, '03230')], { diagnosen: KHK, dauerdiagnosen: KHK }))
    expect(h.find((x) => x.regel === 'CHRONIKER_FEHLT')).toMatchObject({ tage: [T1], tagbezug: 'eintragen' })
  })

  it('Zuschläge zur Gesundheitsuntersuchung an deren Tag; Vorsorge ohne festen Tag bleibt offen', () => {
    const h = hinweise([schein([...am(T1, '03004'), ...am(T2, '01732')], { geburtsdatum: '1960-05-05' })])
    expect(h.find((x) => x.regel === 'VORSORGE_HEPATITIS')).toMatchObject({ gop: '01734', tage: [T2], tagbezug: 'eintragen' })
    for (const x of h) expect(x.tagbezug, x.regel).not.toBe('kontakt')
  })

  it('Laborkennnummer am einzigen Labortag, bei mehreren offen unter den Labortagen', () => {
    const diabetes: [string, string][] = [['E11.90', 'G']]
    const einer = hinweise([schein([...am(T1, '03004'), ...am(T2, '32025')], { diagnosen: diabetes })])
    expect(einer.find((x) => x.regel === 'LABOR_KENNNUMMER_DIABETES')).toMatchObject({ tage: [T2], tagbezug: 'eintragen' })
    const zwei = hinweise([schein([...am(T1, '03004', '32025'), ...am(T2, '32025')], { diagnosen: diabetes })])
    expect(zwei.find((x) => x.regel === 'LABOR_KENNNUMMER_DIABETES')).toMatchObject({ tage: [T1, T2], tagbezug: 'offen' })
  })
})
