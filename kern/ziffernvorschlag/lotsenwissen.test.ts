import { describe, expect, it } from 'vitest'
import { regel } from '../kvabrechnung/regeln'
import { legende } from './ebmsuche'
import { ALTER_AUS_REGELN, abstand, altersangaben, altersbereiche, ausschlussfakten, verstehe, zifferfakten, ziffernNachAlter, kuerzeZiffernlisten } from './lotsenwissen'

const lage = { region: 'kvwl', patientGewaehlt: false }
const ziffern = (frage: string) => verstehe(frage, lage).ziffern

describe('Lotsenwissen: wonach wird gefragt?', () => {
  it('findet die Ziffer zum Namen der Leistung — auch mit Tippfehlern und Alltagswörtern', () => {
    expect(ziffern('Wie viel Minuten beträgt die Psychosomathische Gesprächsziffer?')).toEqual(['35100', '35110'])
    expect(ziffern('Welche Zifffer beinhaltet das Problemorientiert Gespräch?')).toEqual(['03230'])
    expect(ziffern('Was ist die Palliativziffer?')).toEqual(['03370', '03371', '03372', '03373'])
    expect(ziffern('Was rechne ich bei einem Hausbesuch ab?')[0]).toBe('01410')
    expect(ziffern('Was ist die Chronikerpauschale?').slice(0, 2)).toEqual(['03220', '03221'])
    expect(ziffern('Welche Ziffer hat das Hautkrebsscreening?')).toEqual(['01745', '01746'])
    expect(ziffern('Was bringt der Check-up?')).toEqual(['01732'])
    expect(ziffern('Was kann ich für die Grippeimpfung abrechnen?')[0]).toBe('89111')
    expect(ziffern('Wie lange dauert ein geriatrisches Assessment?')[0]).toBe('03360')
    expect(ziffern('Ziffer für Langzeit-EKG?')).toEqual(expect.arrayContaining(['03322']))
  })

  it('die Grippe trifft nicht Haemophilus influenzae', () => {
    const v = verstehe('Welche Ziffer hat die Grippeimpfung?', lage)
    expect([...v.ziffern, ...v.weitere].every((g) => g.startsWith('8911'))).toBe(true)
  })

  it('nimmt genannte Ziffern wörtlich und merkt, welche es nicht gibt', () => {
    expect(verstehe('Wie oft geht die 03220?', lage)).toMatchObject({ art: 'ziffer', ziffern: ['03220'] })
    expect(verstehe('Geht 03230 neben 35110?', lage)).toMatchObject({ art: 'ziffer', ziffern: ['03230', '35110'], kombination: true })
    expect(verstehe('Was ist die 03999?', lage)).toMatchObject({ art: 'nichts', unbekannteZiffern: ['03999'] })
    expect(verstehe('03230 oder 04230?', lage)).toMatchObject({ art: 'ziffer', ziffern: ['03230'], unbekannteZiffern: ['04230'] })
  })

  it('erkennt die Frage nach dem Patienten, nach dem Alter und nach der Lage', () => {
    const mit = { region: 'kvwl', patientGewaehlt: true, alter: 81 }
    for (const f of ['Welche Ziffern kann ich anhand des Regelwerks bei diesem Patienten noch setzen?', 'Welche Ziffern fehlen bei dem Patienten?', 'Was kann ich noch abrechnen?', 'Welche Ziffern gehen noch?']) expect(verstehe(f, mit).art, f).toBe('patient')
    expect(verstehe('Welche Ziffern kann man ab 35 oder unter 30 Jahren setzen?', mit)).toMatchObject({ art: 'alter', alter: [{ ab: 35, bis: null }, { ab: null, bis: 29 }] })
    expect(verstehe('Welche Ziffern gehen in seinem Alter?', mit)).toMatchObject({ art: 'alter', alter: [{ ab: 81, bis: 81 }] })
    expect(verstehe('Welcher Vorschlag ist heute am wichtigsten?', mit).art).toBe('lage')
    expect(verstehe('Wie steht es um die Prüfzeit?', mit).art).toBe('lage')
  })

  it('ein Thema mit Alter grenzt die Liste ein — ein fremdes Thema mit Alter bleibt fremd', () => {
    const v = verstehe('Welche Impfungen gibt es ab 60 Jahren?', lage)
    expect(v.art).toBe('alter')
    expect(ziffernNachAlter(v.alter[0], 'kvwl', new Set(v.ziffern)).grenze.map((a) => a.gop)).toEqual(['89111', '89119', '89128', '89137'])
    expect(verstehe('Welche Ziffer für Botox ab 60 Jahren?', lage).art).toBe('nichts')
  })

  it('findet nichts, wo die Daten nichts hergeben', () => {
    for (const f of ['Welche Ziffer für Botox-Behandlung?', 'Wie wird das Wetter morgen?', 'Wer ist Angela Merkel?', 'Was ist ein Behandlungsfall?', 'Welche Ziffer für die Patientenverfügung?', '']) expect(verstehe(f, lage).art, f).toBe('nichts')
  })

  it('eine Nachfrage ohne eigenes Thema meint die Frage davor', () => {
    expect(verstehe('Und wie oft?', lage, ['Was ist die Palliativziffer?'])).toMatchObject({ art: 'ziffer', ziffern: ['03370', '03371', '03372', '03373'], nachfrage: true })
    expect(verstehe('Muss ich dafür etwas Besonderes dokumentieren?', lage, ['Erkläre den Vorschlag 03220 (Chronikerpauschale fehlt)'])).toMatchObject({ art: 'ziffer', ziffern: ['03220'] })
    expect(verstehe('Muss ich dafür etwas Besonderes dokumentieren?', lage).art).toBe('nichts')
  })

  it('zählt Tippfehler', () => {
    expect(abstand('psychosomathische', 'psychosomatische', 2)).toBe(1)
    expect(abstand('palliaitv', 'palliativ', 2)).toBe(1)
    expect(abstand('besuch', 'gespraech', 2)).toBe(3)
  })
})

describe('Lotsenwissen: Altersgrenzen', () => {
  it('liest „ab 35“, „unter 30“, „zwischen 18 und 35“ und ein einzelnes Alter', () => {
    expect(altersbereiche('ab 35 oder unter 30 Jahren')).toEqual([{ ab: 35, bis: null }, { ab: null, bis: 29 }])
    expect(altersbereiche('zwischen 18 und 35 Jahren')).toEqual([{ ab: 18, bis: 35 }])
    expect(altersbereiche('bei einem 70-jährigen')).toEqual([{ ab: 70, bis: 70 }])
    expect(altersbereiche('Patienten über 60 Jahre')).toEqual([{ ab: 60, bis: null }])
    // Minuten und Ziffern sind kein Alter.
    expect(altersbereiche('ab 10 Minuten')).toEqual([])
    expect(altersbereiche('ab der 03230')).toEqual([])
  })

  it('jede Grenze aus dem Regelwerk steht so in der Fundstelle ihrer Regel, und die Ziffer gibt es', () => {
    for (const r of ALTER_AUS_REGELN) {
      const stelle = regel(r.regel)?.fundstelle ?? ''
      expect(stelle, r.regel).toContain(r.wortlaut)
      expect(r.wortlaut, r.regel).toContain(String(r.ab))
      for (const gop of r.ziffern) {
        expect(legende(gop, 'kvwl'), gop).toBeDefined()
        // Steht die Ziffer nicht in der Fundstelle, dann in der Beschreibung der Regel.
        expect(`${stelle} ${regel(r.regel)!.beschreibung}`, `${r.regel} ${gop}`).toContain(gop)
      }
    }
  })

  it('liest Grenzen aus dem Wortlaut — in vollendeten Lebensjahren', () => {
    const von = (gop: string) => altersangaben('kvwl').filter((a) => a.gop === gop).map((a) => [a.ab, a.bis])
    expect(von('01734')).toEqual([[35, null]])
    expect(von('01747')).toEqual([[65, null]])
    // „ab Beginn des 19. bis zum vollendeten 66. Lebensjahr“: 18 bis 65 Jahre.
    expect(von('01474')).toEqual([[18, 65]])
    expect(von('01830')).toEqual([[null, 21]])
    expect(von('01717')).toEqual([[1, 1]])
    expect(von('89110')).toEqual([[9, 14]])
    // Die Gesundheitsuntersuchung: ab 18 laut Legende, ab 35 alle drei Jahre laut Richtlinie.
    expect(von('01732')).toEqual([[18, null], [35, null]])
    // „bis zum vollendeten 12. Lebensjahr zweimal im Behandlungsfall“ ist keine Altersgrenze der Ziffer.
    expect(von('01435')).toEqual([])
    expect(von('03000')).toEqual([])
  })

  it('ohne Verzeichnis der KV gibt es keine Impfziffern in der Liste', () => {
    expect(altersangaben('kvwl').some((a) => a.gop === '89119')).toBe(true)
    expect(ziffernNachAlter({ ab: 35, bis: null }, 'kvwl').grenze.map((a) => a.gop)).toEqual(expect.arrayContaining(['01732', '01745', '01731']))
  })
})

describe('Lotsenwissen: Fakten zu einer Ziffer', () => {
  it('nennt Dauer, Höchstzahl, Preis und Fundstelle — nur, was in den Daten steht', () => {
    expect(zifferfakten('03230', 'kvwl')).toMatchObject({ dauer: 'mindestens 10 Minuten, je vollendete 10 Minuten', hoechstzahl: null })
    expect(zifferfakten('35110', 'kvwl')!.dauer).toBe('mindestens 15 Minuten')
    expect(zifferfakten('03220', 'kvwl')).toMatchObject({ dauer: null, hoechstzahl: 'höchstens 1-mal im Behandlungsfall (Quartal)' })
    expect(zifferfakten('03220', 'kvwl')!.preis).toMatch(/^\d+,\d\d € laut EBM$/)
    expect(zifferfakten('01732', 'kvwl')!.alter).toContain('ab 35 Jahren alle drei Jahre')
    expect(zifferfakten('89111', 'kvwl')).toMatchObject({ dauer: null, alter: 'Standardimpfung ab 60 Jahren' })
    expect(zifferfakten('89111', 'kvwl')!.fundstelle).toContain('KVWL')
    expect(zifferfakten('03999', 'kvwl')).toBeNull()
  })

  it('kürzt den Wortlaut und lässt die Ausschlusslisten weg — die beantwortet die Tabelle', () => {
    const f = zifferfakten('03230', 'kvwl', 600)!
    expect(f.wortlaut.length).toBeLessThanOrEqual(602)
    expect(zifferfakten('03370', 'kvwl')!.wortlaut).not.toContain('nicht neben')
  })

  it('sagt zum Nebeneinander nur, was die Tabelle hergibt', () => {
    expect(ausschlussfakten(['03230', '35110'])).toEqual(['03230 und 35110: laut EBM nicht nebeneinander in derselben Sitzung berechnungsfähig.'])
    expect(ausschlussfakten(['03230', '01732'])[0]).toContain('In den Daten steht kein Ausschluss')
    expect(ausschlussfakten(['03230'])).toEqual([])
  })

  it('ein unbekanntes Thema mitten im Gespräch ist keine Nachfrage zur Ziffer von eben', () => {
    const lage = { region: 'kvwl' as const, patientGewaehlt: true, alter: 81 }
    expect(verstehe('Was ist ein Botox-Zuschlag?', lage, ['Was ist die Palliativziffer?']).art).toBe('nichts')
    expect(verstehe('Und wie oft?', lage, ['Was ist die Palliativziffer?'])).toMatchObject({ art: 'ziffer', nachfrage: true })
    expect(verstehe('Muss ich dafür etwas Besonderes dokumentieren?', lage, ['Was ist die Palliativziffer?'])).toMatchObject({ art: 'ziffer', nachfrage: true })
  })
})

describe('Ziffernaufzählungen in Legenden', () => {
  it('kürzt eine Aufzählung ab sechs Ziffern und lässt kurze stehen', () => {
    expect(kuerzeZiffernlisten('neben 01210, 01212, 01214, 01216, 01218 und 01410 nicht')).toBe('neben 01210 und weiteren Ziffern (Aufzählung gekürzt) nicht')
    expect(kuerzeZiffernlisten('neben 03000, 03030 und 03040 nicht')).toBe('neben 03000, 03030 und 03040 nicht')
  })
})
