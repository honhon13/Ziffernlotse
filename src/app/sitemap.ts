import type { MetadataRoute } from 'next'
import { anbieter } from '@/lib/anbieter'
import { OEFFENTLICHE_SEITEN, SEITE_ADRESSE } from '@/lib/seite'

export const dynamic = 'force-dynamic'

/**
 * /sitemap.xml — die öffentlichen Seiten. Leer, solange die Seite noch als
 * „Vorschau“ läuft (SEITE_OEFFENTLICH fehlt): sonst meldete die Search Console
 * lauter Seiten mit „noindex“ als Fehler.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  if (!anbieter().oeffentlich) return []
  return OEFFENTLICHE_SEITEN.map((s) => ({
    url: `${SEITE_ADRESSE}${s.pfad === '/' ? '' : s.pfad}`,
    changeFrequency: s.haeufigkeit,
    priority: s.prioritaet,
  }))
}
