import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { AKTUALISIERUNGSDATEIEN, PLATTFORMEN, hindernisVon, istPlattform, kanal, lesePruefsummen, leseProgrammstand } = await import('./programmstand')

describe('Programm „KV-Prüfung": jüngste Veröffentlichung', () => {
  const datei = (id: number, name: string) => ({ id, name, size: 90_000_000 })
  const antwort = [
    { tag_name: 'v9.9.9', published_at: '2026-12-24T10:00:00Z', assets: [datei(1, 'anderes.zip')] },
    { tag_name: 'programm-v1.2611.3', published_at: '2026-11-27T15:00:00Z', assets: [datei(11, PLATTFORMEN.windows.datei), datei(12, PLATTFORMEN.mac.datei)] },
    { tag_name: 'programm-v1.2611.4', published_at: '2026-11-28T09:00:00Z', draft: true, assets: [] },
    { tag_name: 'programm-v1.2611.2', published_at: '2026-11-26T09:00:00Z', assets: [datei(5, PLATTFORMEN.windows.datei)] },
  ]

  it('nimmt die jüngste veröffentlichte Fassung des Programms — keine Entwürfe, keine fremden Marken', () => {
    expect(leseProgrammstand(antwort)).toEqual({
      version: '1.2611.3',
      veroeffentlichtAm: '2026-11-27T15:00:00Z',
      dateien: { windows: { id: 11, bytes: 90_000_000 }, mac: { id: 12, bytes: 90_000_000 } },
      aktualisierung: {},
      // Ältere Veröffentlichungen nennen keinen EBM-Stand.
      ebm: null,
    })
  })

  it('kommt mit fehlenden Dateien und unbrauchbaren Antworten zurecht', () => {
    expect(leseProgrammstand([antwort[3]])?.dateien).toEqual({ windows: { id: 5, bytes: 90_000_000 } })
    expect(leseProgrammstand([antwort[0]])).toBeNull()
    expect(leseProgrammstand({ message: 'Not Found' })).toBeNull()
    expect(leseProgrammstand(null)).toBeNull()
  })

  it('trennt die Kanäle: Prod nie Staging-Bauten, Staging nur Staging-Bauten', () => {
    const beta = { tag_name: 'programm-beta-v1.2612.9', published_at: '2026-12-02T09:00:00Z', prerelease: true, assets: [datei(31, PLATTFORMEN.windows.datei)] }
    const vorab = { tag_name: 'programm-v1.2612.8', published_at: '2026-12-01T09:00:00Z', prerelease: true, assets: [] }
    const liste = [...antwort, beta, vorab]
    expect(leseProgrammstand(liste, 'stabil')?.version).toBe('1.2611.3')
    expect(leseProgrammstand(liste, 'beta')?.version).toBe('1.2612.9')
    expect(leseProgrammstand(antwort, 'beta')).toBeNull()
    expect(kanal({ PROGRAMM_KANAL: 'beta' })).toBe('beta')
    expect(kanal({ PROGRAMM_KANAL: 'irgendwas' })).toBe('stabil')
    expect(kanal({})).toBe('stabil')
  })

  it('kennt genau zwei Plattformen', () => {
    expect(istPlattform('windows')).toBe(true)
    expect(istPlattform('mac')).toBe(true)
    expect(istPlattform('linux')).toBe(false)
    expect(istPlattform('__proto__')).toBe(false)
  })

  it('deutet die Antwort von GitHub: ungültiger Schlüssel, fehlendes Recht, Störung', () => {
    expect(hindernisVon(401)).toBe('SCHLUESSEL_UNGUELTIG')
    expect(hindernisVon(403)).toBe('KEIN_ZUGRIFF')
    expect(hindernisVon(404)).toBe('KEIN_ZUGRIFF')
    expect(hindernisVon(502)).toBe('NICHT_ERREICHBAR')
  })

  it('bietet die Selbstaktualisierung nur an, wenn Datei UND Prüfsumme da sind', () => {
    const summe = 'ab'.repeat(32)
    const mit = {
      tag_name: 'programm-v1.2611.11',
      published_at: '2026-11-28T09:00:00Z',
      body: `Programm zur lokalen Prüfung.\nPrüfsummen: ${JSON.stringify({ [AKTUALISIERUNGSDATEIEN.windows]: summe, [AKTUALISIERUNGSDATEIEN.mac]: 'zu-kurz' })}\n`,
      assets: [datei(21, AKTUALISIERUNGSDATEIEN.windows), datei(22, AKTUALISIERUNGSDATEIEN.mac), datei(23, PLATTFORMEN.mac.datei)],
    }
    const stand = leseProgrammstand([mit])
    expect(stand?.aktualisierung).toEqual({ windows: { id: 21, bytes: 90_000_000, sha256: summe } })
    expect(stand?.dateien.mac).toEqual({ id: 23, bytes: 90_000_000 })
    // Ohne Zeile mit Prüfsummen: kein Angebot — das Programm verweist dann auf die Website.
    expect(leseProgrammstand([{ ...mit, body: 'ohne' }])?.aktualisierung).toEqual({})
  })

  it('liest Prüfsummen nur als 64 Hex-Zeichen', () => {
    expect(lesePruefsummen('x\nPrüfsummen: {"a.exe":"' + 'f'.repeat(64) + '","b.zip":"FF"}')).toEqual({ 'a.exe': 'f'.repeat(64) })
    expect(lesePruefsummen('Prüfsummen: {kaputt')).toEqual({})
    expect(lesePruefsummen(null)).toEqual({})
  })
})

describe('EBM-Fassung einer Veröffentlichung', () => {
  it('liest Stand und Erstellungstag aus dem Text', async () => {
    const { leseEbmfassung } = await import('./programmstand')
    expect(leseEbmfassung('Gebaut aus abc.\n\nEBM-Stand: 4/2026 (erstellt 01.10.2026)\nPrüfsummen: {}')).toEqual({ stand: '4/2026', erstellt: '01.10.2026' })
    // Ältere Veröffentlichungen nennen keinen — dann wird nichts behauptet.
    expect(leseEbmfassung('Gebaut aus abc.\nPrüfsummen: {}')).toBeNull()
    expect(leseEbmfassung('EBM-Stand: 5/2026 (erstellt 01.10.2026)')).toBeNull()
    expect(leseEbmfassung('EBM-Stand: 4/2026 (erstellt <script>)')).toBeNull()
    expect(leseEbmfassung(undefined)).toBeNull()
  })
})
