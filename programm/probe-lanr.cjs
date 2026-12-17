'use strict'

/**
 * Abnahme „Ärzte und LANR“ im echten Fenster — über direkte Aufrufe der
 * Schnittstelle (`window.ziffernlotse.aerzte.*`, also IPC an den Hauptprozess)
 * und über die Oberfläche:
 *
 * Ein Bau ohne Dienst (Entwicklung): der eine Arzt steht in den Einstellungen.
 * Mit Kundenkonto kommt er aus dem Konto — das prüft `probe-arzt.cjs`.
 *
 *   1. ohne LANR: jeder betroffene Reiter zeigt den Hinweis, der Knopf führt in die Einstellungen
 *   2. API: eine falsche Prüfziffer und ein zweiter Arzt werden abgelehnt, nichts gespeichert
 *   3. API: den Arzt speichern → in einstellungen.json, `lade` liefert ihn, die offene Seite zeigt ihn sofort
 *   4. jeder Reiter zeigt ihn
 *   5. API-Änderung, während ein Reiter offen ist → er zeigt den neuen Wert ohne Neustart
 *   6. Oberfläche: falsche LANR → Meldung, nichts gespeichert; richtige → gespeichert, kein Feld für einen zweiten
 *   7. andere Einstellungen speichern lässt den Arzt stehen
 *   8. CON-Paket mit zwei LANR: Prüfzeiten nur für die eigene, die andere wird genannt
 *   9. Fenster neu laden → der Arzt ist wieder da; entfernen → Hinweis überall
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
        pruefe(l && l.fehlt && l.reiter === id && /noch keine LANR hinterlegt/.test(l.text), `1. ${titel}: gut sichtbarer Hinweis „noch keine LANR hinterlegt“`)
        pruefe(await js(`document.getElementById('lanr-zu-einstellungen')?.textContent === 'Zu den Einstellungen'`), `1. ${titel}: Knopf „Zu den Einstellungen“`)
        if (id === 'pruefung') await bild('lanr-1-hinweis-pruefung')
      }
      await reiter('regelwerk')
      pruefe(!(await leiste()), '1. Regelwerk braucht keine LANR: keine Leiste')
      await reiter('vorhaltepauschale')
      await js(`document.getElementById('lanr-zu-einstellungen').click()`)
      await bis(`!!document.getElementById('aerzte') && document.querySelector('.seitenleiste [data-reiter="einstellungen"]').getAttribute('aria-current') === 'page'`, '1. der Knopf führt direkt in die Einstellungen, Karte „Arzt“')
      pruefe(await js(`document.activeElement?.id === 'arzt-neu-name'`), '1. der Cursor steht im Feld für den Namen')

      // ── 2. API: falsche Prüfziffer, zweiter Arzt ──
      const falsch = await api(`speichere([{ name: 'Falsch', lanr: '123456101' }])`)
      pruefe(falsch.ok === false && /Prüfziffer/.test(falsch.meldung) && falsch.feld === 'lanr', `2. API lehnt eine falsche Prüfziffer ab („${falsch.meldung}“)`)
      const kurz = await api(`speichere([{ name: 'Kurz', lanr: '12345' }])`)
      pruefe(kurz.ok === false && /genau 9 Ziffern/.test(kurz.meldung), '2. API lehnt eine zu kurze LANR ab')
      const zwei = await api(`speichere(${JSON.stringify([ANNA, BERT])})`)
      pruefe(zwei.ok === false && /eigenes Konto/.test(zwei.meldung), '2. ein Login, ein Arzt: API lehnt einen zweiten Arzt ab')
      pruefe(gespeichert().aerzte === undefined, '2. in einstellungen.json steht nichts')

      // ── 3. API: speichern und laden ──
      const ja = await api(`speichere(${JSON.stringify([ANNA])})`)
      pruefe(ja.ok === true, '3. API speichert den Arzt')
      pruefe(JSON.stringify(gespeichert().aerzte) === JSON.stringify([ANNA]), '3. er steht in einstellungen.json (Schlüssel „aerzte“)')
      pruefe(gespeichert().eingerichtet === true, '3. die übrigen Einstellungen bleiben')
      pruefe(JSON.stringify(await api('lade()')) === JSON.stringify([ANNA]), '3. API „lade“ liefert ihn zurück')
      await bis(`document.querySelectorAll('#aerzteliste li').length === 1 && document.getElementById('arzt-lanr-0').value === '123456601'`, '3. die offenen Einstellungen zeigen ihn sofort')
      pruefe(await js(`!document.getElementById('arzt-neu')`), '3. kein Feld für einen zweiten Arzt')
      await bis(`(document.getElementById('angemeldeter-name')?.textContent ?? '') === 'Dr. Anna Beispiel'`, '3. rechts oben steht der Arzt')

      // ── 4. Jeder Reiter zeigt ihn — einmal, rechts oben ──
      for (const [id, titel] of REITER) {
        await reiter(id)
        const oben = await js(`document.getElementById('angemeldeter-arzt')?.innerText ?? ''`)
        pruefe(oben.includes('Dr. Anna Beispiel') && oben.includes('LANR 123456601'), `4. ${titel}: rechts oben steht der Arzt mit LANR`)
        pruefe(!(await leiste()), `4. ${titel}: keine zweite Zeile mit dem Arzt unter dem Titel`)
      }
      await bild('lanr-4-ziffern')

      // ── 5. Änderung kommt ohne Neustart an ──
      for (const [id, titel] of REITER) {
        await reiter(id)
        const lanr = id === 'pruefzeiten' ? '999999900' : '100000601'
        await api(`speichere(${JSON.stringify([{ ...ANNA, lanr }])})`)
        await bis(`(document.getElementById('angemeldeter-arzt')?.innerText ?? '').includes('${lanr}') && !(document.getElementById('angemeldeter-arzt')?.innerText ?? '').includes('123456601')`, `5. ${titel}: neue LANR erscheint sofort, die alte ist weg`)
        await api(`speichere(${JSON.stringify([ANNA])})`)
        await bis(`(document.getElementById('angemeldeter-arzt')?.innerText ?? '').includes('123456601')`, `5. ${titel}: und zurück`)
      }

      // ── 6. Über die Oberfläche ──
      await api('speichere([])')
      await js(`document.querySelector('.seitenleiste [data-reiter="einstellungen"]').click()`)
      await bis(`!!document.getElementById('arzt-neu-lanr')`, '6. Einstellungen offen, Feld für den Arzt')
      await tippe('arzt-neu-name', 'Carla Test')
      await tippe('arzt-neu-lanr', '010000 2 01')
      await bis(`document.getElementById('arzt-neu-pruefung').className.includes('falsch') && /Prüfziffer/.test(document.getElementById('arzt-neu-pruefung').textContent)`, '6. schon beim Tippen: Prüfziffer passt nicht')
      await bild('lanr-6-falsch')
      await js(`document.getElementById('arzt-hinzufuegen').click()`)
      await bis(`/Zur Arztnummer 010000 gehört die 1, eingetragen ist die 2/.test(document.getElementById('arzt-fehler-neu')?.textContent ?? '')`, '6. „Hinzufügen“ mit falscher LANR: klare Fehlermeldung')
      pruefe(gespeichert().aerzte.length === 0, '6. nichts gespeichert')
      pruefe(await js(`document.getElementById('arzt-neu-lanr').value === '010000 2 01' && document.getElementById('arzt-neu-lanr').getAttribute('aria-invalid') === 'true'`), '6. die Eingabe bleibt stehen und ist markiert')
      await tippe('arzt-neu-lanr', '010000101')
      await bis(`document.getElementById('arzt-neu-pruefung').className.includes('gut')`, '6. beim Tippen: gültig')
      await js(`document.getElementById('arzt-hinzufuegen').click()`)
      await bis(`document.querySelectorAll('#aerzteliste li').length === 1 && !document.getElementById('arzt-neu')`, '6. „Hinzufügen“: der Arzt steht da, das Feld für einen weiteren ist weg')
      pruefe(gespeichert().aerzte[0]?.lanr === '010000101' && gespeichert().aerzte[0]?.name === 'Carla Test' && gespeichert().aerzte[0]?.umfang === 1, '6. und in einstellungen.json (Versorgungsauftrag ohne Wahl: voll)')
      await tippe('arzt-lanr-0', '010000202')
      await verlasse('arzt-lanr-0')
      await bis(`(document.getElementById('arzt-fehler-0')?.textContent ?? '').includes('Prüfziffer')`, '6. LANR falsch geändert: Meldung an der Zeile')
      pruefe(gespeichert().aerzte[0].lanr === '010000101', '6. der alte Wert bleibt gespeichert')
      await tippe('arzt-lanr-0', '000005501')
      await verlasse('arzt-lanr-0')
      await bis(`!document.getElementById('arzt-fehler-0') && !!document.getElementById('aerzte-gespeichert')`, '6. richtig geändert: „Gespeichert“')
      pruefe(gespeichert().aerzte[0].lanr === '000005501', '6. neuer Wert in einstellungen.json')
      await bild('lanr-6-einstellungen')
      await reiter('pruefung')
      await bis(`(document.getElementById('angemeldeter-arzt')?.innerText ?? '').includes('Carla Test') && (document.getElementById('angemeldeter-arzt')?.innerText ?? '').includes('LANR 000005501')`, '6. die Prüfung zeigt den in der Oberfläche geänderten Arzt')

      // ── 6b. Praxisangaben der Vorhaltepauschale: nur in den Einstellungen ──
      await js(`document.querySelector('.seitenleiste [data-reiter="einstellungen"]').click()`)
      await bis(`!!document.getElementById('praxis-hausaerzte')`, '6b. Einstellungen wieder offen')
      await js(`document.getElementById('praxis-hausaerzte').value = '0'; document.getElementById('praxis-hausaerzte').dispatchEvent(new Event('change'))`)
      await bis(`/1 bis 50/.test(document.getElementById('praxis-fehler')?.textContent ?? '')`, '6b. Hausärzte 0: klare Meldung')
      pruefe((gespeichert().praxisangaben?.hausaerzte ?? 1) === 1, '6b. nichts gespeichert')
      await js(`document.getElementById('praxis-hausaerzte').value = '2.5'; document.getElementById('praxis-hausaerzte').dispatchEvent(new Event('change'))`)
      await js(`document.getElementById('praxis-bag').click()`)
      await warte(300)
      pruefe(JSON.stringify(gespeichert().praxisangaben) === JSON.stringify({ hausaerzte: 2.5, bag: true, sprechzeiten: false }), `6b. Praxisangaben in einstellungen.json (${JSON.stringify(gespeichert().praxisangaben)})`)
      pruefe(gespeichert().aerzte?.length === 1, '6b. der Arzt bleibt dabei stehen')

      // ── 7. Andere Einstellungen speichern lässt den Arzt stehen ──
      await js(`document.getElementById('schmal').click()`)
      await warte(400)
      pruefe(gespeichert().schmal === true && gespeichert().aerzte?.length === 1, '7. Seitenleiste schmal gespeichert, der Arzt steht noch da')
      await js(`document.getElementById('schmal').click()`)
      await warte(300)

      // ── 8. CON-Paket mit zwei LANR: Prüfzeiten nur für die eigene ──
      await api(`speichere(${JSON.stringify([{ name: 'Dr. Anna Beispiel', lanr: A }])})`)
      const hoch = await js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(dateien)}.map((d) => ({ name: d.name, geaendert: Date.now(), daten: new Uint8Array(d.bytes) })), kommentar: '', aktivieren: true })`)
      pruefe(hoch.ok, `8. Paket hochgeladen und aktiv (${hoch.meldung ?? ''})`)
      await reiter('pruefzeiten')
      await bis(`!!document.getElementById('pz-quartalsprofil')`, '8. Prüfzeiten offen')
      pruefe(await js(`!document.getElementById('pz-arzt') && (document.getElementById('angemeldeter-arzt')?.innerText ?? '').includes('Dr. Anna Beispiel') && (document.getElementById('angemeldeter-arzt')?.innerText ?? '').includes('LANR ${A}')`), '8. Prüfzeiten: keine Auswahl „Arzt“ — nur der eigene, rechts oben mit dem Namen aus den Einstellungen')
      await bis(`(document.getElementById('lanr-unbekannt')?.textContent ?? '').includes('${B}')`, '8. die Leiste nennt die andere LANR')
      pruefe(await js(`!document.querySelector('#pz-umfang select') && /voll/.test(document.getElementById('pz-umfang').innerText)`), '8. Prüfzeiten: Versorgungsauftrag nur angezeigt (voll), kein Eingabefeld')
      pruefe(/Grenze 780 Std\./.test(await js(`document.getElementById('pz-quartalsprofil').innerText`)), '8. Prüfzeiten: Grenze 780 Std\. bei vollem Auftrag')
      await js(`document.getElementById('pz-umfang-aendern').click()`)
      await bis(`!!document.getElementById('arzt-umfang-0') && document.activeElement?.id === 'arzt-lanr-0'`, '8. „ändern“ führt zum Arzt in den Einstellungen')
      await js(`(() => { const s = document.getElementById('arzt-umfang-0'); s.value = '0.5'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await bis(`!!document.getElementById('aerzte-gespeichert')`, '8. Versorgungsauftrag „halb“ gespeichert')
      pruefe(gespeichert().aerzte[0].umfang === 0.5, '8. umfang 0.5 in einstellungen.json')
      await reiter('pruefzeiten')
      await bis(`/halb/.test(document.getElementById('pz-umfang')?.innerText ?? '') && /Grenze 390 Std\./.test(document.getElementById('pz-quartalsprofil')?.innerText ?? '')`, '8. Prüfzeiten übernehmen den halben Auftrag sofort: Grenze 390 Std\.')
      await bild('lanr-8-pruefzeiten')
      await reiter('vorhaltepauschale')
      await bis(`/in der Praxis: 2,5/.test(document.getElementById('vp-hausaerzte')?.innerText ?? '') && /BAG|Berufsausübungsgemeinschaft.*ja/.test(document.getElementById('vp-bag')?.innerText ?? '')`, '8. Vorhaltepauschale zeigt die Angaben aus den Einstellungen (2,5 Hausärzte, BAG ja)')
      pruefe(await js(`!document.querySelector('#vp-kriterien input, #vp-praxisgroesse input')`), '8. Vorhaltepauschale: kein Eingabefeld im Reiter')
      for (const id of ['dateiupload', 'ziffern']) {
        await reiter(id)
        await bis(`(document.getElementById('lanr-unbekannt')?.textContent ?? '').includes('${B}')`, `8. ${id}: die andere LANR ist genannt`)
      }
      for (const id of ['pruefung', 'faellig', 'vorhaltepauschale', 'bilanz']) {
        await reiter(id)
        await warte(300)
        pruefe(!(await leiste()), `8. ${id}: kein Hinweis auf andere LANR — dort ändert er nichts`)
      }

      // ── 9. Neu laden, dann entfernen ──
      fenster.webContents.reload()
      await warte(2500)
      await reiter('ziffern')
      await bis(`(document.getElementById('angemeldeter-arzt')?.innerText ?? '').includes('${A}')`, '9. nach dem Neuladen: der Arzt ist wieder da (aus der Datei)')
      await api('speichere([])')
      pruefe(JSON.stringify(gespeichert().aerzte) === '[]', '9. entfernt: leere Liste in der Datei')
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
