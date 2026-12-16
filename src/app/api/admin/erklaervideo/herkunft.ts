/**
 * Kommt die Anfrage von unserer eigenen Seite? Das Sitzungs-Cookie ist schon
 * SameSite=Strict; das hier ist die zweite Sperre gegen fremde Seiten.
 */
export function gleicheHerkunft(anfrage: Request): boolean {
  const herkunft = anfrage.headers.get('origin')
  if (!herkunft) return anfrage.headers.get('sec-fetch-site') !== 'cross-site'
  const host = anfrage.headers.get('x-forwarded-host') ?? anfrage.headers.get('host')
  try {
    return new URL(herkunft).host === host
  } catch {
    return false
  }
}
