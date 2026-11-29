import { describe, expect, it } from 'vitest'
import { AUSWAHLREGELN, pruefeAuswahl, pruefeZiffer } from './auswahlpruefung'
import { REGELN } from './regeln'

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
