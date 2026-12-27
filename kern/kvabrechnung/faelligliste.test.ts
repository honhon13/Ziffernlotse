import { describe, expect, it } from 'vitest'
import { faelligliste, faelligschluessel, faelligsumme, filtereFaellig, type Faelligbestand } from './faelligliste'
import { vorschlaegeFuerPatient } from './patientenvorschlag'
import type { Fall, Quartal } from './typen'

/** Die Fällig-Liste: die Vorschläge der Zifferneingabe für alle Patienten auf einmal. Alle Daten erfunden. */

const fall = (nr: string, quartal: Quartal, leistungen: [string, string][], mehr: Partial<Fall> = {}): Fall => ({
  patientennummer: nr,
  quartal,
  geburtsdatum: '1950-03-01',
  geschlecht: 'W',
  kostentraeger: ['1'],
  scheine: 1,
  leistungen: leistungen.map(([datum, gop]) => ({ datum, gop, anzahl: 1 })),
  diagnosen: [{ icd: 'J06.9', sicherheit: 'G', dauerdiagnose: false }],
  ...mehr,
})

function paket(quartale: Quartal[], faelle: Fall[]): Faelligbestand {
  return {
    quartale,
    fall: (nr, q) => faelle.find((f) => f.patientennummer === nr && f.quartal === q),
    istGeladen: (q) => quartale.includes(q),
    faelleIm: (q) => faelle.filter((f) => f.quartal === q),
  }
}
const vier = ['2026-1', '2026-2', '2026-3', '2026-4'] as Quartal[]
const TAG = '2026-11-20'

describe('Fällig-Liste', () => {
  const b = paket(vier, [
    // 7: war im Quartal schon da, ohne Grippeimpfung.
    fall('7', '2026-4', [['2026-10-05', '03004']]),
    // 8: zuletzt im Vorquartal da — im laufenden noch nicht.
    fall('8', '2026-3', [['2026-08-11', '03004']]),
    // 9: geimpft und jung genug, dass sonst nichts ansteht — die Praxis rechnet die Gesundheitsuntersuchung ab.
    fall('9', '2026-4', [['2026-10-06', '03003'], ['2026-10-06', '89111']], { geburtsdatum: '2000-05-05' }),
    fall('9', '2026-1', [['2026-02-02', '03003'], ['2026-02-02', '01732']], { geburtsdatum: '2000-05-05' }),
    // 10: ohne Geburtsdatum.
    fall('10', '2026-4', [['2026-10-06', '03003']], { geburtsdatum: null }),
  ])
  const liste = faelligliste(b, TAG)

  it('zeigt je Person dasselbe wie der Kasten in der Zifferneingabe', () => {
    for (const p of liste.personen) {
      const einzeln = vorschlaegeFuerPatient(p.patientennummer, { bezeichnung: '', fall: (q) => b.fall(p.patientennummer, q) }, b, [], TAG)
      expect(p.posten.map((x) => x.gop)).toEqual(einzeln.vorschlaege.map((v) => v.gop))
    }
    expect(liste.personen.map((p) => p.patientennummer).sort()).toEqual(['7', '8'])
    expect(liste.geprueft).toBe(4)
    expect(liste.ohneDaten).toBe(1)
    expect(liste.quartal).toBe('2026-4')
    expect(liste.seit).toBe('2026-1')
  })

  it('kennt Alter, letzten Kontakt und ob die Person im Quartal schon da war', () => {
    const sieben = liste.personen.find((p) => p.patientennummer === '7')!
    const acht = liste.personen.find((p) => p.patientennummer === '8')!
    expect(sieben).toMatchObject({ alter: 76, letzterKontakt: '2026-10-05', imQuartalDa: true })
    expect(acht).toMatchObject({ alter: 76, letzterKontakt: '2026-08-11', imQuartalDa: false })
    expect(acht.posten.map((x) => x.gop)).toContain('89111')
  })

  it('führt je Posten Schlüssel und Näherungswert, die wertvollste Person zuerst', () => {
    const grippe = liste.personen[0].posten.find((x) => x.gop === '89111')!
    expect(grippe.schluessel).toBe(faelligschluessel(grippe.regel, liste.personen[0].patientennummer, '89111'))
    expect(grippe.cent).toBeGreaterThan(0)
    const werte = liste.personen.map((p) => p.posten.reduce((s, x) => s + x.cent, 0))
    expect(werte).toEqual([...werte].sort((x, y) => y - x))
  })

  it('wer länger als vier Quartale nicht da war, steht nicht auf der Liste', () => {
    const alt = paket(['2025-1', ...vier], [fall('3', '2025-1', [['2025-02-03', '03004']])])
    expect(faelligliste(alt, TAG).geprueft).toBe(0)
  })

  it('eigene Einträge der Zifferneingabe gehen ein', () => {
    const mitEintrag = faelligliste(b, TAG, undefined, (nr) => ({
      bezeichnung: nr,
      fall: (q) => {
        const f = b.fall(nr, q)
        return nr === '8' && q === '2026-4' ? fall('8', '2026-4', [['2026-11-02', '03004'], ['2026-11-02', '89111']]) : f
      },
    }))
    const acht = mitEintrag.personen.find((p) => p.patientennummer === '8')
    expect(acht?.imQuartalDa ?? true).toBe(true)
    expect(acht?.posten.map((x) => x.gop) ?? []).not.toContain('89111')
  })

  it('Vorsorge aus kurzer Vorgeschichte ist als unsicher gekennzeichnet und zunächst verborgen', () => {
    const unsichere = liste.personen.flatMap((p) => p.posten).filter((x) => x.unsicher)
    expect(unsichere.map((x) => x.gop)).toContain('01732')
    const ohne = filtereFaellig(liste.personen, {})
    expect(ohne.flatMap((p) => p.posten).some((x) => x.unsicher)).toBe(false)
    expect(filtereFaellig(liste.personen, { mitUnsicheren: true }).flatMap((p) => p.posten).some((x) => x.unsicher)).toBe(true)
  })

  it('filtert nach Gruppe, nach „noch nicht da" und nach Ausgeblendetem', () => {
    const impfungen = filtereFaellig(liste.personen, { gruppen: new Set(['impfung']) })
    expect(impfungen.length).toBeGreaterThan(0)
    expect(impfungen.flatMap((p) => p.posten).every((x) => x.gruppe === 'impfung')).toBe(true)

    expect(filtereFaellig(liste.personen, { nurNichtDa: true }).map((p) => p.patientennummer)).toEqual(['8'])

    const alle = new Set(liste.personen.find((p) => p.patientennummer === '8')!.posten.map((x) => x.schluessel))
    expect(filtereFaellig(liste.personen, { mitUnsicheren: true, ausgeblendet: alle }).map((p) => p.patientennummer)).toEqual(['7'])
    expect(filtereFaellig(liste.personen, { mitUnsicheren: true, ausgeblendet: alle, mitAusgeblendeten: true })).toHaveLength(2)
  })

  it('summiert Personen, Posten und Wert — auch je Gruppe', () => {
    const sichtbar = filtereFaellig(liste.personen, {})
    const gesamt = faelligsumme(sichtbar)
    const impfung = faelligsumme(sichtbar, 'impfung')
    expect(gesamt.personen).toBe(2)
    expect(gesamt.posten).toBe(sichtbar.reduce((s, p) => s + p.posten.length, 0))
    expect(impfung.posten).toBeLessThanOrEqual(gesamt.posten)
    expect(impfung.cent).toBeLessThanOrEqual(gesamt.cent)
  })

  it('bleibt bei einer großen Praxis schnell', () => {
    const faelle: Fall[] = []
    for (let i = 1; i <= 3000; i++) for (const q of vier) faelle.push(fall(String(i), q, [[`${q.slice(0, 4)}-${String((Number(q.slice(5)) - 1) * 3 + 1).padStart(2, '0')}-10`, '03004']]))
    const jeQuartal = new Map(vier.map((q) => [q, new Map(faelle.filter((f) => f.quartal === q).map((f) => [f.patientennummer, f]))]))
    const gross: Faelligbestand = { quartale: vier, fall: (nr, q) => jeQuartal.get(q)?.get(nr), istGeladen: (q) => vier.includes(q), faelleIm: (q) => [...(jeQuartal.get(q)?.values() ?? [])] }
    const beginn = Date.now()
    const l = faelligliste(gross, TAG)
    expect(l.personen).toHaveLength(3000)
    expect(Date.now() - beginn).toBeLessThan(15_000)
    // Die Grenze steht oben; die übliche Zeitgrenze von 5 s je Test reißt ein langsamer Bau-Rechner schon vorher.
  }, 30_000)
})
