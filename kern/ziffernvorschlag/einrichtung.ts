import 'server-only'
import { API_ADRESSE, GRUENDLICHMODELL, STANDARDMODELL } from './auftrag'

/**
 * Schlüssel, Modell und Adresse — aus der Umgebung, nie aus der Datenbank.
 *
 * `ANTHROPIC_API_KEY`  der Schlüssel aus der Claude Console. Fehlt er, zeigt
 *                      die Seite, wie er einzurichten ist, und die Route
 *                      antwortet mit 503.
 * `ZIFFERN_MODELL`     optional ein anderes Modell für die gewöhnliche Frage
 *                      (Standard: das kleine, günstige).
 * `ZIFFERN_MODELL_GRUENDLICH`  optional ein anderes Modell für „Gründlicher
 *                      prüfen" (Standard: das große).
 * `ZIFFERN_API_URL`    eine andere Adresse — NUR beim Entwickeln und Testen,
 *                      gegen einen Nachbau der API. Im Betrieb (Vercel oder
 *                      `NODE_ENV=production` wie im Container auf dem Server)
 *                      geht der Text immer an Anthropic und nirgendwohin
 *                      sonst, gleich was eingestellt ist.
 */
export function ladeEinrichtung(): { schluessel: string; modell: string; modellGruendlich: string; adresse: string } | null {
  const schluessel = process.env.ANTHROPIC_API_KEY?.trim()
  if (!schluessel) return null
  const imBetrieb = !!process.env.VERCEL || process.env.NODE_ENV === 'production'
  const eigeneAdresse = imBetrieb ? undefined : process.env.ZIFFERN_API_URL?.trim()
  return {
    schluessel,
    modell: process.env.ZIFFERN_MODELL?.trim() || STANDARDMODELL,
    modellGruendlich: process.env.ZIFFERN_MODELL_GRUENDLICH?.trim() || GRUENDLICHMODELL,
    adresse: eigeneAdresse || API_ADRESSE,
  }
}

export function istEingerichtet(): boolean {
  return ladeEinrichtung() !== null
}
