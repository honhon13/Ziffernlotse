import type { NextConfig } from 'next'

const konfiguration: NextConfig = {
  poweredByHeader: false,
  // Für den Container (Dockerfile): ein eigenständiger Server samt der nötigen Pakete. Vercel übergeht das.
  output: 'standalone',
  // Die eingebaute Entwicklungsdatenbank lädt WebAssembly-Dateien neben sich — nicht bündeln.
  serverExternalPackages: ['@electric-sql/pglite'],
  // Rechtstexte aus dem Editor im Adminbereich (bis 300 000 Zeichen HTML) kommen über eine Server Action.
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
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
