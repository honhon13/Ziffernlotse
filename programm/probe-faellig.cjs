'use strict'

/**
 * Abnahme der Reiter „Fällig-Liste" und „Bilanz" im echten Fenster: Ein
 * erfundenes CON-Paket (1/2026 – 4/2026) wird hochgeladen; die Fällig-Liste
 * zeigt, was bei wem ansteht, lässt sich filtern, ausblenden und führt in die
 * Zifferneingabe. Eine zweite Version desselben Quartals bestätigt in der
 * Bilanz, was umgesetzt ist.
 *
 *   ZL_PROBE_ORDNER=<leerer Ordner> npx electron probe-faellig.cjs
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

const ordner = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-faellig-'))
app.setPath('userData', ordner)

const werkzeug = path.join(ordner, '..', `${path.basename(ordner)}-testhilfe.cjs`)
require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '..', 'kern', 'kvabrechnung', 'testhilfe.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: werkzeug, logLevel: 'silent' })
const { baueTestdatei } = require(werkzeug)

const quartale = ['2026-1', '2026-2', '2026-3', '2026-4']
const tagIm = (q) => `${q.slice(0, 4)}-${String((Number(q.slice(5)) - 1) * 3 + 1).padStart(2, '0')}-12`
const NAMEN = ['Ahorn', 'Birke', 'Chicorée', 'Dattel', 'Erle', 'Fichte', 'Ginster', 'Hasel', 'Iris', 'Jasmin', 'Kiefer', 'Linde']
/**
 * Zwölf Patienten, alle 1950 geboren. Nr. 12 war zuletzt in 3/2026 da.
 * Nr. 1 hatte in 1/2026 die Gesundheitsuntersuchung (die Praxis rechnet sie also ab).
 * Grippeimpfung in 4/2026: Nr. 1–3 — in der zweiten Version auch Nr. 4 und 5.
 */
const scheine = (q, geimpftBis) =>
  Array.from({ length: 12 }, (_, i) => i + 1)
    .filter((nr) => nr !== 12 || q !== '2026-4')
    .map((nr) => ({
      patientennummer: String(nr),
      name: NAMEN[nr - 1],
      vorname: 'Probe',
      quartal: q,
      geburtsdatum: '1950-03-01',
      leistungen: [{ datum: tagIm(q), gop: '03004' }, ...(nr === 1 && q === '2026-1' ? [{ datum: tagIm(q), gop: '01732' }] : []), ...(q === '2026-4' && nr <= geimpftBis ? [{ datum: tagIm(q), gop: '89111' }] : [])],
      diagnosen: [['J06.9', 'G']],
    }))
const paket = (vorsatz, geimpftBis) => quartale.map((q) => ({ name: `${vorsatz}${q.replace('-', 'Q')}.CON`, bytes: [...Buffer.from(baueTestdatei(scheine(q, geimpftBis)), 'latin1')] }))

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
    fenster.setSize(1280, 1100)
    const js = (code) => fenster.webContents.executeJavaScript(code)
    const bis = async (code, was, hoechstens = 8000) => {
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
    const lade = (dateien) => js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(dateien)}.map((d) => ({ name: d.name, geaendert: Date.now(), daten: new Uint8Array(d.bytes) })), kommentar: '', aktivieren: true })`)
    const patienten = () => js(`[...document.querySelectorAll('.faellig-person')].map((p) => p.dataset.patient)`)
    const posten = (nr) => js(`[...document.querySelectorAll('.faellig-person[data-patient="${nr}"] .faellig-posten .ziffer')].map((z) => z.textContent)`)
    if (await js(`!!document.querySelector('dialog.einrichtung[open]')`)) {
      await js(`document.getElementById('einrichtung-verstanden').click()`)
      await js(`(() => { for (let i = 0; i < 3 && document.getElementById('einrichtung-weiter'); i++) document.getElementById('einrichtung-weiter').click(); document.getElementById('einrichtung-fertig').click() })()`)
      await warte(300)
    }

    try {
      // ── Fällig-Liste ───────────────────────────────────────────────────────
      pruefe(await js(`['Fällig-Liste', 'Bilanz'].every((t) => [...document.querySelectorAll('.seitenleiste .reiter')].some((b) => b.textContent.trim() === t))`), 'die Seitenleiste hat die Reiter „Fällig-Liste" und „Bilanz"')
      await reiter('Fällig-Liste')
      await bis(`!!document.getElementById('faellig-ohne-version')`, 'Fällig-Liste ohne aktive Version: Hinweis und Weg zum Dateiupload')
      await reiter('Bilanz')
      await bis(`!!document.getElementById('bilanz-ohne-version')`, 'Bilanz ohne Version: Hinweis und Weg zum Dateiupload')

      const a = await lade(paket('Z01', 3))
      pruefe(a.ok, `Paket hochgeladen und aktiv (${a.meldung ?? ''})`)
      await reiter('Prüfung')
      await warte(600)
      await reiter('Fällig-Liste')
      await bis(`!!document.getElementById('faellig-tag')`, 'die Fällig-Liste hat ein Feld für den gedachten Besuchstag')
      // Fester Besuchstag — die Probe läuft an jedem Datum gleich.
      await js(`(() => { const f = document.getElementById('faellig-tag'); f.value = '2026-11-20'; f.dispatchEvent(new Event('change')) })()`)
      await bis(`!!document.getElementById('faellig-kopf')`, 'die Liste ist berechnet')
      pruefe(!!(await js(`document.getElementById('aktive-version')?.innerText`)), 'oben steht die aktive Version')

      const alle = await patienten()
      // Nr. 1–3 sind geimpft; bei ihnen bleibt (ohne kurze Vorgeschichte) nichts Sicheres offen — außer weiteren Impfungen.
      pruefe(['4', '5', '12'].every((nr) => alle.includes(nr)), `Patienten ohne Grippeimpfung stehen auf der Liste (${alle.join(', ')})`)
      pruefe((await posten('4')).includes('89111'), 'bei Nr. 4 steht die Grippeimpfung 89111')
      pruefe(!(await posten('1')).includes('89111'), 'bei Nr. 1 (geimpft) steht sie nicht')
      const kopf = await js(`document.getElementById('faellig-kopf').innerText`)
      pruefe(/12 Patienten angesehen/.test(kopf) && /1\/2026 bis 4\/2026/.test(kopf), `Kopf nennt Umfang und Grundlage (${kopf.replace(/\n/g, ' | ').slice(0, 160)})`)
      pruefe(/Chicorée|Dattel/.test(await js(`document.querySelector('.faellig-person[data-patient="4"] h3').textContent`)), 'die Liste nennt den Namen aus der Datei')
      pruefe(/noch nicht da/.test(await js(`document.querySelector('.faellig-person[data-patient="12"] header p').textContent`)), 'Nr. 12 ist als „in 4/2026 noch nicht da" gekennzeichnet')
      await bild('faellig-liste')
      pruefe(await js(`!!document.querySelector('#menue-faellig-ausgabe #faellig-csv') && !!document.querySelector('#menue-faellig-ausgabe #faellig-drucken')`), 'Fällig-Liste: CSV und Drucken stehen im Menü „Exportieren“')

      // Vorsorge aus kurzer Vorgeschichte ist zunächst verborgen.
      pruefe(!(await posten('4')).includes('01732'), 'die Gesundheitsuntersuchung aus kurzer Vorgeschichte ist zunächst verborgen')
      await js(`document.getElementById('faellig-unsicher').click()`)
      await bis(`[...document.querySelectorAll('.faellig-person[data-patient="4"] .ziffer')].some((z) => z.textContent === '01732')`, 'mit dem Schalter erscheint sie — als „kurze Vorgeschichte" gekennzeichnet')
      pruefe(await js(`!!document.querySelector('.faellig-person[data-patient="4"] .faellig-unsicher')`), 'der Posten trägt die Marke „kurze Vorgeschichte"')
      await js(`document.getElementById('faellig-unsicher').click()`)
      await warte(200)

      // Kacheln: nur Impfungen; nur, wer noch nicht da war.
      await js(`document.querySelector('#faellig-kacheln [data-gruppe="impfung"]').click()`)
      await bis(`[...document.querySelectorAll('.faellig-posten .marke:first-child')].every((m) => m.textContent === 'Impfung') && document.querySelectorAll('.faellig-posten').length > 0`, 'Kachel „Impfung": nur Impfungen')
      await js(`document.querySelector('#faellig-kacheln [data-gruppe="impfung"]').click()`)
      await js(`document.getElementById('faellig-nicht-da').click()`)
      await bis(`document.querySelectorAll('.faellig-person').length === 1 && document.querySelector('.faellig-person').dataset.patient === '12'`, 'Kachel „noch nicht da": nur Nr. 12')
      await js(`document.getElementById('faellig-nicht-da').click()`)

      // Suche nach Name.
      await js(`(() => { const f = document.getElementById('faellig-suche'); f.value = 'dattel'; f.dispatchEvent(new Event('input')) })()`)
      await bis(`document.querySelectorAll('.faellig-person').length === 1 && document.querySelector('.faellig-person').dataset.patient === '4'`, 'die Suche findet den Patienten nach Name')
      await js(`(() => { const f = document.getElementById('faellig-suche'); f.value = ''; f.dispatchEvent(new Event('input')) })()`)

      // Ausblenden — gespeichert, über Versionen hinweg.
      const vorher = (await posten('5')).length
      await js(`[...document.querySelectorAll('.faellig-person[data-patient="5"] .faellig-posten')].find((p) => p.querySelector('.ziffer').textContent === '89111').querySelector('.faellig-aus').click()`)
      await bis(`![...document.querySelectorAll('.faellig-person[data-patient="5"] .ziffer')].some((z) => z.textContent === '89111')`, 'ein ausgeblendeter Vorschlag verschwindet')
      pruefe((await posten('5')).length === vorher - 1, 'die übrigen Vorschläge des Patienten bleiben')
      await warte(300)
      const gespeichert = (await js(`window.ziffernlotse.pakete.stand()`)).faelligAus
      pruefe(gespeichert.length === 1 && /\|5\|89111$/.test(gespeichert[0]), `das Ausblenden ist gespeichert (${gespeichert.join()})`)
      await js(`document.getElementById('faellig-ausgeblendete').click()`)
      await bis(`!!document.querySelector('.faellig-person[data-patient="5"] .faellig-posten.erledigt')`, '„Ausgeblendete zeigen" bringt ihn blass zurück')
      await js(`document.getElementById('faellig-ausgeblendete').click()`)

      // In die Zifferneingabe: Patient gewählt, Vorschläge dort.
      await js(`document.querySelector('.faellig-person[data-patient="4"] .faellig-eintragen').click()`)
      await bis(`document.querySelector('.seitenleiste .reiter[aria-current="page"]')?.textContent.trim() === 'Zifferneingabe'`, '„In der Zifferneingabe öffnen" wechselt den Reiter')
      await bis(`/Dattel/.test(document.querySelector('main').innerText) && [...document.querySelectorAll('.vorschlaege .ziffer')].some((z) => z.textContent === '89111')`, 'dort ist der Patient gewählt, mit der Grippeimpfung als Vorschlag')

      // ── Bilanz ─────────────────────────────────────────────────────────────
      const eins = (await js(`window.ziffernlotse.pakete.stand()`)).aktiv
      const b1 = await js(`window.ziffernlotse.pakete.bilanz()`)
      pruefe(b1.ok && b1.bilanz.quartal === '2026-4' && b1.bilanz.versionen.length === 1 && b1.bilanz.umgesetztCent === 0, 'Bilanz mit einer Version ohne Haken: nichts umgesetzt')
      const offenVorher = b1.bilanz.mehr.offen.anzahl
      pruefe(offenVorher >= 2, `die Prüfung hat offene Hinweise mit Honorar (${offenVorher})`)
      // Vor dem ersten Haken: das Mögliche steht vorn, kein „0 € gebracht“ und kein „Es fehlen“.
      await reiter('Bilanz')
      await bis(`document.getElementById('bilanz-kopf')?.dataset.amAnfang === 'true'`, 'Bilanz vor dem ersten Haken: Kopf im Anfangszustand')
      pruefe(/^Möglich in /.test(await js(`document.querySelector('#bilanz-kopf .kopfzeile b').textContent`)), 'Bilanz vor dem ersten Haken: nennt, was möglich ist')
      pruefe(!/gebracht\s*$|Es fehlen/.test(await js(`document.querySelector('#bilanz-kopf .kopfzeile b').textContent + ' ' + document.getElementById('bilanz-lizenz').innerText`)), 'Bilanz vor dem ersten Haken: kein „0 € gebracht“, kein „Es fehlen“')
      await reiter('Prüfung')
      await bis(`/offen/.test(document.querySelector('#pruefstand .zahlen')?.textContent ?? '')`, 'Prüfung: der Stand steht unter dem Titel')
      pruefe(/Mögliches Mehrhonorar ?rund /.test(await js(`document.getElementById('pruefstand').textContent`)), 'Prüfung: offene Beträge getrennt nach Streichrisiko und Mehrhonorar')
      pruefe(!(await js(`!!document.querySelector('.pruefergebnis .fortschritt, .kachelstand')`)), 'Prüfung: kein zweiter Fortschrittsbalken neben den Feldern')
      pruefe(!(await js(`!!document.querySelector('.offenfenster')`)) && (await js(`document.getElementById('noch-offen').closest('#pruefergebnis') !== null`)), 'Prüfung: kein Fenster oben rechts mehr, die Balken stehen in den vier Feldern')
      // Vier Felder mit Balken; ein Haken senkt genau den Balken seiner Art, zurückgenommen steigt er wieder.
      const balken = () => js(`JSON.stringify([...document.querySelectorAll('#noch-offen .kachel')].map((x) => ({ art: x.className.split(' ')[1], text: x.querySelector('.text').textContent, offen: Number(x.dataset.offen), gesamt: Number(x.dataset.gesamt), hoehe: parseFloat(x.querySelector('.fuellung').style.height) })))`).then(JSON.parse)
      const start = await balken()
      pruefe(start.length === 4 && start.every((x) => x.offen === x.gesamt && x.hoehe === (x.gesamt ? 100 : 0)), `„Noch offen“: vier Balken, ohne Haken voll (${JSON.stringify(start)})`)
      const art = start.find((x) => x.gesamt > 0).art
      const haken = `document.querySelector('.klappe.${art} .zeile-h > input')`
      await js(`${haken}.click()`)
      await bis(`Number(document.querySelector('#noch-offen .kachel.${art}').dataset.offen) === ${start.find((x) => x.art === art).offen - 1}`, '„Noch offen“: ein Haken zählt sofort')
      await bis(`parseFloat(document.querySelector('#noch-offen .kachel.${art} .fuellung').style.height) < 100`, '„Noch offen“: der Balken sinkt')
      pruefe(new RegExp(`${start.find((x) => x.art === art).offen - 1} von ${start.find((x) => x.art === art).gesamt} offen`).test((await balken()).find((x) => x.art === art).text), '„Noch offen“: das Feld nennt „x von y offen“')
      pruefe(await js(`(() => { const f = document.querySelector('#noch-offen .kachel.${art}').getBoundingClientRect(), r = document.querySelector('#noch-offen .kachel.${art} .rohr').getBoundingClientRect(), t = document.querySelector('#noch-offen .kachel.${art} .text').getBoundingClientRect(); return r.right <= f.right && r.left >= t.right && f.right - r.right < 24 })()`), '„Noch offen“: der Balken steht rechtsbündig im Feld, neben dem Text')
      pruefe((await balken()).filter((x) => x.art !== art).every((x) => x.offen === x.gesamt), '„Noch offen“: die anderen Balken bleiben')
      await js(`(() => { const s = document.getElementById('suche'); s.value = 'gibtesnicht'; s.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      pruefe((await balken()).every((x, i) => x.gesamt === start[i].gesamt) && /nur nach Suche/.test(await js(`document.getElementById('pruefstand').textContent`)), '„Noch offen“: die Suche ändert die Balken nicht, der Stand unter dem Titel nennt den Ausschnitt')
      await js(`(() => { const s = document.getElementById('suche'); s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      const leiste = `getComputedStyle(document.getElementById('noch-offen-leiste')).visibility`
      pruefe((await js(leiste)) === 'hidden', '„Noch offen“: oben auf der Seite keine Leiste')
      await js(`document.querySelectorAll('.pruefergebnis details.klappe').forEach((k) => { k.open = true }); window.scrollTo(0, window.scrollY + document.getElementById('noch-offen').getBoundingClientRect().bottom + 20)`)
      await bis(`${leiste} === 'visible' && Math.abs(document.querySelector('.offenleiste-innen').getBoundingClientRect().top) < 1`, '„Noch offen“: beim Rollen steht die schmale Leiste oben')
      await bild('pruefung-leiste')
      await js(`${haken}.click()`)
      pruefe((await js(leiste)) === 'visible', '„Noch offen“: die Leiste bleibt beim Abhaken stehen')
      await js(`document.querySelectorAll('.pruefergebnis details.klappe').forEach((k) => { k.open = false }); window.scrollTo(0, 0)`)
      await bis(`${leiste} === 'hidden' && document.querySelector('#noch-offen .kachel.${art}').dataset.offen === document.querySelector('#noch-offen .kachel.${art}').dataset.gesamt`, '„Noch offen“: Haken zurückgenommen, wieder voll und ohne Leiste')
      // „Regel ansehen“ an der aufgeklappten Regel; das Regelwerk mit Suche und Zwischenüberschriften.
      await js(`document.querySelector('details.klappe > summary').click()`)
      await bis(`!!document.querySelector('details.klappe[open] .regel-ansehen')`, 'Prüfung: aufgeklappte Regel bietet „Regel ansehen“')
      await js(`document.querySelector('details.klappe[open] .regel-ansehen > summary').click()`)
      await bis(`(document.querySelector('details.klappe[open] .regel-ansehen[open] p')?.textContent ?? '').length > 20`, 'Prüfung: „Regel ansehen“ zeigt die Beschreibung der Regel')
      await bild('pruefung-regel-ansehen')
      await reiter('Regelwerk')
      await bis(`document.querySelectorAll('.regelgruppe > h3').length >= 3`, 'Regelwerk: Zwischenüberschriften je Art')
      await js(`(() => { const f = document.getElementById('regelwerk-suche'); f.value = 'grippe'; f.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      const gefunden = await js(`document.querySelectorAll('.regel:not([hidden])').length`)
      pruefe(gefunden >= 1 && gefunden < 10 && /von/.test(await js(`document.getElementById('regelwerk-treffer').textContent`)), `Regelwerk: die Suche grenzt ein (${gefunden} Treffer zu „grippe“)`)
      await bild('regelwerk-suche')
      await js(`(() => { const f = document.getElementById('regelwerk-suche'); f.value = 'gibtesnicht'; f.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      pruefe(/Keine Regel/.test(await js(`document.getElementById('regelwerk-treffer').textContent`)), 'Regelwerk: ohne Treffer steht das da')
      // Ein Haken in der Prüfung: Grippeimpfung bei Nr. 6.
      const h1 = await js(`window.ziffernlotse.pakete.setzeErledigt(${JSON.stringify(eins)}, ['IMPFUNG_GRIPPE_MOEGLICH|6|2026-4|89111'], true)`)
      pruefe(h1.ok, 'ein Haken „erledigt" gesetzt')
      await reiter('Bilanz')
      await bis(`document.querySelector('#bilanz-tabelle tr[data-richtung="mehr"] td[data-stand="abgehakt"] b')?.textContent === '1'`, 'Bilanz: ein Hinweis abgehakt')
      pruefe(Number(await js(`document.getElementById('bilanz-kopf').dataset.umgesetztCent`)) > 0 && /gebracht$/.test(await js(`document.querySelector('#bilanz-kopf .kopfzeile b').textContent`)), 'der abgehakte Hinweis zählt in Euro, der Kopf nennt jetzt das Gebrachte')
      pruefe(/Eine Version/.test(await js(`document.getElementById('bilanz-versionen').innerText`)), 'die Grundlage nennt die eine Version — und dass erst eine neuere Datei bestätigt')
      pruefe(/Testzeitraum/.test(await js(`document.getElementById('bilanz-kopf').innerText`)) && (await js(`document.getElementById('bilanz-kopf').dataset.lizenzCent`)) === '29700', 'ohne Lizenz: Preis der Lizenz als Maß (297 € im Quartal), als Annahme benannt')

      // Zweite Version desselben Quartals: Nr. 4 und 5 sind jetzt geimpft → in der Datei bestätigt.
      const b = await lade(paket('Z02', 5))
      pruefe(b.ok, `zweite Version hochgeladen und aktiv (${b.meldung ?? ''})`)
      await reiter('Prüfung')
      await warte(600)
      await reiter('Bilanz')
      await bis(`document.querySelector('#bilanz-tabelle tr[data-richtung="mehr"] td[data-stand="bestaetigt"] b')?.textContent === '2'`, 'Bilanz: zwei Hinweise in der Datei bestätigt (Nr. 4 und 5)')
      pruefe((await js(`document.querySelector('#bilanz-tabelle tr[data-richtung="mehr"] td[data-stand="abgehakt"] b').textContent`)) === '1', 'der Haken aus der ersten Version gilt weiter')
      pruefe((await js(`document.querySelector('#bilanz-tabelle tr[data-richtung="mehr"] td[data-stand="offen"] b').textContent`)) === String(offenVorher - 3), 'offen ist, was weder bestätigt noch abgehakt ist')
      pruefe(/2 Versionen/.test(await js(`document.getElementById('bilanz-versionen').innerText`)), 'die Grundlage nennt beide Versionen')
      pruefe(await js(`!!document.querySelector('#bilanz-regeln li')`), 'die Bilanz nennt, womit das meiste erreicht wurde')
      await bild('bilanz')
      await js(`document.getElementById('bilanz-offen').click()`)
      await bis(`document.querySelector('.seitenleiste .reiter[aria-current="page"]')?.textContent.trim() === 'Prüfung'`, 'die Kachel „Noch offen" führt in die Prüfung')

      // ── KI-Lotse: „Wer ist fällig?“ nennt dieselben Patienten wie die Fällig-Liste ──
      await reiter('Fällig-Liste')
      await bis(`!!document.querySelector('#faellig-kacheln [data-gruppe] .betrag')`, 'die Fällig-Liste steht für die neue Version')
      // Der Reiter zeichnet nach dem Rechnen noch einmal — lesen, bis die Kacheln stehen bleiben.
      let kacheln = {}
      for (let t = 0; t < 8000 && Object.keys(kacheln).length === 0; t += 200) {
        await warte(200)
        kacheln = await js(`Object.fromEntries([...document.querySelectorAll('#faellig-kacheln [data-gruppe]')].map((k) => [k.dataset.gruppe, k.querySelector('.betrag').textContent]))`)
      }
      const gruppe = ['impfung', 'vorsorge'].find((g) => /^[1-9]\d* Patient/.test(kacheln[g] ?? '')) ?? 'impfung'
      const imReiter = /^(\d+) Patient/.exec(kacheln[gruppe] ?? '')?.[1] ?? '?'
      await reiter('Zifferneingabe')
      await bis(`!!document.getElementById('lotse-schalter')`, 'die Zifferneingabe hat den KI-Lotsen')
      await js(`document.getElementById('lotse-schalter').click()`)
      await bis(`!!document.getElementById('lotse-frage')`, 'der KI-Lotse ist ohne Sprachmodell benutzbar')
      await js(`(() => { const f = document.getElementById('lotse-frage'); f.value = ${JSON.stringify(gruppe === 'impfung' ? 'Wer ist für eine Impfung fällig?' : 'Wer ist für die Vorsorge fällig?')}; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })()`)
      await bis(`[...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1)?.textContent.includes('Quelle: Reiter „Fällig-Liste“')`, 'der Lotse beantwortet die Frage aus der Fällig-Liste', 30000)
      const antwort = await js(`(() => { const a = [...document.querySelectorAll('#lotse-verlauf .lotse-blase.antwort')].at(-1); return { text: [...a.children].filter((e) => !e.classList.contains('lotse-personen')).map((e) => e.textContent).join('\\n'), namen: [...a.querySelectorAll('.lotse-person b')].map((b) => b.textContent), geheim: [...a.querySelectorAll('.lotse-person b')].every((b) => b.hasAttribute('data-geheim')) } })()`)
      const imLotsen = /(?:ist|sind) (\d+) Patient/.exec(antwort.text)?.[1] ?? '?'
      pruefe(imReiter !== '?' && imLotsen === imReiter, `der Lotse zählt so viele Patienten wie die Kachel im Reiter (${imLotsen} / ${imReiter})`)
      pruefe(antwort.namen.length === Math.min(8, Number(imLotsen)) && antwort.geheim, `darunter stehen die Patienten mit Namen (${antwort.namen.length})`)
      pruefe(antwort.namen.length > 0 && antwort.namen.every((n) => !antwort.text.includes(n.split(',')[0].trim())), 'die Namen stehen nur in der Liste, nicht im Text der Antwort')
      pruefe(antwort.text.includes('20.11.2026'), 'die Antwort nennt den gedachten Besuchstag aus dem Reiter')
      await js(`(() => { const v = document.getElementById('lotse-verlauf'); const l = [...v.querySelectorAll('.lotse-blase.antwort')].at(-1); v.scrollTop += l.getBoundingClientRect().top - v.getBoundingClientRect().top - 60 })()`)
      await bild('lotse-faellig')
      await js(`[...document.querySelectorAll('#lotse-verlauf .lotse-person button')][0].click()`)
      await bis(`!!document.querySelector('#lotse-verlauf') && /Nr\\. \\d+/.test(document.querySelector('.patientenkopf, #patient-kopf, #ziffern-patient')?.innerText ?? document.body.innerText)`, '„Öffnen“ wählt den Patienten in der Zifferneingabe')

      // Das Ausblenden hat den zweiten Upload überstanden.
      pruefe((await js(`window.ziffernlotse.pakete.stand()`)).faelligAus.length === 1, 'das Ausblenden in der Fällig-Liste gilt auch für die neue Version')
    } catch (e) {
      pruefe(false, `Ausnahme: ${e.message}`)
    }
    console.log(fehler.length ? `\nPROBE FAELLIG: ${fehler.length} FEHLT` : '\nPROBE FAELLIG: in Ordnung')
    app.exit(fehler.length ? 1 : 0)
  })
})
