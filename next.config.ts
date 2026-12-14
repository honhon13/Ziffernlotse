import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import type { NextConfig } from 'next'

const leeresServerOnly = join(dirname(createRequire(import.meta.url).resolve('server-only')), 'empty.js')

const konfiguration: NextConfig = {
  poweredByHeader: false,
  // Für den Container (Dockerfile): ein eigenständiger Server samt der nötigen Pakete.
  output: 'standalone',
  // Die eingebaute Entwicklungsdatenbank lädt WebAssembly-Dateien neben sich — nicht bündeln.
  serverExternalPackages: ['@electric-sql/pglite'],
  // Gebündelt statt zur Laufzeit geladen — nur so greift der Ersatz für server-only unten.
  transpilePackages: ['server-only'],
  // Rechtstexte aus dem Editor im Adminbereich (bis 300 000 Zeichen HTML) kommen über eine Server Action.
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  // `server-only` sperrt Module für den Browser. In API-Routen des pages-Ordners (src/pages/api/medien)
  // würde es auch auf dem Server werfen — dort gilt darum die leere Fassung; im Browser bleibt die Sperre.
  webpack(webpackKonfig, { isServer }) {
    if (isServer) webpackKonfig.resolve.alias = { ...webpackKonfig.resolve.alias, 'server-only$': leeresServerOnly }
    return webpackKonfig
  },
  async headers() {
    return [
      {
        source: '/:pfad*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ]
  },
}

export default konfiguration
