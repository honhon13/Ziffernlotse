import type { MetadataRoute } from 'next'
import { anbieter } from '@/lib/anbieter'
import { GESPERRTE_PFADE, SEITE_ADRESSE } from '@/lib/seite'

// SEITE_OEFFENTLICH kommt erst zur Laufzeit (Prod und Staging aus demselben Bild).
export const dynamic = 'force-dynamic'

/**
 * /robots.txt. Die Startseite bleibt immer abrufbar — nur so sieht eine
 * Suchmaschine das „noindex“, solange die Seite noch nicht öffentlich ist.
 * Die Sitemap wird erst genannt, wenn SEITE_OEFFENTLICH=1 gesetzt ist.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: GESPERRTE_PFADE },
    ...(anbieter().oeffentlich ? { sitemap: `${SEITE_ADRESSE}/sitemap.xml`, host: SEITE_ADRESSE } : {}),
  }
}
