'use strict'

/**
 * Probe im echten Fenster — nur für Entwicklung und Bau: Anmeldung mit dem Kundenkonto.
 *
 *   npx electron probe-konto.cjs        (unter Linux mit xvfb-run davor)
 *
 * Ein Nachbau des Dienstes kennt ein Konto mit Startpasswort. Geprüft wird:
 *   - beim ersten Start erscheint die Anmeldung vor der Einrichtung
 *   - falsches Passwort → Meldung; Startpasswort → eigenes Passwort festlegen
 *   - nach der Anmeldung gilt die Lizenz vom Dienst, der KV-Bezirk folgt ihr,
 *     das Passwort liegt nirgends im Datenordner
 *   - Einstellungen zeigen „Angemeldet als …“
 *   - die Hintergrundprüfung bringt eine Verlängerung — und beendet den
 *     Zugang, wenn der Dienst ihn sperrt (Anmeldung erscheint mit Grund)
 *   - „Passwort vergessen“: Code anfordern, neues Passwort, angemeldet
 *   - Abmelden entfernt die Lizenz
 *   - „Ohne Anmeldung testen“ führt zur Einrichtung
 * Mit ZL_PROBE_BILDER=<Ordner> entstehen Bildschirmfotos.
 */

const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'zl-konto-'))
app.setPath('userData', ordner)
const paar = crypto.generateKeyPairSync('ed25519')
process.env.ZL_PROBE_OEFFENTLICH = paar.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')
process.env.ZL_PROBE_PRUEFTAKT = '1500'
const tag = (verschiebung) => new Date(Date.now() + verschiebung * 86_400_000).toISOString().slice(0, 10)
function lizenz(angaben) {
  const daten = Buffer.from(JSON.stringify({ nr: 'ZL-KONTO-1', kunde: 'Praxis Konto', bis: tag(10), merkmale: [], regionen: ['kvb'], ausgestellt: tag(0), ...angaben }), 'utf8')
  return `ZL1-${daten.toString('base64url')}.${crypto.sign(null, daten, paar.privateKey).toString('base64url')}`
}

const EMAIL = 'praxis@beispiel.de'
const START = 'Start-Passwort-11'
const EIGENES = 'Eigenes-Passwort-22'
const VERGESSEN = 'Neues-Passwort-333'
const CODE = 'ABCD-EFGH'
// Was der Nachbau gerade weiß.
const dienstStand = { passwort: START, mussAendern: true, bis: tag(10), gesperrt: false, ausweise: new Set(), anfragen: [] }

const dienst = http.createServer((anfrage, antwort) => {
  antwort.setHeader('Content-Type', 'application/json')
  if (anfrage.url === '/api/programm/version') return antwort.end(JSON.stringify({ version: null, dateien: {}, ebm: null }))
  if (anfrage.url !== '/api/programm/konto' || anfrage.method !== 'POST') {
    antwort.statusCode = 404
    return antwort.end('{}')
  }
  let koerper = ''
  anfrage.on('data', (stueck) => (koerper += stueck))
  anfrage.on('end', () => {
    const k = JSON.parse(koerper)
    const ausweis = /^Bearer (\S+)$/.exec(anfrage.headers.authorization ?? '')?.[1] ?? null
    dienstStand.anfragen.push({ ...k, ausweis })
    const sende = (status, daten) => {
      antwort.statusCode = status
      antwort.end(JSON.stringify(daten))
    }
    const oeffne = () => {
      const token = crypto.randomBytes(32).toString('base64url')
      dienstStand.ausweise.add(token)
      sende(200, { ok: true, token, schluessel: lizenz({ bis: dienstStand.bis }), email: EMAIL })
    }
    if (k.aktion === 'anmelden') {
      if (k.email !== EMAIL || k.passwort !== dienstStand.passwort) return sende(401, { fehler: 'E-Mail-Adresse oder Passwort stimmen nicht.' })
      if (dienstStand.mussAendern) {
        if (!k.neu) return sende(409, { fehler: 'Bitte legen Sie jetzt Ihr eigenes Passwort fest.', mussAendern: true })
        dienstStand.passwort = k.neu
        dienstStand.mussAendern = false
      }
      return oeffne()
    }
    if (k.aktion === 'pruefen') {
      if (!dienstStand.ausweise.has(ausweis)) return sende(401, { fehler: 'Diese Anmeldung gilt nicht mehr.' })
      if (dienstStand.gesperrt) return sende(403, { fehler: 'Ihr Zugang zu Ziffernlotse ist beendet. Bitte wenden Sie sich an den Anbieter.' })
      return sende(200, { ok: true, schluessel: lizenz({ bis: dienstStand.bis }), email: EMAIL })
    }
    if (k.aktion === 'code') return sende(200, { ok: true })
    if (k.aktion === 'zuruecksetzen') {
      if (k.code !== CODE) return sende(401, { fehler: 'Der Code stimmt nicht oder ist abgelaufen.' })
      dienstStand.passwort = k.neu
      return oeffne()
    }
    if (k.aktion === 'abmelden') {
      dienstStand.ausweise.delete(ausweis)
      return sende(200, { ok: true })
    }
    sende(400, { fehler: 'Unbekannt' })
  })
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
    await warte(1500)
    const fenster = BrowserWindow.getAllWindows()[0]
    const js = (code) => fenster.webContents.executeJavaScript(code)
    const bis = async (code, was, hoechstens = 8000) => {
      for (let t = 0; t < hoechstens; t += 100) {
        if (await js(code).catch(() => false)) return pruefe(true, was)
        await warte(100)
      }
      pruefe(false, was)
    }
    const klick = (auswahl) => js(`document.querySelector(${JSON.stringify(auswahl)}).click()`)
    const tippe = (auswahl, text) => js(`(() => { const f = document.querySelector(${JSON.stringify(auswahl)}); f.value = ${JSON.stringify(text)}; f.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    const dialogText = () => js(`document.querySelector('dialog.anmeldung')?.innerText ?? ''`)
    const datei = (name) => {
      try {
        return fs.readFileSync(path.join(ordner, name), 'utf8')
      } catch {
        return ''
      }
    }
    const allesImOrdner = () => fs.readdirSync(ordner).filter((n) => fs.statSync(path.join(ordner, n)).isFile()).map((n) => datei(n)).join('\n')
    let nummer = 0
    const bild = async (name) => {
      if (!process.env.ZL_PROBE_BILDER) return
      await warte(300)
      fs.mkdirSync(process.env.ZL_PROBE_BILDER, { recursive: true })
      fs.writeFileSync(path.join(process.env.ZL_PROBE_BILDER, `${String(++nummer).padStart(2, '0')}-${name}.png`), (await fenster.webContents.capturePage()).toPNG())
    }

    try {
      // ── Erster Start ──
      await bis(`!!document.querySelector('dialog.anmeldung[open]')`, 'beim ersten Start erscheint die Anmeldung')
      pruefe(!(await js(`!!document.querySelector('dialog.einrichtung')`)), 'die Einrichtung wartet, bis die Anmeldung erledigt ist')
      pruefe((await dialogText()).includes('Ohne Anmeldung testen (noch 30 Tage)'), 'im Testzeitraum lässt sich die Anmeldung überspringen')
      pruefe((await dialogText()).includes('keine Patientendaten'), 'die Anmeldung sagt, was ins Internet geht')
      await bild('anmeldung')

      await tippe('#anmeldung-email', EMAIL)
      await tippe('#anmeldung-passwort', 'falsch-falsch-falsch')
      await klick('#anmeldung-los')
      await bis(`(document.querySelector('dialog.anmeldung .fehler')?.textContent ?? '').includes('stimmen nicht')`, 'ein falsches Passwort bringt die Meldung des Dienstes')
      pruefe((await js(`document.getElementById('anmeldung-email').value`)) === EMAIL, 'die E-Mail-Adresse bleibt stehen')

      await tippe('#anmeldung-passwort', START)
      await klick('#anmeldung-los')
      await bis(`!!document.getElementById('anmeldung-neu')`, 'mit dem Startpasswort geht es zum eigenen Passwort')
      await bild('eigenes-passwort')
      await tippe('#anmeldung-neu', EIGENES)
      await tippe('#anmeldung-neu2', EIGENES + 'x')
      await klick('#anmeldung-los')
      await bis(`(document.querySelector('dialog.anmeldung .fehler')?.textContent ?? '').includes('stimmen nicht überein')`, 'zwei verschiedene neue Passwörter fallen auf, bevor etwas hinausgeht')
      await tippe('#anmeldung-neu2', EIGENES)
      await klick('#anmeldung-los')
      await bis(`!document.querySelector('dialog.anmeldung') && !!document.querySelector('dialog.einrichtung[open]')`, 'nach der Anmeldung geht es mit der Einrichtung weiter')
      pruefe((await js(`document.getElementById('einrichtung-region').value`)) === 'kvb', 'der KV-Bezirk folgt der Lizenz (Bayern)')
      pruefe(dienstStand.passwort === EIGENES && !dienstStand.mussAendern, 'der Dienst hat das eigene Passwort bekommen')
      const kontoDatei = JSON.parse(datei('konto.json') || '{}')
      pruefe(kontoDatei.email === EMAIL && /^[A-Za-z0-9_-]{43}$/.test(kontoDatei.ausweis ?? ''), 'konto.json hält E-Mail und Ausweis des Rechners')
      pruefe(![START, EIGENES].some((p) => allesImOrdner().includes(p)), 'kein Passwort liegt im Datenordner')
      pruefe(JSON.parse(datei('lizenz.json') || '{}').schluessel?.startsWith('ZL1-'), 'der Schlüssel vom Dienst ist verwahrt')
      pruefe(dienstStand.anfragen.every((a) => Object.keys(a).every((s) => ['aktion', 'email', 'passwort', 'neu', 'code', 'region', 'geraet', 'ausweis'].includes(s))), 'an den Dienst geht nur, was zur Anmeldung gehört')

      await js(`document.getElementById('einrichtung-verstanden').click()`)
      await js(`(() => { for (let i = 0; i < 3 && document.getElementById('einrichtung-weiter'); i++) document.getElementById('einrichtung-weiter').click(); document.getElementById('einrichtung-fertig').click() })()`)
      await bis(`!document.querySelector('dialog.einrichtung')`, 'die Einrichtung ist erledigt')
      pruefe((await js(`document.querySelector('.lizenzzeile')?.textContent ?? ''`)).includes('Lizenz'), 'die Seitenleiste zeigt die Lizenz')

      // ── Einstellungen ──
      await js(`document.querySelector('.lizenzzeile').click()`)
      await bis(`(document.getElementById('lizenz')?.innerText ?? '').includes('Angemeldet als ${EMAIL}')`, 'die Einstellungen zeigen „Angemeldet als …“')
      pruefe(!(await js(`!!document.getElementById('lizenz-eingabe')`)), 'mit Kundenkonto gibt es kein Feld für einen Schlüssel')
      await js(`document.getElementById('lizenz').scrollIntoView()`)
      await bild('einstellungen-angemeldet')

      // ── Hintergrundprüfung: Verlängerung ──
      dienstStand.bis = tag(400)
      const alt = JSON.parse(datei('konto.json'))
      fs.writeFileSync(path.join(ordner, 'konto.json'), JSON.stringify({ ...alt, geprueft: new Date(Date.now() - 31 * 86_400_000).toISOString() }))
      await bis(`(document.getElementById('lizenz')?.innerText ?? '').includes('${tag(400).slice(8, 10)}.${tag(400).slice(5, 7)}.${tag(400).slice(0, 4)}')`, 'nach 30 Tagen holt die Hintergrundprüfung die Verlängerung')
      const jetzt = JSON.parse(datei('konto.json'))
      pruefe(Date.now() - Date.parse(jetzt.geprueft) < 60_000, 'der Zeitpunkt der Prüfung ist vermerkt')
      const anfragenVorher = dienstStand.anfragen.length
      await warte(3500)
      pruefe(dienstStand.anfragen.length === anfragenVorher, 'danach fragt das Programm nicht ständig nach')

      // ── Hintergrundprüfung: Zugang beendet ──
      dienstStand.gesperrt = true
      fs.writeFileSync(path.join(ordner, 'konto.json'), JSON.stringify({ ...jetzt, geprueft: new Date(Date.now() - 31 * 86_400_000).toISOString() }))
      await bis(`!!document.querySelector('dialog.anmeldung[open]')`, 'sperrt der Dienst den Zugang, erscheint die Anmeldung')
      pruefe((await dialogText()).includes('Zugang zu Ziffernlotse ist beendet'), 'mit dem Grund vom Dienst')
      pruefe(!JSON.parse(datei('lizenz.json') || '{}').schluessel, 'der Schlüssel ist entfernt')
      pruefe(!JSON.parse(datei('konto.json') || '{}').ausweis, 'der Ausweis ist vergessen')
      await bild('zugang-beendet')
      dienstStand.gesperrt = false

      // ── Passwort vergessen ──
      await klick('#anmeldung-vergessen')
      await bis(`(document.querySelector('dialog.anmeldung h2')?.textContent ?? '') === 'Passwort vergessen'`, '„Passwort vergessen?“ öffnet die Anfrage für einen Code')
      pruefe((await js(`document.getElementById('anmeldung-email').value`)) === EMAIL, 'die bekannte E-Mail-Adresse ist eingetragen')
      await klick('#anmeldung-los')
      await bis(`!!document.getElementById('anmeldung-code')`, 'nach dem Anfordern lässt sich der Code eintragen')
      await bild('code')
      await tippe('#anmeldung-code', 'falsch')
      await tippe('#anmeldung-neu', VERGESSEN)
      await tippe('#anmeldung-neu2', VERGESSEN)
      await klick('#anmeldung-los')
      await bis(`(document.querySelector('dialog.anmeldung .fehler')?.textContent ?? '').includes('Code stimmt nicht')`, 'ein falscher Code bringt die Meldung')
      await tippe('#anmeldung-code', CODE)
      await klick('#anmeldung-los')
      await bis(`!document.querySelector('dialog.anmeldung')`, 'mit dem richtigen Code ist die Praxis wieder angemeldet')
      pruefe(dienstStand.passwort === VERGESSEN, 'das neue Passwort ist beim Dienst')
      await bis(`(document.getElementById('lizenz')?.innerText ?? '').includes('Angemeldet als')`, 'die Einstellungen zeigen wieder die Anmeldung')

      // ── Abmelden ──
      await klick('#konto-abmelden')
      await klick('#konto-abmelden-ja')
      await bis(`(document.getElementById('lizenz')?.innerText ?? '').includes('Mit Kundenkonto anmelden')`, 'nach dem Abmelden bietet die Karte die Anmeldung an')
      pruefe(!JSON.parse(datei('lizenz.json') || '{}').schluessel, 'die Lizenz ist vom Rechner entfernt')
      pruefe(dienstStand.anfragen.at(-1)?.aktion === 'abmelden' && !!dienstStand.anfragen.at(-1)?.ausweis && !dienstStand.ausweise.has(dienstStand.anfragen.at(-1).ausweis), 'der Dienst vergisst den Ausweis')
      pruefe(!!(await js(`document.getElementById('lizenz-eingabe')`)), 'der bisherige Weg mit Lizenzschlüssel steht wieder offen')

      // ── Von Hand öffnen und abbrechen ──
      await klick('#konto-anmelden')
      await bis(`!!document.querySelector('dialog.anmeldung[open]')`, '„Mit Kundenkonto anmelden“ öffnet die Anmeldung')
      await klick('#anmeldung-testen')
      await bis(`!document.querySelector('dialog.anmeldung')`, '„Abbrechen“ schließt sie wieder')
    } catch (f) {
      pruefe(false, `Ausnahme: ${f instanceof Error ? f.message : f}`)
    }
    console.log(fehler.length === 0 ? 'PROBE KONTO: in Ordnung' : `PROBE KONTO: ${fehler.length} Fehler`)
    dienst.close()
    app.exit(fehler.length === 0 ? 0 : 1)
  })
})
