import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TEILGROESSE, bildtyp, dauertext, istMp4, leseBereich, leseMedienpfad } from './video'
import { eingebaut, setzeDatenbank } from './admin/db'
import { Ablehnung, aktivesVideo, ladeBild, ladeTeile, ladeVideo, loescheVideo, schalteFrei, setzeBild, speichereVideo } from './admin/medien'

const mp4Kopf = () => new Uint8Array([0, 0, 0, 0x20, ...Buffer.from('ftypisom'), 0, 0, 2, 0])
const strom = (...teile: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(s) {
      for (const t of teile) s.enqueue(t)
      s.close()
    },
  })
const angaben = { dateiname: 'erklaer.mp4', dauer: 45.2, breite: 1920, hoehe: 1080, von: 'admin@beispiel.de' }

describe('Erklärvideo: Bausteine', () => {
  it('erkennt MP4, lehnt QuickTime und anderes ab', () => {
    expect(istMp4(mp4Kopf())).toBe(true)
    expect(istMp4(new Uint8Array([0, 0, 0, 0x14, ...Buffer.from('ftypqt  ')]))).toBe(false)
    expect(istMp4(Buffer.from('<html><body>kein Video</body>'))).toBe(false)
    expect(istMp4(new Uint8Array(4))).toBe(false)
  })

  it('erkennt Bildarten', () => {
    expect(bildtyp(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(bildtyp(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png')
    expect(bildtyp(Buffer.from('RIFF....WEBPVP8 '))).toBe('image/webp')
    expect(bildtyp(Buffer.from('<svg>'))).toBeNull()
  })

  it('liest Range-Köpfe wie Safari und Chrome sie schicken', () => {
    expect(leseBereich(null, 1000)).toBeNull()
    expect(leseBereich('bytes=0-1', 1000)).toEqual({ von: 0, bis: 1 }) // Safari fragt so zuerst
    expect(leseBereich('bytes=0-', 1000)).toEqual({ von: 0, bis: 999 })
    expect(leseBereich('bytes=500-99999', 1000)).toEqual({ von: 500, bis: 999 })
    expect(leseBereich('bytes=-100', 1000)).toEqual({ von: 900, bis: 999 })
    expect(leseBereich('bytes=-5000', 1000)).toEqual({ von: 0, bis: 999 })
    expect(leseBereich('bytes=1000-', 1000)).toBe('ungueltig')
    expect(leseBereich('bytes=5-2', 1000)).toBe('ungueltig')
    expect(leseBereich('bytes=0-1,5-6', 1000)).toBeNull()
    expect(leseBereich('items=0-1', 1000)).toBeNull()
  })

  it('liest nur die eigenen Pfade', () => {
    expect(leseMedienpfad('erklaervideo-12.mp4')).toEqual({ id: 12, teil: 'video' })
    expect(leseMedienpfad('erklaervideo-3.jpg')).toEqual({ id: 3, teil: 'bild' })
    expect(leseMedienpfad('../etc.mp4')).toBeNull()
    expect(leseMedienpfad('erklaervideo-x.mp4')).toBeNull()
  })

  it('schreibt die Dauer als Minuten:Sekunden', () => {
    expect(dauertext(45.2)).toBe('0:45')
    expect(dauertext(75)).toBe('1:15')
    expect(dauertext(null)).toBe('')
  })
})

describe('Erklärvideo: Datenbank', () => {
  beforeAll(async () => setzeDatenbank(await eingebaut()))
  afterAll(() => setzeDatenbank(null))

  it('speichert in Stücken, gibt sie unverändert zurück und ersetzt das alte Video', async () => {
    expect(await aktivesVideo()).toBeNull()
    // 2,5 Stücke, in ungeraden Happen geliefert — wie aus dem Netz.
    const daten = new Uint8Array(Math.floor(TEILGROESSE * 2.5))
    daten.set(mp4Kopf())
    for (let i = 16; i < daten.length; i++) daten[i] = (i * 31) % 251
    const happen: Uint8Array[] = []
    for (let i = 0; i < daten.length; i += 300_001) happen.push(daten.subarray(i, i + 300_001))
    const id = await speichereVideo(strom(...happen), angaben)

    expect(await aktivesVideo()).toBeNull() // erst nach der Freigabe sichtbar
    const v = await ladeVideo(id)
    expect(v).toMatchObject({ status: 'hochladen', groesse: daten.length, breite: 1920, hoehe: 1080, hatBild: false, dateiname: 'erklaer.mp4' })
    const teile = await ladeTeile(id, 0, 10)
    expect(teile.map((t) => t.nr)).toEqual([0, 1, 2])
    expect(Buffer.concat(teile.map((t) => Buffer.from(t.daten))).equals(Buffer.from(daten))).toBe(true)

    await setzeBild(id, new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))
    await expect(setzeBild(id, Buffer.from('kein Bild'))).rejects.toBeInstanceOf(Ablehnung)
    await schalteFrei(id)
    expect(await aktivesVideo()).toMatchObject({ id, status: 'aktiv', hatBild: true })
    expect((await ladeBild(id))?.typ).toBe('image/jpeg')

    const zweites = await speichereVideo(strom(mp4Kopf()), angaben)
    await schalteFrei(zweites)
    expect((await aktivesVideo())?.id).toBe(zweites)
    expect(await ladeVideo(id)).toBeNull() // das alte ist weg, samt Stücken
    expect(await ladeTeile(id, 0, 10)).toEqual([])

    expect(await loescheVideo()).toBe(1)
    expect(await aktivesVideo()).toBeNull()
  })

  it('lehnt Nicht-MP4 ab und lässt nichts liegen', async () => {
    await expect(speichereVideo(strom(Buffer.from('<html>das ist kein Video, sondern eine Seite</html>')), angaben)).rejects.toThrow(/keine MP4/)
    await expect(speichereVideo(strom(), angaben)).rejects.toThrow(/leer/)
    expect(await ladeVideo(1)).toBeNull()
  })
})
