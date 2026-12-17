'use strict'

/**
 * Abnahme des Reiters „Vorhaltepauschale" im echten Fenster: Ein erfundenes
 * CON-Paket (1/2026 – 4/2026) wird über die Schnittstelle hochgeladen und
 * aktiviert; der Reiter zeigt die zehn Kriterien des jüngsten Quartals.
 *
 *   ZL_PROBE_ORDNER=<leerer Ordner> npx electron probe-vorhalte.cjs
 *   (mit ZL_PROBE_BILDER=<Ordner> zusätzlich Bilder)
 *
 * Alle Scheine und Namen sind erfunden (`testhilfe.ts`).
 */

const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

// Um die Anmeldung geht es hier nicht: ohne Kundenkonto, wie ein Bau ohne Dienst (`probe-konto.cjs` prüft sie).
process.env.ZL_PROBE_OHNE_KONTO = '1'

const ordner = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-vorhalte-'))
app.setPath('userData', ordner)

// ── Erfundenes Paket: 100 Patienten je Quartal ──────────────────────────────
const werkzeug = path.join(ordner, '..', `${path.basename(ordner)}-testhilfe.cjs`)
require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '..', 'kern', 'kvabrechnung', 'testhilfe.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: werkzeug, logLevel: 'silent' })
const { baueTestdatei } = require(werkzeug)
const tagIm = (q) => `${q.slice(0, 4)}-${String((Number(q.slice(5)) - 1) * 3 + 2).padStart(2, '0')}-03`
/** Je Patient nr: Versichertenpauschale, dazu je nach Nummer Kriteriumsleistungen. */
const leistungenVon = (nr, q) => {
  const g = ['03000']
  if (nr <= 6) g.push('01410') // 6 % Besuche → erfüllt
  if (nr <= 9) g.push('03360') // 9 % Geriatrie …
  if (nr >= 10 && nr <= 12) g.push(q === '2026-4' ? '91501' : '91523') // … in 4/2026 mit Palliativvertrag 12 % → erfüllt; Wegegeld zählt nicht
  if (nr <= 12) g.push('89111') // 12 Impfungen → in 4/2026 weit entfernt (Ziel 25 %), sonst erfüllt
  if (nr === 13) g.push('89801') // private Reiseimpfung (Satzung): zählt nicht
  if (nr === 14) g.push('88345A') // COVID-19: zählt
  if (nr === 15) g.push('89105V') // Hepatitis A, berufliche Indikation: zählt
  if (nr <= 3) g.push('33012') // 3 % Ultraschall → erfüllt
  if (nr === 1 && q === '2026-4') g.push('99305') // Qualitätszirkel
  return g
}
const quartale = ['2026-1', '2026-2', '2026-3', '2026-4']
const dateien = quartale.map((q) => ({
  name: `Z01${q.replace('-', 'Q')}.CON`,
  bytes: [...Buffer.from(baueTestdatei(Array.from({ length: 100 }, (_, i) => ({ patientennummer: String(i + 1), name: `Erfunden${i + 1}`, vorname: 'Probe', quartal: q, geburtsdatum: '1950-01-01', leistungen: leistungenVon(i + 1, q).map((gop) => ({ datum: tagIm(q), gop })), diagnosen: [['J06.9', 'G']] }))), 'latin1')],
}))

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

dienst.listen(0, '127.0.0.1', () => {
  process.env.ZL_DIENST_PROBE = `http://127.0.0.1:${dienst.address().port}`
  require('./main.cjs')

  app.whenReady().then(async () => {
    await warte(1800)
    const fenster = BrowserWindow.getAllWindows()[0]
    fenster.setSize(1280, 1000)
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
      await warte(300)
      fs.mkdirSync(process.env.ZL_PROBE_BILDER, { recursive: true })
      fs.writeFileSync(path.join(process.env.ZL_PROBE_BILDER, `${name}.png`), (await fenster.webContents.capturePage()).toPNG())
    }
    const reiter = (titel) => js(`[...document.querySelectorAll('.seitenleiste .reiter')].find((b) => b.textContent.trim() === ${JSON.stringify(titel)}).click()`)
    const zeile = (nr) => js(`(() => { const z = document.querySelector('tr[data-kriterium="${nr}"]'); return z ? { klasse: z.className, text: z.innerText } : null })()`)
    if (await js(`!!document.querySelector('dialog.einrichtung[open]')`)) {
      await js(`document.getElementById('einrichtung-verstanden').click()`)
      await js(`(() => { for (let i = 0; i < 3 && document.getElementById('einrichtung-weiter'); i++) document.getElementById('einrichtung-weiter').click(); document.getElementById('einrichtung-fertig').click() })()`)
      await warte(300)
    }

    try {
      pruefe(await js(`[...document.querySelectorAll('.seitenleiste .reiter')].some((b) => b.textContent.trim() === 'Vorhaltepauschale')`), 'die Seitenleiste hat den Reiter „Vorhaltepauschale"')
      await reiter('Vorhaltepauschale')
      await bis(`!!document.getElementById('vp-ohne-version')`, 'ohne aktive Version: Hinweis und Weg zum Dateiupload')

      const a = await js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(dateien)}.map((d) => ({ name: d.name, geaendert: Date.now(), daten: new Uint8Array(d.bytes) })), kommentar: '', aktivieren: true })`)
      pruefe(a.ok, `Paket hochgeladen und aktiv (${a.meldung ?? ''})`)
      await reiter('Prüfung')
      await warte(500)
      await reiter('Vorhaltepauschale')
      await bis(`!!document.getElementById('vp-kriterien')`, 'die Kriterientabelle erscheint')
      pruefe((await js(`document.querySelector('.vp-quartale [aria-pressed="true"]').textContent`)) === '4/2026', 'gewählt ist das jüngste Quartal der aktiven Version')
      const kopf = await js(`document.getElementById('vp-kopf').innerText`)
      // Besuche, Geriatrie (mit Palliativvertrag), Ultraschall, Zusammenarbeit (99305) = 4 → 03041
      pruefe(/Aktuell 4 von 10 Kriterien erfüllt/.test(kopf) && /03041/.test(kopf), `Kopf: 4 von 10, Zuschlag 03041 (${kopf.replace(/\n/g, ' | ')})`)
      const k1 = await zeile(1)
      pruefe(k1.klasse.includes('vp-erfuellt') && k1.text.includes('6 %') && k1.text.includes('5 %'), 'Besuche: 6 % von 5 %, erfüllt')
      pruefe(/\+1\s+Besuch über dem Ziel/.test(k1.text), `Besuche: 1 Besuch über dem Ziel (${k1.text.replace(/\n/g, ' | ')})`)
      const k2 = await zeile(2)
      pruefe(k2.klasse.includes('vp-erfuellt') && k2.text.includes('12 %') && (await js(`document.querySelector('tr[data-kriterium="2"] details.vp-ziffern').textContent`)).includes('91501'), 'Geriatrie/Palliativ in 4/2026: 12 % mit Palliativvertrag, erfüllt')
      const k4 = await zeile(4)
      pruefe(k4.klasse.includes('vp-fern') && k4.text.includes('14 %') && k4.text.includes('25 %'), 'Impfungen in 4/2026: 14 % (mit COVID-19 und beruflicher Indikation, ohne private Reiseimpfung) von 25 %, weit entfernt')
      const folge = await js(`[...document.querySelectorAll('#vp-kriterien tbody tr')].map((z) => z.classList.contains('vp-erfuellt'))`)
      pruefe(folge.length === 10 && folge.indexOf(true) > 0 && !folge.slice(folge.indexOf(true)).includes(false), `offene Kriterien stehen vor den erfüllten (${folge.map((e) => (e ? 'e' : 'o')).join('')})`)
      pruefe((await js(`document.querySelectorAll('#vp-kriterien details.vp-ziffern:not([open])').length`)) === 8, 'die Ziffernlisten sind eingeklappt')
      pruefe(/−11\s+Impfungen fehlen noch/.test(k4.text), 'Impfungen in 4/2026: 11 Impfungen fehlen noch')
      pruefe((await zeile(9)).klasse.includes('vp-erfuellt') && (await zeile(9)).text.includes('99305'), 'Zusammenarbeit: erfüllt über die 99305')
      pruefe((await zeile(10)).klasse.includes('vp-offen'), 'Sprechzeiten: nicht angegeben')
      await bild('vorhaltepauschale-4-2026')

      // Die Angaben der Praxis stehen nur in den Einstellungen; der Reiter zeigt sie und führt dorthin.
      pruefe(await js(`!document.querySelector('#vp-kriterien input, #vp-praxisgroesse input')`), 'im Reiter gibt es kein Eingabefeld für die Angaben der Praxis')
      await js(`document.getElementById('vp-sprechzeiten-aendern').click()`)
      await bis(`document.activeElement?.id === 'praxis-sprechzeiten'`, '„Ändern“ führt in die Einstellungen, an den Schalter für die Sprechzeiten')
      await js(`document.getElementById('praxis-sprechzeiten').click()`)
      await warte(300)
      pruefe(JSON.parse(fs.readFileSync(path.join(ordner, 'einstellungen.json'), 'utf8')).praxisangaben?.sprechzeiten === true, 'die Angabe steht in einstellungen.json')
      await reiter('Vorhaltepauschale')
      await bis(`/Aktuell 5 von 10/.test(document.getElementById('vp-kopf').innerText)`, 'die Sprechzeiten aus den Einstellungen zählen als Kriterium')

      await js(`[...document.querySelectorAll('.vp-quartale .knopf')].find((b) => b.textContent === '3/2026').click()`)
      await bis(`(document.querySelector('tr[data-kriterium="4"]')?.className ?? '').includes('vp-erfuellt')`, 'in 3/2026 reichen 12 % Impfungen (Ziel 7 %)')
      pruefe((await zeile(9)).klasse.includes('vp-offen'), 'in 3/2026 steht keine 99305')
      const k2q3 = await zeile(2)
      pruefe(k2q3.klasse.includes('vp-knapp') && /−3\s+Leistungen fehlen noch/.test(k2q3.text), 'in 3/2026 Geriatrie knapp: Wegegeld 91523 zählt nicht, es fehlen 3')
      await js(`document.getElementById('vp-hausaerzte-aendern').click()`)
      await bis(`document.activeElement?.id === 'praxis-hausaerzte'`, '„Ändern“ führt an das Feld für die Zahl der Hausärzte')
      await js(`document.getElementById('praxis-hausaerzte').value = '2'; document.getElementById('praxis-hausaerzte').dispatchEvent(new Event('change'))`)
      await warte(300)
      await reiter('Vorhaltepauschale')
      await bis(`/in der Praxis: 2 /.test(document.getElementById('vp-hausaerzte').innerText) && /−13 Punkte/.test(document.getElementById('vp-praxisgroesse').innerText)`, 'Praxisgröße: zwei Hausärzte aus den Einstellungen, unter 400 Fälle je Hausarzt → −13 Punkte')
      pruefe(/fehlen noch 699 Behandlungsfälle/.test(await js(`document.getElementById('vp-faelle-fehlen')?.innerText ?? ''`)), 'Praxisgröße: bis der Abschlag entfällt, fehlen 699 Behandlungsfälle')
      await bild('vorhaltepauschale-3-2026')

      // Versionswechsel: Ein zweites Paket mit anderen Zahlen wird aktiv — der Reiter rechnet neu und springt auf dessen jüngstes Quartal.
      const zweite = quartale.map((q) => ({
        name: `Z02${q.replace('-', 'Q')}.CON`,
        bytes: [...Buffer.from(baueTestdatei(Array.from({ length: 50 }, (_, i) => ({ patientennummer: String(i + 1), name: `Anders${i + 1}`, vorname: 'Probe', quartal: q, geburtsdatum: '1950-01-01', leistungen: [{ datum: tagIm(q), gop: '03000' }, ...(i < 1 ? [{ datum: tagIm(q), gop: '01410' }] : [])], diagnosen: [['J06.9', 'G']] }))), 'latin1')],
      }))
      const b = await js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(zweite)}.map((d) => ({ name: d.name, geaendert: Date.now(), daten: new Uint8Array(d.bytes) })), kommentar: '', aktivieren: true })`)
      pruefe(b.ok, `zweites Paket hochgeladen und aktiv (${b.meldung ?? ''})`)
      await reiter('Prüfung')
      await warte(500)
      await reiter('Vorhaltepauschale')
      await bis(`/2 %/.test(document.querySelector('tr[data-kriterium="1"]')?.innerText ?? '')`, 'nach dem Versionswechsel: Besuche aus dem neuen Paket (1 von 50 = 2 %)')
      pruefe((await js(`document.querySelector('.vp-quartale [aria-pressed="true"]').textContent`)) === '4/2026', 'nach dem Versionswechsel ist das jüngste Quartal der neuen Version gewählt')
      pruefe(/50 Behandlungsfälle/.test(await js(`document.getElementById('vp-kopf').innerText`)), 'Behandlungsfälle aus dem neuen Paket (50)')
    } catch (e) {
      pruefe(false, `Ausnahme: ${e.message}`)
    }
    console.log(fehler.length ? `\nPROBE VORHALTE: ${fehler.length} FEHLT` : '\nPROBE VORHALTE: in Ordnung')
    app.exit(fehler.length ? 1 : 0)
  })
})
