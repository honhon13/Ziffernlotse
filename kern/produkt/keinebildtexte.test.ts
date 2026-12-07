import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Johannes' Vorgabe (2026-12-07): Kein Text aus einem hochgeladenen Bild wird in
 * ein Feld übernommen — alles, was in Feldern steht, trägt die Praxis selbst ein
 * (Ärzte und LANR in den Einstellungen). Dieser Test hält das fest: Das
 * Programm hat keine Texterkennung und nimmt keine Bilder als Datei an.
 */
const wurzel = join(__dirname, '..', '..')
const quellen = (ordner: string) => readdirSync(join(wurzel, ordner)).filter((d) => /\.(ts|cjs|mjs|html)$/.test(d) && !d.startsWith('probe')).map((d) => [d, readFileSync(join(wurzel, ordner, d), 'utf8')] as const)

describe('Keine Texte aus Bildern in Feldern', () => {
  it('das Programm bringt keine Texterkennung mit', () => {
    for (const paket of ['package.json', 'programm/package.json']) {
      const p = JSON.parse(readFileSync(join(wurzel, paket), 'utf8'))
      const namen = Object.keys({ ...p.dependencies, ...p.devDependencies })
      expect(namen.filter((n) => /tesseract|ocr|textdetect|vision/i.test(n)), paket).toEqual([])
    }
    for (const [datei, text] of [...quellen('programm/src'), ...quellen('programm')]) expect(/tesseract|\bocr\b|TextDetector|recognize\(/i.test(text), datei).toBe(false)
  })

  it('Dateifelder nehmen nur CON-Dateien an, keine Bilder', () => {
    for (const [datei, text] of quellen('programm/src')) {
      for (const treffer of text.matchAll(/accept:\s*'([^']*)'/g)) expect(treffer[1], datei).toMatch(/^\.con(,\.CON)?$/i)
      expect(/accept:\s*'image/.test(text), datei).toBe(false)
    }
  })
})
