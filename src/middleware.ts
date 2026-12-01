import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_KEKS } from '@/lib/admin/keks'

/**
 * Vorkontrolle für den Adminbereich: Ohne Sitzungs-Cookie gleich zur
 * Anmeldung. Ob die Sitzung gilt, prüft erst der Server (`brauchtAdmin`) —
 * hier gibt es keine Datenbank.
 */
export function middleware(anfrage: NextRequest) {
  const { pathname } = anfrage.nextUrl
  const frei = pathname === '/admin/anmelden'
  if (!frei && !anfrage.cookies.has(ADMIN_KEKS)) {
    if (pathname.startsWith('/admin/export')) return new NextResponse('Nicht angemeldet.', { status: 401 })
    return NextResponse.redirect(new URL('/admin/anmelden', anfrage.url))
  }
  const antwort = NextResponse.next()
  antwort.headers.set('X-Robots-Tag', 'noindex, nofollow')
  antwort.headers.set('Cache-Control', 'no-store')
  return antwort
}

export const config = { matcher: ['/admin', '/admin/:pfad*'] }
