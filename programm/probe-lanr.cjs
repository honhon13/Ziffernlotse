'use strict'

/**
 * Abnahme „Ärzte und LANR“ im echten Fenster — über direkte Aufrufe der
 * Schnittstelle (`window.ziffernlotse.aerzte.*`, also IPC an den Hauptprozess)
 * und über die Oberfläche:
 *
 *   1. ohne LANR: jeder betroffene Reiter zeigt den Hinweis, der Knopf führt in die Einstellungen
 *   2. API: eine falsche Prüfziffer wird abgelehnt, nichts gespeichert
 *   3. API: zwei Ärzte speichern → in einstellungen.json, `lade` liefert sie, die offene Seite zeigt sie sofort
 *   4. jeder Reiter zeigt beide LANR
 *   5. API-Änderung, während ein Reiter offen ist → er zeigt den neuen Wert ohne Neustart
 *   6. Oberfläche: falsche LANR → Meldung, nichts gespeichert; richtige → gespeichert; eine bestehende ändern
 *   7. andere Einstellungen speichern lässt die Ärzte stehen
 *   8. CON-Paket: Prüfzeiten nennen den Namen aus den Einstellungen, fremde LANR werden gemeldet
 *   9. Fenster neu laden → die Ärzte sind wieder da; alle entfernen → Hinweis überall
 *
 *   ZL_PROBE_ORDNER=<leerer Ordner> npx electron probe-lanr.cjs
 *   (mit ZL_PROBE_BILDER=<Ordner> zusätzlich Bilder)
 *
 * Alle Namen und Nummern sind erfunden.
 */

const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

// Um die Anmeldung geht es hier nicht: ohne Kundenkonto, wie ein Bau ohne Dienst (`probe-konto.cjs` prüft sie).
process.env.ZL_PROBE_OHNE_KONTO = '1'

const ordner = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-lanr-'))
app.setPath('userData', ordner)
fs.mkdirSync(ordner, { recursive: true })
const datei = path.join(ordner, 'einstellungen.json')
fs.writeFileSync(datei, JSON.stringify({ eingerichtet: true }))
const gespeichert = () => JSON.parse(fs.readFileSync(datei, 'utf8'))

// ── Erfundenes Paket: zwei Ärzte, einer davon steht später in den Einstellungen ──
const werkzeug = path.join(ordner, '..', `${path.basename(ordner)}-testhilfe.cjs`)
require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '..', 'kern', 'kvabrechnung', 'testhilfe.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: werkzeug, logLevel: 'silent' })
const { baueTestdatei } = require(werkzeug)
// 111111 → Prüfziffer 1: gültig. 222222 → Prüfziffer 2: die 0 an Stelle 7 ist ungültig — als Abrechnungsdaten trotzdem lesbar.
const A = '111111101'
const B = '222222201'
const quartale = ['2026-1', '2026-2', '2026-3', '2026-4']
const monat = (q, i) => `${q.slice(0, 4)}-${String((Number(q.slice(5)) - 1) * 3 + 1 + i).padStart(2, '0')}`
const scheineVon = (q) => [
  {
    patientennummer: '1',
    name: 'Erfunden1',
    vorname: 'Probe',
    quartal: q,
    geburtsdatum: '1950-01-01',
    leistungen: [
      { datum: `${monat(q, 0)}-05`, gop: '03000', lanr: A },
      { datum: `${monat(q, 0)}-06`, gop: '01410', lanr: A, anzahl: 5 },
      { datum: `${monat(q, 0)}-07`, gop: '01410', lanr: B, anzahl: 1 },
    ],
    diagnosen: [['J06.9', 'G']],
  },
]
const dateien = quartale.map((q) => ({ name: `Z01${q.replace('-', 'Q')}.CON`, bytes: [...Buffer.from(baueTestdatei(scheineVon(q), [[A, 'Anna', 'Kopfname'], [B, 'Bert', 'Kopfname']]), 'latin1')] }))

const ANNA = { name: 'Dr. Anna Beispiel', lanr: '123456601', umfang: 1 }
const BERT = { name: 'Bert Muster', lanr: '250000703', umfang: 1 }
const REITER = [
  ['dateiupload', 'Dateiupload'],
  ['pruefung', 'Prüfung'],
  ['faellig', 'Fällig-Liste'],
  ['vorhaltepauschale', 'Vorhaltepauschale'],
  ['pruefzeiten', 'Prüfzeiten GKV'],
  ['ziffern', 'Zifferneingabe'],
  ['bilanz', 'Bilanz'],
]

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
    fenster.setSize(1400, 1000)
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
    const reiter = async (id) => {
      await js(`document.querySelector('.seitenleiste [data-reiter="${id}"]').click()`)
      await warte(250)
    }
    const leiste = () => js(`(() => { const l = document.getElementById('lanr-leiste'); return l ? { fehlt: l.classList.contains('fehlt'), text: l.innerText, reiter: l.dataset.reiter } : null })()`)
    const api = (aufruf) => js(`window.ziffernlotse.aerzte.${aufruf}`)
    const tippe = (id, wert) => js(`(() => { const f = document.getElementById('${id}'); f.focus(); f.value = ${JSON.stringify(wert)}; f.dispatchEvent(new Event('input', { bubbles: true })); })()`)
    const verlasse = (id) => js(`document.getElementById('${id}').dispatchEvent(new Event('change', { bubbles: true }))`)
    // Eine Karte „Neu in dieser Version“ stünde im Weg.
    if (await js(`!!document.querySelector('dialog.neuerungen')`)) await js(`document.getElementById(document.getElementById('neuerungen-ueberspringen') ? 'neuerungen-ueberspringen' : 'neuerungen-verstanden').click()`)

    try {
      // ── 1. Ohne LANR ──
      for (const [id, titel] of REITER) {
        await reiter(id)
        const l = await leiste()
        pruefe(l && l.fehlt && l.reiter === id && /Noch keine LANR hinterlegt/.test(l.text), `1. ${titel}: gut sichtbarer Hinweis „Noch keine LANR hinterlegt“`)
        pruefe(await js(`document.getElementById('lanr-zu-einstellungen')?.textContent === 'Zu den Einstellungen'`), `1. ${titel}: Knopf „Zu den Einstellungen“`)
        if (id === 'pruefung') await bild('lanr-1-hinweis-pruefung')
      }
      await reiter('regelwerk')
      pruefe(!(await leiste()), '1. Regelwerk braucht keine LANR: keine Leiste')
      await reiter('vorhaltepauschale')
      await js(`document.getElementById('lanr-zu-einstellungen').click()`)
      await bis(`!!document.getElementById('aerzte') && document.querySelector('.seitenleiste [data-reiter="einstellungen"]').getAttribute('aria-current') === 'page'`, '1. der Knopf führt direkt in die Einstellungen, Karte „Ärztinnen und Ärzte“')
      pruefe(await js(`document.activeElement?.id === 'arzt-neu-name'`), '1. der Cursor steht im Feld für den Namen')

      // ── 2. API: falsche Prüfziffer ──
      const falsch = await api(`speichere([{ name: 'Falsch', lanr: '123456101' }])`)
      pruefe(falsch.ok === false && /Prüfziffer/.test(falsch.meldung) && falsch.feld === 'lanr', `2. API lehnt eine falsche Prüfziffer ab („${falsch.meldung}“)`)
      const kurz = await api(`speichere([{ name: 'Kurz', lanr: '12345' }])`)
      pruefe(kurz.ok === false && /genau 9 Ziffern/.test(kurz.meldung), '2. API lehnt eine zu kurze LANR ab')
      pruefe(gespeichert().aerzte === undefined, '2. in einstellungen.json steht nichts')

      // ── 3. API: speichern und laden ──
      const ja = await api(`speichere(${JSON.stringify([ANNA, BERT])})`)
      pruefe(ja.ok === true, '3. API speichert zwei Ärzte')
      pruefe(JSON.stringify(gespeichert().aerzte) === JSON.stringify([ANNA, BERT]), '3. sie stehen in einstellungen.json (Schlüssel „aerzte“)')
      pruefe(gespeichert().eingerichtet === true, '3. die übrigen Einstellungen bleiben')
      pruefe(JSON.stringify(await api('lade()')) === JSON.stringify([ANNA, BERT]), '3. API „lade“ liefert sie zurück')
      await bis(`document.querySelectorAll('#aerzteliste li').length === 2 && document.getElementById('arzt-lanr-1').value === '250000703'`, '3. die offenen Einstellungen zeigen sie sofort')

      // ── 4. Jeder Reiter zeigt sie ──
      for (const [id, titel] of REITER) {
        await reiter(id)
        const l = await leiste()
        pruefe(l && !l.fehlt && l.text.includes('Dr. Anna Beispiel (LANR 123456601)') && l.text.includes('Bert Muster (LANR 250000703)'), `4. ${titel}: zeigt beide Ärzte mit LANR`)
      }
      await bild('lanr-4-ziffern')

      // ── 5. Änderung kommt ohne Neustart an ──
      for (const [id, titel] of REITER) {
        await reiter(id)
        const lanr = id === 'pruefzeiten' ? '999999900' : '100000601'
        await api(`speichere(${JSON.stringify([{ ...ANNA, lanr }, BERT])})`)
        await bis(`(document.getElementById('lanr-leiste')?.innerText ?? '').includes('${lanr}') && !document.getElementById('lanr-leiste').innerText.includes('123456601')`, `5. ${titel}: neue LANR erscheint sofort, die alte ist weg`)
        await api(`speichere(${JSON.stringify([ANNA, BERT])})`)
        await bis(`(document.getElementById('lanr-leiste')?.innerText ?? '').includes('123456601')`, `5. ${titel}: und zurück`)
      }

      // ── 6. Über die Oberfläche ──
      await js(`document.querySelector('.seitenleiste [data-reiter="einstellungen"]').click()`)
      await bis(`!!document.getElementById('arzt-neu-lanr')`, '6. Einstellungen offen')
      await tippe('arzt-neu-name', 'Carla Test')
      await tippe('arzt-neu-lanr', '010000 2 01')
      await bis(`document.getElementById('arzt-neu-pruefung').className.includes('falsch') && /Prüfziffer/.test(document.getElementById('arzt-neu-pruefung').textContent)`, '6. schon beim Tippen: Prüfziffer passt nicht')
      await bild('lanr-6-falsch')
      await js(`document.getElementById('arzt-hinzufuegen').click()`)
      await bis(`/Zur Arztnummer 010000 gehört die 1, eingetragen ist die 2/.test(document.getElementById('arzt-fehler-neu')?.textContent ?? '')`, '6. „Hinzufügen“ mit falscher LANR: klare Fehlermeldung')
      pruefe(gespeichert().aerzte.length === 2, '6. nichts gespeichert')
      pruefe(await js(`document.getElementById('arzt-neu-lanr').value === '010000 2 01' && document.getElementById('arzt-neu-lanr').getAttribute('aria-invalid') === 'true'`), '6. die Eingabe bleibt stehen und ist markiert')
      await tippe('arzt-neu-lanr', '010000101')
      await bis(`document.getElementById('arzt-neu-pruefung').className.includes('gut')`, '6. beim Tippen: gültig')
      await js(`document.getElementById('arzt-hinzufuegen').click()`)
      await bis(`document.querySelectorAll('#aerzteliste li').length === 3`, '6. „Hinzufügen“: dritter Arzt in der Liste')
      pruefe(gespeichert().aerzte.at(-1)?.lanr === '010000101' && gespeichert().aerzte.at(-1)?.name === 'Carla Test' && gespeichert().aerzte.at(-1)?.umfang === 1, '6. und in einstellungen.json (Versorgungsauftrag ohne Wahl: voll)')
      await tippe('arzt-lanr-2', '010000202')
      await verlasse('arzt-lanr-2')
      await bis(`(document.getElementById('arzt-fehler-2')?.textContent ?? '').includes('Prüfziffer')`, '6. bestehende LANR falsch geändert: Meldung an der Zeile')
      pruefe(gespeichert().aerzte[2].lanr === '010000101', '6. der alte Wert bleibt gespeichert')
      await tippe('arzt-lanr-2', '000005501')
      await verlasse('arzt-lanr-2')
      await bis(`!document.getElementById('arzt-fehler-2') && !!document.getElementById('aerzte-gespeichert')`, '6. richtig geändert: „Gespeichert“')
      pruefe(gespeichert().aerzte[2].lanr === '000005501', '6. neuer Wert in einstellungen.json')
      await tippe('arzt-neu-name', 'Doppelt')
      await tippe('arzt-neu-lanr', '123456601')
      await js(`document.getElementById('arzt-hinzufuegen').click()`)
      await bis(`/schon bei „Dr. Anna Beispiel“/.test(document.getElementById('arzt-fehler-neu')?.textContent ?? '')`, '6. doppelte LANR wird abgelehnt')
      await bild('lanr-6-einstellungen')
      await reiter('pruefung')
      await bis(`(document.getElementById('lanr-leiste')?.innerText ?? '').includes('Carla Test (LANR 000005501)')`, '6. die Prüfung zeigt den in der Oberfläche geänderten Arzt')
      await js(`document.querySelector('.seitenleiste [data-reiter="einstellungen"]').click()`)
      await bis(`!!document.getElementById('arzt-entfernen-2')`, '6. Einstellungen wieder offen')
      await js(`document.getElementById('arzt-entfernen-2').click()`)
      await bis(`document.querySelectorAll('#aerzteliste li').length === 2`, '6. „Entfernen“')
      pruefe(gespeichert().aerzte.length === 2, '6. auch in der Datei entfernt')

      // ── 6b. Praxisangaben der Vorhaltepauschale: nur in den Einstellungen ──
      await js(`document.getElementById('praxis-hausaerzte').value = '0'; document.getElementById('praxis-hausaerzte').dispatchEvent(new Event('change'))`)
      await bis(`/1 bis 50/.test(document.getElementById('praxis-fehler')?.textContent ?? '')`, '6b. Hausärzte 0: klare Meldung')
      pruefe((gespeichert().praxisangaben?.hausaerzte ?? 1) === 1, '6b. nichts gespeichert')
      await js(`document.getElementById('praxis-hausaerzte').value = '2.5'; document.getElementById('praxis-hausaerzte').dispatchEvent(new Event('change'))`)
      await js(`document.getElementById('praxis-bag').click()`)
      await warte(300)
      pruefe(JSON.stringify(gespeichert().praxisangaben) === JSON.stringify({ hausaerzte: 2.5, bag: true, sprechzeiten: false }), `6b. Praxisangaben in einstellungen.json (${JSON.stringify(gespeichert().praxisangaben)})`)
      pruefe(gespeichert().aerzte?.length === 2, '6b. die Ärzte bleiben dabei stehen')

      // ── 7. Andere Einstellungen speichern lässt die Ärzte stehen ──
      await js(`document.getElementById('schmal').click()`)
      await warte(400)
      pruefe(gespeichert().schmal === true && gespeichert().aerzte?.length === 2, '7. Seitenleiste schmal gespeichert, die Ärzte stehen noch da')
      await js(`document.getElementById('schmal').click()`)
      await warte(300)

      // ── 8. CON-Paket: Namen aus den Einstellungen, fremde LANR gemeldet ──
      await api(`speichere(${JSON.stringify([{ name: 'Dr. Anna Beispiel', lanr: A }, BERT])})`)
      const hoch = await js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(dateien)}.map((d) => ({ name: d.name, geaendert: Date.now(), daten: new Uint8Array(d.bytes) })), kommentar: '', aktivieren: true })`)
      pruefe(hoch.ok, `8. Paket hochgeladen und aktiv (${hoch.meldung ?? ''})`)
      await reiter('pruefzeiten')
      await bis(`!!document.getElementById('pz-arzt')`, '8. Prüfzeiten mit Auswahl des Arztes')
      const optionen = await js(`[...document.getElementById('pz-arzt').options].map((o) => o.textContent)`)
      pruefe(optionen.includes(`Dr. Anna Beispiel (LANR ${A})`), `8. Prüfzeiten: Name aus den Einstellungen statt aus dem Dateikopf (${optionen.join(' | ')})`)
      pruefe(optionen.some((o) => o === `Bert Kopfname (LANR ${B}, nicht in den Einstellungen)`), '8. Prüfzeiten: eine LANR, die in den Einstellungen fehlt, ist gekennzeichnet')
      await bis(`(document.getElementById('lanr-unbekannt')?.textContent ?? '').includes('${B}')`, '8. die Leiste nennt die fehlende LANR')
      pruefe(await js(`!document.querySelector('#pz-umfang select') && /voll/.test(document.getElementById('pz-umfang').innerText)`), '8. Prüfzeiten: Versorgungsauftrag nur angezeigt (voll), kein Eingabefeld')
      pruefe(/Grenze 780 h/.test(await js(`document.getElementById('pz-quartalsprofil').innerText`)), '8. Prüfzeiten: Grenze 780 h bei vollem Auftrag')
      await js(`document.getElementById('pz-umfang-aendern').click()`)
      await bis(`!!document.getElementById('arzt-umfang-0') && document.activeElement?.id === 'arzt-lanr-0'`, '8. „In den Einstellungen“ führt zu den Ärzten')
      await js(`(() => { const s = document.getElementById('arzt-umfang-0'); s.value = '0.5'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await bis(`!!document.getElementById('aerzte-gespeichert')`, '8. Versorgungsauftrag „halb“ gespeichert')
      pruefe(gespeichert().aerzte[0].umfang === 0.5, '8. umfang 0.5 in einstellungen.json')
      await reiter('pruefzeiten')
      await bis(`/halb/.test(document.getElementById('pz-umfang')?.innerText ?? '') && /Grenze 390 h/.test(document.getElementById('pz-quartalsprofil')?.innerText ?? '')`, '8. Prüfzeiten übernehmen den halben Auftrag sofort: Grenze 390 h')
      await bild('lanr-8-pruefzeiten')
      await reiter('vorhaltepauschale')
      await bis(`/in der Praxis: 2,5/.test(document.getElementById('vp-hausaerzte')?.innerText ?? '') && /BAG|Berufsausübungsgemeinschaft.*ja/.test(document.getElementById('vp-bag')?.innerText ?? '')`, '8. Vorhaltepauschale zeigt die Angaben aus den Einstellungen (2,5 Hausärzte, BAG ja)')
      pruefe(await js(`!document.querySelector('#vp-kriterien input, #vp-praxisgroesse input')`), '8. Vorhaltepauschale: kein Eingabefeld im Reiter')
      for (const id of ['dateiupload', 'pruefung', 'vorhaltepauschale']) {
        await reiter(id)
        await bis(`(document.getElementById('lanr-unbekannt')?.textContent ?? '').includes('${B}')`, `8. ${id}: die fehlende LANR ist genannt`)
      }

      // ── 9. Neu laden, dann alle entfernen ──
      fenster.webContents.reload()
      await warte(2500)
      await reiter('ziffern')
      await bis(`(document.getElementById('lanr-leiste')?.innerText ?? '').includes('${A}')`, '9. nach dem Neuladen: die Ärzte sind wieder da (aus der Datei)')
      await api('speichere([])')
      pruefe(JSON.stringify(gespeichert().aerzte) === '[]', '9. alle entfernt: leere Liste in der Datei')
      for (const [id, titel] of REITER) {
        await reiter(id)
        const l = await leiste()
        pruefe(l && l.fehlt, `9. ${titel}: wieder der Hinweis`)
      }
    } catch (e) {
      pruefe(false, `Ausnahme: ${e.message}`)
    }
    try {
      fs.rmSync(werkzeug)
    } catch {
      /* egal */
    }
    console.log(fehler.length ? `\nPROBE LANR: ${fehler.length} FEHLT` : '\nPROBE LANR: in Ordnung')
    app.exit(fehler.length ? 1 : 0)
  })
})
