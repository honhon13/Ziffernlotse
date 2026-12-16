'use strict'

/**
 * Probe im echten Fenster — nur für Entwicklung und Bau: Fehler melden (Käfer unten rechts).
 *
 *   npx electron probe-meldung.cjs        (unter Linux mit xvfb-run davor)
 *
 * Lädt eine erfundene Probeabrechnung, öffnet das Patientenfenster, klickt auf
 * den Käfer, setzt einen Pfeil und eine schwarze Fläche, schreibt eine
 * Beschreibung und sendet an einen Nachbau des Dienstes. Geprüft wird:
 *   - während der Aufnahme sind Namen und Nummern abgedeckt, danach wieder da
 *   - das Bild kommt als JPEG an, mit Version, Plattform und Reiter
 *   - ohne Lizenz geht die Meldung ohne Ausweis
 *   - eine Meldung ohne Bild geht auch
 * Mit ZL_PROBE_BILDER=<Ordner> legt sie Bilder des Meldefensters dort ab.
 */

const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

// Um die Anmeldung geht es hier nicht: ohne Kundenkonto, wie ein Bau ohne Dienst (`probe-konto.cjs` prüft sie).
process.env.ZL_PROBE_OHNE_KONTO = '1'

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'zl-meldung-'))
app.setPath('userData', ordner)
const vorlagen = fs.mkdtempSync(path.join(os.tmpdir(), 'zl-vorlagen-'))
require('node:child_process').execFileSync('node', [path.join(__dirname, 'probe-dateien.mjs'), vorlagen], { stdio: 'inherit' })
const bilder = process.env.ZL_PROBE_BILDER || null

const angekommen = []
const dienst = http.createServer((anfrage, antwort) => {
  antwort.setHeader('Content-Type', 'application/json')
  if (anfrage.url === '/api/programm/meldung' && anfrage.method === 'POST') {
    let koerper = ''
    anfrage.on('data', (stueck) => (koerper += stueck))
    anfrage.on('end', () => {
      angekommen.push({ koerper: JSON.parse(koerper), ausweis: anfrage.headers.authorization ?? null })
      antwort.end(JSON.stringify({ ok: true, nr: 40 + angekommen.length }))
    })
    return
  }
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

dienst.listen(0, '127.0.0.1', () => {
  process.env.ZL_DIENST_PROBE = `http://127.0.0.1:${dienst.address().port}`
  require('./main.cjs')

  app.whenReady().then(async () => {
    await warte(1800)
    const fenster = BrowserWindow.getAllWindows()[0]
    const js = (code) => fenster.webContents.executeJavaScript(code)
    const bis = async (code, was, hoechstens = 6000) => {
      for (let t = 0; t < hoechstens; t += 100) {
        if (await js(code).catch(() => false)) return pruefe(true, was)
        await warte(100)
      }
      pruefe(false, was)
    }
    const foto = async (name) => {
      if (!bilder) return
      fs.mkdirSync(bilder, { recursive: true })
      fs.writeFileSync(path.join(bilder, name), (await fenster.webContents.capturePage()).toPNG())
    }
    const ziehe = (von, nach) =>
      js(`(() => {
        const f = document.querySelector('canvas.malflaeche'); const r = f.getBoundingClientRect()
        const p = (x, y) => ({ clientX: r.left + r.width * x, clientY: r.top + r.height * y, pointerId: 1, button: 0, bubbles: true })
        f.dispatchEvent(new PointerEvent('pointerdown', p(${von})))
        f.dispatchEvent(new PointerEvent('pointermove', p(${nach})))
        f.dispatchEvent(new PointerEvent('pointerup', p(${nach})))
      })()`)

    try {
      // Einrichtung überspringen, erfundene Abrechnung laden, Patientenfenster öffnen.
      await bis(`!!document.querySelector('dialog.einrichtung[open]')`, 'die Einrichtung erscheint')
      await js(`document.getElementById('einrichtung-verstanden').click()`)
      await js(`(() => { for (let i = 0; i < 3 && document.getElementById('einrichtung-weiter'); i++) document.getElementById('einrichtung-weiter').click(); document.getElementById('einrichtung-fertig').click() })()`)
      await bis(`!document.querySelector('dialog.einrichtung')`, 'die Einrichtung ist erledigt')
      // Ein CON-Paket über den Reiter „Dateiupload" hochladen; es wird gleich aktiv, die Prüfung zeigt es.
      const paket = path.join(vorlagen, 'paket-v1')
      const dateien = fs.readdirSync(paket).map((n) => ({ name: n, bytes: [...fs.readFileSync(path.join(paket, n))] }))
      await js(`[...document.querySelectorAll('.seitenleiste .reiter')].find((b) => b.textContent.trim() === 'Dateiupload').click()`)
      await js(`(() => { const feld = document.getElementById('con-dateien'); const dt = new DataTransfer(); for (const d of ${JSON.stringify(dateien)}) dt.items.add(new File([new Uint8Array(d.bytes)], d.name)); feld.files = dt.files; feld.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await js(`document.getElementById('paket-hochladen').click()`)
      await bis(`!!document.getElementById('upload-erfolg')`, 'das CON-Paket ist hochgeladen')
      await js(`[...document.querySelectorAll('.seitenleiste .reiter')].find((b) => b.textContent.trim() === 'Prüfung').click()`)
      await bis(`document.querySelectorAll('[data-geheim]').length > 1`, 'nach dem Laden stehen Namen und Nummern als „geheim" markiert im Fenster')
      await bis(`!!document.querySelector('.kaefer')`, 'der Käfer steht unten rechts')
      const ort = await js(`(() => { const r = document.querySelector('.kaefer').getBoundingClientRect(); return [Math.round(innerWidth - r.right), Math.round(innerHeight - r.bottom)] })()`)
      // Unten bleibt Platz für die Fußleiste (aktive Version, Ärzte) — der Käfer sitzt knapp darüber.
      pruefe(ort[0] < 40 && ort[1] < 100, `der Käfer sitzt in der Ecke unten rechts, über der Fußleiste (Abstand ${ort.join(' / ')} px)`)
      await js(`document.querySelector('.personknopf')?.click()`)
      await bis(`!!document.querySelector('dialog.patient[open]')`, 'das Patientenfenster ist offen')
      await foto('1-vorher.png')

      // Während der Aufnahme: abgedeckt. Die Klasse hängt nur für die Dauer der Aufnahme am Körper.
      await js(`window.__abgedeckt = []; new MutationObserver(() => { if (document.body.classList.contains('fuer-foto')) window.__abgedeckt.push([...document.querySelectorAll('[data-geheim]')].every((e) => getComputedStyle(e).color === 'rgba(0, 0, 0, 0)')) }).observe(document.body, { attributes: true })`)
      await js(`document.querySelector('.kaefer').click()`)
      await bis(`!!document.querySelector('dialog.meldung[open] canvas.malflaeche')`, 'das Meldefenster zeigt das Bildschirmfoto')
      pruefe((await js(`window.__abgedeckt.length > 0 && window.__abgedeckt.every(Boolean)`)) === true, 'während der Aufnahme sind alle Namen und Nummern abgedeckt')
      pruefe((await js(`document.body.classList.contains('fuer-foto')`)) === false, 'danach sind sie wieder lesbar')
      pruefe((await js(`document.querySelector('canvas.malflaeche').width`)) > 600, 'das Bild hat eine brauchbare Größe')

      await ziehe('0.15, 0.2', '0.4, 0.45')
      await js(`[...document.querySelectorAll('.werkzeug')].find((k) => k.textContent.includes('Schwärzen')).click()`)
      await ziehe('0.6, 0.1', '0.85, 0.2')
      pruefe((await js(`document.querySelectorAll('.werkzeuge .knopf:disabled').length`)) === 0, 'nach dem Zeichnen lässt sich rückgängig machen')

      // Ohne Beschreibung geht nichts hinaus.
      await js(`document.querySelector('dialog.meldung button[type=submit]').click()`)
      await warte(300)
      pruefe(angekommen.length === 0 && (await js(`!document.querySelector('dialog.meldung .fehler').hidden`)), 'ohne Beschreibung wird nicht gesendet, und das Fenster sagt warum')

      await js(`(() => { const t = document.getElementById('meldung-text'); t.value = 'Die 03230 wird nicht vorgeschlagen, obwohl das Gespräch 12 Minuten dauerte.'; t.dispatchEvent(new Event('input')) ; document.getElementById('meldung-kontakt').value = 'praxis@example.de' })()`)
      await foto('2-meldefenster.png')
      await js(`document.querySelector('dialog.meldung button[type=submit]').click()`)
      await bis(`!!document.querySelector('dialog.meldung .danke')`, 'nach dem Senden bedankt sich das Fenster mit der Nummer')
      await foto('3-danke.png')
      const erste = angekommen[0]?.koerper
      pruefe(erste?.art === 'fehler' && erste.text.startsWith('Die 03230'), 'Art und Text kommen an')
      pruefe(/^data:image\/jpeg;base64,\/9j\//.test(erste?.bild ?? ''), `das Bild kommt als JPEG an (${Math.round((erste?.bild?.length ?? 0) / 1024)} KB)`)
      pruefe(erste?.kontakt === 'praxis@example.de', 'die E-Mail für Rückfragen kommt an')
      pruefe(!!erste?.umgebung?.version && !!erste.umgebung.plattform && erste.umgebung.ansicht === 'Prüfung', `Version, Plattform und Reiter kommen mit (${JSON.stringify(erste?.umgebung)})`)
      pruefe(angekommen[0]?.ausweis === null, 'ohne Lizenz geht die Meldung ohne Ausweis')
      if (bilder && erste?.bild) fs.writeFileSync(path.join(bilder, '4-angekommen.jpg'), Buffer.from(erste.bild.split(',')[1], 'base64'))

      // Zweite Meldung: Wunsch, ohne Bild. Die E-Mail ist gemerkt.
      await js(`document.querySelector('dialog.meldung .danke button').click()`)
      await bis(`!document.querySelector('dialog.meldung')`, 'das Meldefenster geht zu')
      await js(`document.querySelector('.kaefer').click()`)
      await bis(`!!document.querySelector('dialog.meldung[open] canvas.malflaeche')`, 'der Käfer lässt sich wieder öffnen')
      pruefe((await js(`document.getElementById('meldung-kontakt').value`)) === 'praxis@example.de', 'die E-Mail für Rückfragen ist gemerkt')
      await js(`document.querySelectorAll('.artwahl')[1].click(); const s = document.querySelector('.bildteil input[type=checkbox]'); s.click()`)
      await js(`document.getElementById('meldung-text').value = 'Bitte eine Ansicht nach Quartal.'`)
      await js(`document.querySelector('dialog.meldung button[type=submit]').click()`)
      await bis(`!!document.querySelector('dialog.meldung .danke')`, 'der Wunsch ist gesendet')
      pruefe(angekommen[1]?.koerper?.art === 'wunsch' && angekommen[1].koerper.bild === null, 'ein Wunsch ohne Bild kommt ohne Bild an')
    } catch (e) {
      pruefe(false, `Ablauf: ${e.message}`)
    }
    console.log(fehler.length === 0 ? 'PROBE MELDUNG: in Ordnung' : `PROBE MELDUNG: GESCHEITERT — ${fehler.length} Punkte`)
    app.exit(fehler.length === 0 ? 0 : 1)
  })
})
