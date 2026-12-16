import { NextResponse } from 'next/server'

/**
 * Hier beantwortete früher die Claude-API von Anthropic die „KI-Frage" des
 * Programms. Seit dem KI-Lotsen (Sprachmodell auf dem Rechner der Praxis,
 * programm/ki-lokal.cjs) gibt es keinen KI-Anbieter mehr: Die Route nimmt
 * nichts mehr an und reicht nichts weiter. Sie bleibt nur, damit ältere
 * Programmfassungen eine verständliche Antwort statt eines Fehlers bekommen.
 */
export const dynamic = 'force-dynamic'

const ANTWORT = {
  fehler: 'Die KI-Frage gibt es nicht mehr. Bitte installieren Sie das Update — der neue KI-Lotse läuft direkt auf Ihrem Rechner.',
}

const vorbei = () => NextResponse.json(ANTWORT, { status: 410, headers: { 'Cache-Control': 'no-store' } })

export const GET = vorbei
export const POST = vorbei
