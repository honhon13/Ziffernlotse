import { describe, expect, it } from 'vitest'
import { leseKvdt } from './kvdt'
import { findePersonen, suchePersonen } from './personensuche'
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
    expect(suche('saub')).toEqual([{ nummer: '10', name: 'Sauber, Probe', grund: 'ohne-vorschlag', quartale: [], verborgen: 0 }])
    expect(suche('10').map((p) => p.nummer)).toEqual(['10'])
  })

  it('nennt Personen, die nur in der Vorgeschichte stehen, mit ihren Quartalen', () => {
    expect(suche('altfall')).toEqual([{ nummer: '30', name: 'Altfall, Probe', grund: 'nur-vorgeschichte', quartale: ['2026-3'], verborgen: 0 }])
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
    expect(findePersonen(bestand, '30', '2026-4')).toEqual([{ nummer: '30', name: 'Altfall, Probe', imQuartal: false }])
    expect(findePersonen(bestand, 'a', '2026-4')).toEqual([])
  })
})
