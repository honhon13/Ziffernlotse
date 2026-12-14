import { revalidatePath } from 'next/cache'
import { Ablehnung, ladeVideo, schalteFrei, setzeBild } from '@/lib/admin/medien'
import { angemeldet, protokolliere } from '@/lib/admin/zugang'
import { BILD_MAX, dauertext, mb } from '@/lib/video'
import { gleicheHerkunft } from '../../herkunft'

/**
 * Zweiter und dritter Schritt des Uploads (siehe ../../route.ts):
 *   POST …/<id>/bild        Rumpf = Vorschaubild (JPEG, PNG oder WebP)
 *   POST …/<id>/freigeben   Video auf die Website, das bisherige wird gelöscht
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(anfrage: Request, { params }: { params: Promise<{ id: string; schritt: string }> }): Promise<Response> {
  const admin = await angemeldet()
  if (!admin) return Response.json({ fehler: 'Nicht angemeldet.' }, { status: 401 })
  if (!gleicheHerkunft(anfrage)) return Response.json({ fehler: 'Ungültige Herkunft.' }, { status: 403 })
  const { id: roh, schritt } = await params
  const id = Number(roh)
  if (!Number.isInteger(id) || id <= 0) return Response.json({ fehler: 'Unbekanntes Video.' }, { status: 404 })
  try {
    if (schritt === 'bild') {
      if (Number(anfrage.headers.get('content-length') ?? 0) > BILD_MAX) return Response.json({ fehler: 'Das Vorschaubild ist zu groß.' }, { status: 413 })
      await setzeBild(id, new Uint8Array(await anfrage.arrayBuffer()))
      const v = await ladeVideo(id)
      if (v?.status === 'aktiv') {
        await protokolliere(admin.email, 'Vorschaubild des Erklärvideos geändert', `Video ${id}`)
        revalidatePath('/')
      }
      return Response.json({ ok: true })
    }
    if (schritt === 'freigeben') {
      await schalteFrei(id)
      const v = await ladeVideo(id)
      await protokolliere(admin.email, 'Erklärvideo hochgeladen', `Video ${id}`, [v?.dateiname, v ? mb(v.groesse) : '', dauertext(v?.dauer)].filter(Boolean).join(' · '))
      revalidatePath('/')
      return Response.json({ ok: true })
    }
    return Response.json({ fehler: 'Unbekannter Schritt.' }, { status: 404 })
  } catch (fehler) {
    if (fehler instanceof Ablehnung) return Response.json({ fehler: fehler.message }, { status: 400 })
    console.error(`[medien] ${schritt} fehlgeschlagen: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    return Response.json({ fehler: 'Das hat nicht geklappt.' }, { status: 500 })
  }
}
