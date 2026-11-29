import { describe, expect, it } from 'vitest'
import { hinweistext } from './konfiguration'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { regel } from './regeln'
import { baueTestdatei, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/** Stufe 7: Krebsfrüherkennung beim Mann (01731) — ab 45 Jahren, einmal im Kalenderjahr. Alle Scheine sind erfunden. */

const TAG: Record<string, string> = { '2025-4': '2025-12-01', '2026-1': '2026-02-02', '2026-2': '2026-05-04', '2026-3': '2026-08-03', '2026-4': '2026-11-02' }

function schein(quartal: string, gops: string[], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: quartal as never, geburtsdatum: '1970-05-05', geschlecht: 'M', leistungen: gops.map((gop) => ({ datum: TAG[quartal], gop })), diagnosen: [['J06.9', 'G']], ...mehr }
}
/** Prüft das Quartal; `geladen` sind die Quartale, zu denen es eine Datei gibt. */
function krebs(scheine: Testschein[], pruefquartal = '2026-4', geladen = Object.keys(TAG)): Hinweis[] {
  // Eine zweite Person sorgt dafür, dass ein Quartal als geladen gilt — und dass die Praxis die 01731 überhaupt abrechnet.
  const dateien = geladen.map((q) => leseKvdt(baueTestdatei([...scheine.filter((s) => s.quartal === q), schein(q, ['03004', '01731'], { patientennummer: '99', geburtsdatum: '1950-01-01' })])))
  return pruefe(baueBestand(dateien), [pruefquartal as never]).filter((h) => h.patientennummer === '1' && h.regel.startsWith('KREBSVORSORGE'))
}
const namen = (h: Hinweis[]) => h.map((x) => x.regel).sort()

describe('Krebsfrüherkennung beim Mann (01731)', () => {
  it('schweigt beim Mann ab 45 mit einer Untersuchung im Kalenderjahr', () => {
    expect(krebs([schein('2026-4', ['03004', '01731'])])).toEqual([])
    // Dezember und das folgende Jahr: zwei Kalenderjahre, beides zulässig.
    expect(krebs([schein('2025-4', ['03004', '01731']), schein('2026-1', ['03004', '01731'])], '2026-1')).toEqual([])
  })

  it('meldet die 01731 unter 45 Jahren und bei einer Frau', () => {
    const jung = krebs([schein('2026-4', ['03003', '01731'], { geburtsdatum: '1982-12-01' })])
    expect(namen(jung)).toEqual(['KREBSVORSORGE_MANN_VORAUSSETZUNG'])
    expect(jung[0].angaben).toEqual({ grenze: 45 })
    expect(hinweistext(jung[0].regel, jung[0].gop, jung[0].angaben)).toContain('ab 45 Jahren')
    // Maßgeblich ist der Tag der Leistung: am 45. Geburtstag ist sie berechnungsfähig.
    expect(krebs([schein('2026-4', ['03003', '01731'], { geburtsdatum: '1981-11-02' })])).toEqual([])
    const frau = krebs([schein('2026-4', ['03004', '01731'], { geschlecht: 'W' })])
    expect(namen(frau)).toEqual(['KREBSVORSORGE_MANN_VORAUSSETZUNG'])
    expect(hinweistext(frau[0].regel, frau[0].gop, frau[0].angaben)).toContain('weiblich')
    // Divers oder unbestimmt wird nicht gemeldet.
    expect(krebs([schein('2026-4', ['03004', '01731'], { geschlecht: 'D' })])).toEqual([])
  })

  it('meldet die zweite 01731 im Kalenderjahr', () => {
    const doppelt = krebs([schein('2026-4', ['03004', '01731', '01731'])])
    expect(namen(doppelt)).toEqual(['KREBSVORSORGE_MANN_INTERVALL'])
    expect(doppelt[0].angaben).toEqual({ anzahl: 2 })
    const frueher = krebs([schein('2026-1', ['03004', '01731']), schein('2026-4', ['03004', '01731'])])
    expect(namen(frueher)).toEqual(['KREBSVORSORGE_MANN_INTERVALL'])
    expect(frueher[0].angaben).toEqual({ bezug: '2026-1' })
    expect(regel('KREBSVORSORGE_MANN_INTERVALL')?.kategorie).toBe('ENTFERNEN')
    // Das Vorjahr zählt nicht.
    expect(krebs([schein('2025-4', ['03004', '01731']), schein('2026-4', ['03004', '01731'])])).toEqual([])
  })

  it('schlägt die 01731 vor, wenn sie im Kalenderjahr fehlt', () => {
    const offen = krebs([schein('2026-4', ['03004'])])
    expect(namen(offen)).toEqual(['KREBSVORSORGE_MANN_MOEGLICH'])
    expect(offen[0]).toMatchObject({ gop: '01731', angaben: { quartale: 4 } })
    expect(regel('KREBSVORSORGE_MANN_MOEGLICH')?.kategorie).toBe('POTENZIAL')
    // Im ersten Quartal genügt dieses eine.
    expect(namen(krebs([schein('2026-1', ['03004'])], '2026-1', ['2026-1']))).toEqual(['KREBSVORSORGE_MANN_MOEGLICH'])
  })

  it('schlägt nichts vor bei Frauen, unter 45, nach einer Untersuchung im Jahr oder wenn Quartale fehlen', () => {
    expect(krebs([schein('2026-4', ['03004'], { geschlecht: 'W' })])).toEqual([])
    expect(krebs([schein('2026-4', ['03003'], { geburtsdatum: '1990-01-01' })])).toEqual([])
    expect(krebs([schein('2026-2', ['03004', '01731']), schein('2026-4', ['03004'])])).toEqual([])
    // Das zweite Quartal ist nicht geladen: Dort könnte die Untersuchung stehen.
    expect(krebs([schein('2026-4', ['03004'])], '2026-4', ['2026-1', '2026-3', '2026-4'])).toEqual([])
    // Ohne Kontakt im Quartal (nur Labor) kein Vorschlag.
    expect(krebs([schein('2026-4', ['32030'])])).toEqual([])
  })

  it('schlägt nichts vor, wenn die Praxis die 01731 gar nicht abrechnet', () => {
    const datei = leseKvdt(baueTestdatei([schein('2026-1', ['03004'])]))
    expect(pruefe(baueBestand([datei]), ['2026-1' as never]).filter((h) => h.regel.startsWith('KREBSVORSORGE'))).toEqual([])
  })
})
