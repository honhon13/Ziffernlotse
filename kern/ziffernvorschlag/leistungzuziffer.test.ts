import { describe, expect, it } from 'vitest'
import { istEbmZiffer } from './ebmzeiten'
import { legende } from './ebmsuche'
import { MAX_TREFFER, istLeistungsbeschreibung, koennteLeistungSein, ordneZu, type Leistungslage } from './leistungzuziffer'

const lage = (anders: Partial<Leistungslage> = {}): Leistungslage => ({ region: 'kvwl', tag: '2027-01-12', alter: null, heute: [], auswahl: [], ...anders })
const teil = (beschreibung: string, stelle = 0, l = lage()) => ordneZu(beschreibung, l).teile[stelle]
const erste = (beschreibung: string, l = lage()) => ordneZu(beschreibung, l).teile.map((t) => t.treffer[0]?.gop ?? null)

describe('Von der Leistung zur Ziffer: die Beschreibung zerlegen', () => {
  it('trennt Leistungen an Komma, Strichpunkt, Zeilenwechsel und Plus', () => {
    expect(ordneZu('Hausbesuch, 20 Minuten Gespräch; Wundversorgung\nLungenfunktion + Check-up', lage()).teile.map((t) => t.text)).toEqual(['Hausbesuch', '20 Minuten Gespräch', 'Wundversorgung', 'Lungenfunktion', 'Check-up'])
  })

  it('trennt an „und“ und „mit“ nur, wenn jede Seite für sich eine Leistung ist', () => {
    expect(ordneZu('Hausbesuch mit Wundversorgung und 10 min Gespräch', lage()).teile.map((t) => t.text)).toEqual(['Hausbesuch', 'Wundversorgung', '10 min Gespräch'])
    // „und Botox“ trifft nichts: Der Teil bleibt beisammen und wird als Ganzes gesucht.
    expect(ordneZu('Wundversorgung und Botox', lage()).teile).toHaveLength(1)
  })

  it('erkennt eine Beschreibung — und lässt Fragen Fragen sein', () => {
    expect(istLeistungsbeschreibung('Hausbesuch, 20 Minuten Gespräch, Wundversorgung', 'kvwl')).toBe(true)
    expect(istLeistungsbeschreibung('Gespräch 20 Minuten', 'kvwl')).toBe(true)
    expect(istLeistungsbeschreibung('2x Infusion', 'kvwl')).toBe(true)
    for (const frage of ['Was ist die Palliativziffer?', 'Palliativziffer', 'Wie viele Minuten braucht das problemorientierte Gespräch', 'Geht die 03230 neben der 35110?', 'Und wie oft?', 'Welche Ziffern gibt es ab 35 Jahren', 'Noch eine Frage', 'Hausbesuch, wie oft geht der']) {
      expect(istLeistungsbeschreibung(frage, 'kvwl'), frage).toBe(false)
    }
  })
})

describe('Von der Leistung zur Ziffer: ein Feld für Fragen und Beschreibungen', () => {
  it('bietet „Als Leistung zuordnen“ bei Stichwörtern an, die keine sichere Beschreibung sind', () => {
    for (const wort of ['Hausbesuch', 'Wundversorgung', 'Palliativziffer']) {
      expect(istLeistungsbeschreibung(wort, 'kvwl'), wort).toBe(false)
      expect(koennteLeistungSein(wort, 'kvwl'), wort).toBe(true)
    }
  })

  it('bietet es bei Fragen und bei Text ohne Treffer nicht an', () => {
    for (const frage of ['Was ist die Palliativziffer?', 'Wie oft geht der Hausbesuch', 'Geht die 03230 neben der 35110?', 'Botox']) expect(koennteLeistungSein(frage, 'kvwl'), frage).toBe(false)
  })
})

describe('Von der Leistung zur Ziffer: zuordnen nach dem Wortlaut', () => {
  it('ordnet Hausbesuch, Gespräch und Wundversorgung je einer Ziffer zu', () => {
    expect(erste('Hausbesuch, 20 Minuten Gespräch, Wundversorgung')).toEqual(['01410', '03230', '02300'])
  })

  it('bietet je Leistung höchstens drei Ziffern zur Wahl und nennt weitere nur mit Namen', () => {
    const t = teil('Hausbesuch')
    expect(t.treffer.map((x) => x.gop)).toEqual(['01410', '01411', '01412'])
    expect(t.treffer).toHaveLength(MAX_TREFFER)
    expect(t.weitere.map((w) => w.gop)).toContain('01413')
  })

  it('nimmt Alltagswörter: genäht, Lungenfunktion, Check-up, Langzeit-Blutdruck', () => {
    expect(erste('Wunde genäht, Lungenfunktion, Check-up, Langzeit-Blutdruck')).toEqual(['02301', '03330', '01732', '03324'])
  })

  it('stellt die Leistung selbst vor ihre Bestandteile in anderen Ziffern', () => {
    // „Infusion“ steht auch im Reanimationskomplex — gemeint ist die Infusion.
    expect(teil('Infusion').treffer[0].gop).toBe('02100')
  })

  it('nennt jede zugeordnete Ziffer mit dem, was die Legende verlangt, und der Fundstelle', () => {
    for (const t of ordneZu('Hausbesuch, 20 Minuten Gespräch, Wundversorgung', lage()).teile) {
      for (const x of t.treffer) {
        expect(legende(x.gop, 'kvwl'), x.gop).toBeDefined()
        expect(istEbmZiffer(x.gop, '2027-1'), x.gop).toBe(true)
        expect(x.fakten.fundstelle).toContain(x.gop)
      }
    }
    expect(teil('20 Minuten Gespräch').treffer[0].fakten.obligat).toContain('Gespräch von mindestens 10 Minuten Dauer')
  })

  it('lässt eine genannte Ziffer gelten, wie sie dasteht', () => {
    const z = ordneZu('03230 2x, 01410', lage())
    expect(z.teile.map((t) => [t.treffer[0].gop, t.treffer[0].anzahl])).toEqual([['03230', 2], ['01410', 1]])
  })

  it('bietet bei Impfziffern die Fassungen je Dosis einzeln an', () => {
    const t = teil('Tetanusimpfung').treffer[0]
    expect(t.gop).toBe('89124')
    expect(t.varianten.map((v) => v.gop)).toContain('89124A')
    expect(t.varianten.every((v) => legende(v.gop, 'kvwl'))).toBe(true)
  })
})

describe('Von der Leistung zur Ziffer: Minuten', () => {
  it('rechnet genannte Minuten gegen „je vollendete 10 Minuten“', () => {
    const t = teil('20 Minuten Gespräch').treffer[0]
    expect(t).toMatchObject({ gop: '03230', anzahl: 2, einwand: null })
    expect(t.rechnung).toBe('20 Minuten genannt, die Ziffer zählt je vollendete 10 Minuten')
    expect(teil('Gespräch 35 min').treffer[0].anzahl).toBe(3)
    expect(teil("Gespräch 10'").treffer[0].anzahl).toBe(1)
  })

  it('meldet eine nicht erreichte Mindestdauer als Einwand — ohne die Ziffer zu verschweigen', () => {
    const t = teil('5 Minuten Gespräch').treffer[0]
    expect(t.gop).toBe('03230')
    expect(t.einwand).toBe('Die Legende verlangt mindestens 10 Minuten — genannt sind 5.')
    expect(teil('Psychosomatisches Gespräch 10 Minuten').treffer.every((x) => x.einwand?.includes('mindestens 15 Minuten'))).toBe(true)
    expect(teil('Psychosomatisches Gespräch 20 Minuten').treffer.map((x) => [x.gop, x.einwand])).toEqual([['35100', null], ['35110', null]])
  })

  it('zeigt einen Zuschlag ohne seine Grundleistung nur mit Namen', () => {
    // Die 01952 (Zuschlag zur Substitution) hat auch ein „Gespräch“ — in einer Hausarztsprechstunde ist die 03230 gemeint.
    const t = teil('20 Minuten Gespräch')
    expect(t.treffer.map((x) => x.gop)).toEqual(['03230'])
    expect(t.weitere.map((w) => w.gop)).toContain('01952')
  })
})

describe('Von der Leistung zur Ziffer: was nicht passt, steht da', () => {
  it('lässt einen Teil ohne Treffer stehen, statt ihn wegzulassen', () => {
    const z = ordneZu('Hausbesuch, Fäden gezogen, Botox', lage())
    expect(z.teile.map((t) => [t.text, t.treffer.length > 0])).toEqual([['Hausbesuch', true], ['Fäden gezogen', false], ['Botox', false]])
    expect(z.teile[1].unbekannt).toEqual(['faeden', 'gezogen'])
  })

  it('nennt Ausschlüsse zwischen den zugeordneten Ziffern aus der Tabelle des Regelwerks', () => {
    expect(ordneZu('Geriatrisches Assessment, Demenztest', lage()).ausschluesse).toEqual(['**03360** und **03242**: laut EBM nicht nebeneinander im selben Behandlungsfall (Quartal) berechnungsfähig.'])
    expect(ordneZu('Hausbesuch, Wundversorgung', lage()).ausschluesse).toEqual([])
  })

  it('nennt Ausschlüsse auch gegen das, was heute schon da steht oder in der Auswahl ist', () => {
    expect(ordneZu('Demenztest', lage({ heute: ['03360'] })).ausschluesse[0]).toContain('steht heute schon beim Patienten')
    expect(ordneZu('Demenztest', lage({ auswahl: ['03360'] })).ausschluesse[0]).toContain('steht in der Auswahl')
  })

  it('holt einen Zuschlag nach vorn, wenn seine Grundleistung dabei ist', () => {
    // Hautkrebs-Screening neben dem Check-up ist der Zuschlag 01746, allein die 01745.
    expect(erste('Check-up und Hautkrebsscreening')).toEqual(['01732', '01746'])
    expect(ordneZu('Check-up und Hautkrebsscreening', lage()).ausschluesse).toEqual([])
    expect(erste('Hautkrebsscreening')).toEqual(['01745'])
    expect(erste('Hautkrebsscreening', lage({ heute: ['01732'] }))).toEqual(['01746'])
  })

  it('merkt an, was schon dasteht, und was am Alter scheitert', () => {
    expect(teil('Hausbesuch', 0, lage({ heute: ['01410'] })).treffer[0].schon).toBe('heute')
    expect(teil('Hausbesuch', 0, lage({ auswahl: ['01410'] })).treffer[0].schon).toBe('auswahl')
    const jung = teil('Geriatrisches Assessment', 0, lage({ alter: 30 })).treffer
    expect(jung.every((x) => x.einwand === null || x.einwand.includes('30 Jahre'))).toBe(true)
  })

  it('richtet sich nach dem EBM des Behandlungstags', () => {
    // Die 02370 gibt es erst seit 1/2027: Für einen Tag im Quartal davor ist sie gesperrt.
    expect(teil('02370', 0, lage({ tag: '2027-01-12' })).treffer[0].einwand).toBeNull()
    expect(teil('02370', 0, lage({ tag: '2026-11-12' })).treffer[0].einwand).toContain('02370')
  })
})
