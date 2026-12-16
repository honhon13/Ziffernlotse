import { afterEach, describe, expect, it } from 'vitest'
import robots from './robots'
import sitemap from './sitemap'

const vorher = process.env.SEITE_OEFFENTLICH
afterEach(() => {
  if (vorher === undefined) delete process.env.SEITE_OEFFENTLICH
  else process.env.SEITE_OEFFENTLICH = vorher
})

describe('robots.txt und Sitemap', () => {
  it('als Vorschau: Sitemap leer, robots.txt ohne Sitemap, Admin und API gesperrt', () => {
    delete process.env.SEITE_OEFFENTLICH
    expect(sitemap()).toEqual([])
    const r = robots()
    expect(r.sitemap).toBeUndefined()
    expect(r.rules).toMatchObject({ allow: '/', disallow: expect.arrayContaining(['/admin', '/api/']) })
  })

  it('öffentlich: Sitemap mit Startseite und Rechtstexten, robots.txt nennt sie', () => {
    process.env.SEITE_OEFFENTLICH = '1'
    const urls = sitemap().map((s) => s.url)
    expect(urls).toEqual(['https://ziffernlotse.de', 'https://ziffernlotse.de/impressum', 'https://ziffernlotse.de/datenschutz', 'https://ziffernlotse.de/agb'])
    expect(urls.some((u) => u.includes('/admin') || u.includes('/api'))).toBe(false)
    expect(robots().sitemap).toBe('https://ziffernlotse.de/sitemap.xml')
  })
})
