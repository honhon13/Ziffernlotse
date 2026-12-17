import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hatInhalt, offeneStellen, saeubere, sichereAdresse } from './rechtstext'
import { LIZENZ, preistext } from '@kern/produkt/tarife'
import { VORLAGEN, agbVorlage, datenschutzVorlage, impressumVorlage, vorlageFuer } from './rechtstext-vorlagen'
import { eingebaut, setzeDatenbank } from './admin/db'
import { juengsteFassung, ladeFassungen, nimmVeroeffentlichungZurueck, speichereFassung, veroeffentlichteFassung, veroeffentlicheErneut } from './admin/rechtstexte'

describe('saeubere', () => {
  it('lässt erlaubte Auszeichnungen stehen', () => {
    const html = '<h2>§ 1 Geltung</h2><p>Text <strong>fett</strong>, <em>kursiv</em>, <u>unter</u>, <mark>[offen]</mark>.</p><ul><li>eins</li></ul><ol><li>zwei</li></ol><hr>'
    expect(saeubere(html)).toBe(html)
  })

  it('vereinheitlicht b/i/div/h1 und wirft Attribute weg', () => {
    expect(saeubere('<div class="x" style="color:red"><b>F</b> <i>K</i></div><h1 id="a">T</h1>')).toBe('<p><strong>F</strong> <em>K</em></p><h2>T</h2>')
    expect(saeubere('<span style="font-size:40px">Word</span>')).toBe('Word')
  })

  it('entfernt Skripte, Stile, Ereignisse und Einbettungen', () => {
    const boese = [
      '<script>alert(1)</script>',
      '<p onclick="alert(1)">x</p>',
      '<img src=x onerror=alert(1)>',
      '<style>body{display:none}</style>',
      '<iframe src="https://evil"></iframe>',
      '<svg><script>alert(1)</script></svg>',
      '<a href="javascript:alert(1)">l</a>',
      '<a href="JaVaScRiPt:alert(1)">l</a>',
      '<a href="java&#x09;script:alert(1)">l</a>',
      '<a href=" javascript:alert(1)">l</a>',
      '<a href="data:text/html,<script>alert(1)</script>">l</a>',
      '<a href="//evil.example">l</a>',
      '<scr<script></script>ipt>alert(1)</script>',
      '<p title="a>b" onmouseover="alert(1)">x</p>',
      '<!-- <script>alert(1)</script> -->',
      '<math><mi xlink:href="javascript:alert(1)">x</mi></math>',
    ]
    for (const b of boese) {
      const s = saeubere(b)
      expect(s, b).not.toMatch(/<script|<img|<style|<iframe|<svg|on\w+=|javascript:|href="\/\/|data:text/i)
      // Alles, was als Tag stehen bleibt, ist erlaubt.
      for (const tag of s.match(/<\/?([a-z0-9]+)/g) ?? []) expect(tag.replace(/[</]/g, ''), b).toMatch(/^(p|h2|h3|h4|strong|em|u|s|mark|sub|sup|ul|ol|li|blockquote|a|br|hr|table|thead|tbody|tr|th|td)$/)
    }
  })

  it('behält sichere Links und schützt externe', () => {
    expect(saeubere('<a href="https://paddle.com/legal/privacy" target="_blank">P</a>')).toBe('<a href="https://paddle.com/legal/privacy" rel="noopener noreferrer">P</a>')
    expect(saeubere('<a href="mailto:info@example.de">M</a>')).toBe('<a href="mailto:info@example.de">M</a>')
    expect(saeubere('<a href="/datenschutz#test">D</a>')).toBe('<a href="/datenschutz#test">D</a>')
  })

  it('maskiert freistehende Zeichen, lässt Entitäten stehen', () => {
    expect(saeubere('<p>a < b & c > d &amp; &nbsp; &#8222;</p>')).toBe('<p>a &lt; b &amp; c &gt; d &amp; &nbsp; &#8222;</p>')
  })

  it('ist stabil (zweimal säubern = einmal)', () => {
    for (const v of Object.values(VORLAGEN)) expect(saeubere(saeubere(v))).toBe(saeubere(v))
  })

  it('erkennt Adressen, Inhalt und offene Stellen', () => {
    expect(sichereAdresse('https://x.de')).toBe('https://x.de')
    expect(sichereAdresse('ftp://x.de')).toBeNull()
    expect(hatInhalt('<p><br></p><p>  </p>')).toBe(false)
    expect(hatInhalt('<p>x</p>')).toBe(true)
    expect(offeneStellen('<p><mark>a</mark> <mark>b</mark></p>')).toBe(2)
  })
})

describe('Vorlagen', () => {
  it('sind sauber und beginnen mit dem ersten Abschnitt', () => {
    expect(VORLAGEN.agb).toBe(saeubere(VORLAGEN.agb))
    expect(VORLAGEN.datenschutz).toBe(saeubere(VORLAGEN.datenschutz))
    expect(VORLAGEN.agb.startsWith('<h2>§ 1')).toBe(true)
    expect(VORLAGEN.datenschutz.startsWith('<h2>1. Auf einen Blick')).toBe(true)
    expect(offeneStellen(VORLAGEN.agb)).toBeGreaterThan(5)
    expect(VORLAGEN.impressum).toBe(saeubere(VORLAGEN.impressum))
    expect(VORLAGEN.impressum.startsWith('<h2>Angaben gemäß § 5 DDG</h2>')).toBe(true)
  })

  it('setzt im Impressum die Anbieterangaben ein und maskiert sie', () => {
    const html = impressumVorlage({ name: 'Muster <b>GmbH</b>', anschrift: ['Weg 1', '12345 Ort'], vertretung: 'Max Muster', register: ['HRB 1, AG Ort'], email: 'info@example.de' })
    expect(html).toContain('Muster &lt;b&gt;GmbH&lt;/b&gt;<br>Weg 1<br>12345 Ort')
    expect(html).toContain('<a href="mailto:info@example.de">info@example.de</a>')
    expect(html).toContain('Vertreten durch: Max Muster')
    expect(html).toContain('HRB 1, AG Ort')
    expect(offeneStellen(html)).toBe(2)
    expect(offeneStellen(VORLAGEN.impressum)).toBeGreaterThan(offeneStellen(html))
  })

  it('setzt in AGB und Datenschutz die Anbieterangaben ein', () => {
    const a = { name: 'Muster GmbH', anschrift: ['Weg 1', '12345 Ort'], vertretung: null, register: [], email: 'info@example.de' }
    for (const html of [agbVorlage(a), datenschutzVorlage(a)]) {
      expect(html).toContain('Muster GmbH, Weg 1, 12345 Ort')
      expect(html).toContain('<a href="mailto:info@example.de">info@example.de</a>')
    }
    expect(offeneStellen(agbVorlage(a))).toBeLessThan(offeneStellen(VORLAGEN.agb))
    expect(vorlageFuer('datenschutz', a)).toBe(datenschutzVorlage(a))
  })

  it('beschreiben den heutigen Stand: eine Lizenz, KI-Lotse auf dem Rechner, Hetzner — keine Cloud-KI, kein Vercel', () => {
    const beide = VORLAGEN.agb + VORLAGEN.datenschutz
    for (const alt of ['Anthropic', 'Claude', 'KI-Frage', 'Vercel', 'Neon', 'Resend', 'Hugging Face', 'Tarif Pro', 'Basis-Tarif']) expect(beide, alt).not.toContain(alt)
    expect(VORLAGEN.agb).toContain(`${preistext(LIZENZ.preisMonat)} / Monat`)
    expect(VORLAGEN.agb).toContain('§ 13 KI-Lotse')
    expect(VORLAGEN.datenschutz).toContain('Download des Sprachmodells')
    expect(VORLAGEN.datenschutz).toContain('Helsinki')
  })

  it('beschreiben die Verschlüsselung je Kundenkonto — nicht mehr den Schutz des Betriebssystems', () => {
    const beide = VORLAGEN.agb + VORLAGEN.datenschutz
    for (const alt of ['FileVault', 'Schutz des Benutzerkontos verschlüsselt', 'DPAPI']) expect(beide, alt).not.toContain(alt)
    expect(VORLAGEN.datenschutz).toContain('AES-256-GCM')
    expect(VORLAGEN.datenschutz).toContain('Wiederherstellungswert')
    expect(VORLAGEN.agb).toContain('Schlüssel des Kundenkontos')
  })
})

describe('Fassungen in der Datenbank', () => {
  beforeAll(async () => setzeDatenbank(await eingebaut()))
  afterAll(() => setzeDatenbank(null))

  it('speichert Entwürfe, veröffentlicht und nimmt zurück', async () => {
    expect(await veroeffentlichteFassung('agb')).toBeNull()
    const entwurf = await speichereFassung('agb', '<p onclick="x">Entwurf</p><script>x</script>', false, 'admin@example.de')
    expect((await juengsteFassung('agb'))?.inhalt).toBe('<p>Entwurf</p>')
    expect(await veroeffentlichteFassung('agb')).toBeNull()

    const eins = await speichereFassung('agb', '<p>Fassung eins</p>', true, 'admin@example.de')
    const zwei = await speichereFassung('agb', '<p>Fassung zwei</p>', false, 'admin@example.de')
    expect((await veroeffentlichteFassung('agb'))?.id).toBe(eins)
    expect((await juengsteFassung('agb'))?.id).toBe(zwei)
    expect(await veroeffentlichteFassung('datenschutz')).toBeNull()

    const wieder = await veroeffentlicheErneut('agb', entwurf, 'admin@example.de')
    expect((await veroeffentlichteFassung('agb'))?.id).toBe(wieder)
    expect((await veroeffentlichteFassung('agb'))?.inhalt).toBe('<p>Entwurf</p>')
    expect(await veroeffentlicheErneut('agb', 99999, 'x')).toBeNull()

    const liste = await ladeFassungen('agb')
    expect(liste.map((f) => f.id)).toEqual([wieder, zwei, eins, entwurf])
    expect(liste[0].laenge).toBe('<p>Entwurf</p>'.length)

    await nimmVeroeffentlichungZurueck('agb')
    expect(await veroeffentlichteFassung('agb')).toBeNull()
  })
})
