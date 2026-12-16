import { describe, expect, it } from 'vitest'
import { KATEGORIEN, KATEGORIE_AKZENT, KATEGORIE_KLASSEN, KATEGORIE_UEBERSCHRIFT, hinweistext } from './konfiguration'
import { leseHinweis } from './eingang'
import { dekodiereKvdt, leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { REGELN, regel } from './regeln'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/**
 * Das Format, wie InterARZT es schreibt, und die Regeln, die daraus entstanden
 * sind. Alle Scheine hier sind ERFUNDEN — der Aufbau (UTF-8 ohne BOM, 5098/5099
 * an jeder Leistung, Dauerdiagnosen in 3673/3674, kein Multiplikator 5005) ist
 * der echten Probeabrechnung nachgebildet, kein Inhalt stammt aus ihr.
 */

function schein(leistungen: Testleistung[], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: '2026-4', geburtsdatum: '1980-05-05', leistungen, diagnosen: [['J06.9', 'G']], ...mehr }
}
const am = (datum: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop, charge: gop.startsWith('89') }))
// Breite Vorschläge (Grippe- und Standardimpfungen, DMP Diabetes) träfen fast jeden Musterschein;
// sie haben ihre eigenen Tests (stufe4.test.ts, stufe5.test.ts).
const BREIT = ['IMPFUNG_GRIPPE_MOEGLICH', 'IMPFUNG_STANDARD_AB_60', 'DMP_DIABETES_MOEGLICH']
const ohneGrippe = (h: Hinweis[]) => h.filter((x) => !BREIT.includes(x.regel))
const pruefeScheine = (scheine: Testschein[]): Hinweis[] => ohneGrippe(pruefe(baueBestand([leseKvdt(baueTestdatei(scheine))]), ['2026-4']))
const regelnVon = (h: Hinweis[], nummer = '1') => h.filter((x) => x.patientennummer === nummer).map((x) => x.regel).sort()

describe('Dateiformat von InterARZT', () => {
  it('liest UTF-8 ohne BOM, ISO-8859-15 und UTF-8 mit BOM', () => {
    const text = baueTestdatei([schein(am('2026-10-05', '03003'), { name: 'Müßiggänger', vorname: 'Zoë' })])
    const utf8 = new TextEncoder().encode(text)
    expect(leseKvdt(dekodiereKvdt(utf8)).namen.get('1')).toEqual({ name: 'Müßiggänger', vorname: 'Zoë', geburtsdatum: '1980-05-05' })

    const mitBom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8])
    expect(leseKvdt(dekodiereKvdt(mitBom)).faelle).toHaveLength(1)

    // ISO-8859-15: jedes Zeichen ein Byte (ü = 0xFC), kein gültiges UTF-8.
    const iso = Uint8Array.from([...text.replace('Zoë', 'Zoe')].map((z) => z.charCodeAt(0)))
    expect(leseKvdt(dekodiereKvdt(iso)).namen.get('1')?.name).toBe('Müßiggänger')
  })

  it('zählt jede einzeln geschriebene Leistung und merkt sich Felder 5003 und 5010 nur als Ja/Nein', () => {
    const inhalt = leseKvdt(
      baueTestdatei([
        schein([
          ...am('2026-10-05', '03003', '03230', '03230'),
          { datum: '2026-10-05', gop: '03008', vermittelt: true },
          { datum: '2026-10-05', gop: '89111', charge: true },
        ]),
      ])
    )
    const [fall] = inhalt.faelle
    expect(fall.leistungen.filter((l) => l.gop === '03230')).toHaveLength(2)
    expect(fall.leistungen.find((l) => l.gop === '03008')).toMatchObject({ vermittelt: true })
    expect(fall.leistungen.find((l) => l.gop === '89111')).toMatchObject({ charge: true })
    expect(JSON.stringify(fall)).not.toContain('999999901')
    expect(JSON.stringify(fall)).not.toContain('TEST0001')
  })

  it('liest Dauerdiagnosen aus 3673/3674', () => {
    const [fall] = leseKvdt(baueTestdatei([schein(am('2026-10-05', '03003'), { dauerdiagnosen: [['E11.90', 'G']] })])).faelle
    expect(fall.diagnosen).toContainEqual({ icd: 'E11.90', sicherheit: 'G', dauerdiagnose: true })
  })
})

describe('Regeln aus der InterARZT-Datei', () => {
  it('VP_ALTERSKLASSE: richtet sich nach dem Alter am ersten Leistungstag', () => {
    // Am 5.10. noch 53, am 20.10. 54 Jahre alt: Es gilt die 03003.
    const geburt = { geburtsdatum: '1972-10-20' }
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03003'), geburt)]))).toEqual([])
    const h = pruefeScheine([schein(am('2026-10-05', '03004'), geburt)])
    expect(regelnVon(h)).toEqual(['VP_ALTERSKLASSE'])
    expect(h[0]).toMatchObject({ gop: '03003', angaben: { neben: '03004' } })
    // Zu niedrig abgerechnet: Die Differenz ist Geld.
    const zuNiedrig = pruefeScheine([schein(am('2026-10-05', '03003'), { geburtsdatum: '1940-01-01' })])
    expect(zuNiedrig[0]).toMatchObject({ regel: 'VP_ALTERSKLASSE', gop: '03005', punkte: 86 })
  })

  it('VERMITTLUNG_OHNE_FACHARZT: 03008 braucht Feld 5003', () => {
    const mit = schein([...am('2026-10-05', '03003'), { datum: '2026-10-05', gop: '03008', vermittelt: true }])
    expect(regelnVon(pruefeScheine([mit]))).toEqual([])
    const h = pruefeScheine([schein(am('2026-10-05', '03003', '03008'))])
    expect(regelnVon(h)).toEqual(['VERMITTLUNG_OHNE_FACHARZT'])
    expect(h[0].punkte).toBe(131)
  })

  it('IMPFUNG_OHNE_CHARGE: Impfziffer ohne Feld 5010', () => {
    const ohne = schein([...am('2026-10-05', '03003'), { datum: '2026-10-05', gop: '89105B' }, { datum: '2026-10-05', gop: '89112' }])
    const h = pruefeScheine([ohne])
    expect(regelnVon(h)).toEqual(['IMPFUNG_OHNE_CHARGE'])
    expect(h[0].angaben.anzahl).toBe(2)
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03003', '89112'))]))).toEqual([])
  })

  it('GESPRAECH_NEBEN_PSYCHOSOMATIK: nur am selben Tag', () => {
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03003', '03230', '35100'))]))).toEqual(['GESPRAECH_NEBEN_PSYCHOSOMATIK'])
    expect(regelnVon(pruefeScheine([schein([...am('2026-10-05', '03003', '03230'), ...am('2026-10-19', '35110')])]))).toEqual([])
  })

  it('Geriatrie: Betreuungskomplex möglich, mit nur einem Kontakt, und Assessment möglich', () => {
    const alt = { geburtsdatum: '1945-01-01' }
    expect(regelnVon(pruefeScheine([schein([...am('2026-10-05', '03005', '03360'), ...am('2026-11-02', '03230')], alt)]))).toEqual([
      'GERIATRIE_BETREUUNG_MOEGLICH',
    ])
    // Nur ein Tag: kein Vorschlag — und eine abgerechnete 03362 wird zur Prüfung gemeldet.
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03005', '03360'), alt)]))).toEqual([])
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03005', '03360', '03362'), alt)]))).toEqual(['GERIATRIE_BETREUUNG_EIN_KONTAKT'])

    const syndrom = { ...alt, diagnosen: [['R26.8', 'G']] as [string, string][] }
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03005'), syndrom)]))).toEqual(['GERIATRIE_ASSESSMENT_MOEGLICH'])
    // Verdacht genügt nicht, und unter 70 auch nicht.
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03005'), { ...alt, diagnosen: [['R26.8', 'V']] })]))).toEqual([])
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03004'), { ...syndrom, geburtsdatum: '1960-05-05' })]))).toEqual([])
  })

  it('CHRONIKER_MOEGLICH: nur ohne geladene Vorquartale und nur bei gesicherter Dauerdiagnose', () => {
    const chronisch = { dauerdiagnosen: [['I25.19', 'G']] as [string, string][] }
    const h = pruefeScheine([schein(am('2026-10-05', '03003'), chronisch)])
    expect(regelnVon(h)).toEqual(['CHRONIKER_MOEGLICH'])
    expect(h[0]).toMatchObject({ gop: '03220', punkte: 130 })

    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03003', '03220'), chronisch)]))).toEqual([])
    // Als Behandlungsdiagnose (6001) oder als Verdacht: kein Vorschlag.
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03003'), { diagnosen: [['I25.19', 'G']] })]))).toEqual([])
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03003'), { dauerdiagnosen: [['I25.19', 'V']] })]))).toEqual([])
    // Hypertonie allein gehört zur Versorgungspauschale, nicht hierher.
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03003'), { dauerdiagnosen: [['I10.90', 'G']] })]))).toEqual(['VSP_MOEGLICH'])

    // Mit einem geladenen Vorquartal schweigt die Regel — dann urteilt CHRONIKER_FEHLT.
    const zwei = baueBestand([
      leseKvdt(baueTestdatei([schein(am('2026-07-06', '03003'), { quartal: '2026-3' })])),
      leseKvdt(baueTestdatei([schein(am('2026-10-05', '03003'), chronisch)])),
    ])
    expect(regelnVon(ohneGrippe(pruefe(zwei, ['2026-4'])))).toEqual([])
  })

  it('LABOR_KENNNUMMER_DIABETES: Diabetes mit eigenem Labor ohne Kennnummer', () => {
    const diabetes = { diagnosen: [['E11.90', 'G']] as [string, string][] }
    const h = pruefeScheine([schein(am('2026-10-05', '03003', '32025'), diabetes)])
    expect(regelnVon(h)).toEqual(['LABOR_KENNNUMMER_DIABETES'])
    expect(h[0]).toMatchObject({ gop: '32022', punkte: 0 })
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03003', '32025', '32022'), diabetes)]))).toEqual([])
    expect(regelnVon(pruefeScheine([schein(am('2026-10-05', '03003'), diabetes)]))).toEqual([])
  })

  it('GESPRAECH_FREI: meldet praxisweit den ungenutzten Spielraum — und schweigt bei reger Nutzung', () => {
    // 40 Fälle → Budget 2.560 Punkte → 20 Gespräche; abgerechnet sind 2.
    const scheine = Array.from({ length: 40 }, (_, i) =>
      schein(am('2026-10-05', '03003', ...(i < 2 ? ['03230'] : [])), { patientennummer: String(i + 1) })
    )
    const h = pruefeScheine(scheine).filter((x) => x.regel === 'GESPRAECH_FREI')
    expect(h).toHaveLength(1)
    expect(h[0]).toMatchObject({ patientennummer: '', gop: '03230', punkte: 18 * 128, angaben: { anzahl: 2, faelle: 40, grenze: 20 } })

    const rege = Array.from({ length: 40 }, (_, i) =>
      schein(am('2026-10-05', '03003', ...(i < 12 ? ['03230'] : [])), { patientennummer: String(i + 1) })
    )
    expect(pruefeScheine(rege).filter((x) => x.regel === 'GESPRAECH_FREI')).toEqual([])
  })

  it('zählt regionale Kennziffern nicht als Kontakt — außer dem Kontaktkennzeichen 91215', () => {
    const chroniker = { dauerdiagnosen: [['I25.19', 'G']] as [string, string][] }
    // Zweiter Tag nur mit einer DMP-Dokumentation (KHK): kein Vorschlag für die 03221.
    expect(regelnVon(pruefeScheine([schein([...am('2026-10-05', '03003', '03220'), ...am('2026-11-02', '90282')], chroniker)]))).toEqual([])
    expect(regelnVon(pruefeScheine([schein([...am('2026-10-05', '03003', '03220'), ...am('2026-11-02', '03230')], chroniker)]))).toEqual([
      'INTENSIV_FEHLT',
    ])
    expect(regelnVon(pruefeScheine([schein([...am('2026-10-05', '03003', '03220'), ...am('2026-11-02', '91215')], chroniker)]))).toEqual([
      'INTENSIV_FEHLT',
    ])
  })
})

describe('Darstellung und Eingang', () => {
  it('führt die vier Farben in der Reihenfolge rot, grün, gelb, lila', () => {
    expect(KATEGORIEN).toEqual(['ENTFERNEN', 'NACHTRAGEN', 'PRUEFEN', 'POTENZIAL'])
    expect(KATEGORIE_AKZENT.ENTFERNEN).toContain('red')
    expect(KATEGORIE_AKZENT.NACHTRAGEN).toContain('emerald')
    expect(KATEGORIE_AKZENT.PRUEFEN).toContain('amber')
    expect(KATEGORIE_AKZENT.POTENZIAL).toContain('purple')
    expect(KATEGORIE_KLASSEN.POTENZIAL).toContain('purple')
    expect(KATEGORIE_UEBERSCHRIFT.NACHTRAGEN).toBe('Fehlende Ziffern')
  })

  it('hat zu jeder Regel einen eigenen Satz, und der Server nimmt ihre Hinweise an', () => {
    for (const r of REGELN) {
      expect(hinweistext(r.id, '03220', {}), r.id).not.toBe(r.titel)
      const roh = { regel: r.id, patientennummer: r.pruefe ? 'PS0123456789ABCDEF' : '', quartal: '2026-4', gop: '03220', punkte: 0, angaben: {} }
      expect(leseHinweis(roh)?.regel, r.id).toBe(r.id)
    }
    expect(regel('CHRONIKER_MOEGLICH')?.kategorie).toBe('POTENZIAL')
  })
})
