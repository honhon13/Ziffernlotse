import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { pruefeSchluessel, stelleAus, type Lizenz } from '@kern/produkt/lizenz'
import { LIZENZ_OEFFENTLICH } from '@kern/produkt/lizenzschluessel'
import { leseZusatzschluessel } from '@kern/produkt/zusatzschluessel'
import { oeffentlicheSchluessel } from './oeffentlich'

const paar = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  return { privat: privateKey, oeffentlich: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64') }
}
const LIZENZ: Lizenz = { nr: 'ZL-STAGING-1', kunde: 'Testpraxis', bis: '2027-12-31', merkmale: [], regionen: ['kvwl'], ausgestellt: '2026-12-13' }

describe('Zusätzliche Lizenzschlüssel (Staging)', () => {
  it('liest eine Liste und weist Unsinn ab', () => {
    const a = paar().oeffentlich
    const b = paar().oeffentlich
    expect(leseZusatzschluessel(undefined)).toEqual([])
    expect(leseZusatzschluessel(' ')).toEqual([])
    expect(leseZusatzschluessel(`${a}, ${b}`)).toEqual([a, b])
    expect(() => leseZusatzschluessel('-----BEGIN PRIVATE KEY-----')).toThrow()
  })

  it('ohne Variable gilt nur die Liste des Programms (Prod)', () => {
    expect(oeffentlicheSchluessel({})).toEqual(LIZENZ_OEFFENTLICH)
  })

  it('mit Variable nimmt der Dienst Staging-Schlüssel an, die Liste des Programms nicht', () => {
    const staging = paar()
    const text = stelleAus(LIZENZ, staging.privat)
    expect(pruefeSchluessel(text, LIZENZ_OEFFENTLICH)).toBeNull()
    expect(pruefeSchluessel(text, oeffentlicheSchluessel({ LIZENZ_OEFFENTLICH_ZUSATZ: staging.oeffentlich }))?.nr).toBe('ZL-STAGING-1')
  })

  it('eine kaputte Variable legt den Dienst nicht lahm', () => {
    expect(oeffentlicheSchluessel({ LIZENZ_OEFFENTLICH_ZUSATZ: 'falsch' })).toEqual(LIZENZ_OEFFENTLICH)
  })
})
