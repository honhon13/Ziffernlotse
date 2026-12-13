import { describe, expect, it } from 'vitest'
import { MAX_SYSTEM, MAX_VERLAUF, anlasstext, baueAnfrage, preistext, systemanweisung, vorgeschlageneInAntwort, type Lotsenkontext } from './lotse'

const kontext = (anders: Partial<Lotsenkontext> = {}): Lotsenkontext => ({
  tag: '2026-11-12',
  region: 'kvwl',
  patient: { alter: 81, geschlecht: 'W', diagnosen: [{ icd: 'E11.9', sicherheit: 'G', dauer: true }, { icd: 'I10.90', sicherheit: 'G', dauer: false }], heute: ['03000'] },
  auswahl: [],
  vorschlaege: [
    { gop: '03220', titel: 'Pauschalen · Chronikerpauschale fehlt', text: '4-3-2-Regel erfüllt, gesicherte Diagnose vorhanden — die 03220 fehlt in diesem Quartal.', fundstelle: 'EBM 3.2.2, GOP 03220', unsicher: false },
    { gop: '89111', titel: 'Impfung · Grippeimpfung möglich', text: 'Ab 60 Jahren und in dieser Saison ohne Grippeimpfung.', fundstelle: 'Schutzimpfungs-Richtlinie', unsicher: false },
  ],
  pruefzeit: { arzt: 'Anna Erfunden', tag: '6 Std. 23 Min.', quartal: '373 Std. 13 Min.', grenze: '780 Std.', hochrechnung: '473 Std. 42 Min.', tageUeber12: 2 },
  ...anders,
})

describe('KI-Lotse: was das Modell zu lesen bekommt', () => {
  it('gibt die Vorschläge der Regelprüfung mit Begründung, Fundstelle und Preis mit', () => {
    const s = systemanweisung(kontext())
    expect(s).toContain('Vorschläge der Regelprüfung')
    expect(s).toContain('**03220** Pauschalen · Chronikerpauschale fehlt: 4-3-2-Regel erfüllt')
    expect(s).toContain('[EBM 3.2.2, GOP 03220 · ')
    expect(s).toMatch(/03220[^\n]*€ laut EBM/)
    expect(s).toContain('Erfinde keine Ziffern')
    expect(s).toContain('erbracht und in der Akte dokumentiert')
  })

  it('beschreibt den Patienten ohne Namen, Nummer oder Geburtsdatum', () => {
    const s = systemanweisung(kontext())
    expect(s).toContain('Patient: 81 Jahre, weiblich')
    expect(s).toContain('E11.9 (gesichert, Dauerdiagnose)')
    expect(s).toContain('Heute schon abgerechnet: 03000')
    expect(s).toContain('Behandlungstag: 12.11.2026')
    expect(s).not.toMatch(/19\d\d-\d\d-\d\d/)
  })

  it('legt den Wortlaut der Ziffern aus dem hinterlegten EBM bei', () => {
    const s = systemanweisung(kontext(), ['03230'])
    expect(s).toContain('EBM-Auszüge:')
    expect(s).toMatch(/\[EBM \d\/\d{4}, GOP 03230, Seite \d+[^\]]*\]\n03230: /)
    expect(s).toMatch(/\n03220: /)
  })

  it('nimmt die Prüfzeiten und die Hochrechnung auf', () => {
    expect(systemanweisung(kontext())).toContain('hochgerechnet auf das Quartalsende 473 Std. 42 Min.')
  })

  it('kommt auch ohne Patient aus', () => {
    const s = systemanweisung(kontext({ patient: null, vorschlaege: [] }))
    expect(s).toContain('Patient: keiner gewählt')
    expect(s).not.toContain('Vorschläge der Regelprüfung:')
  })

  it('bleibt in der Länge begrenzt', () => {
    const viele = Array.from({ length: 30 }, (_, i) => ({ gop: String(3000 + i).padStart(5, '0'), titel: 'x'.repeat(200), text: 'y'.repeat(600), fundstelle: 'z', unsicher: false }))
    expect(systemanweisung(kontext({ vorschlaege: viele })).length).toBeLessThanOrEqual(MAX_SYSTEM)
  })
})

describe('KI-Lotse: Anfrage und Antwort', () => {
  it('fragt beim Erklären nach genau dem Vorschlag', () => {
    const k = kontext()
    const frage = anlasstext({ art: 'erklaeren', gop: '03220' }, k)
    expect(frage).toBe('Erkläre den Vorschlag 03220 (Chronikerpauschale fehlt): Warum kommt er heute bei diesem Patienten in Frage, und was muss dafür erbracht und dokumentiert sein?')
    const a = baueAnfrage(k, [{ rolle: 'nutzer', text: frage }], { art: 'erklaeren', gop: '03220' })
    expect(a.nachrichten).toEqual([{ rolle: 'nutzer', text: frage }])
    expect(a.system.indexOf('\n03220: ')).toBeGreaterThan(0)
  })

  it('sucht zu einer freien Frage passende Ziffern im EBM', () => {
    const a = baueAnfrage(kontext({ vorschlaege: [] }), [{ rolle: 'nutzer', text: 'Was rechne ich bei einem Hausbesuch ab?' }], { art: 'frage', text: 'Was rechne ich bei einem Hausbesuch ab?' })
    expect(a.system).toMatch(/\n01410: /)
  })

  it('kürzt das Gespräch und beginnt immer mit einer Frage', () => {
    const verlauf = Array.from({ length: 13 }, (_, i) => ({ rolle: (i % 2 === 0 ? 'nutzer' : 'assistent') as 'nutzer' | 'assistent', text: `Beitrag ${i}` }))
    const a = baueAnfrage(kontext(), verlauf, { art: 'frage', text: 'Beitrag 12' })
    expect(a.nachrichten.length).toBeLessThanOrEqual(MAX_VERLAUF)
    expect(a.nachrichten[0].rolle).toBe('nutzer')
    expect(a.nachrichten.at(-1)).toEqual({ rolle: 'nutzer', text: 'Beitrag 12' })
  })

  it('bietet nur Ziffern zum Übernehmen an, die die Regelprüfung vorgeschlagen hat', () => {
    expect(vorgeschlageneInAntwort('Die **03220** passt, die **03230** nicht, und **89111** auch.', kontext())).toEqual(['03220', '89111'])
  })

  it('nennt den Preis laut EBM', () => {
    expect(preistext('03230')).toMatch(/^\d+,\d\d € laut EBM$/)
    expect(preistext('99999')).toBeNull()
  })
})
