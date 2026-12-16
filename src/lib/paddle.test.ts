import { createHmac, generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { bewerte, pruefeSchluessel, stelleAus } from '@kern/produkt/lizenz'
import { ladeKasse, leseKauf, lizenzAusKauf, lizenznummer, pruefeSignatur } from './paddle'

const PREISE = { lizenz: 'pri_01lizenzlizenzliz', basis: 'pri_01basisbasisbasis', pro: 'pri_01proproproprop' }
const GEHEIM = 'pdl_ntfset_geheim'
const signiere = (roh: string, ts: number, geheim = GEHEIM) => `ts=${ts};h1=${createHmac('sha256', geheim).update(`${ts}:${roh}`).digest('hex')}`

const TRANSAKTION = {
  id: 'txn_01hv8wptq8987qeep44cyrewp9',
  status: 'completed',
  customer_id: 'ctm_01hv8wt8nffez4p2t6typn4a5j',
  business_id: 'biz_01hv8x2d4grb3vpq3m6xm1dz6h',
  subscription_id: 'sub_01hv8x29kz0t586xy6zn1a62ny',
  billed_at: '2026-12-01T09:15:00Z',
  billing_period: { starts_at: '2026-12-01T09:15:00Z', ends_at: '2027-12-01T09:15:00Z' },
  items: [{ price: { id: PREISE.lizenz }, quantity: 1 }],
  custom_data: { region: 'kvwl' },
}

describe('Webhook-Unterschrift von Paddle', () => {
  const roh = JSON.stringify({ event_type: 'transaction.completed' })
  const jetzt = Date.parse('2026-12-01T09:16:00Z')
  const ts = Math.floor(jetzt / 1000)

  it('eine echte Unterschrift wird angenommen', () => {
    expect(pruefeSignatur(signiere(roh, ts), roh, GEHEIM, jetzt)).toBe(true)
  })

  it('verändert, fremd, veraltet oder fehlend: abgewiesen', () => {
    expect(pruefeSignatur(signiere(roh, ts), `${roh} `, GEHEIM, jetzt)).toBe(false)
    expect(pruefeSignatur(signiere(roh, ts, 'anderes'), roh, GEHEIM, jetzt)).toBe(false)
    expect(pruefeSignatur(signiere(roh, ts - 3600), roh, GEHEIM, jetzt)).toBe(false)
    expect(pruefeSignatur(null, roh, GEHEIM, jetzt)).toBe(false)
    expect(pruefeSignatur(signiere(roh, ts), roh, '', jetzt)).toBe(false)
    expect(pruefeSignatur('ts=abc;h1=zz', roh, GEHEIM, jetzt)).toBe(false)
  })
})

describe('Kauf aus einer Transaktion', () => {
  it('eine bezahlte Transaktion der Lizenz wird zum Kauf bis zum Ende des Jahres', () => {
    expect(leseKauf(TRANSAKTION, PREISE)).toEqual({
      transaktion: TRANSAKTION.id,
      abo: TRANSAKTION.subscription_id,
      tarif: 'lizenz',
      bis: '2027-12-01',
      ausgestellt: '2026-12-01',
      region: 'kvwl',
      kunde: TRANSAKTION.customer_id,
      firma: TRANSAKTION.business_id,
    })
  })

  it('alte Abos (Basis, Pro) werden zu ihrem alten Preis erkannt, auch in der Form price_id', () => {
    expect(leseKauf({ ...TRANSAKTION, items: [{ price_id: PREISE.basis }] }, PREISE)?.tarif).toBe('basis')
    expect(leseKauf({ ...TRANSAKTION, items: [{ price_id: PREISE.pro }] }, PREISE)?.tarif).toBe('pro')
  })

  it('ohne eingerichtete alte Preise zählt nur die Lizenz', () => {
    expect(leseKauf({ ...TRANSAKTION, items: [{ price_id: PREISE.basis }] }, { lizenz: PREISE.lizenz })).toBeNull()
  })

  it('bei einem Wechsel stehen alter und neuer Preis drin: die Lizenz gewinnt', () => {
    expect(leseKauf({ ...TRANSAKTION, items: [{ price: { id: PREISE.pro } }, { price: { id: PREISE.lizenz } }] }, PREISE)?.tarif).toBe('lizenz')
  })

  it('unbezahlt, fremder Preis oder ohne Abo: kein Kauf', () => {
    expect(leseKauf({ ...TRANSAKTION, status: 'ready' }, PREISE)).toBeNull()
    expect(leseKauf({ ...TRANSAKTION, items: [{ price: { id: 'pri_01fremdfremdfremd' } }] }, PREISE)).toBeNull()
    expect(leseKauf({ ...TRANSAKTION, subscription_id: null }, PREISE)).toBeNull()
    expect(leseKauf({ ...TRANSAKTION, billing_period: null }, PREISE)).toBeNull()
    expect(leseKauf(null, PREISE)).toBeNull()
  })

  it('ein unbekannter oder nicht verfügbarer Bezirk fällt auf den Standard zurück', () => {
    expect(leseKauf({ ...TRANSAKTION, custom_data: { region: 'mond' } }, PREISE)?.region).toBe('kvwl')
    expect(leseKauf({ ...TRANSAKTION, custom_data: null }, PREISE)?.region).toBe('kvwl')
  })
})

describe('Lizenz aus einem Kauf', () => {
  const kauf = leseKauf(TRANSAKTION, PREISE)!
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const oeffentlich = [publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')]

  it('Nummer aus dem Abo, die Lizenz enthält alles, gilt bis zum Ende des bezahlten Jahres', () => {
    const lizenz = lizenzAusKauf(kauf, 'Praxis Dr. Beispiel')
    expect(lizenz).toEqual({ nr: 'ZL-01HV8X29KZ0T586XY6ZN1A62NY', kunde: 'Praxis Dr. Beispiel', bis: '2027-12-01', merkmale: ['ki'], regionen: ['kvwl'], ausgestellt: '2026-12-01' })
    const stand = bewerte({ lizenz, ersterStart: '2026-12-01', heute: '2027-06-01', region: 'kvwl' })
    expect(stand).toMatchObject({ zustand: 'aktiv', ki: true, tarif: 'lizenz' })
  })

  it('derselbe Kauf ergibt denselben Schlüssel — Abholen und E-Mail stimmen überein', () => {
    const a = stelleAus(lizenzAusKauf(kauf, 'Praxis'), privateKey)
    const b = stelleAus(lizenzAusKauf(leseKauf(TRANSAKTION, PREISE)!, 'Praxis'), privateKey)
    expect(a).toBe(b)
    expect(pruefeSchluessel(a, oeffentlich)?.nr).toBe(lizenznummer(TRANSAKTION.subscription_id))
  })

  it('ein leerer Name wird zu „Praxis"', () => {
    expect(lizenzAusKauf(kauf, '  ').kunde).toBe('Praxis')
  })
})

describe('Kasse', () => {
  it('erst mit Token und dem Preis der Lizenz eingerichtet; alte Preise sind optional', () => {
    expect(ladeKasse({})).toBeNull()
    expect(ladeKasse({ PADDLE_CLIENT_TOKEN: 'live_x', PADDLE_PREIS_BASIS: 'pri_a', PADDLE_PREIS_PRO: 'pri_b' })).toBeNull()
    expect(ladeKasse({ PADDLE_CLIENT_TOKEN: 'live_x', PADDLE_PREIS: 'pri_l' })).toEqual({ clientToken: 'live_x', sandbox: false, preise: { lizenz: 'pri_l' } })
    expect(ladeKasse({ PADDLE_CLIENT_TOKEN: 'test_x', PADDLE_PREIS: 'pri_l', PADDLE_PREIS_BASIS: 'pri_a', PADDLE_PREIS_PRO: 'pri_b', PADDLE_UMGEBUNG: 'sandbox' })).toEqual({ clientToken: 'test_x', sandbox: true, preise: { lizenz: 'pri_l', basis: 'pri_a', pro: 'pri_b' } })
  })
})
