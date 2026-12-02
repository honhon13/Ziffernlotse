import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { stelleAus, type Lizenz } from '@kern/produkt/lizenz'
import { leseSperrliste, pruefeKiAusweis } from './kiausweis'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const OEFFENTLICH = [publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')]
const LIZENZ: Lizenz = { nr: 'ZL-2026-0007', kunde: 'Praxis Beispiel', bis: '2027-06-30', merkmale: ['ki'], regionen: ['kvwl'], ausgestellt: '2026-11-29' }
const kopf = (lizenz: Lizenz) => `Bearer ${stelleAus(lizenz, privateKey)}`
const AM = (tag: string) => Date.parse(`${tag}T12:00:00Z`)

describe('Ausweis für die KI-Frage', () => {
  it('eine gültige Lizenz mit KI darf fragen', () => {
    expect(pruefeKiAusweis(kopf(LIZENZ), OEFFENTLICH, [], AM('2027-06-30'))).toEqual({ ok: true, nr: 'ZL-2026-0007', region: 'kvwl' })
  })

  it('nennt den KV-Bezirk der Lizenz — danach richtet sich die KI-Frage', () => {
    expect(pruefeKiAusweis(kopf({ ...LIZENZ, regionen: ['kvb'] }), OEFFENTLICH, [], AM('2027-06-30'))).toMatchObject({ ok: true, region: 'kvb' })
    // Ältere Lizenzen ohne Bezirk gelten für Westfalen-Lippe.
    expect(pruefeKiAusweis(kopf({ ...LIZENZ, regionen: [] }), OEFFENTLICH, [], AM('2027-06-30'))).toMatchObject({ ok: true, region: 'kvwl' })
  })

  it('ohne Ausweis, mit Unsinn oder mit fremder Unterschrift: 401', () => {
    expect(pruefeKiAusweis(null, OEFFENTLICH, [])).toMatchObject({ ok: false, status: 401 })
    expect(pruefeKiAusweis('Bearer irgendwas-das-lang-genug-ist-12345', OEFFENTLICH, [])).toMatchObject({ ok: false, status: 401 })
    const fremd = `Bearer ${stelleAus(LIZENZ, generateKeyPairSync('ed25519').privateKey)}`
    expect(pruefeKiAusweis(fremd, OEFFENTLICH, [], AM('2027-01-01'))).toMatchObject({ ok: false, status: 401 })
  })

  it('abgelaufen — auch in der Kulanzfrist des Programms: 403', () => {
    expect(pruefeKiAusweis(kopf(LIZENZ), OEFFENTLICH, [], AM('2027-07-01'))).toMatchObject({ ok: false, status: 403 })
  })

  it('ohne den Zusatz KI: 403', () => {
    expect(pruefeKiAusweis(kopf({ ...LIZENZ, merkmale: [] }), OEFFENTLICH, [], AM('2027-01-01'))).toMatchObject({ ok: false, status: 403 })
  })

  it('auf der Sperrliste: 403', () => {
    const gesperrt = leseSperrliste(' ZL-2026-0001, ZL-2026-0007 ,')
    expect(gesperrt).toEqual(['ZL-2026-0001', 'ZL-2026-0007'])
    expect(pruefeKiAusweis(kopf(LIZENZ), OEFFENTLICH, gesperrt, AM('2027-01-01'))).toMatchObject({ ok: false, status: 403 })
    expect(leseSperrliste(undefined)).toEqual([])
  })
})
