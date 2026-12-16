import { describe, expect, it } from 'vitest'
import {
  anonymePatienten,
  anonymerName,
  bestandVon,
  istAnonymerPatient,
  leererStand,
  leseLokalenStand,
  loescheEintrag,
  neueAnonymeKennung,
  personenfall,
  quartalsbild,
  quartalsgrenzen,
  setzeZurueck,
  tagesbild,
  trageEin,
  uebernehmeAbrechnung,
  vorschaubasis,
  zeitVon,
} from './lokal'

/** Die Zifferneingabe des Programms: ein Objekt statt einer Datenbank. */

const zaehler = () => {
  let n = 0
  return () => `id-${++n}`
}
const posten = (gop: string, anzahl = 1, pruefzeitMinuten = 10) => ({ gop, bezeichnung: `Ziffer ${gop}`, anzahl, pruefzeitMinuten, eignung: 'TAG_UND_QUARTAL' as const })

describe('Lokaler Stand der Zifferneingabe', () => {
  it('kennt die Grenzen eines Quartals', () => {
    expect(quartalsgrenzen('2026-4')).toEqual({ beginn: '2026-10-01', ende: '2026-12-31' })
    expect(quartalsgrenzen('2024-1')).toEqual({ beginn: '2024-01-01', ende: '2024-03-31' })
  })

  it('trägt ein, rechnet Tag, Monat und Quartal und löscht einzelne Einträge', () => {
    let stand = trageEin(leererStand(), '2026-11-27', [posten('03230', 3), posten('01100', 1, 0)], zaehler())
    stand = trageEin(stand, '2026-10-05', [posten('03230', 2)], () => 'okt')
    const bild = quartalsbild(stand, '2026-4', '2026-11-28')
    expect(bild.stand.quartal).toBe(50)
    expect(bild.stand.tage.map((t) => [t.tag, t.tagesprofil])).toEqual([['2026-11-27', 30], ['2026-10-05', 20]])
    expect(bild.stand.monate.map((m) => [m.monat, m.quartalsprofil])).toEqual([['2026-10', 20], ['2026-11', 30]])
    expect(bild.stand.hochrechnung).toBeGreaterThan(50)
    // Ein anderes Quartal sieht davon nichts.
    expect(quartalsbild(stand, '2026-3', '2026-11-28').stand.quartal).toBe(0)
    expect(quartalsbild(loescheEintrag(stand, 'okt'), '2026-4', '2026-11-28').stand.quartal).toBe(30)
  })

  it('übersteht Speichern und Laden unverändert', () => {
    let stand = trageEin(leererStand(), '2026-11-27', [posten('03230', 3), posten('88888', 2, 5)], zaehler())
    stand = uebernehmeAbrechnung(stand, '2026-4', [{ tag: '2026-10-02', gop: '03230', anzahl: 12 }], new Date('2026-11-28T10:00:00Z'))
    expect(leseLokalenStand(JSON.parse(JSON.stringify(stand)))).toEqual(stand)
  })

  it('liest tolerant: Unbrauchbares fällt weg, der Rest bleibt', () => {
    const gut = { id: 'a', tag: '2026-11-27', gop: '03230', bezeichnung: 'Gespräch', anzahl: 1, pruefzeitMinuten: 10, eignung: 'TAG_UND_QUARTAL' }
    const gelesen = leseLokalenStand({
      eintraege: [gut, { ...gut }, { ...gut, id: 'b', tag: '2026-13-45' }, { ...gut, id: 'c', anzahl: 0 }, { ...gut, id: 'd', gop: 'ABC' }, { ...gut, id: 'e', eignung: 'IRGENDWAS' }, null, 'x'],
      zeiten: { '88888': { bezeichnung: 'Regional', pruefzeitMinuten: 5, eignung: 'KEINE' }, '03230': { bezeichnung: 'falsch', pruefzeitMinuten: 99, eignung: 'KEINE' }, kaputt: 1 },
      abrechnung: {
        '2026-4': { uebernommenAm: 'kein Datum', ziffern: [{ tag: '2026-10-02', gop: '03230', anzahl: 4 }, { tag: '2026-07-02', gop: '03230', anzahl: 4 }, { tag: '2026-10-03', gop: '0323', anzahl: 1 }] },
        unsinn: { ziffern: [] },
      },
    })
    expect(gelesen.eintraege.map((e) => e.id)).toEqual(['a'])
    // Für Ziffern des EBM gibt es keine Zeit der Praxis.
    expect(Object.keys(gelesen.zeiten)).toEqual(['88888'])
    expect(gelesen.abrechnung['2026-4']?.ziffern).toEqual([{ tag: '2026-10-02', gop: '03230', anzahl: 4 }])
    expect(Object.keys(gelesen.abrechnung)).toEqual(['2026-4'])
    for (const unsinn of [null, undefined, 7, 'text', [], { eintraege: 'nein', zeiten: [], abrechnung: 3 }]) expect(leseLokalenStand(unsinn)).toEqual(leererStand())
  })

  it('nimmt die Prüfzeit aus dem EBM und merkt sich die der Praxis für fremde Ziffern', () => {
    const stand = trageEin(leererStand(), '2026-11-27', [posten('88888', 1, 7)], zaehler())
    expect(zeitVon(stand, '88888')).toMatchObject({ pruefzeitMinuten: 7 })
    expect(zeitVon(stand, '03230')?.pruefzeitMinuten).toBeGreaterThan(0)
    // Die Versichertenpauschale ohne Altersklasse hat keine Zeit.
    expect(zeitVon(stand, '03000')).toBeUndefined()
    expect(zeitVon(stand, '77777')).toBeUndefined()
  })

  it('verbindet die Probeabrechnung mit den eigenen Einträgen', () => {
    let stand = uebernehmeAbrechnung(leererStand(), '2026-4', [{ tag: '2026-10-02', gop: '03230', anzahl: 12 }, { tag: '2026-11-20', gop: '99999', anzahl: 3 }], new Date('2026-11-21T08:00:00Z'))
    // Ein eigener Eintrag an einem abgedeckten Tag zählt nicht doppelt, einer danach schon.
    // Eingetragen vor der Übernahme: Der Eintrag vom 10.11. steht schon in der Probeabrechnung.
    stand = trageEin(stand, '2026-11-10', [posten('03230', 5)], zaehler(), new Date('2026-11-10T16:00:00Z'))
    stand = trageEin(stand, '2026-11-25', [posten('03230', 1)], zaehler(), new Date('2026-11-25T16:00:00Z'))
    const bild = quartalsbild(stand, '2026-4', '2026-11-28')
    expect(bild.verbund.abgedecktBis).toBe('2026-11-20')
    expect(bild.verbund.ueberdeckt).toBe(1)
    expect(bild.verbund.luecken).toEqual([{ gop: '99999', anzahl: 3 }])
    const minuten = zeitVon(stand, '03230')!.pruefzeitMinuten
    expect(bild.stand.quartal).toBe(12 * minuten + 10)
    expect(vorschaubasis(stand, '2026-11-25', '2026-11-28')).toMatchObject({ tagMinuten: 10, laufend: true, abgedecktBis: '2026-11-20' })
    expect(vorschaubasis(stand, 'kein Tag', '2026-11-28')).toBeNull()
    // Leere Zählwerte entfernen die Probeabrechnung des Quartals.
    expect(uebernehmeAbrechnung(stand, '2026-4', [], new Date()).abrechnung).toEqual({})
  })

  it('nimmt die Zählwerte des aktiven CON-Pakets vor den gespeicherten und zeigt jeden Tag nach Herkunft', () => {
    let stand = uebernehmeAbrechnung(leererStand(), '2026-4', [{ tag: '2026-10-02', gop: '03230', anzahl: 1 }], new Date('2026-10-03T08:00:00Z'))
    const id = zaehler()
    stand = trageEin(stand, '2026-11-20', [posten('03230', 5)], id, new Date('2026-11-20T10:00:00Z'))
    stand = trageEin(stand, '2026-11-20', [posten('03230', 2)], id, new Date('2026-11-21T09:00:00Z'))
    const paket = { art: 'paket' as const, bezeichnung: 'v02', stand: '2026-11-21T07:00:00Z', ziffern: [{ tag: '2026-11-20', gop: '03230', anzahl: 6 }] }
    const minuten = zeitVon(stand, '03230')!.pruefzeitMinuten

    const bild = quartalsbild(stand, '2026-4', '2026-11-28', paket)
    expect(bild.grundlage).toMatchObject({ art: 'paket', bezeichnung: 'v02' })
    // Die gespeicherten Zählwerte (2.10.) gelten nicht mehr, das Paket schon.
    expect(bild.stand.tage.map((t) => t.tag)).toEqual(['2026-11-20'])
    const tag = tagesbild(bild, '2026-11-20')
    // 6 aus der Datei, die 5 von vorher stehen schon darin, die 2 von danach kommen dazu.
    expect(tag).toMatchObject({ ausDatei: 6 * minuten, vonHand: 2 * minuten, minuten: 8 * minuten, abgedeckt: true })
    expect(tagesbild(bild, '2026-11-25')).toMatchObject({ minuten: 0, abgedeckt: false })
    expect(vorschaubasis(stand, '2026-11-20', '2026-11-28', paket)).toMatchObject({ tagMinuten: 8 * minuten, abgedecktBis: '2026-11-20' })

    // Ohne Paket: die gespeicherten Zählwerte.
    expect(quartalsbild(stand, '2026-4', '2026-11-28').grundlage).toMatchObject({ art: 'gespeichert' })
    // Ein Paket ohne Zählwerte für das Quartal ändert nichts.
    expect(quartalsbild(stand, '2026-4', '2026-11-28', { ...paket, ziffern: [] }).grundlage?.art).toBe('gespeichert')
    // Der Zeitpunkt übersteht Speichern und Laden.
    expect(leseLokalenStand(JSON.parse(JSON.stringify(stand))).eintraege.map((e) => e.eingetragenAm)).toEqual(['2026-11-20T10:00:00.000Z', '2026-11-21T09:00:00.000Z'])
  })

  it('setzt zurück: Einträge immer, Zählwerte auf Wunsch, Prüfzeiten nie', () => {
    let stand = trageEin(leererStand(), '2026-11-27', [posten('03230'), posten('88888', 1, 7)], zaehler())
    stand = uebernehmeAbrechnung(stand, '2026-4', [{ tag: '2026-10-02', gop: '03230', anzahl: 12 }], new Date())
    expect(bestandVon(stand)).toEqual({ eintraege: 2, abrechnungen: 1, zeiten: 1 })
    expect(bestandVon(setzeZurueck(stand, false))).toEqual({ eintraege: 0, abrechnungen: 1, zeiten: 1 })
    expect(bestandVon(setzeZurueck(stand, true))).toEqual({ eintraege: 0, abrechnungen: 0, zeiten: 1 })
    // Der alte Stand bleibt unberührt.
    expect(stand.eintraege).toHaveLength(2)
  })
})

describe('Einträge für eine gewählte Person', () => {
  const posten = { gop: '03220', bezeichnung: 'Chroniker', anzahl: 1, pruefzeitMinuten: 0, eignung: 'NUR_QUARTAL' as const }
  const datei = { patientennummer: '4711', quartal: '2026-4' as const, geburtsdatum: null, geschlecht: null, kostentraeger: ['1'], scheine: 1, diagnosen: [], leistungen: [{ datum: '2026-10-06', gop: '03000', anzahl: 1 }] }

  it('merkt sich die Patientennummer am Eintrag und liest sie wieder', () => {
    const stand = trageEin(leererStand(), '2026-11-20', [posten], zaehler(), new Date('2026-11-20T10:00:00Z'), '4711')
    expect(stand.eintraege[0].patient).toBe('4711')
    expect(leseLokalenStand(JSON.parse(JSON.stringify(stand))).eintraege[0].patient).toBe('4711')
    expect(trageEin(leererStand(), '2026-11-20', [posten], zaehler()).eintraege[0].patient).toBeUndefined()
    expect(leseLokalenStand({ eintraege: [{ ...stand.eintraege[0], patient: '<b>' }] }).eintraege[0].patient).toBeUndefined()
  })

  it('ergänzt den Fall aus der Datei um Einträge, die noch nicht in ihr stehen', () => {
    let stand = trageEin(leererStand(), '2026-11-02', [posten], zaehler(), new Date('2026-11-02T10:00:00Z'), '4711') // vor dem Stand, steht in der Datei
    stand = trageEin(stand, '2026-11-25', [posten], zaehler(), new Date('2026-11-25T10:00:00Z'), '4711') // nach dem letzten Tag der Datei
    stand = trageEin(stand, '2026-11-25', [posten], zaehler(), new Date('2026-11-25T10:00:00Z'), '0815') // andere Person
    const fall = personenfall(stand, '4711', '2026-4', datei, { abgedecktBis: '2026-11-20', stand: '2026-11-21T08:00:00Z' })
    expect(fall?.leistungen.map((l) => `${l.datum} ${l.gop}`)).toEqual(['2026-10-06 03000', '2026-11-25 03220'])
    // Ohne Datei zählt jeder eigene Eintrag; ohne alles gibt es keinen Fall.
    expect(personenfall(stand, '4711', '2026-4', undefined, null)?.leistungen).toHaveLength(2)
    expect(personenfall(stand, '9999', '2026-4', undefined, null)).toBeUndefined()
  })
})

describe('Neue Patienten, anonym angelegt', () => {
  const posten = { gop: '03220', bezeichnung: 'Chroniker', anzahl: 1, pruefzeitMinuten: 0, eignung: 'NUR_QUARTAL' as const }

  it('vergibt laufende Kennungen ohne Namen und erkennt sie wieder', () => {
    expect(neueAnonymeKennung(leererStand())).toBe('neu-1')
    let stand = trageEin(leererStand(), '2026-11-20', [posten], zaehler(), new Date('2026-11-20T10:00:00Z'), 'neu-1')
    stand = trageEin(stand, '2026-07-01', [posten], zaehler(), new Date('2026-07-01T10:00:00Z'), 'neu-2')
    stand = trageEin(stand, '2026-11-21', [posten], zaehler(), new Date('2026-11-21T10:00:00Z'), '4711')
    expect(neueAnonymeKennung(stand)).toBe('neu-3')
    expect(neueAnonymeKennung(stand, ['neu-3'])).toBe('neu-4')
    expect(istAnonymerPatient('neu-2')).toBe(true)
    expect(istAnonymerPatient('4711')).toBe(false)
    expect(anonymerName('neu-2')).toBe('Neuer Patient 2')
    expect(anonymePatienten(stand)).toEqual(['neu-2', 'neu-1'])
    expect(anonymePatienten(stand, '2026-4')).toEqual(['neu-1'])
    // Die Kennung übersteht das Speichern.
    expect(leseLokalenStand(JSON.parse(JSON.stringify(stand))).eintraege[0].patient).toBe('neu-1')
  })

  it('zählt Höchstzahlen für einen neuen Patienten nur aus den eigenen Einträgen', () => {
    let stand = trageEin(leererStand(), '2026-11-20', [posten], zaehler(), new Date('2026-11-20T10:00:00Z'), 'neu-1')
    stand = trageEin(stand, '2026-11-24', [posten], zaehler(), new Date('2026-11-24T10:00:00Z'), 'neu-1')
    const fall = personenfall(stand, 'neu-1', '2026-4', undefined, { abgedecktBis: '2026-11-30', stand: '2026-12-01T08:00:00Z' })
    // Eine CON-Datei kann einen neuen Patienten nicht kennen — seine Einträge zählen immer.
    expect(fall?.leistungen).toHaveLength(2)
  })
})

describe('Prüfzeiten je Arzt in der Zifferneingabe', () => {
  const A = '111111101'
  const B = '222222201'

  it('merkt sich den Arzt eines Eintrags und liest ihn wieder', () => {
    const stand = trageEin(leererStand(), '2026-11-27', [posten('03230', 2)], zaehler(), new Date('2026-11-27T09:00:00Z'), null, A)
    expect(stand.eintraege[0].lanr).toBe(A)
    expect(leseLokalenStand(JSON.parse(JSON.stringify(stand))).eintraege[0].lanr).toBe(A)
    // Eine unbrauchbare Arztnummer fällt weg, der Eintrag bleibt.
    expect(leseLokalenStand({ eintraege: [{ ...stand.eintraege[0], lanr: '12' }] }).eintraege[0].lanr).toBeUndefined()
  })

  it('zählt nur die Einträge des gewählten Arztes — ältere ohne Arzt bei jedem', () => {
    let stand = trageEin(leererStand(), '2026-11-27', [posten('03230', 3)], zaehler(), new Date(), null, A)
    stand = trageEin(stand, '2026-11-27', [posten('03230', 2)], zaehler(), new Date(), null, B)
    stand = trageEin(stand, '2026-11-26', [posten('03230', 1)], () => 'alt')
    expect(quartalsbild(stand, '2026-4', '2026-11-28', null, { lanr: A }).stand.quartal).toBe(40)
    expect(quartalsbild(stand, '2026-4', '2026-11-28', null, { lanr: B }).stand.quartal).toBe(30)
    expect(quartalsbild(stand, '2026-4', '2026-11-28').stand.quartal).toBe(60)
  })

  it('misst das Quartal an der Grenze des Arztes, nicht an 780 Stunden für alle', () => {
    // 600 Stunden: bei vollem Auftrag unter der Grenze, bei halbem (390 Stunden) darüber.
    const stand = trageEin(leererStand(), '2026-11-27', [posten('03230', 200, 180)], zaehler(), new Date(), null, A)
    const voll = quartalsbild(stand, '2026-4', '2026-12-31', null, { lanr: A, quartalsgrenze: 780 * 60 })
    const halb = quartalsbild(stand, '2026-4', '2026-12-31', null, { lanr: A, quartalsgrenze: 390 * 60 })
    expect(voll.stand.warnungen.some((w) => w.stufe === 'ueber' && w.text.includes('Quartalsprofil'))).toBe(false)
    expect(halb.stand.warnungen.find((w) => w.text.includes('Quartalsprofil'))?.text).toContain('390 Std.')
    expect(vorschaubasis(stand, '2026-11-28', '2026-12-31', null, { lanr: A, quartalsgrenze: 390 * 60 })?.quartalsgrenze).toBe(390 * 60)
  })

  it('nimmt für einen Arzt keine früher übernommenen Zählwerte der ganzen Praxis', () => {
    const stand = uebernehmeAbrechnung(leererStand(), '2026-4', [{ tag: '2026-10-02', gop: '03230', anzahl: 12 }], new Date('2026-11-28T10:00:00Z'))
    expect(quartalsbild(stand, '2026-4', '2026-11-28').grundlage?.art).toBe('gespeichert')
    expect(quartalsbild(stand, '2026-4', '2026-11-28', null, { lanr: A }).grundlage).toBeNull()
  })
})
