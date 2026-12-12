import { describe, expect, it } from 'vitest'
import { leseKvdt } from './kvdt'
import { findePersonen, personentext, suchePersonen, trifftPerson } from './personensuche'
import { baueBestand, pruefe } from './pruefung'
import { baueTestdatei, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/** Die Suche findet auch Personen ohne Vorschlag — und sagt, warum sie in der Liste fehlen. Alle Scheine und Namen sind erfunden. */

const schein = (nummer: string, name: string, quartal: string, leistungen: [string, string][]): Testschein => ({
  patientennummer: nummer,
  name,
  vorname: 'Probe',
  quartal: quartal as never,
  geburtsdatum: '1990-05-05',
  leistungen: leistungen.map(([datum, gop]) => ({ datum, gop })),
  diagnosen: [['J06.9', 'G']],
})

const bestand = baueBestand([
  leseKvdt(baueTestdatei([schein('30', 'Altfall', '2026-3', [['2026-08-03', '03003']])])),
  leseKvdt(
    baueTestdatei([
      // Sauber: nichts zu beanstanden.
      schein('10', 'Sauber', '2026-4', [['2026-10-05', '03003']]),
      // Mit Vorschlag: die Versichertenpauschale steht zweimal.
      schein('20', 'Doppelt', '2026-4', [['2026-11-02', '03003'], ['2026-11-02', '03003']]),
    ])
  ),
])
const hinweise = pruefe(bestand, ['2026-4'])
const suche = (text: string, mehr: Partial<{ erledigt: boolean; sichtbar: boolean; von: string; bis: string }> = {}) =>
  suchePersonen({ bestand, pruefquartal: '2026-4', suche: text, hinweise, istErledigt: () => mehr.erledigt ?? false, erledigteSichtbar: mehr.sichtbar ?? false, von: mehr.von ?? '', bis: mehr.bis ?? '' })

describe('Suche nach Personen ohne Zeile in der Liste', () => {
  it('die Probe ist sinnvoll: eine Person hat Vorschläge, eine nicht', () => {
    const mit = new Set(hinweise.map((h: Hinweis) => h.patientennummer))
    expect(mit.has('20')).toBe(true)
    expect(mit.has('10')).toBe(false)
  })

  it('findet eine geprüfte Person ohne Vorschlag — über Namen und über die Nummer', () => {
    expect(suche('saub')).toEqual([{ nummer: '10', name: 'Sauber, Probe', geburtsdatum: '1990-05-05', gleichnamige: 0, grund: 'ohne-vorschlag', quartale: [], verborgen: 0 }])
    expect(suche('10').map((p) => p.nummer)).toEqual(['10'])
  })

  it('nennt Personen, die nur in der Vorgeschichte stehen, mit ihren Quartalen', () => {
    expect(suche('altfall')).toEqual([{ nummer: '30', name: 'Altfall, Probe', geburtsdatum: '1990-05-05', gleichnamige: 0, grund: 'nur-vorgeschichte', quartale: ['2026-3'], verborgen: 0 }])
  })

  it('lässt aus, wer mit einem sichtbaren Vorschlag in der Liste steht', () => {
    expect(suche('doppelt')).toEqual([])
    // Alle drei tragen denselben Vornamen: Nur die zwei ohne Zeile erscheinen, nach Namen sortiert.
    expect(suche('probe').map((p) => p.name)).toEqual(['Altfall, Probe', 'Sauber, Probe'])
  })

  it('erklärt abgehakte und weggefilterte Vorschläge', () => {
    const anzahl = hinweise.filter((h) => h.patientennummer === '20').length
    expect(suche('doppelt', { erledigt: true })).toMatchObject([{ grund: 'alles-erledigt', verborgen: anzahl }])
    // Mit „Erledigte zeigen" steht die Person wieder in der Liste.
    expect(suche('doppelt', { erledigt: true, sichtbar: true })).toEqual([])
    expect(suche('doppelt', { von: '2026-12-01' })).toMatchObject([{ grund: 'ausserhalb-datum', verborgen: anzahl }])
    // Der Datumsfilter geht vor den Haken.
    expect(suche('doppelt', { erledigt: true, von: '2026-12-01' })).toMatchObject([{ grund: 'ausserhalb-datum' }])
    // Personen ohne Vorschlag bleiben vom Datumsfilter unberührt.
    expect(suche('sauber', { von: '2026-12-01' })).toMatchObject([{ grund: 'ohne-vorschlag' }])
  })

  it('sucht erst ab zwei Zeichen und findet nichts, was nicht in der Datei steht', () => {
    expect(suche('')).toEqual([])
    expect(suche('s')).toEqual([])
    expect(suche('gibtesnicht')).toEqual([])
  })
})

describe('Personenwahl der Zifferneingabe', () => {
  it('findet nach Name und Nummer, mit Schein im Quartal zuerst', () => {
    expect(findePersonen(bestand, 'probe', '2026-4').map((p) => [p.nummer, p.imQuartal])).toEqual([
      ['20', true],
      ['10', true],
      ['30', false],
    ])
    expect(findePersonen(bestand, '30', '2026-4')).toEqual([{ nummer: '30', name: 'Altfall, Probe', geburtsdatum: '1990-05-05', gleichnamige: 0, imQuartal: false }])
    expect(findePersonen(bestand, 'a', '2026-4')).toEqual([])
  })
})

describe('Gleichnamige Personen', () => {
  // Zwei erfundene „Anna Gleich" mit verschiedenen Nummern und Geburtsdaten, dazu eine dritte nur in der Vorgeschichte.
  const person = (nummer: string, geburtsdatum: string, quartal: string, datum: string, gop = '03003'): Testschein => ({
    patientennummer: nummer,
    name: 'Gleich',
    vorname: 'Anna',
    quartal: quartal as never,
    geburtsdatum,
    leistungen: [{ datum, gop }],
    diagnosen: [['J06.9', 'G']],
  })
  const gleich = baueBestand([
    leseKvdt(baueTestdatei([person('71', '1985-07-01', '2026-3', '2026-08-03')])),
    leseKvdt(baueTestdatei([person('51', '1960-02-01', '2026-4', '2026-10-05'), person('52', '1985-07-01', '2026-4', '2026-10-06'), person('60', '1990-01-01', '2026-4', '2026-10-07')].map((s, i) => (i === 2 ? { ...s, name: 'Anders' } : s)))),
  ])

  it('liest das Geburtsdatum zum Namen und hält die Personen über die Nummer getrennt', () => {
    expect(gleich.namen.get('51')).toEqual({ name: 'Gleich', vorname: 'Anna', geburtsdatum: '1960-02-01' })
    expect(gleich.namen.get('52')?.geburtsdatum).toBe('1985-07-01')
    expect(gleich.fall('51', '2026-4')?.leistungen.map((l) => l.datum)).toEqual(['2026-10-05'])
    expect(gleich.fall('52', '2026-4')?.leistungen.map((l) => l.datum)).toEqual(['2026-10-06'])
    expect(personentext(gleich.namen.get('51'))).toBe('Gleich, Anna (geb. 01.02.1960)')
  })

  it('zeigt in der Zifferneingabe alle Gleichnamigen einzeln, mit Geburtsdatum, nach Geburtsdatum geordnet', () => {
    const treffer = findePersonen(gleich, 'gleich', '2026-4')
    expect(treffer.map((t) => [t.nummer, t.geburtsdatum, t.gleichnamige, t.imQuartal])).toEqual([
      ['51', '1960-02-01', 2, true],
      ['52', '1985-07-01', 2, true],
      ['71', '1985-07-01', 2, false],
    ])
  })

  it('schneidet Gleichnamige nicht ab, auch wenn die Liste sonst kürzer wäre', () => {
    expect(findePersonen(gleich, 'gleich', '2026-4', 1).map((t) => t.nummer)).toEqual(['51', '52', '71'])
  })

  it('findet über Geburtsdatum und über Name mit Jahr', () => {
    expect(findePersonen(gleich, '01.02.1960', '2026-4').map((t) => t.nummer)).toEqual(['51'])
    expect(findePersonen(gleich, 'Gleich 1985', '2026-4').map((t) => t.nummer)).toEqual(['52', '71'])
    expect(findePersonen(gleich, 'anna 1960', '2026-4').map((t) => t.nummer)).toEqual(['51'])
  })

  it('eine reine Zahl sucht die Nummer, nicht das Geburtsjahr', () => {
    expect(trifftPerson('51', gleich.namen.get('51'), '19')).toBe(false)
    expect(trifftPerson('51', gleich.namen.get('51'), '51')).toBe(true)
    expect(trifftPerson('51', gleich.namen.get('51'), 'Gleich, Anna')).toBe(true)
  })

  it('die Auskunft der Prüfung nennt Geburtsdatum und Zahl der Gleichnamigen', () => {
    const personen = suchePersonen({ bestand: gleich, pruefquartal: '2026-4', suche: 'gleich', hinweise: [], istErledigt: () => false, erledigteSichtbar: false, von: '', bis: '' })
    expect(personen.map((p) => [p.nummer, p.geburtsdatum, p.gleichnamige])).toEqual([
      ['51', '1960-02-01', 2],
      ['52', '1985-07-01', 2],
      ['71', '1985-07-01', 2],
    ])
  })
})
