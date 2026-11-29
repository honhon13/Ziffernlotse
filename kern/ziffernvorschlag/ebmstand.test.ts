import { describe, expect, it } from 'vitest'
import { istNeuer, leseKbvFassung, standAlsZahl } from './ebmstand'
import { EBM_ERSTELLT, EBM_STAND } from './ebmzeiten'

describe('Fassung des EBM bei der KBV', () => {
  const seite = `
    <a href="/documents/praxis/abrechnung/ebm/2026-4-ebm.pdf">EBM: 4. Quartal 2026 (PDF)</a>
    <a href="/documents/praxis/abrechnung/ebm/archiv/2026-3-ebm.pdf">EBM: 3. Quartal 2026 (aktualisiert)</a>
    <a href="https://www.kbv.de/documents/praxis/abrechnung/ebm/archiv/2027-1-ebm.pdf">im Archiv zählt nicht</a>
    <a href="/documents/praxis/abrechnung/ebm/archiv/2013-4-bis-2016-4-ebm.zip">ZIP</a>`

  it('liest die aktuelle Gesamtfassung — nicht das Archiv', () => {
    expect(leseKbvFassung(seite)).toEqual({ stand: '4/2026', pdf: 'https://www.kbv.de/documents/praxis/abrechnung/ebm/2026-4-ebm.pdf' })
    expect(leseKbvFassung('<a href="https://www.kbv.de/documents/praxis/abrechnung/ebm/2027-1-ebm.pdf">x</a>')?.stand).toBe('1/2027')
  })

  it('behauptet nichts, wenn die Seite anders aussieht', () => {
    expect(leseKbvFassung('<html>Wartungsarbeiten</html>')).toBeNull()
    expect(leseKbvFassung('<a href="/documents/praxis/abrechnung/ebm/archiv/2026-3-ebm.pdf">nur Archiv</a>')).toBeNull()
    expect(leseKbvFassung('<a href="https://boese.example/documents/praxis/abrechnung/ebm/2030-1-ebm.pdf">fremd</a>')?.pdf).toMatch(/^https:\/\/www\.kbv\.de\//)
  })

  it('vergleicht Fassungen über den Jahreswechsel', () => {
    expect(istNeuer('4/2026', '1/2026')).toBe(true)
    expect(istNeuer('1/2027', '4/2026')).toBe(true)
    expect(istNeuer('1/2026', '1/2026')).toBe(false)
    expect(istNeuer('3/2025', '1/2026')).toBe(false)
    expect(istNeuer('unlesbar', '1/2026')).toBe(false)
    expect(standAlsZahl('5/2026')).toBeNull()
  })

  it('kennt Stand und Erstellungsdatum der hinterlegten Fassung', () => {
    expect(standAlsZahl(EBM_STAND)).not.toBeNull()
    expect(EBM_ERSTELLT).toMatch(/^\d{2}\.\d{2}\.\d{4}$/)
  })
})
