import { describe, expect, it } from 'vitest'
import { leseKvdt } from './kvdt'
import { baueBestand, fehlendeVorquartale, juengstesQuartal, pruefe } from './pruefung'
import { baueTestdatei, type Testschein } from './testhilfe'

/** Das Programm prüft immer das jüngste geladene Quartal; die älteren sind Vorgeschichte. Alle Scheine sind erfunden. */

const schein = (quartal: string, datum: string, gops: string[]): Testschein => ({
  patientennummer: '1',
  quartal: quartal as never,
  geburtsdatum: '1990-05-05',
  leistungen: gops.map((gop) => ({ datum, gop })),
  diagnosen: [['J06.9', 'G']],
})

describe('Prüfquartal des Programms', () => {
  it('ist das jüngste geladene Quartal', () => {
    expect(juengstesQuartal(['2026-2', '2026-4', '2025-4', '2026-3'])).toBe('2026-4')
    expect(juengstesQuartal(['2025-4', '2026-1'])).toBe('2026-1')
    expect(juengstesQuartal([])).toBeNull()
  })

  it('nennt die fehlenden der drei Vorquartale', () => {
    const geladen = new Set(['2026-4', '2026-2'])
    expect(fehlendeVorquartale({ istGeladen: (q) => geladen.has(q) }, '2026-4')).toEqual(['2026-1', '2026-3'])
    expect(fehlendeVorquartale({ istGeladen: () => true }, '2026-1')).toEqual([])
    expect(fehlendeVorquartale({ istGeladen: () => false }, '2026-1')).toEqual(['2025-2', '2025-3', '2025-4'])
  })

  it('schlägt zu den Vorquartalen nichts vor — nutzt sie aber als Vorgeschichte', () => {
    // Im dritten Quartal steht ein klarer Fehler (zwei Versichertenpauschalen) und eine Gesundheitsuntersuchung.
    const bestand = baueBestand([
      leseKvdt(baueTestdatei([schein('2026-3', '2026-08-03', ['03003', '03003', '01732'])])),
      leseKvdt(baueTestdatei([schein('2026-4', '2026-11-02', ['03003', '01732'])])),
    ])
    const quartal = juengstesQuartal(bestand.quartale)!
    const hinweise = pruefe(bestand, [quartal])
    expect(hinweise.length).toBeGreaterThan(0)
    // Kein einziger Vorschlag gehört zum dritten Quartal — auch nicht der doppelte Schein dort.
    expect(new Set(hinweise.map((h) => h.quartal))).toEqual(new Set(['2026-4']))
    expect(hinweise.some((h) => h.regel === 'VP_MEHRFACH')).toBe(false)
    // Die Vorgeschichte wirkt: Die 01732 stand schon im Vorquartal.
    expect(hinweise.find((h) => h.regel === 'VORSORGE_INTERVALL')).toMatchObject({ gop: '01732', quartal: '2026-4', angaben: { bezug: '2026-3' } })
    // Und jeder Tag an einem Vorschlag liegt im geprüften Quartal.
    for (const h of hinweise) for (const tag of h.tage ?? []) expect(tag >= '2026-10-01' && tag <= '2026-12-31', `${h.regel} ${tag}`).toBe(true)
  })
})
