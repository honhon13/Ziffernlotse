import { describe, expect, it } from 'vitest'
import { hinweistext } from './konfiguration'
import { leseKvdt } from './kvdt'
import { baueBestand, pruefe } from './pruefung'
import { regel } from './regeln'
import { baueTestdatei, type Testleistung, type Testschein } from './testhilfe'
import type { Hinweis } from './typen'

/**
 * Stufe 6: die 4-3-2-Regel der Chronikerpauschale (EBM 3.2.2, Präambel).
 * Vier Quartale, in dreien ein Kontakt, in zweien davon persönlich — einer der
 * beiden darf eine Videosprechstunde sein. Alle Scheine sind erfunden.
 */

const TAG: Record<string, [string, string]> = {
  '2026-1': ['2026-02-02', '2026-03-02'],
  '2026-2': ['2026-05-04', '2026-06-08'],
  '2026-3': ['2026-08-03', '2026-09-07'],
  '2026-4': ['2026-10-05', '2026-11-02'],
}
const KHK: [string, string][] = [['I25.19', 'G']]

/** Ein Schein mit Leistungen am ersten Tag des Quartals; `zweiter` legt weitere auf einen zweiten Tag. */
function schein(quartal: string, gops: string[], mehr: Partial<Testschein> & { zweiter?: string[] } = {}): Testschein {
  const { zweiter = [], ...rest } = mehr
  const leistungen: Testleistung[] = [...gops.map((gop) => ({ datum: TAG[quartal][0], gop })), ...zweiter.map((gop) => ({ datum: TAG[quartal][1], gop }))]
  return { patientennummer: '1', quartal: quartal as never, geburtsdatum: '1960-05-05', leistungen, diagnosen: KHK, dauerdiagnosen: KHK, ...rest }
}
function regeln(scheine: Testschein[]): Hinweis[] {
  const jeQuartal = new Map<string, Testschein[]>()
  for (const s of scheine) jeQuartal.set(s.quartal, [...(jeQuartal.get(s.quartal) ?? []), s])
  // Ein weiterer Schein je Quartal sorgt dafür, dass jedes Quartal als geladen gilt — auch eines, in dem die Person fehlte.
  const dateien = Object.keys(TAG).map((q) => leseKvdt(baueTestdatei([...(jeQuartal.get(q) ?? []), schein(q, ['03003'], { patientennummer: '99', geburtsdatum: '1990-01-01', diagnosen: [['J06.9', 'G']], dauerdiagnosen: [] })])))
  return pruefe(baueBestand(dateien), ['2026-4' as never]).filter((h) => h.patientennummer === '1')
}
const chroniker = (h: Hinweis[]) => h.filter((x) => /^(CHRONIKER|INTENSIV)_/.test(x.regel)).map((x) => x.regel).sort()

const PERSOENLICH = ['03004']
const VIDEO = ['03004', '01450']
const REZEPT = ['01430']

describe('4-3-2-Regel der Chronikerpauschale', () => {
  it('schweigt, wenn drei Quartale mit zwei persönlichen Kontakten da sind', () => {
    // Persönlich, Rezept, kein Kontakt, persönlich mit 03220.
    expect(chroniker(regeln([schein('2026-1', PERSOENLICH), schein('2026-2', REZEPT), schein('2026-4', ['03004', '03220'])]))).toEqual([])
  })

  it('lässt eine Videosprechstunde als einen der beiden persönlichen Kontakte gelten — aber nur eine', () => {
    expect(chroniker(regeln([schein('2026-2', VIDEO), schein('2026-3', REZEPT), schein('2026-4', ['03004', '03220'])]))).toEqual([])
    // Drei Videoquartale: kein einziger persönlicher Kontakt.
    const h = regeln([schein('2026-2', VIDEO), schein('2026-3', VIDEO), schein('2026-4', [...VIDEO, '03220'])])
    expect(chroniker(h)).toEqual(['CHRONIKER_OHNE_PERSOENLICHEN_KONTAKT', 'CHRONIKER_ZWEI_PERSOENLICH'])
  })

  it('meldet drei Quartale, von denen nur eines persönlich war', () => {
    const h = regeln([schein('2026-2', REZEPT), schein('2026-3', REZEPT), schein('2026-4', ['03004', '03220'], { zweiter: ['03230', '03221'] })])
    expect(chroniker(h)).toEqual(['CHRONIKER_ZWEI_PERSOENLICH'])
    const treffer = h.find((x) => x.regel === 'CHRONIKER_ZWEI_PERSOENLICH')!
    expect(treffer).toMatchObject({ gop: '03220', angaben: { quartale: 3, anzahl: 1 } })
    expect(regel(treffer.regel)?.kategorie).toBe('PRUEFEN')
    expect(hinweistext(treffer.regel, treffer.gop, treffer.angaben)).toContain('nur in 1')
  })

  it('überlässt weniger als drei Quartale der Regel zur Kontinuität', () => {
    expect(chroniker(regeln([schein('2026-3', PERSOENLICH), schein('2026-4', ['03004', '03220'])]))).toEqual(['CHRONIKER_KONTINUITAET'])
  })

  it('nimmt H und B an der Ziffer und die 03100 zwei Quartale zuvor als Ersatz für die Kontakte', () => {
    expect(chroniker(regeln([schein('2026-4', ['03004', '03220H'])]))).toEqual([])
    expect(chroniker(regeln([schein('2026-4', ['03004', '03220B'])]))).toEqual([])
    // 03100 im zweiten Quartal deckt das dritte mit ab; im vierten steht wieder die 03220.
    expect(chroniker(regeln([schein('2026-2', ['03100']), schein('2026-4', ['03004', '03220'])]))).toEqual([])
  })

  it('verlangt für die 03220 einen persönlichen Kontakt im Quartal', () => {
    const vorher = [schein('2026-2', PERSOENLICH), schein('2026-3', PERSOENLICH)]
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '01450', '03220'])]))).toEqual(['CHRONIKER_OHNE_PERSOENLICHEN_KONTAKT'])
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '03220', '88220'])]))).toEqual(['CHRONIKER_OHNE_PERSOENLICHEN_KONTAKT'])
    // Video an einem Tag, persönlich an einem anderen: in Ordnung — und für die 03221 reicht das nicht,
    // sie verlangt zwei PERSÖNLICHE Kontakte. Früher schlug „Zuschlag 03221 fehlt" hier fälschlich an.
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '01450', '03220'], { zweiter: ['03230'] })]))).toEqual([])
  })

  it('verlangt dieselbe gesicherte Erkrankung in drei Quartalen', () => {
    const andere: [string, string][] = [['J06.9', 'G']]
    const h = regeln([schein('2026-2', PERSOENLICH, { diagnosen: andere, dauerdiagnosen: [] }), schein('2026-3', PERSOENLICH, { diagnosen: andere, dauerdiagnosen: [] }), schein('2026-4', ['03004', '03220'])])
    expect(chroniker(h)).toEqual(['CHRONIKER_DIESELBE_ERKRANKUNG'])
    // Nur ein Verdacht in einem der Quartale zählt nicht als gesichert.
    const verdacht = regeln([schein('2026-2', PERSOENLICH, { diagnosen: [['I25.19', 'V']], dauerdiagnosen: [] }), schein('2026-3', PERSOENLICH), schein('2026-4', ['03004', '03220'])])
    expect(chroniker(verdacht)).toEqual(['CHRONIKER_DIESELBE_ERKRANKUNG'])
  })

  it('schlägt die 03221 nur bei zwei persönlichen Kontakten und ohne Ausschluss vor', () => {
    const vorher = [schein('2026-2', PERSOENLICH), schein('2026-3', PERSOENLICH)]
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '03220'], { zweiter: ['03230'] })]))).toEqual(['INTENSIV_FEHLT'])
    // Ein Tag nur mit Telefon (01435) oder Wiederholungsrezept zählt nicht.
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '03220'], { zweiter: ['01435'] })]))).toEqual([])
  })

  it('meldet die 03221 neben einer Leistung, deren Legende sie im Behandlungsfall ausschließt', () => {
    const vorher = [schein('2026-2', PERSOENLICH), schein('2026-3', PERSOENLICH)]
    // 30790 (Akupunktur, Abschnitt 30.7): „nicht neben … 03220 03221 … im Behandlungsfall".
    const h = regeln([...vorher, schein('2026-4', ['03004', '03220'], { zweiter: ['03230', '03221', '30790'] })])
    const intensiv = h.find((x) => x.regel === 'INTENSIV_AUSSCHLUSS')
    expect(intensiv).toMatchObject({ gop: '03221', angaben: { neben: '30790' } })
    // Dann wird die 03221 auch nicht zum Nachtragen vorgeschlagen.
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '03220'], { zweiter: ['03230', '30790'] })]))).not.toContain('INTENSIV_FEHLT')
  })

  it('verlangt für die 03221 zwei Tage mit persönlichem Kontakt', () => {
    const vorher = [schein('2026-2', PERSOENLICH), schein('2026-3', PERSOENLICH)]
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '03220', '03221'])]))).toEqual(['INTENSIV_ZWEI_KONTAKTE'])
    // Der zweite Kontakt nur per Video oder Telefon genügt nicht …
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '03220', '03221'], { zweiter: ['03230', '01450'] })]))).toEqual(['INTENSIV_ZWEI_KONTAKTE'])
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '03220', '03221'], { zweiter: ['01435'] })]))).toEqual(['INTENSIV_ZWEI_KONTAKTE'])
    // … ein persönlicher schon, auch nur mit dem Kontaktkennzeichen der KVWL.
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '03220'], { zweiter: ['91215', '03221'] })]))).toEqual([])
    // Am ersten Tag abgerechnet, ist der zweite Kontakt zwar belegt — der Zuschlag steht aber zu früh.
    expect(chroniker(regeln([...vorher, schein('2026-4', ['03004', '03220', '03221'], { zweiter: ['91215'] })]))).toEqual(['INTENSIV_VOR_ZWEITEM_KONTAKT'])
  })

  it('schlägt die 03220 vor, wenn die Regel erfüllt ist und sie nie abgerechnet wurde', () => {
    const h = regeln([schein('2026-2', PERSOENLICH), schein('2026-3', REZEPT), schein('2026-4', PERSOENLICH)])
    expect(chroniker(h)).toEqual(['CHRONIKER_432_ERFUELLT'])
    expect(h.find((x) => x.regel === 'CHRONIKER_432_ERFUELLT')).toMatchObject({ gop: '03220', angaben: { quartale: 3 } })
    expect(regel('CHRONIKER_432_ERFUELLT')?.kategorie).toBe('POTENZIAL')
    // Nicht bei nur zwei Quartalen, nicht ohne chronische Erkrankung, nicht ohne persönlichen Kontakt jetzt, nicht unter 18.
    expect(chroniker(regeln([schein('2026-3', PERSOENLICH), schein('2026-4', PERSOENLICH)]))).toEqual([])
    const banal = { diagnosen: [['J06.9', 'G']] as [string, string][], dauerdiagnosen: [] }
    expect(chroniker(regeln([schein('2026-2', PERSOENLICH, banal), schein('2026-3', PERSOENLICH, banal), schein('2026-4', PERSOENLICH, banal)]))).toEqual([])
    expect(chroniker(regeln([schein('2026-2', PERSOENLICH), schein('2026-3', PERSOENLICH), schein('2026-4', VIDEO)]))).toEqual([])
    const kind = { geburtsdatum: '2015-01-01' }
    expect(chroniker(regeln([schein('2026-2', ['03002'], kind), schein('2026-3', ['03002'], kind), schein('2026-4', ['03002'], kind)]))).toEqual([])
  })

  it('meldet „fehlt" statt „nie abgerechnet", wenn die 03220 schon einmal stand — und nur bei erfüllter Regel', () => {
    expect(chroniker(regeln([schein('2026-2', ['03004', '03220']), schein('2026-3', PERSOENLICH), schein('2026-4', PERSOENLICH)]))).toEqual(['CHRONIKER_FEHLT'])
    // Drei Quartale, aber nur eines persönlich: kein Vorschlag.
    expect(chroniker(regeln([schein('2026-1', ['03004', '03220']), schein('2026-2', REZEPT), schein('2026-3', REZEPT), schein('2026-4', ['01430'])]))).toEqual([])
  })
})
