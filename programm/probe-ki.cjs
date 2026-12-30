'use strict'

/**
 * Probe des KI-Lotsen im echten Fenster — nur für Entwicklung und Bau.
 *
 *   ZL_PROBE_ORDNER=<leerer Ordner> npx electron probe-ki.cjs     (unter Linux mit xvfb-run davor)
 *
 * Ohne echtes Sprachmodell: Ein Nachbau liefert eine kleine Datei als „Modell"
 * (mit Prüfsumme und Fortsetzen per Range), und statt llama.cpp schreibt eine
 * Attrappe feste Sätze (`ki-lokal.cjs`, nur im Entwicklungslauf). Geprüft wird
 * der Weg einer Praxis: KI-Lotse öffnen, Sprachmodell laden (ein angefangener
 * Download setzt fort), einen Vorschlag erklären lassen, die Ziffer in die
 * Auswahl nehmen, nachfragen, freie Fragen zu Ziffern stellen (Fakten aus den Daten,
 * erfundene Ziffern werden verworfen), Sprachmodell in den Einstellungen entfernen — und dass das Fenster
 * selbst weiter kein Netz hat. Dazu, schon ohne Sprachmodell: Leistungen beschreiben und die Ziffern dazu
 * bekommen, und im Reiter „Prüfung“ das „Warum?“ an einem Hinweis — mit Modell dann samt Zusammenfassung,
 * auch im Patientenfenster. Ebenfalls ohne Sprachmodell: die Dokumentationshilfe („Was gehört in die Akte?“),
 * Fragen zur eigenen Praxis (Prüfzeit, Fällig-Liste, Bilanz — mit denselben Zahlen wie die Reiter) und die
 * Fragen zum Anklicken.
 *
 * Mit ZL_PROBE_PHASE=pruefsumme stimmt die Prüfsumme nicht: Die Datei muss
 * verworfen werden. Mit ZL_PROBE_BILDER=<Ordner> entstehen Bildschirmfotos.
 *
 * Mit dem ECHTEN Modell (Gemma, rund 3,1 GB, vorher von <dienst>/modelle/ holen):
 *
 *   ZL_PROBE_KI_DATEI=<Pfad zur .gguf> npx electron probe-ki.cjs
 *
 * Dann erklärt Gemma die 03220 und beantwortet eine Nachfrage — geprüft wird,
 * dass das Programm dabei weiterläuft, eine deutsche Antwort ankommt und kein
 * Nachdenken des Modells darin steht. Unter Linux stürzt der Motor im
 * `utilityProcess` ab (Speicherverwaltung von Chromium, siehe `ki-motor.cjs`);
 * dort mit ZL_KI_NODE=$(which node) rechnen lassen — oder mit
 * ZL_PROBE_PHASE=absturz prüfen, dass das Programm den Absturz übersteht.
 */

const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

const PROG = __dirname
const ordner = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-ki-'))
fs.mkdirSync(ordner, { recursive: true })
app.setPath('userData', ordner)
process.env.ZL_PROBE_OHNE_KONTO = '1'
const ECHT = process.env.ZL_PROBE_KI_DATEI || null
const absturzErwartet = process.env.ZL_PROBE_PHASE === 'absturz'
if (!ECHT) process.env.ZL_PROBE_KI = 'attrappe'
const falscheSumme = process.env.ZL_PROBE_PHASE === 'pruefsumme'

// Eine erfundene Praxis mit CON-Paket (wie `bilder-website.cjs`).
const werkzeug = path.join(ordner, '..', `testhilfe-ki-${process.pid}.cjs`)
const esbuild = require(path.join(PROG, 'node_modules', 'esbuild'))
esbuild.buildSync({ entryPoints: [path.join(PROG, '..', 'kern', 'kvabrechnung', 'testhilfe.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: werkzeug, logLevel: 'silent' })
const { baueTestdatei } = require(werkzeug)
const neuDatei = path.join(ordner, '..', `neu-ki-${process.pid}.cjs`)
esbuild.buildSync({ entryPoints: [path.join(PROG, '..', 'kern', 'produkt', 'neuerungen.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: neuDatei, logLevel: 'silent' })
const { NEUERUNGEN } = require(neuDatei)
const A = '111111101'
fs.writeFileSync(
  path.join(ordner, 'einstellungen.json'),
  JSON.stringify({ eingerichtet: true, praxisname: 'Praxis Erfunden', neuerungGesehen: NEUERUNGEN.at(-1).kennung, aerzte: [{ name: 'Anna Erfunden', lanr: A, umfang: 1 }], praxisangaben: { hausaerzte: 1, bag: true, sprechzeiten: true } })
)
const QUARTALE = ['2026-1', '2026-2', '2026-3', '2026-4']
const tageIm = (q) => {
  const m0 = (Number(q.slice(5)) - 1) * 3 + 1
  return [0, 1, 2].flatMap((i) => [3, 10, 17].map((d) => `${q.slice(0, 4)}-${String(m0 + i).padStart(2, '0')}-${String(d).padStart(2, '0')}`))
}
const scheine = (q) => [
  // Chronisch krank, in jedem Quartal da, Chronikerpauschale bisher immer — im jüngsten Quartal fehlt sie.
  { patientennummer: '5', name: 'Lorem5', vorname: 'Erfunden', quartal: q, geburtsdatum: '1945-06-15', leistungen: [{ datum: tageIm(q)[1], gop: '03000', lanr: A }, ...(q === '2026-4' ? [] : [{ datum: tageIm(q)[1], gop: '03220', lanr: A }, { datum: tageIm(q)[4], gop: '03221', lanr: A }])], diagnosen: [['E11.9', 'G'], ['I10.90', 'G']] },
  { patientennummer: '6', name: 'Ipsum6', vorname: 'Erfunden', quartal: q, geburtsdatum: '1980-02-01', leistungen: [{ datum: tageIm(q)[2], gop: '03000', lanr: A }], diagnosen: [['J06.9', 'G']] },
]
const paket = QUARTALE.map((q) => ({ name: `Z01${q.replace('-', 'Q')}.CON`, bytes: [...Buffer.from(baueTestdatei(scheine(q), [[A, 'Anna', 'Erfunden']]), 'latin1')] }))

// Das „Modell": 3 MB Zufall, ausgeliefert mit Range wie vom eigenen Server (Caddy).
const MODELL = crypto.randomBytes(3 * 1024 * 1024)
const SUMME = falscheSumme ? '0'.repeat(64) : crypto.createHash('sha256').update(MODELL).digest('hex')
const gesehen = { anfragen: [] }
const nachbau = http.createServer((anfrage, antwort) => {
  if (anfrage.url === '/api/programm/version') {
    antwort.setHeader('Content-Type', 'application/json')
    return antwort.end(JSON.stringify({ version: null, dateien: {}, ebm: null }))
  }
  if (anfrage.url !== '/modelle/probe-modell.gguf') {
    antwort.statusCode = 404
    return antwort.end()
  }
  gesehen.anfragen.push({ range: anfrage.headers.range ?? null, cookie: anfrage.headers.cookie ?? null })
  const bereich = /^bytes=(\d+)-$/.exec(anfrage.headers.range ?? '')
  const ab = bereich ? Number(bereich[1]) : 0
  antwort.statusCode = bereich ? 206 : 200
  antwort.setHeader('Content-Length', String(MODELL.length - ab))
  // Langsam genug, dass der Fortschritt zu sehen ist.
  let stelle = ab
  const weiter = () => {
    if (stelle >= MODELL.length) return antwort.end()
    antwort.write(MODELL.subarray(stelle, stelle + 256 * 1024))
    stelle += 256 * 1024
    setTimeout(weiter, 40)
  }
  weiter()
})

const fehler = []
const pruefe = (bedingung, was) => {
  console.log(`${bedingung ? 'gut ' : 'FEHLT'}: ${was}`)
  if (!bedingung) fehler.push(was)
}
const warte = (ms) => new Promise((fertig) => setTimeout(fertig, ms))

nachbau.listen(0, '127.0.0.1', () => {
  const basis = `http://127.0.0.1:${nachbau.address().port}`
  process.env.ZL_DIENST_PROBE = basis
  const modellordner = path.join(ordner, 'ki-modell')
  fs.mkdirSync(modellordner, { recursive: true })
  if (ECHT) {
    // Das echte Modell liegt schon da (als Verweis, damit nichts kopiert wird).
    fs.symlinkSync(path.resolve(ECHT), path.join(modellordner, 'gemma-4-E2B-it-Q4_K_M.gguf'))
  } else {
    process.env.ZL_PROBE_KI_MODELL = JSON.stringify({ bytes: MODELL.length, sha256: SUMME, datei: 'probe-modell.gguf' })
    // Ein angefangener Download liegt schon da: Er muss fortgesetzt werden, nicht von vorn beginnen.
    fs.writeFileSync(path.join(modellordner, 'probe-modell.gguf.teil'), MODELL.subarray(0, 1024 * 1024))
  }
  require(path.join(PROG, 'main.cjs'))

  app.whenReady().then(async () => {
    await warte(1500)
    const fenster = BrowserWindow.getAllWindows()[0]
    fenster.setSize(1500, 1000)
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
    const taste = (auswahl, name) => js(`document.querySelector(${JSON.stringify(auswahl)}).dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(name)}, bubbles: true, cancelable: true }))`)
    const lotse = () => js(`document.getElementById('lotse')?.textContent ?? ''`)
    let nr = 0
    const bild = async (name) => {
      if (!process.env.ZL_PROBE_BILDER) return
      await warte(300)
      fs.mkdirSync(process.env.ZL_PROBE_BILDER, { recursive: true })
      fs.writeFileSync(path.join(process.env.ZL_PROBE_BILDER, `ki-${String(++nr).padStart(2, '0')}-${name}.png`), (await fenster.webContents.capturePage()).toPNG())
    }
    // ── Woher das Modell kommen darf: nur /modelle/ des eigenen Servers ──
    const { zielErlaubt } = require(path.join(PROG, 'ki-lokal.cjs'))
    pruefe(zielErlaubt('https://ziffernlotse.de/modelle/gemma.gguf', 'https://ziffernlotse.de'), 'das Modell darf vom eigenen Server kommen')
    pruefe(!zielErlaubt('https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/x/gemma.gguf', 'https://ziffernlotse.de'), 'Hugging Face ist für den Download gesperrt')
    pruefe(!zielErlaubt('https://ziffernlotse.de/api/programm/konto', 'https://ziffernlotse.de'), 'die Download-Sitzung erreicht sonst nichts auf dem Server')
    pruefe(!zielErlaubt('https://ziffernlotse.de/modelle/gemma.gguf', null), 'ohne Server gibt es keinen Download')
    // Mit allem, was zugeklappt darunter liegt (Grundlage, Quelle, Wortlaut).
    const verlauf = () => js(`document.getElementById('lotse-verlauf')?.textContent ?? ''`)
    /** Gemma im echten Programm: erklären, nachfragen — oder den Absturz des Motors überstehen. */
    async function echteProbe() {
      await klick('#lotse-schalter')
      await bis(`!!document.getElementById('lotse-frage') && !document.querySelector('#lotse .lotse-modell')`, 'mit liegendem Modell ist der Lotse gleich bereit')
      await js(`[...document.querySelectorAll('.vorschlaege li.mit-erklaeren')].find((li) => li.innerText.includes('03220')).querySelector('.erklaeren').click()`)
      if (process.env.ZL_PROBE_PHASE === 'beenden') {
        // Beenden, während das Modell lädt bzw. rechnet: Der Hauptprozess darf dabei nicht abstürzen
        // (Mac, 1.2612.50: abort() beim Abbau, als llama.cpp noch im Hauptprozess lief).
        await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('Das Sprachmodell startet') || document.getElementById('lotse-verlauf')?.textContent.includes('Denkt nach')`, 'das Modell arbeitet', 60_000)
        await warte(3000)
        console.log(fehler.length === 0 ? 'PROBE KI: beendet mitten in der Antwort' : `PROBE KI: GESCHEITERT — ${fehler.join('; ')}`)
        app.quit()
        await warte(60_000)
        return
      }
      if (absturzErwartet) {
        await bis(`document.getElementById('lotse')?.textContent.includes('Ziffernlotse selbst läuft weiter')`, 'der Absturz des Motors wird gemeldet', 300_000)
        pruefe(!fenster.isDestroyed() && (await js('1 + 1')) === 2, 'das Programm läuft nach dem Absturz weiter')
        await bild('absturz')
        return
      }
      await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('Antwort in') || !!document.querySelector('#lotse .fehler')`, 'Gemma ist fertig', 600_000)
      pruefe(!(await js(`!!document.querySelector('#lotse .fehler')`)), `Gemma antwortet auf „Erklären“ ohne Fehler (${await js(`document.querySelector('#lotse .fehler')?.innerText ?? ''`)})`)
      const eins = await verlauf()
      console.log('──── Antwort 1 ────\n' + eins + '\n───────────────────')
      await bild('echt-erklaert')
      pruefe(!fenster.isDestroyed(), 'das Programm läuft nach dem Laden des Modells weiter')
      pruefe(/03220/.test(eins), 'die Antwort spricht von der 03220')
      pruefe(!/<\|?channel|<\|think|thought\n/i.test(eins), 'keine Steuermarken des Modells in der Antwort')
      pruefe(!/\b(the user|the patient|let me|draft|analy[sz]e)\b|Der (Benutzer|Nutzer) möchte|Entwurf der Antwort|Antwortstruktur/i.test(eins), 'kein Nachdenken des Modells in der Antwort')
      await tippe('#lotse-frage', 'Muss ich dafür etwas Besonderes dokumentieren?')
      await taste('#lotse-frage', 'Enter')
      await bis(`(document.getElementById('lotse-verlauf')?.textContent.match(/Antwort in/g) ?? []).length >= 2`, 'Gemma beantwortet die Nachfrage', 600_000)
      const zwei = (await verlauf()).slice(eins.length - 40)
      console.log('──── Antwort 2 ────\n' + zwei + '\n───────────────────')
      await bild('echt-nachgefragt')
      pruefe(!/<\|?channel|<\|think/i.test(zwei) && !/\b(the user|let me|draft)\b|Der (Benutzer|Nutzer) möchte|Entwurf der Antwort/i.test(zwei), 'auch die Nachfrage ohne Nachdenken')
      // „Warum?“ an Hinweisen der Prüfung: Befund und Schritte kommen vom Programm, Gemma fasst nur zusammen.
      await reiter('Prüfung')
      await bis(`document.querySelectorAll('.zeile-h .warum').length > 0`, 'die Prüfung zeigt ihre Hinweise')
      const zeilen = await js(`document.querySelectorAll('.zeile-h .warum').length`)
      for (let i = 0; i < Math.min(zeilen, 3); i++) {
        await js(`document.querySelectorAll('.zeile-h .warum')[${i}].click()`)
        await warte(800)
        const vorher = await js(`(document.getElementById('lotse-verlauf')?.textContent.match(/Antwort in/g) ?? []).length`)
        await bis(`(document.getElementById('lotse-verlauf')?.textContent.match(/Antwort in/g) ?? []).length > ${vorher} || !!document.querySelector('#lotse .fehler') || !!document.querySelector('#lotse-verlauf .lotse-gesperrt')`, `Gemma fasst Hinweis ${i + 1} zusammen`, 600_000)
        const warum = await js(`document.getElementById('lotse-verlauf')?.innerText ?? ''`)
        console.log(`──── Warum ${i + 1} ────\n` + warum + '\n───────────────────')
        pruefe((await js(`!!document.querySelector('#lotse-verlauf .lotse-marke.prog')`)) && /So (gehen Sie vor|nutzen Sie den Hinweis)/.test(warum), `Hinweis ${i + 1}: Befund und Schritte des Programms stehen da`)
        pruefe(!/<\|?channel|<\|think/i.test(warum) && !/\b(the user|let me|draft)\b|Der (Benutzer|Nutzer) möchte/i.test(warum), `Hinweis ${i + 1}: kein Nachdenken des Modells`)
        await bild(`echt-warum-${i + 1}`)
      }
    }
    const reiter = (t) => js(`[...document.querySelectorAll('.seitenleiste .reiter')].find((b) => b.textContent.trim() === ${JSON.stringify(t)}).click()`)

    try {
      const hoch = await js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(paket)}.map((x) => ({ name: x.name, geaendert: Date.now() - 3600000, daten: new Uint8Array(x.bytes) })), kommentar: 'Probe', aktivieren: true })`)
      pruefe(hoch.ok === true, 'das CON-Paket ist hochgeladen')
      await reiter('Dateiupload')
      await warte(600)
      await reiter('Zifferneingabe')
      await bis(`!!document.getElementById('lotse-schalter')`, 'die Zifferneingabe hat den Knopf „KI-Lotse“')
      pruefe(!(await js(`[...document.querySelectorAll('button')].some((b) => b.textContent.includes('KI fragen'))`)), 'den Knopf „KI fragen“ gibt es nicht mehr')
      await js(`(() => { const t = document.querySelector('.karte.eintragen input[type=date]'); t.value = '2026-11-10'; t.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await warte(300)
      await tippe('#patientensuche', 'Lorem5')
      await bis(`!!document.querySelector('.treffer .trefferknopf')`, 'der Patient ist zu finden')
      await klick('.treffer .trefferknopf')
      await bis(`[...document.querySelectorAll('.vorschlaege li.mit-erklaeren')].some((li) => li.innerText.includes('03220'))`, 'die Vorschläge zeigen die Chronikerpauschale mit „Erklären“')

      if (ECHT) {
        await echteProbe()
        throw null
      }

      // ── Öffnen und Sprachmodell laden ──
      await klick('#lotse-schalter')
      await bis(`!!document.getElementById('lotse-einrichten')`, 'ohne Modell bietet der Lotse das Laden an')
      pruefe((await lotse()).includes('offline auf diesem Rechner'), 'der Lotse sagt in seinem Kopf, dass er offline auf dem Rechner läuft')
      pruefe((await js(`document.querySelector('#lotse .lotse-modell').innerText`)).includes('fortsetzen'), 'ein angefangener Download wird als „fortsetzen“ angeboten')
      pruefe((await js(`document.querySelectorAll('#lotse .lotse-modell').length`)) === 1 && (await js(`document.querySelector('#lotse .lotse-modell').getBoundingClientRect().height`)) < 110, 'das Sprachmodell braucht nur noch eine Zeile')
      // Start: vier Einstiege statt eines Erklärtextes.
      const einstiege = await js(`[...document.querySelectorAll('#lotse-start .lotse-kachel b')].map((b) => b.textContent)`)
      pruefe(einstiege.join('|') === 'Leistung beschreiben|Was geht bei diesem Patienten?|Was gehört in die Akte?|Meine Praxis', `der Lotse beginnt mit vier Einstiegen (${einstiege.join(' | ')})`)
      pruefe((await js(`document.getElementById('lotse-start-patient').innerText`)).includes('Vorschläge aus der Vorgeschichte') && (await js(`document.querySelectorAll('#lotse-start-praxis .lotse-chips button').length`)) === 3, 'die Einstiege nennen die Vorschläge des Patienten und die drei Reiter der Praxis')
      await bild('einrichten')

      // ── Ohne Sprachmodell: Leistung beschreiben — das Programm ordnet die Ziffern zu ──
      const verlaufJetzt = () => js(`document.getElementById('lotse-verlauf')?.textContent ?? ''`)
      pruefe(await js(`!!document.getElementById('lotse-frage') && document.querySelectorAll('#lotse textarea').length === 1 && !document.querySelector('#lotse .lotse-modusknopf')`), 'auch ohne Sprachmodell gibt es ein Eingabefeld — ohne Umschalter „Frage stellen / Leistung beschreiben“')
      pruefe((await js(`document.getElementById('lotse-frage').placeholder`)) === 'Fragen oder Leistung beschreiben …', 'das eine Feld nimmt Fragen und Beschreibungen')
      await tippe('#lotse-frage', 'Hausbesuch, 20 Minuten Gespräch, Wundversorgung, Fäden gezogen')
      await taste('#lotse-frage', 'Enter')
      await bis(`document.querySelectorAll('#lotse-verlauf .lotse-leistung').length === 4`, 'eine Beschreibung erkennt der Lotse selbst: Jede Leistung bekommt ihre Zeile')
      const zuordnung = await verlaufJetzt()
      const zuSehen = await js(`document.getElementById('lotse-verlauf').innerText`)
      pruefe(zuSehen.includes('3 von 4 Leistungen zugeordnet') && zuSehen.includes('Programmdaten'), 'oben steht das Ergebnis mit der Marke „Programmdaten“')
      pruefe(zuSehen.includes('01410') && zuSehen.includes('2 × 03230') && zuSehen.includes('02300'), 'Hausbesuch, Gespräch (aus 20 Minuten zweimal) und Wundversorgung sind zugeordnet')
      pruefe(/27,60\s€/.test(zuSehen) && /33,34\s€/.test(zuSehen), 'jede Zeile nennt den Betrag — bei zweimal 03230 das Doppelte')
      pruefe(zuSehen.includes('20 Minuten genannt') && zuSehen.includes('je vollendete 10 Minuten'), 'die Rechnung aus den Minuten steht dabei')
      pruefe(!zuSehen.includes('Muss erbracht sein') && zuordnung.includes('Muss erbracht sein') && zuordnung.includes('Fundstelle'), 'was erbracht sein muss, liegt mit der Fundstelle unter „Details“ zum Aufklappen')
      pruefe(zuSehen.includes('„Fäden gezogen“') && zuSehen.includes('nicht zugeordnet'), 'was nicht erkannt wird, steht offen als „nicht zugeordnet“ da')
      pruefe(zuSehen.includes('erbracht und in der Akte dokumentiert') && (await lotse()).includes('Nichts wird ohne Ihren Klick eingetragen'), 'der Hinweis auf erbracht und dokumentiert steht dabei')
      await js(`document.querySelector('#lotse-verlauf .lotse-leistung[data-gop="03230"] .lotse-auf').open = true`)
      await js(`document.getElementById('lotse-verlauf').scrollTop = 0`)
      await bild('leistung-beschrieben')
      await klick('#lotse .lotse-plus[data-gop="03230"]')
      await bis(`[...document.querySelectorAll('.auswahl li')].some((li) => li.innerText.includes('03230'))`, 'ein Klick auf das Plus nimmt die 03230 in die Auswahl')
      pruefe((await js(`[...document.querySelectorAll('.auswahl li')].find((li) => li.innerText.includes('03230'))?.querySelector('.zaehler b')?.textContent`)) === '2', 'die 03230 steht zweimal in der Auswahl')
      await bis(`document.getElementById('lotse-verlauf')?.innerText.includes('Steht in der Auswahl')`, 'der Lotse zeigt, dass die Ziffer nun in der Auswahl steht')
      pruefe(!(await js(`!!document.querySelector('#lotse .lotse-plus[data-gop="03230"]')`)), 'das Plus der übernommenen Ziffer ist weg')
      pruefe(await js(`document.querySelector('#lotse-verlauf .lotse-leistung[data-gop="03230"] .lotse-auf').open`), 'was aufgeklappt war, bleibt nach dem Klick aufgeklappt')
      // Ein einzelnes Stichwort liest der Lotse als Frage — darunter steht der Weg, es als Leistung zu lesen.
      await tippe('#lotse-frage', 'Wundversorgung')
      await taste('#lotse-frage', 'Enter')
      await bis(`!!document.getElementById('lotse-als-leistung')`, 'unter der Antwort auf ein Stichwort steht „Als Leistung zuordnen“')
      pruefe(!(await js(`!![...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1).querySelector('.lotse-leistung')`)), 'das Stichwort selbst ist als Frage beantwortet')
      await klick('#lotse-als-leistung')
      await bis(`[...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.querySelector('.lotse-leistung[data-gop="02300"]')`, '„Als Leistung zuordnen“ nennt die Ziffer zur Wundversorgung')
      // Der Einstieg „Leistung beschreiben“ sagt es ausdrücklich — für die nächste Eingabe.
      await klick('#lotse-neu')
      await bis(`!!document.getElementById('lotse-start-leistung')`, '„Neu“ beginnt ein neues Gespräch mit den Einstiegen')
      await klick('#lotse-start-leistung')
      await bis(`!!document.getElementById('lotse-modus-leistung') && document.getElementById('lotse-frage').placeholder.startsWith('Was haben Sie gemacht?')`, 'der Einstieg „Leistung beschreiben“ stellt das Feld auf eine Beschreibung ein')
      await tippe('#lotse-frage', 'Hausbesuch')
      await taste('#lotse-frage', 'Enter')
      await bis(`!!document.querySelector('#lotse-verlauf .lotse-leistung[data-gop="01410"]')`, 'ein einzelnes Stichwort wird dann als Leistung zugeordnet')
      pruefe(!(await js(`!!document.getElementById('lotse-modus-leistung')`)), 'danach ist das Feld wieder für alles da')
      // Ein Zuschlag rückt nach vorn, wenn seine Grundleistung dabei ist; Ausschlüsse kommen aus der Tabelle.
      await tippe('#lotse-frage', 'Geriatrisches Assessment, Demenztest')
      await taste('#lotse-frage', 'Enter')
      await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('03242')`, 'eine Aufzählung von Leistungen erkennt der Lotse im selben Feld')
      pruefe((await verlaufJetzt()).includes('Achtung: 03360 und 03242'), 'der Ausschluss zwischen den zugeordneten Ziffern steht dabei')
      // Aufräumen: die Auswahl wieder leeren, damit der weitere Ablauf wie bisher prüft.
      for (let i = 0; i < 6 && (await js(`!!document.querySelector('.auswahl li')`)); i++) {
        await js(`[...document.querySelectorAll('.auswahl li button')].find((b) => (b.getAttribute('aria-label') ?? '').includes('aus der Auswahl nehmen')).click()`)
        await warte(150)
      }
      pruefe(!(await js(`!!document.querySelector('.auswahl li')`)), 'die Auswahl ist wieder leer')

      // ── Ohne Sprachmodell: Dokumentationshilfe, Fragen zur eigenen Praxis, Fragen zum Anklicken ──
      await klick('#lotse-neu')
      await bis(`document.querySelectorAll('#lotse-start .lotse-kachel').length === 4`, 'ein neues Gespräch beginnt mit den vier Einstiegen')
      pruefe(/^Dokumentation zur \d{5}\w?$/.test(await js(`document.querySelector('#lotse-start-akte small').textContent`)), 'der Einstieg „Was gehört in die Akte?“ nennt die Ziffer des ersten Vorschlags')
      const beispiele = await js(`[...document.querySelectorAll('#lotse-schnell button')].map((b) => b.textContent)`)
      pruefe(beispiele.length <= 2 && !beispiele.includes('Welche Ziffern kann ich bei diesem Patienten noch setzen?'), `darunter stehen höchstens zwei Beispielfragen, die kein Einstieg schon abdeckt (${beispiele.join(' | ')})`)
      await bild('start')
      const frageOhneModell = async (text) => {
        for (let t = 0; t < 20000 && (await js(`!!document.querySelector('#lotse-verlauf .lotse-status')`)); t += 100) await warte(100)
        await tippe('#lotse-frage', text)
        await taste('#lotse-frage', 'Enter')
      }
      const letzteAntwort = () => js(`[...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.textContent ?? ''`)
      // Nur, was ohne Aufklappen zu sehen ist.
      const sichtbar = () => js(`[...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.innerText ?? ''`)
      const inLetzter = (auswahl) => js(`!![...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.querySelector(${JSON.stringify(auswahl)})`)
      const oben = () => js(`(() => { const v = document.getElementById('lotse-verlauf'); const l = [...v.querySelectorAll('.lotse-blase.antwort')].at(-1); v.scrollTop += l.getBoundingClientRect().top - v.getBoundingClientRect().top - 60 })()`)

      // Dokumentationshilfe: ein Klick auf die Beispielfrage — und die Frage in eigenen Worten.
      await klick('#lotse-start-akte')
      await bis(`!!document.querySelector('#lotse-verlauf .lotse-doku')`, 'ein Klick auf den Einstieg zeigt die Dokumentationshilfe zum Vorschlag')
      await frageOhneModell('Was muss ich für die 03220 dokumentieren?')
      await bis(`!!document.querySelector('#lotse-verlauf .lotse-doku[data-gop="03220"]')`, 'die Frage in eigenen Worten zeigt die Dokumentationshilfe zur 03220')
      const doku = await letzteAntwort()
      pruefe(doku.includes('Persönlicher Arzt-Patienten-Kontakt') && doku.includes('obligater Leistungsinhalt der Legende'), 'sie nennt den obligaten Leistungsinhalt wörtlich aus der Legende')
      pruefe(doku.includes('setzt die Angabe der gesicherten Diagnose(n)') && doku.includes('Verlangt der EBM ausdrücklich'), 'und was der EBM ausdrücklich verlangt')
      pruefe(doku.includes('Darauf achtet die Prüfung des Programms') && doku.includes('Chronikerpauschale ohne gesicherte Diagnose'), 'dazu die Regeln der Prüfung zu dieser Ziffer')
      pruefe(doku.includes('nicht von der KI formuliert') && (await inLetzter('.lotse-marke.prog')) && !(await inLetzter('.lotse-marke.ki')) && doku.includes('keine vollständige Aufzählung'), 'die Liste ist als Auszug aus Legende und Regelwerk benannt und trägt die Marke „Programmdaten“')
      const anschluss = await js(`[...document.querySelectorAll('#lotse-schnell.anschluss button')].map((b) => b.textContent)`)
      pruefe(anschluss.length >= 1 && anschluss.length <= 3 && !anschluss.some((f) => f.includes('03220 in die Akte')), `unter der Antwort stehen Fragen, die anschließen (${anschluss.join(' | ')})`)
      await oben()
      await bild('dokumentationshilfe')

      // Prüfzeit: dieselbe Zahl wie im Reiter „Prüfzeiten GKV“.
      await frageOhneModell('Wie viele Prüfzeit-Stunden habe ich noch?')
      await bis(`!![...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.querySelector('.lotse-gross')`, 'die Frage nach der Prüfzeit beantwortet das Programm selbst — mit der gesuchten Zahl groß')
      const zeit = await letzteAntwort()
      const zeitZuSehen = await sichtbar()
      pruefe(/noch frei bis zur Grenze|über der Grenze/.test(zeitZuSehen) && zeitZuSehen.includes('Grenze') && zeitZuSehen.includes('Anna Erfunden'), 'die Antwort nennt Stand, Grenze, was noch frei ist, und für wen gezählt ist')
      pruefe(zeit.includes('Quelle: Reiter „Prüfzeiten GKV“') && !zeitZuSehen.includes('Quelle: Reiter') && zeitZuSehen.includes('Wie wird gerechnet?') && (await inLetzter('.lotse-marke.prog')), 'Rechnung und Quelle liegen zum Aufklappen darunter, die Marke sagt „Programmdaten“')
      const zeitImLotsen = /(?:Bisher|Quartalsprofil)\s+([^\n(]+?)\s*\(/.exec(zeitZuSehen)?.[1] ?? '?'
      await oben()
      await bild('praxis-pruefzeit')
      await js(`[...document.querySelectorAll('#lotse-verlauf .lotse-zum-reiter')].at(-1).click()`)
      await bis(`!!document.querySelector('#pz-quartalsprofil .wert')`, 'der Knopf unter der Antwort öffnet den Reiter „Prüfzeiten GKV“')
      const zeitImReiter = await js(`document.querySelector('#pz-quartalsprofil .wert').textContent`)
      pruefe(zeitImLotsen === zeitImReiter, `der Lotse nennt dieselbe Prüfzeit wie der Reiter (${zeitImLotsen} / ${zeitImReiter})`)
      await reiter('Zifferneingabe')
      await bis(`!!document.getElementById('lotse-frage')`, 'zurück in der Zifferneingabe steht das Gespräch noch da')

      // Fällig-Liste: dieselbe Zahl wie im Reiter, Namen nur in der Liste.
      await frageOhneModell('Wer ist für die Vorsorge fällig?')
      await bis(`[...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.textContent.includes('Quelle: Reiter „Fällig-Liste“')`, 'die Frage nach den fälligen Patienten beantwortet die Fällig-Liste', 30000)
      const faellig = await letzteAntwort()
      const faelligImLotsen = /Für Vorsorge (?:ist|sind) (\d+) Patient/.exec(faellig)?.[1] ?? (faellig.includes('bei keinem Patienten') ? '0' : '?')
      pruefe(faelligImLotsen !== '?' && faellig.includes('gedachter Besuchstag') && faellig.includes('die Akte entscheidet'), `die Antwort zählt die Patienten und sagt, worauf sie beruht (${faelligImLotsen})`)
      pruefe((await js(`[...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1).querySelectorAll('.lotse-person').length`)) === Math.min(8, Number(faelligImLotsen)), 'darunter stehen die Patienten selbst (höchstens acht)')
      pruefe(await js(`(() => { const a = [...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1); return [...a.querySelectorAll('.lotse-person b')].every((b) => b.hasAttribute('data-geheim') && /Lorem|Ipsum/.test(b.textContent)) && [...a.children].filter((e) => !e.classList.contains('lotse-personen')).every((e) => !/Lorem|Ipsum/.test(e.innerText)) })()`), 'Namen stehen nur in der Liste des Programms, nicht im Text der Antwort')
      await oben()
      await bild('praxis-faellig')
      await js(`[...document.querySelectorAll('#lotse-verlauf .lotse-zum-reiter')].at(-1).click()`)
      await bis(`!!document.querySelector('#faellig-kacheln [data-gruppe="vorsorge"] .betrag')`, 'der Knopf öffnet die Fällig-Liste', 30000)
      await warte(600)
      await bis(`!!document.querySelector('#faellig-kacheln [data-gruppe="vorsorge"] .betrag')`, 'die Fällig-Liste steht', 30000)
      const faelligImReiter = /^(\d+) Patient/.exec(await js(`document.querySelector('#faellig-kacheln [data-gruppe="vorsorge"] .betrag')?.textContent ?? ''`))?.[1] ?? '?'
      pruefe(faelligImLotsen === faelligImReiter, `der Lotse zählt für die Vorsorge so viele Patienten wie der Reiter (${faelligImLotsen} / ${faelligImReiter})`)
      await reiter('Zifferneingabe')
      await bis(`!!document.getElementById('lotse-frage')`, 'zurück in der Zifferneingabe')
      await frageOhneModell('Wer ist für die Darmspiegelung fällig?')
      await bis(`[...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.textContent.includes('führt die Fällig-Liste nichts')`, 'ein Anlass, den die Fällig-Liste nicht kennt, wird offen so beantwortet', 30000)

      // Bilanz: dieselbe Zahl wie im Reiter.
      await frageOhneModell('Was hat die Prüfung in diesem Quartal gebracht?')
      await bis(`[...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.textContent.includes('Quelle: Reiter „Bilanz“')`, 'die Frage nach dem Ertrag beantwortet die Bilanz')
      const bilanz = await letzteAntwort()
      const offenImLotsen = /Noch offen\s+([\d.,]+ €)/.exec(await sichtbar())?.[1] ?? '?'
      await oben()
      await bild('praxis-bilanz')
      await js(`[...document.querySelectorAll('#lotse-verlauf .lotse-zum-reiter')].at(-1).click()`)
      await bis(`!!document.getElementById('bilanz-kopf')`, 'der Knopf öffnet die Bilanz')
      const bilanzImReiter = await js(`document.querySelector('.seite').innerText`)
      pruefe(offenImLotsen !== '?' && bilanzImReiter.includes(offenImLotsen), `der Lotse nennt denselben offenen Betrag wie der Reiter (${offenImLotsen})`)
      pruefe((await js(`document.getElementById('bilanz-kopf').dataset.amAnfang`)) === 'true' ? bilanz.includes('noch nichts umgesetzt') : bilanz.includes('gebracht'), 'und denselben Stand: umgesetzt oder noch nichts')
      await reiter('Zifferneingabe')
      await bis(`!!document.getElementById('lotse-frage')`, 'zurück in der Zifferneingabe')

      // Was das Programm nicht rechnet, sagt der Lotse offen.
      await frageOhneModell('Wie hoch ist mein Umsatz in diesem Quartal?')
      await bis(`[...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.textContent.includes('Das kann ich nicht beantworten')`, 'nach dem Umsatz gefragt, sagt der Lotse offen, dass das Programm das nicht rechnet')
      pruefe(!(await js(`document.getElementById('lotse-verlauf').textContent`)).includes('Beispielantwort'), 'keine dieser Antworten kam vom Sprachmodell')
      await klick('#lotse-neu')
      await warte(200)

      // ── Ohne Sprachmodell: „Warum?“ an einem Hinweis der Prüfung ──
      await reiter('Prüfung')
      await bis(`document.querySelectorAll('.zeile-h .warum').length > 0`, 'jeder Hinweis der Prüfung hat ein „Warum?“')
      pruefe(await js(`!!document.getElementById('lotse')`), 'der KI-Lotse steht auch neben der Prüfung')
      await js(`[...document.querySelectorAll('.zeile-h')].find((z) => z.textContent.includes('03220')).querySelector('.warum').click()`)
      await bis(`!!document.querySelector('#lotse-verlauf .lotse-warum')`, '„Warum?“ öffnet die Erklärung im KI-Lotsen')
      const warum = await verlaufJetzt()
      pruefe((await js(`document.querySelector('#lotse-verlauf .lotse-befund')?.innerText.length ?? 0`)) > 20 && warum.includes('Welche Regel gilt?') && warum.includes('Die Regel') && warum.includes('Fundstelle'), 'die Erklärung nennt den Befund, Regel und Fundstelle liegen zum Aufklappen darunter')
      pruefe(warum.includes('So gehen Sie vor') && warum.includes('In der Akte nachsehen') && warum.includes('InterARZT'), 'die Schritte zur Behebung stehen da — beginnend in der Akte')
      pruefe(warum.includes('nichts nachtragen'), 'die Schritte sagen auch, wann nichts nachzutragen ist')
      pruefe((await js(`!!document.querySelector('#lotse-verlauf .lotse-marke.prog') && !document.querySelector('#lotse-verlauf .lotse-marke.ki')`)) && !warum.includes('Beispielantwort'), 'ohne Sprachmodell kommt die Erklärung vollständig aus dem Regelwerk — Marke „Programmdaten“')
      pruefe((await js(`document.getElementById('lotse-frage').placeholder`)) === 'Frage zu einer Ziffer oder Regel …' && (await js(`document.querySelector('#lotse .lotse-bezug').innerText`)).startsWith('Prüfung'), 'Bezug und Feld sagen, dass der Lotse hier zur Prüfung gehört')
      pruefe(!/Lorem5|Erfunden/.test(warum), 'der Name des Patienten steht nicht in der Erklärung')
      pruefe(await js(`!!document.querySelector('.zeile-h.erklaert .warum.erklaert')`), 'der erklärte Hinweis ist in der Liste markiert')
      await js(`document.getElementById('lotse-verlauf').scrollTop = 0`)
      await bild('warum-ohne-modell')
      await reiter('Zifferneingabe')
      await bis(`!!document.getElementById('lotse-einrichten')`, 'zurück in der Zifferneingabe bietet der Lotse das Laden weiter an')
      pruefe(!(await js(`!!document.querySelector('#lotse-verlauf .lotse-warum')`)), 'das Gespräch der Prüfung bleibt in der Prüfung')
      await klick('#lotse-einrichten')
      if (falscheSumme) {
        await bis(`document.getElementById('lotse')?.textContent.includes('Prüfsumme')`, 'eine Datei mit falscher Prüfsumme wird verworfen und das gesagt', 15000)
        pruefe(!fs.existsSync(path.join(modellordner, 'probe-modell.gguf')) && !fs.existsSync(path.join(modellordner, 'probe-modell.gguf.teil')), 'von der falschen Datei bleibt nichts liegen')
        await bild('pruefsumme')
      } else {
        await bis(`!!document.getElementById('lotse-laden')`, 'der Download zeigt seinen Fortschritt')
        await bild('laedt')
        await bis(`!!document.getElementById('lotse-frage') && !document.querySelector('#lotse .lotse-modell')`, 'nach dem Download ist der Lotse bereit', 15000)
        pruefe(fs.statSync(path.join(modellordner, 'probe-modell.gguf')).size === MODELL.length, 'das Modell liegt vollständig im Datenordner')
        pruefe(gesehen.anfragen.length === 1 && gesehen.anfragen[0].range === 'bytes=1048576-', 'der Download hat beim angefangenen Teil fortgesetzt')
        pruefe(gesehen.anfragen.every((a) => a.cookie === null), 'der Download schickt nichts mit')

        // ── Einen Vorschlag erklären ──
        await js(`[...document.querySelectorAll('.vorschlaege li.mit-erklaeren')].find((li) => li.innerText.includes('03220')).querySelector('.erklaeren').click()`)
        await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('Beispielantwort')`, 'die Erklärung kommt an')
        const erklaerung = await lotse()
        pruefe(erklaerung.includes('Die 03220 kommt in Frage'), 'das Modell bekam den Vorschlag der Regelprüfung zu lesen')
        pruefe((await js(`document.querySelectorAll('#lotse-verlauf .lotse-gruende li').length`)) === 3 && erklaerung.includes('Geprüft von') && erklaerung.includes('der Regelprüfung des Programms'), 'über der Erklärung steht in drei Punkten, was die Regelprüfung festgestellt hat — Wortlaut und Fundstelle zum Aufklappen')
        pruefe(await js(`!!document.querySelector('#lotse-verlauf .lotse-ki .lotse-marke.ki') && !!document.querySelector('#lotse-verlauf .lotse-marke.prog') && !document.querySelector('#lotse-verlauf .lotse-ki .lotse-marke.prog')`), 'der Teil der KI trägt die Marke „von der KI formuliert“, die Punkte der Regelprüfung „Programmdaten“')
        pruefe(erklaerung.includes('erbracht und in der Akte dokumentiert'), 'der Hinweis auf erbracht und dokumentiert steht dabei')
        pruefe(await js(`!!document.querySelector('.vorschlaege li.erklaert')`), 'der erklärte Vorschlag ist markiert')
        await bis(`[...document.querySelectorAll('#lotse button')].some((b) => b.textContent === '+ 03220 in die Auswahl')`, 'die erklärte Ziffer lässt sich übernehmen')
        await bild('erklaert')
        await js(`[...document.querySelectorAll('#lotse button')].find((b) => b.textContent === '+ 03220 in die Auswahl').click()`)
        await bis(`[...document.querySelectorAll('.auswahl li')].some((li) => li.innerText.includes('03220'))`, 'ein Klick nimmt die 03220 in die Auswahl')

        // ── Nachfragen ──
        await tippe('#lotse-frage', 'Und was ist mit der 03230?')
        await taste('#lotse-frage', 'Enter')
        await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('(3 Nachrichten)')`, 'die Nachfrage geht mit dem bisherigen Gespräch an das Modell')
        pruefe(!(await js(`[...document.querySelectorAll('#lotse button')].some((b) => b.textContent === '+ 03230 in die Auswahl')`)), 'eine Ziffer, die die Regelprüfung nicht vorschlägt, bekommt keinen Knopf')
        pruefe(fs.readdirSync(ordner).filter((n) => n.endsWith('.json')).every((n) => !fs.readFileSync(path.join(ordner, n), 'utf8').includes('Beispielantwort')), 'vom Gespräch wird nichts gespeichert')
        await bild('nachgefragt')

        // ── Freie Fragen: Die Fakten kommen aus den Daten des Programms ──
        // Fürs Bildschirmfoto: den Anfang der letzten Antwort zeigen.
        const anfang = () => js(`(() => { const v = document.getElementById('lotse-verlauf'); const l = [...v.querySelectorAll('.lotse-blase.antwort')].at(-1) ?? v.lastElementChild; v.scrollTop += l.getBoundingClientRect().top - v.getBoundingClientRect().top - 90 })()`)
        const stelle = async (text) => {
          // Erst fragen, wenn die Antwort davor fertig ist.
          for (let t = 0; t < 8000 && (await js(`!!document.querySelector('#lotse-verlauf .lotse-status')`)); t += 100) await warte(100)
          await tippe('#lotse-frage', text)
          await taste('#lotse-frage', 'Enter')
        }
        await stelle('Wie viel Minuten beträgt die Psychosomathische Gesprächsziffer?')
        await bis(`document.querySelectorAll('#lotse-verlauf .lotse-karte').length >= 2 && document.getElementById('lotse-verlauf').textContent.includes('Antwort in')`, 'zur Gesprächsziffer zeigt der Lotse Karten aus den Daten')
        const minuten = await verlauf()
        pruefe(minuten.includes('35100') && minuten.includes('35110') && minuten.includes('mindestens 15 Minuten'), 'die Karten nennen 35100 und 35110 mit mindestens 15 Minuten')
        pruefe(await js(`(() => { const a = [...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1); return !!a.querySelector('.lotse-oben .lotse-marke.prog') && !!a.querySelector('.lotse-ki .lotse-marke.ki') })()`), 'die Angaben des Programms und der Text der KI tragen je ihre Marke')
        await anfang()
        await bild('frage-minuten')

        await stelle('Welche Ziffern kann ich anhand des Regelwerks bei diesem Patienten noch setzen?')
        await bis(`(() => { const a = [...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1); return !!a && a.textContent.includes('laut Regelprüfung') && !!a.querySelector('.lotse-marke.prog') && !a.querySelector('.lotse-ki') })()`, 'die Frage nach dem Patienten beantwortet das Programm ohne Sprachmodell')
        const liste = await verlauf()
        pruefe(liste.includes('Quelle: Regelprüfung des Programms'), 'die Liste nennt die Regelprüfung als Quelle')
        pruefe(liste.includes('Eintragen') && liste.includes('Fundstelle') && liste.includes('Begründung'), 'jeder Vorschlag steht mit Begründung, Eintragstag und Fundstelle da')
        pruefe(await js(`!![...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1).querySelector('.lotse-plus[data-gop]')`), 'die Vorschläge lassen sich per Klick auf das Plus übernehmen')
        await anfang()
        await bild('frage-patient')

        await stelle('Welche Ziffern kann man ab 35 oder unter 30 Jahren setzen?')
        await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('Ziffern mit Altersgrenze unter 30 Jahren')`, 'die Altersfrage bekommt eine Liste aus den Daten')
        pruefe((await verlauf()).includes('01732'), 'die Gesundheitsuntersuchung steht in der Liste ab 35')
        await anfang()
        await bild('frage-alter')

        await stelle('Was ist die Palliativziffer?')
        await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('Dazu stehen im hinterlegten EBM 4 Ziffern')`, 'zur Palliativziffer nennt das Programm alle vier Ziffern')
        await anfang()
        await bild('frage-palliativ')

        await stelle('Was ist ein Botox-Zuschlag?')
        await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('Dazu finde ich nichts')`, 'ohne Treffer sagt der Lotse das, statt zu raten')

        // Die Attrappe „erfindet" auf dieses Stichwort eine Ziffer (03999), die es nicht gibt.
        await stelle('Wie viele Minuten braucht das problemorientierte Gespräch? Probe: erfinde')
        await bis(`!!document.querySelector('#lotse-verlauf .lotse-gesperrt')`, 'eine Antwort mit erfundener Ziffer wird nicht gezeigt')
        pruefe((await js(`document.querySelector('#lotse-verlauf .lotse-gesperrt').innerText`)).includes('03999'), 'der Hinweis nennt die erfundene Ziffer')
        pruefe((await verlauf()).includes('mindestens 10 Minuten'), 'die Karte der 03230 bleibt stehen')
        pruefe(!(await js(`[...document.querySelectorAll('#lotse button')].some((b) => b.textContent.includes('03999'))`)), 'die erfundene Ziffer lässt sich nicht übernehmen')
        await anfang()
        await bild('frage-erfunden')

        // ── Mit Sprachmodell: „Warum?“ in der Prüfung, auch im Patientenfenster ──
        for (let t = 0; t < 8000 && (await js(`!!document.querySelector('#lotse-verlauf .lotse-status')`)); t += 100) await warte(100)
        await reiter('Prüfung')
        await bis(`document.querySelectorAll('.zeile-h .warum').length > 0`, 'die Prüfung zeigt ihre Hinweise')
        await js(`[...document.querySelectorAll('.zeile-h')].find((z) => z.textContent.includes('03220')).querySelector('.warum').click()`)
        await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('Beispielantwort')`, 'mit Sprachmodell fasst der Lotse den Hinweis zusätzlich zusammen')
        const mitModell = await verlauf()
        pruefe(await js(`!!document.querySelector('#lotse-verlauf .lotse-ki .lotse-marke.ki')`), 'der Teil der KI ist als solcher benannt')
        pruefe(mitModell.includes('So gehen Sie vor') && (await js(`!!document.querySelector('#lotse-verlauf .lotse-befund') && !!document.querySelector('#lotse-verlauf .lotse-schritte')`)), 'Befund und Schritte des Programms stehen weiter darüber')
        pruefe(mitModell.includes('(1 Nachrichten)'), 'an das Modell geht nur die Frage zu diesem Hinweis')
        await js(`document.getElementById('lotse-verlauf').scrollTop = 0`)
        await bild('warum-mit-modell')
        await stelle('Und wie oft geht die?')
        await bis(`(document.getElementById('lotse-verlauf')?.textContent.match(/Beispielantwort/g) ?? []).length >= 2`, 'eine Nachfrage zum erklärten Hinweis geht an das Modell')
        for (let t = 0; t < 8000 && (await js(`!!document.querySelector('#lotse-verlauf .lotse-status')`)); t += 100) await warte(100)
        await js(`[...document.querySelectorAll('.gliederung button')].find((b) => b.textContent === 'Nach Patient').click()`)
        await bis(`!!document.querySelector('.patientzeile')`, 'die Liste nach Patienten steht da')
        await klick('.patientzeile')
        await bis(`!!document.querySelector('dialog.patient.mit-lotse #lotse')`, 'im Patientenfenster steht der KI-Lotse neben den Hinweisen')
        await js(`document.querySelector('dialog.patient .zeile-h .warum').click()`)
        await bis(`(document.querySelectorAll('dialog.patient #lotse-verlauf .lotse-warum').length) >= 2`, '„Warum?“ wirkt auch im Patientenfenster')
        for (let t = 0; t < 8000 && (await js(`!!document.querySelector('#lotse-verlauf .lotse-status')`)); t += 100) await warte(100)
        await bild('warum-patientenfenster')
        await js(`document.querySelector('dialog.patient').close()`)
        await js(`[...document.querySelectorAll('.gliederung button')].find((b) => b.textContent === 'Nach Regel').click()`)
        await reiter('Zifferneingabe')
        await bis(`!!document.getElementById('lotse-schalter')`, 'zurück in der Zifferneingabe')

        // ── Patient wechseln: neues Gespräch ──
        await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('anderen wählen')).click()`)
        await bis(`!document.getElementById('lotse-verlauf')?.textContent.includes('Beispielantwort')`, 'ohne Patient beginnt das Gespräch neu')

        // ── Das Fenster selbst hat weiter kein Netz ──
        const netz = await js(`fetch(${JSON.stringify(`${basis}/modelle/probe-modell.gguf`)}).then(() => 'offen', () => 'zu')`)
        pruefe(netz === 'zu', 'das Fenster selbst erreicht den Download nicht')

        // ── Sprachmodell entfernen: nicht mehr im Lotsen, sondern in den Einstellungen ──
        await tippe('#lotse-frage', 'Noch eine Frage')
        await taste('#lotse-frage', 'Enter')
        await bis(`document.getElementById('lotse-verlauf')?.textContent.includes('Noch eine Frage')`, 'vor dem Entfernen läuft ein Gespräch')
        pruefe(!(await js(`[...document.querySelectorAll('#lotse button')].some((b) => b.textContent.includes('Sprachmodell entfernen'))`)), 'im KI-Lotsen gibt es den Knopf „Sprachmodell entfernen“ nicht mehr')
        await js(`[...document.querySelectorAll('.seitenleiste button, .seitenleiste a')].find((b) => b.textContent.trim() === 'Einstellungen').click()`)
        await bis(`!!document.getElementById('sprachmodell-entfernen')`, 'die Einstellungen bieten „Sprachmodell entfernen“ an')
        await klick('#sprachmodell-entfernen')
        await bis(`!!document.getElementById('sprachmodell-ja')`, 'vor dem Löschen fragen die Einstellungen nach')
        await bild('einstellungen-entfernen')
        await klick('#sprachmodell-ja')
        await bis(`!document.getElementById('sprachmodell-entfernen') && !document.getElementById('sprachmodell-ja')`, 'ohne Modell verschwindet der Knopf aus den Einstellungen')
        pruefe(!fs.existsSync(modellordner), 'das Modell ist vom Rechner gelöscht')
        await reiter('Zifferneingabe')
        await bis(`!!document.getElementById('lotse-einrichten')`, 'nach dem Entfernen bietet der Lotse das Laden wieder an')
        pruefe(!(await lotse()).includes('Noch eine Frage'), 'das Gespräch ist nach dem Entfernen leer')
      }
    } catch (e) {
      if (e !== null) pruefe(false, `Ablauf ohne Ausnahme (${e instanceof Error ? e.message : e})`)
    }
    for (const f of [werkzeug, neuDatei]) fs.rmSync(f, { force: true })
    console.log(fehler.length === 0 ? 'PROBE KI: in Ordnung' : `PROBE KI: GESCHEITERT — ${fehler.join('; ')}`)
    app.exit(fehler.length === 0 ? 0 : 1)
  })
})
