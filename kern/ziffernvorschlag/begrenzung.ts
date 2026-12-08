/**
 * Eine einfache Bremse: höchstens so viele Anfragen je Person und Zeitfenster.
 *
 * ── Was sie kann und was nicht ──────────────────────────────────────────────
 * Sie zählt im Arbeitsspeicher der laufenden Serverinstanz — bewusst, denn der
 * Bereich speichert nichts in der Datenbank. Auf dem eigenen Server läuft je
 * Umgebung ein Prozess, die Zählung gilt dort also für alle Anfragen (bei
 * mehreren Instanzen, wie bei Vercel, zählte jede für sich). Nach einem
 * Neustart beginnt sie von vorn — sie hält ein Versehen auf (eine Schleife,
 * ein hängender Knopf), keinen Angriff. Die harte Grenze für
 * die Kosten ist das Ausgabenlimit in der Claude Console
 * (docs/ziffernvorschlag.md).
 */

export const ANFRAGEN_JE_FENSTER = 20
export const FENSTER_MS = 10 * 60 * 1000

const zeiten = new Map<string, number[]>()

/** `true`, wenn die Anfrage durchgeht — sie ist dann gezählt. */
export function darfAnfragen(benutzerId: string, jetzt: number = Date.now()): boolean {
  const frisch = (zeiten.get(benutzerId) ?? []).filter((t) => jetzt - t < FENSTER_MS)
  if (frisch.length >= ANFRAGEN_JE_FENSTER) {
    zeiten.set(benutzerId, frisch)
    return false
  }
  frisch.push(jetzt)
  zeiten.set(benutzerId, frisch)
  return true
}

/** Nur für Tests. */
export function leereZaehler(): void {
  zeiten.clear()
}
