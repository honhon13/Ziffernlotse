'use strict'

/**
 * Probe der Selbstaktualisierung im echten Fenster — nur für Entwicklung und Bau.
 *
 *   npx electron probe.cjs        (unter Linux mit xvfb-run davor)
 *
 * Startet einen Nachbau der Webanwendung, lädt das Programm dagegen, klickt
 * auf „Update installieren" und schreibt mit, was die Leiste zeigt. Geprüft
 * wird genau der Weg, der in der Praxis nicht ging: Klick → Meldung im
 * Fenster → Download mit Prüfsumme → „wird installiert".
 *
 * Installiert wird dabei nichts: Die geladene „Datei" besteht aus Zufallsbytes.
 * Mit ZL_PROBE_FEHLER=1 stimmt die Prüfsumme absichtlich nicht.
 */

const crypto = require('node:crypto')
const http = require('node:http')
const { app, BrowserWindow } = require('electron')

// Um die Anmeldung geht es hier nicht: ohne Kundenkonto, wie ein Bau ohne Dienst (`probe-konto.cjs` prüft sie).
process.env.ZL_PROBE_OHNE_KONTO = '1'

const daten = crypto.randomBytes(4_000_000)
const sha256 = process.env.ZL_PROBE_FEHLER ? 'a'.repeat(64) : crypto.createHash('sha256').update(daten).digest('hex')
const plattform = process.platform === 'darwin' ? 'mac' : 'windows'

const dienst = http.createServer((anfrage, antwort) => {
  if (anfrage.url === '/api/programm/version') {
    antwort.setHeader('Content-Type', 'application/json')
    antwort.end(JSON.stringify({ version: '999.0.0', veroeffentlichtAm: new Date().toISOString(), dateien: { [plattform]: { bytes: daten.length, sha256 } } }))
  } else if (anfrage.url === `/api/programm/laden/${plattform}`) {
    // In Stücken, damit der Fortschritt sichtbar wird.
    let ort = 0
    const sende = () => {
      if (ort >= daten.length) return antwort.end()
      antwort.write(daten.subarray(ort, (ort += 400_000)))
      setTimeout(sende, 60)
    }
    sende()
  } else {
    antwort.statusCode = 404
    antwort.end()
  }
})

dienst.listen(0, '127.0.0.1', () => {
  process.env.ZL_DIENST_PROBE = `http://127.0.0.1:${dienst.address().port}`
  // macOS würde am Ort des Entwicklungslaufs scheitern — für die Probe zählt der Weg bis dahin.
  require('./main.cjs')

  const gesehen = []
  const lies = async () => {
    const fenster = BrowserWindow.getAllWindows()[0]
    if (!fenster || fenster.isDestroyed()) return null
    return fenster.webContents.executeJavaScript(`document.querySelector('.aktualisierung:not(.umzug)')?.innerText.split('\\n').slice(0, 2).join(' — ') ?? ''`).catch(() => null)
  }
  const merke = (text) => {
    const kurz = (text ?? '').replace(/\d+ %/, 'N %')
    if (kurz && gesehen.at(-1) !== kurz) {
      gesehen.push(kurz)
      console.log(`LEISTE: ${text}`)
    }
  }

  let geklickt = false
  const takt = setInterval(async () => {
    const text = await lies()
    merke(text)
    if (!geklickt && text?.startsWith('Update verfügbar')) {
      geklickt = true
      const fenster = BrowserWindow.getAllWindows()[0]
      await fenster.webContents.executeJavaScript(`document.querySelector('.aktualisierung a.haupt').click()`)
      console.log('KLICK: Update installieren')
    }
  }, 80)

  const ende = (code) => {
    clearInterval(takt)
    const erwartet = process.env.ZL_PROBE_FEHLER ? ['Update verfügbar', 'wird geladen', 'ließ sich nicht installieren'] : ['Update verfügbar', 'wird geladen', 'wird installiert']
    // Die geladene „Datei" sind Zufallsbytes: Das Entpacken (macOS) oder Starten (Windows)
    // MUSS danach scheitern. Auch das ist bestanden — solange der Download selbst durchlief,
    // die Meldung also nicht von Prüfsumme, Größe oder Download handelt.
    const amEnde = gesehen.find((g) => g.includes('ließ sich nicht installieren')) ?? ''
    const nachDemLaden = !process.env.ZL_PROBE_FEHLER && amEnde !== '' && !/Prüfsumme|unvollständig|größer als|Download|abgelehnt/.test(amEnde)
    const fehlt = erwartet.filter((e) => !gesehen.some((g) => g.includes(e))).filter((e) => !(nachDemLaden && e === 'wird installiert'))
    console.log(fehlt.length === 0 ? 'PROBE: in Ordnung' : `PROBE: GESCHEITERT — nicht gesehen: ${fehlt.join(', ')}`)
    process.exitCode = fehlt.length === 0 ? code : 1
  }
  // Das Programm beendet sich nach „wird installiert" selbst; sonst nach zwölf Sekunden von hier.
  app.on('will-quit', () => ende(0))
  setTimeout(() => {
    ende(0)
    app.exit(process.exitCode ?? 0)
  }, 12_000)
})
