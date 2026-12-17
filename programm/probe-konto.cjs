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
 *   - „Sperren“ in der Seitenleiste und Entsperren mit Passwort; Sperre nach Inaktivität
 *   - ohne Internet entsperrt der lokale Hash
 *   - neues Startpasswort vom Admin: beim Entsperren eigenes festlegen
 *   - sperrt der Dienst den Zugang, kommt die Anmeldung mit Grund
 *   - „Passwort vergessen“: Code anfordern, neues Passwort, angemeldet
 *   - Abmelden entfernt die Lizenz
 *   - eine zweite Praxis meldet sich am selben Rechner an: eigener Datenordner,
 *     nichts von der ersten zu sehen; zurück zur ersten sind deren Daten wieder da
 *   - ohne Internet öffnet ein bekanntes Konto mit seinem Passwort
 *   - „Daten dieses Kontos löschen“ entfernt nur dessen Ordner
 *   - CON-Versionen und Zifferneingabe liegen verschlüsselt im Ordner des Kontos
 *     (Schlüssel je Konto); nach „Passwort vergessen“ bleiben sie lesbar
 * Mit ZL_PROBE_PHASE=alt: Ein Bestand von früher (alles direkt im Datenordner)
 * zieht beim Start in den Ordner des angemeldeten Kontos um.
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
// Eine zweite Praxis am selben Rechner — mit eigenem Passwort, eigener Lizenz (Westfalen-Lippe) und eigenen Ausweisen.
const ZWEITE = { email: 'zweite@beispiel.de', passwort: 'Zweite-Praxis-Passwort-55', ausweise: new Set() }
const zweiteLizenz = () => lizenz({ nr: 'ZL-KONTO-2', kunde: 'Praxis Zwei', regionen: ['kvwl'], bis: tag(200) })
const ALT = process.env.ZL_PROBE_PHASE === 'alt'
// Die Wiederherstellungshilfe der ersten Praxis — der Dienst schickt sie nach geprüftem Passwort oder Code mit.
const HILFE = 'H'.repeat(43)
if (ALT) {
  // So sah der Datenordner vor diesem Release aus: angemeldet, mit Einstellungen und Zifferneingabe.
  dienstStand.passwort = EIGENES
  dienstStand.mussAendern = false
  dienstStand.ausweise.add('A'.repeat(43))
  fs.writeFileSync(path.join(ordner, 'konto.json'), JSON.stringify({ email: EMAIL, ausweis: 'A'.repeat(43), geprueft: null, hinweis: null, kennung: null }))
  fs.writeFileSync(path.join(ordner, 'einstellungen.json'), JSON.stringify({ eingerichtet: true, sperreMinuten: 10, profil: { region: 'kvb' } }))
  fs.writeFileSync(path.join(ordner, 'zifferneingabe.json'), JSON.stringify({ merkmal: 'von-frueher' }))
  fs.mkdirSync(path.join(ordner, 'pakete'))
  fs.writeFileSync(path.join(ordner, 'pakete', 'bestand.json'), JSON.stringify({ pakete: [], erledigt: {} }))
  // Eine CON-Datei, wie sie bisher dalag: Marke „A0“ + Inhalt im Klartext.
  fs.mkdirSync(path.join(ordner, 'pakete', 'dateien'))
  fs.writeFileSync(path.join(ordner, 'pakete', 'dateien', 'abc123.dat'), Buffer.concat([Buffer.from('A0'), Buffer.from('con-inhalt-von-frueher')]))
  fs.mkdirSync(path.join(ordner, 'ki-modell'))
  fs.writeFileSync(path.join(ordner, 'ki-modell', 'modell.teil'), 'x')
}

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
      sende(200, { ok: true, token, schluessel: lizenz({ bis: dienstStand.bis }), email: EMAIL, kunde: 1, hilfe: HILFE })
    }
    // ── Die zweite Praxis ──
    if (k.aktion === 'anmelden' && k.email === ZWEITE.email) {
      if (k.passwort !== ZWEITE.passwort) return sende(401, { fehler: 'E-Mail-Adresse oder Passwort stimmen nicht.' })
      const token = crypto.randomBytes(32).toString('base64url')
      ZWEITE.ausweise.add(token)
      return sende(200, { ok: true, token, schluessel: zweiteLizenz(), email: ZWEITE.email, kunde: 2, hilfe: 'Z'.repeat(43) })
    }
    if (ZWEITE.ausweise.has(ausweis)) {
      if (k.aktion === 'abmelden') {
        ZWEITE.ausweise.delete(ausweis)
        return sende(200, { ok: true })
      }
      if (k.aktion === 'entsperren' && k.passwort !== ZWEITE.passwort) return sende(401, { fehler: 'Das Passwort stimmt nicht.', falsch: true })
      return sende(200, { ok: true, schluessel: zweiteLizenz(), email: ZWEITE.email, kunde: 2, ...(k.aktion === 'entsperren' ? { hilfe: 'Z'.repeat(43) } : {}) })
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
      return sende(200, { ok: true, schluessel: lizenz({ bis: dienstStand.bis }), email: EMAIL, kunde: 1, hilfe: HILFE })
    }
    if (k.aktion === 'pruefen' && dienstStand.haltePruefen && !dienstStand.gehalten) {
      // Ein Abgleich, der unterwegs hängt: Er wird erst beantwortet, wenn die Probe ihn loslässt.
      dienstStand.gehalten = () => {
        dienstStand.gehalten = null
        dienstStand.haltePruefen = false
        if (!dienstStand.ausweise.has(ausweis)) return sende(401, { fehler: 'Diese Anmeldung gilt nicht mehr.' })
        sende(200, { ok: true, schluessel: lizenz({ bis: dienstStand.bis }), email: EMAIL })
      }
      return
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

// Ohne Internet: Der Nachbau nimmt keine Verbindung mehr an (wie ein Rechner ohne Netz) —
// offene Verbindungen werden getrennt, neue abgewiesen. Danach wieder auf derselben Adresse.
let port = 0
const dienstAus = () => {
  dienstStand.aus = true
  dienst.close()
  dienst.closeAllConnections()
}
const dienstAn = () =>
  new Promise((fertig) => {
    dienstStand.aus = false
    dienst.listen(port, '127.0.0.1', fertig)
  })

const fehler = []
const pruefe = (bedingung, was) => {
  console.log(`${bedingung ? 'gut ' : 'FEHLT'}: ${was}`)
  if (!bedingung) fehler.push(was)
}
const warte = (ms) => new Promise((fertig) => setTimeout(fertig, ms))

dienst.listen(0, '127.0.0.1', () => {
  port = dienst.address().port
  process.env.ZL_DIENST_PROBE = `http://127.0.0.1:${port}`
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
      // Was stattdessen im Fenster steht — damit ein Fehler im Bau (Windows) sich erklären lässt.
      const maske = await js(`(document.querySelector('dialog.willkommen')?.innerText ?? '(keine Maske)').replace(/\\s+/g, ' ').slice(0, 300)`).catch((f) => `(Fenster nicht lesbar: ${f?.message ?? f})`)
      console.log(`FEHLT  ↳ stattdessen im Fenster: ${maske}`)
    }
    // Nach einem Kontowechsel lädt das Fenster kurz darauf neu (`dienste.cjs`, gewechselt) — unter Windows
    // spürbar später. Ein Klick davor geht verloren, einer mittendrin scheitert ("Script failed to execute").
    // Darum zählt die Probe das Laden mit und wartet nach jedem Wechsel, bis das Neuladen wirklich vorbei ist.
    let geladen = 0
    fenster.webContents.on('did-finish-load', () => { geladen++ })
    /** `vorher`: `geladen` vor dem Klick auf „Anmelden“. `bereit`: was danach wieder im Fenster stehen muss. */
    const nachWechsel = async (vorher, bereit) => {
      for (let t = 0; t < 15000 && geladen === vorher; t += 100) await warte(100)
      if (geladen === vorher) console.log('HINWEIS: nach dem Kontowechsel hat das Fenster nicht neu geladen')
      for (let t = 0; t < 15000; t += 100) {
        if (!fenster.webContents.isLoading() && (await js(bereit).catch(() => false))) return
        await warte(100)
      }
    }
    const klick = (auswahl) => js(`document.querySelector(${JSON.stringify(auswahl)}).click()`)
    const tippe = (auswahl, text) => js(`(() => { const f = document.querySelector(${JSON.stringify(auswahl)}); f.value = ${JSON.stringify(text)}; f.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    const dialogText = () => js(`document.querySelector('dialog.willkommen')?.innerText ?? ''`)
    const fehlertext = () => js(`document.querySelector('dialog.willkommen .fehler')?.textContent ?? ''`)
    const offen = `!!document.querySelector('dialog.willkommen[open]')`
    const zu = `!document.querySelector('dialog.willkommen')`
    const entsperre = async (passwort) => {
      await tippe('#anmeldung-passwort', passwort)
      // Passwort anzeigen und wieder verbergen; Hinweis auf die Feststelltaste.
      pruefe((await js(`document.getElementById('anmeldung-passwort').type`)) === 'password', 'das Passwort ist zunächst verdeckt')
      await js(`document.getElementById('anmeldung-passwort-zeigen').click()`)
      pruefe((await js(`document.getElementById('anmeldung-passwort').type + '|' + document.getElementById('anmeldung-passwort-zeigen').textContent + '|' + document.getElementById('anmeldung-passwort').value`)) === `text|Verbergen|${passwort}`, '„Anzeigen“ macht das Passwort lesbar, der Wert bleibt')
      await js(`document.getElementById('anmeldung-passwort-zeigen').click()`)
      pruefe((await js(`document.getElementById('anmeldung-passwort').type`)) === 'password', '„Verbergen“ verdeckt es wieder')
      pruefe(await js(`(() => { const f = document.getElementById('anmeldung-passwort'), t = document.getElementById('anmeldung-passwort-feststell'); const e = new KeyboardEvent('keydown', { key: 'A', modifierCapsLock: true }); f.dispatchEvent(e); const an = !t.hidden; f.dispatchEvent(new KeyboardEvent('keyup', { key: 'a' })); return an && t.hidden })()`), 'Feststelltaste: Hinweis erscheint und verschwindet')
      await klick('#anmeldung-los')
    }
    // Jedes Konto hat seinen eigenen Ordner — `konten.json` sagt, welcher gerade dran ist.
    const verzeichnis = () => {
      try {
        return JSON.parse(fs.readFileSync(path.join(ordner, 'konten.json'), 'utf8'))
      } catch {
        return { aktiv: null, konten: [] }
      }
    }
    const kontoordner = (email) => {
      const v = verzeichnis()
      const name = email ? v.konten.find((e) => e.email === email)?.ordner : v.aktiv
      return name ? path.join(ordner, 'konten', name) : ordner
    }
    const dateiIn = (wo, name) => {
      try {
        return fs.readFileSync(path.join(wo, name), 'utf8')
      } catch {
        return ''
      }
    }
    const datei = (name) => dateiIn(kontoordner(), name)
    const alle = (wo) => {
      try {
        return fs.readdirSync(wo, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? alle(path.join(wo, e.name)) : [path.join(wo, e.name)]))
      } catch {
        return []
      }
    }
    // Dateien, die Chromium gerade offen hält (unter Windows gesperrt: EBUSY), gehören nicht dem Programm — übergehen.
    const allesImOrdner = () =>
      alle(ordner)
        .map((d) => {
          try {
            return fs.readFileSync(d, 'utf8')
          } catch {
            return ''
          }
        })
        .join('\n')
    let nummer = 0
    const bild = async (name) => {
      if (!process.env.ZL_PROBE_BILDER) return
      await warte(300)
      fs.mkdirSync(process.env.ZL_PROBE_BILDER, { recursive: true })
      fs.writeFileSync(path.join(process.env.ZL_PROBE_BILDER, `${String(++nummer).padStart(2, '0')}-${name}.png`), (await fenster.webContents.capturePage()).toPNG())
    }

    try {
      if (ALT) {
        // ── Bestand von früher: alles lag direkt im Datenordner ──
        await bis(`${offen} && document.getElementById('anmeldung-konto')?.textContent === '${EMAIL}'`, 'nach dem Update fragt die Maske wie gewohnt nur nach dem Passwort')
        const v = verzeichnis()
        pruefe(v.konten.length === 1 && v.konten[0].email === EMAIL && v.aktiv === v.konten[0].ordner, 'das angemeldete Konto hat jetzt seinen eigenen Ordner')
        pruefe(/^[0-9a-f]{16}$/.test(v.aktiv ?? '') && !v.aktiv.includes('praxis'), 'der Ordnername verrät weder Praxis noch E-Mail-Adresse')
        pruefe(JSON.parse(datei('zifferneingabe.json') || '{}').merkmal === 'von-frueher' && JSON.parse(datei('einstellungen.json') || '{}').sperreMinuten === 10, 'Zifferneingabe und Einstellungen sind dorthin umgezogen')
        pruefe(fs.existsSync(path.join(kontoordner(), 'pakete', 'bestand.json')), 'die CON-Versionen auch')
        pruefe(!['konto.json', 'einstellungen.json', 'zifferneingabe.json', 'pakete'].some((n) => fs.existsSync(path.join(ordner, n))), 'direkt im Datenordner liegt davon nichts mehr')
        pruefe(fs.existsSync(path.join(ordner, 'ki-modell', 'modell.teil')), 'das Sprachmodell bleibt gemeinsam, wo es war')
        await entsperre(EIGENES)
        await bis(zu, 'mit dem Passwort ist das Programm offen — ohne neue Anmeldung')
        pruefe((await js(`window.ziffernlotse.ziffern.lade().then((a) => a.daten?.merkmal)`)) === 'von-frueher', 'das Fenster arbeitet mit dem umgezogenen Stand')
        // ── Verschlüsselung: Was im Klartext dalag, ist jetzt mit dem Schlüssel des Kontos verschlüsselt ──
        const tresor = JSON.parse(datei('tresor.json') || '{}')
        pruefe(tresor.v === 1 && !!tresor.mitPasswort?.daten && !!tresor.mitHilfe?.daten, 'das Konto hat einen Tresor: der Datenschlüssel liegt nur verpackt da (Passwort, Wiederherstellungshilfe)')
        pruefe(datei('zifferneingabe.json').startsWith('ZT1') && dateiIn(kontoordner(), path.join('pakete', 'bestand.json')).startsWith('ZT1'), 'Zifferneingabe und Versionen von früher sind jetzt verschlüsselt')
        pruefe(dateiIn(kontoordner(), path.join('pakete', 'dateien', 'abc123.dat')).startsWith('ZT1'), 'die CON-Dateien von früher auch')
        pruefe(!allesImOrdner().includes('von-frueher'), 'der Klartext steht nirgends mehr im Datenordner')
        pruefe(![EIGENES, HILFE].some((p) => allesImOrdner().includes(p)), 'weder Passwort noch Wiederherstellungshilfe liegen im Datenordner')
        pruefe(JSON.parse(datei('einstellungen.json') || '{}').sperreMinuten === 10, 'die Einstellungen (ohne Patientendaten) bleiben lesbar — die Maske braucht sie vor dem Entsperren')
        await js(`window.ziffernlotse.ziffern.speichere({ merkmal: 'neu-gespeichert' })`)
        pruefe(datei('zifferneingabe.json').startsWith('ZT1') && datei('zifferneingabe.vorher.json').startsWith('ZT1') && !allesImOrdner().includes('neu-gespeichert'), 'neu Gespeichertes und die Sicherung davor liegen verschlüsselt da')
        // ── Passwort vergessen: Die Daten bleiben lesbar (Wiederherstellungshilfe vom Dienst) ──
        await klick('#leiste-abmelden')
        await bis(offen, 'gesperrt')
        // Dabei ist ein Abgleich im Hintergrund noch mit dem alten Ausweis unterwegs.
        dienstStand.haltePruefen = true
        for (let t = 0; t < 8000 && !dienstStand.gehalten; t += 100) await warte(100)
        pruefe(!!dienstStand.gehalten, 'ein Abgleich im Hintergrund ist noch unterwegs')
        await klick('#anmeldung-vergessen')
        await bis(`!!document.getElementById('anmeldung-email')`, '„Passwort vergessen?“')
        await klick('#anmeldung-los')
        await bis(`!!document.getElementById('anmeldung-code')`, 'der Code lässt sich eintragen')
        await tippe('#anmeldung-code', CODE)
        await tippe('#anmeldung-neu', VERGESSEN)
        await tippe('#anmeldung-neu2', VERGESSEN)
        await klick('#anmeldung-los')
        await bis(zu, 'mit Code und neuem Passwort ist die Praxis wieder drin')
        pruefe((await js(`window.ziffernlotse.ziffern.lade().then((a) => a.daten?.merkmal)`)) === 'neu-gespeichert', 'nach „Passwort vergessen“ sind die verschlüsselten Daten weiter lesbar')
        // Jetzt kommt die Antwort auf den alten Ausweis (den gibt es nicht mehr) — sie darf die neue Anmeldung nicht beenden.
        dienstStand.gehalten?.()
        await warte(1000)
        const nachAbgleich = JSON.parse(datei('konto.json') || '{}')
        pruefe(!!nachAbgleich.ausweis && !!nachAbgleich.kennung && !(await js(`document.body.classList.contains('verriegelt')`)), 'die verspätete Antwort auf den alten Ausweis meldet die Praxis nicht ab')
        // Eine andere Praxis sieht davon nichts.
        await klick('#leiste-abmelden')
        await bis(offen, 'gesperrt')
        await klick('#anmeldung-anderes')
        await bis(`!!document.getElementById('anmeldung-email')`, '„Anderes Konto anmelden“ fragt nach E-Mail und Passwort')
        await tippe('#anmeldung-email', ZWEITE.email)
        await tippe('#anmeldung-passwort', ZWEITE.passwort)
        let vorWechsel = geladen
        await klick('#anmeldung-los')
        await bis(`${zu} && !!document.querySelector('dialog.einrichtung[open]')`, 'die andere Praxis beginnt mit der Einrichtung')
        await nachWechsel(vorWechsel, `${zu} && !!document.querySelector('dialog.einrichtung[open]')`)
        pruefe((await js(`window.ziffernlotse.ziffern.lade().then((a) => a.daten)`)) === null, 'und mit leerer Zifferneingabe')
        // Zurück ohne Internet: Jetzt muss das NEUE Passwort den Tresor öffnen — die Hilfe kommt ja nicht.
        // Beim Kontowechsel lädt das Fenster kurz danach neu (`dienste.cjs`, gewechselt) — die Einrichtung kann also
        // noch einmal von vorn erscheinen. Darum: so lange durchklicken, bis sie wirklich erledigt ist.
        await bis(
          `(() => {
            if (!document.querySelector('dialog.einrichtung') && document.getElementById('leiste-abmelden')) return true
            const verstanden = document.getElementById('einrichtung-verstanden')
            if (verstanden && !verstanden.checked) verstanden.click()
            const weiter = document.getElementById('einrichtung-weiter')
            if (weiter && !weiter.disabled) weiter.click()
            else document.getElementById('einrichtung-fertig')?.click()
            return false
          })()`,
          'die Einrichtung der anderen Praxis ist erledigt',
          15000
        )
        dienstAus()
        await klick('#leiste-abmelden')
        await bis(`${offen} && !!document.getElementById('anmeldung-anderes')`, 'gesperrt')
        await klick('#anmeldung-anderes')
        await bis(`!!document.getElementById('anmeldung-email')`, 'wieder „Anderes Konto anmelden“')
        await tippe('#anmeldung-email', EMAIL)
        await tippe('#anmeldung-passwort', EIGENES)
        await klick('#anmeldung-los')
        await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('stimmen nicht')`, 'ohne Internet öffnet das alte Passwort nichts mehr', 25000)
        await tippe('#anmeldung-passwort', VERGESSEN)
        vorWechsel = geladen
        await klick('#anmeldung-los')
        await bis(`${zu} && !!document.querySelector('.seitenleiste')`, 'ohne Internet öffnet das neue Passwort Konto und Tresor', 25000)
        await nachWechsel(vorWechsel, `${zu} && !!document.querySelector('.seitenleiste')`)
        pruefe((await js(`window.ziffernlotse.ziffern.lade().then((a) => a.daten?.merkmal)`)) === 'neu-gespeichert', 'die Daten der ersten Praxis sind wieder da')
        throw null
      }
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
      pruefe((await js(`document.getElementById('sperre-minuten')?.value`)) === '5', 'automatisch sperren nach 5 Minuten ist voreingestellt')
      pruefe((await js(`document.querySelector('label[for="sperre-minuten"]')?.textContent`)) === 'Automatisch sperren nach', 'die Einstellung heißt „Automatisch sperren nach“')
      pruefe(await js(`!document.getElementById('konto-sperren') && document.getElementById('konto-abmelden')?.textContent === 'Von diesem Rechner abmelden'`), 'in den Einstellungen gibt es kein zweites „Sperren“; das echte Abmelden heißt „Von diesem Rechner abmelden“')
      await js(`document.getElementById('lizenz').scrollIntoView()`)
      await bild('einstellungen-angemeldet')

      // ── Abgleich im Hintergrund: Verlängerung im Admin ──
      dienstStand.bis = tag(400)
      await bis(`(document.getElementById('lizenz')?.innerText ?? '').includes('${tag(400).slice(8, 10)}.${tag(400).slice(5, 7)}.${tag(400).slice(0, 4)}')`, 'der Abgleich im Hintergrund holt die Verlängerung')
      pruefe(Date.now() - Date.parse(JSON.parse(datei('konto.json')).geprueft) < 60_000, 'der Zeitpunkt des Abgleichs ist vermerkt')

      // ── Sperren (Seitenleiste), entsperren ──
      pruefe((await js(`document.getElementById('leiste-abmelden')?.innerText.trim()`)) === 'Sperren', 'der Knopf in der Seitenleiste heißt „Sperren“')
      await klick('#leiste-abmelden')
      await bis(`${offen} && document.getElementById('anmeldung-konto')?.textContent === '${EMAIL}'`, '„Sperren“ bringt die Maske — nur das Passwort fehlt')
      pruefe(!(await js(`!!document.getElementById('lizenz')`)), 'hinter der Maske ist die Seite weg')
      await bild('gesperrt')
      await entsperre('daneben-daneben-1')
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('Passwort stimmt nicht')`, 'ein falsches Passwort öffnet nicht')
      pruefe(!!JSON.parse(datei('konto.json')).ausweis, 'und meldet den Rechner nicht ab')
      await entsperre(EIGENES)
      await bis(`${zu} && !!document.getElementById('lizenz')`, 'mit dem Passwort geht es dort weiter, wo die Praxis war')
      pruefe(dienstStand.anfragen.some((a) => a.aktion === 'entsperren' && a.passwort === EIGENES), 'mit Internet entscheidet der Dienst')

      // ── Noch einmal sperren: Der Rechner bleibt angemeldet ──
      await klick('#leiste-abmelden')
      await bis(`${offen} && document.getElementById('anmeldung-konto')?.textContent === '${EMAIL}'`, '„Sperren“ in der Seitenleiste bringt die Willkommensmaske')
      pruefe(!!JSON.parse(datei('konto.json')).ausweis, 'der Rechner bleibt dabei angemeldet — das Passwort öffnet wieder')
      await entsperre(EIGENES)
      await bis(zu, 'mit dem Passwort ist das Programm wieder offen')

      // ── Inaktivität ──
      await js(`(() => { const s = document.getElementById('sperre-minuten'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await warte(300)
      pruefe(JSON.parse(datei('einstellungen.json')).sperreMinuten === 1, 'die Zeit bis zur Sperre steht in den Einstellungen')
      // Die Uhr des Fensters zwei Minuten vorstellen — so lange ohne Eingabe.
      await js(`(() => { const echt = Date.now.bind(Date); Date.now = () => echt() + 120000 })()`)
      await bis(offen, 'nach der eingestellten Zeit ohne Eingabe sperrt das Programm', 12000)
      pruefe((await dialogText()).includes('Nach einer Minute ohne Eingabe gesperrt'), 'die Maske sagt, warum')
      await bild('gesperrt-pause')

      // ── Ohne Internet ──
      dienstAus()
      await entsperre('daneben-daneben-1')
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('Passwort stimmt nicht')`, 'ohne Internet prüft der lokale Hash — ein falsches Passwort öffnet nicht', 25000)
      await entsperre(EIGENES)
      await bis(zu, 'ohne Internet öffnet das richtige Passwort', 25000)
      await dienstAn()

      // ── Neues Startpasswort vom Admin ──
      dienstStand.passwort = 'Neues-Start-Passwort-44'
      dienstStand.mussAendern = true
      await klick('#leiste-abmelden')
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

      // ── Eine zweite Praxis am selben Rechner ──
      await tippe('#anmeldung-email', EMAIL)
      await tippe('#anmeldung-passwort', VERGESSEN)
      await klick('#anmeldung-los')
      await bis(`${zu} && !!document.querySelector('.seitenleiste')`, 'die erste Praxis ist wieder angemeldet')
      await js(`window.ziffernlotse.ziffern.speichere({ merkmal: 'erste-praxis' })`)
      const erster = kontoordner(EMAIL)
      pruefe(erster !== ordner && erster === kontoordner(), 'die Daten der ersten Praxis liegen in ihrem eigenen Ordner')
      pruefe(!['konto.json', 'einstellungen.json', 'zifferneingabe.json'].some((n) => fs.existsSync(path.join(ordner, n))), 'direkt im Datenordner liegt nichts von ihr')
      await klick('#leiste-abmelden')
      await bis(`${offen} && !!document.getElementById('anmeldung-anderes')`, 'die gesperrte Maske bietet „Anderes Konto anmelden“')
      await bild('maske-anderes-konto')
      await klick('#anmeldung-anderes')
      await bis(`!!document.getElementById('anmeldung-email') && document.getElementById('anmeldung-email').value === ''`, 'dann fragt sie nach E-Mail und Passwort — ohne die Adresse der ersten Praxis')
      await bild('anderes-konto-anmelden')
      await tippe('#anmeldung-email', ZWEITE.email)
      await tippe('#anmeldung-passwort', 'daneben-daneben-1')
      await klick('#anmeldung-los')
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('stimmen nicht')`, 'ein falsches Passwort wechselt nichts')
      pruefe(kontoordner() === erster && verzeichnis().konten.length === 1, 'der Datenordner bleibt der der ersten Praxis')
      await tippe('#anmeldung-passwort', ZWEITE.passwort)
      let vorWechsel = geladen
      await klick('#anmeldung-los')
      await bis(`${zu} && !!document.querySelector('dialog.einrichtung[open]')`, 'mit dem richtigen Passwort beginnt die zweite Praxis bei der Einrichtung')
      await nachWechsel(vorWechsel, `${zu} && !!document.getElementById('einrichtung-region')`)
      const zweiter = kontoordner(ZWEITE.email)
      pruefe(verzeichnis().konten.length === 2 && zweiter === kontoordner() && zweiter !== erster, 'sie hat ihren eigenen Datenordner, und der ist jetzt dran')
      // Unter Windows steht die Einrichtung manchmal erst einen Moment später im Fenster (Bau 51 scheiterte hier).
      await bis(`!!document.getElementById('einrichtung-region')`, 'die zweite Praxis sieht die Einrichtung')
      pruefe((await js(`document.getElementById('einrichtung-region')?.value`)) === 'kvwl', 'ihr KV-Bezirk folgt ihrer Lizenz (Westfalen-Lippe)')
      pruefe((await js(`window.ziffernlotse.ziffern.lade().then((a) => a.daten)`)) === null, 'ihre Zifferneingabe ist leer')
      pruefe(JSON.parse(dateiIn(zweiter, 'konto.json') || '{}').email === ZWEITE.email && dateiIn(zweiter, 'lizenz.json').includes('ZL1-'), 'Anmeldung und Lizenz liegen in ihrem Ordner')
      pruefe(dateiIn(erster, 'zifferneingabe.json').startsWith('ZT1') && JSON.parse(dateiIn(erster, 'einstellungen.json') || '{}').sperreMinuten === 1, 'die Daten der ersten Praxis liegen unverändert in deren Ordner')
      pruefe(!allesImOrdner().includes('erste-praxis') && fs.existsSync(path.join(erster, 'tresor.json')) && fs.existsSync(path.join(zweiter, 'tresor.json')), 'verschlüsselt — jede Praxis mit ihrem eigenen Schlüssel')
      pruefe(dateiIn(erster, 'tresor.json') !== dateiIn(zweiter, 'tresor.json'), 'die beiden Tresore sind verschieden')
      pruefe(!!JSON.parse(dateiIn(erster, 'konto.json') || '{}').ausweis, 'und sie bleibt auf dem Rechner angemeldet')
      await js(`document.getElementById('einrichtung-verstanden').click()`)
      await js(`(() => { for (let i = 0; i < 3 && document.getElementById('einrichtung-weiter'); i++) document.getElementById('einrichtung-weiter').click(); document.getElementById('einrichtung-fertig').click() })()`)
      await bis(`!document.querySelector('dialog.einrichtung')`, 'die Einrichtung der zweiten Praxis ist erledigt')
      await js(`document.querySelector('.lizenzzeile').click()`)
      await bis(`(document.getElementById('lizenz')?.innerText ?? '').includes('Angemeldet als ${ZWEITE.email}')`, 'die Einstellungen zeigen die zweite Praxis')
      pruefe((await js(`document.getElementById('sperre-minuten')?.value`)) === '5', 'mit ihren eigenen Einstellungen (Sperre nach 5 Minuten, nicht 1)')
      pruefe(!(await js(`document.body.innerText`)).includes(EMAIL), 'von der ersten Praxis steht nichts im Fenster')
      await js(`document.getElementById('lizenz').scrollIntoView()`)
      await bild('einstellungen-zweite-praxis')
      await js(`window.ziffernlotse.ziffern.speichere({ merkmal: 'zweite-praxis' })`)

      // ── Zurück zur ersten Praxis — ohne Internet ──
      dienstAus()
      await klick('#leiste-abmelden')
      await bis(`${offen} && document.getElementById('anmeldung-konto')?.textContent === '${ZWEITE.email}'`, 'gesperrt — die Maske nennt die zweite Praxis')
      await klick('#anmeldung-anderes')
      await bis(`!!document.getElementById('anmeldung-email')`, 'wieder „Anderes Konto anmelden“')
      await tippe('#anmeldung-email', EMAIL)
      await tippe('#anmeldung-passwort', 'daneben-daneben-1')
      await klick('#anmeldung-los')
      await bis(`(document.querySelector('dialog.willkommen .fehler')?.textContent ?? '').includes('stimmen nicht')`, 'ohne Internet öffnet ein falsches Passwort das bekannte Konto nicht', 25000)
      pruefe(kontoordner() === zweiter, 'und wechselt nichts')
      await tippe('#anmeldung-passwort', VERGESSEN)
      vorWechsel = geladen
      await klick('#anmeldung-los')
      await bis(`${zu} && !!document.querySelector('.seitenleiste')`, 'ohne Internet öffnet das richtige Passwort die erste Praxis', 25000)
      await nachWechsel(vorWechsel, `${zu} && !!document.querySelector('.lizenzzeile')`)
      await dienstAn()
      pruefe(kontoordner() === erster, 'ihr Datenordner ist wieder dran')
      pruefe((await js(`window.ziffernlotse.ziffern.lade().then((a) => a.daten?.merkmal)`)) === 'erste-praxis', 'ihre Zifferneingabe ist wieder da')
      await js(`document.querySelector('.lizenzzeile').click()`)
      await bis(`(document.getElementById('lizenz')?.innerText ?? '').includes('Angemeldet als ${EMAIL}')`, 'die Einstellungen zeigen wieder die erste Praxis')
      pruefe((await js(`document.getElementById('sperre-minuten')?.value`)) === '1', 'mit ihrer Sperrzeit von einer Minute')
      pruefe(![START, EIGENES, VERGESSEN, ZWEITE.passwort, HILFE].some((p) => allesImOrdner().includes(p)), 'weder ein Passwort noch die Wiederherstellungshilfe liegen irgendwo im Datenordner')

      // ── Daten dieses Kontos löschen ──
      await klick('#konto-loeschen')
      await bis(`!!document.getElementById('konto-loeschen-ja')`, '„Daten dieses Kontos löschen“ fragt nach')
      await js(`document.getElementById('lizenz').scrollIntoView()`)
      await bild('daten-loeschen-rueckfrage')
      vorWechsel = geladen
      await klick('#konto-loeschen-ja')
      await bis(`${offen} && !!document.getElementById('anmeldung-email')`, 'danach kommt die Anmeldung')
      pruefe(!fs.existsSync(erster), 'der Ordner der ersten Praxis ist weg')
      pruefe(dateiIn(zweiter, 'zifferneingabe.json').startsWith('ZT1') && !allesImOrdner().includes('zweite-praxis'), 'die Daten der zweiten Praxis sind unberührt (und verschlüsselt)')
      pruefe(verzeichnis().konten.length === 1 && verzeichnis().konten[0].email === ZWEITE.email && verzeichnis().aktiv === null, 'der Rechner kennt nur noch die zweite Praxis')
      // Das Fenster lädt danach neu (unter Windows dauert das): erst dann ist der Stand endgültig.
      await nachWechsel(vorWechsel, `${offen} && !!document.getElementById('anmeldung-email')`)
      await bis(`document.getElementById('anmeldung-email')?.value === ''`, 'die Maske nennt keine Adresse mehr')
    } catch (f) {
      if (f !== null) pruefe(false, `Ausnahme: ${f instanceof Error ? f.message : f}`)
    }
    console.log(fehler.length === 0 ? 'PROBE KONTO: in Ordnung' : `PROBE KONTO: ${fehler.length} Fehler`)
    dienst.close()
    app.exit(fehler.length === 0 ? 0 : 1)
  })
})
