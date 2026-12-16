import { describe, expect, it } from 'vitest'
import { rechneHoch, restwochen } from './hochrechnung'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { baueTestdatei, type Testschein } from './testhilfe'
import { bewerteVorhaltepauschale, einstufung, faelleBisNaechsterGroesse, giltKriterienregel, istSchutzimpfung, kennzahlenVon, leseKennzahlen, praxisgroesse, qualitaetszirkelVermerkt } from './vorhaltepauschale'
import { prueftermine, quartalswoche, terminTitel } from './prueftermine'
import { verschiebeQuartal } from './quartal'
import { differenzAlsText, vergleiche, wertAlsText } from './vergleich'
import type { Hinweis, Kennzahlen } from './typen'

/** Regeln der Stufe 2, Vorhaltepauschale und die mitgelieferten Testdateien. */

function schein(quartal: string, gops: string[], mehr: Partial<Testschein> = {}): Testschein {
  const [jahr, q] = quartal.split('-')
  const monat = String((Number(q) - 1) * 3 + 1).padStart(2, '0')
  return {
    patientennummer: '1',
    quartal,
    geburtsdatum: '1950-05-05',
    leistungen: gops.map((gop) => ({ datum: `${jahr}-${monat}-15`, gop, charge: gop.startsWith('89') })),
    diagnosen: [['I10.00', 'G']],
    ...mehr,
  }
}

function bestandAus(scheine: Testschein[]) {
  const jeQuartal = new Map<string, Testschein[]>()
  for (const s of scheine) jeQuartal.set(s.quartal, [...(jeQuartal.get(s.quartal) ?? []), s])
  return baueBestand([...jeQuartal.keys()].sort().map((q) => leseKvdt(baueTestdatei(jeQuartal.get(q)!))))
}
const regelnVon = (h: Hinweis[], nummer = '1') => h.filter((x) => x.patientennummer === nummer).map((x) => x.regel).sort()
// Breite Vorschläge (Grippe- und Standardimpfungen, DMP Diabetes) träfen fast jeden Musterschein;
// sie haben ihre eigenen Tests (stufe4.test.ts, stufe5.test.ts).
const BREIT = ['IMPFUNG_GRIPPE_MOEGLICH', 'IMPFUNG_STANDARD_AB_60', 'DMP_DIABETES_MOEGLICH']
const ohneGrippe = (h: Hinweis[]) => h.filter((x) => !BREIT.includes(x.regel))
const hinweiseAus = (scheine: Testschein[]) => ohneGrippe(pruefe(bestandAus(scheine), ['2026-4']))

describe('Geriatrie', () => {
  it('meldet 03360 neben 03242', () => {
    expect(regelnVon(hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03000', '03360', '03242'])]))).toEqual([
      'GERIATRIE_NEBEN_DEMENZTEST',
    ])
  })

  it('meldet die dritte 03360 in vier Quartalen, die zweite nicht', () => {
    const zwei = [schein('2026-2', ['03000', '03360']), schein('2026-3', ['03000']), schein('2026-4', ['03000', '03360'])]
    expect(regelnVon(hinweiseAus(zwei))).toEqual([])
    const drei = [schein('2026-2', ['03000', '03360']), schein('2026-3', ['03000', '03360']), schein('2026-4', ['03000', '03360'])]
    expect(regelnVon(hinweiseAus(drei))).toEqual(['GERIATRIE_HAEUFIGKEIT'])
  })

  it('meldet unter 70 ohne Demenz- oder Parkinson-Diagnose — und schweigt mit ihr', () => {
    // Zwei Kontakttage: Die 03362 verlangt neben der Versichertenpauschale einen weiteren Kontakt.
    const zweiTage = [
      { datum: '2026-10-15', gop: '03000' },
      { datum: '2026-11-03', gop: '03362' },
    ]
    const jung = { geburtsdatum: '1962-01-01', leistungen: zweiTage }
    expect(regelnVon(hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03000', '03362'], jung)]))).toEqual([
      'GERIATRIE_VORAUSSETZUNG',
    ])
    const mitDiagnose = { ...jung, diagnosen: [['G30.1', 'G']] as [string, string][] }
    // Mit Alzheimer kommt sie in Frage: Das fehlende Basisassessment wird vorgeschlagen.
    expect(regelnVon(hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03000', '03362'], mitDiagnose)]))).toEqual([
      'GERIATRIE_ASSESSMENT_MOEGLICH',
    ])
  })

  it('schweigt, wenn die Person im Quartal 70 wird', () => {
    const wird70 = { geburtsdatum: '1956-11-20' }
    expect(regelnVon(hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03000', '03360'], wird70)]))).toEqual([])
  })
})

describe('Bewertung der Geriatrie', () => {
  it('nennt den gefährdeten Betrag in Punkten', () => {
    const h = hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03000', '03360', '03242'])])
    expect(h.find((x) => x.regel === 'GERIATRIE_NEBEN_DEMENZTEST')?.punkte).toBe(113)
    const jung = hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03000', '03362'], { geburtsdatum: '1962-01-01' })])
    expect(jung.find((x) => x.regel === 'GERIATRIE_VORAUSSETZUNG')?.punkte).toBe(174)
  })
})

describe('Kodierung', () => {
  it('meldet einen Fall mit Leistungen ohne Diagnose', () => {
    const h = hinweiseAus([schein('2026-3', ['03000']), schein('2026-4', ['03000'], { diagnosen: [] })])
    expect(regelnVon(h)).toEqual(['KODIERUNG_OHNE_DIAGNOSE'])
  })
})

describe('Vorsorge', () => {
  /** Alle Quartale von 1/2025 bis 4/2026 — genug für das Hautkrebs-Screening. */
  const achtQuartale = Array.from({ length: 8 }, (_, i) => verschiebeQuartal('2026-4', -i))
  const praxisScreent = schein('2025-2', ['03000', '01745'], { patientennummer: '9' })

  it('meldet Hautkrebs-Screening erst, wenn alle Quartale seit Beginn des Vorjahres geladen sind', () => {
    const voll = [...achtQuartale.map((q) => schein(q, ['03000'])), praxisScreent]
    const h = hinweiseAus(voll)
    expect(regelnVon(h)).toEqual(['VORSORGE_HAUTKREBS'])
    expect(h.find((x) => x.regel === 'VORSORGE_HAUTKREBS')?.angaben.quartale).toBe(8)

    const mitLuecke = voll.filter((s) => s.quartal !== '2025-1')
    expect(regelnVon(hinweiseAus(mitLuecke))).toEqual([])
  })

  it('schweigt nach einem Screening im Vorjahr, unter 35 und wenn die Praxis nie screent', () => {
    const basis = achtQuartale.map((q) => schein(q, ['03000']))
    const gescreent = basis.map((s) => (s.quartal === '2025-3' ? schein('2025-3', ['03000', '01746']) : s))
    expect(regelnVon(hinweiseAus([...gescreent, praxisScreent]))).toEqual([])

    const jung = achtQuartale.map((q) => schein(q, ['03000'], { geburtsdatum: '1995-01-01' }))
    expect(regelnVon(hinweiseAus([...jung, praxisScreent]))).toEqual([])

    expect(regelnVon(hinweiseAus(basis))).toEqual([])
  })

  it('verlangt für die Gesundheitsuntersuchung zwölf Quartale', () => {
    const zwoelf = Array.from({ length: 12 }, (_, i) => verschiebeQuartal('2026-4', -i))
    const praxis = schein('2024-2', ['03000', '01732'], { patientennummer: '9' })
    expect(regelnVon(hinweiseAus([...zwoelf.map((q) => schein(q, ['03000'])), praxis]))).toContain('VORSORGE_GESUNDHEITSUNTERSUCHUNG')
    expect(regelnVon(hinweiseAus([...achtQuartale.map((q) => schein(q, ['03000'])), praxis]))).not.toContain(
      'VORSORGE_GESUNDHEITSUNTERSUCHUNG'
    )
  })
})

describe('Vorhaltepauschale', () => {
  const k = (teil: Partial<Kennzahlen>): Kennzahlen => ({
    faelle: 100, scheine: 100, gespraeche: 0, chroniker: 0, versorgungspauschalen: 0, pauschalenPunkte: 0,
    besuche: 0, geriatrie: 0, pflegeheim: 0, impfungen: 0, kleinchirurgie: 0, ultraschall: 0, basisdiagnostik: 0, video: 0,
    ...teil,
  })
  const ohne = { zusammenarbeit: false, sprechzeiten: false }

  it('zählt Leistungen, nicht Personen, und nur in Fällen mit Kontakt', () => {
    const b = bestandAus([
      { ...schein('2026-4', ['03000', '89111', '89112', '01410']), leistungen: [
        { datum: '2026-10-05', gop: '03000' }, { datum: '2026-10-05', gop: '89111' },
        { datum: '2026-10-05', gop: '89112A' }, { datum: '2026-10-06', gop: '01410', anzahl: 2 },
      ] },
      schein('2026-4', ['32030'], { patientennummer: '2' }),
    ])
    const z = kennzahlenVon(b, '2026-4')
    expect(z).toMatchObject({ faelle: 1, scheine: 2, impfungen: 2, besuche: 2 })
    // 76 Jahre → Versichertenpauschale 200 Punkte.
    expect(z.pauschalenPunkte).toBe(200)
  })

  it('verlangt im 4. Quartal 25 % Impfungen, sonst 7 %', () => {
    const stand = (quartal: string) => bewerteVorhaltepauschale(k({ impfungen: 10 }), quartal, ohne).kriterien[3]
    expect(stand('2026-3')).toMatchObject({ noetig: 7, erfuellt: true })
    expect(stand('2026-4')).toMatchObject({ noetig: 25, erfuellt: false })
  })

  it('nennt je Kriterium, was bis zum Ziel fehlt oder darüber hinaus erbracht ist', () => {
    const stand = (quartal: string) => bewerteVorhaltepauschale(k({ impfungen: 10, besuche: 2 }), quartal, ohne).kriterien
    expect(stand('2026-3')[3]).toMatchObject({ noetig: 7, fehlt: 0, ueber: 3, einheit: ['Impfung', 'Impfungen'] })
    expect(stand('2026-4')[3]).toMatchObject({ noetig: 25, fehlt: 15, ueber: 0 })
    expect(stand('2026-3')[0]).toMatchObject({ noetig: 5, fehlt: 3, ueber: 0, einheit: ['Besuch', 'Besuche'] })
    // Genau am Ziel: nichts fehlt, nichts darüber.
    expect(bewerteVorhaltepauschale(k({ video: 1 }), '2026-3', ohne).kriterien[7]).toMatchObject({ erfuellt: true, fehlt: 0, ueber: 0 })
  })

  it('gibt ab zwei Kriterien die 03041 und ab acht die 03042', () => {
    expect(bewerteVorhaltepauschale(k({ besuche: 5 }), '2026-1', ohne)).toMatchObject({ erfuellt: 1, zuschlag: null, bisNaechsteStufe: 1 })
    expect(bewerteVorhaltepauschale(k({ besuche: 5 }), '2026-1', { zusammenarbeit: true, sprechzeiten: false })).toMatchObject({
      erfuellt: 2, zuschlag: '03041', zuschlagPunkte: 10, bisNaechsteStufe: 6,
    })
    const alle = k({ besuche: 5, geriatrie: 12, pflegeheim: 1, impfungen: 7, kleinchirurgie: 3, ultraschall: 2, basisdiagnostik: 3, video: 1 })
    expect(bewerteVorhaltepauschale(alle, '2026-1', ohne)).toMatchObject({ erfuellt: 8, zuschlag: '03042', zuschlagPunkte: 30 })
  })

  it('warnt unter zehn Impfungen vor dem Abschlag', () => {
    expect(bewerteVorhaltepauschale(k({ impfungen: 9 }), '2026-1', ohne).abschlagDroht).toBe(true)
    expect(bewerteVorhaltepauschale(k({ impfungen: 10 }), '2026-1', ohne).abschlagDroht).toBe(false)
  })

  it('zählt Impfungen nach Anlage 1 der SI-RL — berufliche Indikation und COVID-19 ja, Satzungsimpfungen und Impfberatung nein', () => {
    for (const gop of ['89111', '89137', '89301', '89600', '89130', '89131', '88345', '88353']) expect(istSchutzimpfung(gop)).toBe(true)
    for (const gop of ['89021', '89801', '89814', '89850', '89999', '89900', '88200', '99305']) expect(istSchutzimpfung(gop)).toBe(false)
    const b = bestandAus([
      { ...schein('2026-2', ['03000', '89111', '89802', '89999N', '89105V', '88345A']), leistungen: [
        { datum: '2026-04-05', gop: '03000' }, { datum: '2026-04-05', gop: '89111' },
        { datum: '2026-04-05', gop: '89802A' }, { datum: '2026-04-06', gop: '89999N' },
        { datum: '2026-04-07', gop: '89105V' }, { datum: '2026-04-08', gop: '88345A' },
      ] },
    ])
    expect(kennzahlenVon(b, '2026-2').impfungen).toBe(3)
  })

  it('rechnet die Leistungen des KVWL-Palliativvertrags zu Besuchen und Palliativversorgung', () => {
    const b = bestandAus([
      { ...schein('2026-2', ['03000']), leistungen: [
        { datum: '2026-04-05', gop: '03000' }, { datum: '2026-04-05', gop: '01410' }, { datum: '2026-04-05', gop: '91502S' },
        { datum: '2026-04-06', gop: '91501' }, { datum: '2026-04-07', gop: '91512T' }, { datum: '2026-04-07', gop: '91523A' },
        { datum: '2026-04-08', gop: '91506' },
      ] },
    ])
    const k = kennzahlenVon(b, '2026-2')
    // Besuche: 01410 und die QPA-Hausbesuchspauschale 91512 (Anlage 7 Ziffer 1–3); der Zuschlag 91502 nicht.
    expect(k.besuche).toBe(2)
    // Palliativ: 91502, 91501 (Anlage 6 Ziffer 1–6), 91512 (Anlage 7); nicht Wegegeld 91523 und nicht Anlage 6 Ziffer 7 (91506).
    expect(k.geriatrie).toBe(3)
  })

  it('erkennt den Qualitätszirkel an der KVWL-Symbolnummer 99305', () => {
    const b = bestandAus([schein('2026-3', ['03000']), schein('2026-3', ['03000', '99305'], { patientennummer: '2' })])
    expect(qualitaetszirkelVermerkt(b, '2026-3')).toBe(true)
    expect(qualitaetszirkelVermerkt(bestandAus([schein('2026-3', ['03000'])]), '2026-3')).toBe(false)
  })

  it('stuft ein: erfüllt, knapp ab zwei Dritteln des Ziels, sonst weit entfernt', () => {
    expect(einstufung({ erfuellt: true, anzahl: 5, noetig: 5 })).toBe('erfuellt')
    expect(einstufung({ erfuellt: false, anzahl: 4, noetig: 6 })).toBe('knapp')
    expect(einstufung({ erfuellt: false, anzahl: 3, noetig: 6 })).toBe('fern')
    expect(einstufung({ erfuellt: false, anzahl: 0, noetig: 0 })).toBe('fern')
  })

  it('rechnet den Praxisgrößenfaktor je Hausarzt und kennt den Beginn der Regel', () => {
    expect(praxisgroesse(1300, 1)).toEqual({ jeArzt: 1300, punkte: 9 })
    expect(praxisgroesse(1300, 2)).toEqual({ jeArzt: 650, punkte: 0 })
    expect(praxisgroesse(399, 1).punkte).toBe(-13)
    expect(faelleBisNaechsterGroesse(399, 1)).toEqual({ fehlen: 1, punkte: 0 })
    expect(faelleBisNaechsterGroesse(300, 2)).toEqual({ fehlen: 499, punkte: 0 })
    expect(faelleBisNaechsterGroesse(1000, 1)).toEqual({ fehlen: 201, punkte: 9 })
    expect(faelleBisNaechsterGroesse(1300, 1)).toBeNull()
    for (const [faelle, aerzte] of [[1000, 1.5], [500, 2.5], [2400, 2]] as const) {
      const r = faelleBisNaechsterGroesse(faelle, aerzte)!
      expect(praxisgroesse(faelle + r.fehlen, aerzte).punkte).toBe(r.punkte)
      expect(praxisgroesse(faelle + r.fehlen - 1, aerzte).punkte).not.toBe(r.punkte)
    }
    expect(giltKriterienregel('2025-4')).toBe(false)
    expect(giltKriterienregel('2026-1')).toBe(true)
  })

  it('erfüllt ohne Behandlungsfälle nichts', () => {
    expect(bewerteVorhaltepauschale(k({ faelle: 0 }), '2026-1', ohne).erfuellt).toBe(0)
  })

  it('nimmt als Kennzahlen nur ganze, nicht negative Zahlen in bekannten Feldern an', () => {
    expect(leseKennzahlen(k({}))).toEqual(k({}))
    expect(leseKennzahlen({ ...k({}), faelle: -1 })).toBeNull()
    expect(leseKennzahlen({ ...k({}), impfungen: 'viele' })).toBeNull()
    expect(leseKennzahlen({ ...k({}), name: 'Müller' })).toEqual(k({}))
    expect(leseKennzahlen(null)).toBeNull()
  })
})

describe('Quartalsvergleich', () => {
  const k = (teil: Partial<Kennzahlen>): Kennzahlen => ({
    faelle: 0, scheine: 0, gespraeche: 0, chroniker: 0, versorgungspauschalen: 0, pauschalenPunkte: 0, besuche: 0,
    geriatrie: 0, pflegeheim: 0, impfungen: 0, kleinchirurgie: 0, ultraschall: 0, basisdiagnostik: 0, video: 0, ...teil,
  })
  const zeile = (zeilen: ReturnType<typeof vergleiche>, schluessel: keyof Kennzahlen) => zeilen.find((z) => z.schluessel === schluessel)!

  it('vergleicht den Anteil an den Fällen, nicht die Anzahl', () => {
    // Mitten im Quartal: ein Viertel der Fälle, gleicher Anteil Chroniker.
    const zeilen = vergleiche(
      { quartal: '2026-4', kennzahlen: k({ faelle: 600, chroniker: 186 }) },
      { quartal: '2026-3', kennzahlen: k({ faelle: 2400, chroniker: 744 }) }
    )
    expect(zeile(zeilen, 'chroniker').jetzt).toEqual({ anzahl: 186, wert: 31 })
    expect(zeile(zeilen, 'chroniker').differenz).toBeCloseTo(0)
    expect(zeile(zeilen, 'faelle').differenz).toBe(-1800)
  })

  it('rechnet jedes Quartal mit seinem Orientierungswert', () => {
    const zeilen = vergleiche(
      { quartal: '2026-1', kennzahlen: k({ faelle: 100, pauschalenPunkte: 100_000 }) },
      { quartal: '2025-4', kennzahlen: k({ faelle: 100, pauschalenPunkte: 100_000 }) }
    )
    const z = zeile(zeilen, 'pauschalenPunkte')
    expect(z.jetzt.wert).toBeCloseTo(12740.4, 0)
    expect(z.frueher!.wert).toBeCloseTo(12393.4, 0)
    expect(differenzAlsText(z.art, z.differenz!)).toBe('+3,47 €')
  })

  it('behauptet nichts ohne Vergleichsquartal oder ohne Fälle', () => {
    const ohne = vergleiche({ quartal: '2026-4', kennzahlen: k({ faelle: 10, impfungen: 2 }) }, null)
    expect(ohne.every((z) => z.frueher === null && z.differenz === null)).toBe(true)
    const leer = vergleiche(
      { quartal: '2026-4', kennzahlen: k({ faelle: 10, impfungen: 2 }) },
      { quartal: '2026-3', kennzahlen: k({}) }
    )
    expect(zeile(leer, 'impfungen').differenz).toBeNull()
    expect(zeile(leer, 'faelle').differenz).toBe(10)
    // Ohne eigene Fälle bleibt nur die Zeile der Fälle.
    expect(vergleiche({ quartal: '2026-4', kennzahlen: k({}) }, null).map((z) => z.schluessel)).toEqual(['faelle'])
  })

  it('schreibt Werte und Differenzen deutsch und ohne Scheinbewegung', () => {
    expect(wertAlsText('anzahl', 2431)).toBe('2.431')
    expect(wertAlsText('je100', 31.44)).toBe('31,4')
    expect(differenzAlsText('je100', -9.26)).toBe('−9,3')
    expect(differenzAlsText('je100', 0.04)).toBe('unverändert')
    expect(differenzAlsText('anzahl', 1800)).toBe('+1.800')
  })
})

describe('Hochrechnung der Vorhaltepauschale', () => {
  const k = (teil: Partial<Kennzahlen>): Kennzahlen => ({
    faelle: 0, scheine: 0, gespraeche: 0, chroniker: 0, versorgungspauschalen: 0, pauschalenPunkte: 0, besuche: 0,
    geriatrie: 0, pflegeheim: 0, impfungen: 0, kleinchirurgie: 0, ultraschall: 0, basisdiagnostik: 0, video: 0, ...teil,
  })
  const keine = { zusammenarbeit: false, sprechzeiten: false }

  it('misst an der Fallzahl des früheren Quartals, nicht an der heutigen', () => {
    // 30 Besuche bei 500 Fällen sind heute 6 % — bei 2.400 Fällen nur 1,25 %.
    const heute = k({ faelle: 500, besuche: 30 })
    expect(bewerteVorhaltepauschale(heute, '2026-3', keine).kriterien[0].erfuellt).toBe(true)
    const h = rechneHoch(heute, '2026-3', keine, { quartal: '2026-2', faelle: 2400 })!
    expect(h.faelle).toBe(2400)
    expect(h.basis).toBe('2026-2')
    expect(h.kriterien[0]).toMatchObject({ noetig: 120, fehlt: 90 })
    expect(h.sicher).toBe(0)
    expect(h.zuschlagSicher).toBeNull()
  })

  it('nimmt die heutige Fallzahl, wenn sie schon höher ist', () => {
    const h = rechneHoch(k({ faelle: 2600 }), '2026-3', keine, { quartal: '2026-2', faelle: 2400 })!
    expect(h.faelle).toBe(2600)
    expect(h.basis).toBeNull()
  })

  it('zählt die Angaben der Praxis mit und nennt den kürzesten Weg zur nächsten Stufe', () => {
    const heute = k({ faelle: 100, besuche: 5, geriatrie: 12, pflegeheim: 1, impfungen: 6, kleinchirurgie: 2, ultraschall: 1 })
    const h = rechneHoch(heute, '2026-3', { zusammenarbeit: true, sprechzeiten: true }, { quartal: '2026-2', faelle: 100 })!
    // Sicher: Besuche, Geriatrie, Pflegeheim und die zwei Angaben.
    expect(h.sicher).toBe(5)
    expect(h.zuschlagSicher).toBe('03041')
    expect(h.naechsteStufe?.zuschlag).toBe('03042')
    // Drei fehlen; am nächsten sind die mit dem kleinsten Rest.
    expect(h.naechsteStufe?.weg).toHaveLength(3)
    expect(h.naechsteStufe?.weg.map((x) => x.fehlt)).toEqual([...h.naechsteStufe!.weg.map((x) => x.fehlt)].sort((a, b) => a - b))
    expect(h.impfungenFehlen).toBe(4)
  })

  it('verlangt im 4. Quartal mehr Impfungen und rechnet nichts ohne früheres Quartal', () => {
    const q3 = rechneHoch(k({ faelle: 100 }), '2026-3', keine, { quartal: '2026-2', faelle: 100 })!
    const q4 = rechneHoch(k({ faelle: 100 }), '2026-4', keine, { quartal: '2026-3', faelle: 100 })!
    const impf = (h: typeof q3) => h.kriterien.find((x) => x.nummer === 4)!.noetig
    expect(impf(q4)).toBeGreaterThan(impf(q3))
    expect(rechneHoch(k({ faelle: 100 }), '2026-3', keine, null)).toBeNull()
    expect(rechneHoch(k({ faelle: 100 }), '2026-3', keine, { quartal: '2026-2', faelle: 0 })).toBeNull()
  })

  it('kennt die höchste Stufe und die verbleibenden Wochen', () => {
    const alles = k({ faelle: 100, besuche: 50, geriatrie: 50, pflegeheim: 50, impfungen: 50, kleinchirurgie: 50, ultraschall: 50, basisdiagnostik: 50, video: 50 })
    const h = rechneHoch(alles, '2026-3', keine, { quartal: '2026-2', faelle: 100 })!
    expect(h.zuschlagSicher).toBe('03042')
    expect(h.naechsteStufe).toBeNull()
    expect(restwochen(1)).toBe(13)
    expect(restwochen(8)).toBe(6)
    expect(restwochen(14)).toBe(1)
  })
})

describe('Prüftermine', () => {
  it('legt fünf Termine in die Wochen 4, 8, 10, 11 und 12', () => {
    const termine = prueftermine('2026-4')
    expect(termine.map((t) => t.woche)).toEqual([4, 8, 10, 11, 12])
    // 1.10.2026 ist ein Donnerstag: Tag 3 der Woche 4 ist Samstag, 24.10. — also Montag, 26.10.
    expect(termine[0].datum).toBe('2026-10-26')
    for (const t of termine) {
      const wochentag = new Date(`${t.datum}T00:00:00Z`).getUTCDay()
      expect(wochentag).toBeGreaterThanOrEqual(1)
      expect(wochentag).toBeLessThanOrEqual(5)
      expect(t.datum.startsWith('2026-1')).toBe(true)
    }
  })

  it('verschiebt nichts an der Sommerzeitgrenze und bleibt im Quartal', () => {
    for (const q of ['2026-1', '2026-2', '2026-3', '2027-1'] as const) {
      const termine = prueftermine(q)
      expect(new Set(termine.map((t) => t.datum)).size).toBe(5)
      expect([...termine.map((t) => t.datum)].sort()).toEqual(termine.map((t) => t.datum))
      expect(quartalswoche(q, termine[4].datum)).toBeLessThanOrEqual(13)
    }
  })

  it('zählt Wochen ab dem ersten Tag des Quartals und trägt Quartal und Woche im Titel', () => {
    expect(quartalswoche('2026-4', '2026-10-01')).toBe(1)
    expect(quartalswoche('2026-4', '2026-10-08')).toBe(2)
    expect(quartalswoche('2026-4', '2026-11-21')).toBe(8)
    expect(terminTitel('2026-4', 8)).toBe('KV-Abrechnung 4/2026: Prüflauf Woche 8')
  })
})

describe('Regeln der Stufe 3', () => {
  const regelnIn = (scheine: Testschein[], quartal: string, patientennummer = '1') =>
    pruefe(bestandAus(scheine), [quartal])
      .filter((h: Hinweis) => h.patientennummer === patientennummer)
      .map((h: Hinweis) => h.regel)

  describe('Mitbesuch', () => {
    it('meldet die 01413 an einem Tag ohne Besuch in der Praxis', () => {
      expect(regelnIn([schein('2026-4', ['03000', '01413'])], '2026-4')).toContain('BESUCH_MITBESUCH_OHNE_BESUCH')
    })

    it('schweigt, wenn am selben Tag bei einer anderen Person ein Besuch steht', () => {
      const scheine = [schein('2026-4', ['03000', '01413']), schein('2026-4', ['03000', '01410'], { patientennummer: '2' })]
      expect(regelnIn(scheine, '2026-4')).not.toContain('BESUCH_MITBESUCH_OHNE_BESUCH')
    })

    it('meldet, wenn der Besuch an einem anderen Tag liegt', () => {
      const anderswann = schein('2026-4', ['03000'], {
        patientennummer: '2',
        leistungen: [{ datum: '2026-10-20', gop: '03000' }, { datum: '2026-10-20', gop: '01410' }],
      })
      expect(regelnIn([schein('2026-4', ['03000', '01413']), anderswann], '2026-4')).toContain('BESUCH_MITBESUCH_OHNE_BESUCH')
    })
  })

  describe('Medikationsplan', () => {
    it('meldet die 01630 neben der Chronikerpauschale', () => {
      expect(regelnIn([schein('2026-4', ['03000', '03220', '01630'])], '2026-4')).toContain('MEDIKATIONSPLAN_AUSSCHLUSS')
    })

    it('meldet die 01630 nach einer 03362 im Vorquartal', () => {
      const h = regelnIn([schein('2026-3', ['03000', '03362']), schein('2026-4', ['03000', '01630'])], '2026-4')
      expect(h).toContain('MEDIKATIONSPLAN_AUSSCHLUSS')
    })

    it('lässt die 01630 allein neben der Versichertenpauschale stehen', () => {
      const h = regelnIn([schein('2026-4', ['03000', '01630'])], '2026-4')
      expect(h).not.toContain('MEDIKATIONSPLAN_AUSSCHLUSS')
      expect(h).not.toContain('MEDIKATIONSPLAN_HAEUFIGKEIT')
    })

    it('meldet die Wiederholung innerhalb von vier Quartalen, danach nicht mehr', () => {
      const nah = regelnIn([schein('2026-2', ['03000', '01630']), schein('2026-4', ['03000', '01630'])], '2026-4')
      expect(nah).toContain('MEDIKATIONSPLAN_HAEUFIGKEIT')
      const fern = regelnIn([schein('2025-4', ['03000', '01630']), schein('2026-4', ['03000', '01630'])], '2026-4')
      expect(fern).not.toContain('MEDIKATIONSPLAN_HAEUFIGKEIT')
    })
  })

  describe('Bauchaorten-Screening', () => {
    const mann = { geschlecht: 'M', geburtsdatum: '1955-03-03' }

    it('schlägt die Aufklärung beim Check-up eines Mannes ab 65 vor', () => {
      expect(regelnIn([schein('2026-4', ['03000', '01732'], mann)], '2026-4')).toContain('VORSORGE_BAUCHAORTA')
    })

    it('schlägt nichts vor bei Frauen, unter 65, ohne Check-up oder nach früherer Abrechnung', () => {
      const ohne = (scheine: Testschein[]) => expect(regelnIn(scheine, '2026-4')).not.toContain('VORSORGE_BAUCHAORTA')
      ohne([schein('2026-4', ['03000', '01732'], { geschlecht: 'W', geburtsdatum: '1955-03-03' })])
      ohne([schein('2026-4', ['03000', '01732'], { geschlecht: 'M', geburtsdatum: '1970-03-03' })])
      ohne([schein('2026-4', ['03000'], mann)])
      ohne([schein('2025-2', ['03000', '01747'], mann), schein('2026-4', ['03000', '01732'], mann)])
      ohne([schein('2026-4', ['03000', '01732', '01747'], mann)])
    })

    it('meldet die 01747 bei einer Frau, unter 65 und bei Wiederholung', () => {
      const mit = (scheine: Testschein[]) => expect(regelnIn(scheine, '2026-4')).toContain('BAUCHAORTA_VORAUSSETZUNG')
      mit([schein('2026-4', ['03000', '01747'], { geschlecht: 'W', geburtsdatum: '1950-03-03' })])
      mit([schein('2026-4', ['03000', '01748'], { geschlecht: 'M', geburtsdatum: '1970-03-03' })])
      mit([schein('2025-4', ['03000', '01747'], mann), schein('2026-4', ['03000', '01747'], mann)])
    })

    it('lässt die erste 01747 und 01748 eines Mannes ab 65 stehen — auch im Quartal des 65. Geburtstags', () => {
      expect(regelnIn([schein('2026-4', ['03000', '01747', '01748'], mann)], '2026-4')).not.toContain('BAUCHAORTA_VORAUSSETZUNG')
      const geburtstag = { geschlecht: 'M', geburtsdatum: '1961-12-20' }
      expect(regelnIn([schein('2026-4', ['03000', '01747'], geburtstag)], '2026-4')).not.toContain('BAUCHAORTA_VORAUSSETZUNG')
    })
  })
})
