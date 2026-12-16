import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { leseKauf } from '@/lib/paddle'
import { ladeKunden, ladeLizenzen, ladeZahlungen, naechsteNummer } from './daten'
import { db, eingebaut, eingebauteErlaubt, setzeDatenbank, zeile, zeilen } from './db'
import { SCHEMA } from './schema'
import { betraege, erfasseAbo, erfasseErstattung, erfasseKauf, gesperrteLizenzen, leseTestanmeldung, loescheAlteTests, meldeTestAn, vergissSperrliste, zaehleDownload } from './erfassung'
import { csvZeile, euro, gebuehrFehlt, istGebuehr, lizenzStatus, paddleGebuehr, umsatzJeMonat, umsatzlage, verlaengerungen, zahlt } from './kennzahlen'
import { hashePasswort, passwortMangel, pruefePasswort, zufallsPasswort } from './passwort'
import { leseAdminAdressen } from './adressen'

const HEUTE = '2027-03-15'
const lizenz = (bis: string, mehr: Partial<Parameters<typeof lizenzStatus>[0]> = {}) => ({ bis, gesperrt: false, quelle: 'paddle', preis_monat_cent: 5000, ...mehr })

describe('Passwörter', () => {
  it('hasht mit Salz und prüft', async () => {
    const a = await hashePasswort('richtig-langes-passwort')
    const b = await hashePasswort('richtig-langes-passwort')
    expect(a).not.toBe(b)
    expect(a.startsWith('scrypt$65536$8$1$')).toBe(true)
    expect(await pruefePasswort('richtig-langes-passwort', a)).toBe(true)
    expect(await pruefePasswort('richtig-langes-passworT', a)).toBe(false)
    expect(await pruefePasswort('x', 'unsinn')).toBe(false)
    expect(await pruefePasswort('x', 'scrypt$9999999999$8$1$AA$AA')).toBe(false)
  })

  it('verlangt ein ordentliches neues Passwort', () => {
    expect(passwortMangel('kurz', 'kurz', 'a@b.de')).toMatch(/mindestens/)
    expect(passwortMangel('abcdefghijklm', 'abcdefghijkln', 'a@b.de')).toMatch(/stimmen nicht/)
    expect(passwortMangel('praxis.mueller-2027', 'praxis.mueller-2027', 'praxis.mueller@example.de')).toMatch(/E-Mail/)
    expect(passwortMangel('aaaaaaaaaaaaaa', 'aaaaaaaaaaaaaa', 'a@b.de')).toMatch(/gleichförmig/)
    expect(passwortMangel('Lotse-fährt-2027!', 'Lotse-fährt-2027!', 'a@b.de')).toBeNull()
  })

  it('erzeugt lesbare Zufallspasswörter', () => {
    const p = zufallsPasswort(20)
    expect(p).toMatch(/^[a-zA-Z2-9]{5}(-[a-zA-Z2-9]{5}){3}$/)
    expect(p).not.toMatch(/[01lOI]/)
  })
})

describe('Kennzahlen', () => {
  it('ordnet den Stand einer Lizenz zu', () => {
    expect(lizenzStatus(lizenz('2027-12-31'), HEUTE)).toBe('aktiv')
    expect(lizenzStatus(lizenz('2027-04-10'), HEUTE)).toBe('laeuftAus')
    expect(lizenzStatus(lizenz('2027-12-31', { abo_status: 'canceled' }), HEUTE)).toBe('gekuendigt')
    expect(lizenzStatus(lizenz('2027-12-31', { kuendigung_zum: '2027-12-31' }), HEUTE)).toBe('gekuendigt')
    expect(lizenzStatus(lizenz('2027-03-10'), HEUTE)).toBe('kulanz')
    expect(lizenzStatus(lizenz('2027-02-01'), HEUTE)).toBe('abgelaufen')
    expect(lizenzStatus(lizenz('2027-12-31', { gesperrt: true }), HEUTE)).toBe('gesperrt')
  })

  it('rechnet die MRR nur aus aktiven Kunden mit Status „Kunde“ und Gebühr', () => {
    const kunde = (id: number, mehr: Partial<Parameters<typeof zahlt>[0]> = {}) => ({ id, status: 'kunde', aktiv: true, gebuehr_monat_cent: 5000, paddle_kunde: null, ...mehr })
    const kunden = [
      kunde(1, { paddle_kunde: 'ctm_1' }),
      kunde(2, { gebuehr_monat_cent: 8000, paddle_kunde: 'ctm_2' }),
      kunde(3, { status: 'test', gebuehr_monat_cent: 8000 }),
      kunde(4, { status: 'interessent' }),
      kunde(5, { aktiv: false, gebuehr_monat_cent: 8000 }),
      kunde(6, { gebuehr_monat_cent: null }),
      kunde(7, { status: 'ehemalig' }),
      kunde(8),
    ]
    const lizenzen = [
      lizenz('2027-12-31', { kunde_id: 1 }),
      // Zwei Lizenzen desselben Kunden zählen nicht doppelt; beide gekündigt → seine Gebühr fällt weg.
      lizenz('2027-12-31', { kunde_id: 2, preis_monat_cent: 8000, abo_status: 'canceled' }),
      lizenz('2027-10-31', { kunde_id: 2, preis_monat_cent: 8000, kuendigung_zum: '2027-10-31' }),
      // Testlizenz mit Preis: zählt nicht, weil der Kunde testet.
      lizenz('2027-12-31', { kunde_id: 3, preis_monat_cent: 8000 }),
      lizenz('2027-01-01', { kunde_id: 8 }),
    ]
    const lage = umsatzlage(kunden, lizenzen, HEUTE)
    expect(lage).toMatchObject({ mrr: 18000, arr: 216000, mrrGekuendigt: 8000, zahlend: 3, ohneGebuehr: 1, laufend: 4, jeKunde: 6000 })
    expect(lage.jeGebuehr.map((g) => [g.name, g.anzahl, g.mrr])).toEqual([
      // Die Lizenz steht immer da, frühere Tarife nur, solange jemand zu ihnen zahlt.
      ['Ziffernlotse', 0, 0],
      ['Basis (bis 12/2026)', 2, 10000],
      ['Pro (bis 12/2026)', 1, 8000],
    ])
    expect(paddleGebuehr(60000)).toBe(3050)
    expect(lage.gebuehrMonat).toBe(Math.round((paddleGebuehr(60000) + paddleGebuehr(96000)) / 12))
    expect(gebuehrFehlt(kunden[5])).toBe(true)
    expect([istGebuehr(9900), istGebuehr(5000), istGebuehr(8000), istGebuehr(6500), istGebuehr(0)]).toEqual([true, true, true, false, false])
  })

  it('zählt bei Verlängerungen nur Lizenzen zahlender Kunden, wenn Kunden angegeben sind', () => {
    const kunden = [
      { id: 1, status: 'kunde', aktiv: true, gebuehr_monat_cent: 5000 },
      { id: 2, status: 'test', aktiv: true, gebuehr_monat_cent: 5000 },
    ]
    const v = verlaengerungen([lizenz('2027-04-01', { kunde_id: 1 }), lizenz('2027-04-01', { kunde_id: 2 }), lizenz('2027-04-01')], HEUTE, 90, kunden)
    expect(v.lizenzen).toHaveLength(1)
  })

  it('findet Verlängerungen, aber keine gekündigten', () => {
    const v = verlaengerungen([lizenz('2027-04-01'), lizenz('2027-04-01', { kuendigung_zum: '2027-04-01' }), lizenz('2027-09-01'), lizenz('2027-04-01', { preis_monat_cent: 0 })], HEUTE, 90)
    expect(v.lizenzen).toHaveLength(1)
    expect(v.betrag).toBe(60000)
  })

  it('verteilt Zahlungen auf Monate und lässt Erstattungen weg', () => {
    const m = umsatzJeMonat(
      [
        { netto_cent: 60000, bezahlt_am: '2027-03-01T10:00:00Z', erstattet: false },
        { netto_cent: 96000, bezahlt_am: '2027-03-02T10:00:00Z', erstattet: true },
        { netto_cent: 60000, bezahlt_am: '2026-04-30T10:00:00Z', erstattet: false },
        { netto_cent: 60000, bezahlt_am: '2026-03-31T10:00:00Z', erstattet: false },
      ],
      HEUTE,
      12
    )
    expect(m).toHaveLength(12)
    expect(m[0]).toEqual({ monat: '2026-04', netto: 60000, anzahl: 1 })
    expect(m[11]).toEqual({ monat: '2027-03', netto: 60000, anzahl: 1 })
  })

  it('formatiert Euro und CSV', () => {
    expect(euro(5000)).toBe('50 €')
    expect(euro(123450)).toBe('1.234,50 €')
    expect(csvZeile(['a;b', 'x"y', '=SUMME(A1)', 3, null])).toBe('"a;b";"x""y";\'=SUMME(A1);3;')
  })
})

// Ein altes Pro-Abo (vor der Umstellung auf eine Lizenz): läuft zu seinem Preis weiter.
const PREISE = { lizenz: 'pri_01lizenzlizenzliz', basis: 'pri_01basisbasisbasis', pro: 'pri_01proproproprop' }
const TRANSAKTION = {
  id: 'txn_01hv8wptq8987qeep44cyrewp9',
  status: 'completed',
  customer_id: 'ctm_01hv8wt8nffez4p2t6typn4a5j',
  business_id: null,
  subscription_id: 'sub_01hv8x29kz0t586xy6zn1a62ny',
  billed_at: '2026-12-01T09:15:00Z',
  currency_code: 'EUR',
  billing_period: { starts_at: '2026-12-01T09:15:00Z', ends_at: '2027-12-01T09:15:00Z' },
  items: [{ price: { id: PREISE.pro }, quantity: 1 }],
  details: { totals: { subtotal: '96000', tax: '18240', total: '114240', fee: '5762' } },
}

describe('Erfassung in der Datenbank', () => {
  beforeAll(async () => setzeDatenbank(await eingebaut()))
  afterAll(() => setzeDatenbank(null))

  it('liest die Beträge einer Transaktion', () => {
    expect(betraege(TRANSAKTION)).toEqual({ netto: 96000, steuer: 18240, gebuehr: 5762, waehrung: 'EUR' })
    expect(betraege(null)).toEqual({ netto: 0, steuer: 0, gebuehr: null, waehrung: 'EUR' })
  })

  it('trägt einen Kauf ein — wiederholt ohne Doppel', async () => {
    const kauf = leseKauf(TRANSAKTION, PREISE)!
    for (let i = 0; i < 2; i++) await erfasseKauf({ kauf, praxis: 'Praxis Beispiel', email: 'praxis@example.de', schluessel: 'ZL1-abc.def', versandt: i === 0, transaktion: TRANSAKTION })
    const kunden = await ladeKunden()
    expect(kunden).toHaveLength(1)
    expect(kunden[0]).toMatchObject({ praxis: 'Praxis Beispiel', email: 'praxis@example.de', status: 'kunde', aktiv: true, gebuehr_monat_cent: 8000, lizenzen: 1, laufend_bis: '2027-12-01' })
    const [l] = await ladeLizenzen()
    expect(l).toMatchObject({ nr: 'ZL-01HV8X29KZ0T586XY6ZN1A62NY', tarif: 'pro', bis: '2027-12-01', quelle: 'paddle', preis_monat_cent: 8000, schluessel: 1 })
    const [z] = await ladeZahlungen()
    expect(z).toMatchObject({ netto_cent: 96000, steuer_cent: 18240, gebuehr_cent: 5762, tarif: 'pro', praxis: 'Praxis Beispiel' })
    const [s] = await zeilen<{ versandt_an: string | null }>('SELECT versandt_an FROM schluessel')
    expect(s.versandt_an).toBe('praxis@example.de')
  })

  it('verlängert dieselbe Lizenz bei der nächsten Zahlung', async () => {
    const naechste = { ...TRANSAKTION, id: 'txn_02hv8wptq8987qeep44cyrewp9', billed_at: '2027-12-01T09:15:00Z', billing_period: { starts_at: '2027-12-01T09:15:00Z', ends_at: '2028-12-01T09:15:00Z' } }
    await erfasseKauf({ kauf: leseKauf(naechste, PREISE)!, praxis: 'Praxis Beispiel', email: null, schluessel: 'ZL1-neu.neu', versandt: false, transaktion: naechste })
    const liste = await ladeLizenzen()
    expect(liste).toHaveLength(1)
    expect(liste[0]).toMatchObject({ bis: '2028-12-01', schluessel: 2 })
    expect(await ladeZahlungen()).toHaveLength(2)
  })

  it('merkt sich Kündigung und Erstattung', async () => {
    expect(await erfasseAbo({ id: 'sub_01hv8x29kz0t586xy6zn1a62ny', status: 'active', next_billed_at: null, scheduled_change: { action: 'cancel', effective_at: '2028-12-01T09:15:00Z' } })).toBe(true)
    expect(await erfasseAbo({ id: 'kaputt', status: 'active' })).toBe(false)
    const [l] = await ladeLizenzen()
    expect(l).toMatchObject({ abo_status: 'active', kuendigung_zum: '2028-12-01' })
    expect(lizenzStatus(l, '2028-01-01')).toBe('gekuendigt')

    expect(await erfasseErstattung({ action: 'refund', status: 'pending_approval', transaction_id: TRANSAKTION.id })).toBeNull()
    expect(await erfasseErstattung({ action: 'refund', status: 'approved', transaction_id: TRANSAKTION.id })).toBe('ZL-01HV8X29KZ0T586XY6ZN1A62NY')
    expect((await ladeZahlungen()).find((z) => z.transaktion === TRANSAKTION.id)?.erstattet).toBe(true)
  })

  it('liest die Sperrliste aus der Datenbank', async () => {
    vergissSperrliste()
    expect(await gesperrteLizenzen()).toEqual([])
    await zeilen(`UPDATE lizenzen SET gesperrt = true`)
    vergissSperrliste()
    expect(await gesperrteLizenzen()).toEqual(['ZL-01HV8X29KZ0T586XY6ZN1A62NY'])
  })

  it('zählt Downloads ohne Angaben zur Person', async () => {
    await zaehleDownload('windows', 'einrichtung', 'de')
    await zaehleDownload('windows', 'einrichtung', 'DE')
    await zaehleDownload('mac', 'aktualisierung', null)
    const z = await zeilen<{ plattform: string; land: string; anzahl: number }>('SELECT plattform, land, anzahl FROM downloads ORDER BY plattform')
    expect(z).toEqual([
      { plattform: 'mac', land: '', anzahl: 1 },
      { plattform: 'windows', land: 'DE', anzahl: 2 },
    ])
  })

  it('trägt bestehenden zahlenden Kunden einmalig die Gebühr ihres Tarifs nach', async () => {
    const [alt] = await zeilen<{ id: number }>(`INSERT INTO kunden (praxis, status) VALUES ('Altkunde', 'kunde') RETURNING id`)
    const [tester] = await zeilen<{ id: number }>(`INSERT INTO kunden (praxis, status) VALUES ('Tester', 'test') RETURNING id`)
    await zeilen(`INSERT INTO lizenzen (nr, kunde_id, tarif, bis, ausgestellt, preis_monat_cent) VALUES ('ZL-ALT-0001', $1, 'basis', '2027-01-01', '2026-01-01', 5000), ('ZL-ALT-0002', $1, 'pro', '2028-01-01', '2027-01-01', 8000), ('ZL-ALT-0003', $2, 'pro', '2028-01-01', '2027-01-01', 8000)`, [alt.id, tester.id])
    await (await db()).ausfuehren(SCHEMA)
    const gebuehr = async (id: number) => (await zeilen<{ g: number | null }>('SELECT gebuehr_monat_cent AS g FROM kunden WHERE id = $1', [id]))[0].g
    expect(await gebuehr(alt.id)).toBe(8000)
    expect(await gebuehr(tester.id)).toBeNull()
  })

  it('vergibt die nächste freie Lizenznummer', async () => {
    expect(await naechsteNummer(2027)).toBe('ZL-2027-0001')
    await zeilen(`INSERT INTO lizenzen (nr, tarif, bis, ausgestellt) VALUES ('ZL-2027-0007', 'basis', '2028-01-01', '2027-01-01')`)
    expect(await naechsteNummer(2027)).toBe('ZL-2027-0008')
  })
})

describe('Anmeldung zur Testversion', () => {
  beforeAll(async () => setzeDatenbank(await eingebaut()))
  afterAll(() => setzeDatenbank(null))
  const formular = (werte: Record<string, string>) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(werte)) f.set(k, v)
    return f
  }

  it('prüft das Formular', () => {
    expect(leseTestanmeldung(formular({ plattform: 'linux', email: 'a@b.de', praxis: 'Praxis' }))).toMatch(/Windows oder Mac/)
    expect(leseTestanmeldung(formular({ plattform: 'mac', email: 'kein-mail', praxis: 'Praxis' }))).toMatch(/E-Mail/)
    expect(leseTestanmeldung(formular({ plattform: 'mac', email: 'a@b.de', praxis: ' ' }))).toMatch(/Praxis/)
    // Ein Login, ein Arzt: Name und LANR (mit Prüfziffer) sind Pflicht.
    expect(leseTestanmeldung(formular({ plattform: 'mac', email: 'a@b.de', praxis: 'Praxis', lanr: '123456601' }))).toMatch(/Namen der Ärztin/)
    expect(leseTestanmeldung(formular({ plattform: 'mac', email: 'a@b.de', praxis: 'Praxis', name: 'Dr. Sonne' }))).toMatch(/LANR/)
    expect(leseTestanmeldung(formular({ plattform: 'mac', email: 'a@b.de', praxis: 'Praxis', name: 'Dr. Sonne', lanr: '123456101' }))).toMatch(/Prüfziffer/)
    expect(leseTestanmeldung(formular({ plattform: 'mac', email: ' Praxis@Beispiel.DE ', praxis: 'Praxis Sonne', name: ' Dr.  Sonne ', lanr: '123 456 601', kontakt: 'ja' }))).toEqual({
      email: 'praxis@beispiel.de',
      praxis: 'Praxis Sonne',
      name: 'Dr. Sonne',
      plattform: 'mac',
      kontakt: true,
      region: 'kvwl',
      lanr: '123456601',
    })
  })

  it('legt Tester an, zählt weitere Downloads und stuft Kunden nicht herab', async () => {
    const a = { email: 'test@praxis.de', praxis: 'Praxis Sonne', name: 'Dr. Sonne', plattform: 'windows' as const, kontakt: false, region: 'kvwl', lanr: '123456601' }
    const id = await meldeTestAn(a)
    expect(await meldeTestAn({ ...a, plattform: 'mac', kontakt: true })).toBe(id)
    const [k] = await ladeKunden()
    expect(k).toMatchObject({ status: 'test', test_plattform: 'mac', test_downloads: 2, kontakt_erlaubt: true, ansprechpartner: 'Dr. Sonne' })

    await zeilen(`UPDATE kunden SET status = 'kunde'`)
    await meldeTestAn({ ...a, email: 'TEST@praxis.de' })
    expect((await ladeKunden())[0]).toMatchObject({ status: 'kunde', test_downloads: 3 })
  })

  it('löscht alte Tests ohne Lizenz — samt Testlizenz von der Website', async () => {
    const alt = await meldeTestAn({ email: 'alt@praxis.de', praxis: 'Alte Praxis', name: 'Dr. Alt', plattform: 'windows', kontakt: false, region: 'kvwl', lanr: '250000703' })
    await zeilen(`INSERT INTO lizenzen (nr, kunde_id, tarif, bis, ausgestellt, quelle) VALUES ('ZL-TEST-ALT', $1, 'basis', '2026-01-30', '2026-01-01', 'test')`, [alt])
    await zeilen(`UPDATE kunden SET test_seit = now() - interval '200 days'`)
    expect(await loescheAlteTests()).toBe(1)
    expect((await ladeKunden()).map((k) => k.praxis)).toEqual(['Praxis Sonne'])
    expect(await zeile(`SELECT 1 FROM lizenzen WHERE nr = 'ZL-TEST-ALT'`)).toBeNull()
  })
})

describe('Eingebaute Entwicklungsdatenbank', () => {
  it('läuft nur beim Entwickeln — im Betrieb nie still statt Postgres', () => {
    expect(eingebauteErlaubt({ NODE_ENV: 'development' })).toBe(true)
    expect(eingebauteErlaubt({ NODE_ENV: 'test' })).toBe(true)
    expect(eingebauteErlaubt({ NODE_ENV: 'production' })).toBe(false)
    expect(eingebauteErlaubt({ NODE_ENV: 'production', ZL_EINGEBAUTE_DB: '1' })).toBe(true)
  })
})

describe('Admin-Adressen', () => {
  it('liest eine oder mehrere Adressen aus ADMIN_EMAIL', () => {
    expect(leseAdminAdressen(undefined)).toEqual([])
    expect(leseAdminAdressen('  ')).toEqual([])
    expect(leseAdminAdressen('Anna@Praxis.de')).toEqual(['anna@praxis.de'])
    expect(leseAdminAdressen('anna@praxis.de, bernd@beispiel.at')).toEqual(['anna@praxis.de', 'bernd@beispiel.at'])
    expect(leseAdminAdressen('anna@praxis.de;bernd@beispiel.at  carla@x.de')).toEqual(['anna@praxis.de', 'bernd@beispiel.at', 'carla@x.de'])
  })

  it('lässt Doppel und Unsinn weg', () => {
    expect(leseAdminAdressen('anna@praxis.de, ANNA@praxis.de, , kein-at, a@b')).toEqual(['anna@praxis.de'])
  })
})

describe('LIZENZ_PRIVAT einlesen', () => {
  it('nimmt die PEM-Datei auch verrutscht eingefügt an', async () => {
    const { generateKeyPairSync, createPrivateKey } = await import('node:crypto')
    const { lesePem } = await import('@/lib/lizenzdienst')
    const pem = generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
    const kern = pem.split('\n').filter((z) => z && !z.startsWith('-----')).join('')
    for (const variante of [pem, pem.replace(/\n/g, '\\n'), pem.replace(/\n/g, ' '), `"${pem}"`, kern, pem.replace(/\n/g, '\r\n')]) {
      expect(() => createPrivateKey(lesePem(variante)!)).not.toThrow()
    }
    expect(lesePem('')).toBeNull()
    expect(() => createPrivateKey(lesePem('ZL1-abc.def')!)).toThrow()
  })
})
