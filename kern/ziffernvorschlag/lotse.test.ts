import { describe, expect, it } from 'vitest'
import type { Hinweis } from '../kvabrechnung/typen'
import { MAX_SYSTEM, MAX_VERLAUF, anlasstext, gliedere, vorschlagsgruende, ohneAufforderungen, ohneSprachmodell, plane, preistext, systemanweisung, unbelegteZiffern, verwerfungsgrund, vorgeschlageneInAntwort, type Lotsenkontext, type Lotsenplan } from './lotse'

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

const hinweis = (anders: Partial<Hinweis> = {}): Hinweis => ({ schluessel: 'CHRONIKER_FEHLT|4711|2027-1|03220', regel: 'CHRONIKER_FEHLT', patientennummer: '4711', quartal: '2027-1', gop: '03220', punkte: 130, angaben: {}, tage: ['2027-01-11'], tagbezug: 'eintragen', ...anders })
const pruefung = (anders: Partial<Lotsenkontext> = {}): Lotsenkontext => ({ tag: '2027-01-12', region: 'kvwl', patient: null, auswahl: [], vorschlaege: [], pruefzeit: null, ort: 'pruefung', software: 'InterARZT', ...anders })
const warum = (h: Hinweis = hinweis(), k: Lotsenkontext = pruefung()): Lotsenplan => {
  const anlass = { art: 'warum' as const, hinweis: h }
  return plane(k, [{ rolle: 'nutzer', text: anlasstext(anlass, k) }], anlass)
}

describe('KI-Lotse: „Warum?“ an einem Hinweis der Prüfung', () => {
  it('stellt die Frage mit dem Titel der Regel und der Ziffer', () => {
    expect(anlasstext({ art: 'warum', hinweis: hinweis() }, pruefung())).toBe('Warum meldet die Prüfung „Chronikerpauschale fehlt“ bei der 03220, und was ist zu tun?')
  })

  it('legt Befund, Regel und Fundstelle als Karte vor und die Schritte als Anleitung — beides vom Programm', () => {
    const p = modell(warum())
    expect(p.karten).toHaveLength(1)
    expect(p.karten[0].zeilen.map((z) => z.name)).toEqual(['Aufgefallen', 'Die Regel', 'Fundstelle'])
    expect(p.anleitung?.titel).toBe('So gehen Sie vor')
    expect(p.anleitung?.schritte[0]).toMatch(/^In der Akte nachsehen/)
    expect(p.anleitung?.schritte[1]).toContain('in InterARZT am 11.01.2027 nachtragen')
    expect(p.nachschlag?.map((k) => k.gop)).toEqual(['03220'])
  })

  it('gibt dem Modell nur den Hinweis zu lesen — keine Patientennummer, kein Name, keine Schritte', () => {
    const p = modell(warum())
    expect(p.system).toContain('Hinweis der Prüfung: Chronikerpauschale fehlt')
    expect(p.system).toContain('Aufgefallen: ')
    expect(p.system).toContain('Was die Regel prüft: ')
    expect(p.system).not.toContain('4711')
    expect(p.system).not.toContain('InterARZT')
    expect(p.system.length).toBeLessThan(2500)
    expect(p.nachrichten).toHaveLength(1)
    expect(p.erlaubt).toContain('03220')
  })

  it('verwirft eine Antwort, die den Hinweis nur abschreibt oder eine fremde Ziffer nennt', () => {
    const p = modell(warum())
    expect(verwerfungsgrund('Aufgefallen: Die 03220 fehlt.\nWas die Regel prüft: Chroniker.', p.erlaubt)).not.toBeNull()
    expect(verwerfungsgrund('Dann rechnen Sie doch die 03999 ab.', p.erlaubt)).not.toBeNull()
    expect(verwerfungsgrund('Der Patient war in drei Quartalen da und hat eine gesicherte Dauerdiagnose, die 03220 fehlt aber noch.', p.erlaubt)).toBeNull()
  })

  it('streicht aus der Zusammenfassung des Modells, was die Praxis tun „muss“ — das sagen die Schritte des Programms', () => {
    // So antwortete Gemma 4 E2B in der Probe: Der letzte Satz widerspricht „nur was erbracht und dokumentiert ist“.
    const gemma = 'Das Programm hat festgestellt, dass die Chronikerpauschale fehlt, weil die Ziffer **03220** in diesem Quartal nicht abgerechnet wurde. Diese Pauschale ist wichtig, weil sie ein Zuschlag zur Versichertenpauschale ist. Sie müssen die fehlende Ziffer 03220 entsprechend eintragen.'
    expect(ohneAufforderungen(gemma)).toBe('Das Programm hat festgestellt, dass die Chronikerpauschale fehlt, weil die Ziffer **03220** in diesem Quartal nicht abgerechnet wurde. Diese Pauschale ist wichtig, weil sie ein Zuschlag zur Versichertenpauschale ist.')
    expect(ohneAufforderungen('Dies ist wichtig für die Abrechnung. Das Programm zeigt an, dass Sie die folgenden Schritte unternehmen müssen: 89111.')).toBe('Dies ist wichtig für die Abrechnung.')
    expect(ohneAufforderungen('Tragen Sie die 03220 nach.')).toBe('')
    // Was die Regel verlangt, darf stehen bleiben.
    expect(ohneAufforderungen('Die Diagnose muss gesichert sein.')).toBe('Die Diagnose muss gesichert sein.')
    expect(modell(warum()).system).toContain('keine Aufforderung')
  })

  it('kommt ohne Sprachmodell aus: Befund, Regel und Schritte stehen trotzdem da', () => {
    const p = fertig(ohneSprachmodell(warum()))
    expect(p.karten).toHaveLength(1)
    expect(p.anleitung?.schritte.length).toBeGreaterThanOrEqual(3)
    expect(p.text).toContain('Sprachmodell')
    expect(p.uebernehmbar).toEqual([])
  })

  it('nennt bei einem Ausschluss beide Ziffern zum Nachschlagen', () => {
    const p = modell(warum(hinweis({ regel: 'GERIATRIE_NEBEN_DEMENZTEST', gop: '03360', angaben: { neben: '03242' }, tagbezug: 'ziffer' })))
    expect(p.nachschlag?.map((k) => k.gop)).toEqual(['03360', '03242'])
    expect(p.erlaubt).toEqual(expect.arrayContaining(['03360', '03242']))
  })

  it('eine Regel, die es nicht mehr gibt, beantwortet das Programm selbst', () => {
    expect(fertig(warum(hinweis({ regel: 'GIBT_ES_NICHT' }))).text).toContain('Regel')
  })

  it('in der Prüfung gibt es keinen gewählten Patienten — das sagt der Lotse, statt zu raten', () => {
    const p = fertig(frage('Was geht bei diesem Patienten noch?', pruefung()))
    expect(p.text).toContain('Zifferneingabe')
    // Ziffernfragen gehen dort wie überall.
    expect(frage('Was ist die Palliativziffer?', pruefung()).karten.map((k) => k.gop)).toContain('03370')
  })
})

describe('KI-Lotse: von der Leistung zur Ziffer', () => {
  const leistung = (text: string, k: Lotsenkontext = kontext({ tag: '2027-01-12' })): Lotsenplan => plane(k, [{ rolle: 'nutzer', text }], { art: 'leistung', text })

  it('ordnet eine Beschreibung ohne Sprachmodell zu und sagt, woher die Ziffern kommen', () => {
    const p = fertig(leistung('Hausbesuch, 20 Minuten Gespräch, Wundversorgung'))
    expect(p.leistung?.teile.map((t) => t.treffer[0]?.gop)).toEqual(['01410', '03230', '02300'])
    expect(p.text).toContain('**01410**, 2 × **03230**, **02300**')
    expect(p.text).toContain('erbracht und in der Akte dokumentiert')
    expect(p.text).toContain('Quelle: EBM 1/2027')
    // Übernommen wird nur über die Knöpfe an den Treffern — nichts von selbst.
    expect(p.uebernehmbar).toEqual([])
  })

  it('erkennt eine Beschreibung auch im Fragefeld', () => {
    expect(fertig(frage('Hausbesuch, 20 Minuten Gespräch, Wundversorgung', kontext({ tag: '2027-01-12' }))).leistung?.teile).toHaveLength(3)
    expect(frage('Was ist die Palliativziffer?').art === 'fertig' && fertig(frage('Was ist die Palliativziffer?')).leistung).toBeFalsy()
  })

  it('nennt offen, was sich nicht zuordnen ließ', () => {
    const p = fertig(leistung('Hausbesuch, Botox'))
    expect(p.text).toContain('Nicht zugeordnet: „Botox“')
    // Passt gar nichts, gibt es auch keine Trefferliste — nur den Satz dazu.
    const nichts = fertig(leistung('Botox, Zaubertrank'))
    expect(nichts.leistung).toBeUndefined()
    expect(nichts.text).toContain('keine Ziffer')
  })

  it('berücksichtigt, was heute schon dasteht und was in der Auswahl ist', () => {
    const p = fertig(leistung('Demenztest', kontext({ tag: '2027-01-12', auswahl: [{ gop: '03360', titel: '' }] })))
    expect(p.leistung?.ausschluesse[0]).toContain('03360')
  })

  it('verspricht im Reiter Prüfung keinen Klick in die Auswahl', () => {
    expect(fertig(leistung('Hausbesuch', pruefung())).text).not.toContain('Ein Klick')
    expect(fertig(leistung('Hausbesuch')).text).toContain('Ein Klick')
  })
})

describe('KI-Lotse: ohne geladenes Sprachmodell', () => {
  it('lässt fertige Antworten, wie sie sind', () => {
    const p = frage('Was ist die Palliativziffer?')
    expect(ohneSprachmodell(p)).toBe(p)
  })

  it('zeigt zu einer Ziffernfrage die Karten und sagt, wofür es das Modell braucht', () => {
    const p = fertig(ohneSprachmodell(modell(frage('Wie viele Minuten braucht das problemorientierte Gespräch?'))))
    expect(p.karten.map((k) => k.gop)).toContain('03230')
    expect(p.text).toContain('Sprachmodell')
  })

  it('sagt bei einer Frage zur Lage, was auch ohne Modell geht', () => {
    const p = fertig(ohneSprachmodell(modell(frage('Wie stehe ich bei den Prüfzeiten da?'))))
    expect(p.text).toContain('Ohne Modell beantwortet er')
  })
})

describe('KI-Lotse: Fragen zur eigenen Praxis und zur Dokumentation', () => {
  const pruefzeit = { quartal: '2026-4', laufend: true, arzt: 'Anna Erfunden', umfang: 'voller Versorgungsauftrag', minuten: 373 * 60 + 13, grenze: 780 * 60, tagesgrenze: 720, tageUeber: 2, hoch: null, bisTag: '2026-11-12' } as const

  it('beantwortet die Prüfzeit mit den Zahlen des Reiters — ohne Sprachmodell', () => {
    const p = fertig(frage('Wie viele Prüfzeit-Stunden habe ich noch?', kontext({ praxis: { pruefzeit } })))
    expect(p.text).toContain('373 Std. 13 Min.')
    expect(p.text).toContain('406 Std. 47 Min.')
    expect(p.reiter).toBe('pruefzeiten')
    expect(p.uebernehmbar).toEqual([])
  })

  it('ohne Verbindung zu den Reitern bleibt die Frage beim bisherigen Weg', () => {
    expect(frage('Wie viele Prüfzeit-Stunden habe ich noch?').art).toBe('modell')
  })

  it('sagt bei Umsatz und Fallzahl offen, dass das Programm das nicht rechnet — und erfindet keine Zahl', () => {
    const p = fertig(frage('Wie hoch ist mein Umsatz in diesem Quartal?'))
    expect(p.text).toMatch(/nicht/)
    expect(p.text).not.toMatch(/\d+[.,]\d\d €/)
  })

  it('eine Frage zum gewählten Patienten bleibt eine Frage zum Patienten', () => {
    const p = fertig(frage('Was ist bei diesem Patienten fällig?', kontext({ praxis: { faellig: null } })))
    expect(p.reiter ?? null).toBeNull()
    expect(p.karten.map((k) => k.gop)).toContain('03220')
  })

  it('zeigt auf „Was gehört in die Akte?“ die Dokumentationshilfe aus Legende und Regelwerk', () => {
    const p = fertig(frage('Was gehört für die 03230 in die Akte?'))
    expect(p.doku?.map((d) => d.gop)).toEqual(['03230'])
    expect(p.doku?.[0].abschnitte.map((a) => a.art)).toContain('dauer')
    expect(p.text).toContain('03230')
    expect(unbelegteZiffern(p.text, ['03230'])).toEqual([])
  })

  it('sagt bei einer Ziffer, die es nicht gibt, dass sie nicht hinterlegt ist', () => {
    const p = fertig(frage('Was gehört für die 03999 in die Akte?'))
    expect(p.doku ?? []).toEqual([])
  })
})

describe('KI-Lotse: Antworten gliedern für die Anzeige', () => {
  it('stellt den ersten Absatz nach vorn, eine angekündigte Liste gehört dazu', () => {
    expect(gliedere('Ergebnis.\n\nGrundlage und Einschränkungen.')).toEqual({ kern: 'Ergebnis.', mehr: 'Grundlage und Einschränkungen.' })
    expect(gliedere('Es gibt drei Ziffern:\n\n- 03370\n- 03371\n\nWeiteres.')).toEqual({ kern: 'Es gibt drei Ziffern:\n\n- 03370\n- 03371', mehr: 'Weiteres.' })
  })

  it('nimmt die Zahl der Kernabsätze, wenn die Antwort sie nennt — und lässt nie etwas weg', () => {
    expect(gliedere('A.\n\nB.\n\nC.', 2)).toEqual({ kern: 'A.\n\nB.', mehr: 'C.' })
    expect(gliedere('A.\n\nB.', 99)).toEqual({ kern: 'A.\n\nB.', mehr: '' })
    const text = 'Eins.\n\nZwei:\n\n- a\n\nDrei.'
    const g = gliedere(text)
    expect([g.kern, g.mehr].filter(Boolean).join('\n\n')).toBe(text)
  })

  it('zerlegt die Begründung eines Vorschlags nur, wo der Satz sie eindeutig aufzählt', () => {
    expect(vorschlagsgruende('4-3-2-Regel erfüllt (Kontakte in 4 der letzten 4 Quartale), 03220 zuvor abgerechnet und gesicherte Diagnose vorhanden — die 03220 fehlt in diesem Quartal.')).toEqual({
      gruende: ['4-3-2-Regel erfüllt (Kontakte in 4 der letzten 4 Quartale)', '03220 zuvor abgerechnet', 'Gesicherte Diagnose vorhanden'],
      ergebnis: 'Die 03220 fehlt in diesem Quartal.',
    })
    // Ein Satz ohne Aufzählung, mit „zuerst“ oder mit zwei Gedankenstrichen bleibt, wie die Regelprüfung ihn schreibt.
    expect(vorschlagsgruende('Die 03220 fehlt in diesem Quartal.')).toBeNull()
    expect(vorschlagsgruende('3 Standardimpfung(en) dieses Alters sind in den geladenen Quartalen nicht abgerechnet, zuerst die 89119 — Impfstatus prüfen.')).toBeNull()
    expect(vorschlagsgruende('Erster Teil — zweiter Teil — dritter Teil.')).toBeNull()
  })

  it('jede fertige Antwort sagt, was vorn steht; Praxisantworten tragen ihre Kennzahl', () => {
    const p = frage('Welche Ziffern gibt es ab 35 Jahren?', ohnePatient())
    if (p.art !== 'fertig') throw new Error('erwartet: fertig')
    const g = gliedere(p.text, p.kernabsaetze)
    expect(g.kern).not.toBe('')
    expect([g.kern, g.mehr].filter(Boolean).join('\n\n')).toBe(p.text.split(/\n{2,}/).filter((a) => a.trim() !== '').join('\n\n'))
  })
})

describe('KI-Lotse: Nachbesserungen für das kleine Sprachmodell', () => {
  const mitTag = (tag: number) => kontext({ pruefzeit: { ...kontext().pruefzeit!, minuten: { quartalsname: '4/2026', quartal: 22393, grenze: 46800, tag } } })

  it('rechnet die Zeit bis zur Tagesgrenze selbst aus dem Tagesprofil — ohne Sprachmodell', () => {
    const p = fertig(frage('Wie viel Zeit bleibt mir heute noch bis zur Tagesgrenze?', mitTag(710)))
    expect(p.text).toContain('**11 Stunden 50 Minuten** im Tagesprofil')
    expect(p.text).toContain('bleiben **10 Minuten**')
    expect(p.text).toContain('Quelle: Tagesprofil')
    expect(p.text).not.toContain('..')
    expect(p.uebernehmbar).toEqual([])
  })

  it('sagt, wenn der Tag schon über der Grenze liegt', () => {
    expect(fertig(frage('Wie viel Zeit habe ich heute schon verbraucht?', mitTag(745))).text).toContain('**25 Minuten** über der Tagesgrenze')
  })

  it('eine Frage zu einer Ziffer bleibt eine Frage zur Ziffer, auch wenn „heute“ darin steht', () => {
    expect(frage('Wie viele Minuten braucht die 03230 heute?', mitTag(710)).art).toBe('modell')
  })

  it('fasst die Lage beim Patienten mit der Liste der Regelprüfung zusammen, statt eine Ziffer zu raten', () => {
    const p = fertig(frage('Fasse die Lage bei diesem Patienten kurz zusammen'))
    expect(p.text).toContain('03220')
    expect(p.text).toContain('89111')
    expect(p.text).not.toContain('30740')
  })

  it('schreibt dem Modell bei einem unsicheren Vorschlag aus, was unsicher heißt', () => {
    const k = kontext({ vorschlaege: [{ gop: '01732', titel: 'Vorsorge · Gesundheitsuntersuchung möglich', text: 'Ab 35 Jahren alle drei Jahre.', fundstelle: 'EBM 1.7.2, GOP 01732', unsicher: true }] })
    const s = systemanweisung(k)
    expect(s).toContain('Die Leistung kann deshalb früher schon erbracht worden sein')
    expect(s).not.toContain('nur aus kurzer Vorgeschichte geschlossen')
  })

  it('kürzt lange Ziffernaufzählungen der Legende, bevor das Modell sie liest', () => {
    const p = modell(frage('Was rechne ich bei einer Videosprechstunde ab?', ohnePatient()))
    expect(p.system).toContain('und weiteren Ziffern (Aufzählung gekürzt)')
    expect(p.system.length).toBeLessThanOrEqual(MAX_SYSTEM)
  })

  it('nennt dem Modell noch einmal einzeln, worauf die Frage zielt — nur mit Zahlen aus den Fakten', () => {
    const dauer = modell(frage('Reichen 10 Minuten für die 35110?', ohnePatient())).system
    expect(dauer).toContain('Die Frage zielt auf die Dauer')
    expect(dauer).toMatch(/- \*\*35110\*\*: [^\n]*15 Minuten/)
    const oft = modell(frage('Darf ich die 03220 zweimal im Quartal abrechnen?', ohnePatient())).system
    expect(oft).toMatch(/Die Frage zielt auf die Häufigkeit[^]*- \*\*03220\*\*: [^\n]*1-mal/)
    expect(modell(frage('Was ist die 03230?', ohnePatient())).system).not.toContain('Die Frage zielt auf')
  })
})
