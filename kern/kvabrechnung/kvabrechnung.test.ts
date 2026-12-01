import { describe, expect, it } from 'vitest'
import { ohneTage } from './leistungstage'
import { centVon, punkteVon } from './ebm'
import { GRUENDE, hinweistext } from './konfiguration'
import { datumAusKvdt, dekodiereKvdt, leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { alterAm, loeschtermin, quartalAusKvdt, quartalVonDatum, verschiebeQuartal } from './quartal'
import { REGELN, REGELWERK, giltIm, kontakttage } from './regeln'
import { baueTestdatei, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/**
 * Prüft Parser, Quartalsrechnung und jede Regel der Stufe 1 — mit erfundenen
 * Scheinen. Jede Regel hat mindestens einen Fall, der treffen MUSS, und einen,
 * der nicht treffen DARF: Eine Regel, die nie anschlägt, besteht sonst jeden
 * Test.
 */

// Breite Vorschläge (Grippe- und Standardimpfungen, DMP Diabetes) träfen fast jeden Musterschein;
// sie haben ihre eigenen Tests (stufe4.test.ts, stufe5.test.ts).
// Ebenso der Vorschlag der Chronikerpauschale nach der 4-3-2-Regel: Der Musterschein trägt einen Diabetes (stufe6.test.ts).
const BREIT = ['IMPFUNG_GRIPPE_MOEGLICH', 'IMPFUNG_STANDARD_AB_60', 'DMP_DIABETES_MOEGLICH', 'CHRONIKER_432_ERFUELLT']
const ohneGrippe = (h: Hinweis[]) => h.filter((x) => !BREIT.includes(x.regel))
function hinweiseAus(scheine: Testschein[], pruefquartale = ['2026-4']): Hinweis[] {
  const jeQuartal = new Map<string, Testschein[]>()
  for (const s of scheine) jeQuartal.set(s.quartal, [...(jeQuartal.get(s.quartal) ?? []), s])
  const dateien = [...jeQuartal.keys()].sort().map((q) => leseKvdt(baueTestdatei(jeQuartal.get(q)!)))
  return ohneGrippe(pruefe(baueBestand(dateien), pruefquartale))
}

const regelnVon = (hinweise: Hinweis[], patientennummer = '1') =>
  hinweise.filter((h) => h.patientennummer === patientennummer).map((h) => h.regel).sort()

/** Ein Schein der Person 1 mit Versichertenpauschale und gesicherter Diagnose. */
function schein(quartal: string, gops: string[], mehr: Partial<Testschein> = {}): Testschein {
  const [jahr, q] = quartal.split('-')
  const monat = String((Number(q) - 1) * 3 + 1).padStart(2, '0')
  return {
    patientennummer: '1',
    quartal,
    geburtsdatum: '1960-05-05',
    leistungen: gops.map((gop) => ({ datum: `${jahr}-${monat}-15`, gop, charge: gop.startsWith('89') })),
    diagnosen: [['E11.90', 'G']],
    ...mehr,
  }
}

const VORQUARTALE = ['2026-1', '2026-2', '2026-3']
/** Drei Vorquartale mit Chronikerpauschale — eine lückenlose Vorgeschichte. */
const vorgeschichte = (gops = ['03000', '03220']) => VORQUARTALE.map((q) => schein(q, gops))

describe('Quartalsrechnung', () => {
  it('liest das Quartal aus Datei und Datum', () => {
    expect(quartalAusKvdt('42026')).toBe('2026-4')
    expect(quartalAusKvdt('52026')).toBeNull()
    expect(quartalVonDatum('2026-10-01')).toBe('2026-4')
    expect(quartalVonDatum('2026-03-31')).toBe('2026-1')
  })

  it('verschiebt über den Jahreswechsel', () => {
    expect(verschiebeQuartal('2026-4', 1)).toBe('2027-1')
    expect(verschiebeQuartal('2026-1', -1)).toBe('2025-4')
    expect(verschiebeQuartal('2026-4', -3)).toBe('2026-1')
  })

  it('rechnet vollendete Lebensjahre am Stichtag', () => {
    expect(alterAm('1951-10-01', '2026-10-01')).toBe(75)
    expect(alterAm('1951-10-02', '2026-10-01')).toBe(74)
  })

  it('löscht vier Quartale nach dem Ende des Abrechnungsquartals', () => {
    expect(loeschtermin('2026-4').toISOString()).toBe('2028-01-01T00:00:00.000Z')
    expect(loeschtermin('2026-1').toISOString()).toBe('2027-04-01T00:00:00.000Z')
  })
})

describe('Bewertung', () => {
  it('kennt die Altersklassen der Versichertenpauschale', () => {
    expect(punkteVon('03000', 3)).toBe(225)
    expect(punkteVon('03000', 4)).toBe(142)
    expect(punkteVon('03000', 18)).toBe(114)
    expect(punkteVon('03000', 54)).toBe(148)
    expect(punkteVon('03000', 75)).toBe(200)
  })

  it('rechnet Punkte mit dem Orientierungswert des Jahres in Cent', () => {
    // 130 Punkte × 12,7404 Cent = 16,56 € — der Betrag, der im EBM 2026 steht.
    expect(centVon(130, '2026-4')).toBe(1656)
    expect(centVon(128, '2026-1')).toBe(1631)
  })
})

describe('KVDT lesen', () => {
  it('erkennt beide Datumsformen', () => {
    expect(datumAusKvdt('20261015')).toBe('2026-10-15')
    expect(datumAusKvdt('15101960')).toBe('1960-10-15')
    expect(datumAusKvdt('19600000')).toBeNull()
    expect(datumAusKvdt('abc')).toBeNull()
  })

  it('liest Umlaute aus ISO-8859-15', () => {
    const text = baueTestdatei([schein('2026-4', ['03000'], { name: 'Müller' })])
    const bytes = Uint8Array.from([...text], (zeichen) => zeichen.charCodeAt(0))
    expect(leseKvdt(dekodiereKvdt(bytes)).namen.get('1')?.name).toBe('Müller')
  })

  it('führt mehrere Scheine einer Person im Quartal zu einem Fall zusammen', () => {
    const inhalt = leseKvdt(
      baueTestdatei([
        schein('2026-4', ['03000']),
        schein('2026-4', ['03230'], { kostentraeger: '108888888' }),
      ])
    )
    expect(inhalt.faelle).toHaveLength(1)
    expect(inhalt.faelle[0].scheine).toBe(2)
    expect(inhalt.faelle[0].leistungen.map((l) => l.gop)).toEqual(['03000', '03230'])
    expect(inhalt.faelle[0].kostentraeger).toHaveLength(2)
  })

  it('liest Multiplikator und Diagnosensicherheit', () => {
    const inhalt = leseKvdt(
      baueTestdatei([
        {
          patientennummer: '7',
          quartal: '2026-4',
          leistungen: [{ datum: '2026-10-02', gop: '03230', anzahl: 3 }],
          diagnosen: [['I10.00', 'G'], ['R51', 'V']],
        },
      ])
    )
    expect(inhalt.faelle[0].leistungen[0].anzahl).toBe(3)
    expect(inhalt.faelle[0].diagnosen.map((d) => d.sicherheit)).toEqual(['G', 'V'])
  })

  it('überspringt Notfallscheine und zählt sie', () => {
    const inhalt = leseKvdt(baueTestdatei([schein('2026-4', ['01210'], { satzart: '0104' })]))
    expect(inhalt.faelle).toHaveLength(0)
    expect(inhalt.uebersprungen).toBe(1)
  })

  it('ordnet einen Schein ohne Patientennummer niemandem zu', () => {
    const inhalt = leseKvdt(baueTestdatei([schein('2026-4', ['03000'], { patientennummer: '' })]))
    expect(inhalt.faelle).toHaveLength(0)
    expect(inhalt.warnungen[0]).toContain('ohne Patientennummer')
  })
})

describe('Bestand', () => {
  it('ersetzt ein Quartal durch die später übergebene Datei, statt es zu verdoppeln', () => {
    const alt = leseKvdt(baueTestdatei([schein('2026-4', ['03000']), schein('2026-4', ['03000'], { patientennummer: '2' })]))
    const neu = leseKvdt(baueTestdatei([schein('2026-4', ['03000', '03230'])]))
    const bestand = baueBestand([alt, neu])
    expect(bestand.faelleIm('2026-4')).toHaveLength(1)
    expect(bestand.fall('1', '2026-4')?.leistungen).toHaveLength(2)
    expect(bestand.fall('2', '2026-4')).toBeUndefined()
  })
})

describe('Regelwerk', () => {
  it('hat eindeutige Kennungen und zu jeder Regel einen eigenen Hinweistext', () => {
    const ids = REGELN.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const r of REGELN) {
      expect(r.pruefe ?? r.pruefePraxis, r.id).toBeDefined()
      expect(hinweistext(r.id, '03000', {}), r.id).not.toBe(r.titel)
    }
    expect(REGELWERK).toMatch(/^S2-\d+-\d+$/)
  })

  it('wendet die Regeln der Versorgungspauschale erst ab 3/2026 an', () => {
    const regel = REGELN.find((r) => r.id === 'VSP_NEBEN_PAUSCHALEN')!
    expect(giltIm(regel, '2026-2')).toBe(false)
    expect(giltIm(regel, '2026-3')).toBe(true)
  })

  it('meldet einen sauberen Chronikerfall nicht', () => {
    expect(hinweiseAus([...vorgeschichte(), schein('2026-4', ['03000', '03220'])])).toEqual([])
  })

  describe('VP_FEHLT', () => {
    it('meldet hausärztliche Leistungen ohne Versichertenpauschale', () => {
      const h = hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03230'])])
      expect(regelnVon(h)).toEqual(['VP_FEHLT'])
      expect(h[0].gop).toBe('03000')
      // 66 Jahre am Quartalsbeginn → Altersklasse 55 bis 75.
      expect(h[0].punkte).toBe(148)
    })

    it('schweigt bei reinen Impf- oder Laborscheinen', () => {
      expect(hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['89111', '32030'])])).toEqual([])
    })

    it('schweigt, wenn das Vorquartal fehlt — eine 03100 ließe sich nicht ausschließen', () => {
      expect(regelnVon(hinweiseAus([schein('2026-4', ['03230'])]))).toEqual([])
    })

    it('schweigt im Folgequartal einer Versorgungspauschale', () => {
      expect(regelnVon(hinweiseAus([schein('2026-3', ['03100']), schein('2026-4', ['03230'])]))).toEqual([])
    })
  })

  describe('VP_MEHRFACH', () => {
    it('meldet die zweite Versichertenpauschale', () => {
      const h = hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03000', '03000'])])
      expect(regelnVon(h)).toEqual(['VP_MEHRFACH'])
      expect(h[0].angaben.anzahl).toBe(2)
    })

    it('schweigt bei Kassenwechsel im Quartal', () => {
      const h = hinweiseAus([
        schein('2026-3', ['03000']),
        schein('2026-4', ['03000']),
        schein('2026-4', ['03000'], { kostentraeger: '108888888' }),
      ])
      expect(h).toEqual([])
    })
  })

  describe('CHRONIKER_FEHLT', () => {
    it('meldet die vergessene 03220 bei lückenloser Vorgeschichte', () => {
      const h = hinweiseAus([...vorgeschichte(), schein('2026-4', ['03000'])])
      expect(regelnVon(h)).toEqual(['CHRONIKER_FEHLT'])
      expect(h[0].punkte).toBe(130)
    })

    it('schweigt, wenn die 03220 nie abgerechnet wurde', () => {
      expect(hinweiseAus([...vorgeschichte(['03000']), schein('2026-4', ['03000'])])).toEqual([])
    })

    it('schweigt ohne gesicherte Diagnose im aktuellen Quartal', () => {
      const h = hinweiseAus([...vorgeschichte(), schein('2026-4', ['03000'], { diagnosen: [['E11.90', 'V']] })])
      expect(h).toEqual([])
    })

    it('schweigt bei nur zwei von vier Quartalen', () => {
      expect(hinweiseAus([schein('2026-3', ['03000', '03220']), schein('2026-4', ['03000'])])).toEqual([])
    })
  })

  describe('CHRONIKER_KONTINUITAET', () => {
    const leer = (q: string): Testschein => schein(q, ['03000'], { patientennummer: '2' })

    it('meldet die 03220 ohne drei Quartale Behandlung', () => {
      // Person 2 sorgt dafür, dass die Vorquartale als geladen gelten.
      const h = hinweiseAus([...VORQUARTALE.map(leer), leer('2026-4'), schein('2026-4', ['03000', '03220'])])
      expect(regelnVon(h)).toEqual(['CHRONIKER_KONTINUITAET'])
      expect(h.find((x) => x.patientennummer === '1')?.angaben.quartale).toBe(1)
    })

    it('schweigt, wenn ein Vorquartal nicht geladen ist', () => {
      expect(hinweiseAus([schein('2026-4', ['03000', '03220'])])).toEqual([])
    })

    it('schweigt bei Kennzeichnung H (Hausarztwechsel)', () => {
      const h = hinweiseAus([...VORQUARTALE.map(leer), schein('2026-4', ['03000', '03220H'])])
      expect(regelnVon(h)).toEqual([])
    })

    it('zählt das Folgequartal einer 03100 als behandelt', () => {
      const h = hinweiseAus([
        ...['2026-1', '2026-2', '2026-3'].map(leer),
        // 03100 in 2/2026 deckt 3/2026 ab: 2, 3 und 4 sind drei Quartale.
        schein('2026-2', ['03100']),
        schein('2026-4', ['03000', '03220']),
      ])
      expect(regelnVon(h)).toEqual([])
    })
  })

  describe('CHRONIKER_OHNE_DIAGNOSE', () => {
    it('meldet die 03220 ohne gesicherte Diagnose', () => {
      const h = hinweiseAus([...vorgeschichte(), schein('2026-4', ['03000', '03220'], { diagnosen: [['E11.90', 'V']] })])
      expect(regelnVon(h)).toEqual(['CHRONIKER_OHNE_DIAGNOSE'])
    })
  })

  describe('INTENSIV_FEHLT', () => {
    const zweiTage = (gops: string[]): Testschein => ({
      ...schein('2026-4', []),
      leistungen: [
        ...gops.map((gop) => ({ datum: '2026-10-05', gop })),
        { datum: '2026-11-09', gop: '03230' },
      ],
    })

    it('meldet den Zuschlag bei zwei Kontakttagen', () => {
      const h = hinweiseAus([...vorgeschichte(), zweiTage(['03000', '03220'])])
      expect(regelnVon(h)).toEqual(['INTENSIV_FEHLT'])
      expect(h[0].angaben.tage).toBe(2)
    })

    it('zählt Wiederholungsrezept und Labor nicht als Kontakt', () => {
      const fall = leseKvdt(
        baueTestdatei([
          {
            ...schein('2026-4', []),
            leistungen: [
              { datum: '2026-10-05', gop: '03000' },
              { datum: '2026-10-20', gop: '01430' },
              { datum: '2026-11-03', gop: '32030' },
            ],
          },
        ])
      ).faelle[0]
      expect(kontakttage(fall)).toBe(1)
    })

    it('schweigt neben der 01630 — dort meldet nur die Regel zum Medikationsplan', () => {
      expect(regelnVon(hinweiseAus([...vorgeschichte(), zweiTage(['03000', '03220', '01630'])]))).toEqual([
        'MEDIKATIONSPLAN_AUSSCHLUSS',
      ])
    })
  })

  describe('INTENSIV_OHNE_BASIS und INTENSIV_AUSSCHLUSS', () => {
    it('meldet die 03221 ohne 03220', () => {
      const h = hinweiseAus([...vorgeschichte(['03000']), schein('2026-4', ['03000', '03221'])])
      // Alle Leistungen des Musterscheins liegen an einem Tag: Daneben fehlt dem Zuschlag der zweite Kontakt.
      expect(regelnVon(h).sort()).toEqual(['INTENSIV_OHNE_BASIS', 'INTENSIV_ZWEI_KONTAKTE'])
    })

    it('meldet die 03221 neben der 32779', () => {
      const h = hinweiseAus([...vorgeschichte(), schein('2026-4', ['03000', '03220', '03221', '32779'])])
      // Der Diabetes des Musterscheins samt Labor löst daneben den Hinweis auf die Kennnummer aus.
      const intensiv = h.filter((x) => x.regel.startsWith('INTENSIV'))
      expect(regelnVon(intensiv).sort()).toEqual(['INTENSIV_AUSSCHLUSS', 'INTENSIV_ZWEI_KONTAKTE'])
      expect(intensiv.find((x) => x.regel === 'INTENSIV_AUSSCHLUSS')!.angaben.neben).toBe('32779')
    })
  })

  describe('Versorgungspauschale', () => {
    // Eine der Diagnosen, für die es die 03100 gibt — sonst meldete sich bei
    // jedem Fall hier zusätzlich VSP_OHNE_DIAGNOSE.
    const hypertonie = { diagnosen: [['I10.00', 'G']] as [string, string][] }

    it('meldet Pauschalen neben der 03100 je Ziffer einzeln', () => {
      const h = hinweiseAus([...vorgeschichte(), schein('2026-4', ['03100', '03000', '03220'], hypertonie)])
      expect(regelnVon(h)).toEqual(['VSP_NEBEN_PAUSCHALEN', 'VSP_NEBEN_PAUSCHALEN'])
      expect(h.map((x) => x.gop).sort()).toEqual(['03000', '03220'])
    })

    it('meldet Pauschalen im Folgequartal der 03100, aber nicht den Zuschlag 03110', () => {
      const h = hinweiseAus([schein('2026-3', ['03100'], hypertonie), schein('2026-4', ['03000', '03110'])])
      expect(regelnVon(h)).toEqual(['VSP_FOLGEQUARTAL'])
      expect(h[0].angaben.bezug).toBe('2026-3')
    })

    it('meldet den Zuschlag 03110 ohne 03100 im Vorquartal', () => {
      const h = hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03000', '03110'])])
      expect(regelnVon(h)).toEqual(['VSP_ZUSCHLAG_OHNE_BASIS'])
    })

    it('meldet die 03100 außerhalb der Altersgrenzen', () => {
      const h = hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03100'], { geburtsdatum: '1950-01-01', ...hypertonie })])
      expect(regelnVon(h)).toEqual(['VSP_ALTER'])
    })

    it('meldet praxisweit zu viele Zuschläge 03110', () => {
      const personen = ['1', '2', '3']
      const h = hinweiseAus([
        ...personen.map((p) => schein('2026-3', ['03100'], { patientennummer: p, ...hypertonie })),
        // 8 % von drei Fällen, kaufmännisch gerundet: kein Zuschlag. Abgerechnet: zwei.
        schein('2026-4', ['03110'], { patientennummer: '1' }),
        schein('2026-4', ['03110'], { patientennummer: '2' }),
      ])
      const praxis = h.filter((x) => x.patientennummer === '')
      expect(praxis.map((x) => x.regel)).toEqual(['VSP_ZUSCHLAG_QUOTE'])
      expect(praxis[0].angaben).toMatchObject({ anzahl: 2, faelle: 3, grenze: 0 })
    })

    it('rundet die Höchstzahl der Zuschläge kaufmännisch: ab sieben Fällen einer', () => {
      const mit = (faelle: number, zuschlaege: number) =>
        hinweiseAus([
          ...Array.from({ length: faelle }, (_, i) => schein('2026-3', ['03100'], { patientennummer: String(i + 1), ...hypertonie })),
          ...Array.from({ length: zuschlaege }, (_, i) => schein('2026-4', ['03110'], { patientennummer: String(i + 1) })),
        ]).filter((x) => x.regel === 'VSP_ZUSCHLAG_QUOTE')
      expect(mit(7, 1)).toEqual([])
      expect(mit(6, 1)).toHaveLength(1)
      expect(mit(19, 2)).toEqual([]) // 1,52 → 2
      expect(mit(18, 2)).toHaveLength(1) // 1,44 → 1
    })

    it('meldet weitere Ausschlüsse im selben Quartal — 03030, 01630, Akupunktur', () => {
      const h = hinweiseAus([...vorgeschichte(), schein('2026-4', ['03100', '03030', '01630', '30790', '03230'], hypertonie)])
      expect(h.filter((x) => x.regel === 'VSP_NEBEN_PAUSCHALEN').map((x) => x.gop).sort()).toEqual(['01630', '03030', '30790'])
    })

    it('meldet im Folgequartal auch Verwaltungskomplex und 03030 — aber nicht die Zuschläge 03008 und 03020', () => {
      const h = hinweiseAus([schein('2026-3', ['03100'], hypertonie), schein('2026-4', ['01430', '03030', '03008', '03020', '03230'])])
      expect(h.filter((x) => x.regel === 'VSP_FOLGEQUARTAL').map((x) => x.gop).sort()).toEqual(['01430', '03030'])
    })

    it('meldet, was am Tag der 03100 nicht daneben stehen darf — an einem anderen Tag nicht', () => {
      const amTag = hinweiseAus([...vorgeschichte(), schein('2026-4', ['03100', '03360'], hypertonie)])
      expect(amTag.filter((x) => x.regel === 'VSP_AM_SELBEN_TAG').map((x) => x.gop)).toEqual(['03360'])
      const spaeter = hinweiseAus([
        ...vorgeschichte(),
        schein('2026-4', ['03100'], { ...hypertonie, leistungen: [{ datum: '2026-10-05', gop: '03100' }, { datum: '2026-11-12', gop: '03360' }] }),
      ])
      expect(regelnVon(spaeter)).not.toContain('VSP_AM_SELBEN_TAG')
    })

    it('meldet Fallbesprechung und Hilfekonferenz (37550, 37650, 37655) am Tag der 03100', () => {
      const amTag = hinweiseAus([...vorgeschichte(), schein('2026-4', ['03100', '37550', '37650', '37655'], hypertonie)])
      expect(amTag.filter((x) => x.regel === 'VSP_AM_SELBEN_TAG').map((x) => x.gop).sort()).toEqual(['37550', '37650', '37655'])
    })

    it('meldet die 03100 ohne eine der vorgesehenen gesicherten Diagnosen', () => {
      const mit = (diagnosen: [string, string][]) => regelnVon(hinweiseAus([...vorgeschichte(), schein('2026-4', ['03100'], { diagnosen })]))
      expect(mit([['E11.90', 'G']])).toEqual(['VSP_OHNE_DIAGNOSE']) // Diabetes gehört nicht dazu
      expect(mit([['I10.00', 'V']])).toEqual(['VSP_OHNE_DIAGNOSE']) // nur Verdacht
      expect(mit([['I10.01', 'G']])).toEqual(['VSP_OHNE_DIAGNOSE']) // mit hypertensiver Krise
      for (const icd of ['I10.00', 'I10.90', 'E78.0', 'E78.5', 'E03.9', 'E06.3', 'M10.07']) expect(mit([[icd, 'G']]), icd).toEqual([])
    })
  })

  describe('GESPRAECH_BUDGET', () => {
    it('meldet praxisweit die Überschreitung in Punkten', () => {
      const h = hinweiseAus([
        schein('2026-3', ['03000']),
        // Zwei Fälle → Budget 128 Punkte. Zwei Gespräche = 256 Punkte.
        { ...schein('2026-4', ['03000']), leistungen: [{ datum: '2026-10-05', gop: '03000' }, { datum: '2026-10-05', gop: '03230', anzahl: 2 }] },
        schein('2026-4', ['03000'], { patientennummer: '2' }),
      ])
      const praxis = h.filter((x) => x.patientennummer === '')
      expect(praxis.map((x) => x.regel)).toEqual(['GESPRAECH_BUDGET'])
      expect(praxis[0].punkte).toBe(128)
      expect(praxis[0].angaben).toMatchObject({ anzahl: 2, faelle: 2, grenze: 1 })
    })

    it('schweigt innerhalb des Budgets', () => {
      const h = hinweiseAus([
        schein('2026-3', ['03000']),
        schein('2026-4', ['03000', '03230']),
        schein('2026-4', ['03000'], { patientennummer: '2' }),
      ])
      expect(h.filter((x) => x.patientennummer === '')).toEqual([])
    })
  })

  it('prüft nur die gewählten Quartale', () => {
    const h = hinweiseAus([schein('2026-2', ['03000']), schein('2026-3', ['03000', '03000']), schein('2026-4', ['03000'])])
    expect(h).toEqual([])
    expect(regelnVon(hinweiseAus([schein('2026-3', ['03000', '03000'])], ['2026-3']))).toEqual(['VP_MEHRFACH'])
  })
})

describe('Was ein Hinweis enthält', () => {
  it('nicht mehr als Nummer, Quartal, Ziffer und Zählwerte', () => {
    const hinweise = hinweiseAus([
      ...vorgeschichte(),
      schein('2026-4', ['03000', '03221', '03230'], { name: 'Testperson', diagnosen: [['E11.90', 'G'], ['F43.2', 'G']] }),
    ])
    expect(hinweise.length).toBeGreaterThan(0)
    const erlaubt = ['anzahl', 'tage', 'quartale', 'faelle', 'grenze', 'bezug', 'neben']
    for (const roh of hinweise) {
      // Auf dem Rechner trägt ein Hinweis zusätzlich die Leistungstage; an den Server geht er ohne sie (leistungstage.ts).
      const h = ohneTage(roh)
      expect(Object.keys(h).sort()).toEqual(['angaben', 'gop', 'patientennummer', 'punkte', 'quartal', 'regel', 'schluessel'])
      expect(JSON.stringify(h)).not.toMatch(/\d{4}-\d{2}-\d{2}/)
      for (const schluessel of Object.keys(h.angaben)) expect(erlaubt, h.regel).toContain(schluessel)
      // Kein ICD-Kode und kein Name darf in den Hinweis geraten sein.
      expect(JSON.stringify(h)).not.toMatch(/E11|I10|I25|F43|Testperson/)
    }
  })
})

describe('Gründe', () => {
  it('sind eine feste Liste ohne Freitext', () => {
    expect(GRUENDE.length).toBeGreaterThan(2)
  })
})
