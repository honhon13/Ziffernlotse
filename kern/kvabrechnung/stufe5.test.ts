import { describe, expect, it } from 'vitest'
import { EBM_REGELN } from './ebmregeln.daten'
import { alsZeile, hatInhalt, leseEbmregel, loeseVerweise } from './ebmregelleser'
import { hinweistext } from './konfiguration'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/**
 * Stufe 5: Regeln aus dem Wortlaut des EBM, DMP der KVWL, Standardimpfungen.
 * Die Sätze in den Tests des Lesers sind dem EBM nachgebildet; alle Scheine sind erfunden.
 */

describe('Leser des EBM-Wortlauts', () => {
  const lies = (gop: string, text: string) => leseEbmregel(gop, text)

  it('liest Ausschlüsse nach ihrem Bezug', () => {
    const r = lies(
      '03230',
      'Problemorientiertes ärztliches Gespräch je vollendete 10 Minuten Die Gebührenordnungsposition 03230 ist nicht neben den Gebührenordnungspositionen 03370, 03372, 35150 bis 35152 und 37711 und nicht neben den Gebührenordnungspositionen der Abschnitte 35.2.1 und 35.2.2 berechnungsfähig. Die Gebührenordnungsposition 03230 ist im Behandlungsfall nicht neben der Gebührenordnungsposition 30700 berechnungsfähig. Die Gebührenordnungsposition 03230 ist am Behandlungstag nicht neben der Gebührenordnungsposition 01100 berechnungsfähig.'
    )
    expect(r.nicht.sitzung).toEqual(['03370', '03372', '35150-35152', '37711', 'A:35.2.1', 'A:35.2.2'])
    expect(r.nicht.fall).toEqual(['30700'])
    expect(r.nicht.tag).toEqual(['01100'])
    expect(r.haeufigkeit).toBeNull()
  })

  it('liest die Höchstzahl aus der Abrechnungsbestimmung und aus eigenen Sätzen', () => {
    expect(lies('33042', 'Sonographie des Abdomens höchstens zweimal im Behandlungsfall Die Gebührenordnungsposition 33042 ist nicht neben der Gebührenordnungsposition 33043 berechnungsfähig.').haeufigkeit).toEqual({ hoechstens: 2, bezug: 'fall' })
    expect(lies('02300', 'Kleinchirurgischer Eingriff I einmal am Behandlungstag').haeufigkeit).toEqual({ hoechstens: 1, bezug: 'tag' })
    expect(lies('30790', 'Eingangsdiagnostik einmal im Krankheitsfall Die Gebührenordnungsposition 30790 ist …').haeufigkeit).toEqual({ hoechstens: 1, bezug: 'krankheitsfall' })
    expect(lies('01234', 'Leistung Die Gebührenordnungsposition 01234 ist im Behandlungsfall höchstens dreimal berechnungsfähig.').haeufigkeit).toEqual({ hoechstens: 3, bezug: 'fall' })
    // Seit dem EBM 1/2027 folgt auf die Abrechnungsbestimmung oft eine Anmerkung zur Zusatzkennzeichnung.
    expect(lies('19506', 'Biomarkerbasierter Test, einmal im Krankheitsfall Die Berechnung der Gebührenordnungsposition 19506 bei Patientinnen mit primärem Mammakarzinom ist durch Angabe einer bundeseinheitlich kodierten Zusatzkennzeichnung zu dokumentieren.').haeufigkeit).toEqual({ hoechstens: 1, bezug: 'krankheitsfall' })
  })

  it('verwirft, was es nicht sicher versteht', () => {
    // „mindestens einmal" ist eine Voraussetzung, keine Höchstzahl.
    expect(lies('03220', 'Zuschlag … mit mindestens einmal im Behandlungsfall Die Gebührenordnungsposition 03220 ist …').haeufigkeit).toBeNull()
    // Bedingung, Ausnahme, fremder Bezug, Satz geht weiter, Satz über eine andere Ziffer.
    for (const satz of [
      'Die Gebührenordnungsposition 01111 ist nicht neben der Gebührenordnungsposition 01112 berechnungsfähig, sofern die Leistung im Rahmen einer Videosprechstunde erfolgt.',
      'Die Gebührenordnungsposition 01111 ist mit Ausnahme der Gebührenordnungsposition 01113 nicht neben den Gebührenordnungspositionen 01112 bis 01120 berechnungsfähig.',
      'Die Gebührenordnungsposition 01111 ist im Zyklusfall nicht neben der Gebührenordnungsposition 01112 berechnungsfähig.',
      'Die Gebührenordnungsposition 01111 ist nicht neben den Gebührenordnungspositionen 01112 und den Leistungen der Strahlentherapie berechnungsfähig.',
      'Die Gebührenordnungsposition 09999 ist nicht neben der Gebührenordnungsposition 01112 berechnungsfähig.',
    ]) {
      const r = lies('01111', `Leistung ${satz}`)
      expect(Object.values(r.nicht).flat(), satz).toEqual([])
    }
  })

  it('erkennt Zuschläge und löst Verweise auf Abschnitte und Kapitel auf', () => {
    expect(lies('03221', 'Zuschlag zu der Gebührenordnungsposition 03220 für die intensive Behandlung').zuschlagZu).toEqual(['03220'])
    expect(lies('01746', 'Zuschlag zu den Gebührenordnungspositionen 01732 und 01745 für …').zuschlagZu).toEqual(['01732', '01745'])
    const abschnitte = new Map([['35401', '35.2.1'], ['35402', '35.2.1'], ['35421', '35.2.2'], ['30500', '30.5'], ['03230', '3.2.2']])
    expect(loeseVerweise(['03370', 'A:35.2.1', 'A:35.2', 'A:99.9', 'K:35'], abschnitte)).toEqual(['03370', '35401-35402', '35401-35421', '35000-35999'])
    // Ein Abschnitt, der mangels erkannter Überschrift ins nächste Kapitel weiterläuft, endet an der Kapitelgrenze.
    expect(loeseVerweise(['A:32.3'], new Map([['32155', '32.3.1'], ['32950', '32.3.14'], ['33000', '32.3.14'], ['33105', '32.3.14']]))).toEqual(['32155-32950'])
    const zeile = alsZeile('03230', 128, lies('03230', 'Gespräch Die Gebührenordnungsposition 03230 ist nicht neben den Gebührenordnungspositionen der Abschnitte 35.2.1 und 35.2.2 berechnungsfähig.'), abschnitte)
    expect(zeile).toEqual(['03230', 128, '', '35401-35402 35421', '', '', '', ''])
    expect(hatInhalt(zeile)).toBe(true)
    expect(hatInhalt(alsZeile('01000', 10, lies('01000', 'Nichts Prüfbares')))).toBe(false)
  })

  it('die hinterlegte Tabelle ist plausibel', () => {
    expect(EBM_REGELN.length).toBeGreaterThan(400)
    const zeile = (gop: string) => EBM_REGELN.find((z) => z[0] === gop)
    expect(zeile('33042')?.[2]).toBe('2f')
    expect(zeile('02300')?.[2]).toBe('1t')
    expect(zeile('03221')?.[7]).toBe('03220')
    for (const z of EBM_REGELN) {
      expect(z[0], z[0]).toMatch(/^\d{5}$/)
      for (const spalte of z.slice(3)) for (const teil of String(spalte).split(' ').filter(Boolean)) expect(teil, z[0]).toMatch(/^\d{5}(-\d{5})?$/)
    }
  })
})

function schein(leistungen: Testleistung[], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: '2026-3', geburtsdatum: '1980-05-05', leistungen, diagnosen: [['J06.9', 'G']], ...mehr }
}
const am = (datum: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop, charge: gop.startsWith('89') }))
function hinweise(scheine: Testschein[], pruefquartal = '2026-3'): Hinweis[] {
  const jeQuartal = new Map<string, Testschein[]>()
  for (const s of scheine) jeQuartal.set(s.quartal, [...(jeQuartal.get(s.quartal) ?? []), s])
  return pruefe(baueBestand([...jeQuartal.keys()].sort().map((q) => leseKvdt(baueTestdatei(jeQuartal.get(q)!)))), [pruefquartal as never])
}
const nur = (h: Hinweis[], regel: string) => h.filter((x) => x.regel === regel && x.patientennummer === '1')
const T1 = '2026-07-06'
const T2 = '2026-08-10'

describe('Allgemeine Regeln aus der Tabelle', () => {
  it('EBM_AUSSCHLUSS: im Behandlungsfall ausgeschlossen — gemeldet wird die geringer bewertete Ziffer', () => {
    // 02310 ist im Behandlungsfall nicht neben 02300 berechnungsfähig.
    const h = nur(hinweise([schein([...am(T1, '03003', '02310'), ...am(T2, '02300')])]), 'EBM_AUSSCHLUSS')
    expect(h).toHaveLength(1)
    expect(h[0]).toMatchObject({ gop: '02300', angaben: { neben: '02310' } })
    expect(hinweistext('EBM_AUSSCHLUSS', h[0].gop, h[0].angaben)).toContain('02310')
    expect(nur(hinweise([schein(am(T1, '03003', '02310'))]), 'EBM_AUSSCHLUSS')).toEqual([])
  })

  it('EBM_AUSSCHLUSS_SITZUNG: nur am selben Tag, und nur als Prüfauftrag', () => {
    // 33042 ist nicht neben 33043 berechnungsfähig (ohne Zusatz: dieselbe Sitzung).
    const h = nur(hinweise([schein(am(T1, '03003', '33042', '33043'))]), 'EBM_AUSSCHLUSS_SITZUNG')
    expect(h).toHaveLength(1)
    expect(h[0].angaben).toMatchObject({ tage: 1 })
    expect(nur(hinweise([schein([...am(T1, '03003', '33042'), ...am(T2, '33043')])]), 'EBM_AUSSCHLUSS_SITZUNG')).toEqual([])
  })

  it('meldet nicht doppelt, was eine eigene Regel prüft', () => {
    const h = hinweise([schein(am(T1, '03003', '03230', '35100'))])
    expect(h.filter((x) => x.patientennummer === '1').map((x) => x.regel)).toEqual(['GESPRAECH_NEBEN_PSYCHOSOMATIK'])
    const gu = hinweise([schein(am(T1, '03003', '01732', '01734', '32033'))])
    expect(gu.filter((x) => x.regel.startsWith('EBM_'))).toEqual([])
  })

  it('EBM_HAEUFIGKEIT: im Quartal, am Tag und im Krankheitsfall', () => {
    // 02310: einmal im Behandlungsfall.
    const fall = nur(hinweise([schein([...am(T1, '03003', '02310'), ...am(T2, '02310')])]), 'EBM_HAEUFIGKEIT')
    expect(fall[0]).toMatchObject({ gop: '02310', angaben: { anzahl: 1, grenze: 1 } })
    // 30790: einmal im Krankheitsfall — das Vorquartal zählt mit.
    const krank = hinweise([schein(am('2026-05-04', '03003', '30790'), { quartal: '2026-2' }), schein(am(T1, '03003', '30790'))])
    expect(nur(krank, 'EBM_HAEUFIGKEIT')[0]).toMatchObject({ gop: '30790', angaben: { anzahl: 1, grenze: 1 } })
    expect(nur(hinweise([schein(am(T1, '03003', '30790'))]), 'EBM_HAEUFIGKEIT')).toEqual([])
    // Ziffern mit eigener Regel (02300, 33042, 03220) bleiben bei ihrer Regel.
    expect(nur(hinweise([schein(am(T1, '03003', '02300', '02300'))]), 'EBM_HAEUFIGKEIT')).toEqual([])
  })

  it('EBM_ZUSCHLAG_OHNE_GRUNDLEISTUNG', () => {
    const zuschlag = EBM_REGELN.find((z) => z[7] !== '' && !/^(03221|01734|01746|03110|0304|0322|0404|0422)/.test(z[0]) && !/0[34]000|03100|0[34]030/.test(z[7]) && /^\d{5}$/.test(z[7]))!
    const [gop, , , , , , , grund] = zuschlag
    expect(nur(hinweise([schein(am(T1, '03003', gop))]), 'EBM_ZUSCHLAG_OHNE_GRUNDLEISTUNG')[0]).toMatchObject({ gop, angaben: { neben: grund } })
    expect(nur(hinweise([schein(am(T1, '03003', gop, grund))]), 'EBM_ZUSCHLAG_OHNE_GRUNDLEISTUNG')).toEqual([])
  })
})

describe('Fallbesprechungen für Kinder und Jugendliche (Abschnitt 37.6, KJ-KSVPsych-RL)', () => {
  const kind = { geburtsdatum: '2012-03-03' }

  it('37650 und 37651 höchstens achtmal im Behandlungsfall', () => {
    const neun = Array.from({ length: 9 }, (_, i) => ({ datum: `2026-07-${String(10 + i).padStart(2, '0')}`, gop: '37650' }))
    const h = nur(hinweise([schein([...am(T1, '03002'), ...neun], kind)]), 'EBM_HAEUFIGKEIT')
    expect(h[0]).toMatchObject({ gop: '37650', angaben: { anzahl: 1, grenze: 8 } })
    expect(nur(hinweise([schein([...am(T1, '03002'), ...neun.slice(1)], kind)]), 'EBM_HAEUFIGKEIT')).toEqual([])
  })

  it('37655 höchstens achtmal im Krankheitsfall — die Vorquartale zählen mit', () => {
    const vier = (datum: string) => am(datum, '37655', '37655', '37655', '37655')
    const h = hinweise([
      schein([...am('2026-05-04', '03002'), ...vier('2026-05-04'), ...vier('2026-05-11')], { ...kind, quartal: '2026-2' }),
      schein([...am(T1, '03002'), ...am(T1, '37655')], kind),
    ])
    expect(nur(h, 'EBM_HAEUFIGKEIT')[0]).toMatchObject({ gop: '37655', angaben: { anzahl: 1, grenze: 8 } })
  })

  it('die Zuschläge 37651 und 37656 brauchen ihre Grundleistung', () => {
    expect(nur(hinweise([schein(am(T1, '03002', '37651'), kind)]), 'EBM_ZUSCHLAG_OHNE_GRUNDLEISTUNG')[0]).toMatchObject({ gop: '37651', angaben: { neben: '37650' } })
    expect(nur(hinweise([schein(am(T1, '03002', '37656'), kind)]), 'EBM_ZUSCHLAG_OHNE_GRUNDLEISTUNG')[0]).toMatchObject({ gop: '37656', angaben: { neben: '37655' } })
    expect(nur(hinweise([schein(am(T1, '03002', '37650', '37651', '37655', '37656'), kind)]), 'EBM_ZUSCHLAG_OHNE_GRUNDLEISTUNG')).toEqual([])
  })

  it('37650 nicht neben der Fallbesprechung für Erwachsene 37550', () => {
    const h = nur(hinweise([schein(am(T1, '03003', '37550', '37650'), { geburtsdatum: '2006-03-03' })]), 'EBM_AUSSCHLUSS_SITZUNG')
    expect(h).toHaveLength(1)
    expect(h[0].angaben).toMatchObject({ tage: 1 })
  })
})

describe('KVWL: Kontaktkennzeichen und DMP', () => {
  it('91215 belegt einen weiteren Arzt-Patienten-Kontakt', () => {
    const chroniker = { dauerdiagnosen: [['I25.19', 'G']] as [string, string][] }
    expect(nur(hinweise([schein([...am(T1, '03003', '03220'), ...am(T2, '91215')], chroniker)]), 'INTENSIV_FEHLT')).toHaveLength(1)
    expect(nur(hinweise([schein([...am(T1, '03003', '03220'), ...am(T2, '90242')], chroniker)]), 'INTENSIV_FEHLT')).toEqual([])
  })

  it('DMP_DOKU_MEHRFACH', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '90242', '90242'))]), 'DMP_DOKU_MEHRFACH')[0]).toMatchObject({ gop: '90242', angaben: { anzahl: 2 } })
    const zweimal = hinweise([schein(am('2026-05-04', '03003', '90241'), { quartal: '2026-2' }), schein(am(T1, '03003', '90241'))])
    expect(nur(zweimal, 'DMP_DOKU_MEHRFACH')[0]).toMatchObject({ gop: '90241', angaben: { bezug: '2026-2' } })
    expect(nur(hinweise([schein(am(T1, '03003', '90241', '90242'))]), 'DMP_DOKU_MEHRFACH')).toEqual([])
  })

  it('DMP_FOLGEDOKU_FAELLIG: nach dem bisherigen Rhythmus', () => {
    const q = (quartal: string, tag: string, ...gops: string[]) => schein(am(tag, '03003', ...gops), { quartal })
    // Jedes Quartal dokumentiert, jetzt fehlt sie.
    const vierteljaehrlich = hinweise([q('2026-1', '2026-02-02', '90242'), q('2026-2', '2026-05-04', '90242'), q('2026-3', T1)])
    expect(nur(vierteljaehrlich, 'DMP_FOLGEDOKU_FAELLIG')[0]).toMatchObject({ gop: '90242', angaben: { bezug: '2026-2' } })
    // Halbjährlich: zuletzt vor zwei Quartalen.
    const halbjaehrlich = hinweise([q('2026-1', '2026-02-02', '90282'), q('2026-2', '2026-05-04'), q('2026-3', T1)])
    expect(nur(halbjaehrlich, 'DMP_FOLGEDOKU_FAELLIG')[0]).toMatchObject({ gop: '90282', angaben: { bezug: '2026-1' } })
    // Halbjährlich und erst im Vorquartal dokumentiert: nicht fällig. Ohne Vorquartale: Schweigen.
    expect(nur(hinweise([q('2026-1', '2026-02-02'), q('2026-2', '2026-05-04', '90242'), q('2026-3', T1)]), 'DMP_FOLGEDOKU_FAELLIG')).toEqual([])
    expect(nur(hinweise([q('2026-3', T1)]), 'DMP_FOLGEDOKU_FAELLIG')).toEqual([])
    expect(nur(hinweise([q('2026-1', '2026-02-02', '90242'), q('2026-2', '2026-05-04', '90242'), q('2026-3', T1, '90242')]), 'DMP_FOLGEDOKU_FAELLIG')).toEqual([])
  })

  it('DMP Diabetes Typ 1: 91111/91112 wie die übrigen Programme', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '91112', '91112'))]), 'DMP_DOKU_MEHRFACH')[0]).toMatchObject({ gop: '91112', angaben: { anzahl: 2 } })
    const q = (quartal: string, tag: string, ...gops: string[]) => schein(am(tag, '03003', ...gops), { quartal })
    const faellig = hinweise([q('2026-1', '2026-02-02', '91112'), q('2026-2', '2026-05-04', '91112'), q('2026-3', T1)])
    expect(nur(faellig, 'DMP_FOLGEDOKU_FAELLIG')[0]).toMatchObject({ gop: '91112' })
    expect(nur(hinweise([schein([...am(T1, '03003', '91112'), ...am(T2, '91111')])]), 'DMP_REIHENFOLGE')[0]).toMatchObject({ gop: '91112', angaben: { neben: '91111' } })
  })

  it('DMP_DIAGNOSE_FEHLT: Dokumentation ohne passende Einschreibediagnose', () => {
    const typ2 = { dauerdiagnosen: [['E11.90', 'G']] as [string, string][] }
    const typ1 = { dauerdiagnosen: [['E10.90', 'G']] as [string, string][] }
    expect(nur(hinweise([schein(am(T1, '03003', '90242'), typ2)]), 'DMP_DIAGNOSE_FEHLT')).toEqual([])
    expect(nur(hinweise([schein(am(T1, '03003', '91112'), typ1)]), 'DMP_DIAGNOSE_FEHLT')).toEqual([])
    expect(nur(hinweise([schein(am(T1, '03003', '90242'))]), 'DMP_DIAGNOSE_FEHLT')[0]).toMatchObject({ gop: '90242', angaben: { anzahl: 1 } })
    expect(nur(hinweise([schein(am(T1, '03003', '90242'), typ1)]), 'DMP_DIAGNOSE_FEHLT')[0]).toMatchObject({ gop: '90242', angaben: { neben: 'E10' } })
    // Auch die übrigen Programme: KHK ohne I20–I25, Asthma (91222A) ohne J45, mit J45 still.
    expect(nur(hinweise([schein(am(T1, '03003', '90282'))]), 'DMP_DIAGNOSE_FEHLT')[0]).toMatchObject({ gop: '90282' })
    expect(nur(hinweise([schein(am(T1, '03003', '91222A'))]), 'DMP_DIAGNOSE_FEHLT')[0]).toMatchObject({ gop: '91222' })
    expect(nur(hinweise([schein(am(T1, '03003', '91222A'), { dauerdiagnosen: [['J45.0', 'G']] })]), 'DMP_DIAGNOSE_FEHLT')).toEqual([])
    // COPD-Dokumentation bei Asthma-Diagnose: der Buchstabe zählt.
    expect(nur(hinweise([schein(am(T1, '03003', '91222C'), { dauerdiagnosen: [['J45.0', 'G']] })]), 'DMP_DIAGNOSE_FEHLT')).toHaveLength(1)
  })

  it('DMP_SCHULUNG_OHNE_DMP: Schulung ohne Dokumentation, nur mit geladenem Vorquartal', () => {
    const q = (quartal: string, tag: string, ...gops: string[]) => schein(am(tag, '03003', ...gops), { quartal })
    expect(nur(hinweise([q('2026-2', '2026-05-04'), q('2026-3', T1, '90249', '90250')]), 'DMP_SCHULUNG_OHNE_DMP')[0]).toMatchObject({ gop: '90249', angaben: { anzahl: 2 } })
    expect(nur(hinweise([q('2026-2', '2026-05-04', '90242'), q('2026-3', T1, '90249', '90250')]), 'DMP_SCHULUNG_OHNE_DMP')).toEqual([])
    expect(nur(hinweise([q('2026-3', T1, '90249', '90250')]), 'DMP_SCHULUNG_OHNE_DMP')).toEqual([])
  })

  it('Asthma/COPD, Osteoporose, RA: Dokumentation getrennt nach Buchstabe', () => {
    // 91222A und 91222C sind zwei Programme — je einmal im Quartal ist richtig.
    expect(nur(hinweise([schein(am(T1, '03003', '91222A', '91222C'))]), 'DMP_DOKU_MEHRFACH')).toEqual([])
    expect(nur(hinweise([schein(am(T1, '03003', '91222A', '91223A'))]), 'DMP_DOKU_MEHRFACH')[0]).toMatchObject({ gop: '91222', angaben: { anzahl: 2 } })
    const q = (quartal: string, tag: string, ...gops: string[]) => schein(am(tag, '03003', ...gops), { quartal })
    const faellig = hinweise([q('2026-1', '2026-02-02', '90311'), q('2026-2', '2026-05-04', '90311'), q('2026-3', T1)])
    expect(nur(faellig, 'DMP_FOLGEDOKU_FAELLIG')[0]).toMatchObject({ gop: '90311' })
    expect(nur(hinweise([schein([...am(T1, '03003', '90402'), ...am(T2, '90401')])]), 'DMP_REIHENFOLGE')[0]).toMatchObject({ gop: '90402', angaben: { neben: '90401' } })
  })

  it('DMP_BETREUUNG_FEHLT und DMP_BETREUUNG_MEHRFACH', () => {
    const osteo = { dauerdiagnosen: [['M81.00', 'G']] as [string, string][] }
    const fehlt = nur(hinweise([schein(am(T1, '03003', '90402'), osteo)]), 'DMP_BETREUUNG_FEHLT')
    expect(fehlt[0]).toMatchObject({ gop: '90406', tagbezug: 'offen' })
    expect(nur(hinweise([schein(am(T1, '03003', '90402', '90406'), osteo)]), 'DMP_BETREUUNG_FEHLT')).toEqual([])
    expect(nur(hinweise([schein(am(T1, '03003', '90311', '90320', '90320'))]), 'DMP_BETREUUNG_MEHRFACH')[0]).toMatchObject({ gop: '90320', angaben: { anzahl: 2 } })
    expect(nur(hinweise([schein(am(T1, '03003', '90407', '03360'))]), 'DMP_BETREUUNG_MEHRFACH')[0]).toMatchObject({ gop: '90407', angaben: { neben: '03360' } })
    const q = (quartal: string, tag: string, ...gops: string[]) => schein(am(tag, '03003', ...gops), { quartal })
    const dreimal = hinweise([q('2026-1', '2026-02-02', '90407'), q('2026-2', '2026-05-04', '90407'), q('2026-3', T1, '90407')])
    expect(nur(dreimal, 'DMP_BETREUUNG_MEHRFACH')[0]).toMatchObject({ gop: '90407', angaben: { anzahl: 3, bezug: '2026-2' } })
  })

  it('DMP_FREMDE_LEISTUNG und DMP_HALTEPAUSCHALE_EINGETRAGEN', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '90764'))]), 'DMP_FREMDE_LEISTUNG')[0]).toMatchObject({ gop: '90764' })
    expect(nur(hinweise([schein(am(T1, '03003', '91224A'))]), 'DMP_FREMDE_LEISTUNG')[0]).toMatchObject({ gop: '91224' })
    expect(nur(hinweise([schein(am(T1, '03003', '90242'))]), 'DMP_FREMDE_LEISTUNG')).toEqual([])
    expect(nur(hinweise([schein(am(T1, '03003', '90051A'))]), 'DMP_HALTEPAUSCHALE_EINGETRAGEN')).toHaveLength(1)
  })

  it('DMP_SCHULUNG_BERECHTIGUNG: Schulungen nur für Schwerpunktpraxen', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '90242', '90354E'))]), 'DMP_SCHULUNG_BERECHTIGUNG')[0]).toMatchObject({ gop: '90354' })
    expect(nur(hinweise([schein(am(T1, '03003', '90242', '90249E'))]), 'DMP_SCHULUNG_BERECHTIGUNG')).toEqual([])
  })

  it('DMP_SCHULUNG_MATERIAL_MEHRFACH', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '90250', '90250'))]), 'DMP_SCHULUNG_MATERIAL_MEHRFACH')[0]).toMatchObject({ gop: '90250', angaben: { anzahl: 2 } })
    const frueher = hinweise([schein(am('2026-05-04', '03003', '90250'), { quartal: '2026-2' }), schein(am(T1, '03003', '90250'))])
    expect(nur(frueher, 'DMP_SCHULUNG_MATERIAL_MEHRFACH')[0]).toMatchObject({ gop: '90250', angaben: { bezug: '2026-2' } })
    // Zwei Diabetes-Schulungen: auffällig. Hypertonie daneben: erlaubt.
    expect(nur(hinweise([schein(am(T1, '03003', '90250', '90266'))]), 'DMP_SCHULUNG_MATERIAL_MEHRFACH')[0]).toMatchObject({ gop: '90266', angaben: { neben: '90250' } })
    expect(nur(hinweise([schein(am(T1, '03003', '90250', '90253'))]), 'DMP_SCHULUNG_MATERIAL_MEHRFACH')).toEqual([])
    // Asthma und COPD sind eine Familie, KHK-Hypertonie neben Diabetes erlaubt.
    expect(nur(hinweise([schein(am(T1, '03003', '91231', '91233'))]), 'DMP_SCHULUNG_MATERIAL_MEHRFACH')[0]).toMatchObject({ gop: '91233', angaben: { neben: '91231' } })
    expect(nur(hinweise([schein(am(T1, '03003', '90250', '90284'))]), 'DMP_SCHULUNG_MATERIAL_MEHRFACH')).toEqual([])
    // 91117U ist die Materialpauschale zur 91117, die Schulung selbst zählt nicht.
    expect(nur(hinweise([schein(am(T1, '03003', '91117', '91117', '91117U'))]), 'DMP_SCHULUNG_MATERIAL_MEHRFACH')).toEqual([])
  })

  it('DMP_SCHULUNG_NICHT_NEBEN: CGM neben 03355, BGAT neben HyPOS', () => {
    expect(nur(hinweise([schein(am(T1, '03003', '90354', '03355'))]), 'DMP_SCHULUNG_NICHT_NEBEN')[0]).toMatchObject({ gop: '90354', angaben: { neben: '03355', tage: 1 } })
    expect(nur(hinweise([schein([...am(T1, '03003', '90354'), ...am(T2, '03355')])]), 'DMP_SCHULUNG_NICHT_NEBEN')).toEqual([])
    expect(nur(hinweise([schein(am(T1, '03003', '90272', '90274'))]), 'DMP_SCHULUNG_NICHT_NEBEN')[0]).toMatchObject({ gop: '90274', angaben: { neben: '90272' } })
  })

  it('DMP_DIABETES_MOEGLICH: Typ-2-Diabetes als Dauerdiagnose ohne Dokumentation', () => {
    const diabetes = { dauerdiagnosen: [['E11.90', 'G']] as [string, string][] }
    expect(nur(hinweise([schein(am(T1, '03003', '03220'), diabetes)]), 'DMP_DIABETES_MOEGLICH')).toHaveLength(1)
    expect(nur(hinweise([schein(am(T1, '03003', '03220', '90242'), diabetes)]), 'DMP_DIABETES_MOEGLICH')).toEqual([])
    expect(nur(hinweise([schein(am(T1, '03003'), { dauerdiagnosen: [['E10.90', 'G']] })]), 'DMP_DIABETES_MOEGLICH')).toEqual([])
    const schonDrin = hinweise([schein(am('2026-05-04', '03003', '90242'), { quartal: '2026-2', ...diabetes }), schein(am(T1, '03003', '03220'), diabetes)])
    expect(nur(schonDrin, 'DMP_DIABETES_MOEGLICH')).toEqual([])
  })
})

describe('Standardimpfungen ab 60', () => {
  it('ein Hinweis je Person: erste fehlende Impfung und ihre Zahl', () => {
    const mit65 = hinweise([schein(am(T1, '03004'), { geburtsdatum: '1961-01-01' })])
    expect(nur(mit65, 'IMPFUNG_STANDARD_AB_60')).toHaveLength(1)
    expect(nur(mit65, 'IMPFUNG_STANDARD_AB_60')[0]).toMatchObject({ gop: '89119', angaben: { anzahl: 2 } })
    const mit80 = hinweise([schein(am(T1, '03005', '89119'), { geburtsdatum: '1946-01-01' })])
    expect(nur(mit80, 'IMPFUNG_STANDARD_AB_60')[0]).toMatchObject({ gop: '89128', angaben: { anzahl: 2 } })
    expect(nur(hinweise([schein(am(T1, '03003'))]), 'IMPFUNG_STANDARD_AB_60')).toEqual([])
    const alles = hinweise([
      schein(am('2026-05-04', '03005', '89119', '89128A', '89137'), { quartal: '2026-2', geburtsdatum: '1946-01-01' }),
      schein(am(T1, '03005'), { geburtsdatum: '1946-01-01' }),
    ])
    expect(nur(alles, 'IMPFUNG_STANDARD_AB_60')).toEqual([])
  })
})
