'use strict'

/**
 * Abnahme des Reiters „Prüfzeiten GKV" im echten Fenster: Ein erfundenes
 * CON-Paket (1/2026 – 4/2026, zwei Ärzte) wird hochgeladen und aktiviert; der
 * Reiter zeigt Quartals- und Tagesprofil, Filter und Überschreitungen.
 *
 *   ZL_PROBE_ORDNER=<leerer Ordner> npx electron probe-pruefzeiten.cjs
 *   (mit ZL_PROBE_BILDER=<Ordner> zusätzlich Bilder)
 *
 * Alle Scheine und Namen sind erfunden (`testhilfe.ts`).
 *
 * Die Uhr des Fensters steht in dieser Probe fest (`stelleUhr`): Das Paket
 * endet mit 4/2026, und „laufendes Quartal" hängt am heutigen Tag. Mit der
 * echten Uhr wurde die Probe am 01.01.2027 rot, obwohl das Programm richtig
 * lag — 4/2026 war abgeschlossen, also ohne Hochrechnung. Genau diesen
 * Wechsel prüft die Probe am Ende selbst.
 */

const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

// Um die Anmeldung geht es hier nicht: ohne Kundenkonto, wie ein Bau ohne Dienst (`probe-konto.cjs` prüft sie).
process.env.ZL_PROBE_OHNE_KONTO = '1'

const ordner = process.env.ZL_PROBE_ORDNER || fs.mkdtempSync(path.join(os.tmpdir(), 'zl-pruefzeiten-'))
app.setPath('userData', ordner)

// ── Erfundenes Paket ────────────────────────────────────────────────────────
const werkzeug = path.join(ordner, '..', `${path.basename(ordner)}-testhilfe.cjs`)
require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '..', 'kern', 'kvabrechnung', 'testhilfe.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: werkzeug, logLevel: 'silent' })
const { baueTestdatei } = require(werkzeug)
const A = '111111101'
const B = '222222201'
const AERZTE = [[A, 'Anna', 'Erfunden'], [B, 'Bert', 'Probe']]
const quartale = ['2026-1', '2026-2', '2026-3', '2026-4']
const monat = (q, i) => `${q.slice(0, 4)}-${String((Number(q.slice(5)) - 1) * 3 + 1 + i).padStart(2, '0')}`
/**
 * Arzt A: an jedem Werktag 20 Besuche (01410, 13 Min. → 4,3 h); in 4/2026 an
 * drei Tagen 60 Besuche (13 h) → 3 Tage über 12 h. Arzt B: je Tag 2 Besuche.
 */
const scheineVon = (q) => {
  const leistungen = []
  for (let i = 0; i < 3; i++) for (let tag = 1; tag <= 28; tag++) {
    const datum = `${monat(q, i)}-${String(tag).padStart(2, '0')}`
    const wochentag = new Date(`${datum}T12:00:00Z`).getUTCDay()
    if (wochentag === 0 || wochentag === 6) continue
    const viel = q === '2026-4' && i === 1 && tag >= 3 && tag <= 5
    leistungen.push({ datum, gop: '01410', lanr: A, anzahl: viel ? 60 : 20 }, { datum, gop: '01410', lanr: B, anzahl: 2 })
  }
  const scheine = [{ patientennummer: '1', name: 'Erfunden1', vorname: 'Probe', quartal: q, geburtsdatum: '1950-01-01', leistungen: [{ datum: `${monat(q, 0)}-05`, gop: '03000', lanr: A }, ...leistungen], diagnosen: [['J06.9', 'G']] }]
  if (q === '2026-4') scheine.push(...kalenderscheine())
  return scheine
}
/**
 * Für den Kalender in 4/2026: je Werktag 5 bis 13 weitere Patienten bei Arzt A
 * (Gespräch 03230 oder Labor 32030), am 10.11. dreißig (ungewöhnlich voll),
 * dazu je ein Patient am Samstag 07.11. und am 1. Weihnachtstag.
 */
function kalenderscheine() {
  const scheine = []
  let nr = 100
  const neu = (datum, gop, geburt) => {
    nr++
    scheine.push({ patientennummer: String(nr), name: `Kalender${nr}`, vorname: 'Probe', quartal: '2026-4', geburtsdatum: geburt ?? `19${40 + (nr % 60)}-0${1 + (nr % 9)}-1${nr % 10}`, leistungen: [{ datum, gop, lanr: A }], diagnosen: [['I10.90', 'G']] })
  }
  for (let i = 0; i < 3; i++) for (let tag = 1; tag <= 28; tag++) {
    const datum = `${monat('2026-4', i)}-${String(tag).padStart(2, '0')}`
    const wochentag = new Date(`${datum}T12:00:00Z`).getUTCDay()
    if (wochentag === 0 || wochentag === 6) continue
    const zahl = datum === '2026-11-10' ? 30 : 4 + ((tag * 5 + i * 3) % 9)
    for (let j = 0; j < zahl; j++) neu(datum, j % 2 ? '32030' : '03230')
  }
  neu('2026-11-07', '03230')
  neu('2026-12-25', '03230')
  return scheine
}
const dateien = quartale.map((q) => ({ name: `Z01${q.replace('-', 'Q')}.CON`, bytes: [...Buffer.from(baueTestdatei(scheineVon(q), AERZTE), 'latin1')] }))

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
    fenster.setSize(1400, 1100)
    const js = (code) => fenster.webContents.executeJavaScript(code)
    // Feste Uhr im Fenster: `new Date()` und `Date.now()` laufen ab dem gestellten Tag weiter.
    // Nach jedem Neuladen des Fensters wird sie wieder gestellt.
    let versatz = 0
    const uhr = () => js(`(() => {
      window.__probeVersatz = ${versatz}
      if (window.__probeUhr) return
      window.__probeUhr = true
      const Echt = Date
      window.Date = class extends Echt {
        constructor(...a) { if (a.length) super(...a); else super(Echt.now() + window.__probeVersatz) }
        static now() { return Echt.now() + window.__probeVersatz }
      }
    })()`).catch(() => {})
    const stelleUhr = async (zeitpunkt) => {
      versatz = Date.parse(zeitpunkt) - Date.now()
      await uhr()
    }
    fenster.webContents.on('dom-ready', uhr)
    await stelleUhr('2026-12-15T10:00:00+01:00')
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
      pruefe(await js(`[...document.querySelectorAll('.seitenleiste .reiter')].some((b) => b.textContent.trim() === 'Prüfzeiten GKV')`), 'die Seitenleiste hat den Reiter „Prüfzeiten GKV"')
      await reiter('Prüfzeiten GKV')
      await bis(`!!document.getElementById('pz-ohne-version')`, 'ohne aktive Version: Hinweis und Weg zum Dateiupload')
      const a = await js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(dateien)}.map((d) => ({ name: d.name, geaendert: Date.now(), daten: new Uint8Array(d.bytes) })), kommentar: '', aktivieren: true })`)
      pruefe(a.ok, `Paket hochgeladen und aktiv (${a.meldung ?? ''})`)
      await reiter('Prüfung')
      await warte(500)
      await reiter('Prüfzeiten GKV')
      await bis(`!!document.getElementById('pz-quartalsprofil')`, 'Kacheln erscheinen')
      pruefe((await js(`document.getElementById('pz-quartal').dataset.wert`)) === '2026-4', 'gewählt ist das jüngste Quartal')
      pruefe((await js(`document.getElementById('pz-arzt').selectedOptions[0].textContent`)).includes('Anna Erfunden'), 'gewählt ist der Arzt mit den meisten Leistungen, mit Namen aus dem Dateikopf')
      pruefe((await js(`document.getElementById('pz-uebertage').innerText`)).includes('3') && (await js(`document.getElementById('pz-uebertage').className`)).includes('pz-rot'), 'drei Tage über 12 h → auffällig, rot')
      pruefe((await js(`document.querySelectorAll('#pz-quartale .pz-balken').length`)) === 4, 'Quartalsdiagramm: ein Balken je Quartal')
      pruefe((await js(`document.querySelectorAll('#pz-tage .pz-balken.ueber').length`)) === 3, 'Tagesdiagramm: drei rote Balken')
      pruefe((await js(`document.querySelectorAll('#pz-ueberschreitungen .pz-tag').length`)) === 3, 'Liste: drei Tage mit überschrittener Tagesprüfzeit')
      pruefe(/Tageslimit \(12 Std\.\)/.test(await js(`document.getElementById('pz-tage').textContent`)) && /Durchschnitt/.test(await js(`document.getElementById('pz-tage').textContent`)), 'Tagesdiagramm hat Tageslimit und Durchschnitt')
      pruefe(/Hochrechnung Quartalsende/.test(await js(`document.getElementById('pz-hochrechnung')?.innerText ?? ''`)) && /von 66 Werktagen/.test(await js(`document.getElementById('pz-hochrechnung').innerText`)), 'laufendes Quartal: Kachel „Hochrechnung Quartalsende" über die Werktage')
      pruefe((await js(`document.querySelectorAll('#pz-quartale .pz-prognose').length`)) === 1, 'Quartalsdiagramm: die Hochrechnung als gestrichelter Balken')
      await bild('pruefzeiten-4-2026')

      // Unterreiter: Die Kachelansicht ist der Standard und bleibt ohne Kalender.
      pruefe((await js(`document.getElementById('pz-ansicht-kacheln')?.getAttribute('aria-selected')`)) === 'true' && !(await js(`!!document.getElementById('pz-kalender')`)), 'Unterreiter: Kachelansicht gewählt, dort kein Kalender')
      await js(`document.getElementById('pz-ansicht-kalender').click()`)
      await bis(`!!document.getElementById('pz-kalender') && !document.getElementById('pz-quartalsprofil') && !!document.getElementById('pz-arzt')`, 'Kalenderansicht: Filter und Kalender, keine Kacheln')
      // Kalender: drei Monate, Farbe nach Tagesprofil, Marken, Klick zeigt die Patienten.
      pruefe((await js(`document.querySelectorAll('#pz-kalender .k-monat').length`)) === 3, 'Kalender: drei Monate für das ganze Quartal')
      pruefe((await js(`document.querySelectorAll('#pz-kalender .k-tag.k-rot').length`)) === 3, 'Kalender: drei rote Tage über 12 h')
      pruefe(await js(`!!document.querySelector('#pz-kalender .k-tag[data-tag="2026-11-10"] .k-voll')`), 'Kalender: der 10.11. ist ungewöhnlich voll')
      pruefe(await js(`!!document.querySelector('#pz-kalender .k-tag[data-tag="2026-12-25"] .k-frei') && /1. Weihnachtstag/.test(document.querySelector('#pz-kalender .k-tag[data-tag="2026-12-25"]').title)`), 'Kalender: Leistung am 1. Weihnachtstag markiert')
      pruefe(await js(`!!document.querySelector('#pz-kalender .k-tag[data-tag="2026-11-07"] .k-frei')`), 'Kalender: Leistung am Samstag markiert')
      const hinweistage = await js(`document.querySelectorAll('#pz-kalender .k-hinweis').length`)
      pruefe(hinweistage > 1, `Kalender: offene Prüfhinweise markiert (${hinweistage - 1} Tage)`)
      await js(`document.querySelector('#pz-kalender .k-tag[data-tag="2026-11-10"]').click()`)
      await bis(`document.getElementById('k-detail')?.dataset.tag === '2026-11-10'`, 'Klick auf einen Tag zeigt die Tagesansicht')
      pruefe((await js(`document.querySelectorAll('#k-detail tbody tr').length`)) === 31, 'Tagesansicht: alle 31 Patienten des Tages bei Arzt A')
      pruefe(/Kalender\d+, Probe \(geb\. /.test(await js(`document.getElementById('k-detail').innerText`)), 'Tagesansicht: Patient mit Geburtsdatum')
      pruefe(/01410 ×20/.test(await js(`document.getElementById('k-detail').innerText`)), 'Tagesansicht: Ziffern mit Anzahl')
      await js(`window.scrollTo(0, 0)`)
      await bild('kalender-quartal')
      await js(`(() => { const s = document.getElementById('pz-monat'); s.value = '2026-11'; s.dispatchEvent(new Event('change')) })()`)
      await bis(`document.querySelectorAll('#pz-kalender .k-monat').length === 1 && document.querySelector('#pz-kalender .k-monate').classList.contains('gross')`, 'Zeitraum November: ein großer Monat')
      pruefe(await js(`document.getElementById('k-detail')?.dataset.tag === '2026-11-10'`), 'der gewählte Tag bleibt im Monat gewählt')
      await js(`window.scrollTo(0, 0)`)
      await bild('kalender-monat')
      const mitHinweis = await js(`(() => { const t = [...document.querySelectorAll('#pz-kalender .k-tag:not(.gewaehlt)')].find((x) => x.querySelector('.k-hinweis')); t.click(); return t.dataset.tag })()`)
      await bis(`!!document.querySelector('#k-detail .k-detail-hinweise')`, `Tag mit Hinweis (${mitHinweis}): Hinweise stehen über den Patienten`)
      await js(`document.querySelector('#k-detail .k-detail-hinweise').scrollIntoView()`)
      await bild('kalender-tag-hinweise')
      await js(`[...document.querySelectorAll('#k-detail .k-detail-hinweise .textknopf')][0].click()`)
      await bis(`document.querySelector('.seitenleiste .reiter[aria-current="page"], .seitenleiste .reiter.aktiv')?.textContent.trim() === 'Prüfung'`, '„In der Prüfung öffnen" wechselt in die Prüfung')
      await bild('kalender-zur-pruefung')
      await reiter('Prüfzeiten GKV')
      await bis(`!!document.getElementById('pz-kalender')`, 'zurück im Reiter: die Kalenderansicht ist noch gewählt')
      await js(`(() => { const s = document.getElementById('pz-monat'); s.value = ''; s.dispatchEvent(new Event('change')) })()`)
      await js(`document.getElementById('pz-ansicht-kacheln').click()`)
      await bis(`!!document.getElementById('pz-quartalsprofil') && !document.getElementById('pz-kalender')`, 'zurück in der Kachelansicht')
      await js(`window.scrollTo(0, 0)`)
      await bild('kachelansicht')

      await js(`(() => { const s = document.getElementById('pz-monat'); s.value = '2026-10'; s.dispatchEvent(new Event('change')) })()`)
      await bis(`document.querySelectorAll('#pz-ueberschreitungen .pz-tag').length === 0 && !!document.getElementById('pz-keine-ueberschreitung')`, 'Filter Monat Oktober: keine Überschreitung')
      await js(`(() => { const s = document.getElementById('pz-arzt'); s.value = '222222201'; s.dispatchEvent(new Event('change')) })()`)
      await bis(`document.getElementById('pz-uebertage').innerText.includes('0')`, 'Filter Arzt B: keine Tage über dem Limit')
      await js(`(() => { const s = document.getElementById('pz-arzt'); s.value = ''; s.dispatchEvent(new Event('change')) })()`)
      await bis(`/2 × 780 Std\./.test(document.getElementById('pz-quartalsprofil').innerText)`, 'ganze Praxis: Grenze mal Zahl der Ärzte')
      await js(`document.querySelector('#pz-quartale .pz-balken[data-schluessel="2026-2"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))`)
      await bis(`document.getElementById('pz-quartal').dataset.wert === '2026-2'`, 'Klick auf einen Quartalsbalken wählt das Quartal')
      await js(`(() => { const s = document.getElementById('pz-arzt'); s.value = '111111101'; s.dispatchEvent(new Event('change')) })()`)
      await bis(`!!document.getElementById('pz-keine-ueberschreitung')`, 'in 2/2026 hält Arzt A die Tagesgrenze ein')
      pruefe(!(await js(`!!document.getElementById('pz-hochrechnung')`)) && (await js(`document.querySelector('.pz-kacheln').classList.contains('ohne-hochrechnung')`)), 'abgeschlossenes Quartal: keine Hochrechnung')
      await bild('pruefzeiten-2-2026')
      // Eine Quartalswahl für alle Reiter: 2/2026 gilt auch in der Vorhaltepauschale — und was dort gewählt wird, hier.
      await reiter('Vorhaltepauschale')
      await bis(`document.querySelector('.vp-quartale [aria-pressed="true"]')?.textContent === '2/2026'`, 'das gewählte Quartal gilt auch in der Vorhaltepauschale')
      await js(`document.querySelector('.vp-quartale [data-quartal="2026-3"]').click()`)
      await reiter('Prüfzeiten GKV')
      await bis(`document.getElementById('pz-quartal')?.dataset.wert === '2026-3'`, 'die Wahl aus der Vorhaltepauschale gilt in Prüfzeiten GKV')
      await js(`document.querySelector('#pz-quartal [data-quartal="2026-2"]').click()`)
      await bis(`document.getElementById('pz-quartal')?.dataset.wert === '2026-2'`, 'die Knöpfe in Prüfzeiten GKV wählen das Quartal')

      // Zifferneingabe: dieselbe Hochrechnung als Kachel neben Tag, Quartal und Tagen über 12 Stunden.
      await reiter('Zifferneingabe')
      await bis(`!!document.getElementById('kachel-hochrechnung')`, 'Zifferneingabe: Kachel „Hochrechnung Quartalsende" im laufenden Quartal')
      pruefe((await js(`[...document.querySelectorAll('#zeitkacheln .pz-kachel')].map((k) => k.id).join()`)) === 'kachel-tag,kachel-quartal,kachel-hochrechnung,kachel-uebertage', 'Zifferneingabe: Kacheln in der Reihenfolge Tag, Quartal, Hochrechnung, Tage über 12 Std.')
      await bild('zifferneingabe-hochrechnung')

      // Quartals- und Jahreswechsel: Am 01.01.2027 ist 4/2026 abgeschlossen — keine Hochrechnung mehr,
      // weder als Kachel noch gestrichelt im Diagramm. Die Zifferneingabe rechnet erst für einen Tag in 1/2027 wieder hoch.
      await stelleUhr('2027-01-01T10:00:00+01:00')
      await reiter('Prüfzeiten GKV')
      await js(`document.querySelector('#pz-quartal [data-quartal="2026-4"]').click()`)
      await bis(`document.getElementById('pz-quartal')?.dataset.wert === '2026-4' && !document.getElementById('pz-hochrechnung') && document.querySelector('.pz-kacheln').classList.contains('ohne-hochrechnung')`, 'nach dem Jahreswechsel: 4/2026 ist abgeschlossen, keine Hochrechnung')
      pruefe((await js(`document.querySelectorAll('#pz-quartale .pz-prognose').length`)) === 0, 'nach dem Jahreswechsel: kein gestrichelter Balken im Quartalsdiagramm')
      await reiter('Zifferneingabe')
      await bis(`!!document.getElementById('zeitkacheln') && !document.getElementById('kachel-hochrechnung') && document.getElementById('zeitkacheln').classList.contains('ohne-hochrechnung')`, 'nach dem Jahreswechsel: Zifferneingabe am gewählten Tag in 4/2026 ohne Hochrechnung')
      await js(`(() => { const t = document.querySelector('.karte.eintragen input[type=date]'); t.value = '2027-01-01'; t.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await bis(`!!document.getElementById('kachel-hochrechnung')`, 'nach dem Jahreswechsel: Zifferneingabe am 01.01.2027 mit der Kachel für das neue Quartal')
    } catch (e) {
      pruefe(false, `Ausnahme: ${e.message}`)
    }
    console.log(fehler.length ? `\nPROBE PRUEFZEITEN: ${fehler.length} FEHLT` : '\nPROBE PRUEFZEITEN: in Ordnung')
    app.exit(fehler.length ? 1 : 0)
  })
})
