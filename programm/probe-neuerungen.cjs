'use strict'

/**
 * Abnahme der Neuerungen nach einem Update im echten Fenster:
 *
 *   1. allererster Start            → keine Karte, die neueste Neuerung gilt als gesehen
 *   2. Update von einer Fassung ohne Neuerungen (EBM vermerkt, keine Kennung)
 *                                   → Karte mit allen Einträgen, Tour über alle Schritte, zurück zum Ausgangsreiter
 *   3. eine Fassung übersprungen    → nur die neue Neuerung; „Überspringen“ schließt ohne Tour
 *   4. alles gesehen                → keine Karte
 *   5. Einstellungen → „Neuerungen ansehen“ → Tour, Esc bricht sie ab
 *
 *   ZL_PROBE_ORDNER=<leerer Ordner> npx electron probe-neuerungen.cjs
 *   (mit ZL_PROBE_BILDER=<Ordner> zusätzlich Bilder)
 */

const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

// Um die Anmeldung geht es hier nicht: ohne Kundenkonto, wie ein Bau ohne Dienst (`probe-konto.cjs` prüft sie).
process.env.ZL_PROBE_OHNE_KONTO = '1'

const ordner = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-neuerungen-'))
app.setPath('userData', ordner)
const datei = path.join(ordner, 'einstellungen.json')

// Die gepflegte Liste, wie das Programm sie kennt.
const werkzeug = path.join(ordner, '..', `${path.basename(ordner)}-neuerungen.cjs`)
require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '..', 'kern', 'produkt', 'neuerungen.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: werkzeug, logLevel: 'silent' })
const { NEUERUNGEN, zusammenfassung } = require(werkzeug)
const neueste = NEUERUNGEN.at(-1).kennung

const dienst = http.createServer((anfrage, antwort) => {
  antwort.setHeader('Content-Type', 'application/json')
  if (anfrage.url === '/api/programm/version') return antwort.end(JSON.stringify({ version: null, dateien: {}, ebm: null }))
  antwort.statusCode = 404
  antwort.end('{}')
})

const fehler = []
const pruefe = (bedingung, was) => {
  console.log(`${bedingung ? 'gut ' : 'FEHLT'}: ${was}`)
  if (!bedingung) fehler.push(was)
}
const warte = (ms) => new Promise((fertig) => setTimeout(fertig, ms))
const gespeichert = () => JSON.parse(fs.readFileSync(datei, 'utf8'))
const setzeEinstellungen = (werte) => fs.writeFileSync(datei, JSON.stringify({ ...gespeichert(), ...werte }))

dienst.listen(0, '127.0.0.1', () => {
  process.env.ZL_DIENST_PROBE = `http://127.0.0.1:${dienst.address().port}`
  require('./main.cjs')

  app.whenReady().then(async () => {
    await warte(1800)
    const fenster = BrowserWindow.getAllWindows()[0]
    fenster.setSize(1280, 900)
    const js = (code) => fenster.webContents.executeJavaScript(code)
    const bis = async (code, was, hoechstens = 6000) => {
      for (let t = 0; t < hoechstens; t += 100) {
        if (await js(code).catch(() => false)) return pruefe(true, was)
        await warte(100)
      }
      pruefe(false, was)
    }
    const bild = async (name) => {
      if (!process.env.ZL_PROBE_BILDER) return
      await warte(600)
      fs.mkdirSync(process.env.ZL_PROBE_BILDER, { recursive: true })
      fs.writeFileSync(path.join(process.env.ZL_PROBE_BILDER, `${name}.png`), (await fenster.webContents.capturePage()).toPNG())
    }
    const neuStart = async () => {
      fenster.webContents.reload()
      await new Promise((fertig) => fenster.webContents.once('did-finish-load', fertig))
      await warte(900)
    }
    const karteOffen = `!!document.querySelector('dialog.neuerungen[open]')`
    const aktiverReiter = `document.querySelector('.seitenleiste [aria-current="page"]')?.dataset.reiter ?? ''`
    // Das hervorgehobene Loch liegt über dem Ziel (mit etwas Rand).
    const lochUeber = (auswahl) => `(() => { const z = document.querySelector(${JSON.stringify(auswahl)}); const l = document.querySelector('.tour-loch'); if (!z || !l) return false; const a = z.getBoundingClientRect(), b = l.getBoundingClientRect(); return Math.abs(a.left - b.left - 6) < 2 && Math.abs(a.top - b.top - 6) < 2 && Math.abs(a.width - b.width + 12) < 2 })()`
    const tour = zusammenfassung(NEUERUNGEN).tour

    try {
      // ── 1. Allererster Start ──
      if (await js(`!!document.querySelector('dialog.einrichtung[open]')`)) {
        await js(`document.getElementById('einrichtung-verstanden').click()`)
        await js(`(() => { for (let i = 0; i < 3 && document.getElementById('einrichtung-weiter'); i++) document.getElementById('einrichtung-weiter').click(); document.getElementById('einrichtung-fertig').click() })()`)
        await warte(400)
      }
      pruefe(!(await js(karteOffen)), '1. erster Start: keine Karte')
      pruefe(gespeichert().neuerungGesehen === neueste, `1. erster Start: die neueste Neuerung gilt als gesehen (${gespeichert().neuerungGesehen})`)

      // ── 2. Update von einer Fassung, die sich noch keine Neuerung merkte ──
      setzeEinstellungen({ neuerungGesehen: null, ebmGesehen: gespeichert().ebmGesehen, start: 'pruefung' })
      await neuStart()
      await bis(karteOffen, '2. nach dem Update: die Karte erscheint')
      pruefe((await js(`document.querySelectorAll('dialog.neuerungen .neu-liste li').length`)) === Math.min(NEUERUNGEN.length, 4), '2. alle Neuerungen stehen auf der Karte')
      pruefe((await js(`document.getElementById('neuerungen-titel').textContent`)) === (NEUERUNGEN.length > 1 ? 'Neu seit Ihrem letzten Update' : 'Neu in dieser Version'), '2. Titel passt zur Zahl der Fassungen')
      pruefe(await js(`!!document.getElementById('neuerungen-ueberspringen')`), '2. die Karte lässt sich überspringen')
      await bild('neuerungen-karte')
      await js(`document.getElementById('neuerungen-tour').click()`)
      await bis(`!!document.querySelector('#tour .tour-blase') && !document.querySelector('dialog.neuerungen')`, '2. die Tour beginnt, die Karte ist zu')
      for (let i = 0; i < tour.length; i++) {
        const s = tour[i]
        const auswahl = s.ziel.startsWith('reiter:') ? `.seitenleiste [data-reiter="${s.ziel.slice(7)}"]` : s.ziel
        await bis(`document.getElementById('tour-titel').textContent === ${JSON.stringify(s.titel)} && document.querySelector('.tour-zaehler').textContent === '${i + 1} von ${tour.length}'`, `2. Schritt ${i + 1}: „${s.titel}"`)
        if (s.ansicht && s.ansicht !== 'einstellungen') await bis(`${aktiverReiter} === ${JSON.stringify(s.ansicht)}`, `2. Schritt ${i + 1}: der Reiter „${s.ansicht}" ist offen`)
        if (s.ansicht === 'einstellungen') await bis(`!!document.getElementById('neuerungen-zeigen')`, `2. Schritt ${i + 1}: die Einstellungen sind offen`)
        await bis(lochUeber(auswahl), `2. Schritt ${i + 1}: ${s.ziel} ist hervorgehoben`)
        pruefe(i === 0 ? await js(`document.getElementById('tour-zurueck').hidden`) : !(await js(`document.getElementById('tour-zurueck').hidden`)), `2. Schritt ${i + 1}: „Zurück" nur ab dem zweiten Schritt`)
        await bild(`neuerungen-tour-${i + 1}`)
        // Einmal mit der Pfeiltaste weiter, sonst mit dem Knopf.
        if (i === 0 && tour.length > 1) fenster.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' })
        else await js(`document.getElementById('tour-weiter').click()`)
      }
      await bis(`!document.getElementById('tour')`, '2. nach dem letzten Schritt ist die Tour zu')
      await bis(`${aktiverReiter} === 'pruefung'`, '2. zurück im Reiter von vorher')
      pruefe(gespeichert().neuerungGesehen === neueste, '2. alles gilt als gesehen')

      // ── 3. Eine Fassung übersprungen: nur, was danach kam ──
      if (NEUERUNGEN.length > 1) {
        setzeEinstellungen({ neuerungGesehen: NEUERUNGEN.at(-2).kennung })
        await neuStart()
        await bis(karteOffen, '3. die Karte erscheint')
        pruefe((await js(`document.querySelectorAll('dialog.neuerungen .neu-liste li').length`)) === 1, '3. nur die neue Neuerung')
        pruefe((await js(`document.getElementById('neuerungen-titel').textContent`)) === 'Neu in dieser Version', '3. Titel für eine Fassung')
        await js(`document.getElementById(document.getElementById('neuerungen-ueberspringen') ? 'neuerungen-ueberspringen' : 'neuerungen-verstanden').click()`)
        await bis(`!document.querySelector('dialog.neuerungen') && !document.getElementById('tour')`, '3. Überspringen: keine Karte, keine Tour')
        pruefe(gespeichert().neuerungGesehen === neueste, '3. übersprungen gilt als gesehen')
      }

      // ── 4. Alles gesehen ──
      await neuStart()
      pruefe(!(await js(karteOffen)), '4. alles gesehen: keine Karte')

      // ── 5. Aus den Einstellungen, mit Esc abgebrochen ──
      await js(`document.querySelector('.seitenleiste [data-reiter="einstellungen"]').click()`)
      await bis(`!!document.getElementById('neuerungen-zeigen')`, '5. Einstellungen: Knopf „Neuerungen ansehen"')
      await js(`document.getElementById('neuerungen-zeigen').click()`)
      await bis(karteOffen, '5. die Karte erscheint wieder')
      // Eine Fehlerbehebung hat keine Tour — dann gibt es nur „Verstanden“.
      if (NEUERUNGEN.at(-1).tour?.length) {
        await js(`document.getElementById('neuerungen-tour').click()`)
        await bis(`!!document.getElementById('tour')`, '5. die Tour läuft')
        fenster.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
        await bis(`!document.getElementById('tour')`, '5. Esc beendet die Tour')
      } else {
        pruefe(!(await js(`!!document.getElementById('neuerungen-tour')`)), '5. ohne Tour: kein Knopf „Tour“')
        await js(`document.getElementById('neuerungen-verstanden').click()`)
        await bis(`!document.querySelector('dialog.neuerungen')`, '5. „Verstanden“ schließt die Karte')
      }
      await bis(`${aktiverReiter} === 'einstellungen'`, '5. zurück in den Einstellungen')
    } catch (e) {
      pruefe(false, `Ausnahme: ${e.message}`)
    }
    try {
      fs.rmSync(werkzeug)
    } catch {
      /* egal */
    }
    console.log(fehler.length ? `\nPROBE NEUERUNGEN: ${fehler.length} FEHLT` : '\nPROBE NEUERUNGEN: in Ordnung')
    app.exit(fehler.length ? 1 : 0)
  })
})
