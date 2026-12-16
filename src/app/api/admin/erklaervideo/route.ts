import { Ablehnung, speichereVideo } from '@/lib/admin/medien'
import { angemeldet } from '@/lib/admin/zugang'
import { VIDEO_MAX } from '@/lib/video'
import { gleicheHerkunft } from './herkunft'

/**
 * Upload des Erklärvideos aus dem Adminbereich (Reiter „Erklärvideo“).
 * Der Rumpf ist die MP4-Datei selbst (kein Formular) — so fließt sie Stück
 * für Stück in die Datenbank, ohne ganz im Speicher zu liegen. Liegt unter
 * /api, weil die Middleware des Adminbereichs große Rümpfe puffern würde;
 * die Anmeldung prüft die Route selbst.
 *
 * Kopfzeilen: X-Dateiname (URI-kodiert), X-Dauer (Sekunden), X-Breite, X-Hoehe.
 * Antwort: { id } — danach /api/admin/erklaervideo/<id>/bild und …/freigeben.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(anfrage: Request): Promise<Response> {
  const admin = await angemeldet()
  if (!admin) return Response.json({ fehler: 'Nicht angemeldet.' }, { status: 401 })
  if (!gleicheHerkunft(anfrage)) return Response.json({ fehler: 'Ungültige Herkunft.' }, { status: 403 })
  const laenge = Number(anfrage.headers.get('content-length') ?? 0)
  if (laenge > VIDEO_MAX) return Response.json({ fehler: `Das Video ist zu groß (höchstens ${VIDEO_MAX / 1024 / 1024} MB).` }, { status: 413 })
  if (!anfrage.body) return Response.json({ fehler: 'Keine Datei erhalten.' }, { status: 400 })

  const k = anfrage.headers
  let dateiname = ''
  try {
    dateiname = decodeURIComponent(k.get('x-dateiname') ?? '')
  } catch {}
  const zahl = (name: string) => (k.get(name) ? Number(k.get(name)) : null)
  try {
    const id = await speichereVideo(anfrage.body, { dateiname, dauer: zahl('x-dauer'), breite: zahl('x-breite'), hoehe: zahl('x-hoehe'), von: admin.email })
    return Response.json({ id })
  } catch (fehler) {
    if (fehler instanceof Ablehnung) return Response.json({ fehler: fehler.message }, { status: 400 })
    console.error(`[medien] Upload fehlgeschlagen: ${fehler instanceof Error ? fehler.message : 'Fehler'}`)
    return Response.json({ fehler: 'Das Video konnte nicht gespeichert werden.' }, { status: 500 })
  }
}
