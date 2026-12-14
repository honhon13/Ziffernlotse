'use strict'

/**
 * Der Motor des KI-Lotsen: rechnet das Sprachmodell in einem EIGENEN Prozess.
 *
 * ── Warum ein eigener Prozess ───────────────────────────────────────────────
 * llama.cpp holt sich beim Laden große Speicherblöcke (bei Gemma 4 E2B gut
 * 1,3 GB am Stück). Im Hauptprozess von Electron geht jede Speicheranfrage an
 * die Speicherverwaltung von Chromium; die bricht bei so großen Blöcken das
 * ganze Programm hart ab, statt „kein Speicher“ zu melden (gesehen unter Linux,
 * 2026-12-14). Hier läuft das Modell darum getrennt (`utilityProcess`, unter
 * Linux im Entwicklungslauf auch reines Node, siehe `ki-lokal.cjs`): Stürzt es
 * ab — zu wenig Arbeitsspeicher, ein Grafiktreiber, ein Fehler in llama.cpp —,
 * meldet der KI-Lotse das, und das Programm läuft weiter.
 *
 * ── Nur die Antwort, kein „Nachdenken“ ──────────────────────────────────────
 * Gemma 4 denkt vor der Antwort nach, wenn die Anweisung mit `<|think|>`
 * beginnt — so stellt es node-llama-cpp von sich aus ein. Ein Budget von 0
 * Denk-Tokens hilft nicht: Das Modell schreibt sein Nachdenken dann als
 * gewöhnlichen Text (lang, teils englisch) vor die Antwort. Darum hier der
 * Gemma-4-Rahmen ausdrücklich OHNE Nachdenken; und was trotzdem in einem
 * Denk-Abschnitt landet oder hinter einer Denk-Marke steht, geht nicht ans
 * Fenster (`antwortfilter`).
 *
 * Kein Netz: Der Prozess lädt nur die Datei des Modells von der Platte.
 */

const MARKEN = ['<|channel>', '<channel|>', '<|think|>', '<|turn>', '<turn|>']

/**
 * Hält den Text der Antwort frei von Denktext und Steuermarken. `schiebe` nimmt die Stücke der Antwort und
 * gibt zurück, was das Fenster bekommt: `{ text }` zum Anhängen oder `{ ersetze }`, wenn ein schon gezeigter
 * Teil doch Nachdenken war (dann gilt nur, was nach der letzten Marke `<channel|>` steht). Am Ende einmal
 * `schiebe('', true)`: Dann kommt auch ein zurückgehaltener Rest heraus.
 */
function antwortfilter() {
  let alles = ''
  let gezeigt = ''
  return {
    schiebe(stueck, zuletzt = false) {
      alles += stueck
      // Eine Marke kann über zwei Stücke verteilt ankommen: das Ende zurückhalten, solange es der Anfang einer sein kann.
      let halte = 0
      if (!zuletzt) for (const m of MARKEN) for (let n = Math.min(m.length - 1, alles.length); n > halte; n--) if (m.startsWith(alles.slice(-n))) halte = n
      const sicher = alles.slice(0, alles.length - halte)
      const ende = sicher.lastIndexOf('<channel|>')
      let sauber = ende >= 0 ? sicher.slice(ende + '<channel|>'.length) : sicher
      // Ein angefangener Denk-Abschnitt ohne Ende: nichts davon zeigen.
      const anfang = sauber.indexOf('<|channel>')
      if (anfang >= 0) sauber = sauber.slice(0, anfang)
      for (const m of MARKEN) sauber = sauber.split(m).join('')
      sauber = sauber.replace(/^\s+/, '')
      if (sauber.startsWith(gezeigt)) {
        const neu = sauber.slice(gezeigt.length)
        gezeigt = sauber
        return neu ? { text: neu } : null
      }
      gezeigt = sauber
      return { ersetze: sauber }
    },
  }
}

// ── Der Prozess ──────────────────────────────────────────────────────────────

const kanal = process.parentPort
  ? { sende: (n) => process.parentPort.postMessage(n), hoere: (f) => process.parentPort.on('message', (e) => f(e.data)) }
  : process.send
    ? { sende: (n) => process.send(n), hoere: (f) => process.on('message', f) }
    : null

let geladen = null
async function holeModell(modellpfad) {
  if (!geladen) {
    geladen = (async () => {
      const { getLlama, LlamaLogLevel } = await import('node-llama-cpp')
      // Nie selbst bauen (auf dem Rechner der Praxis gibt es keinen Compiler) — die mitgelieferten Binärdateien,
      // mit Grafikkarte (Metal, Vulkan), wo es geht, sonst auf dem Prozessor.
      const llama = await getLlama({ build: 'never', gpu: 'auto', logLevel: LlamaLogLevel.error })
      const model = await llama.loadModel({ modelPath: modellpfad })
      const context = await model.createContext({ contextSize: { min: 2048, max: 8192 } })
      return { llama, model, context }
    })()
    geladen.catch(() => {
      geladen = null
    })
  }
  return geladen
}

const laufend = new Map()

async function beantworte(id, modellpfad, anfrage) {
  const abbruch = new AbortController()
  laufend.set(id, abbruch)
  const ausgabe = (a) => kanal.sende({ id, ausgabe: a })
  let sitzung = null
  let sequenz = null
  try {
    const m = await holeModell(modellpfad)
    kanal.sende({ art: 'geladen' })
    const { LlamaChatSession, Gemma4ChatWrapper } = await import('node-llama-cpp')
    sequenz = m.context.getSequence()
    sitzung = new LlamaChatSession({ contextSequence: sequenz, systemPrompt: anfrage.system, chatWrapper: new Gemma4ChatWrapper({ reasoning: false }) })
    sitzung.setChatHistory([
      { type: 'system', text: anfrage.system },
      ...anfrage.nachrichten.slice(0, -1).map((n) => (n.rolle === 'nutzer' ? { type: 'user', text: n.text } : { type: 'model', response: [n.text] })),
    ])
    ausgabe({ art: 'status', text: 'Denkt nach …' })
    const filter = antwortfilter()
    const weiter = (raus) => {
      if (raus?.text) ausgabe({ art: 'text', text: raus.text })
      else if (raus && 'ersetze' in raus) ausgabe({ art: 'ersetze', text: raus.ersetze })
    }
    await sitzung.prompt(anfrage.nachrichten.at(-1).text, {
      signal: abbruch.signal,
      stopOnAbortSignal: true,
      maxTokens: 900,
      temperature: 0.3,
      topP: 0.9,
      budgets: { thoughtTokens: 0 },
      // Nur Text außerhalb von Denk-Abschnitten; der Filter fängt Denktext ohne Abschnitt.
      onTextChunk: (text) => {
        if (text) weiter(filter.schiebe(text))
      },
    })
    weiter(filter.schiebe('', true))
    kanal.sende({ id, art: 'fertig', vollstaendig: !abbruch.signal.aborted })
  } catch (fehler) {
    kanal.sende({ id, art: 'fehler', meldung: fehler instanceof Error ? fehler.message : String(fehler) })
  } finally {
    laufend.delete(id)
    sitzung?.dispose()
    if (sequenz && !sequenz.disposed) sequenz.dispose()
  }
}

if (kanal) {
  kanal.hoere((n) => {
    if (n?.art === 'frage') void beantworte(n.id, n.modellpfad, n.anfrage)
    else if (n?.art === 'abbruch') laufend.get(n.id)?.abort()
  })
  kanal.sende({ art: 'bereit' })
}

module.exports = { antwortfilter }
