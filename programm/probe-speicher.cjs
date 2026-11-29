'use strict'

/**
 * Probe im echten Fenster — nur für Entwicklung und Bau:
 *   - gespeicherte Probeabrechnungen: neuere Fassung ersetzt, ältere wird nicht übernommen, Neustart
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

const phase = Number(process.env.ZL_PROBE_PHASE || 1)
const ordner = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-speicher-'))
app.setPath('userData', ordner)
if (phase === 1) process.env.ZL_PROBE_SELBST = '1'

// Erfundene Probeabrechnungen aus dem Testwerkzeug der Anwendung — in einem eigenen Lauf von Node erzeugt.
const vorlagen = fs.mkdtempSync(path.join(os.tmpdir(), 'zl-vorlagen-'))
if (phase === 1) require('node:child_process').execFileSync('node', [path.join(__dirname, 'probe-dateien.mjs'), vorlagen], { stdio: 'inherit' })
const datei = (name) => [...fs.readFileSync(path.join(vorlagen, name))]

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
    const lade = async (name, bytes) => {
      await js(`(() => { const feld = document.querySelector('input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(${JSON.stringify(bytes)})], ${JSON.stringify(name)})); feld.files = dt.files; feld.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await warte(900)
    }
    const zeilen = () => js(`[...document.querySelectorAll('.karte.dateien tbody tr')].map((z) => z.innerText.replace(/\\s+/g, ' ')).join(' || ')`)
    const liste = () => {
      try {
        return JSON.parse(fs.readFileSync(path.join(ordner, 'abrechnungen', 'liste.json'), 'utf8')).dateien.map((d) => d.name).sort()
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

        // Probeabrechnungen: neuere Fassung ersetzt, ältere wird nicht übernommen.
        const alt = datei('alt.CON')
        const neu = datei('neu.CON')
        await lade('Z0100_20.11.2026_09.00.CON', alt)
        pruefe((await zeilen()).includes('20.11.2026, 09:00'), 'die Tabelle zeigt den Stand der Datei aus ihrem Namen')
        pruefe(liste().join() === 'Z0100_20.11.2026_09.00.CON', 'die Datei ist auf der Platte gespeichert')
        await lade('Z0100_27.11.2026_13.41.CON', neu)
        pruefe((await zeilen()).includes('27.11.2026, 13:41') && !(await zeilen()).includes('20.11.2026'), 'die neuere Fassung ersetzt die ältere')
        pruefe((await text()).includes('ersetzt die vom 20.11.2026, 09:00'), 'das Programm sagt, was ersetzt wurde')
        await warte(400)
        pruefe(liste().join() === 'Z0100_27.11.2026_13.41.CON', 'auf der Platte liegt nur noch die neuere')
        await lade('Z0100_20.11.2026_09.00.CON', alt)
        pruefe((await text()).includes('ist älter als die vorhandene Fassung') && (await zeilen()).includes('27.11.2026, 13:41'), 'eine ältere Fassung wird nicht übernommen')
        await lade('Z0100_05.10.2026_08.00.CON', datei('q3.CON'))
        await warte(400)
        pruefe(liste().length === 2 && (await zeilen()).includes('Vorgeschichte'), 'ein weiteres Quartal kommt dazu')
        const abgelegt = fs.readdirSync(path.join(ordner, 'abrechnungen')).filter((n) => n.endsWith('.dat'))
        pruefe(abgelegt.length === 2 && abgelegt.every((n) => !/Z0100|CON/.test(n)), 'die Dateinamen auf der Platte verraten nichts')
        const klartext = abgelegt.some((n) => fs.readFileSync(path.join(ordner, 'abrechnungen', n)).includes('Erfundenneu'))
        pruefe(klartext === (process.platform !== 'win32'), 'unter Windows liegen die Dateien verschlüsselt')
        if (process.platform !== 'win32') pruefe(abgelegt.every((n) => (fs.statSync(path.join(ordner, 'abrechnungen', n)).mode & 0o077) === 0), 'nur das eigene Konto darf die Dateien lesen')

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
        await knopf('3 Ziffern eintragen')
        await bis(`document.getElementById('wurzel').innerText.includes('3 Ziffern für')`, 'die zulässige Auswahl lässt sich eintragen')
      }

      if (phase === 2) {
        await bis(`document.querySelectorAll('.karte.dateien tbody tr').length === 2`, 'die gespeicherten Probeabrechnungen sind nach dem Neustart wieder da')
        pruefe(/4\/2026 .*wird geprüft/.test(await zeilen()), 'geprüft wird wieder das jüngste Quartal')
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
        pruefe(!fs.existsSync(path.join(ordner, 'abrechnungen')), 'Abschalten löscht die gespeicherten Dateien')
        await knopf('Prüfung')
        pruefe((await js(`document.querySelectorAll('.karte.dateien tbody tr').length`)) === 2 && (await text()).includes('werden nicht gespeichert'), 'die geladenen bleiben bis zum Schließen — und das Programm sagt es')
      }

      if (phase === 3) {
        await warte(600)
        pruefe((await js(`document.querySelectorAll('.karte.dateien tbody tr').length`)) === 0, 'nach dem Abschalten ist beim nächsten Start nichts geladen')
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
