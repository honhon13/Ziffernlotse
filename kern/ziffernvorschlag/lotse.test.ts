import { describe, expect, it } from 'vitest'
import { MAX_SYSTEM, MAX_VERLAUF, anlasstext, plane, preistext, systemanweisung, unbelegteZiffern, verwerfungsgrund, vorgeschlageneInAntwort, type Lotsenkontext, type Lotsenplan } from './lotse'

const kontext = (anders: Partial<Lotsenkontext> = {}): Lotsenkontext => ({
  tag: '2026-11-12',
  region: 'kvwl',
  patient: { alter: 81, geschlecht: 'W', diagnosen: [{ icd: 'E11.9', sicherheit: 'G', dauer: true }, { icd: 'I10.90', sicherheit: 'G', dauer: false }], heute: ['03000'] },
  auswahl: [],
  vorschlaege: [
    { gop: '03220', titel: 'Pauschalen · Chronikerpauschale fehlt', text: '4-3-2-Regel erfüllt, gesicherte Diagnose vorhanden — die 03220 fehlt in diesem Quartal.', fundstelle: 'EBM 3.2.2, GOP 03220', unsicher: false, eintragstag: '2026-10-05' },
    { gop: '89111', titel: 'Impfung · Grippeimpfung möglich', text: 'Ab 60 Jahren und in dieser Saison ohne Grippeimpfung.', fundstelle: 'Schutzimpfungs-Richtlinie', unsicher: false },
  ],
  vorschlagslage: 'geprueft',
  vorgeschichteSeit: '1/2026',
  pruefzeit: { arzt: 'Anna Erfunden', tag: '6 Std. 23 Min.', quartal: '373 Std. 13 Min.', grenze: '780 Std.', hochrechnung: '473 Std. 42 Min.', tageUeber12: 2 },
  ...anders,
})
const ohnePatient = () => kontext({ patient: null, vorschlaege: [], vorschlagslage: undefined })

/** Eine freie Frage, ohne Gespräch davor. */
const frage = (text: string, k: Lotsenkontext = kontext()): Lotsenplan => plane(k, [{ rolle: 'nutzer', text }], { art: 'frage', text })
const fertig = (p: Lotsenplan) => {
  if (p.art !== 'fertig') throw new Error('Die Antwort sollte ohne Sprachmodell kommen.')
  return p
}
const modell = (p: Lotsenplan) => {
  if (p.art !== 'modell') throw new Error('Die Frage sollte an das Sprachmodell gehen.')
  return p
}
const zeile = (p: Lotsenplan, gop: string, name: string) => p.karten.find((k) => k.gop === gop)?.zeilen.find((z) => z.name === name)?.wert

describe('KI-Lotse: was das Modell zur Lage zu lesen bekommt', () => {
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
    const s = systemanweisung(ohnePatient())
    expect(s).toContain('Patient: keiner gewählt')
    expect(s).not.toContain('Vorschläge der Regelprüfung:')
  })

  it('bleibt in der Länge begrenzt', () => {
    const viele = Array.from({ length: 30 }, (_, i) => ({ gop: String(3000 + i).padStart(5, '0'), titel: 'x'.repeat(200), text: 'y'.repeat(600), fundstelle: 'z', unsicher: false }))
    expect(systemanweisung(kontext({ vorschlaege: viele })).length).toBeLessThanOrEqual(MAX_SYSTEM)
    expect(modell(frage('Was ist die 03370?', kontext({ vorschlaege: viele }))).system.length).toBeLessThanOrEqual(MAX_SYSTEM)
  })

  it('nennt in der Anweisung selbst keine Ziffer als Beispiel — sonst dürfte das Modell sie nennen', () => {
    const p = modell(frage('Wie steht es um die Prüfzeit?', ohnePatient()))
    expect(p.erlaubt).toEqual([])
  })
})

describe('KI-Lotse: Vorschlag erklären und Lage', () => {
  it('fragt beim Erklären nach genau dem Vorschlag', () => {
    const k = kontext()
    const text = anlasstext({ art: 'erklaeren', gop: '03220' }, k)
    expect(text).toBe('Erkläre den Vorschlag 03220 (Chronikerpauschale fehlt): Warum kommt er heute bei diesem Patienten in Frage, und was muss dafür erbracht und dokumentiert sein?')
    const p = modell(plane(k, [{ rolle: 'nutzer', text }], { art: 'erklaeren', gop: '03220' }))
    expect(p.nachrichten).toEqual([{ rolle: 'nutzer', text }])
    expect(p.system.indexOf('\n03220: ')).toBeGreaterThan(0)
    expect(p.erlaubt).toEqual(expect.arrayContaining(['03220', '89111']))
  })

  it('Fragen zur Lage (Vorschläge, Prüfzeit) gehen mit den Angaben der Eingabe an das Modell', () => {
    expect(modell(frage('Welcher Vorschlag ist heute am wichtigsten?')).system).toContain('Vorschläge der Regelprüfung')
    expect(modell(frage('Wie steht es um die Prüfzeit?')).system).toContain('Prüfzeiten Anna Erfunden')
  })

  it('kürzt das Gespräch und beginnt immer mit einer Frage', () => {
    const verlauf = Array.from({ length: 13 }, (_, i) => ({ rolle: (i % 2 === 0 ? 'nutzer' : 'assistent') as 'nutzer' | 'assistent', text: i === 12 ? 'Was ist die 03230?' : `Beitrag ${i}` }))
    const p = modell(plane(kontext(), verlauf, { art: 'frage', text: 'Was ist die 03230?' }))
    expect(p.nachrichten.length).toBeLessThanOrEqual(MAX_VERLAUF)
    expect(p.nachrichten[0].rolle).toBe('nutzer')
    expect(p.nachrichten.at(-1)).toEqual({ rolle: 'nutzer', text: 'Was ist die 03230?' })
  })

  it('bietet nur Ziffern zum Übernehmen an, die die Regelprüfung vorgeschlagen hat', () => {
    expect(vorgeschlageneInAntwort('Die **03220** passt, die **03230** nicht, und **89111** auch.', kontext())).toEqual(['03220', '89111'])
  })

  it('nennt den Preis laut EBM', () => {
    expect(preistext('03230')).toMatch(/^\d+,\d\d € laut EBM$/)
    expect(preistext('99999')).toBeNull()
  })
})

// Die Fragen, die Johannes am 2026-12-27 als Beispiele genannt hat — mit seinen Tippfehlern.
describe('KI-Lotse: freie Fragen zu Ziffern', () => {
  it('„Wie viel Minuten beträgt die Psychosomathische Gesprächsziffer?“ — beide Ziffern mit der Dauer aus dem Wortlaut', () => {
    const p = modell(frage('Wie viel Minuten beträgt die Psychosomathische Gesprächsziffer?', ohnePatient()))
    expect(p.karten.map((k) => k.gop)).toEqual(['35100', '35110'])
    expect(zeile(p, '35100', 'Dauer')).toBe('mindestens 15 Minuten')
    expect(zeile(p, '35110', 'Dauer')).toBe('mindestens 15 Minuten')
    expect(zeile(p, '35110', 'Fundstelle')).toMatch(/^EBM \d\/\d{4}, GOP 35110, Seite \d+$/)
    expect(p.system).toContain('- Dauer: mindestens 15 Minuten')
    expect(p.system).toContain('NUR aus diesen Fakten')
  })

  it('„Welche Zifffer beinhaltet das Problemorientiert Gespräch?“ — die 03230', () => {
    const p = modell(frage('Welche Zifffer beinhaltet das Problemorientiert Gespräch?', ohnePatient()))
    expect(p.karten.map((k) => k.gop)).toEqual(['03230'])
    expect(zeile(p, '03230', 'Dauer')).toBe('mindestens 10 Minuten, je vollendete 10 Minuten')
    expect(p.system).toContain('**03230** Problemorientiertes ärztliches Gespräch')
  })

  it('„Welche Ziffern kann man ab 35 oder unter 30 Jahren setzen?“ — eine Liste aus den Daten, ohne Modell', () => {
    const p = fertig(frage('Welche Ziffern kann man ab 35 oder unter 30 Jahren setzen?', ohnePatient()))
    const [ab35, rest] = p.text.split('Ziffern mit Altersgrenze unter 30 Jahren')
    expect(ab35).toContain('Ziffern mit Altersgrenze ab 35 Jahren')
    for (const gop of ['01732', '01734', '01745', '01746', '01731', '01740', '89111', '01747', '01748']) expect(ab35, gop).toContain(`**${gop}**`)
    expect(ab35).toContain('- **01732** Gesundheitsuntersuchung bei Erwachsenen ab dem vollendeten 18. Lebensjahr: [Gesundheitsuntersuchungs-Richtlinie, GOP 01732: ab 35 Jahren alle drei Jahre]')
    expect(ab35).toMatch(/\*\*01734\*\*[^\n]*Versicherten ab dem vollendeten 35\. Lebensjahr einmalig \[EBM \d\/\d{4}, GOP 01734, Seite \d+\]/)
    for (const gop of ['01717', '01823', '89110', '89125']) expect(rest, gop).toContain(`**${gop}**`)
    // Unter 30 gilt die Gesundheitsuntersuchung auch — ihre Grenze (18) liegt aber nicht dort.
    expect(rest).toMatch(/ebenfalls[^\n]*\*\*01732\*\* \(Erwachsenen ab dem vollendeten 18\. Lebensjahr\)/)
    expect(rest).not.toContain('**01745**')
    expect(p.text).toContain('Quelle: EBM')
  })

  it('„Welche Ziffern kann ich anhand des Regelwerks bei diesem Patienten noch setzen?“ — die Liste der Regelprüfung, ohne Modell', () => {
    const p = fertig(frage('Welche Ziffern kann ich anhand des Regelwerks bei diesem Patienten noch setzen?'))
    expect(p.karten.map((k) => k.gop)).toEqual(['03220', '89111'])
    expect(zeile(p, '03220', 'Begründung')).toContain('4-3-2-Regel erfüllt')
    expect(zeile(p, '03220', 'Fundstelle')).toBe('EBM 3.2.2, GOP 03220')
    // Die Regel legt die 03220 auf einen anderen Tag als den gewählten — das steht dabei.
    expect(zeile(p, '03220', 'Eintragen')).toContain('laut Regel am 05.10.2026')
    expect(zeile(p, '89111', 'Eintragen')).toBe('am 12.11.2026 (gewählter Tag)')
    expect(p.uebernehmbar).toEqual(['03220', '89111'])
    expect(p.text).toContain('Quelle: Regelprüfung des Programms')
    expect(p.text).toContain('nur vor, wofür sie eine Regel hat')
  })

  it('… ohne Patient, ohne Daten und ohne Vorschläge sagt der Lotse, woran es liegt', () => {
    expect(fertig(frage('Welche Ziffern kann ich bei diesem Patienten noch setzen?', ohnePatient())).text).toContain('wählen Sie bitte oben einen Patienten')
    expect(fertig(frage('Welche Ziffern gehen noch?', kontext({ vorschlaege: [], vorschlagslage: 'ohneDaten' }))).text).toContain('Alter und frühere Quartale sind nicht bekannt')
    const nichts = fertig(frage('Was fehlt bei dem Patienten noch?', kontext({ vorschlaege: [] })))
    expect(nichts.text).toContain('nichts Zusätzliches')
    expect(nichts.uebernehmbar).toEqual([])
  })

  it('„Was ist die Palliativziffer?“ und „Wann kann ich die Palliativziffer einsetzen?“ — alle vier hausärztlichen Palliativziffern, ohne Modell', () => {
    for (const text of ['Was ist die Palliativziffer?', 'Wann kann ich die Palliativziffer einsetzen?']) {
      const p = fertig(frage(text, ohnePatient()))
      expect(p.karten.map((k) => k.gop), text).toEqual(['03370', '03371', '03372', '03373'])
      expect(zeile(p, '03370', 'Häufigkeit')).toContain('höchstens 1-mal im Krankheitsfall')
      expect(zeile(p, '03370', 'Muss erbracht sein')).toContain('Behandlungsplan')
      expect(zeile(p, '03371', 'Dauer')).toBe('mindestens 15 Minuten')
      expect(p.text).toContain('Dazu stehen im hinterlegten EBM 4 Ziffern')
      expect(p.text).toContain('- **03370** Palliativmedizinische Ersterhebung des Patientenstatus')
      expect(p.text).toContain('Weitere Ziffern zum selben Stichwort: 37300 Palliativmedizinische Ersterhebung')
      expect(p.uebernehmbar).toEqual([])
    }
  })

  it('zum gewählten Patienten steht dabei, ob die Regelprüfung die Ziffer vorschlägt', () => {
    expect(fertig(frage('Kann ich bei diesem Patienten die Palliativziffer setzen?')).text).toContain('schlägt die Regelprüfung keine davon von sich aus vor')
    const einzeln = modell(frage('Kann ich bei diesem Patienten die 03370 setzen?'))
    expect(einzeln.system).toContain('Zum gewählten Patienten: 81 Jahre, weiblich')
    expect(einzeln.system).toContain('schlägt diese Ziffer für ihn nicht von sich aus vor')
    expect(fertig(frage('Was ist die Chronikerpauschale?')).karten[0].gop).toBe('03220')
    const doch = modell(frage('Was ist die 03220?'))
    expect(zeile(doch, '03220', 'Regelprüfung')).toContain('für diesen Patienten vorgeschlagen')
    expect(doch.system).toContain('- Regelprüfung des Programms: für diesen Patienten heute vorgeschlagen')
  })

  it('„Geht die 03230 neben der 35110?“ beantwortet die Ausschlusstabelle, ohne Modell', () => {
    const p = fertig(frage('Kann ich die 03230 neben der 35110 abrechnen?', ohnePatient()))
    expect(p.karten.map((k) => k.gop)).toEqual(['03230', '35110'])
    expect(p.text).toContain('**03230** und **35110**: laut EBM nicht nebeneinander in derselben Sitzung berechnungsfähig.')
    expect(fertig(frage('Womit ist die 03230 ausgeschlossen?', ohnePatient())).text).toContain('**35110**')
  })

  it('eine Antwort, die nur die Angaben abschreibt, wird verworfen', () => {
    expect(verwerfungsgrund('Die **03230** braucht mindestens 10 Minuten.', ['03230'])).toBeNull()
    expect(verwerfungsgrund('Nehmen Sie die **03231**.', ['03230'])).toEqual({ art: 'ziffern', ziffern: ['03231'] })
    expect(verwerfungsgrund('Fakten (mit der Frage gemeint: 03230):\n**03230** Problemorientiertes Gespräch', ['03230'])).toEqual({ art: 'abschrift' })
    expect(verwerfungsgrund('**03230** Gespräch\n- Wortlaut: Obligater Leistungsinhalt', ['03230'])).toEqual({ art: 'abschrift' })
  })

  it('eine Nachfrage meint die Ziffer von eben', () => {
    const verlauf = [
      { rolle: 'nutzer' as const, text: 'Was ist die Palliativziffer?' },
      { rolle: 'assistent' as const, text: 'Die **03370** ist die Ersterhebung.' },
      { rolle: 'nutzer' as const, text: 'Und wie oft?' },
    ]
    const p = modell(plane(ohnePatient(), verlauf, { art: 'frage', text: 'Und wie oft?' }))
    expect(p.system).toContain('**03370** Palliativmedizinische Ersterhebung')
    expect(p.nachrichten).toHaveLength(3)
    expect(p.karten).toEqual([])
  })

  it('wozu die Daten nichts hergeben, sagt der Lotse das selbst — das Modell wird nicht gefragt', () => {
    for (const text of ['Welche Ziffer nehme ich für eine Botox-Behandlung?', 'Wie wird das Wetter morgen?', 'Was ist ein Behandlungsfall?']) {
      const p = fertig(frage(text, ohnePatient()))
      expect(p.text, text).toContain('Dazu finde ich nichts im hinterlegten EBM')
      expect(p.text).toContain('Ohne Fundstelle nenne ich keine Ziffer')
      expect(p.karten).toEqual([])
    }
    // Eine Ziffer, die es nicht gibt, und eine einer anderen Fachgruppe.
    expect(fertig(frage('Was ist die 03999?', ohnePatient())).text).toContain('Die Ziffer **03999** steht nicht im hinterlegten EBM')
    expect(fertig(frage('Wann rechne ich die 04230 ab?', ohnePatient())).text).toContain('**04230** steht nicht')
  })
})

describe('KI-Lotse: keine erfundenen Ziffern', () => {
  it('erkennt Ziffern, die das Modell nicht zu lesen bekam', () => {
    const erlaubt = ['03230', '35100', '89100A']
    expect(unbelegteZiffern('Das ist die **03230**, mindestens 10 Minuten.', erlaubt)).toEqual([])
    expect(unbelegteZiffern('Nehmen Sie die **03231** oder die 35100.', erlaubt)).toEqual(['03231'])
    // Der Buchstabe der Dosis zählt nicht; andere Zahlen sind keine Ziffern.
    expect(unbelegteZiffern('Die 89100B, am 12.11.2026, 1.092 Punkte, 16,31 €, 120000 mal, PLZ-ähnlich 4810.', erlaubt)).toEqual([])
    expect(unbelegteZiffern('GOP 01410 und GOP01411.', erlaubt)).toEqual(['01410', '01411'])
  })

  it('das Modell darf genau die Ziffern nennen, die in Anweisung und Gespräch stehen', () => {
    const p = modell(frage('Wie viele Minuten braucht das problemorientierte Gespräch?', ohnePatient()))
    expect(p.erlaubt).toContain('03230')
    expect(unbelegteZiffern('Die **03230** verlangt mindestens 10 Minuten.', p.erlaubt)).toEqual([])
    expect(unbelegteZiffern('Dafür gibt es die **03235**.', p.erlaubt)).toEqual(['03235'])
  })
})
