import { describe, expect, it } from 'vitest'
import { STANDARDPROFIL } from '../produkt/regionen'
import type { Person } from './auswahlpruefung'
import { VORSCHLAGSREGELN, vorschlaegeFuerPatient } from './patientenvorschlag'
import { REGELN, type Bestand } from './regeln'
import { hinweistext } from './konfiguration'
import type { Fall, Quartal } from './typen'

/** Vorschläge in der Zifferneingabe: dieselben Regeln wie die Prüfung, für eine Person beim Kontakt. Alle Daten erfunden. */

const fall = (quartal: Quartal, leistungen: [string, string][], mehr: Partial<Fall> = {}): Fall => ({
  patientennummer: '7',
  quartal,
  geburtsdatum: '1950-03-01',
  geschlecht: 'W',
  kostentraeger: ['1'],
  scheine: 1,
  leistungen: leistungen.map(([datum, gop]) => ({ datum, gop, anzahl: 1 })),
  diagnosen: [{ icd: 'J06.9', sicherheit: 'G', dauerdiagnose: false }],
  ...mehr,
})

/** Das aktive Paket: Fälle je Quartal; jedes genannte Quartal gilt als geladen. */
function paket(quartale: Quartal[], faelle: Fall[]): Bestand {
  return {
    fall: (nr, q) => faelle.find((f) => f.patientennummer === nr && f.quartal === q),
    istGeladen: (q) => quartale.includes(q),
    faelleIm: (q) => faelle.filter((f) => f.quartal === q),
  }
}
const person = (b: Bestand, nr = '7'): Person => ({ bezeichnung: 'Muster, Erika', fall: (q) => b.fall(nr, q) })
const vier = ['2026-1', '2026-2', '2026-3', '2026-4'] as Quartal[]
const vorschlaege = (b: Bestand, tag: string, ...gops: string[]) => vorschlaegeFuerPatient('7', person(b), b, gops.map((gop) => ({ gop, anzahl: 1 })), tag)
const ziffern = (b: Bestand, tag: string, ...gops: string[]) => vorschlaege(b, tag, ...gops).vorschlaege.map((v) => v.gop).sort()

describe('Vorschläge aus der Vorgeschichte', () => {
  it('jede Vorschlagsregel gibt es im Regelwerk, und sie schlägt etwas vor statt zu korrigieren', () => {
    for (const id of Object.keys(VORSCHLAGSREGELN)) {
      const r = REGELN.find((x) => x.id === id)
      expect(r, id).toBeDefined()
      expect(['POTENZIAL', 'NACHTRAGEN'], id).toContain(r!.kategorie)
      expect(r!.pruefe, id).toBeDefined()
    }
  })

  it('Grippe- und Standardimpfungen ab 60, wenn sie in den geladenen Quartalen fehlen', () => {
    const b = paket(vier, [fall('2026-4', [['2026-10-05', '03004']])])
    const v = vorschlaege(b, '2026-11-20', '03004').vorschlaege
    expect(v.map((x) => x.gop)).toEqual(expect.arrayContaining(['89111', '89119']))
    expect(v.find((x) => x.gop === '89111')!.gruppe).toBe('impfung')
    expect(v.find((x) => x.gop === '89111')!.text).toContain('ohne Grippeimpfung')

    // Steht die Grippeimpfung schon im Quartal, kommt sie nicht wieder.
    const geimpft = paket(vier, [fall('2026-4', [['2026-10-05', '03004'], ['2026-10-05', '89111']])])
    expect(ziffern(geimpft, '2026-11-20', '03004')).not.toContain('89111')
    // In der Auswahl schon drin: kein Vorschlag.
    expect(ziffern(b, '2026-11-20', '03004', '89111')).not.toContain('89111')
  })

  it('Herpes zoster wird mit dem Buchstaben der ersten Dosis vorgeschlagen, die offene Serie mit der letzten', () => {
    const b = paket(vier, [fall('2026-4', [['2026-10-05', '03004'], ['2026-10-05', '89111'], ['2026-10-05', '89119']])])
    expect(ziffern(b, '2026-11-20')).toContain('89128A')

    // Erste Dosis im Vorquartal, die zweite fehlt noch.
    const serie = paket(vier, [
      fall('2026-3', [['2026-08-03', '03004'], ['2026-08-03', '89128A']]),
      fall('2026-4', [['2026-10-05', '03004'], ['2026-10-05', '89111'], ['2026-10-05', '89119']]),
    ])
    const v = vorschlaege(serie, '2026-11-20').vorschlaege
    expect(v.map((x) => x.gop)).toContain('89128B')
    expect(v.find((x) => x.gop === '89128B')!.text).toContain('in 3/2026')
    expect(v.map((x) => x.gop)).not.toContain('89128A')
  })

  it('Gesundheitsuntersuchung: mit vier geladenen Quartalen als Hinweis, der sagt, ab wann geprüft ist', () => {
    const b = paket(vier, [fall('2026-4', [['2026-10-05', '03004'], ['2026-10-05', '89111']]), fall('2026-1', [['2026-02-02', '01732'], ['2026-02-02', '03004']], { patientennummer: '8' })])
    const gu = vorschlaege(b, '2026-11-20', '03004').vorschlaege.find((x) => x.gop === '01732')
    expect(gu).toMatchObject({ gruppe: 'vorsorge', regel: 'VORSORGE_GESUNDHEITSUNTERSUCHUNG' })
    expect(gu!.text).toContain('ab 1/2026')
    expect(gu!.text).toContain('alle drei Jahre')

    // Hatte sie die GU im Vorjahr-Quartal, kommt kein Vorschlag.
    const gehabt = paket(vier, [fall('2026-4', [['2026-10-05', '03004']]), fall('2026-2', [['2026-05-04', '03004'], ['2026-05-04', '01732']])])
    expect(ziffern(gehabt, '2026-11-20', '03004')).not.toContain('01732')

    // Zu kurze Vorgeschichte: kein Vorschlag.
    const kurz = paket(['2026-3', '2026-4'], [fall('2026-4', [['2026-10-05', '03004']]), fall('2026-3', [['2026-08-03', '01732']], { patientennummer: '8' })])
    expect(ziffern(kurz, '2026-11-20', '03004')).not.toContain('01732')
  })

  it('mit der GU in der Auswahl: Zuschläge kommen dazu, Unzulässiges nicht', () => {
    const b = paket(vier, [
      fall('2026-4', [['2026-10-05', '03004']]),
      // Die Praxis rechnet Hautkrebs-Screening und GU-Labor selbst ab.
      fall('2026-4', [['2026-10-07', '01746'], ['2026-10-07', '32880'], ['2026-10-07', '32881'], ['2026-10-07', '32882']], { patientennummer: '8' }),
    ])
    const z = ziffern(b, '2026-11-20', '03004', '01732')
    expect(z).toEqual(expect.arrayContaining(['01734', '01746', '32880', '32881', '32882']))
    // 01745 ist neben der 01732 nicht berechnungsfähig.
    expect(z).not.toContain('01745')
    expect(z).not.toContain('01732')
  })

  it('erster Kontakt im neuen Quartal: Alter und Dauerdiagnosen aus dem Vorquartal', () => {
    const b = paket(['2026-1', '2026-2', '2026-3'], [
      fall('2026-3', [['2026-08-03', '03003'], ['2026-08-03', '89111']], { geburtsdatum: '1980-06-01', diagnosen: [{ icd: 'E11.90', sicherheit: 'G', dauerdiagnose: true }] }),
    ])
    const ohneEigene: Person = { bezeichnung: 'x', fall: (q) => b.fall('7', q) }
    const v = vorschlaegeFuerPatient('7', ohneEigene, b, [], '2026-10-12')
    expect(v.ohneDaten).toBe(false)
    // 46 Jahre mit Diabetes: Grippeimpfung als Indikationsimpfung.
    expect(v.vorschlaege.map((x) => x.gop)).toContain('89112')
    expect(v.seit).toBe('2026-1')
  })

  it('ohne Geburtsdatum (neuer Patient) keine Vorschläge', () => {
    const leer = paket(vier, [])
    const v = vorschlaegeFuerPatient('neu-1', { bezeichnung: 'Neuer Patient 1', fall: () => undefined }, leer, [{ gop: '03000', anzahl: 1 }], '2026-11-20')
    expect(v).toEqual({ vorschlaege: [], ohneDaten: true, seit: null })
  })

  it('ohne Paket urteilen nur die Regeln, die keine Vorgeschichte brauchen', () => {
    const nurEigene: Person = { bezeichnung: 'x', fall: (q) => (q === '2026-4' ? fall('2026-4', [['2026-10-05', '03004']]) : undefined) }
    const v = vorschlaegeFuerPatient('7', nurEigene, null, [], '2026-11-20', STANDARDPROFIL)
    expect(v.seit).toBeNull()
    expect(v.vorschlaege.map((x) => x.regel)).not.toContain('VORSORGE_GESUNDHEITSUNTERSUCHUNG')
  })
})

describe('IMPFSERIE_OFFEN über Quartalsgrenzen', () => {
  it('nennt das Quartal der ersten Dosis', () => {
    expect(hinweistext('IMPFSERIE_OFFEN', '89128', { bezug: '2026-3' })).toBe('Erste Dosis der Impfung 89128 in 3/2026, die abschließende Dosis steht noch aus.')
    expect(hinweistext('IMPFSERIE_OFFEN', '89128', {})).toBe('Erste Dosis der Impfung 89128 im Quartal, die abschließende Dosis steht noch aus.')
  })
})
