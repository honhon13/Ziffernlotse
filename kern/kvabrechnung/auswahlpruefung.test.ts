import { describe, expect, it } from 'vitest'
import { AUSWAHLREGELN, nurVonArzt, pruefeAuswahl, pruefeZiffer, type Person } from './auswahlpruefung'
import { REGELN, hoechstzahl } from './regeln'
import type { Fall, Quartal } from './typen'

/** Die Zifferneingabe lässt nur zu, was EBM und KVWL erlauben — soweit eine Auswahl ohne Patienten das zeigt. */

const TAG = '2026-11-27'
const auswahl = (...gops: (string | [string, number])[]) => pruefeAuswahl(gops.map((g) => (typeof g === 'string' ? { gop: g, anzahl: 1 } : { gop: g[0], anzahl: g[1] })), TAG)
const gesperrt = (...gops: (string | [string, number])[]) => auswahl(...gops).sperren.map((s) => s.text)

describe('Einzelne Ziffer', () => {
  it('lässt Ziffern des EBM und des KVWL-Verzeichnisses zu', () => {
    for (const gop of ['03230', '03000', '03003', '01732', '33042', '32030', '40110', '89111']) expect(pruefeZiffer(gop), gop).toEqual({})
  })

  it('sperrt, was es im EBM nicht gibt', () => {
    expect(pruefeZiffer('03999').sperre).toMatch(/gibt es im EBM \d\/\d{4} nicht/)
    expect(pruefeZiffer('0323').sperre).toContain('keine Ziffer')
    expect(pruefeZiffer('abcde').sperre).toContain('keine Ziffer')
  })

  it('sperrt Kapitel anderer Fachgruppen mit ihrem Namen', () => {
    expect(pruefeZiffer('13250').sperre).toContain('Kapitel 13 des EBM (fachärztliche Innere Medizin)')
    expect(pruefeZiffer('04003').sperre).toContain('Kinder- und Jugendmedizin')
    expect(pruefeZiffer('26310').sperre).toContain('Urologie')
    // Arztgruppenübergreifende Kapitel bleiben offen.
    for (const gop of ['01100', '02300', '30700', '35100']) expect(pruefeZiffer(gop).sperre, gop).toBeUndefined()
  })

  it('lässt eine unbekannte regionale Nummer zu, sagt aber, dass sie nicht nachprüfbar ist', () => {
    const urteil = pruefeZiffer('91215')
    expect(urteil.sperre).toBeUndefined()
    expect(urteil.hinweis).toContain('nicht im hinterlegten Verzeichnis der KVWL')
  })
})

describe('Auswahl für einen Kontakt', () => {
  it('lässt übliche Auswahlen der Hausarztpraxis durch', () => {
    for (const gops of [['03003', '03220', '03230'], ['03004', '33042'], ['03000', '01732', '01746'], ['03005', '03360', '03362'], ['01410', '03230'], [['03230', 3]], ['03003', '89111'], ['01430']] as (string | [string, number])[][]) {
      expect(gesperrt(...gops), JSON.stringify(gops)).toEqual([])
    }
  })

  it('verhindert Ziffern, die sich laut Legende ausschließen', () => {
    // Im Behandlungsfall nicht nebeneinander.
    expect(gesperrt('03003', '02300', '02310')[0]).toMatch(/zusammen mit/)
    // In derselben Sitzung nicht nebeneinander — mit dem Ausweg.
    const sitzung = gesperrt('03003', '33042', '33043')
    expect(sitzung).toHaveLength(1)
    expect(sitzung[0]).toContain('derselben Sitzung')
    expect(sitzung[0]).toContain('getrennt eintragen')
    // Handgeschriebene Regeln greifen ebenso.
    expect(gesperrt('03003', '03230', '35100')[0]).toContain('35100')
    expect(gesperrt('03003', '03220', '03100').length).toBeGreaterThan(0)
  })

  it('verhindert mehr als die Höchstzahl', () => {
    expect(gesperrt('03003', ['02300', 2])[0]).toMatch(/02300/)
    expect(gesperrt(['03003', 2]).length).toBeGreaterThan(0)
    expect(gesperrt('03003', '03004').length).toBeGreaterThan(0)
    expect(gesperrt('03003', ['33042', 3])[0]).toMatch(/33042/)
    expect(gesperrt('03003', ['33042', 2])).toEqual([])
  })

  it('sperrt keinen Zuschlag, nur weil seine Grundleistung an einem anderen Tag steht', () => {
    // 03221 beim zweiten Kontakt, 01746 nach einer früheren 01732: Das prüft die Probeabrechnung.
    expect(gesperrt('03221')).toEqual([])
    expect(gesperrt('03110')).toEqual([])
  })

  it('urteilt nicht über Alter, Diagnosen oder Vorgeschichte', () => {
    // Ohne Diagnose, ohne Geburtsdatum — das weiß die Zifferneingabe nicht.
    expect(gesperrt('03003', '03220', '03221')).toEqual([])
    expect(gesperrt('03003', '01731')).toEqual([])
    expect(gesperrt('03005', '03360')).toEqual([])
  })

  it('nennt jeden Einwand einmal und meldet die fremde Ziffer mit', () => {
    const urteil = auswahl('03003', '13250', '91215', '02300', '02310')
    expect(urteil.sperren.filter((s) => s.gop === '13250')).toHaveLength(1)
    expect(urteil.sperren.some((s) => /zusammen mit/.test(s.text))).toBe(true)
    expect(urteil.hinweise.map((h) => h.gop)).toEqual(['91215'])
    expect(new Set(urteil.sperren.map((s) => s.text)).size).toBe(urteil.sperren.length)
  })

  it('führt nur Regeln, die es gibt und die rot sind oder für dieselbe Sitzung gelten', () => {
    for (const id of AUSWAHLREGELN) {
      const regel = REGELN.find((r) => r.id === id)
      expect(regel, id).toBeDefined()
      expect(regel!.kategorie === 'ENTFERNEN' || id === 'EBM_AUSSCHLUSS_SITZUNG', id).toBe(true)
    }
  })
})

describe('Mit gewählter Person: Höchstzahlen im Quartal', () => {
  const fall = (quartal: Quartal, leistungen: [string, string, number?][], kostentraeger: string[] = ['1']): Fall => ({
    patientennummer: '4711',
    quartal,
    geburtsdatum: null,
    geschlecht: null,
    kostentraeger,
    scheine: 1,
    diagnosen: [],
    leistungen: leistungen.map(([datum, gop, anzahl]) => ({ datum, gop, anzahl: anzahl ?? 1 })),
  })
  const person = (faelle: Fall[]): Person => ({ bezeichnung: 'Muster, Anna', fall: (q) => faelle.find((f) => f.quartal === q) })
  const pruefe = (p: Person, ...gops: string[]) => pruefeAuswahl(gops.map((gop) => ({ gop, anzahl: 1 })), TAG, p)

  it('sperrt eine Ziffer „einmal im Behandlungsfall“, die im Quartal schon steht — mit Tag und Anzahl', () => {
    const p = person([fall('2026-4', [['2026-10-06', '03220'], ['2026-10-06', '03000']])])
    const u = pruefe(p, '03220')
    expect(u.sperren.map((s) => s.text)).toEqual([
      'Höchstzahl erreicht: Bei Muster, Anna steht die 03220 im Quartal 4/2026 schon 1-mal (06.10.2026). Sie ist höchstens einmal im Behandlungsfall berechnungsfähig — mit dieser Auswahl wären es 2.',
    ])
  })

  it('zählt je Arzt: Leistungen einer anderen LANR aus der Praxisdatei zählen nicht mit', () => {
    const f = fall('2026-4', [['2026-10-06', '03220'], ['2026-10-07', '33042'], ['2026-10-08', '33042']])
    f.leistungen[0].lanr = '999999900'
    f.leistungen[1].lanr = '345678805'
    const p = person([f])
    // Über die ganze Praxis wäre die 03220 gesperrt — für den eigenen Arzt nicht.
    expect(pruefe(p, '03220').sperren).toHaveLength(1)
    const eigen = nurVonArzt(p, ['345678805'])
    expect(pruefe(eigen, '03220').sperren).toEqual([])
    // Eigene Leistung und eine ohne Arztnummer zählen: zweimal 33042 steht schon.
    expect(pruefe(eigen, '33042').sperren).toHaveLength(1)
    expect(nurVonArzt(p, [])).toBe(p)
    expect(eigen.fall('2026-3')).toBeUndefined()
  })

  it('zählt die Versichertenpauschale über alle Altersklassen', () => {
    const p = person([fall('2026-4', [['2026-10-06', '03004']])])
    expect(pruefe(p, '03004').sperren[0].text).toContain('Versichertenpauschale 03000')
  })

  it('zeigt den Stand, solange die Grenze nicht überschritten ist', () => {
    const p = person([fall('2026-4', [['2026-10-06', '33042']])])
    const u = pruefe(p, '33042')
    expect(u.sperren).toEqual([])
    expect(u.hinweise.map((h) => h.text)).toContain('Bei Muster, Anna steht die 33042 im Quartal 4/2026 schon 1-mal (06.10.2026); mit dieser Auswahl 2 von 2 (höchstens zweimal im Behandlungsfall).')
    const zweimal = person([fall('2026-4', [['2026-10-06', '33042'], ['2026-11-02', '33042']])])
    expect(pruefe(zweimal, '33042').sperren).toHaveLength(1)
  })

  it('zählt „am Behandlungstag“ nur am gewählten Tag', () => {
    expect(pruefe(person([fall('2026-4', [['2026-11-02', '02300']])]), '02300').sperren).toEqual([])
    expect(pruefe(person([fall('2026-4', [[TAG, '02300']])]), '02300').sperren[0].text).toContain('am 27.11.2026 schon 1-mal')
  })

  it('zählt „im Krankheitsfall“ über dieses und die drei Quartale davor', () => {
    const h = hoechstzahl('01438')!
    expect(h.bezug).toBe('k')
    const frueher = Array.from({ length: h.hoechstens }, (_, i) => fall(`2026-${i + 1}` as Quartal, [[`2026-0${3 * i + 1}-15`, '01438']]))
    expect(pruefe(person(frueher.slice(0, h.hoechstens - 1)), '01438').sperren).toEqual([])
    expect(pruefe(person(frueher), '01438').sperren[0].text).toContain('im Krankheitsfall (1/2026 bis 4/2026)')
  })

  it('zählt bei einem Kassenwechsel im Quartal nicht (zwei Behandlungsfälle)', () => {
    expect(pruefe(person([fall('2026-4', [['2026-10-06', '03220']], ['1', '2'])]), '03220').sperren).toEqual([])
  })

  it('ohne Person bleibt alles wie bisher, und Ziffern ohne Höchstzahl zählen nicht', () => {
    expect(pruefeAuswahl([{ gop: '03220', anzahl: 1 }], TAG).sperren).toEqual([])
    const p = person([fall('2026-4', [['2026-10-06', '03230', 5]])])
    expect(pruefe(p, '03230')).toEqual({ sperren: [], hinweise: [] })
  })

  it('meldet eine Auswahl, die schon für sich zu viel ist, nur einmal', () => {
    const u = pruefeAuswahl([{ gop: '03220', anzahl: 2 }], TAG, person([]))
    expect(u.sperren).toHaveLength(1)
  })
})
