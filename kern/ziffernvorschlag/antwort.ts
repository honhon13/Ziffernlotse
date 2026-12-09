import 'server-only'
import { NextResponse } from 'next/server'
import { API_FASSUNG, MAX_RUNDEN, baueAnfrage, type Runde } from './auftrag'
import type { Beitrag } from './eingabe'
import { fehlertextZuStatus, leseApiFehler, uebersetzeStrom, ursacheZuMeldung } from './strom'
import { fundstellenZu, neueWerkzeugbank } from './werkzeuge'

/**
 * Fragt die Claude-API und reicht die Antwort Stück für Stück durch — der Kern
 * der KI-Frage des Programms (`/api/programm/ki`, mit Lizenzschlüssel).
 *
 * Wer fragt und ob er darf, prüft die jeweilige Route VOR dem Aufruf; ebenso
 * das Gespräch (`leseVerlauf`). Hier gilt für beide dasselbe: nichts wird
 * gespeichert, nachgeschlagen wird im hinterlegten EBM, und in den Serverlogs
 * stehen nur Statuscodes und Zahlen — nie ein Inhalt.
 */
export async function beantworteZiffernfrage({
  einrichtung,
  verlauf,
  gruendlich,
  signal,
  istAdmin,
  region,
}: {
  einrichtung: { schluessel: string; modell: string; modellGruendlich: string; adresse: string }
  verlauf: Beitrag[]
  gruendlich: boolean
  /** Bricht die Person ab oder schließt das Fenster, endet auch die Anfrage an Anthropic. */
  signal: AbortSignal
  /** Den Wortlaut eines API-Fehlers und den Verbrauch sieht nur, wer ihn beheben bzw. bezahlen muss. */
  istAdmin: boolean
  /** Der KV-Bezirk der Lizenz: Auftrag, Suche und Fundstellen nur mit dessen regionalen Ziffern. */
  region?: string
}): Promise<Response> {
  const modell = gruendlich ? einrichtung.modellGruendlich : einrichtung.modell
  /** Was das Modell bisher nachgeschlagen hat — lebt so lange wie diese Anfrage. */
  const runden: Runde[] = []
  const werkzeuge = neueWerkzeugbank(region)

  const frage = () =>
    fetch(einrichtung.adresse, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': einrichtung.schluessel,
        'anthropic-version': API_FASSUNG,
      },
      body: JSON.stringify(baueAnfrage(verlauf, { modell, gruendlich, region }, runden)),
      // Bricht die Ärztin ab oder schließt den Tab, endet auch die Anfrage an Anthropic.
      signal,
      cache: 'no-store',
    })

  let antwort: Response
  try {
    antwort = await frage()
  } catch {
    return NextResponse.json({ fehler: fehlertextZuStatus(0) }, { status: 502 })
  }
  if (!antwort.ok || !antwort.body) {
    const apiFehler = leseApiFehler(await antwort.text().catch(() => ''))
    console.error(
      `[ziffernvorschlag] Claude-API antwortet mit ${antwort.status}` +
        (apiFehler ? ` (${apiFehler.art}): ${apiFehler.meldung}` : '')
    )
    const ursache = apiFehler ? ursacheZuMeldung(apiFehler.meldung) : null
    return NextResponse.json(
      {
        fehler: ursache ?? fehlertextZuStatus(antwort.status),
        // Den Wortlaut der API sieht nur, wer ihn beheben kann.
        ...(apiFehler && istAdmin ? { einzelheit: `${apiFehler.art}: ${apiFehler.meldung}` } : {}),
      },
      { status: 502 }
    )
  }

  const strom = uebersetzeStrom(antwort.body, {
    async fortsetzen(inhalt) {
      if (runden.length >= MAX_RUNDEN) return null
      const aufrufe = inhalt.filter((b): b is { type: 'tool_use'; id: string; name: string; input: unknown } => (b as { type?: unknown } | null)?.type === 'tool_use')
      if (aufrufe.length === 0) return null
      runden.push({
        antwort: inhalt,
        ergebnisse: aufrufe.map((a) => ({ type: 'tool_result', tool_use_id: a.id, content: werkzeuge.fuehreAus(a.name, a.input) })),
      })
      const weiter = await frage().catch(() => null)
      if (!weiter?.ok || !weiter.body) {
        const apiFehler = weiter ? leseApiFehler(await weiter.text().catch(() => '')) : null
        console.error(
          `[ziffernvorschlag] Runde ${runden.length + 1} abgewiesen${weiter ? ` mit ${weiter.status}` : ''}` +
            (apiFehler ? ` (${apiFehler.art}): ${apiFehler.meldung}` : '')
        )
        return null
      }
      return weiter.body
    },
    // Nur der Grund — `max_tokens`, `tool_use`, `refusal` —, nie ein Inhalt.
    meldeAbbruch: (grund) => console.warn(`[ziffernvorschlag] Antwort endet vorzeitig: ${grund}`),
    vorEnde({ text, verbrauch, runden: anzahl }) {
      // Nur Zahlen. Damit lässt sich sehen, was eine Frage kostet und ob der
      // Zwischenspeicher greift.
      console.info(
        `[ziffernvorschlag] verbrauch modell=${modell} runden=${anzahl} eingabe=${verbrauch.eingabe} ` +
          `cache_gelesen=${verbrauch.cacheGelesen} cache_geschrieben=${verbrauch.cacheGeschrieben} ausgabe=${verbrauch.ausgabe}`
      )
      const quellen = fundstellenZu(text, region)
      return [
        ...(quellen.length > 0 ? [{ art: 'quellen' as const, quellen }] : []),
        // Den Verbrauch sieht nur, wer die Rechnung bezahlt.
        ...(istAdmin ? [{ art: 'verbrauch' as const, ...verbrauch, modell, runden: anzahl }] : []),
      ]
    },
  })

  return new Response(strom, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
