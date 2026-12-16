import { describe, expect, it } from 'vitest'
import { weiterleiten } from './weiterleitung'

describe('weiterleiten', () => {
  it('setzt eine relative Adresse samt Fragment', () => {
    const a = weiterleiten('/testversion?plattform=mac#abc')
    expect(a.status).toBe(303)
    expect(a.headers.get('location')).toBe('/testversion?plattform=mac#abc')
  })
  it('nimmt keine fremden Adressen an', () => {
    expect(() => weiterleiten('https://example.com/')).toThrow()
    expect(() => weiterleiten('//example.com/')).toThrow()
  })
})
