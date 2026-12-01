import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@kern': fileURLToPath(new URL('./kern', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Im Test ist alles „Server" — die Sperre von server-only greift dort nicht.
      'server-only': fileURLToPath(new URL('./node_modules/server-only/empty.js', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['kern/**/*.test.ts', 'src/**/*.test.ts'],
  },
})
