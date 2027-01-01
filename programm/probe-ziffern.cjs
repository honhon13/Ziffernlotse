'use strict'

/**
 * Probe der Zifferneingabe im echten Fenster — nur für Entwicklung und Bau.
 *
 *   npx electron probe-ziffern.cjs        (unter Linux mit xvfb-run davor)
 *
 * Startet einen Nachbau des Produktdienstes (Versionsauskunft und KI-Route),
 * lädt das Programm dagegen und geht den Weg einer Benutzerin: Anmeldung und
 * Einrichtung beim ersten Start, Ziffer suchen, eintragen, Entsperren nach dem
 * Neustart, Lizenz vom Dienst (Umstellungen im Admin per „Jetzt abgleichen“),
 * Werte zurücksetzen. (Den KI-Lotsen prüft `probe-ki.cjs`.) Geprüft wird auch, was auf der Platte landet — und im
 * zweiten Durchgang (ZL_PROBE_ZWEITER=1, derselbe Datenordner), dass die
 * Einträge einen Neustart überstehen.
 *
 * Mit ZL_PROBE_ABGELAUFEN=1 (eigener, leerer Datenordner) liegt ein von Hand
 * eingetragener Schlüssel (der alte Weg) im Ordner: Er gilt nicht mehr, die
 * Anmeldung bringt eine abgelaufene Lizenz — Prüfung und Zifferneingabe müssen
 * gesperrt sein und sich mit der Verlängerung vom Dienst öffnen.
 *
 * Die Lizenzen stellt sich die Probe mit einem eigenen Schlüsselpaar aus; den
 * öffentlichen Teil nimmt das Programm nur im Entwicklungslauf an.
 *
 * Der Datenordner ist ein eigener (ZL_PROBE_ORDNER), nie der des Programms.
 * Mit ZL_PROBE_BILDER=<Ordner> entstehen Bildschirmfotos.
 */

const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

const crypto = require('node:crypto')
// Das Schlüsselpaar der Probe liegt im Datenordner der Probe: Der zweite Durchgang braucht dasselbe.
const ordnerFrueh = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-probe-'))
fs.mkdirSync(ordnerFrueh, { recursive: true })
const paardatei = path.join(ordnerFrueh, 'probe-schluessel.pem')
if (!fs.existsSync(paardatei)) fs.writeFileSync(paardatei, crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }))
const privat = crypto.createPrivateKey(fs.readFileSync(paardatei))
const paar = { privateKey: privat, publicKey: crypto.createPublicKey(privat) }
process.env.ZL_PROBE_OEFFENTLICH = paar.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')
const tag = (verschiebung) => new Date(Date.now() + verschiebung * 86_400_000).toISOString().slice(0, 10)
/** Stellt eine Lizenz aus — von Hand, ohne den Code des Programms: So prüft die Probe auch das Format. */
function lizenz(angaben, schluessel = paar.privateKey) {
  const daten = Buffer.from(JSON.stringify({ nr: 'ZL-PROBE-1', kunde: 'Praxis Probe', bis: tag(200), merkmale: [], regionen: ['kvwl'], ausgestellt: tag(0), ...angaben }), 'utf8')
  return `ZL1-${daten.toString('base64url')}.${crypto.sign(null, daten, schluessel).toString('base64url')}`
}
const OHNE_KI = lizenz({})
const MIT_KI = lizenz({ nr: 'ZL-PROBE-2', merkmale: ['ki'] })
const FREMD = lizenz({ merkmale: ['ki'] }, crypto.generateKeyPairSync('ed25519').privateKey)
const ABGELAUFEN = lizenz({ bis: tag(-40) })
const ANDERER_BEZIRK = lizenz({ regionen: ['kvno'] })
// Die Lizenz des Testkontos (von der Website): 7 Tage, ohne KI.
const TEST = lizenz({ nr: 'ZL-TEST-1', bis: tag(6), merkmale: ['test'] })
const EMAIL = 'praxis@probe.de'
const PASSWORT = 'Probe-Passwort-12'
// Der Dienst der Probe kennt die Lizenz mit KI über eine Datei — so gilt sie auch im zweiten Durchgang (neues Schlüsselpaar).
const abgelaufen = process.env.ZL_PROBE_ABGELAUFEN === '1'
const ordner = ordnerFrueh
const zweiter = process.env.ZL_PROBE_ZWEITER === '1'
app.setPath('userData', ordner)
if (abgelaufen) {
  // Eingerichtet, aber der erste Start liegt 40 Tage zurück.
  fs.mkdirSync(ordner, { recursive: true })
  fs.writeFileSync(path.join(ordner, 'einstellungen.json'), JSON.stringify({ eingerichtet: true }))
  // Von Hand eingetragen, ohne Kundenkonto — gilt nicht mehr.
  fs.writeFileSync(path.join(ordner, 'lizenz.json'), JSON.stringify({ ersterStart: tag(-40), zuletzt: tag(-1), schluessel: OHNE_KI }))
}
// Was der Dienst als aktuellen Schlüssel des Kontos ausgibt (im Admin umstellbar).
// Im zweiten Durchgang gilt, was der erste zuletzt im Admin eingestellt hat: die Lizenz mit KI.
// (Sonst käme wieder die Testlizenz, und das Programm zeigte zu Recht den Testzeitraum.)
let dienstSchluessel = abgelaufen ? ABGELAUFEN : zweiter ? MIT_KI : TEST
// Die Wiederherstellungshilfe des Kontos — der Dienst schickt sie nach geprüftem Passwort mit.
const HILFE = 'P'.repeat(43)

const gesehen = { fragen: [], ausweise: [] }
const dienst = http.createServer((anfrage, antwort) => {
  if (anfrage.url === '/api/programm/version') {
    antwort.setHeader('Content-Type', 'application/json')
    return antwort.end(JSON.stringify({ version: null, veroeffentlichtAm: null, dateien: {} }))
  }
  if (anfrage.url === '/api/programm/konto' && anfrage.method === 'POST') {
    let koerper = ''
    anfrage.on('data', (stueck) => (koerper += stueck))
    anfrage.on('end', () => {
      const k = JSON.parse(koerper)
      const sende = (status, daten) => {
        antwort.statusCode = status
        antwort.setHeader('Content-Type', 'application/json')
        antwort.end(JSON.stringify(daten))
      }
      const bearer = /^Bearer \S+$/.test(anfrage.headers.authorization ?? '')
      if (k.aktion === 'anmelden') {
        if (k.email !== EMAIL || k.passwort !== PASSWORT) return sende(401, { fehler: 'E-Mail-Adresse oder Passwort stimmen nicht.' })
        return sende(200, { ok: true, token: crypto.randomBytes(32).toString('base64url'), schluessel: dienstSchluessel, email: EMAIL, kunde: 7, hilfe: HILFE })
      }
      if (k.aktion === 'entsperren') {
        if (!bearer) return sende(401, { fehler: 'Ohne Anmeldung.' })
        if (k.passwort !== PASSWORT) return sende(401, { fehler: 'Das Passwort stimmt nicht.', falsch: true })
        return sende(200, { ok: true, schluessel: dienstSchluessel, email: EMAIL, kunde: 7, hilfe: HILFE })
      }
      if (k.aktion === 'pruefen') return bearer ? sende(200, { ok: true, schluessel: dienstSchluessel, email: EMAIL }) : sende(401, { fehler: 'Ohne Anmeldung.' })
      sende(400, { fehler: 'Unbekannt' })
    })
    return
  }
  if (anfrage.url !== '/api/programm/ki') {
    antwort.statusCode = 404
    return antwort.end()
  }
  const ausweis = anfrage.headers.authorization ?? ''
  gesehen.ausweise.push(ausweis)
  antwort.setHeader('Content-Type', 'application/json')
  if (!ausweis.startsWith('Bearer ZL1-')) {
    antwort.statusCode = 401
    return antwort.end(JSON.stringify({ fehler: 'Die Lizenz wird nicht angenommen.' }))
  }
  if (anfrage.method === 'GET') return antwort.end(JSON.stringify({ ok: true, eingerichtet: true }))
  let koerper = ''
  anfrage.on('data', (stueck) => (koerper += stueck))
  anfrage.on('end', () => {
    gesehen.fragen.push(JSON.parse(koerper))
    antwort.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
    const zeilen = [
      { art: 'suche', anfrage: 'Gespräch' },
      { art: 'text', text: 'Für ein Gespräch von 20 Minuten passt die **03230** — je vollendete 10 Minuten, also zweimal.\n\n' },
      { art: 'text', text: '- Dokumentation der Dauer nicht vergessen\n\nZIFFER|03230|Problemorientiertes ärztliches Gespräch|10|TQ\n' },
      { art: 'quellen', quellen: [{ titel: 'EBM, GOP 03230', url: 'https://beispiel.invalid' }] },
      { art: 'ende', vollstaendig: true },
    ]
    let i = 0
    const sende = () => {
      if (i >= zeilen.length) return antwort.end()
      antwort.write(`${JSON.stringify(zeilen[i++])}\n`)
      setTimeout(sende, 120)
    }
    sende()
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
    const bis = async (code, was, hoechstens = 6000) => {
      for (let t = 0; t < hoechstens; t += 100) {
        if (await js(code).catch(() => false)) return pruefe(true, was)
        await warte(100)
      }
      pruefe(false, was)
    }
    const klick = (auswahl) => js(`document.querySelector(${JSON.stringify(auswahl)}).click()`)
    const knopf = (text) => js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)}).click()`)
    const tippe = (auswahl, text) => js(`(() => { const f = document.querySelector(${JSON.stringify(auswahl)}); f.value = ${JSON.stringify(text)}; f.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    const taste = (auswahl, name) => js(`document.querySelector(${JSON.stringify(auswahl)}).dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(name)}, bubbles: true, cancelable: true }))`)
    const text = () => js(`document.getElementById('wurzel').innerText`)
    // Mit Kundenkonto liegen die Daten im Ordner des Kontos (`datenort.cjs`) — `konten.json` sagt, welcher dran ist.
    const kontoordner = () => {
      try {
        const aktiv = JSON.parse(fs.readFileSync(path.join(ordner, 'konten.json'), 'utf8')).aktiv
        return aktiv ? path.join(ordner, 'konten', aktiv) : ordner
      } catch {
        return ordner
      }
    }
    // Die Zifferneingabe liegt verschlüsselt da (`tresor.cjs`). Die Probe öffnet sie wie das Programm nach
    // „Passwort vergessen“: mit der Wiederherstellungshilfe des Dienstes — und prüft so das Format von außen.
    const datei = () => {
      const roh = fs.readFileSync(path.join(kontoordner(), 'zifferneingabe.json'))
      if (roh.subarray(0, 3).toString() !== 'ZT1') throw new Error('zifferneingabe.json liegt nicht verschlüsselt da')
      const oeffne = (schluessel, iv, marke, daten) => {
        const d = crypto.createDecipheriv('aes-256-gcm', schluessel, iv)
        d.setAuthTag(marke)
        return Buffer.concat([d.update(daten), d.final()])
      }
      const t = JSON.parse(fs.readFileSync(path.join(kontoordner(), 'tresor.json'), 'utf8')).mitHilfe
      const ausHilfe = crypto.createHash('sha256').update('ziffernlotse-tresor-hilfe:').update(HILFE).digest()
      const schluessel = oeffne(ausHilfe, Buffer.from(t.iv, 'base64url'), Buffer.from(t.marke, 'base64url'), Buffer.from(t.daten, 'base64url'))
      return JSON.parse(oeffne(schluessel, roh.subarray(3, 15), roh.subarray(15, 31), roh.subarray(31)).toString('utf8'))
    }
    let bildnummer = 0
    const bild = async (name) => {
      if (!process.env.ZL_PROBE_BILDER) return
      // Kurz warten: Das Foto zeigt sonst noch das Bild vor der letzten Änderung.
      await warte(300)
      fs.mkdirSync(process.env.ZL_PROBE_BILDER, { recursive: true })
      fs.writeFileSync(path.join(process.env.ZL_PROBE_BILDER, `${zweiter ? 'neustart-' : ''}${String(++bildnummer).padStart(2, '0')}-${name}.png`), (await fenster.webContents.capturePage()).toPNG())
    }

    const lizenzdatei = () => {
      try {
        return JSON.parse(fs.readFileSync(path.join(kontoordner(), 'lizenz.json'), 'utf8'))
      } catch {
        return {}
      }
    }
    /** Im Admin umgestellt: Der Dienst gibt einen anderen Schlüssel aus, „Jetzt abgleichen“ holt ihn. */
    const stelleUm = async (schluessel, knopfId = '#konto-abgleichen') => {
      dienstSchluessel = schluessel
      await klick(knopfId)
      await warte(800)
    }
    const maske = () => js(`!!document.querySelector('dialog.willkommen[open]')`)

    try {
      if (abgelaufen) {
        // ── Alter Schlüssel ohne Konto: gilt nicht mehr; die Anmeldung bringt eine abgelaufene Lizenz ──
        await bis(`!!document.querySelector('dialog.willkommen[open]')`, 'beim Start liegt die Willkommensmaske über dem Fenster')
        pruefe((await js(`document.getElementById('wurzel').children.length`)) === 1 && !(await js(`!!document.querySelector('.seitenleiste, .seite')`)), 'hinter der Maske ist nichts vom Programm gezeichnet')
        pruefe(lizenzdatei().schluessel === undefined, 'der von Hand eingetragene Schlüssel ist entfernt')
        pruefe(!(await js(`!!document.getElementById('anmeldung-testen') || !!document.getElementById('anmeldung-schluessel')`)), 'ohne Anmeldung geht es nicht weiter — kein Überspringen, kein Schlüsselfeld')
        await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
        pruefe(await maske(), 'Esc schließt die Maske nicht')
        await tippe('#anmeldung-email', EMAIL)
        await tippe('#anmeldung-passwort', 'falsch-falsch-falsch')
        await klick('#anmeldung-los')
        await bis(`document.querySelector('dialog.willkommen').innerText.includes('stimmen nicht')`, 'ein falsches Passwort wird abgewiesen')
        await tippe('#anmeldung-passwort', PASSWORT)
        await klick('#anmeldung-los')
        await bis(`!document.querySelector('dialog.willkommen')`, 'mit den Zugangsdaten öffnet sich das Programm')
        await knopf('Prüfung')
        await bis(`document.getElementById('wurzel').innerText.includes('Die Lizenz ist abgelaufen')`, 'mit abgelaufener Lizenz ist die Prüfung gesperrt')
        pruefe(!(await js(`!!document.querySelector('input[type=file]')`)), 'gesperrt gibt es kein Feld zum Laden einer Probeabrechnung')
        await bild('gesperrt')
        await knopf('Zifferneingabe')
        await bis(`document.getElementById('wurzel').innerText.includes('Die Lizenz ist abgelaufen') && !document.getElementById('ziffernsuche')`, 'auch die Zifferneingabe ist gesperrt')
        await knopf('Regelwerk')
        await bis(`document.querySelectorAll('.regel').length > 50`, 'das Regelwerk bleibt lesbar')
        // Gekennzeichnet sind genau die Einträge von REGIONSREGELN für die KVWL — aus der Quelle gezählt, damit die Zahl nicht veraltet.
        const regionsquelle = fs.readFileSync(path.join(__dirname, '..', 'kern', 'produkt', 'regionen.ts'), 'utf8')
        const nurKvwl = (regionsquelle.match(/export const REGIONSREGELN[^=]*=\s*\{([^}]*)\}/)?.[1].match(/:\s*'kvwl'/g) ?? []).length
        pruefe(nurKvwl > 0 && (await js(`document.querySelectorAll('.regel .marke.bezirk').length`)) === nurKvwl, `${nurKvwl} Regeln sind als „nur KVWL" gekennzeichnet`)
        await bild('regelwerk')
        await knopf('Prüfung')
        // Der Anbieter verlängert im Admin: „Jetzt abgleichen“ auf der Sperrseite holt sie.
        await stelleUm(OHNE_KI, '#sperre-abgleichen')
        await bis(`!!document.getElementById('keine-version')`, 'nach der Verlängerung im Admin ist die Prüfung wieder offen')
        await bild('entsperrt')
        // Der Anbieter stellt den KV-Bezirk um: Das Programm folgt.
        await knopf('Einstellungen')
        await bis(`!!document.getElementById('konto-abgleichen')`, 'die Einstellungen zeigen das Kundenkonto')
        pruefe(!(await js(`!!document.getElementById('lizenz-eingabe') || !!document.getElementById('lizenz-entfernen')`)), 'einen Schlüssel eintragen oder entfernen lässt sich nicht')
        pruefe(await js(`document.getElementById('profil-region').disabled`), 'der KV-Bezirk ist gesperrt — er folgt der Lizenz')
        await stelleUm(ANDERER_BEZIRK)
        await bis(`document.getElementById('profil-region').value === 'kvno'`, 'nach der Umstellung im Admin zeigt das Programm den neuen KV-Bezirk')
        await warte(300)
        pruefe(JSON.parse(fs.readFileSync(path.join(kontoordner(), 'einstellungen.json'), 'utf8')).profil.region === 'kvno', 'der neue KV-Bezirk steht in den Einstellungen')
        pruefe(lizenzdatei().schluessel === ANDERER_BEZIRK, 'der Schlüssel vom Dienst liegt im Datenordner')
      } else if (zweiter) {
        // Nach dem Neustart: Willkommensmaske mit dem Konto, nur das Passwort fehlt.
        await bis(`!!document.querySelector('dialog.willkommen[open]') && document.getElementById('anmeldung-konto')?.textContent === ${JSON.stringify(EMAIL)}`, 'nach dem Neustart fragt die Maske nur nach dem Passwort')
        pruefe(lizenzdatei().schluessel === MIT_KI, 'der Schlüssel aus dem ersten Durchgang liegt noch im Datenordner')
        pruefe((await js(`document.querySelector('dialog.willkommen').innerText`)).includes('Praxis Probe am Markt'), 'die Maske begrüßt die Praxis mit Namen')
        await bild('willkommen')
        await tippe('#anmeldung-passwort', 'daneben-daneben')
        await klick('#anmeldung-los')
        await bis(`document.querySelector('dialog.willkommen').innerText.includes('Das Passwort stimmt nicht')`, 'ein falsches Passwort öffnet nicht')
        await tippe('#anmeldung-passwort', PASSWORT)
        await klick('#anmeldung-los')
        // Die Einstellungen des ersten Durchgangs gelten nach dem Neustart: Reihenfolge, schmale Leiste, Startreiter.
        await bis(`!!document.getElementById('ziffernsuche')`, 'das Programm öffnet mit dem eingestellten Reiter')
        pruefe(!(await js(`!!document.querySelector('dialog.einrichtung')`)), 'die Einrichtung erscheint kein zweites Mal')
        pruefe((await js(`[...document.querySelectorAll('.seitenleiste nav .reiter')].map((b) => b.textContent.trim()).join(',')`)) === 'Zifferneingabe,Dateiupload,Prüfung,Fällig-Liste,Vorhaltepauschale,Prüfzeiten GKV,Bilanz', 'Reihenfolge und Ausblenden überstehen den Neustart')
        pruefe(await js(`document.querySelector('.rahmen').classList.contains('schmal')`), 'die schmale Leiste übersteht den Neustart')
        pruefe((await js(`document.querySelector('.lizenzzeile').title`)).startsWith('Lizenz gültig bis'), 'die Lizenz übersteht den Neustart')
        pruefe(lizenzdatei().schluessel === MIT_KI, 'nach dem Entsperren gilt weiter die Lizenz mit KI')
        await knopf('Einstellungen')
        await klick('#standard')
        await bis(`document.querySelectorAll('.seitenleiste nav .reiter').length === 8 && !document.querySelector('.rahmen').classList.contains('schmal')`, '„Einstellungen zurücksetzen" stellt den Standard wieder her')
        pruefe(!(await js(`!!document.querySelector('dialog.einrichtung')`)) && (await js(`document.querySelector('.leistenkopf span').textContent`)) === 'Praxis Probe am Markt', 'Zurücksetzen lässt Praxis und Einrichtung stehen')
        await knopf('Zifferneingabe')
        await bis(`!!document.getElementById('ziffernsuche')`, 'Zifferneingabe öffnet sich')
        // Derselbe Datenordner wie im ersten Durchgang: Die Einträge müssen noch da sein.
        pruefe(/2 × .*Gespräch/.test(await text()) || (await js(`document.querySelectorAll('details.tag').length`)) === 1, 'Einträge überstehen den Neustart')
        pruefe(datei().eintraege.length === 1, 'die Datei enthält weiter den Eintrag')
        await bild('nach-neustart')
        await knopf('Werte zurücksetzen')
        await bis(`!!document.querySelector('dialog.frage[open]')`, 'das Fenster zum Zurücksetzen erscheint')
        await bild('zuruecksetzen')
        await klick('#zuruecksetzen-bestaetigen')
        await bis(`document.getElementById('wurzel').innerText.includes('Zurückgesetzt')`, 'Zurücksetzen meldet Erfolg')
        await warte(300)
        pruefe(datei().eintraege.length === 0, 'die Datei ist nach dem Zurücksetzen leer')
        pruefe((await js(`document.querySelectorAll('details.tag').length`)) === 0, 'die Liste der Tage ist leer')
        pruefe(!(await js(`!!document.getElementById('zuruecksetzen')`)), 'ohne gespeicherte Werte gibt es nichts zurückzusetzen: der Knopf steht nicht mehr da')
        await bild('nach-zuruecksetzen')
      } else {
        // ── Erster Start: Einrichtung ──
        // Zuerst die Willkommensmaske: Anmeldung mit dem Testkonto (probe-konto.cjs prüft sie genauer).
        await bis(`!!document.querySelector('dialog.willkommen[open]')`, 'beim ersten Start erscheint die Willkommensmaske')
        await tippe('#anmeldung-email', EMAIL)
        await tippe('#anmeldung-passwort', PASSWORT)
        await klick('#anmeldung-los')
        await bis(`!!document.querySelector('dialog.einrichtung[open]')`, 'beim ersten Start erscheint die Einrichtung')
        pruefe(await js(`document.getElementById('einrichtung-weiter').disabled`), '„Weiter" geht erst nach der Bestätigung')
        pruefe((await js(`[...document.getElementById('einrichtung-region').options].filter((o) => !o.disabled).map((o) => o.value).join()`)) === 'kvwl,kvno,kvbw,kvb,kvberlin,kvbb,kvhb,kvhh,kvhessen,kvmv,kvn,kvrlp,kvsaarland,kvs,kvsa,kvsh,kvt', 'wählbar sind alle 17 KV-Bezirke')
        await bild('einrichtung')
        await tippe('#einrichtung-praxis', 'Praxis Probe am Markt')
        await js(`(() => { const s = document.getElementById('einrichtung-software'); s.value = 'andere'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
        await bis(`document.querySelector('dialog.einrichtung').innerText.includes('Erprobt ist der Leser bisher an Dateien aus InterARZT')`, 'ein anderes Praxissystem bringt den Hinweis auf den erprobten Leser')
        pruefe((await js(`document.getElementById('einrichtung-praxis').value`)) === 'Praxis Probe am Markt', 'der getippte Praxisname bleibt beim Wechsel der Auswahl stehen')
        await klick('#einrichtung-verstanden')
        await klick('#einrichtung-weiter')
        await bis(`document.querySelector('dialog.einrichtung')?.classList.contains('schritt-2')`, 'Schritt 2 zeigt den Arzt dieses Logins')
        // Ein Login, ein Arzt: Er kommt aus dem Konto (hier noch keiner eingetragen) — nichts einzutragen, nur der Hinweis.
        pruefe(await js(`!document.querySelector('dialog.einrichtung #arzt-neu-lanr') && /tragen Sie hier Name und LANR ein/.test(document.querySelector('dialog.einrichtung #aerzte-leer')?.textContent ?? '') && !!document.querySelector('dialog.einrichtung #kontoarzt-lanr') && document.getElementById('einrichtung-weiter').textContent === 'Weiter'`), 'der Arzt steht am Konto — fehlt er, lässt er sich in der Einrichtung eintragen, „Weiter“ geht auch ohne')
        await klick('#einrichtung-weiter')
        await bis(`document.querySelector('dialog.einrichtung')?.classList.contains('schritt-3')`, 'Schritt 3 bietet den Upload an')
        pruefe(await js(`!!document.querySelector('dialog.einrichtung #con-dateien')`), 'die CON-Dateien lassen sich gleich in der Einrichtung hochladen')
        await klick('#einrichtung-fertig')
        await bis(`!document.querySelector('dialog.einrichtung')`, 'nach „Später hochladen" ist die Einrichtung geschlossen')
        await warte(300)
        const eingerichtet = JSON.parse(fs.readFileSync(path.join(kontoordner(), 'einstellungen.json'), 'utf8'))
        pruefe(eingerichtet.eingerichtet === true && eingerichtet.profil.region === 'kvwl' && eingerichtet.profil.praxissoftware === 'andere' && eingerichtet.praxisname === 'Praxis Probe am Markt', 'die Einrichtung steht in der Datei')
        pruefe((await js(`document.querySelector('.leistenkopf span').textContent`)) === 'Praxis Probe am Markt', 'der Praxisname steht in der Seitenleiste')
        pruefe((await js(`document.querySelector('.lizenzzeile').title`)).startsWith('Testzeitraum bis'), 'die Lizenz des Testkontos gilt als Testzeitraum')
        pruefe((await js(`document.querySelector('.lizenzzeile').textContent`)) === 'Test: noch 7 Tage', 'die Seitenleiste zählt die 7 Testtage')
        pruefe(/^\d{4}-\d{2}-\d{2}$/.test(lizenzdatei().ersterStart ?? ''), 'der erste Start ist vermerkt')
        await bild('pruefung')

        await knopf('Zifferneingabe')
        await bis(`!!document.getElementById('ziffernsuche')`, 'Zifferneingabe öffnet sich')
        pruefe(await js(`!!document.getElementById('zeitkacheln') && !document.querySelector('.kennzahlen, .tage')`), 'das Quartal steht in Kacheln, die Liste aller Tage nur noch unter „Prüfzeiten GKV“')
        pruefe(await js(`!!document.getElementById('kachel-hochrechnung') && document.getElementById('kachel-hochrechnung').innerText.includes('Hochrechnung Quartalsende')`), 'im laufenden Quartal steht die Hochrechnung auf das Quartalsende')
        await bild('leer')
        // Suchen und in die Auswahl nehmen.
        await tippe('#ziffernsuche', 'Gespräch')
        await bis(`document.querySelectorAll('.trefferknopf').length > 0`, 'die Suche findet Ziffern')
        await bild('suche')
        await tippe('#ziffernsuche', '03230')
        await taste('#ziffernsuche', 'Enter')
        await bis(`document.querySelectorAll('.auswahl li').length === 1`, 'die Eingabetaste nimmt die Ziffer in die Auswahl')
        await klick('.auswahl .zaehler button:last-child')
        await bis(`document.querySelector('.auswahl .zaehler b').textContent === '2'`, 'die Anzahl lässt sich erhöhen')
        // Versichertenpauschale: erst mit Altersklasse eintragbar.
        await tippe('#ziffernsuche', '03000')
        await taste('#ziffernsuche', 'Enter')
        // Ohne Patient wird nichts eingetragen.
        await bis(`document.getElementById('wurzel').innerText.includes('Zum Eintragen fehlt noch der Patient')`, 'ohne Patient sagt die Eingabe, dass er fehlt')
        pruefe(await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '2 Ziffern eintragen').disabled`), 'ohne Patient ist Eintragen gesperrt')
        await bild('ohne-patient')
        // Keine CON-Datei aktiv: nur „+ Neuer Patient“, anonym.
        await knopf('+ Neuer Patient')
        await bis(`document.getElementById('wurzel').innerText.includes('Neuer Patient 1') && document.getElementById('wurzel').innerText.includes('anonym')`, 'ein neuer Patient wird anonym angelegt')
        await knopf('2 Ziffern eintragen')
        await bis(`document.getElementById('wurzel').innerText.includes('bitte das Alter wählen')`, 'ohne Altersklasse wird die 03000 nicht eingetragen')
        await bild('auswahl')
        await js(`[...document.querySelectorAll('.auswahl li')].at(-1).querySelector('button[aria-label$="aus der Auswahl nehmen"]').click()`)
        await knopf('Eintragen')
        await bis(`document.getElementById('wurzel').innerText.includes('1 Ziffer für') && document.getElementById('wurzel').innerText.includes('eingetragen — Neuer Patient 1')`, 'Eintragen meldet Erfolg und nennt den neuen Patienten')
        await warte(300)
        const d = datei()
        pruefe(d.eintraege.length === 1 && d.eintraege[0].gop === '03230' && d.eintraege[0].anzahl === 2, 'der Eintrag steht in der Datei')
        pruefe(d.eintraege[0].patient === 'neu-1' && !JSON.stringify(d).includes('Neuer Patient'), 'der neue Patient steht nur als anonyme Kennung in der Datei')
        await bis(`[...document.querySelectorAll('.treffer .trefferknopf')].some((b) => b.innerText.includes('Neuer Patient 1'))`, 'der neue Patient ist für den nächsten Kontakt wieder wählbar')
        await bild('neuer-patient')
        pruefe((await text()).includes('20 Min.'), 'das Tagesprofil zeigt 20 Minuten')
        await bild('eingetragen')

        // Die Cloud-KI-Frage gibt es nicht mehr — an ihrer Stelle steht der KI-Lotse auf dem Rechner (probe-ki.cjs).
        pruefe(!(await js(`[...document.querySelectorAll('button')].some((b) => b.textContent.includes('KI fragen'))`)), 'den Knopf „KI fragen“ gibt es nicht mehr')
        pruefe(await js(`!!document.getElementById('lotse-schalter')`), 'an seiner Stelle steht der KI-Lotse')

        // ── Lizenz vom Dienst: Umstellungen im Admin kommen per Abgleich ──
        await knopf('Einstellungen')
        await bis(`!!document.getElementById('konto-abgleichen')`, 'die Einstellungen zeigen Lizenz und Kundenkonto')
        pruefe(!(await js(`!!document.getElementById('lizenz-eingabe')`)), 'es gibt kein Feld für einen Lizenzschlüssel')
        await bild('einstellungen')
        await stelleUm(FREMD)
        pruefe(lizenzdatei().schluessel === TEST, 'ein Schlüssel mit fremder Unterschrift wird nicht übernommen')
        await stelleUm(`${OHNE_KI.slice(0, -6)}AAAAAA`)
        pruefe(lizenzdatei().schluessel === TEST, 'ein veränderter Schlüssel wird nicht übernommen')
        await stelleUm(OHNE_KI)
        await bis(`document.getElementById('lizenz').innerText.includes('ZL-PROBE-1') && document.getElementById('lizenz').innerText.includes('KI-Lotse')`, 'die Lizenz kommt an und nennt den KI-Lotsen')
        await stelleUm(MIT_KI)
        await bis(`document.getElementById('lizenz').innerText.includes('ZL-PROBE-2')`, 'eine Umstellung im Admin ersetzt die Lizenz')
        pruefe(lizenzdatei().schluessel === MIT_KI, 'der Schlüssel liegt im Datenordner')
        pruefe(!JSON.stringify(await js(`window.ziffernlotse.lizenz.stand()`)).includes('ZL1-'), 'das Fenster bekommt den Schlüssel nicht zu sehen')
        pruefe(gesehen.ausweise.length === 0, 'an die alte KI-Route des Dienstes geht nichts')
        await bild('lizenz')

        await knopf('Zifferneingabe')
        // Mit einem (erfundenen) CON-Paket: Das Tagesprofil des gewählten Tages kommt aus den CON-Dateien und lässt sich von Hand
        // weiterführen — nur wenn ein Ordner mit den 4 .con-Dateien angegeben ist (probe-dateien.mjs, Ordner paket-tag).
        if (process.env.ZL_PROBE_CON) {
          const dateien = fs.readdirSync(process.env.ZL_PROBE_CON).filter((n) => /\.con$/i.test(n)).map((n) => ({ name: n, bytes: [...fs.readFileSync(path.join(process.env.ZL_PROBE_CON, n))] }))
          // Die Dateien sind eine Stunde alt: Was jetzt eingetragen wird, kann nicht in ihnen stehen.
          await js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(dateien)}.map((d) => ({ name: d.name, geaendert: Date.now() - 3600000, daten: new Uint8Array(d.bytes) })), kommentar: '', aktivieren: true })`)
          await knopf('Prüfung')
          await bis(`document.querySelectorAll('.kachel').length > 0`, 'die Probeabrechnung ist gelesen', 15000)
          await bild('ergebnis')
          await knopf('Zifferneingabe')
          await bis(`(document.getElementById('patientensuche')?.placeholder ?? '').includes('aus der CON-Datei')`, 'die Zifferneingabe rechnet ohne Knopfdruck mit dem aktiven CON-Paket')
          const jetzt = new Date()
          const erster = `${jetzt.getUTCFullYear()}-${String(Math.floor(jetzt.getUTCMonth() / 3) * 3 + 1).padStart(2, '0')}-01`
          await js(`(() => { const f = document.querySelector('input[type=date]'); f.value = '${erster}'; f.dispatchEvent(new Event('change', { bubbles: true })) })()`)
          const profil = () => js(`document.getElementById('tagesprofil').innerText`)
          await bis(`document.getElementById('tagesprofil').innerText.replace(/\\s+/g, ' ').includes('1 Std. 40 Min. von 12 Std.')`, 'der gewählte Tag zeigt sein Tagesprofil aus der CON-Datei (10 × 03230)')
          pruefe((await profil()).includes('CON-Datei') && (await profil()).includes('Tagesprofil ') && (await profil()).includes('1 Std. 40 Min.'), 'Kachel und Liste zeigen den gewählten Tag')
          await bild('tagesprofil-con')
          await tippe('#ziffernsuche', '03230')
          await taste('#ziffernsuche', 'Enter')
          await bis(`document.getElementById('wurzel').innerText.includes('deckt den') && document.getElementById('wurzel').innerText.replace(/\\s+/g, ' ').includes(': Tag 1 Std. 50 Min. von 12 Std.')`, 'die Vorschau rechnet den Eintrag auf den Tag der CON-Datei auf')
          await knopf('+ Neuer Patient')
          await knopf('Eintragen')
          await bis(`document.getElementById('tagesprofil').innerText.replace(/\\s+/g, ' ').includes('1 Std. 50 Min. von 12 Std.')`, 'der Eintrag von Hand führt den Tag weiter')
          await bild('tagesprofil-weitergefuehrt')
          await warte(300)
          const mit = datei()
          pruefe(Object.keys(mit.abrechnung).length === 0, 'aus den CON-Dateien wird nichts in die Zifferneingabe kopiert')
          pruefe(mit.eintraege.every((e) => typeof e.eingetragenAm === 'string'), 'jeder Eintrag trägt seinen Zeitpunkt')
          await js(`document.querySelector('#tagesprofil button[aria-label^="03230"]').click()`)
          await bis(`document.getElementById('tagesprofil').innerText.replace(/\\s+/g, ' ').includes('1 Std. 40 Min. von 12 Std.')`, 'Löschen nimmt den Eintrag wieder heraus')

          // Gleichnamige: zwei „Gleichname, Probe“ stehen einzeln da, mit Geburtsdatum, und lassen sich einzeln wählen.
          await tippe('#patientensuche', 'Gleichname')
          await bis(`document.querySelectorAll('.treffer .trefferknopf.gleichnamig').length === 2`, 'beide Gleichnamigen stehen als eigene, markierte Treffer da')
          const gleiche = await js(`[...document.querySelectorAll('.treffer .trefferknopf.gleichnamig')].map((b) => b.innerText).join('|')`)
          pruefe(gleiche.includes('geb. 01.02.1960') && gleiche.includes('geb. 01.07.1985') && gleiche.indexOf('1960') < gleiche.indexOf('1985'), 'die Treffer nennen das Geburtsdatum, ältere zuerst')
          pruefe(gleiche.includes('am Geburtsdatum unterscheiden'), 'die Treffer weisen auf den gleichen Namen hin')
          await bild('gleichnamige')
          await tippe('#patientensuche', 'Gleichname 1985')
          await bis(`document.querySelectorAll('.treffer .trefferknopf').length === 1`, 'Name mit Geburtsjahr findet nur die eine Person')
          await klick('.treffer .trefferknopf')
          await bis(`document.getElementById('wurzel').innerText.includes('Gleichname, Probe (geb. 01.07.1985)')`, 'die gewählte Person steht mit Geburtsdatum da')
          await knopf('✕ anderen wählen')

          // Höchstzahlen mit gewählter Person: Erfunden1 hat die Versichertenpauschale am Ersten schon in der CON-Datei.
          await tippe('#patientensuche', 'Erfunden1')
          await bis(`[...document.querySelectorAll('.treffer .trefferknopf')].some((b) => b.innerText.includes('Erfunden1'))`, 'die Personensuche findet den Patienten aus der CON-Datei')
          await js(`[...document.querySelectorAll('.treffer .trefferknopf')].find((b) => b.innerText.includes('Erfunden1')).click()`)
          await bis(`document.getElementById('wurzel').innerText.includes('anderen wählen')`, 'der Patient ist gewählt')
          // Vorschläge aus der Vorgeschichte: Erfunden1 ist über 60, eine Pneumokokken-Impfung steht in keinem Quartal.
          await bis(`[...document.querySelectorAll('.vorschlaege .trefferknopf')].some((b) => b.innerText.includes('89119'))`, 'zum gewählten Patienten erscheinen Vorschläge aus seinen Quartalen')
          pruefe((await js(`document.querySelector('.vorschlaege').innerText`)).includes('keine Feststellung'), 'die Vorschläge sagen, dass sie Hinweise sind')
          await bild('vorschlaege')
          await js(`[...document.querySelectorAll('.vorschlaege .trefferknopf')].find((b) => b.innerText.includes('89119')).click()`)
          await bis(`[...document.querySelectorAll('.auswahl li')].some((li) => li.innerText.includes('89119'))`, 'ein Klick nimmt den Vorschlag in die Auswahl')
          pruefe(!(await js(`[...document.querySelectorAll('.vorschlaege .trefferknopf')].some((b) => b.innerText.includes('89119'))`)), 'was in der Auswahl ist, wird nicht mehr vorgeschlagen')
          await js(`[...document.querySelectorAll('.auswahl li')].find((li) => li.innerText.includes('89119')).querySelector('button[aria-label$="aus der Auswahl nehmen"]').click()`)
          await bis(`document.querySelectorAll('.auswahl li').length === 0`, 'der Vorschlag lässt sich wieder herausnehmen')
          await tippe('#ziffernsuche', '03000')
          await taste('#ziffernsuche', 'Enter')
          await bis(`document.getElementById('wurzel').innerText.includes('Höchstzahl erreicht')`, 'eine zweite Versichertenpauschale im Quartal wird mit Meldung gesperrt')
          pruefe((await js(`document.querySelectorAll('.auswahl li').length`)) === 0, 'die gesperrte Ziffer kommt nicht in die Auswahl')
          await bild('hoechstzahl-gesperrt')
          await tippe('#ziffernsuche', '03230')
          await taste('#ziffernsuche', 'Enter')
          await knopf('Eintragen')
          await bis(`document.getElementById('wurzel').innerText.includes('eingetragen — Erfunden1, Probe (geb. 01.01.1950)')`, 'der Eintrag nennt den Patienten')
          await warte(300)
          pruefe(datei().eintraege.some((e) => e.gop === '03230' && e.patient === '1'), 'der Eintrag trägt die Patientennummer')
          await js(`document.querySelector('#tagesprofil button[aria-label^="03230"]').click()`)
          await knopf('Heute')
        }

        // Einstellungen: Reihenfolge der Reiter ändern, Leiste schmal — beides landet in der Datei.
        const reiterfolge = () => js(`[...document.querySelectorAll('.seitenleiste nav .reiter')].map((b) => b.textContent.trim()).join(',')`)
        pruefe((await reiterfolge()) === 'Dateiupload,Prüfung,Fällig-Liste,Vorhaltepauschale,Prüfzeiten GKV,Zifferneingabe,Bilanz,Regelwerk', 'die Seitenleiste zeigt die Reiter in der Standardfolge')
        await knopf('Einstellungen')
        await bis(`!!document.getElementById('hoch-ziffern')`, 'die Einstellungen öffnen sich')
        // Die Zifferneingabe steht im Standard an sechster Stelle: fünfmal nach oben.
        for (let i = 0; i < 5; i++) {
          await klick('#hoch-ziffern')
          await warte(150)
        }
        await bis(`document.querySelector('.seitenleiste nav .reiter').textContent.trim() === 'Zifferneingabe'`, 'Zifferneingabe rückt in der Seitenleiste nach oben')
        await klick('#zeigen-regelwerk')
        await bis(`document.querySelectorAll('.seitenleiste nav .reiter').length === 7`, 'ein ausgeblendeter Reiter verschwindet aus der Leiste')
        await js(`(() => { const s = document.getElementById('startreiter'); s.value = 'ziffern'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
        await klick('#schmal')
        await bis(`document.querySelector('.rahmen').classList.contains('schmal')`, 'die Seitenleiste wird schmal')
        await klick('#update-suchen')
        await bis(`document.getElementById('wurzel').innerText.includes('auf dem neuesten Stand')`, '„Nach Updates suchen" antwortet')
        await bild('einstellungen-geaendert')
        await warte(300)
        const gespeichert = JSON.parse(fs.readFileSync(path.join(kontoordner(), 'einstellungen.json'), 'utf8'))
        pruefe(gespeichert.reihenfolge.join() === 'ziffern,dateiupload,pruefung,faellig,vorhaltepauschale,pruefzeiten,bilanz,regelwerk' && gespeichert.ausgeblendet.join() === 'regelwerk' && gespeichert.schmal === true && gespeichert.start === 'ziffern', 'die Einstellungen stehen in der Datei')

        // Das Fenster selbst hat weiter kein Netz.
        const netz = await js(`fetch(${JSON.stringify(process.env.ZL_DIENST_PROBE + '/api/programm/ki')}).then(() => 'offen', () => 'zu')`)
        pruefe(netz === 'zu', 'das Fenster selbst erreicht den Dienst nicht')
      }
    } catch (e) {
      pruefe(false, `Ablauf ohne Ausnahme (${e instanceof Error ? e.message : e})`)
    }

    console.log(fehler.length === 0 ? 'PROBE ZIFFERN: in Ordnung' : `PROBE ZIFFERN: GESCHEITERT — ${fehler.join('; ')}`)
    app.exit(fehler.length === 0 ? 0 : 1)
  })
})
