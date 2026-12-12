'use strict'

/**
 * Probe im echten Fenster — nur für Entwicklung und Bau: Willkommensmaske und Kundenkonto.
 *
 *   npx electron probe-konto.cjs        (unter Linux mit xvfb-run davor)
 *
 * Ein Nachbau des Dienstes kennt ein Konto mit Startpasswort. Geprüft wird:
 *   - beim Start liegt die Willkommensmaske über dem ganzen Fenster, dahinter nichts
 *   - falsches Passwort → Meldung; Startpasswort → eigenes Passwort festlegen
 *   - nach der Anmeldung gilt die Lizenz vom Dienst, der KV-Bezirk folgt ihr,
 *     kein Passwort liegt im Datenordner (nur ein Hash zum Entsperren)
 *   - Einstellungen: „Angemeldet als …“, Zeit bis zur Sperre
 *   - der Abgleich im Hintergrund bringt eine Verlängerung
 *   - „Jetzt sperren“ und Entsperren mit Passwort; Sperre nach Inaktivität
 *   - ohne Internet entsperrt der lokale Hash
 *   - neues Startpasswort vom Admin: beim Entsperren eigenes festlegen
 *   - sperrt der Dienst den Zugang, kommt die Anmeldung mit Grund
 *   - „Passwort vergessen“: Code anfordern, neues Passwort, angemeldet
 *   - Abmelden entfernt die Lizenz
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
const dienstStand = { passwort: START, mussAendern: true, bis: tag(10), gesperrt: false, aus: false, ausweise: new Set(), anfragen: [] }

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
    if (dienstStand.aus) return anfrage.socket.destroy()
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
    if (k.aktion === 'entsperren') {
      if (!dienstStand.ausweise.has(ausweis)) return sende(401, { fehler: 'Diese Anmeldung gilt nicht mehr.' })
      if (dienstStand.gesperrt) return sende(403, { fehler: 'Ihr Zugang zu Ziffernlotse ist beendet. Bitte wenden Sie sich an den Anbieter.' })
      if (k.passwort !== dienstStand.passwort) return sende(401, { fehler: 'Das Passwort stimmt nicht.', falsch: true })
      if (dienstStand.mussAendern) {
        if (!k.neu) return sende(409, { fehler: 'Bitte legen Sie jetzt Ihr eigenes Passwort fest.', mussAendern: true })
        dienstStand.passwort = k.neu
        dienstStand.mussAendern = false
      }
      return sende(200, { ok: true, schluessel: lizenz({ bis: dienstStand.bis }), email: EMAIL })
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
    const dialogText = () => js(`document.querySelector('dialog.willkommen')?.innerText ?? ''`)
    const fehlertext = () => js(`document.querySelector('dialog.willkommen .fehler')?.textContent ?? ''`)
    const offen = `!!document.querySelector('dialog.willkommen[open]')`
    const zu = `!document.querySelector('dialog.willkommen')`
    const entsperre = async (passwort) => {
      await tippe('#anmeldung-passwort', passwort)
      await klick('#anmeldung-los')
    }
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
      await bis(offen, 'beim ersten Start liegt die Willkommensmaske über dem Fenster')
      pruefe(!(await js(`!!document.querySelector('.seitenleiste, .seite, dialog.einrichtung')`)), 'dahinter ist nichts gezeichnet, auch nicht die Einrichtung')
      pruefe(await js(`document.body.classList.contains('verriegelt')`), 'alles außerhalb der Maske ist ausgeblendet')
      pruefe((await dialogText()).includes('Willkommen bei Ziffernlotse'), 'die Maske begrüßt')
      pruefe(!(await js(`!!document.getElementById('anmeldung-testen')`)), 'ohne Anmeldung geht es nicht weiter')
      pruefe((await dialogText()).includes('keine Patientendaten'), 'die Maske sagt, was ins Internet geht')
      await bild('willkommen-erster-start')

      await tippe('#anmeldung-email', EMAIL)
      await tippe('#anmeldung-passwort', 'falsch-falsch-falsch')
      await klick('#anmeldung-los')
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('stimmen nicht')`, 'ein falsches Passwort bringt die Meldung des Dienstes')
      pruefe((await js(`document.getElementById('anmeldung-email').value`)) === EMAIL, 'die E-Mail-Adresse bleibt stehen')

      await tippe('#anmeldung-passwort', START)
      await klick('#anmeldung-los')
      await bis(`!!document.getElementById('anmeldung-neu')`, 'mit dem Startpasswort geht es zum eigenen Passwort')
      await bild('eigenes-passwort')
      await tippe('#anmeldung-neu', EIGENES)
      await tippe('#anmeldung-neu2', EIGENES + 'x')
      await klick('#anmeldung-los')
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('stimmen nicht überein')`, 'zwei verschiedene neue Passwörter fallen auf, bevor etwas hinausgeht')
      await tippe('#anmeldung-neu2', EIGENES)
      await klick('#anmeldung-los')
      await bis(`${zu} && !!document.querySelector('dialog.einrichtung[open]')`, 'nach der Anmeldung geht es mit der Einrichtung weiter')
      pruefe((await js(`document.getElementById('einrichtung-region').value`)) === 'kvb', 'der KV-Bezirk folgt der Lizenz (Bayern)')
      pruefe(await js(`document.getElementById('einrichtung-region').disabled`), 'und lässt sich nicht umstellen')
      pruefe(dienstStand.passwort === EIGENES && !dienstStand.mussAendern, 'der Dienst hat das eigene Passwort bekommen')
      const kontoDatei = JSON.parse(datei('konto.json') || '{}')
      pruefe(kontoDatei.email === EMAIL && /^[A-Za-z0-9_-]{43}$/.test(kontoDatei.ausweis ?? ''), 'konto.json hält E-Mail und Ausweis des Rechners')
      pruefe(/^s1\$/.test(kontoDatei.kennung ?? ''), 'zum Entsperren ohne Internet liegt nur ein Hash bereit')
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
      pruefe(!(await js(`!!document.getElementById('lizenz-eingabe')`)), 'es gibt kein Feld für einen Schlüssel')
      pruefe((await js(`document.getElementById('sperre-minuten')?.value`)) === '5', 'automatisch abmelden nach 5 Minuten ist voreingestellt')
      await js(`document.getElementById('lizenz').scrollIntoView()`)
      await bild('einstellungen-angemeldet')

      // ── Abgleich im Hintergrund: Verlängerung im Admin ──
      dienstStand.bis = tag(400)
      await bis(`(document.getElementById('lizenz')?.innerText ?? '').includes('${tag(400).slice(8, 10)}.${tag(400).slice(5, 7)}.${tag(400).slice(0, 4)}')`, 'der Abgleich im Hintergrund holt die Verlängerung')
      pruefe(Date.now() - Date.parse(JSON.parse(datei('konto.json')).geprueft) < 60_000, 'der Zeitpunkt des Abgleichs ist vermerkt')

      // ── Jetzt sperren, entsperren ──
      await klick('#konto-sperren')
      await bis(`${offen} && document.getElementById('anmeldung-konto')?.textContent === '${EMAIL}'`, '„Jetzt sperren“ bringt die Maske — nur das Passwort fehlt')
      pruefe(!(await js(`!!document.getElementById('lizenz')`)), 'hinter der Maske ist die Seite weg')
      await bild('gesperrt')
      await entsperre('daneben-daneben-1')
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('Passwort stimmt nicht')`, 'ein falsches Passwort öffnet nicht')
      pruefe(!!JSON.parse(datei('konto.json')).ausweis, 'und meldet den Rechner nicht ab')
      await entsperre(EIGENES)
      await bis(`${zu} && !!document.getElementById('lizenz')`, 'mit dem Passwort geht es dort weiter, wo die Praxis war')
      pruefe(dienstStand.anfragen.some((a) => a.aktion === 'entsperren' && a.passwort === EIGENES), 'mit Internet entscheidet der Dienst')

      // ── Abmelden in der Seitenleiste ──
      await klick('#leiste-abmelden')
      await bis(`${offen} && document.getElementById('anmeldung-konto')?.textContent === '${EMAIL}'`, '„Abmelden“ in der Seitenleiste bringt die Willkommensmaske')
      pruefe(!!JSON.parse(datei('konto.json')).ausweis, 'der Rechner bleibt dabei angemeldet — das Passwort öffnet wieder')
      await entsperre(EIGENES)
      await bis(zu, 'mit dem Passwort ist das Programm wieder offen')

      // ── Inaktivität ──
      await js(`(() => { const s = document.getElementById('sperre-minuten'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await warte(300)
      pruefe(JSON.parse(datei('einstellungen.json')).sperreMinuten === 1, 'die Zeit bis zur Sperre steht in den Einstellungen')
      // Die Uhr des Fensters zwei Minuten vorstellen — so lange ohne Eingabe im Fenster.
      // Am Rechner wurde aber gerade noch gearbeitet (Maus außerhalb, Praxissoftware daneben): offen bleiben.
      const { powerMonitor } = require('electron')
      const echterLeerlauf = powerMonitor.getSystemIdleTime.bind(powerMonitor)
      let leerlauf = 3
      powerMonitor.getSystemIdleTime = () => leerlauf
      await js(`(() => { const echt = Date.now.bind(Date); Date.now = () => echt() + 120000 })()`)
      await warte(12000)
      pruefe(await js(zu), 'solange am Rechner Maus oder Tastatur benutzt wird, sperrt das Programm nicht')
      // Eine Mausbewegung im Fenster startet die Zeit ebenfalls neu.
      await js(`window.dispatchEvent(new MouseEvent('mousemove'))`)
      leerlauf = 120
      await warte(6000)
      pruefe(await js(zu), 'eine Mausbewegung im Fenster startet die Zeit neu')
      // Jetzt auch am Rechner zwei Minuten nichts: sperren.
      await js(`(() => { const echt = Date.now.bind(Date); Date.now = () => echt() + 240000 })()`)
      await bis(offen, 'nach der eingestellten Zeit ohne Eingabe sperrt das Programm', 12000)
      powerMonitor.getSystemIdleTime = echterLeerlauf
      pruefe((await dialogText()).includes('Nach einer Minute ohne Eingabe gesperrt'), 'die Maske sagt, warum')
      await bild('gesperrt-pause')

      // ── Ohne Internet ──
      dienstStand.aus = true
      await entsperre('daneben-daneben-1')
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('Passwort stimmt nicht')`, 'ohne Internet prüft der lokale Hash — ein falsches Passwort öffnet nicht', 25000)
      await entsperre(EIGENES)
      await bis(zu, 'ohne Internet öffnet das richtige Passwort', 25000)
      dienstStand.aus = false

      // ── Neues Startpasswort vom Admin ──
      dienstStand.passwort = 'Neues-Start-Passwort-44'
      dienstStand.mussAendern = true
      await klick('#konto-sperren')
      await bis(offen, 'wieder gesperrt')
      await entsperre(EIGENES)
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('Passwort stimmt nicht')`, 'nach einem neuen Startpasswort gilt das alte nicht mehr')
      await entsperre('Neues-Start-Passwort-44')
      await bis(`!!document.getElementById('anmeldung-neu')`, 'mit dem neuen Startpasswort geht es zum eigenen Passwort')
      await tippe('#anmeldung-neu', EIGENES)
      await tippe('#anmeldung-neu2', EIGENES)
      await klick('#anmeldung-los')
      await bis(zu, 'danach ist das Programm offen')
      pruefe(dienstStand.passwort === EIGENES && !dienstStand.mussAendern, 'der Dienst hat das eigene Passwort')

      // ── Zugang beendet (Admin sperrt) ──
      dienstStand.gesperrt = true
      await bis(offen, 'sperrt der Anbieter den Zugang, erscheint beim nächsten Abgleich die Anmeldung', 10000)
      pruefe((await dialogText()).includes('Zugang zu Ziffernlotse ist beendet'), 'mit dem Grund vom Dienst')
      pruefe(!!(await js(`document.getElementById('anmeldung-email')`)), 'die Anmeldung fragt wieder nach E-Mail und Passwort')
      pruefe(!JSON.parse(datei('lizenz.json') || '{}').schluessel, 'der Schlüssel ist entfernt')
      const nachEnde = JSON.parse(datei('konto.json') || '{}')
      pruefe(!nachEnde.ausweis && !nachEnde.kennung, 'Ausweis und Hash sind vergessen')
      await bild('zugang-beendet')
      dienstStand.gesperrt = false

      // ── Passwort vergessen ──
      await klick('#anmeldung-vergessen')
      await bis(`(document.querySelector('dialog.willkommen h2')?.textContent ?? '') === 'Passwort vergessen'`, '„Passwort vergessen?“ öffnet die Anfrage für einen Code')
      pruefe((await js(`document.getElementById('anmeldung-email').value`)) === EMAIL, 'die bekannte E-Mail-Adresse ist eingetragen')
      await klick('#anmeldung-los')
      await bis(`!!document.getElementById('anmeldung-code')`, 'nach dem Anfordern lässt sich der Code eintragen')
      await bild('code')
      await tippe('#anmeldung-code', 'falsch')
      await tippe('#anmeldung-neu', VERGESSEN)
      await tippe('#anmeldung-neu2', VERGESSEN)
      await klick('#anmeldung-los')
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('Code stimmt nicht')`, 'ein falscher Code bringt die Meldung')
      await tippe('#anmeldung-code', CODE)
      await klick('#anmeldung-los')
      await bis(zu, 'mit dem richtigen Code ist die Praxis wieder angemeldet')
      pruefe(dienstStand.passwort === VERGESSEN, 'das neue Passwort ist beim Dienst')
      await bis(`(document.getElementById('lizenz')?.innerText ?? '').includes('Angemeldet als')`, 'die Einstellungen zeigen wieder die Anmeldung')

      // ── Abmelden ──
      await klick('#konto-abmelden')
      await klick('#konto-abmelden-ja')
      await bis(`${offen} && !!document.getElementById('anmeldung-email')`, 'nach dem Abmelden kommt die Anmeldung')
      pruefe(!JSON.parse(datei('lizenz.json') || '{}').schluessel, 'die Lizenz ist vom Rechner entfernt')
      pruefe(dienstStand.anfragen.at(-1)?.aktion === 'abmelden' && !!dienstStand.anfragen.at(-1)?.ausweis && !dienstStand.ausweise.has(dienstStand.anfragen.at(-1).ausweis), 'der Dienst vergisst den Ausweis')
    } catch (f) {
      pruefe(false, `Ausnahme: ${f instanceof Error ? f.message : f}`)
    }
    console.log(fehler.length === 0 ? 'PROBE KONTO: in Ordnung' : `PROBE KONTO: ${fehler.length} Fehler`)
    dienst.close()
    app.exit(fehler.length === 0 ? 0 : 1)
  })
})
