import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Das Sprachmodell des KI-Lotsen steht an zwei Stellen: im Programm
 * (programm/ki-lokal.cjs, prüft den Download) und im Skript, das es auf den
 * Server holt (deploy/modell-holen.sh). Weichen sie ab, lädt jede Praxis eine
 * Datei, die das Programm danach verwirft.
 */
const lies = (pfad: string) => readFileSync(new URL(`../../${pfad}`, import.meta.url), 'utf8')

describe('Sprachmodell des KI-Lotsen', () => {
  const programm = lies('programm/ki-lokal.cjs')
  const skript = lies('deploy/modell-holen.sh')

  it('Programm und Server-Skript meinen dieselbe Datei', () => {
    const datei = programm.match(/datei: '([^']+)'/)?.[1]
    const bytes = programm.match(/bytes: ([\d_]+)/)?.[1]?.replace(/_/g, '')
    const sha = programm.match(/sha256: '([0-9a-f]{64})'/)?.[1]
    expect(datei).toBeTruthy()
    expect(skript).toContain(`DATEI=${datei}\n`)
    expect(skript).toContain(`BYTES=${bytes}\n`)
    expect(skript).toContain(`SHA256=${sha}\n`)
    expect(skript).toMatch(new RegExp(`QUELLE=https://huggingface\\.co/[^\\n]+/resolve/[0-9a-f]{40}/${datei!.replace(/\./g, '\\.')}\\n`))
  })

  it('das Programm lädt nicht von Hugging Face, sondern vom eigenen Server', () => {
    expect(programm).not.toMatch(/adresse: 'https:\/\/huggingface/)
    expect(programm).toContain('/modelle/')
    expect(lies('deploy/Caddyfile')).toContain('handle_path /modelle/*')
    expect(lies('deploy/docker-compose.yml')).toContain('./modelle:/srv/modelle:ro')
  })
})
