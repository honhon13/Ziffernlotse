'use strict'

/**
 * Abnahme der CON-Pakete im echten Fenster — über die Aufrufe, die das
 * Programm selbst benutzt (`window.ziffernlotse.pakete`, `preload.cjs` →
 * `pakete.cjs`), und über die Oberfläche:
 *
 *   Phase 1  leerer Datenordner: Prüfung zeigt den Weg zum Upload; danach werden
 *            Probeabrechnungen und Haken im alten Format hinterlegt
 *   Phase 2  Migration → v01 aktiv; Validierung; Upload → Aktivieren →
 *            Prüfung zeigt aktive Version → Vergleich zweier Versionen
 *   Phase 3  Neustart: Versionen, aktive Version und Haken sind noch da
 *
 *   ZL_PROBE_ORDNER=<leerer Ordner> ZL_PROBE_PHASE=1|2|3 npx electron probe-pakete.cjs
 *   (mit ZL_PROBE_BILDER=<Ordner> zusätzlich Bilder der Ansichten)
 *
 * Alle Scheine und Namen sind erfunden (`testhilfe.ts`); der Datenordner ist
 * ein eigener, nie der des Programms.
 */

const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow, session } = require('electron')

// Um die Anmeldung geht es hier nicht: ohne Kundenkonto, wie ein Bau ohne Dienst (`probe-konto.cjs` prüft sie).
process.env.ZL_PROBE_OHNE_KONTO = '1'

const phase = Number(process.env.ZL_PROBE_PHASE || 1)
const ordner = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-pakete-'))
app.setPath('userData', ordner)

const vorlagen = path.join(ordner, '..', `${path.basename(ordner)}-vorlagen`)
if (!fs.existsSync(path.join(vorlagen, 'paket-v3'))) require('node:child_process').execFileSync('node', [path.join(__dirname, 'probe-dateien.mjs'), vorlagen], { stdio: 'inherit' })
const paketdateien = (name) =>
  fs
    .readdirSync(path.join(vorlagen, name))
    .sort()
    .map((datei) => ({ name: datei, bytes: [...fs.readFileSync(path.join(vorlagen, name, datei))] }))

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

const VP1 = 'VP_MEHRFACH|1|2026-3|03000'
const VP3 = 'VP_MEHRFACH|3|2026-3|03000'
const IMPF2 = 'IMPFUNG_STANDARD_AB_60|2|2026-3|89119'

dienst.listen(0, '127.0.0.1', () => {
  process.env.ZL_DIENST_PROBE = `http://127.0.0.1:${dienst.address().port}`
  require('./main.cjs')

  app.whenReady().then(async () => {
    await warte(1800)
    const fenster = BrowserWindow.getAllWindows()[0]
    const js = (code) => fenster.webContents.executeJavaScript(code)
    /** Ein Aufruf der Schnittstelle des laufenden Programms. */
    const api = (aufruf, ...argumente) => js(`window.ziffernlotse.pakete.${aufruf}(...${JSON.stringify(argumente)})`)
    /** Hochladen über die Schnittstelle: Dateien als Bytes. */
    const apiHochladen = (dateien, mehr = {}) =>
      js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(dateien)}.map((d) => ({ name: d.name, geaendert: Date.now(), daten: new Uint8Array(d.bytes) })), kommentar: ${JSON.stringify(mehr.kommentar ?? '')}, aktivieren: ${mehr.aktivieren === true} })`)
    const bis = async (code, was, hoechstens = 6000) => {
      for (let t = 0; t < hoechstens; t += 100) {
        if (await js(code).catch(() => false)) return pruefe(true, was)
        await warte(100)
      }
      pruefe(false, was)
    }
    const bild = async (name) => {
      if (!process.env.ZL_PROBE_BILDER) return
      await warte(250)
      fs.mkdirSync(process.env.ZL_PROBE_BILDER, { recursive: true })
      fs.writeFileSync(path.join(process.env.ZL_PROBE_BILDER, `${name}.png`), (await fenster.webContents.capturePage()).toPNG())
    }
    const text = () => js(`document.getElementById('wurzel').innerText`)
    const reiter = (titel) => js(`[...document.querySelectorAll('.seitenleiste .reiter')].find((b) => b.textContent.trim() === ${JSON.stringify(titel)}).click()`)
    const waehle = async (dateien) => {
      await js(`(() => { const feld = document.getElementById('con-dateien'); const dt = new DataTransfer(); for (const d of ${JSON.stringify(dateien)}) dt.items.add(new File([new Uint8Array(d.bytes)], d.name)); feld.files = dt.files; feld.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await warte(200)
    }
    const haken = (gop, person) => js(`document.querySelector(${JSON.stringify(`input[aria-label^="${gop} bei ${person}"][aria-label$=" erledigt"]`)})?.checked ?? null`)
    const genauEineAktive = (stand) => stand.pakete.filter((p) => p.status === 'aktiv').length === 1 && stand.pakete.find((p) => p.status === 'aktiv').id === stand.aktiv
    // Die Einrichtung beim ersten Start überspringen.
    if (await js(`!!document.querySelector('dialog.einrichtung[open]')`)) {
      await js(`document.getElementById('einrichtung-verstanden').click()`)
      await js(`(() => { for (let i = 0; i < 3 && document.getElementById('einrichtung-weiter'); i++) document.getElementById('einrichtung-weiter').click(); document.getElementById('einrichtung-fertig').click() })()`)
      await warte(300)
    }

    try {
      if (phase === 1) {
        await bis(`!!document.getElementById('keine-version')`, 'ohne aktive Version zeigt die Prüfung einen Hinweis statt einer leeren Ansicht')
        pruefe(!(await js(`!!document.querySelector('input[type=file]')`)), 'die Prüfung hat kein Feld zum Hochladen mehr')
        await js(`document.getElementById('zum-upload').click()`)
        await bis(`!!document.getElementById('con-dateien') && document.querySelector('.seitentitel h1').textContent === 'Dateiupload'`, 'der Link führt zum Reiter „Dateiupload"')
        const stand = await api('stand')
        pruefe(stand.pakete.length === 0 && stand.aktiv === null, 'API: noch keine Version')

        // Für Phase 2: Probeabrechnungen und Haken so, wie das Programm sie bis zu diesem Release ablegte.
        const alt = path.join(ordner, 'abrechnungen')
        fs.mkdirSync(alt, { recursive: true })
        const dateien = paketdateien('paket-v1')
        for (const d of dateien) fs.writeFileSync(path.join(alt, `${crypto.createHash('sha256').update(d.name).digest('hex').slice(0, 24)}.dat`), Buffer.concat([Buffer.from('A0'), Buffer.from(d.bytes)]))
        fs.writeFileSync(path.join(alt, 'liste.json'), JSON.stringify({ dateien: dateien.map((d) => ({ name: d.name, geaendert: 1 })) }))
        await js(`localStorage.setItem('ziffernlotse.erledigt', ${JSON.stringify(JSON.stringify([VP1, IMPF2]))})`)
        await session.defaultSession.flushStorageData()
        await warte(300)
      }

      if (phase === 2) {
        // ── Migration ──
        let stand = await api('stand')
        const v01 = stand.pakete[0]
        pruefe(stand.pakete.length === 1 && v01?.status === 'aktiv' && v01.uebernommen === true, 'Migration: die bisherigen Probeabrechnungen sind Version v01 und aktiv')
        pruefe(v01?.bezeichnung === 'CON_2025Q4-2026Q3_v01_2026-12-01', `Migration: richtig benannt (${v01?.bezeichnung})`)
        pruefe(v01?.dateien.length === 4 && v01.dateien.every((d) => d.bsnr === '999999900' && /^[0-9a-f]{64}$/.test(d.pruefsumme) && d.groesse > 0), 'Migration: je Quartal Dateiname, Quartal, BSNR, Größe, Prüfsumme')
        const geladen = await api('lade')
        pruefe(geladen.ok && geladen.erledigt.includes(VP1) && geladen.erledigt.includes(IMPF2), 'Migration: die bisherigen Haken gehören jetzt zu v01')
        pruefe(!fs.existsSync(path.join(ordner, 'abrechnungen')), 'Migration: der alte Ordner ist weg')
        pruefe((await js(`localStorage.getItem('ziffernlotse.erledigt')`)) === null, 'Migration: die alten Haken im Fenster sind weg')
        await bis(`document.getElementById('aktive-version')?.innerText.includes('CON_2025Q4-2026Q3_v01_2026-12-01')`, 'Prüfung: die Infozeile unter dem Titel nennt die aktive Version')
        pruefe(/geprüft wird 3\/2026, davor 3 Quartale Vorgeschichte/.test(await js(`document.getElementById('aktive-version').innerText`)), 'Prüfung: die Infozeile nennt das geprüfte Quartal und die Vorgeschichte')
        pruefe(await js(`!document.querySelector('.karte.dateien table') && !!document.getElementById('version-wechseln')`), 'Prüfung: keine Dateiliste, nur der Link zum Dateiupload')
        pruefe((await text()).includes('jetzt die Version CON_2025Q4-2026Q3_v01'), 'Prüfung: ein Hinweis sagt, was aus den bisherigen Dateien wurde')
        pruefe((await haken('03000', '1 · Erfunden1, Probe')) === true, 'Prüfung: der übernommene Haken ist gesetzt')

        // ── Validierung (Schnittstelle) ──
        const v1 = paketdateien('paket-v1')
        const v2 = paketdateien('paket-v2')
        let a = await apiHochladen(v1.slice(1))
        pruefe(!a.ok && /genau 4 aufeinanderfolgende Quartale/.test(a.meldung) && /Es fehlt 1 Quartal/.test(a.meldung), `Validierung: drei Quartale werden abgelehnt (${a.meldung})`)
        a = await apiHochladen([...v1.slice(0, 3), { name: 'liste.txt', bytes: v1[3].bytes }])
        pruefe(!a.ok && a.fehler.some((f) => f.includes('„liste.txt“ ist keine .con-Datei')), 'Validierung: nur .con')
        a = await apiHochladen([...v1.slice(0, 3), { name: 'kaputt.con', bytes: [...Buffer.from('Hallo\nWelt\n')] }])
        pruefe(!a.ok && a.fehler.some((f) => f.includes('keine gültige KVDT-Abrechnungsdatei')), 'Validierung: nur gültiges KVDT')
        a = await apiHochladen([...v1, v2[3]])
        pruefe(!a.ok && a.fehler.some((f) => f.startsWith('Das Quartal 3/2026 ist doppelt enthalten')), 'Validierung: kein Quartal doppelt')
        pruefe((await api('stand')).pakete.length === 1, 'Validierung: Abgelehntes wird nicht gespeichert')

        // ── Validierung (Oberfläche) ──
        await reiter('Dateiupload')
        await bis(`!!document.getElementById('con-dateien')`, 'Reiter „Dateiupload" ist offen')
        await waehle(v1.slice(1))
        await js(`document.getElementById('paket-hochladen').click()`)
        await bis(`/Es fehlt 1 Quartal/.test(document.getElementById('upload-fehler')?.innerText ?? '')`, 'Oberfläche: eine klare Fehlermeldung, was fehlt')
        await bild('1-upload-fehler')
        await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Auswahl leeren').click()`)

        // ── Upload → Aktivieren (Schnittstelle) ──
        a = await apiHochladen(v2, { kommentar: 'nach Korrektur Liste vom 05.12.', aktivieren: false })
        const heute = await js(`(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') })()`)
        pruefe(a.ok && a.paket.nummer === 2 && a.paket.bezeichnung === `CON_2025Q4-2026Q3_v02_${heute}`, `Upload: v02 gespeichert und benannt (${a.paket?.bezeichnung})`)
        pruefe(a.ok && a.paket.status === 'archiviert' && a.paket.kommentar === 'nach Korrektur Liste vom 05.12.' && a.paket.hochgeladenVon.length > 0, 'Upload: Status archiviert, Kommentar und „hochgeladen von" stehen dabei')
        stand = await api('stand')
        pruefe(genauEineAktive(stand) && stand.aktiv === v01.id, 'Upload: weiterhin genau eine aktive Version (v01)')
        const v02 = a.paket
        const aktiviert = await api('aktiviere', v02.id)
        pruefe(aktiviert.ok && genauEineAktive(aktiviert.stand) && aktiviert.stand.aktiv === v02.id && aktiviert.stand.pakete.find((p) => p.id === v01.id).status === 'archiviert', 'Aktivieren: v02 aktiv, v01 automatisch archiviert')

        // ── Prüfung zeigt aktive Version ──
        await reiter('Prüfung')
        await bis(`document.getElementById('aktive-version')?.innerText.includes(${JSON.stringify(v02.bezeichnung)})`, 'Prüfung: die Infozeile zeigt jetzt v02')
        await bis(`!!document.querySelector('input[aria-label^="03000 bei 3 · Erfunden3, Probe"]') && !document.querySelector('input[aria-label^="03000 bei 1 · Erfunden1, Probe"]')`, 'Prüfung: die Befunde stammen aus v02')
        pruefe((await haken('89119', '2 · Erfunden2, Probe')) === false, 'Prüfung: v02 hat noch keine Haken')
        await bild('2-pruefung-aktive-version')

        // ── Vergleich (Schnittstelle) ──
        const v = await api('vergleiche', v01.id, v02.id)
        pruefe(v.ok && v.zusammenfassung.behoben === 1 && v.zusammenfassung.weiterhin === 10 && v.zusammenfassung.neu === 1, `Vergleich: 1 behoben, 10 weiterhin offen, 1 neu (${JSON.stringify(v.zusammenfassung)})`)
        pruefe(v.ok && v.zeilen.find((z) => z.schluessel === VP1)?.art === 'behoben' && v.zeilen.find((z) => z.schluessel === VP3)?.art === 'neu', 'Vergleich: die doppelte Pauschale bei Patient 1 ist behoben, die bei Patient 3 neu')
        pruefe(v.ok && v.uebernommen === 1 && v.zeilen.find((z) => z.schluessel === IMPF2)?.erledigt === true, 'Vergleich: der Haken für „weiterhin offen" wird aus der Basis übernommen')
        pruefe((await api('lade', v02.id)).erledigt.includes(IMPF2), 'Vergleich: der übernommene Haken ist bei v02 gespeichert')
        await reiter('Prüfung')
        await bis(`document.querySelector('input[aria-label^="89119 bei 2 · Erfunden2, Probe"]')?.checked === true`, 'Prüfung: der übernommene Haken erscheint in der aktiven Version')

        // ── Vergleich (Oberfläche) ──
        await reiter('Dateiupload')
        await bis(`!!document.getElementById('vergleichen')`, 'Dateiupload: der Vergleich ist da')
        await js(`(() => { const b = document.getElementById('vergleich-basis'); b.value = ${JSON.stringify(v01.id)}; b.dispatchEvent(new Event('change')) })()`)
        await js(`(() => { const n = document.getElementById('vergleich-neu'); n.value = ${JSON.stringify(v02.id)}; n.dispatchEvent(new Event('change')) })()`)
        await js(`document.getElementById('vergleichen').click()`)
        await bis(`[...document.querySelectorAll('#vergleich-zusammenfassung .kachel')].map((k) => k.dataset.art + k.querySelector('.zahl').textContent).join() === 'behoben1,weiterhin10,neu1'`, 'Oberfläche: Zusammenfassung oben, Anzahl je Kategorie')
        await js(`document.getElementById('vergleich').scrollIntoView()`)
        await bild('4-vergleich')
        await js(`document.querySelector('#vergleich-zusammenfassung .kachel[data-art="neu"]').click()`)
        await bis(`[...document.querySelectorAll('#vergleich-liste tbody tr')].map((z) => z.dataset.art).join() === 'neu'`, 'Oberfläche: die Detailliste lässt sich nach Kategorie filtern')

        // ── Upload über die Oberfläche, gleich aktiv ──
        await waehle(paketdateien('paket-v3'))
        pruefe(await js(`document.getElementById('paket-aktivieren').checked`), 'Oberfläche: „gleich aktivieren" ist vorgewählt')
        await js(`document.getElementById('paket-kommentar').value = 'drittes Paket'; document.getElementById('paket-kommentar').dispatchEvent(new Event('input'))`)
        await js(`document.getElementById('paket-hochladen').click()`)
        await bis(`/CON_2026Q1-2026Q4_v03_.* ist gespeichert und aktiv/.test(document.getElementById('upload-erfolg')?.innerText ?? '')`, 'Oberfläche: v03 hochgeladen und aktiv')
        stand = await api('stand')
        pruefe(genauEineAktive(stand) && stand.pakete.find((p) => p.status === 'aktiv').nummer === 3, 'Upload mit Aktivieren: genau eine aktive Version (v03)')
        await bis(`document.querySelectorAll('.versionstabelle > tbody > tr[data-paket]').length === 3`, 'Versionsliste: drei Versionen')
        await js(`document.querySelector('.versionstabelle tr[data-paket="paket-2"] .bezeichnung').click()`)
        await js(`window.scrollTo(0, 0)`)
        await bild('3-dateiupload-versionen')
        await js(`document.querySelector('.versionstabelle tr[data-paket="paket-2"] .bezeichnung').click()`)
        pruefe(!(await js(`!!document.getElementById('filter-text')`)) && (await js(`!!document.getElementById('filter-zeigen')`)), 'Versionsliste: mit drei Versionen steht die Filterzeile nicht da, nur „Versionen filtern“')
        await js(`document.getElementById('filter-zeigen').click()`)
        await bis(`!!document.getElementById('filter-zeitraum')`, 'Versionsliste: „Versionen filtern“ blendet die Filter ein')
        await js(`(() => { const f = document.getElementById('filter-zeitraum'); f.value = '2026-1|2026-4'; f.dispatchEvent(new Event('change')) })()`)
        await bis(`document.querySelectorAll('.versionstabelle > tbody > tr[data-paket]').length === 1`, 'Versionsliste: Filter nach Quartalszeitraum')
        await js(`(() => { const f = document.getElementById('filter-zeitraum'); f.value = ''; f.dispatchEvent(new Event('change')) })()`)
        await js(`(() => { const f = document.getElementById('filter-text'); f.value = 'korrektur'; f.dispatchEvent(new Event('input')) })()`)
        await bis(`[...document.querySelectorAll('.versionstabelle > tbody > tr[data-paket]')].map((z) => z.dataset.paket).join() === ${JSON.stringify(v02.id)}`, 'Versionsliste: Freitext findet den Kommentar')
        await js(`(() => { const f = document.getElementById('filter-text'); f.value = ''; f.dispatchEvent(new Event('input')) })()`)
        await js(`[...document.querySelectorAll('.versionstabelle .sortierknopf')].find((b) => b.textContent.startsWith('Uploaddatum')).click()`)
        await bis(`[...document.querySelectorAll('.versionstabelle > tbody > tr[data-paket]')].map((z) => z.dataset.paket).join() === ${JSON.stringify([v01.id, v02.id, 'paket-3'].join())}`, 'Versionsliste: nach Uploaddatum aufsteigend sortiert')
        pruefe(!(await js(`[...document.querySelectorAll('button')].some((b) => /löschen|entfernen/i.test(b.textContent))`)), 'Dateiupload: es gibt kein Löschen')
        await reiter('Prüfung')
        await bis(`document.getElementById('aktive-version')?.innerText.includes('CON_2026Q1-2026Q4_v03')`, 'Prüfung: nach dem Wechsel läuft sie gegen v03')
        await js(`document.getElementById('version-wechseln').click()`)
        await bis(`document.querySelector('.seitentitel h1')?.textContent === 'Dateiupload'`, 'Prüfung: „Version wechseln" führt zum Dateiupload')
      }

      if (phase === 3) {
        const stand = await api('stand')
        pruefe(stand.pakete.length === 3 && genauEineAktive(stand) && stand.pakete.find((p) => p.status === 'aktiv').nummer === 3, 'nach dem Neustart: drei Versionen, v03 aktiv')
        pruefe((await api('lade', 'paket-2')).erledigt.includes(IMPF2), 'nach dem Neustart: die Haken je Version sind noch da')
        await bis(`document.getElementById('aktive-version')?.innerText.includes('CON_2026Q1-2026Q4_v03')`, 'nach dem Neustart: die Prüfung zeigt v03')
        const abgelegt = fs.readdirSync(path.join(ordner, 'pakete', 'dateien')).filter((n) => n.endsWith('.dat'))
        pruefe(abgelegt.length === 7, `gleiche Quartalsdateien liegen nur einmal da (${abgelegt.length} Dateien für 12)`)
        pruefe(abgelegt.every((n) => !/Z0100|CON/.test(n)), 'die Dateinamen auf der Platte verraten nichts')
        const klartext = abgelegt.some((n) => fs.readFileSync(path.join(ordner, 'pakete', 'dateien', n)).includes('Erfunden1'))
        pruefe(klartext === (process.platform !== 'win32'), 'unter Windows liegen die Dateien verschlüsselt')
        if (process.platform !== 'win32') pruefe(abgelegt.every((n) => (fs.statSync(path.join(ordner, 'pakete', 'dateien', n)).mode & 0o077) === 0), 'nur das eigene Konto darf die Dateien lesen')
      }
    } catch (e) {
      pruefe(false, `Ablauf ohne Ausnahme (${e instanceof Error ? e.message : e})`)
    }

    if (phase === 3) fs.rmSync(vorlagen, { recursive: true, force: true })
    console.log(fehler.length === 0 ? `PROBE PAKETE ${phase}: in Ordnung` : `PROBE PAKETE ${phase}: GESCHEITERT — ${fehler.join('; ')}`)
    app.exit(fehler.length === 0 ? 0 : 1)
  })
})
