import { describe, expect, it } from 'vitest'
import {
  aktiviere,
  beschreibeDatei,
  filterePakete,
  filtereVergleich,
  legeAn,
  leerBestand,
  leseBestand,
  migriere,
  paketbezeichnung,
  pruefeDateien,
  quartalKurz,
  setzeErledigt,
  setzeFaelligAus,
  setzeKommentar,
  vergleiche,
  zeitraumText,
  type ConPaket,
  type Kandidat,
  type Paketbestand,
  type Vergleichsbefund,
} from './conpaket'
import { baueTestdatei } from './testhilfe'

/**
 * CON-Pakete: versionierte Uploads der letzten vier Quartale. Alle Dateien,
 * Namen und Nummern sind erfunden (`testhilfe.ts`).
 */

const kandidat = (name: string, quartal: string, mehr: Partial<Kandidat> = {}): Kandidat => ({
  name,
  groesse: 1000,
  pruefsumme: `${quartal}-${name}`.padEnd(64, '0'),
  geaendert: 0,
  kvdt: true,
  quartal,
  quartale: [quartal],
  bsnr: '999999900',
  ...mehr,
})

const vier = (bis = '2026-3', zusatz = '') => {
  const quartale = ['2025-4', '2026-1', '2026-2', '2026-3']
  const verschoben = bis === '2026-3' ? quartale : ['2026-1', '2026-2', '2026-3', '2026-4']
  return verschoben.map((q) => kandidat(`Z0100_${q}${zusatz}.CON`, q))
}

const hochladen = (bestand: Paketbestand, wann: string, mehr: { aktivieren?: boolean; kommentar?: string; bis?: string } = {}) => {
  const pruefung = pruefeDateien(vier(mehr.bis))
  if (!pruefung.ok) throw new Error(pruefung.meldung)
  return legeAn(bestand, { dateien: pruefung.dateien, kommentar: mehr.kommentar ?? '', hochgeladenVon: 'praxis', jetzt: new Date(wann), aktivieren: mehr.aktivieren ?? false })
}

const genauEineAktive = (b: Paketbestand) => b.pakete.filter((p) => p.status === 'aktiv').length === (b.pakete.length > 0 ? 1 : 0)

describe('Eine Datei beschreiben', () => {
  it('erkennt KVDT, Quartal und Betriebsstätte', () => {
    const text = baueTestdatei([
      { patientennummer: '1', quartal: '2026-3', leistungen: [{ datum: '2026-08-03', gop: '03000' }] },
      { patientennummer: '2', quartal: '2026-3', leistungen: [{ datum: '2026-08-04', gop: '03000' }] },
      // Ein Nachzügler aus dem Vorquartal: Das Quartal der Datei bleibt das, in dem die meisten Fälle stehen.
      { patientennummer: '3', quartal: '2026-2', leistungen: [{ datum: '2026-05-04', gop: '03000' }] },
    ])
    expect(beschreibeDatei(text)).toEqual({ kvdt: true, quartal: '2026-3', quartale: ['2026-2', '2026-3'], bsnr: '999999900' })
  })

  it('erkennt, was keine KVDT-Datei ist', () => {
    expect(beschreibeDatei('Hallo Welt\nnoch eine Zeile').kvdt).toBe(false)
    expect(beschreibeDatei('').kvdt).toBe(false)
    // Aufbau wie KVDT, aber ohne Kopf „con0".
    expect(beschreibeDatei('0138000adt0\r\n0123000123\r\n').kvdt).toBe(false)
  })
})

describe('Validierung vor dem Speichern', () => {
  it('nimmt genau vier aufeinanderfolgende Quartale an', () => {
    const ergebnis = pruefeDateien([...vier()].reverse())
    expect(ergebnis.ok).toBe(true)
    if (!ergebnis.ok) return
    expect(ergebnis.von).toBe('2025-4')
    expect(ergebnis.bis).toBe('2026-3')
    // Sortiert nach Quartal, älteste zuerst.
    expect(ergebnis.dateien.map((d) => d.quartal)).toEqual(['2025-4', '2026-1', '2026-2', '2026-3'])
    expect(ergebnis.dateien[0]).toMatchObject({ name: 'Z0100_2025-4.CON', bsnr: '999999900', groesse: 1000 })
  })

  it('verlangt mindestens eine Datei', () => {
    const e = pruefeDateien([])
    expect(e.ok).toBe(false)
    if (!e.ok) expect(e.meldung).toMatch(/Bitte die \.con-Dateien/)
  })

  it('lehnt Dateien ohne Endung .con ab', () => {
    const e = pruefeDateien([...vier().slice(0, 3), kandidat('liste.pdf', '2026-3')])
    expect(e.ok).toBe(false)
    if (!e.ok) expect(e.fehler).toContain('„liste.pdf“ ist keine .con-Datei.')
  })

  it('lehnt Dateien ab, die kein gültiges KVDT sind', () => {
    const e = pruefeDateien([...vier().slice(0, 3), kandidat('kaputt.con', '2026-3', { kvdt: false, quartal: null, quartale: [] })])
    expect(e.ok).toBe(false)
    if (!e.ok) expect(e.fehler).toContain('„kaputt.con“ ist keine gültige KVDT-Abrechnungsdatei.')
  })

  it('lehnt eine KVDT-Datei ohne Behandlungsfälle ab', () => {
    const e = pruefeDateien([...vier().slice(0, 3), kandidat('leer.con', '2026-3', { quartal: null, quartale: [] })])
    expect(e.ok).toBe(false)
    if (!e.ok) expect(e.fehler.join(' ')).toMatch(/„leer\.con“ enthält keine Behandlungsfälle/)
  })

  it('meldet ein doppeltes Quartal mit beiden Dateien', () => {
    const e = pruefeDateien([...vier(), kandidat('zweite.CON', '2026-2')])
    expect(e.ok).toBe(false)
    if (!e.ok) expect(e.fehler).toContain('Das Quartal 2/2026 ist doppelt enthalten („Z0100_2026-2.CON“ und „zweite.CON“).')
  })

  it('erkennt dieselbe Datei zweimal', () => {
    const doppelt = vier()
    doppelt[1] = { ...doppelt[1], pruefsumme: doppelt[0].pruefsumme }
    const e = pruefeDateien(doppelt)
    expect(e.ok).toBe(false)
    if (!e.ok) expect(e.fehler.join(' ')).toMatch(/inhaltlich gleich/)
  })

  it('nennt die fehlenden Quartale', () => {
    const drei = pruefeDateien(vier().slice(1))
    expect(drei.ok).toBe(false)
    if (!drei.ok) {
      expect(drei.meldung).toMatch(/genau 4 aufeinanderfolgende Quartale/)
      expect(drei.fehler.join(' ')).toMatch(/Enthalten: 1\/2026, 2\/2026, 3\/2026\. Es fehlt 1 Quartal/)
    }
    const luecke = pruefeDateien([vier()[0], vier()[1], vier()[3]])
    expect(luecke.ok).toBe(false)
    if (!luecke.ok) expect(luecke.fehler.join(' ')).toMatch(/Lücke: 2\/2026 fehlt/)
  })

  it('lehnt mehr als vier Quartale ab', () => {
    const e = pruefeDateien([kandidat('alt.CON', '2025-3'), ...vier()])
    expect(e.ok).toBe(false)
    if (!e.ok) expect(e.fehler.join(' ')).toMatch(/5 Quartale.*nur die letzten 4/)
  })

  it('fasst alle Fehler in einer Meldung zusammen', () => {
    const e = pruefeDateien([kandidat('a.txt', '2026-3'), kandidat('b.con', '2026-3', { kvdt: false, quartal: null, quartale: [] })])
    expect(e.ok).toBe(false)
    if (!e.ok) {
      expect(e.fehler).toHaveLength(3)
      expect(e.meldung.startsWith('Das CON-Paket wurde nicht gespeichert')).toBe(true)
    }
  })
})

describe('Bezeichnung', () => {
  it('folgt CON_<Erstes>-<Letztes>_v<NN>_<JJJJ-MM-TT>', () => {
    expect(quartalKurz('2025-4')).toBe('2025Q4')
    expect(paketbezeichnung('2025-4', '2026-3', 3, '2026-12-05')).toBe('CON_2025Q4-2026Q3_v03_2026-12-05')
    expect(paketbezeichnung('2025-4', '2026-3', 112, '2026-12-05')).toBe('CON_2025Q4-2026Q3_v112_2026-12-05')
    expect(zeitraumText('2025-4', '2026-3')).toBe('4/2025 – 3/2026')
  })

  it('wird beim Hochladen vergeben, fortlaufend nummeriert', () => {
    let b = hochladen(leerBestand(), '2026-12-01T09:00:00').bestand
    b = hochladen(b, '2026-12-03T09:00:00').bestand
    const { bestand, paket } = hochladen(b, '2026-12-05T10:15:00', { kommentar: 'nach Korrektur Liste vom 05.12.' })
    expect(paket.nummer).toBe(3)
    expect(paket.bezeichnung).toBe('CON_2025Q4-2026Q3_v03_2026-12-05')
    expect(paket).toMatchObject({ von: '2025-4', bis: '2026-3', hochgeladenVon: 'praxis', kommentar: 'nach Korrektur Liste vom 05.12.' })
    expect(paket.dateien).toHaveLength(4)
    expect(new Set(bestand.pakete.map((p) => p.id)).size).toBe(3)
  })
})

describe('Aktivierung: systemweit genau eine aktive Version', () => {
  it('das erste Paket wird von selbst aktiv, weitere bleiben archiviert', () => {
    let b = hochladen(leerBestand(), '2026-12-01T09:00:00').bestand
    expect(b.pakete[0].status).toBe('aktiv')
    b = hochladen(b, '2026-12-02T09:00:00').bestand
    expect(b.pakete.map((p) => p.status)).toEqual(['aktiv', 'archiviert'])
    expect(genauEineAktive(b)).toBe(true)
  })

  it('auf Wunsch wird ein neues Paket gleich aktiv — das bisherige wird archiviert', () => {
    let b = hochladen(leerBestand(), '2026-12-01T09:00:00').bestand
    b = hochladen(b, '2026-12-02T09:00:00', { aktivieren: true }).bestand
    expect(b.pakete.map((p) => p.status)).toEqual(['archiviert', 'aktiv'])
  })

  it('„Zur Prüfung aktivieren" archiviert die bisherige automatisch', () => {
    let b = leerBestand()
    for (const tag of ['01', '02', '03']) b = hochladen(b, `2026-12-${tag}T09:00:00`).bestand
    const [v1, v2, v3] = b.pakete
    let a = aktiviere(b, v3.id)
    expect(a.ok).toBe(true)
    if (!a.ok) return
    expect(a.bestand.pakete.map((p) => p.status)).toEqual(['archiviert', 'archiviert', 'aktiv'])
    a = aktiviere(a.bestand, v2.id)
    if (!a.ok) return
    expect(a.bestand.pakete.map((p) => p.status)).toEqual(['archiviert', 'aktiv', 'archiviert'])
    expect(genauEineAktive(a.bestand)).toBe(true)
    // Nichts geht verloren.
    expect(a.bestand.pakete.map((p) => p.id)).toEqual([v1.id, v2.id, v3.id])
  })

  it('eine unbekannte Version lässt den Bestand unverändert', () => {
    const b = hochladen(leerBestand(), '2026-12-01T09:00:00').bestand
    const a = aktiviere(b, 'gibt-es-nicht')
    expect(a.ok).toBe(false)
  })

  it('repariert beim Lesen einen Bestand mit keiner oder mehreren aktiven Versionen', () => {
    let b = leerBestand()
    for (const tag of ['01', '02', '03']) b = hochladen(b, `2026-12-${tag}T09:00:00`).bestand
    const alleAktiv = { ...b, pakete: b.pakete.map((p) => ({ ...p, status: 'aktiv' as const })) }
    expect(leseBestand(JSON.parse(JSON.stringify(alleAktiv))).pakete.map((p) => p.status)).toEqual(['archiviert', 'archiviert', 'aktiv'])
    const keineAktiv = { ...b, pakete: b.pakete.map((p) => ({ ...p, status: 'archiviert' as const })) }
    expect(genauEineAktive(leseBestand(JSON.parse(JSON.stringify(keineAktiv))))).toBe(true)
    for (const unsinn of [null, 3, 'x', [], { pakete: 'nein' }, { pakete: [{ id: 7 }] }]) expect(leseBestand(unsinn)).toEqual(leerBestand())
    expect(leseBestand(JSON.parse(JSON.stringify(b)))).toEqual(b)
  })
})

describe('Kommentar und Bearbeitungsstatus', () => {
  it('setzt einen Kommentar, gekürzt und ohne Zeilenumbrüche', () => {
    const b = hochladen(leerBestand(), '2026-12-01T09:00:00').bestand
    const k = setzeKommentar(b, b.pakete[0].id, '  nach Korrektur\nListe  ')
    expect(k.pakete[0].kommentar).toBe('nach Korrektur Liste')
    expect(setzeKommentar(b, b.pakete[0].id, 'x'.repeat(500)).pakete[0].kommentar).toHaveLength(300)
  })

  it('bindet „erledigt" an die Version', () => {
    let b = hochladen(leerBestand(), '2026-12-01T09:00:00').bestand
    b = hochladen(b, '2026-12-02T09:00:00').bestand
    const [v1, v2] = b.pakete
    b = setzeErledigt(b, v1.id, ['a', 'b'], true)
    b = setzeErledigt(b, v1.id, ['b'], false)
    b = setzeErledigt(b, v2.id, ['c'], true)
    expect(b.erledigt[v1.id]).toEqual(['a'])
    expect(b.erledigt[v2.id]).toEqual(['c'])
  })
})

describe('Versionsvergleich', () => {
  const befund = (schluessel: string, mehr: Partial<Vergleichsbefund> = {}): Vergleichsbefund => ({
    schluessel,
    regel: schluessel.split('|')[0],
    gop: schluessel.split('|')[3] ?? '03000',
    patientennummer: schluessel.split('|')[1] ?? '',
    quartal: '2026-3',
    kategorie: 'NACHTRAGEN',
    ...mehr,
  })

  it('teilt in behoben, weiterhin offen und neu', () => {
    const basis = [befund('r1|1|2026-3|03220'), befund('r2|2|2026-3|03040'), befund('r3|3|2026-3|01732')]
    const neu = [befund('r2|2|2026-3|03040'), befund('r3|3|2026-3|01732'), befund('r4|4|2026-3|03230')]
    const v = vergleiche(basis, neu, new Set(['r1|1|2026-3|03220', 'r2|2|2026-3|03040']), new Set())
    expect(v.zusammenfassung).toEqual({ behoben: 1, weiterhin: 2, neu: 1 })
    expect(v.zeilen.find((z) => z.schluessel.startsWith('r1'))?.art).toBe('behoben')
    expect(v.zeilen.find((z) => z.schluessel.startsWith('r4'))?.art).toBe('neu')
    // Bei „weiterhin offen" wird der Bearbeitungsstatus aus der Basis übernommen.
    expect(v.uebernehmen).toEqual(['r2|2|2026-3|03040'])
    const r2 = v.zeilen.find((z) => z.schluessel.startsWith('r2'))
    expect(r2).toMatchObject({ art: 'weiterhin', erledigtBasis: true, erledigt: true })
    expect(v.zeilen.find((z) => z.schluessel.startsWith('r3'))).toMatchObject({ art: 'weiterhin', erledigtBasis: false, erledigt: false })
    // Neue Befunde sind offen, behobene tragen ihren Stand aus der Basis.
    expect(v.zeilen.find((z) => z.schluessel.startsWith('r4'))?.erledigt).toBe(false)
    expect(v.zeilen.find((z) => z.schluessel.startsWith('r1'))?.erledigt).toBe(true)
  })

  it('überschreibt einen Haken der neuen Version nicht', () => {
    const v = vergleiche([befund('r2|2|2026-3|03040')], [befund('r2|2|2026-3|03040')], new Set(), new Set(['r2|2|2026-3|03040']))
    expect(v.uebernehmen).toEqual([])
    expect(v.zeilen[0].erledigt).toBe(true)
  })

  it('zeigt bei „behoben" den Befund der Basis, sonst den der neuen Version', () => {
    const v = vergleiche([befund('r1|1|2026-3|03220', { punkte: 10 }), befund('r2|2|2026-3|03040', { punkte: 1 })], [befund('r2|2|2026-3|03040', { punkte: 2 })], new Set(), new Set())
    expect(v.zeilen.find((z) => z.art === 'behoben')?.befund.punkte).toBe(10)
    expect(v.zeilen.find((z) => z.art === 'weiterhin')?.befund.punkte).toBe(2)
  })

  it('filtert die Detailliste nach Ergebnis, Status, Art und Freitext', () => {
    const basis = [befund('r1|1|2026-3|03220'), befund('r2|2|2026-3|03040', { kategorie: 'ENTFERNEN' })]
    const neu = [befund('r2|2|2026-3|03040', { kategorie: 'ENTFERNEN' }), befund('r4|4|2026-3|03230', { person: '4 · Erfunden, Erna' })]
    const v = vergleiche(basis, neu, new Set(['r2|2|2026-3|03040']), new Set())
    expect(filtereVergleich(v.zeilen, { art: 'neu' }).map((z) => z.schluessel)).toEqual(['r4|4|2026-3|03230'])
    expect(filtereVergleich(v.zeilen, { status: 'erledigt' }).map((z) => z.art)).toEqual(['weiterhin'])
    expect(filtereVergleich(v.zeilen, { status: 'offen' }).map((z) => z.art).sort()).toEqual(['behoben', 'neu'])
    expect(filtereVergleich(v.zeilen, { kategorie: 'ENTFERNEN' })).toHaveLength(1)
    expect(filtereVergleich(v.zeilen, { text: 'erna' })).toHaveLength(1)
    expect(filtereVergleich(v.zeilen, { text: '03040' })).toHaveLength(1)
    expect(filtereVergleich(v.zeilen, {})).toHaveLength(3)
  })
})

describe('Versionsliste: Filter und Sortierung', () => {
  const liste = () => {
    let b = leerBestand()
    b = hochladen(b, '2026-10-01T09:00:00', { kommentar: 'erste Fassung' }).bestand
    b = hochladen(b, '2026-11-15T09:00:00').bestand
    b = hochladen(b, '2026-12-05T09:00:00', { bis: '2026-4', kommentar: 'nach Korrektur Liste vom 05.12.' }).bestand
    return aktiviere(b, b.pakete[1].id).ok ? (aktiviere(b, b.pakete[1].id) as { bestand: Paketbestand }).bestand.pakete : []
  }
  const nummern = (p: ConPaket[]) => p.map((x) => x.nummer)

  it('sortiert standardmäßig neueste zuerst und nach Wunsch', () => {
    const p = liste()
    expect(nummern(filterePakete(p, {}))).toEqual([3, 2, 1])
    expect(nummern(filterePakete(p, {}, { feld: 'hochgeladen', richtung: 'auf' }))).toEqual([1, 2, 3])
    expect(nummern(filterePakete(p, {}, { feld: 'status', richtung: 'auf' }))[0]).toBe(2)
    expect(nummern(filterePakete(p, {}, { feld: 'zeitraum', richtung: 'ab' }))[0]).toBe(3)
    expect(nummern(filterePakete(p, {}, { feld: 'bezeichnung', richtung: 'auf' }))).toEqual([1, 2, 3])
  })

  it('filtert nach Quartalszeitraum, Uploadzeitraum, Status und Freitext', () => {
    const p = liste()
    expect(nummern(filterePakete(p, { zeitraum: '2026-1|2026-4' }))).toEqual([3])
    expect(nummern(filterePakete(p, { uploadVon: '2026-11-01' }))).toEqual([3, 2])
    expect(nummern(filterePakete(p, { uploadVon: '2026-11-01', uploadBis: '2026-11-30' }))).toEqual([2])
    expect(nummern(filterePakete(p, { status: 'aktiv' }))).toEqual([2])
    expect(nummern(filterePakete(p, { status: 'archiviert' }))).toEqual([3, 1])
    expect(nummern(filterePakete(p, { text: 'korrektur' }))).toEqual([3])
    expect(nummern(filterePakete(p, { text: '_v01_' }))).toEqual([1])
  })
})

describe('Migration der bisher gespeicherten Probeabrechnungen', () => {
  const alt = [
    kandidat('Z0100_02.10.2026_08.00.CON', '2026-3', { geaendert: 5 }),
    kandidat('Z0100_27.11.2026_13.41.CON', '2026-4', { geaendert: 6 }),
    kandidat('q1.CON', '2026-1', { geaendert: Date.UTC(2026, 3, 2) }),
    kandidat('q2.CON', '2026-2', { geaendert: Date.UTC(2026, 6, 2) }),
  ]

  it('übernimmt sie als v01, aktiv, mit den bisherigen Haken', () => {
    const b = migriere(alt, ['r1|1|2026-4|03220'], { hochgeladenVon: 'praxis' })
    expect(b.pakete).toHaveLength(1)
    const p = b.pakete[0]
    // Uploaddatum: der jüngste Stand der Dateien (aus dem Namen von InterARZT).
    expect(p).toMatchObject({ nummer: 1, status: 'aktiv', von: '2026-1', bis: '2026-4', uebernommen: true, bezeichnung: 'CON_2026Q1-2026Q4_v01_2026-11-27' })
    expect(p.dateien.map((d) => d.quartal)).toEqual(['2026-1', '2026-2', '2026-3', '2026-4'])
    expect(b.erledigt[p.id]).toEqual(['r1|1|2026-4|03220'])
  })

  it('behält auch einen Bestand, der nicht genau vier Quartale hat — ohne Daten zu verlieren', () => {
    const b = migriere(alt.slice(1, 3), [], { hochgeladenVon: 'praxis' })
    expect(b.pakete[0]).toMatchObject({ von: '2026-1', bis: '2026-4', status: 'aktiv' })
    expect(b.pakete[0].dateien).toHaveLength(2)
  })

  it('ohne gespeicherte Dateien bleiben die Haken für das erste neue Paket', () => {
    const b = migriere([], ['r1|1|2026-3|03220'], { hochgeladenVon: 'praxis' })
    expect(b.pakete).toEqual([])
    const { bestand, paket } = hochladen(b, '2026-12-05T09:00:00')
    expect(bestand.erledigt[paket.id]).toEqual(['r1|1|2026-3|03220'])
    expect(bestand.altErledigt).toBeUndefined()
    // Das zweite bekommt sie nicht noch einmal.
    const zwei = hochladen(bestand, '2026-12-06T09:00:00')
    expect(zwei.bestand.erledigt[zwei.paket.id] ?? []).toEqual([])
  })
})

describe('Ausgeblendete Vorschläge der Fällig-Liste', () => {
  it('gelten über alle Versionen und überstehen Upload, Lesen und Schreiben', () => {
    let b = setzeFaelligAus(leerBestand(), ['IMPFUNG_GRIPPE_MOEGLICH|7|89111', 'VSP_MOEGLICH|8|03100'], true)
    expect(b.faelligAus).toEqual(['IMPFUNG_GRIPPE_MOEGLICH|7|89111', 'VSP_MOEGLICH|8|03100'])
    // Doppelt ausblenden zählt einmal.
    b = setzeFaelligAus(b, ['VSP_MOEGLICH|8|03100'], true)
    expect(b.faelligAus).toHaveLength(2)
    expect(leseBestand(JSON.parse(JSON.stringify({ ...b, pakete: [] }))).faelligAus).toEqual(b.faelligAus)

    const datei = { name: 'Z012026Q4.CON', quartal: '2026-4', quartale: ['2026-4'], bsnr: null, groesse: 1, pruefsumme: 'a', geaendert: 1 }
    const mitPaket = legeAn(b, { dateien: [datei], kommentar: '', hochgeladenVon: 'probe', jetzt: new Date('2026-12-11T08:00:00Z'), aktivieren: true }).bestand
    expect(mitPaket.faelligAus).toEqual(b.faelligAus)

    b = setzeFaelligAus(mitPaket, ['IMPFUNG_GRIPPE_MOEGLICH|7|89111'], false)
    expect(b.faelligAus).toEqual(['VSP_MOEGLICH|8|03100'])
    // Ist nichts mehr ausgeblendet, fällt das Feld weg.
    expect('faelligAus' in setzeFaelligAus(b, ['VSP_MOEGLICH|8|03100'], false)).toBe(false)
    // Unsinn in der Datei fällt weg.
    expect(leseBestand({ pakete: [], faelligAus: [3, 'a|b|c', null, 'a|b|c'] }).faelligAus).toEqual(['a|b|c'])
  })
})
