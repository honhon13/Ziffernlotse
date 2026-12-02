import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ladeMeldung, ladeMeldungen, zaehleMeldungen } from './admin/daten'
import { eingebaut, setzeDatenbank, zeilen } from './admin/db'
import { erfasseMeldung, loescheAlteBilder } from './admin/erfassung'
import { BILD_AUFBEWAHRUNG_TAGE, MAX_BILD_ZEICHEN, leseMeldung, leseUmgebung } from './meldung'

// Die ersten Bytes eines JPEG und eines PNG — mehr prüft die Annahme nicht.
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]).toString('base64')}`
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).toString('base64')}`
const gut = { art: 'fehler', text: 'Die 03230 wird am Montag nicht vorgeschlagen.', bild: JPEG, kontakt: 'praxis@example.de', umgebung: { ansicht: 'Prüfung', version: '1.2612.14' } }

describe('Meldungen annehmen', () => {
  it('nimmt eine ordentliche Meldung an', () => {
    const r = leseMeldung(gut)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.meldung).toMatchObject({ art: 'fehler', bild: JPEG, kontakt: 'praxis@example.de', umgebung: { ansicht: 'Prüfung', version: '1.2612.14' } })
    expect(leseMeldung({ ...gut, art: 'wunsch', bild: null, kontakt: '' }).ok).toBe(true)
    expect(leseMeldung({ ...gut, bild: PNG }).ok).toBe(true)
  })

  it('weist Unlesbares ab', () => {
    expect(leseMeldung(null).ok).toBe(false)
    expect(leseMeldung({ ...gut, art: 'lob' }).ok).toBe(false)
    expect(leseMeldung({ ...gut, text: ' a ' }).ok).toBe(false)
    expect(leseMeldung({ ...gut, text: 'x'.repeat(4001) }).ok).toBe(false)
    expect(leseMeldung({ ...gut, kontakt: 'keine-adresse' }).ok).toBe(false)
  })

  it('nimmt als Bild nur JPEG oder PNG, und nicht zu groß', () => {
    expect(leseMeldung({ ...gut, bild: 'data:image/svg+xml;base64,PHN2Zz4=' }).ok).toBe(false)
    expect(leseMeldung({ ...gut, bild: 'data:image/jpeg;base64,PHN2Zz48L3N2Zz4=' }).ok).toBe(false)
    expect(leseMeldung({ ...gut, bild: PNG.replace('image/png', 'image/jpeg') }).ok).toBe(false)
    expect(leseMeldung({ ...gut, bild: `${JPEG}${'A'.repeat(MAX_BILD_ZEICHEN)}` }).ok).toBe(false)
  })

  it('behält von der Umgebung nur bekannte, kurze Angaben', () => {
    const r = leseMeldung({ ...gut, umgebung: { ansicht: '<b>Prüfung</b>', geheim: 'x', fenster: '1240×860', version: 'y'.repeat(200) } })
    expect(r.ok && r.meldung.umgebung).toEqual({ ansicht: 'bPrüfung/b', fenster: '1240×860', version: 'y'.repeat(80) })
    expect(leseUmgebung('kaputt')).toEqual({})
  })
})

describe('Meldungen in der Datenbank', () => {
  beforeAll(async () => setzeDatenbank(await eingebaut()))
  afterAll(() => setzeDatenbank(null))

  it('legt an, listet nach Status und zählt', async () => {
    const r = leseMeldung(gut)
    if (!r.ok) throw new Error(r.meldung)
    const a = await erfasseMeldung(r.meldung, { nr: 'ZL-2026-0001', praxis: 'Praxis Test' })
    const b = await erfasseMeldung({ ...r.meldung, art: 'wunsch', bild: null }, null)
    const m = await ladeMeldung(a)
    expect(m).toMatchObject({ art: 'fehler', status: 'neu', hat_bild: true, hatte_bild: true, bild: JPEG, lizenz_nr: 'ZL-2026-0001', praxis: 'Praxis Test' })
    expect(leseUmgebung(m!.umgebung).version).toBe('1.2612.14')
    expect((await ladeMeldungen('offen')).map((z) => z.id)).toEqual([b, a])
    expect((await ladeMeldungen('offen', 'wunsch')).map((z) => z.id)).toEqual([b])
    // Die Liste lädt die Bilder nicht mit.
    expect((await ladeMeldungen())[0].bild).toBeUndefined()
    expect(await zaehleMeldungen()).toHaveLength(2)
    expect((await zeilen<{ aktion: string }>(`SELECT aktion FROM protokoll WHERE ziel = $1`, [`meldung:${a}`]))[0].aktion).toBe('Fehler gemeldet')
  })

  it('löscht Bilder abgeschlossener Meldungen nach der Frist — die Meldung bleibt', async () => {
    const r = leseMeldung(gut)
    if (!r.ok) throw new Error(r.meldung)
    const alt = await erfasseMeldung(r.meldung, null)
    const frisch = await erfasseMeldung(r.meldung, null)
    const offen = await erfasseMeldung(r.meldung, null)
    await zeilen(`UPDATE meldungen SET status = 'erledigt', abgeschlossen = now() - make_interval(days => $1::int) WHERE id = $2`, [BILD_AUFBEWAHRUNG_TAGE + 1, alt])
    await zeilen(`UPDATE meldungen SET status = 'erledigt', abgeschlossen = now() WHERE id = $1`, [frisch])
    expect(await loescheAlteBilder()).toBe(1)
    expect(await ladeMeldung(alt)).toMatchObject({ hat_bild: false, hatte_bild: true, bild: null })
    expect((await ladeMeldung(frisch))?.hat_bild).toBe(true)
    expect((await ladeMeldung(offen))?.hat_bild).toBe(true)
  })
})
