import { zeile } from '@/lib/admin/db'
import { angemeldet } from '@/lib/admin/zugang'

/** Das Bildschirmfoto einer Meldung als Bild — nur angemeldet, nie zwischengespeichert. */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_anfrage: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!(await angemeldet())) return new Response('Nicht angemeldet.', { status: 401 })
  const id = Number((await params).id)
  const m = Number.isInteger(id) && id > 0 ? await zeile<{ bild: string | null }>('SELECT bild FROM meldungen WHERE id = $1', [id]) : null
  const treffer = m?.bild ? /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(m.bild) : null
  if (!treffer) return new Response('Kein Bild.', { status: 404 })
  return new Response(Buffer.from(treffer[2], 'base64'), {
    headers: { 'Content-Type': treffer[1], 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" },
  })
}
