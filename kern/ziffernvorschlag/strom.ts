import { MAX_RUNDEN, istQuelle } from './auftrag'

/**
 * Übersetzt den Ereignisstrom der Claude-API in das, was die Seite braucht.
 *
 * Die API schickt Server-Sent Events: Textstücke, Werkzeugaufrufe, Verbrauch.
 * Die Seite braucht davon Text, „es wird nachgeschlagen", Quellen und das
 * Ende. Alles andere (Denkschritte, die Eingaben der Werkzeuge im Rohformat)
 * bleibt auf dem Server und wird verworfen.
 *
 * Zum Browser geht eine Zeile JSON je Ereignis (NDJSON). Das hält die Seite
 * frei von der Form der API: Ändert Anthropic etwas, ändert sich diese Datei.
 *
 * Diese Datei rechnet nur und kennt kein Netz — deshalb ist sie prüfbar.
 */

export interface Quelle {
  url: string
  titel: string
}

export type Ausgabe =
  | { art: 'text'; text: string }
  | { art: 'suche'; anfrage: string }
  /** Belegt den Text, der unmittelbar davor kam. */
  | { art: 'quellen'; quellen: Quelle[] }
  /** Was die Antwort gekostet hat — nur Zahlen. Geht nur an die Administration. */
  | ({ art: 'verbrauch' } & Verbrauch & { modell: string; runden: number })
  | { art: 'ende'; vollstaendig: boolean }
  | { art: 'fehler'; meldung: string }

/** Der Verbrauch einer Anfrage, wie die API ihn meldet — in Token. */
export interface Verbrauch {
  /** Neu berechnete Eingabe. */
  eingabe: number
  ausgabe: number
  /** Eingabe, die aus dem Zwischenspeicher kam (deutlich günstiger). */
  cacheGelesen: number
  /** Eingabe, die in den Zwischenspeicher geschrieben wurde (etwas teurer). */
  cacheGeschrieben: number
}

export const KEIN_VERBRAUCH: Verbrauch = { eingabe: 0, ausgabe: 0, cacheGelesen: 0, cacheGeschrieben: 0 }

/** Zerlegt den Rohtext in die `data:`-Nutzlasten vollständiger Ereignisse. */
export function neuerSseLeser(): (stueck: string) => string[] {
  let rest = ''
  return (stueck) => {
    rest += stueck.replace(/\r\n/g, '\n')
    const nutzlasten: string[] = []
    let grenze: number
    while ((grenze = rest.indexOf('\n\n')) >= 0) {
      const ereignis = rest.slice(0, grenze)
      rest = rest.slice(grenze + 2)
      const daten = ereignis
        .split('\n')
        .filter((zeile) => zeile.startsWith('data:'))
        .map((zeile) => zeile.slice(5).trimStart())
        .join('\n')
      if (daten) nutzlasten.push(daten)
    }
    return nutzlasten
  }
}

interface Block {
  typ: string
  /** Bei einer Suchanfrage: das JSON der Eingabe, wie es in Stücken ankommt. */
  eingabe: string
  quellen: Quelle[]
}

const FEHLERTEXT: Record<string, string> = {
  overloaded_error: 'Der KI-Dienst ist gerade überlastet. Bitte in einer Minute noch einmal versuchen.',
  rate_limit_error: 'Zu viele Anfragen an den KI-Dienst. Bitte kurz warten.',
}

export function neuerUebersetzer(): (nutzlast: string) => Ausgabe[] {
  const bloecke = new Map<number, Block>()
  let grund: string | null = null

  return (nutzlast) => {
    let e: Record<string, unknown>
    try {
      e = JSON.parse(nutzlast) as Record<string, unknown>
    } catch {
      return []
    }
    const index = typeof e.index === 'number' ? e.index : -1

    switch (e.type) {
      case 'content_block_start': {
        const block = (e.content_block ?? {}) as Record<string, unknown>
        bloecke.set(index, { typ: String(block.type), eingabe: '', quellen: [] })
        return []
      }
      case 'content_block_delta': {
        const block = bloecke.get(index)
        const delta = (e.delta ?? {}) as Record<string, unknown>
        if (!block) return []
        if (delta.type === 'text_delta' && block.typ === 'text' && typeof delta.text === 'string' && delta.text) {
          return [{ art: 'text', text: delta.text }]
        }
        if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
          block.eingabe += delta.partial_json
        }
        if (delta.type === 'citations_delta') {
          const zitat = (delta.citation ?? {}) as Record<string, unknown>
          // Nur Adressen der erlaubten Quellen werden zu Links — was immer
          // die Suche sonst zurückgibt, zeigt die Seite nicht an.
          if (istQuelle(zitat.url) && !block.quellen.some((q) => q.url === zitat.url)) {
            block.quellen.push({ url: zitat.url, titel: typeof zitat.title === 'string' && zitat.title ? zitat.title : zitat.url })
          }
        }
        return []
      }
      case 'content_block_stop': {
        const block = bloecke.get(index)
        bloecke.delete(index)
        if (!block) return []
        if (block.typ === 'tool_use' || block.typ === 'server_tool_use') {
          try {
            // Was das Modell nachschlägt — als Zeile „sucht im EBM: …".
            const eingabe = JSON.parse(block.eingabe || '{}') as { query?: unknown; begriffe?: unknown; gops?: unknown }
            const liste = (wert: unknown) => (Array.isArray(wert) ? wert.filter((w): w is string => typeof w === 'string').join(', ') : '')
            const anfrage = typeof eingabe.query === 'string' ? eingabe.query : liste(eingabe.begriffe) || (liste(eingabe.gops) && `GOP ${liste(eingabe.gops)}`)
            if (anfrage) return [{ art: 'suche', anfrage }]
          } catch {
            // Eine unlesbare Suchanfrage ist kein Grund, die Antwort abzubrechen.
          }
        }
        return block.quellen.length > 0 ? [{ art: 'quellen', quellen: block.quellen }] : []
      }
      case 'message_delta': {
        const delta = (e.delta ?? {}) as Record<string, unknown>
        if (typeof delta.stop_reason === 'string') grund = delta.stop_reason
        return []
      }
      case 'message_stop':
        // `end_turn` ist das gewöhnliche Ende. Alles andere — Längengrenze,
        // angehaltene Suche — heißt: Die Antwort ist nicht fertig geworden.
        return [{ art: 'ende', vollstaendig: grund === 'end_turn' }]
      case 'error': {
        const art = String(((e.error ?? {}) as Record<string, unknown>).type)
        return [{ art: 'fehler', meldung: FEHLERTEXT[art] ?? 'Der KI-Dienst hat die Antwort abgebrochen. Bitte noch einmal versuchen.' }]
      }
      default:
        return []
    }
  }
}

/**
 * Sammelt den Inhalt einer Antwort so, wie die API ihn zurückhaben will.
 *
 * Gebraucht wird das nur für einen Fall: Die API hält eine Antwort mit
 * mehreren Suchen manchmal an (`pause_turn`) und erwartet, dass man ihr den
 * bisherigen Inhalt unverändert zurückschickt — dann schreibt sie weiter.
 * Dieser Inhalt bleibt auf dem Server und lebt so lange wie die Anfrage.
 */
export function neuerSammler(): {
  nimm: (nutzlast: string) => void
  grund: () => string | null
  inhalt: () => unknown[]
  text: () => string
  verbrauch: () => Verbrauch
} {
  const bloecke: (Record<string, unknown> & { __json?: string })[] = []
  let grund: string | null = null
  const verbrauch: Verbrauch = { ...KEIN_VERBRAUCH }
  const zahl = (wert: unknown) => (typeof wert === 'number' && Number.isFinite(wert) ? wert : 0)
  /** Die API meldet die Eingabe am Anfang und die Ausgabe laufend als Stand — der letzte Stand gilt. */
  const liesVerbrauch = (u: unknown) => {
    if (!u || typeof u !== 'object') return
    const usage = u as Record<string, unknown>
    if ('input_tokens' in usage) verbrauch.eingabe = zahl(usage.input_tokens)
    if ('output_tokens' in usage) verbrauch.ausgabe = zahl(usage.output_tokens)
    if ('cache_read_input_tokens' in usage) verbrauch.cacheGelesen = zahl(usage.cache_read_input_tokens)
    if ('cache_creation_input_tokens' in usage) verbrauch.cacheGeschrieben = zahl(usage.cache_creation_input_tokens)
  }

  return {
    grund: () => grund,
    verbrauch: () => ({ ...verbrauch }),
    text: () =>
      bloecke
        .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text as string)
        .join(''),
    inhalt: () =>
      bloecke.filter(Boolean).map(({ __json, ...block }) => {
        if (__json === undefined) return block
        try {
          return { ...block, input: JSON.parse(__json || '{}') as unknown }
        } catch {
          return block
        }
      }),
    nimm(nutzlast) {
      let e: Record<string, unknown>
      try {
        e = JSON.parse(nutzlast) as Record<string, unknown>
      } catch {
        return
      }
      const index = typeof e.index === 'number' ? e.index : -1
      if (e.type === 'message_start') liesVerbrauch(((e.message ?? {}) as Record<string, unknown>).usage)
      if (e.type === 'message_delta') liesVerbrauch(e.usage)
      if (e.type === 'content_block_start' && index >= 0) {
        bloecke[index] = { ...((e.content_block ?? {}) as Record<string, unknown>) }
      } else if (e.type === 'content_block_delta' && bloecke[index]) {
        const block = bloecke[index]
        const delta = (e.delta ?? {}) as Record<string, unknown>
        if (delta.type === 'text_delta') block.text = `${(block.text as string) ?? ''}${delta.text as string}`
        else if (delta.type === 'thinking_delta') block.thinking = `${(block.thinking as string) ?? ''}${delta.thinking as string}`
        else if (delta.type === 'signature_delta') block.signature = delta.signature
        else if (delta.type === 'input_json_delta') block.__json = `${block.__json ?? ''}${delta.partial_json as string}`
        else if (delta.type === 'citations_delta') block.citations = [...((block.citations as unknown[]) ?? []), delta.citation]
      } else if (e.type === 'message_delta') {
        const stop = ((e.delta ?? {}) as Record<string, unknown>).stop_reason
        if (typeof stop === 'string') grund = stop
      }
    },
  }
}

export interface Stromoptionen {
  /**
   * Das Modell hat nachgeschlagen (`tool_use`) und wartet auf die Ergebnisse.
   * `inhalt` ist, was es in dieser Runde schrieb — samt der Werkzeugaufrufe.
   * Zurück kommt der Strom der nächsten Runde; `null` heißt: geht nicht —
   * dann endet die Antwort als unvollständig.
   */
  fortsetzen?: (inhalt: unknown[]) => Promise<ReadableStream<Uint8Array> | null>
  /** Wird mit dem Grund gerufen, wenn eine Antwort NICHT gewöhnlich endet. Nur der Grund, kein Inhalt. */
  meldeAbbruch?: (grund: string) => void
  /**
   * Unmittelbar vor dem Schlusszeichen: der Text der Antwort, der Verbrauch
   * aller Runden und ihre Zahl. Was zurückkommt, geht noch vor dem Ende an
   * den Browser — die Fundstellen etwa.
   */
  vorEnde?: (abschluss: { text: string; verbrauch: Verbrauch; runden: number; vollstaendig: boolean }) => Ausgabe[]
}

/**
 * Macht aus dem Antwortstrom der API den Strom für den Browser: eine Zeile
 * JSON je Ausgabe.
 *
 * ── Die Schleife in `pull` ist kein Stilmittel ──────────────────────────────
 * Ein Stück vom Netz ergibt oft KEINE Ausgabe — der Anfang der Nachricht, ein
 * Lebenszeichen, Denkschritte. Ein `ReadableStream` ruft `pull` aber erst
 * wieder auf, wenn etwas eingereiht oder neu angefragt wurde. Kehrt `pull`
 * zurück, ohne etwas einzureihen, steht der Strom für immer: Die Antwort der
 * API läuft ein, der Browser wartet, und nach Minuten bricht die
 * Laufzeitgrenze alles ab. Deshalb liest `pull` weiter, bis es etwas
 * weiterzugeben hat oder der Strom endet.
 *
 * ── Runden ──────────────────────────────────────────────────────────────────
 * Endet eine Runde mit `tool_use`, ist die Antwort nicht fertig: Das Modell
 * hat nachgeschlagen und wartet. Dann wird das Schlusszeichen zurückgehalten,
 * die nächste Runde geholt und in denselben Strom weitergeschrieben — die
 * Seite merkt davon nur die Zeile „sucht im EBM".
 */
export function uebersetzeStrom(quelle: ReadableStream<Uint8Array>, optionen: Stromoptionen = {}): ReadableStream<Uint8Array> {
  const kodierer = new TextEncoder()
  const zeile = (ausgabe: Ausgabe) => kodierer.encode(`${JSON.stringify(ausgabe)}\n`)

  let leser = quelle.getReader()
  let entschluessler = new TextDecoder()
  let liesSse = neuerSseLeser()
  let uebersetze = neuerUebersetzer()
  let sammler = neuerSammler()
  let runden = 1
  let endeZurueckgehalten = false
  const summe: Verbrauch = { ...KEIN_VERBRAUCH }
  const zaehleRunde = () => {
    const v = sammler.verbrauch()
    summe.eingabe += v.eingabe
    summe.ausgabe += v.ausgabe
    summe.cacheGelesen += v.cacheGelesen
    summe.cacheGeschrieben += v.cacheGeschrieben
  }

  return new ReadableStream<Uint8Array>({
    async pull(steuerung) {
      const schliesse = (vollstaendig: boolean) => {
        zaehleRunde()
        for (const ausgabe of optionen.vorEnde?.({ text: sammler.text(), verbrauch: { ...summe }, runden, vollstaendig }) ?? []) steuerung.enqueue(zeile(ausgabe))
        steuerung.enqueue(zeile({ art: 'ende', vollstaendig }))
      }
      try {
        for (;;) {
          const { done, value } = await leser.read()
          if (done) {
            if (endeZurueckgehalten) {
              endeZurueckgehalten = false
              // Die Grenze steht auch hier, nicht nur beim Aufrufer: Ein Strom,
              // der sich endlos fortsetzen ließe, liefe bis zur Laufzeitgrenze.
              const naechste = runden <= MAX_RUNDEN ? await optionen.fortsetzen?.(sammler.inhalt()) : null
              if (naechste) {
                zaehleRunde()
                runden++
                leser = naechste.getReader()
                entschluessler = new TextDecoder()
                liesSse = neuerSseLeser()
                uebersetze = neuerUebersetzer()
                sammler = neuerSammler()
                continue
              }
              optionen.meldeAbbruch?.('tool_use')
              schliesse(false)
            }
            steuerung.close()
            return
          }
          let weitergegeben = false
          for (const nutzlast of liesSse(entschluessler.decode(value, { stream: true }))) {
            sammler.nimm(nutzlast)
            for (const ausgabe of uebersetze(nutzlast)) {
              if (ausgabe.art === 'ende') {
                if (sammler.grund() === 'tool_use' && optionen.fortsetzen) {
                  endeZurueckgehalten = true
                  continue
                }
                if (!ausgabe.vollstaendig) optionen.meldeAbbruch?.(sammler.grund() ?? 'unbekannt')
                schliesse(ausgabe.vollstaendig)
              } else {
                steuerung.enqueue(zeile(ausgabe))
              }
              weitergegeben = true
            }
          }
          if (weitergegeben) return
        }
      } catch {
        // Abbruch durch die Nutzerin oder eine gerissene Verbindung.
        try {
          steuerung.enqueue(zeile({ art: 'fehler', meldung: 'Die Verbindung zum KI-Dienst ist abgerissen.' }))
          steuerung.close()
        } catch {
          // Der Strom ist schon geschlossen — dann hört ohnehin niemand mehr zu.
        }
      }
    },
    cancel() {
      void leser.cancel()
    },
  })
}

/**
 * Liest Art und Meldung aus dem Fehlerkörper der API.
 *
 * Die Meldung beschreibt, was an der ANFRAGE nicht stimmt (Guthaben, Modell,
 * Werkzeug, Parameter) — sie gibt den Text der Nutzerin nicht wieder. Deshalb
 * darf sie ins Serverlog und vor die Augen der Administration; gekürzt, damit
 * auch im Ausnahmefall nichts Langes mitläuft.
 */
export function leseApiFehler(koerper: string): { art: string; meldung: string } | null {
  try {
    const fehler = (JSON.parse(koerper) as { error?: { type?: unknown; message?: unknown } }).error
    if (!fehler || typeof fehler.message !== 'string') return null
    return { art: typeof fehler.type === 'string' ? fehler.type : 'unbekannt', meldung: fehler.message.slice(0, 300) }
  } catch {
    return null
  }
}

/** Bekannte Ursachen eines 400ers — in Worten, mit denen die Administration etwas anfangen kann. */
export function ursacheZuMeldung(meldung: string): string | null {
  const m = meldung.toLowerCase()
  if (m.includes('credit balance')) {
    return 'Das Guthaben des Anthropic-Kontos reicht nicht. In der Claude Console unter Billing Guthaben aufladen.'
  }
  if (m.includes('model')) return 'Das eingestellte KI-Modell wird nicht angenommen (ZIFFERN_MODELL und ZIFFERN_MODELL_GRUENDLICH prüfen).'
  return null
}

/** Die Meldung zu einer abgewiesenen Anfrage — nach Statuscode, nie aus dem Antworttext. */
export function fehlertextZuStatus(status: number): string {
  if (status === 401 || status === 403) return 'Der API-Schlüssel wird nicht angenommen. Bitte die Administration informieren.'
  if (status === 404) return 'Das eingestellte KI-Modell gibt es nicht (mehr). Bitte die Administration informieren.'
  if (status === 429) return FEHLERTEXT.rate_limit_error
  if (status === 529 || status === 503) return FEHLERTEXT.overloaded_error
  if (status === 400) return 'Der KI-Dienst hat die Anfrage abgelehnt. Bitte die Administration informieren.'
  return 'Der KI-Dienst ist gerade nicht erreichbar. Bitte später noch einmal versuchen.'
}
