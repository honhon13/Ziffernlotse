import { describe, expect, it } from 'vitest'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { belegtKontakt } from './regeln'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/**
 * Stufe 9: die Regeln zur 03221 im Zusammenspiel — was als persönlicher
 * Kontakt zählt, Kassenwechsel, zwei Kontakte am selben Tag und keine
 * widersprüchlichen Hinweise. Alle Scheine sind erfunden.
 */

const T1 = '2026-10-05'
const T2 = '2026-11-02'
const VOR: Record<string, string> = { '2026-1': '2026-02-02', '2026-2': '2026-05-04', '2026-3': '2026-08-03' }
const KHK: [string, string][] = [['I25.19', 'G']]

const am = (datum: string, ...gops: string[]): Testleistung[] => gops.map((gop) => ({ datum, gop }))
function schein(leistungen: Testleistung[], mehr: Partial<Testschein> = {}): Testschein {
  return { patientennummer: '1', quartal: '2026-4', geburtsdatum: '1950-05-05', leistungen, diagnosen: KHK, dauerdiagnosen: KHK, ...mehr }
}
/** Die Person war in den drei Vorquartalen persönlich da — die 4-3-2-Regel ist erfüllt. */
const vorher = (gops = ['03004', '03220']) => Object.entries(VOR).map(([q, tag]) => schein(am(tag, ...gops), { quartal: q }))

function intensiv(scheine: Testschein[]): string[] {
  const quartale = [...Object.keys(VOR), '2026-4']
  const dateien = quartale.map((q) => leseKvdt(baueTestdatei([...scheine.filter((s) => s.quartal === q), schein(am(VOR[q] ?? T1, '03003'), { patientennummer: '99', quartal: q, geburtsdatum: '1990-01-01', diagnosen: [['J06.9', 'G']], dauerdiagnosen: [] })])))
  return pruefe(baueBestand(dateien), ['2026-4' as never])
    .filter((h: Hinweis) => h.patientennummer === '1' && (h.regel.startsWith('INTENSIV_') || h.regel === 'CHRONIKER_REIHENFOLGE' || (h.gop === '03221' && h.regel.startsWith('VSP_'))))
    .map((h) => h.regel)
    .sort()
}

describe('Was als persönlicher Kontakt zählt', () => {
  it('Briefe, Bescheinigungen, NäPA- und Mitarbeiterbesuche, Langzeit-EKG und Fallkonferenzen sind keine Arzt-Patienten-Kontakte', () => {
    for (const gop of ['01601', '01621', '03062', '03063', '38100', '38105', '03322', '03324', '03241', '01442', '37120', '37550', '37650', '37651', '37655', '37656', '37630', '01431', '01438', '03040', '03222', '03220', '03221']) {
      expect(belegtKontakt(gop), gop).toBe(false)
    }
    // Besuch, Gespräch, Geriatrie, Impfung, Notfalldaten mit Kontakt und das KVWL-Kontaktkennzeichen schon.
    for (const gop of ['01410', '01413', '03230', '03360', '01613', '01640', '89128A', '91215', '03004']) {
      expect(belegtKontakt(gop), gop).toBe(true)
    }
  })

  it('ein NäPA-Besuch ist kein zweiter persönlicher Kontakt für die 03221', () => {
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '03062', '03221')])])).toEqual(['INTENSIV_ZWEI_KONTAKTE'])
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '03062')])])).toEqual([])
    // Die 03221 belegt ihren Kontakt nicht selbst — auf einem Telefon- oder Rezepttag fehlt er.
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '01435', '03221')])])).toEqual(['INTENSIV_ZWEI_KONTAKTE'])
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '01430', '03221')])])).toEqual(['INTENSIV_ZWEI_KONTAKTE'])
    // Ein Hausbesuch durch den Arzt ist einer.
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '01410', '03221')])])).toEqual([])
  })

  it('eine Fallbesprechung für ein Kind (37650, 37655) ist kein zweiter persönlicher Kontakt für die 03221', () => {
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '37650', '03221')])])).toEqual(['INTENSIV_ZWEI_KONTAKTE'])
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '37655', '03221')])])).toEqual(['INTENSIV_ZWEI_KONTAKTE'])
  })

  it('ein Brief oder ein Langzeit-EKG macht aus einem Tag keinen Kontakttag', () => {
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '01601')])])).toEqual([])
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '03324')])])).toEqual([])
  })
})

describe('Zwei Kontakte am selben Tag', () => {
  it('zählen, wenn die Datei verschiedene Uhrzeiten führt', () => {
    const zweimal = schein([
      { datum: T1, gop: '03004', uhrzeit: '0815' },
      { datum: T1, gop: '03220', uhrzeit: '0815' },
      { datum: T1, gop: '03230', uhrzeit: '1630' },
      { datum: T1, gop: '03221', uhrzeit: '1630' },
    ])
    expect(intensiv([...vorher(), zweimal])).toEqual([])
  })

  it('ohne Uhrzeiten ist es ein Kontakt', () => {
    expect(intensiv([...vorher(), schein(am(T1, '03004', '03220', '03230', '03221'))])).toEqual(['INTENSIV_ZWEI_KONTAKTE'])
  })

  it('zum Nachtragen der 03221 reichen sie nicht — dafür braucht es zwei Tage', () => {
    const zweimal = schein([
      { datum: T1, gop: '03004', uhrzeit: '0815' },
      { datum: T1, gop: '03220', uhrzeit: '0815' },
      { datum: T1, gop: '03230', uhrzeit: '1630' },
    ])
    expect(intensiv([...vorher(), zweimal])).toEqual([])
  })
})

describe('Keine widersprüchlichen Hinweise', () => {
  it('schlägt die 03221 nicht vor, wenn die 03220 selbst gestrichen wird', () => {
    // 03220 neben Akupunktur (30.7): Die 03220 fällt — und mit ihr der Vorschlag für die 03221.
    expect(intensiv([...vorher(), schein([...am(T1, '03004', '03220'), ...am(T2, '03230', '30790')])])).not.toContain('INTENSIV_FEHLT')
    // Nur ein Quartal davor geladen und dort nichts: Kontinuität fehlt, die 03220 fällt.
    const ohneVorgeschichte = [schein(am(VOR['2026-3'], '03004'), { quartal: '2026-3', diagnosen: [['J06.9', 'G']], dauerdiagnosen: [] })]
    expect(intensiv([...ohneVorgeschichte, schein([...am(T1, '03004', '03220'), ...am(T2, '03230')])])).not.toContain('INTENSIV_FEHLT')
  })

  it('meldet die 03221 im Folgequartal der 03100 nur einmal', () => {
    const vsp = schein(am(VOR['2026-3'], '03100'), { quartal: '2026-3', geburtsdatum: '1970-05-05' })
    const jetzt = schein([...am(T1, '03230'), ...am(T2, '03230', '03221')], { geburtsdatum: '1970-05-05' })
    expect(intensiv([vsp, jetzt])).toEqual(['VSP_FOLGEQUARTAL'])
  })

  it('schweigt bei einem Kassenwechsel im Quartal', () => {
    const erste = schein(am(T1, '03004', '03220'), { kostentraeger: '101111111' })
    const zweite = schein(am(T2, '03004', '03221'), { kostentraeger: '102222222' })
    expect(intensiv([...vorher(), erste, zweite])).toEqual([])
  })
})
