'use strict'

/**
 * Bilder der Reiter für die Website (`public/bilder/*.webp`) — aus dem echten
 * Programmfenster, mit einer erfundenen Praxis und erfundenen Patienten
 * (`testhilfe.ts`). Kein Teil des Baus; nur von Hand, wenn sich ein Reiter
 * sichtbar ändert:
 *
 *   cd programm && node bauen.mjs
 *   ZL_ORDNER=<leerer Ordner> ZL_BILDER=<Ordner> \
 *     xvfb-run -a -s "-screen 0 2600x2000x24" npx electron --no-sandbox --force-device-scale-factor=2 bilder-website.cjs
 *   # danach je PNG → WebP (Qualität 82), z. B. mit Pillow oder cwebp, nach public/bilder/
 */
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const PROG = __dirname
const { app, BrowserWindow } = require('electron')
const ordner = process.env.ZL_ORDNER
const ziel = process.env.ZL_BILDER
app.setPath('userData', ordner)
const werkzeug = path.join(ordner, '..', 'testhilfe-web.cjs')
require(path.join(PROG, 'node_modules', 'esbuild')).buildSync({ entryPoints: [path.join(PROG, '..', 'kern', 'kvabrechnung', 'testhilfe.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: werkzeug, logLevel: 'silent' })
const { baueTestdatei } = require(werkzeug)
const { NEUERUNGEN } = (() => { const f = path.join(ordner, '..', 'neu-web.cjs'); require(path.join(PROG, 'node_modules', 'esbuild')).buildSync({ entryPoints: [path.join(PROG, '..', 'kern', 'produkt', 'neuerungen.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: f, logLevel: 'silent' }); return require(f) })()

const A = '111111101', B = '222222201'
const AERZTE = [[A, 'Anna', 'Erfunden'], [B, 'Bert', 'Probe']]
fs.writeFileSync(path.join(ordner, 'einstellungen.json'), JSON.stringify({
  eingerichtet: true, praxisname: 'Praxis Erfunden', neuerungGesehen: NEUERUNGEN.at(-1).kennung,
  aerzte: [{ name: 'Anna Erfunden', lanr: A, umfang: 1 }, { name: 'Bert Probe', lanr: B, umfang: 1 }],
  praxisangaben: { hausaerzte: 2, bag: true, sprechzeiten: true },
}))

const monat = (q, i) => `${q.slice(0, 4)}-${String((Number(q.slice(5)) - 1) * 3 + 1 + i).padStart(2, '0')}`
const werktage = (q) => { const t = []; for (let i = 0; i < 3; i++) for (let d = 1; d <= 28; d++) { const datum = `${monat(q, i)}-${String(d).padStart(2, '0')}`; const w = new Date(`${datum}T12:00:00Z`).getUTCDay(); if (w && w !== 6 && !(datum.slice(5) >= '12-24')) t.push(datum) } return t }
const NAMEN = ['Muster', 'Beispiel', 'Erfunden', 'Probe', 'Test', 'Lorem', 'Ipsum', 'Dolor']
function scheine(q, letzte) {
  const tage = werktage(q)
  const s = []
  for (let nr = 1; nr <= 400; nr++) {
    const arzt = nr % 3 === 0 ? B : A
    const tag = tage[nr % tage.length]
    const tag2 = tage[(nr * 7 + 11) % tage.length]
    const l = [{ datum: tag, gop: nr % 4 === 0 ? '03000' : '03000', lanr: arzt }]
    if (nr % 2 === 0) l.push({ datum: tag, gop: '03230', lanr: arzt })
    if (nr % 3 === 0) l.push({ datum: tag2, gop: '03230', lanr: arzt })
    if (nr % 5 === 0 && (!letzte || nr % 10 === 0)) l.push({ datum: tag, gop: '03220', lanr: arzt }, { datum: tag2, gop: '03221', lanr: arzt })
    if (nr % 17 === 0) l.push({ datum: tag, gop: '01410', lanr: arzt })
    if (nr % 9 === 0) l.push({ datum: tag, gop: '03360', lanr: arzt })
    if (nr % 11 === 0) l.push({ datum: tag, gop: '89111', lanr: arzt })
    if (nr % 31 === 0) l.push({ datum: tag, gop: '33012', lanr: arzt })
    if (nr === 1) l.push({ datum: tag, gop: '99305', lanr: A })
    if (nr % 13 === 0) l.push({ datum: tag, gop: '35110', lanr: arzt })
    if (letzte && nr % 29 === 0) l.push({ datum: tag, gop: '03230', lanr: arzt }, { datum: tag, gop: '35110', lanr: arzt })
    s.push({ patientennummer: String(nr), name: `${NAMEN[nr % NAMEN.length]}${nr}`, vorname: 'Erfunden', quartal: q, geburtsdatum: `19${40 + (nr % 50)}-0${1 + (nr % 9)}-1${nr % 9}`, leistungen: l, diagnosen: [[nr % 5 === 0 ? 'E11.9' : 'J06.9', 'G'], ...(nr % 5 === 0 ? [['I10.90', 'G']] : [])] })
  }
  // Viel Zeit an Hausbesuchen für A — zwei lange Tage im jüngsten Quartal
  s.push({ patientennummer: '999', name: 'Erfunden999', vorname: 'Probe', quartal: q, geburtsdatum: '1940-01-01', diagnosen: [['J06.9', 'G']], leistungen: [{ datum: tage[0], gop: '03000', lanr: A }, ...tage.map((d, i) => ({ datum: d, gop: '03230', lanr: A, anzahl: (q === '2026-4' && (i === 30 || i === 31)) ? 76 : 18 + (i % 5) * 5 })), ...tage.map((d, i) => ({ datum: d, gop: '03230', lanr: B, anzahl: 12 + (i % 4) * 4 }))] })
  return s
}
const paket = (quartale, letzte) => quartale.map((q, i) => ({ name: `Z01${q.replace('-', 'Q')}.CON`, bytes: [...Buffer.from(baueTestdatei(scheine(q, letzte && i === quartale.length - 1), AERZTE), 'latin1')] }))

const dienst = http.createServer((a, r) => { r.setHeader('Content-Type', 'application/json'); if (a.url === '/api/programm/version') return r.end(JSON.stringify({ version: null, dateien: {}, ebm: null })); r.statusCode = 404; r.end('{}') })
const warte = (ms) => new Promise((f) => setTimeout(f, ms))
dienst.listen(0, '127.0.0.1', () => {
  process.env.ZL_DIENST_PROBE = `http://127.0.0.1:${dienst.address().port}`
  require(path.join(PROG, 'main.cjs'))
  app.whenReady().then(async () => {
    await warte(2000)
    const f = BrowserWindow.getAllWindows()[0]
    f.setSize(1280, 900)
    f.webContents.setZoomFactor(1)
    const js = (c) => f.webContents.executeJavaScript(c)
    const bild = async (n) => { await warte(700); fs.mkdirSync(ziel, { recursive: true }); fs.writeFileSync(path.join(ziel, `${n}.png`), (await f.webContents.capturePage()).toPNG()); console.log('BILD', n) }
    const reiter = (t) => js(`[...document.querySelectorAll('.seitenleiste .reiter')].find((b) => b.textContent.trim() === ${JSON.stringify(t)}).click()`)
    const hoch = (d, k, akt) => js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(d)}.map((x) => ({ name: x.name, geaendert: Date.now(), daten: new Uint8Array(x.bytes) })), kommentar: ${JSON.stringify(k)}, aktivieren: ${akt} })`)
    try {
      console.log('dialog?', await js(`!!document.querySelector('dialog[open]')`))
      console.log(JSON.stringify(await hoch(paket(['2026-1', '2026-2', '2026-3', '2026-4'], false), 'erste Probeabrechnung', true)).slice(0, 200))
      console.log(JSON.stringify(await hoch(paket(['2026-1', '2026-2', '2026-3', '2026-4'], true), 'nach Korrektur', true)).slice(0, 200))
      await reiter('Dateiupload'); await warte(800); await bild('dateiupload')
      await reiter('Prüfung'); await warte(1500); await js(`(() => { const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.includes('Optimierung')); h && h.scrollIntoView() })()`); await bild('pruefung')
      await reiter('Vorhaltepauschale'); await warte(1200); await bild('vorhaltepauschale')
      await reiter('Prüfzeiten GKV'); await warte(1200); await bild('pruefzeiten')
      await reiter('Zifferneingabe'); await warte(1200); await js(`(() => { const t = document.querySelector('input[type=date]'); t.value = '2026-11-12'; t.dispatchEvent(new Event('change', { bubbles: true })); t.dispatchEvent(new Event('input', { bubbles: true })) })()`); await warte(800); await js(`document.getElementById('tagesprofil').scrollIntoView()`); await bild('ziffern')
    } catch (e) { console.log('FEHLER', e.message) }
    app.exit(0)
  })
})
