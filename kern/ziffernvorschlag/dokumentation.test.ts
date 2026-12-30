import { describe, expect, it } from 'vitest'
import { DOKU_GRENZEN, dokumentation, istDokufrage, pruefregelnZu } from './dokumentation'
import { normalisiere } from './ebmsuche'

const abschnitt = (gop: string, art: string) => dokumentation(gop, 'kvwl')?.abschnitte.find((a) => a.art === art)

describe('Dokumentationshilfe: was zu einer Ziffer in die Akte gehört', () => {
  it('liest den obligaten Leistungsinhalt aus dem Wortlaut der Legende', () => {
    const d = dokumentation('03230', 'kvwl')
    expect(d?.gop).toBe('03230')
    const erbracht = d?.abschnitte.find((a) => a.art === 'erbracht')
    expect(erbracht?.punkte.length).toBeGreaterThan(0)
    expect(erbracht?.punkte.join(' ')).toMatch(/Gespräch/)
    expect(erbracht?.quelle).toMatch(/Legende|EBM/)
  })

  it('leitet aus einer Mindestdauer der Legende ab, dass die Dauer in die Akte gehört', () => {
    const dauer = abschnitt('03230', 'dauer')
    expect(dauer?.punkte.join(' ')).toMatch(/10 Minuten/)
    expect(dauer?.punkte.join(' ')).toContain('gehört deshalb in die Akte')
    expect(abschnitt('03220', 'dauer')).toBeUndefined()
  })

  it('nennt zu Impfziffern die Charge aus dem Regelwerk', () => {
    expect(abschnitt('89111', 'pruefung')?.punkte.join(' ')).toMatch(/Charge/)
  })

  it('nimmt Prüfregeln nur, wenn ihre Fundstelle die Ziffer nennt', () => {
    for (const gop of ['03220', '03230', '01732', '35110']) {
      for (const r of pruefregelnZu(gop)) expect(r.kategorie).toBe('PRUEFEN')
    }
  })

  it('erfindet nichts: Jeder Punkt stammt aus Legende oder Regelwerk, jede Ziffer muss es geben', () => {
    expect(dokumentation('03999', 'kvwl')).toBeNull()
    const d = dokumentation('03220', 'kvwl')
    expect(d?.fundstelle).toMatch(/03220/)
    for (const a of d?.abschnitte ?? []) {
      expect(a.punkte.length).toBeGreaterThan(0)
      expect(a.quelle.length).toBeGreaterThan(0)
    }
    expect(DOKU_GRENZEN).toMatch(/Akte|Legende/)
  })

  it('erkennt Fragen nach der Dokumentation — und nur die', () => {
    for (const f of ['Was gehört für die 03220 in die Akte?', 'Was muss ich für die 03230 dokumentieren?', 'Was muss bei der 01732 aufgeschrieben werden?']) expect(istDokufrage(normalisiere(f)), f).toBe(true)
    for (const f of ['Wie viele Minuten hat die 03230?', 'Was schließt die 03220 aus?']) expect(istDokufrage(normalisiere(f)), f).toBe(false)
  })
})
