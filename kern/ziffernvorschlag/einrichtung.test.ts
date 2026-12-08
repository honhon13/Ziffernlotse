import { afterEach, describe, expect, it, vi } from 'vitest'
import { ladeEinrichtung } from './einrichtung'

describe('KI-Frage: wohin der Text geht', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('beim Entwickeln darf ein Nachbau der API einspringen', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'probe')
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('ZIFFERN_API_URL', 'http://127.0.0.1:9/nachbau')
    expect(ladeEinrichtung()?.adresse).toBe('http://127.0.0.1:9/nachbau')
  })

  it('im Betrieb — auf Vercel wie auf dem eigenen Server — immer an Anthropic', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'probe')
    vi.stubEnv('ZIFFERN_API_URL', 'https://anderswo.example/v1/messages')
    vi.stubEnv('NODE_ENV', 'production')
    expect(ladeEinrichtung()?.adresse).toMatch(/^https:\/\/api\.anthropic\.com\//)
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('VERCEL', '1')
    expect(ladeEinrichtung()?.adresse).toMatch(/^https:\/\/api\.anthropic\.com\//)
  })
})
