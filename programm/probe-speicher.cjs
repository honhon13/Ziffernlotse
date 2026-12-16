'use strict'

/**
 * Probe im echten Fenster — nur für Entwicklung und Bau:
 *   - gespeicherte CON-Pakete: zwei Versionen, gleiche Quartalsdateien einmal, Neustart, Speichern abschalten
 *   - Zifferneingabe: unzulässige Auswahlen werden verhindert, mit Grund
 *   - neuer EBM: Leiste, Laden von selbst beim Start (einmal am Tag), Hinweis nach dem Wechsel
 *
 *   ZL_PROBE_ORDNER=<leerer Ordner> ZL_PROBE_PHASE=1|2|3 npx electron probe-speicher.cjs
 *
 * Drei Starts mit demselben Datenordner. Alle Scheine und Namen sind erfunden
 * (`testhilfe.ts`); der Datenordner ist ein eigener, nie der des Programms.
 */

const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

// Um die Anmeldung geht es hier nicht: ohne Kundenkonto, wie ein Bau ohne Dienst (`probe-konto.cjs` prüft sie).
process.env.ZL_PROBE_OHNE_KONTO = '1'

const phase = Number(process.env.ZL_PROBE_PHASE || 1)
const ordner = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-speicher-'))
app.setPath('userData', ordner)
if (phase === 1) process.env.ZL_PROBE_SELBST = '1'

// Erfundene Probeabrechnungen aus dem Testwerkzeug der Anwendung — in einem eigenen Lauf von Node erzeugt.
const vorlagen = fs.mkdtempSync(path.join(os.tmpdir(), 'zl-vorlagen-'))
if (phase === 1) require('node:child_process').execFileSync('node', [path.join(__dirname, 'probe-dateien.mjs'), vorlagen], { stdio: 'inherit' })
const paketdateien = (name) => fs.readdirSync(path.join(vorlagen, name)).sort().map((n) => ({ name: n, bytes: [...fs.readFileSync(path.join(vorlagen, name, n))] }))

// In Phase 1 bietet der Dienst eine neuere Version mit neuerem EBM an.
const dienst = http.createServer((anfrage, antwort) => {
  antwort.setHeader('Content-Type', 'application/json')
  if (anfrage.url === '/api/programm/version') {
    const eine = { bytes: 50_000_000, sha256: 'a'.repeat(64) }
    return antwort.end(JSON.stringify(phase === 1 ? { version: '999.1.1', dateien: { windows: eine, mac: eine }, ebm: { stand: '1/2099', erstellt: '02.01.2099' } } : { version: null, dateien: {}, ebm: null }))
  }
  antwort.statusCode = 404
  antwort.end('{}')
})

const fehler = []
const pruefe = (bedingung, was) => {
  console.log(`${bedingung ? 'gut ' : 'FEHLT'}: ${was}`)
  if (!bedingung) fehler.push(was)
}
const warte = (ms) => new Promise((fertig) => setTimeout(fertig, ms))

// Phase 2: so tun, als hätte das Programm zuletzt einen älteren EBM gezeigt.
if (phase === 2) {
  const e = path.join(ordner, 'einstellungen.json')
  fs.writeFileSync(e, JSON.stringify({ ...JSON.parse(fs.readFileSync(e, 'utf8')), ebmGesehen: '3/2020|01.07.2020' }))
}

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
    const text = () => js(`document.getElementById('wurzel').innerText`)
    const knopf = (titel) => js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(titel)}).click()`)
    /** Ein CON-Paket über den Reiter „Dateiupload" hochladen. */
    const ladeHoch = async (paket, aktivieren) => {
      await knopf('Dateiupload')
      await bis(`!!document.getElementById('con-dateien')`, 'der Reiter „Dateiupload" ist offen')
      await js(`(() => { const feld = document.getElementById('con-dateien'); const dt = new DataTransfer(); for (const d of ${JSON.stringify(paketdateien(paket))}) dt.items.add(new File([new Uint8Array(d.bytes)], d.name)); feld.files = dt.files; feld.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await warte(200)
      await js(`(() => { const k = document.getElementById('paket-aktivieren'); if (k.checked !== ${aktivieren}) k.click() })()`)
      await js(`document.getElementById('paket-hochladen').click()`)
      await bis(`!!document.getElementById('upload-erfolg')`, `${paket} ist hochgeladen`)
    }
    const zeilen = () => js(`document.getElementById('aktive-version')?.innerText ?? ''`)
    const bestand = () => {
      try {
        return JSON.parse(fs.readFileSync(path.join(ordner, 'pakete', 'bestand.json'), 'utf8'))
      } catch {
        return { pakete: [] }
      }
    }
    const abgelegt = () => {
      try {
        return fs.readdirSync(path.join(ordner, 'pakete', 'dateien')).filter((n) => n.endsWith('.dat'))
      } catch {
        return []
      }
    }
    const tippe = (auswahl, wert) => js(`(() => { const f = document.querySelector(${JSON.stringify(auswahl)}); f.value = ${JSON.stringify(wert)}; f.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    const ziffer = async (gop) => {
      await tippe('#ziffernsuche', gop)
      await js(`document.querySelector('#ziffernsuche').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`)
      await warte(250)
    }
    const auswahl = () => js(`[...document.querySelectorAll('.auswahl li')].map((l) => l.querySelector('.ziffer').textContent + '×' + l.querySelector('.zaehler b').textContent).join(',')`)
    const meldung = () => js(`document.querySelector('.karte.eintragen .fehler')?.innerText ?? ''`)

    try {
      if (phase === 1) {
        // Neuer EBM in der angebotenen Version: Leiste sagt es, und das Programm beginnt von selbst zu laden.
        await bis(`/Neuer EBM 1\\/2099/.test(document.querySelector('.aktualisierung')?.innerText ?? '')`, 'die Leiste nennt den neuen EBM')
        await bis(`/wird geladen|wird installiert|nicht von selbst installieren/.test(document.querySelector('.aktualisierung')?.innerText ?? '')`, 'ein neuer EBM wird beim Start von selbst geladen', 12000)
        pruefe(fs.existsSync(path.join(ordner, 'aktualisierung.json')), 'der Versuch ist vermerkt')

        // CON-Pakete: zwei Versionen, die zweite gleich aktiv; auf der Platte jede Quartalsdatei nur einmal.
        await ladeHoch('paket-v1', true)
        pruefe(bestand().pakete.length === 1, 'die erste Version ist auf der Platte gespeichert')
        await ladeHoch('paket-v2', true)
        await warte(300)
        pruefe(bestand().pakete.map((p) => p.status).join() === 'archiviert,aktiv', 'die zweite Version ist aktiv, die erste archiviert')
        const dateien = abgelegt()
        pruefe(dateien.length === 5, `drei gleiche Quartalsdateien liegen nur einmal da (${dateien.length} Dateien)`)
        pruefe(dateien.every((n) => !/Z0100|CON/.test(n)), 'die Dateinamen auf der Platte verraten nichts')
        const klartext = dateien.some((n) => fs.readFileSync(path.join(ordner, 'pakete', 'dateien', n)).includes('Erfunden1'))
        pruefe(klartext === (process.platform !== 'win32'), 'unter Windows liegen die Dateien verschlüsselt')
        if (process.platform !== 'win32') pruefe(dateien.every((n) => (fs.statSync(path.join(ordner, 'pakete', 'dateien', n)).mode & 0o077) === 0), 'nur das eigene Konto darf die Dateien lesen')

        // Zifferneingabe: nur zulässige Auswahlen.
        await knopf('Zifferneingabe')
        await bis(`!!document.getElementById('ziffernsuche')`, 'Zifferneingabe öffnet sich')
        await ziffer('03003')
        await ziffer('03004')
        pruefe((await auswahl()) === '03003×1' && (await meldung()).includes('nicht übernommen'), 'eine zweite Versichertenpauschale wird verhindert — mit Grund')
        await ziffer('13250')
        pruefe((await auswahl()) === '03003×1' && (await meldung()).includes('Kapitel 13'), 'eine Ziffer einer anderen Fachgruppe wird verhindert')
        await ziffer('03999')
        pruefe((await meldung()).includes('gibt es im EBM'), 'eine Ziffer, die es nicht gibt, wird verhindert')
        await ziffer('33042')
        await ziffer('33043')
        pruefe((await auswahl()) === '03003×1,33042×1' && (await meldung()).includes('getrennt eintragen'), 'ein Ausschluss für dieselbe Sitzung wird verhindert — mit dem Ausweg')
        await ziffer('02300')
        await js(`[...document.querySelectorAll('.auswahl li')].at(-1).querySelector('.zaehler button:last-child').click()`)
        await warte(250)
        pruefe((await auswahl()).endsWith('02300×1') && (await meldung()).includes('02300'), 'mehr als die Höchstzahl wird verhindert')
        await tippe('#ziffernsuche', '13250')
        await warte(250)
        pruefe(await js(`!document.querySelector('.trefferknopf') && /Kapitel 13/.test(document.querySelector('.karte.eintragen').innerText)`), 'die Suche bietet eine gesperrte Ziffer nicht an und nennt den Grund')
        await tippe('#ziffernsuche', '')
        // Ohne Patient wird nichts eingetragen: ein neuer, anonymer.
        await knopf('+ Neuer Patient')
        await bis(`document.getElementById('wurzel').innerText.includes('Neuer Patient 1')`, 'ein neuer Patient ist gewählt')
        await knopf('3 Ziffern eintragen')
        await bis(`document.getElementById('wurzel').innerText.includes('3 Ziffern für')`, 'die zulässige Auswahl lässt sich eintragen')
      }

      if (phase === 2) {
        await bis(`document.getElementById('aktive-version')?.dataset.quartale === '4' && /_v02_/.test(document.getElementById('aktive-version')?.innerText ?? '')`, 'die gespeicherten Versionen sind nach dem Neustart wieder da, v02 aktiv')
        pruefe(/geprüft wird 3\/2026/.test(await zeilen()), 'geprüft wird wieder das jüngste Quartal')
        pruefe(!(await text()).includes('Neuer EBM 1/2099'), 'ohne Angebot gibt es keine Update-Leiste')
        await bis(`/Neuer EBM geladen/.test(document.querySelector('.aktualisierung.ebm')?.innerText ?? '')`, 'nach dem Wechsel meldet das Programm den neuen EBM')
        await js(`document.getElementById('ebm-verstanden').click()`)
        await bis(`!document.querySelector('.aktualisierung.ebm')`, '„Verstanden" nimmt den Hinweis weg')
        await warte(300)
        pruefe(!JSON.parse(fs.readFileSync(path.join(ordner, 'einstellungen.json'), 'utf8')).ebmGesehen.startsWith('3/2020'), 'der gezeigte EBM ist vermerkt')
        // Speichern abschalten: Die Dateien auf der Platte verschwinden, die geladenen bleiben bis zum Schließen.
        await knopf('Einstellungen')
        await bis(`!!document.getElementById('abrechnungen-speichern')`, 'die Einstellungen zeigen den Schalter für die Probeabrechnungen')
        await js(`document.getElementById('abrechnungen-speichern').click()`)
        await warte(500)
        pruefe(!fs.existsSync(path.join(ordner, 'pakete')), 'Abschalten löscht die gespeicherten Dateien')
        await knopf('Prüfung')
        await bis(`document.getElementById('aktive-version')?.dataset.quartale === '4' && document.getElementById('wurzel').innerText.includes('werden nicht gespeichert')`, 'die Versionen bleiben bis zum Schließen — und das Programm sagt es')
        // Wieder einschalten: Was nur im Arbeitsspeicher lag, kommt zurück auf die Platte — dann für Phase 3 wieder aus.
        await knopf('Einstellungen')
        await bis(`!!document.getElementById('abrechnungen-speichern')`, 'die Einstellungen sind wieder offen')
        await js(`document.getElementById('abrechnungen-speichern').click()`)
        await warte(700)
        pruefe(bestand().pakete.length === 2 && abgelegt().length === 5, 'Einschalten legt die Versionen samt Dateien wieder auf die Platte')
        await js(`document.getElementById('abrechnungen-speichern').click()`)
        await warte(500)
        pruefe(!fs.existsSync(path.join(ordner, 'pakete')), 'und Ausschalten nimmt sie wieder weg')
      }

      if (phase === 3) {
        await warte(600)
        pruefe((await js(`!document.getElementById('aktive-version')`)) && (await js(`!!document.getElementById('keine-version')`)), 'nach dem Abschalten ist beim nächsten Start nichts geladen')
        pruefe(!(await js(`!!document.querySelector('.aktualisierung.ebm')`)), 'der EBM-Hinweis kommt nicht wieder')
      }
    } catch (e) {
      pruefe(false, `Ablauf ohne Ausnahme (${e instanceof Error ? e.message : e})`)
    }

    try {
      fs.rmSync(vorlagen, { recursive: true, force: true })
    } catch {
      /* Aufräumen ist Nebensache. */
    }
    console.log(fehler.length === 0 ? 'PROBE SPEICHER: in Ordnung' : `PROBE SPEICHER: GESCHEITERT — ${fehler.join('; ')}`)
    app.exit(fehler.length === 0 ? 0 : 1)
  })
})
