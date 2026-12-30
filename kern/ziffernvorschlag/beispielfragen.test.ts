import { describe, expect, it } from 'vitest'
import { MAX_ANSCHLUSS, MAX_BEISPIELE, PRAXISBEISPIELE, anschlussfragen, beispielfragen, type Antwortthema } from './beispielfragen'
import { ohneSprachmodell, plane, type Lotsenkontext } from './lotse'

const kontext = (anders: Partial<Lotsenkontext> = {}): Lotsenkontext => ({
  tag: '2026-11-12',
  region: 'kvwl',
  patient: { alter: 81, geschlecht: 'W', diagnosen: [{ icd: 'E11.9', sicherheit: 'G', dauer: true }], heute: ['03000'] },
  auswahl: [],
  vorschlaege: [
    { gop: '03220', titel: 'Pauschalen · Chronikerpauschale fehlt', text: '4-3-2-Regel erfüllt — die 03220 fehlt in diesem Quartal.', fundstelle: 'EBM 3.2.2, GOP 03220', unsicher: false },
    { gop: '89111', titel: 'Impfung · Grippeimpfung möglich', text: 'Ab 60 Jahren und in dieser Saison ohne Grippeimpfung.', fundstelle: 'Schutzimpfungs-Richtlinie', unsicher: false },
  ],
  vorschlagslage: 'geprueft',
  vorgeschichteSeit: '1/2026',
  pruefzeit: { arzt: 'Anna Erfunden', tag: '6 Std. 23 Min.', quartal: '373 Std. 13 Min.', grenze: '780 Std.', hochrechnung: '473 Std. 42 Min.', tageUeber12: 2 },
  ...anders,
})
const ohneModell = { mitModell: false, mitPraxis: true }
const thema = (anders: Partial<Antwortthema> = {}): Antwortthema => ({ ziffern: [], praxis: null, doku: false, patientenliste: false, ...anders })
/** Fragen, die das Fenster erst rechnen lässt — der Kern beantwortet sie mit den Daten der Reiter. */
const praxisfragen = new Set<string>(Object.values(PRAXISBEISPIELE))

describe('Beispielfragen zum Anklicken', () => {
  it('passen zum gewählten Patienten: seine Liste, sein erster Vorschlag, dann die Praxis', () => {
    const fragen = beispielfragen(kontext(), ohneModell)
    expect(fragen[0]).toBe('Welche Ziffern kann ich bei diesem Patienten noch setzen?')
    expect(fragen).toContain('Was gehört für die 03220 in die Akte?')
    expect(fragen).toContain(PRAXISBEISPIELE.pruefzeit)
    expect(fragen).toContain(PRAXISBEISPIELE.vorsorge)
    expect(fragen.length).toBeLessThanOrEqual(MAX_BEISPIELE)
  })

  it('richten sich nach der Auswahl: zwei Ziffern ergeben die Frage nach dem Nebeneinander', () => {
    const fragen = beispielfragen(kontext({ auswahl: [{ gop: '03230', titel: 'Problemorientiertes Gespräch' }, { gop: '35110', titel: 'Verbale Intervention' }] }), ohneModell)
    expect(fragen).toContain('Geht die 03230 neben der 35110?')
    expect(fragen).toContain('Was gehört für die 03230 in die Akte?')
  })

  it('ohne Patient: allgemeine Fragen, nichts über „diesen Patienten“', () => {
    const fragen = beispielfragen(kontext({ patient: null, vorschlaege: [] }), ohneModell)
    expect(fragen.some((f) => f.includes('diesem Patienten'))).toBe(false)
    expect(fragen.length).toBeGreaterThanOrEqual(4)
  })

  it('ohne Verbindung zu den Reitern: keine Fragen zur Praxis', () => {
    const fragen = beispielfragen(kontext(), { mitModell: false, mitPraxis: false })
    for (const f of praxisfragen) expect(fragen).not.toContain(f)
  })

  it('die Frage, die nur das Sprachmodell beantwortet, steht nur mit geladenem Modell da', () => {
    expect(beispielfragen(kontext(), ohneModell)).not.toContain('Welcher Vorschlag ist heute am wichtigsten?')
    expect(beispielfragen(kontext(), { mitModell: true, mitPraxis: true })).toContain('Welcher Vorschlag ist heute am wichtigsten?')
  })

  it('ohne Sprachmodell führt keine Beispielfrage in die Sackgasse „braucht das Sprachmodell“', () => {
    const lagen = [kontext(), kontext({ patient: null, vorschlaege: [] }), kontext({ ort: 'pruefung' } as Partial<Lotsenkontext>), kontext({ auswahl: [{ gop: '03230', titel: 'Problemorientiertes Gespräch' }, { gop: '35110', titel: 'Verbale Intervention' }] }), kontext({ patient: { alter: 81, geschlecht: 'W', diagnosen: [], heute: ['03000', '03230'] } })]
    for (const k of lagen) {
      const fragen = [...beispielfragen(k, ohneModell), ...anschlussfragen(k, thema({ ziffern: ['03230', '35110'] }), [], ohneModell), ...anschlussfragen(k, thema({ ziffern: ['03220'], doku: true }), [], ohneModell)]
      for (const f of fragen) {
        // Praxisfragen beantwortet das Programm mit den Daten der Reiter — hier: verbunden, aber ohne aktive Version.
        const mit = praxisfragen.has(f) ? { ...k, praxis: { pruefzeit: null, faellig: null, bilanz: null } } : k
        const plan = ohneSprachmodell(plane(mit, [{ rolle: 'nutzer', text: f }], { art: 'frage', text: f }))
        expect(plan.art, f).toBe('fertig')
        if (plan.art === 'fertig') {
          expect(plan.text, f).not.toContain('braucht der KI-Lotse das Sprachmodell')
          // Der Verweis aufs Modell ist nur in Ordnung, wenn die Karten die Antwort schon zeigen.
          if (plan.text.includes('laden Sie das Sprachmodell')) expect(plan.karten.length, f).toBeGreaterThan(0)
        }
      }
    }
  })
})

describe('Anschlussfragen unter einer Antwort', () => {
  it('schließen an die Ziffern der Antwort an und wiederholen nichts Gestelltes', () => {
    const fragen = anschlussfragen(kontext(), thema({ ziffern: ['03230'] }), ['Was gehört für die 03230 in die Akte?'], ohneModell)
    expect(fragen).not.toContain('Was gehört für die 03230 in die Akte?')
    expect(fragen).toContain('Was schließt die 03230 aus?')
    expect(fragen.length).toBeLessThanOrEqual(MAX_ANSCHLUSS)
  })

  it('nach einer Dokumentationshilfe wird nicht noch einmal nach der Akte gefragt', () => {
    expect(anschlussfragen(kontext(), thema({ ziffern: ['03220'], doku: true }), [], ohneModell)).not.toContain('Was gehört für die 03220 in die Akte?')
  })

  it('nach einer Praxisantwort folgen die anderen Praxisfragen', () => {
    const fragen = anschlussfragen(kontext(), thema({ praxis: 'pruefzeit' }), [PRAXISBEISPIELE.pruefzeit], ohneModell)
    expect(fragen).toEqual([PRAXISBEISPIELE.vorsorge, PRAXISBEISPIELE.bilanz])
  })
})
