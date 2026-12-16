/**
 * Weiterleitung auf eine Seite des eigenen Dienstes — mit relativer Adresse.
 *
 * Hinter dem Proxy (Caddy) kennt der Dienst seine öffentliche Adresse nicht:
 * `anfrage.url` lautet dort `http://0.0.0.0:3000/…`, und eine daraus gebaute
 * Weiterleitung schickte den Browser ins Leere. Eine relative Adresse im Kopf
 * `Location` löst der Browser selbst gegen die Adresse auf, die er gerade
 * aufgerufen hat (RFC 9110, Abschnitt 10.2.2) — der Teil nach „#“ bleibt
 * dabei erhalten und geht weiterhin an keinen Server.
 */
export function weiterleiten(ziel: string, status: 302 | 303 | 307 = 303): Response {
  if (!ziel.startsWith('/') || ziel.startsWith('//')) throw new Error('Nur Pfade des eigenen Dienstes.')
  return new Response(null, { status, headers: { Location: ziel, 'Cache-Control': 'no-store' } })
}
