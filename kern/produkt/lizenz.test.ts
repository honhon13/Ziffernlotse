import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { KULANZTAGE, TESTTAGE, bewerte, testDauer, testEnde, pruefeSchluessel, standtext, stelleAus, tageZwischen, type Lizenz } from './lizenz'

const paar = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  return { privat: privateKey, oeffentlich: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64') }
}
const LIZENZ: Lizenz = { nr: 'ZL-2026-0001', kunde: 'Praxis Beispiel', bis: '2027-12-31', merkmale: ['ki'], regionen: ['kvwl'], ausgestellt: '2026-11-29' }

describe('Lizenzschlüssel', () => {
  const a = paar()
  const schluessel = stelleAus(LIZENZ, a.privat)

  it('ein ausgestellter Schlüssel wird mit dem passenden öffentlichen Schlüssel gelesen', () => {
    expect(schluessel.startsWith('ZL1-')).toBe(true)
    expect(pruefeSchluessel(schluessel, [a.oeffentlich])).toEqual(LIZENZ)
  })

  it('Leerzeichen und Zeilenumbrüche vom Einfügen stören nicht', () => {
    const zerhackt = `  ${schluessel.slice(0, 40)}\n${schluessel.slice(40, 90)} \r\n${schluessel.slice(90)}  `
    expect(pruefeSchluessel(zerhackt, [a.oeffentlich])).toEqual(LIZENZ)
  })

  it('ein fremder Schlüssel, eine leere Liste und Unsinn werden abgelehnt', () => {
    expect(pruefeSchluessel(schluessel, [paar().oeffentlich])).toBeNull()
    expect(pruefeSchluessel(schluessel, [])).toBeNull()
    expect(pruefeSchluessel('ZL1-abc.def', [a.oeffentlich])).toBeNull()
    expect(pruefeSchluessel('irgendwas', [a.oeffentlich])).toBeNull()
    expect(pruefeSchluessel(42, [a.oeffentlich])).toBeNull()
  })

  it('veränderte Angaben fallen an der Unterschrift auf', () => {
    const [, unterschrift] = schluessel.slice(4).split('.')
    const gefaelscht = `ZL1-${Buffer.from(JSON.stringify({ ...LIZENZ, bis: '2099-12-31' })).toString('base64url')}.${unterschrift}`
    expect(pruefeSchluessel(gefaelscht, [a.oeffentlich])).toBeNull()
  })

  it('nach einem Schlüsselwechsel gelten alte und neue Lizenzen', () => {
    const b = paar()
    expect(pruefeSchluessel(schluessel, [b.oeffentlich, a.oeffentlich])).toEqual(LIZENZ)
    expect(pruefeSchluessel(stelleAus(LIZENZ, b.privat), [b.oeffentlich, a.oeffentlich])).toEqual(LIZENZ)
  })

  it('unbekannte Zusätze fallen weg, unvollständige Angaben werden nicht ausgestellt', () => {
    const mitFremdem = stelleAus({ ...LIZENZ, merkmale: ['ki', 'unbekannt'] as never }, a.privat)
    expect(pruefeSchluessel(mitFremdem, [a.oeffentlich])?.merkmale).toEqual(['ki'])
    expect(() => stelleAus({ ...LIZENZ, bis: '31.12.2027' }, a.privat)).toThrow()
    expect(() => stelleAus({ ...LIZENZ, kunde: ' ' }, a.privat)).toThrow()
  })
})

describe('Lizenzstand', () => {
  it('rechnet Tage über Monats- und Jahresgrenzen', () => {
    expect(tageZwischen('2026-12-31', '2027-01-01')).toBe(1)
    expect(tageZwischen('2027-03-01', '2027-02-27')).toBe(-2)
  })

  it('Standard-Testzeit ist 7 Tage', () => {
    expect(TESTTAGE).toBe(7)
  })

  it('ohne Lizenz: 7 Tage Test, danach gesperrt', () => {
    expect(bewerte({ lizenz: null, ersterStart: '2026-11-29', heute: '2026-11-29' })).toMatchObject({ zustand: 'test', gesperrt: false, tage: TESTTAGE, ki: false })
    expect(bewerte({ lizenz: null, ersterStart: '2026-11-29', heute: '2026-12-05' })).toMatchObject({ zustand: 'test', tage: 1 })
    expect(bewerte({ lizenz: null, ersterStart: '2026-11-29', heute: '2026-12-06' })).toMatchObject({ zustand: 'testende', gesperrt: true })
  })

  it('Testlizenz: letzter Tag zählt mit, auch über Monatsgrenzen; Dauer lässt sich zurückrechnen', () => {
    expect(testEnde('2026-12-14')).toBe('2026-12-20')
    expect(testEnde('2026-12-28', 7)).toBe('2027-01-03')
    expect(testEnde('2026-12-14', 1)).toBe('2026-12-14')
    expect(testEnde('2026-12-14', 30)).toBe('2027-01-12')
    expect(testDauer('2026-12-14', testEnde('2026-12-14', 21))).toBe(21)
  })

  it('Testlizenz (Merkmal test): zählt als Testzeitraum, endet ohne Kulanz', () => {
    const TEST: Lizenz = { ...LIZENZ, merkmale: ['ki', 'test'], bis: testEnde('2026-12-14') }
    const am = (heute: string) => bewerte({ lizenz: TEST, ersterStart: '2026-01-01', heute, region: 'kvwl' })
    expect(am('2026-12-14')).toMatchObject({ zustand: 'test', gesperrt: false, tage: 7, ki: true, nr: TEST.nr, bis: '2026-12-20' })
    expect(am('2026-12-20')).toMatchObject({ zustand: 'test', gesperrt: false, tage: 1 })
    expect(am('2026-12-21')).toMatchObject({ zustand: 'testende', gesperrt: true, tage: 0, ki: false })
    expect(standtext(am('2026-12-18'))).toBe('Testzeitraum bis 20.12.2026 — noch 3 Tage')
    expect(standtext(am('2026-12-21'))).toBe('Testzeitraum am 20.12.2026 beendet')
  })

  it('eine zurückgestellte Uhr verlängert den Test nicht über die Testzeit', () => {
    expect(bewerte({ lizenz: null, ersterStart: '2026-11-29', heute: '2026-01-01' }).tage).toBe(TESTTAGE)
  })

  it('mit Lizenz: gültig bis einschließlich des letzten Tages, dann Kulanz, dann gesperrt', () => {
    const am = (heute: string) => bewerte({ lizenz: LIZENZ, ersterStart: '2026-01-01', heute, region: 'kvwl' })
    expect(am('2027-12-31')).toMatchObject({ zustand: 'aktiv', gesperrt: false, tage: 0, ki: true, kunde: 'Praxis Beispiel' })
    expect(am('2028-01-01')).toMatchObject({ zustand: 'kulanz', gesperrt: false, tage: KULANZTAGE - 1, ki: false })
    expect(am('2028-01-14')).toMatchObject({ zustand: 'kulanz', tage: 0 })
    expect(am('2028-01-15')).toMatchObject({ zustand: 'abgelaufen', gesperrt: true })
  })

  it('eine Lizenz ohne KI erlaubt die KI nicht', () => {
    expect(bewerte({ lizenz: { ...LIZENZ, merkmale: [] }, ersterStart: '2026-01-01', heute: '2027-01-01' }).ki).toBe(false)
    expect(bewerte({ lizenz: { ...LIZENZ, merkmale: [] }, ersterStart: '2026-01-01', heute: '2027-01-01' }).tarif).toBe('lizenz')
    expect(bewerte({ lizenz: LIZENZ, ersterStart: '2026-01-01', heute: '2027-01-01' }).tarif).toBe('lizenz')
    expect(bewerte({ lizenz: null, ersterStart: '2026-01-01', heute: '2026-01-02' }).tarif).toBeNull()
  })

  it('eine Lizenz für einen anderen KV-Bezirk zählt nicht; ohne Bezirksangabe gilt sie überall', () => {
    expect(bewerte({ lizenz: LIZENZ, ersterStart: '2026-01-01', heute: '2027-01-01', region: 'kvno' }).zustand).toBe('testende')
    expect(bewerte({ lizenz: { ...LIZENZ, regionen: [] }, ersterStart: '2026-01-01', heute: '2027-01-01', region: 'kvno' }).zustand).toBe('aktiv')
  })

  it('nennt den Stand in einem Satz', () => {
    expect(standtext(bewerte({ lizenz: null, ersterStart: '2026-11-29', heute: '2026-12-05' }))).toBe('Testzeitraum — noch 1 Tag')
    expect(standtext(bewerte({ lizenz: LIZENZ, ersterStart: '2026-01-01', heute: '2027-01-01' }))).toBe('Lizenz gültig bis 31.12.2027')
  })
})
