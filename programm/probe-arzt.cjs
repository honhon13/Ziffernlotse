'use strict'

/**
 * Probe im echten Fenster — nur für Entwicklung und Bau: ein Arzt je Login.
 *
 *   npx electron probe-arzt.cjs        (unter Linux mit xvfb-run davor)
 *
 * Ein Nachbau des Dienstes kennt zwei Ärzte derselben Praxis, jeder mit eigenem
 * Konto (E-Mail, Passwort, Lizenz) und eigenem Eintrag „arzt“ (Name, LANR,
 * Versorgungsauftrag), dazu ein drittes Konto ohne eingetragenen Arzt.
 * Geprüft wird:
 *   - nach der Anmeldung steht der Arzt des Kontos rechts oben, die Maske grüßt ihn
 *   - die Einstellungen zeigen ihn in einem Formular — kein Feld für einen zweiten
 *     Arzt; „Speichern“ schreibt ans Konto (der Dienst prüft: eine LANR je Konto)
 *   - jeder Reiter mit LANR nennt ihn; eine CON-Datei mit zwei LANR: Die Prüfung
 *     sieht beide, Prüfzeiten zählen nur die eigene (keine „Ganze Praxis“), die
 *     Leiste nennt die andere LANR
 *   - im Admin umgestellt (Name, Versorgungsauftrag): Nach dem Abgleich zeigt das
 *     Programm den neuen Stand ohne Neustart; die Prüfzeiten-Grenze folgt
 *   - der zweite Arzt meldet sich am selben Rechner an: sein Name rechts oben,
 *     nichts von den Dateien des ersten
 *   - ein Konto ohne Arzt: rechts oben „Kein Arzt im Konto“, überall der Hinweis;
 *     in den Einstellungen von Hand eingetragen (falsche Prüfziffer, LANR eines
 *     anderen Kontos, Dienst nicht erreichbar, dann richtig): Der Arzt steht am
 *     Konto, rechts oben und in allen Reitern — auch nach Neustart der Anmeldung
 * Mit ZL_PROBE_BILDER=<Ordner> entstehen Bildschirmfotos. Alle Namen und Nummern sind erfunden.
 */

const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'zl-arzt-'))
app.setPath('userData', ordner)
const paar = crypto.generateKeyPairSync('ed25519')
process.env.ZL_PROBE_OEFFENTLICH = paar.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')
const tag = (verschiebung) => new Date(Date.now() + verschiebung * 86_400_000).toISOString().slice(0, 10)
function lizenz(nr, kunde) {
  const daten = Buffer.from(JSON.stringify({ nr, kunde, bis: tag(60), merkmale: ['ki'], regionen: ['kvwl'], ausgestellt: tag(0) }), 'utf8')
  return `ZL1-${daten.toString('base64url')}.${crypto.sign(null, daten, paar.privateKey).toString('base64url')}`
}

// 123456 → Prüfziffer 6, 250000 → Prüfziffer 7: beide gültig.
const A = '123456601'
const B = '250000703'
const KONTEN = [
  { kunde: 1, email: 'anna@praxis-beispiel.de', passwort: 'Anna-Passwort-111', arzt: { name: 'Dr. Anna Beispiel', lanr: A, umfang: 1 }, ausweise: new Set() },
  { kunde: 2, email: 'bert@praxis-beispiel.de', passwort: 'Bert-Passwort-222', arzt: { name: 'Bert Muster', lanr: B, umfang: 0.5 }, ausweise: new Set() },
  { kunde: 3, email: 'ohne@praxis-beispiel.de', passwort: 'Ohne-Passwort-333', arzt: null, ausweise: new Set() },
]

/** Der Dienst ist gerade gestört (für „Speichern“ ohne Verbindung). */
let gestoert = false
const dienst = http.createServer((anfrage, antwort) => {
  antwort.setHeader('Content-Type', 'application/json')
  if (anfrage.url === '/api/programm/version') return antwort.end(JSON.stringify({ version: null, dateien: {}, ebm: null }))
  if (anfrage.url !== '/api/programm/konto' || anfrage.method !== 'POST') {
    antwort.statusCode = 404
    return antwort.end('{}')
  }
  let koerper = ''
  anfrage.on('data', (stueck) => (koerper += stueck))
  anfrage.on('end', () => {
    const k = JSON.parse(koerper)
    const ausweis = /^Bearer (\S+)$/.exec(anfrage.headers.authorization ?? '')?.[1] ?? null
    const sende = (status, daten) => {
      antwort.statusCode = status
      antwort.end(JSON.stringify(daten))
    }
    const antwortFuer = (konto, mehr = {}) => ({ ok: true, schluessel: lizenz(`ZL-ARZT-${konto.kunde}`, 'Praxis Beispiel'), email: konto.email, kunde: konto.kunde, arzt: konto.arzt, ...mehr })
    if (k.aktion === 'anmelden') {
      const konto = KONTEN.find((x) => x.email === k.email && x.passwort === k.passwort)
      if (!konto) return sende(401, { fehler: 'E-Mail-Adresse oder Passwort stimmen nicht.' })
      const token = crypto.randomBytes(32).toString('base64url')
      konto.ausweise.add(token)
      return sende(200, antwortFuer(konto, { token, hilfe: String(konto.kunde).repeat(43) }))
    }
    const konto = KONTEN.find((x) => x.ausweise.has(ausweis))
    if (!konto) return sende(401, { fehler: 'Diese Anmeldung gilt nicht mehr.' })
    if (k.aktion === 'abmelden') {
      konto.ausweise.delete(ausweis)
      return sende(200, { ok: true })
    }
    if (k.aktion === 'entsperren') {
      if (k.passwort !== konto.passwort) return sende(401, { fehler: 'Das Passwort stimmt nicht.', falsch: true })
      return sende(200, antwortFuer(konto, { hilfe: String(konto.kunde).repeat(43) }))
    }
    if (k.aktion === 'pruefen') return sende(200, antwortFuer(konto))
    // Einstellungen → „Arzt dieses Logins“: Der Dienst speichert am Konto; eine LANR gehört höchstens einem Konto.
    if (k.aktion === 'arzt') {
      if (gestoert) return sende(503, { fehler: 'Gestört.' })
      if (KONTEN.some((x) => x !== konto && x.arzt?.lanr === k.lanr)) return sende(409, { fehler: `Die LANR ${k.lanr} ist schon bei einem anderen Konto hinterlegt.` })
      konto.arzt = { name: k.name, lanr: k.lanr, umfang: k.umfang }
      return sende(200, { ok: true, arzt: konto.arzt })
    }
    sende(400, { fehler: 'Unbekannt' })
  })
})

// ── Erfundene CON-Dateien: Leistungen beider Ärzte in derselben Praxisdatei ──
const werkzeug = path.join(os.tmpdir(), `${path.basename(ordner)}-testhilfe.cjs`)
require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '..', 'kern', 'kvabrechnung', 'testhilfe.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: werkzeug, logLevel: 'silent' })
const { baueTestdatei } = require(werkzeug)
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

const REITER = ['dateiupload', 'pruefung', 'faellig', 'vorhaltepauschale', 'pruefzeiten', 'ziffern', 'bilanz']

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
    await warte(1500)
    const fenster = BrowserWindow.getAllWindows()[0]
    fenster.setSize(1400, 950)
    const js = (code) => fenster.webContents.executeJavaScript(code)
    const bis = async (code, was, hoechstens = 8000) => {
      for (let t = 0; t < hoechstens; t += 100) {
        if (await js(code).catch(() => false)) return pruefe(true, was)
        await warte(100)
      }
      pruefe(false, was)
      const text = await js(`document.body.innerText.replace(/\\s+/g, ' ').slice(0, 300)`).catch(() => '(nicht lesbar)')
      console.log(`FEHLT  ↳ im Fenster: ${text}`)
    }
    const klick = (auswahl) => js(`document.querySelector(${JSON.stringify(auswahl)}).click()`)
    const tippe = (auswahl, text) => js(`(() => { const f = document.querySelector(${JSON.stringify(auswahl)}); f.value = ${JSON.stringify(text)}; f.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    const reiter = async (id) => {
      await js(`document.querySelector('.seitenleiste [data-reiter="${id}"]').click()`)
      await warte(250)
    }
    const text = (id) => js(`document.getElementById('${id}')?.innerText ?? ''`)
    const offen = `!!document.querySelector('dialog.willkommen[open]')`
    const zu = `!document.querySelector('dialog.willkommen')`
    let nummer = 0
    const bild = async (name) => {
      if (!process.env.ZL_PROBE_BILDER) return
      await warte(400)
      fs.mkdirSync(process.env.ZL_PROBE_BILDER, { recursive: true })
      fs.writeFileSync(path.join(process.env.ZL_PROBE_BILDER, `${String(++nummer).padStart(2, '0')}-${name}.png`), (await fenster.webContents.capturePage()).toPNG())
    }
    // Jedes (Neu-)Laden des Fensters wird gezählt: So lässt sich abwarten, bis nach einer Anmeldung keines mehr kommt.
    let geladen = 0
    let ladeBeginn = 0
    fenster.webContents.on('did-start-loading', () => { ladeBeginn++ })
    fenster.webContents.on('did-finish-load', () => { geladen++ })
    /** Wartet, bis das Fenster eine Weile nicht (neu) geladen hat und gerade nicht lädt. */
    const ruhig = async (stille = 1200, hoechstens = 15000) => {
      let stand = -1
      let seit = 0
      for (let t = 0; t < hoechstens; t += 100) {
        const jetzt = ladeBeginn + geladen
        if (jetzt !== stand || fenster.webContents.isLoading()) { stand = jetzt; seit = 0 } else if ((seit += 100) >= stille) return
        await warte(100)
      }
    }
    let schonAngemeldet = false
    /** Erste Anmeldung eines Kontos: Maske ausfüllen, die Einrichtung durchklicken, Hinweise wegklicken. */
    const melde = async (konto, anderes) => {
      if (anderes) {
        await klick('#leiste-abmelden')
        await bis(`${offen} && !!document.getElementById('anmeldung-anderes')`, 'gesperrt')
        await klick('#anmeldung-anderes')
      }
      await bis(`!!document.getElementById('anmeldung-email')`, `Anmeldung für ${konto.email}`)
      await tippe('#anmeldung-email', konto.email)
      await tippe('#anmeldung-passwort', konto.passwort)
      const vorher = geladen
      await klick('#anmeldung-los')
      await bis(`${zu} && !!document.querySelector('dialog.einrichtung[open]')`, `${konto.email}: angemeldet, die Einrichtung beginnt`)
      // Jede Anmeldung nach der ersten ist ein Kontowechsel: Dann lädt das Fenster sicher neu — darauf warten.
      if (schonAngemeldet) for (let t = 0; t < 15000 && geladen === vorher; t += 100) await warte(100)
      schonAngemeldet = true
      // Nach einem Kontowechsel (und nach dem ersten Öffnen des Tresors) lädt das Fenster kurz darauf neu
      // (`dienste.cjs`, gewechselt) — die Einrichtung beginnt dann noch einmal von vorn, und ein Klick mitten
      // im Neuladen geht ins Leere. Darum erst warten, bis das Fenster zur Ruhe gekommen ist, und danach
      // jeden Schritt so lange wiederholen, bis er wirklich erreicht ist.
      await ruhig()
      await bis(
        `(() => {
          if (!document.querySelector('dialog.einrichtung[open]')) return false
          if (document.getElementById('einrichtung-titel')?.textContent === 'Ihr Arzt in diesem Login') return true
          const verstanden = document.getElementById('einrichtung-verstanden')
          if (verstanden && !verstanden.checked) verstanden.click()
          const weiter = document.getElementById('einrichtung-weiter')
          if (weiter && !weiter.disabled) weiter.click()
          return false
        })()`,
        `${konto.email}: Einrichtung, Schritt 2`,
        15000
      )
      return async () => {
        await bis(
          `(() => {
            if (!document.querySelector('dialog.einrichtung') && document.getElementById('leiste-abmelden')) return true
            const verstanden = document.getElementById('einrichtung-verstanden')
            if (verstanden && !verstanden.checked) verstanden.click()
            const weiter = document.getElementById('einrichtung-weiter')
            if (weiter && !weiter.disabled) weiter.click()
            else document.getElementById('einrichtung-fertig')?.click()
            return false
          })()`,
          `${konto.email}: Einrichtung erledigt`,
          15000
        )
        if (await js(`!!document.querySelector('dialog.neuerungen')`).catch(() => false)) await js(`document.getElementById(document.getElementById('neuerungen-ueberspringen') ? 'neuerungen-ueberspringen' : 'neuerungen-verstanden').click()`)
      }
    }

    try {
      // ── 1. Dr. Anna Beispiel meldet sich an ──
      const fertigAnna = await melde(KONTEN[0], false)
      await bis(`document.getElementById('einrichtung-titel')?.textContent === 'Ihr Arzt in diesem Login' && (document.querySelector('dialog.einrichtung #kontoarzt-name')?.value ?? '') === 'Dr. Anna Beispiel' && document.querySelector('dialog.einrichtung #kontoarzt-lanr')?.value === '${A}'`, '1. Einrichtung, Schritt 2: Name und LANR aus dem Konto stehen schon da')
      pruefe(await js(`!document.getElementById('arzt-neu-name') && !document.querySelector('dialog.einrichtung input#arzt-lanr-0') && document.getElementById('kontoarzt-speichern').disabled`), '1. kein Feld für einen zweiten Arzt; ohne Änderung nichts zu speichern')
      await bild('einrichtung-arzt')
      await fertigAnna()
      await bis(`(document.getElementById('angemeldeter-name')?.textContent ?? '') === 'Dr. Anna Beispiel'`, '1. rechts oben steht Dr. Anna Beispiel')
      pruefe((await text('angemeldeter-arzt')).includes(`LANR ${A}`), '1. mit ihrer LANR')
      const lage = await js(`(() => { const r = document.getElementById('angemeldeter-arzt').getBoundingClientRect(); return { rechts: window.innerWidth - r.right, oben: r.top } })()`)
      pruefe(lage.rechts < 80 && lage.oben < 60, `1. und zwar wirklich rechts oben (${JSON.stringify(lage)})`)
      const gespeichert = await js(`window.ziffernlotse.aerzte.speichere([{ name: 'Zweiter Arzt', lanr: '${B}', umfang: 1 }])`)
      pruefe(gespeichert.ok === false && /anderen Konto/.test(gespeichert.meldung), `1. die LANR eines anderen Kontos lehnt der Dienst ab (${gespeichert.meldung})`)
      const zwei = await js(`window.ziffernlotse.aerzte.speichere([{ name: 'Dr. Anna Beispiel', lanr: '${A}', umfang: 1 }, { name: 'Zweiter Arzt', lanr: '010000101', umfang: 1 }])`)
      const keiner = await js(`window.ziffernlotse.aerzte.speichere([])`)
      pruefe(zwei.ok === false && keiner.ok === false, '1. weder ein zweiter Arzt noch gar keiner lässt sich speichern')
      pruefe(JSON.stringify(await js(`window.ziffernlotse.aerzte.lade()`)) === JSON.stringify([KONTEN[0].arzt]), '1. geladen wird genau der Arzt des Kontos')

      // ── 2. Einstellungen: der Arzt des Kontos im Formular ──
      await reiter('einstellungen')
      pruefe((await js(`document.querySelector('.leistenkopf span').textContent`)) === 'Praxis Beispiel' && /Praxis Beispiel \(aus der Lizenz\)/.test(await js(`document.getElementById('praxisname').placeholder`)), 'ohne eigenen Praxisnamen gilt der aus der Lizenz: Seitenleiste und Feld zeigen ihn')
      await bis(`document.getElementById('kontoarzt-name')?.value === 'Dr. Anna Beispiel' && document.getElementById('kontoarzt-lanr')?.value === '${A}' && document.getElementById('kontoarzt-umfang')?.value === '1'`, '2. Einstellungen: „Arzt dieses Logins“ mit Name, LANR und Versorgungsauftrag')
      pruefe(await js(`document.querySelectorAll('#aerzte input').length === 2 && !document.getElementById('arzt-hinzufuegen') && !document.getElementById('aerzte-leer')`), '2. genau ein Arzt: kein „Hinzufügen“, kein zweites Feld')
      await js(`document.getElementById('aerzte').scrollIntoView({ block: 'center' })`)
      await bild('einstellungen-arzt')

      // ── 3. Ein Paket mit zwei LANR ──
      const hoch = await js(`window.ziffernlotse.pakete.hochladen({ dateien: ${JSON.stringify(dateien)}.map((d) => ({ name: d.name, geaendert: Date.now(), daten: new Uint8Array(d.bytes) })), kommentar: '', aktivieren: true })`)
      pruefe(hoch.ok, `3. Paket mit Leistungen beider Ärzte hochgeladen (${hoch.meldung ?? ''})`)
      for (const id of REITER) {
        await reiter(id)
        await bis(`(document.getElementById('angemeldeter-name')?.textContent ?? '') === 'Dr. Anna Beispiel' && !document.getElementById('lanr-text')`, `3. ${id}: der Arzt steht rechts oben, nicht noch einmal unter dem Titel`)
        const hinweis = await js(`document.getElementById('lanr-unbekannt')?.textContent ?? ''`)
        pruefe(['dateiupload', 'pruefzeiten', 'ziffern'].includes(id) ? hinweis.includes(B) : hinweis === '', `3. ${id}: Hinweis auf die andere LANR nur, wo er etwas ändert (${hinweis ? 'da' : 'fehlt'})`)
      }
      await reiter('pruefzeiten')
      await bis(`!!document.getElementById('pz-quartalsprofil')`, '3. Prüfzeiten offen')
      pruefe(await js(`!document.getElementById('pz-arzt')`), '3. Prüfzeiten: keine Auswahl „Arzt“ — gezählt wird die LANR dieses Logins')
      pruefe(!/Ganze Praxis/.test(await js(`document.querySelector('.pz-hinweise')?.innerText ?? ''`)), '3. Prüfzeiten: die Hinweise nennen keine „Ganze Praxis“ mehr')
      pruefe(/Grenze 780 Std\./.test(await text('pz-quartalsprofil')), '3. Grenze 780 Std\. (voller Auftrag)')
      await bis(`(document.getElementById('lanr-unbekannt')?.textContent ?? '').includes('${B}')`, '3. die Leiste nennt die LANR des anderen Arztes')
      await bild('pruefzeiten-eigene-lanr')
      const b = await js(`window.ziffernlotse.pakete.bilanz()`)
      pruefe(b.ok && JSON.stringify(b.lanr) === JSON.stringify([A]), `3. die Bilanz zählt nur für die LANR dieses Logins (${JSON.stringify(b.lanr)})`)

      // Die Prüfung läuft über die ganze Datei (2 LANR), die Bilanz nur über die eigene — das steht in der Prüfung.
      await reiter('pruefung')
      await bis(`/ganze Praxisdatei \\(2 LANR\\)/.test(document.getElementById('pruefung-praxisweit')?.innerText ?? '')`, '3a. Prüfung: Hinweis, dass die Summen die ganze Praxisdatei meinen')
      await bild('pruefung-summen')
      await reiter('bilanz')
      await bis(`!!document.getElementById('bilanz-kopf')`, '3a. Bilanz steht')
      await bild('bilanz-anfang')

      // ── 3b. Zwei LANR in der Datei, bei den Hausärzten steht noch 1: Das Programm schlägt 2 vor ──
      await reiter('vorhaltepauschale')
      await bis(`/2 LANR/.test(document.getElementById('vp-hausaerzte-vorschlag')?.innerText ?? '')`, '3b. Vorhaltepauschale: Hinweis, dass die Datei 2 LANR nennt und 1 Hausarzt eingetragen ist')
      await bild('vorhalte-hausaerzte-vorschlag')
      await klick('#vp-hausaerzte-pruefen')
      await bis(`document.activeElement?.id === 'praxis-hausaerzte' && /2 LANR/.test(document.getElementById('hausaerzte-vorschlag')?.innerText ?? '')`, '3b. „In den Einstellungen prüfen“ führt an das Feld, dort steht der Vorschlag')
      await bild('einstellungen-hausaerzte-vorschlag')
      await klick('#hausaerzte-lassen')
      await bis(`!document.getElementById('hausaerzte-vorschlag')`, '3b. „Bei 1 lassen“: der Vorschlag verschwindet')
      let praxis = (await js(`window.ziffernlotse.einstellungen.lade()`)).praxisangaben
      pruefe(praxis.hausaerzte === 1 && praxis.hausaerzteBestaetigt === true, `3b. die 1 ist als bestätigt gespeichert (${JSON.stringify(praxis)})`)
      await reiter('vorhaltepauschale')
      await bis(`!!document.getElementById('vp-hausaerzte') && !document.getElementById('vp-hausaerzte-vorschlag')`, '3b. auch die Vorhaltepauschale fragt nicht wieder')
      // Bestätigung zurücknehmen (wie ein Konto, das noch nie gefragt wurde) und den Vorschlag übernehmen.
      await js(`window.ziffernlotse.einstellungen.lade().then((e) => window.ziffernlotse.einstellungen.speichere({ ...e, praxisangaben: { hausaerzte: 1, bag: false, sprechzeiten: false } }))`)
      await js('location.reload()')
      await ruhig()
      if (await js(`!!document.querySelector('dialog.willkommen[open]')`)) {
        await tippe('#anmeldung-passwort', KONTEN[0].passwort)
        await klick('#anmeldung-los')
        await bis(zu, '3b. nach dem Neuladen wieder offen')
        await ruhig()
      }
      await reiter('einstellungen')
      await bis(`!!document.getElementById('hausaerzte-uebernehmen')`, '3b. der Vorschlag steht wieder da')
      await klick('#hausaerzte-uebernehmen')
      await bis(`document.getElementById('praxis-hausaerzte')?.value === '2' && !document.getElementById('hausaerzte-vorschlag')`, '3b. „2 übernehmen“ trägt 2 ein')
      praxis = (await js(`window.ziffernlotse.einstellungen.lade()`)).praxisangaben
      pruefe(praxis.hausaerzte === 2 && praxis.hausaerzteBestaetigt === undefined, `3b. gespeichert sind 2 Hausärzte (${JSON.stringify(praxis)})`)
      // Zwei LANR, kein BAG-Haken: Hinweis in den Einstellungen und in der Vorhaltepauschale; „Haken setzen“ erfüllt das Kriterium.
      await bis(`/2 LANR/.test(document.getElementById('bag-vorschlag')?.innerText ?? '')`, '3c. Einstellungen: Hinweis auf den fehlenden BAG-Haken')
      await reiter('vorhaltepauschale')
      await bis(`!!document.getElementById('vp-bag-vorschlag')`, '3c. Vorhaltepauschale: derselbe Hinweis am Kriterium Zusammenarbeit')
      await js(`document.getElementById('vp-bag-pruefen').click()`)
      await bis(`!!document.getElementById('bag-uebernehmen')`, '3c. „In den Einstellungen prüfen“ führt zum Haken')
      await js(`document.getElementById('bag-uebernehmen').click()`)
      await bis(`document.getElementById('praxis-bag')?.checked === true && !document.getElementById('bag-vorschlag')`, '3c. „Haken setzen“ setzt ihn, der Hinweis verschwindet')
      await reiter('vorhaltepauschale')
      await bis(`(document.querySelector('tr[data-kriterium="9"], tr[data-kriterium="10"]') ? !document.getElementById('vp-bag-vorschlag') : false)`, '3c. die Vorhaltepauschale fragt nicht mehr')
      await bis(`/in der Praxis: 2 /.test(document.getElementById('vp-hausaerzte')?.innerText ?? '') && !document.getElementById('vp-hausaerzte-vorschlag')`, '3b. die Vorhaltepauschale rechnet mit 2 Hausärzten')

      // ── 4. Im Admin umgestellt ──
      KONTEN[0].arzt = { name: 'Dr. Anna Beispiel-Neu', lanr: A, umfang: 0.5 }
      await reiter('einstellungen')
      pruefe(await js(`!document.getElementById('arzt-abgleichen') && !!document.getElementById('konto-abgleichen')`), '4. „Jetzt abgleichen“ gibt es einmal: unter Kundenkonto')
      await klick('#konto-abgleichen')
      await bis(`(document.getElementById('angemeldeter-name')?.textContent ?? '') === 'Dr. Anna Beispiel-Neu' && document.getElementById('kontoarzt-umfang')?.value === '0.5' && document.getElementById('kontoarzt-name')?.value === 'Dr. Anna Beispiel-Neu'`, '4. nach dem Abgleich: neuer Name rechts oben und halber Versorgungsauftrag — ohne Neustart')
      await reiter('pruefzeiten')
      await bis(`/Grenze 390 Std\./.test(document.getElementById('pz-quartalsprofil')?.innerText ?? '')`, '4. Prüfzeiten-Grenze folgt: 390 h')

      // ── 5. Der zweite Arzt am selben Rechner ──
      const fertigBert = await melde(KONTEN[1], true)
      await fertigBert()
      await bis(`(document.getElementById('angemeldeter-name')?.textContent ?? '') === 'Bert Muster'`, '5. rechts oben steht jetzt Bert Muster')
      const stand = await js(`window.ziffernlotse.pakete.stand()`)
      pruefe(Array.isArray(stand?.pakete) && stand.pakete.length === 0, `5. von Annas CON-Dateien ist nichts zu sehen (${JSON.stringify(stand?.pakete?.length)})`)
      await bild('zweiter-arzt')
      await klick('#leiste-abmelden')
      await bis(`${offen} && /Bert Muster/.test(document.querySelector('dialog.willkommen')?.innerText ?? '')`, '5. die Maske grüßt Bert Muster')
      await bild('maske-gruss')

      // ── 6. Ein Konto ohne Arzt ──
      await klick('#anmeldung-anderes')
      // Kontowechsel: neutrale Begrüßung, richtiger Hinweis, bekannte Konten zum Anklicken.
      await bis(`!!document.getElementById('anmeldung-email')`, '6. „Anderes Konto anmelden“ zeigt die Anmeldung')
      const maske = await js(`document.querySelector('dialog.willkommen')?.innerText ?? ''`)
      pruefe(/Willkommen bei Ziffernlotse/.test(maske) && !/Schön, dass Sie wieder da sind/.test(maske) && !/Guten (Tag|Morgen|Abend)/.test(maske), '6. beim Kontowechsel grüßt die Maske nicht mehr den bisherigen Arzt')
      pruefe(/nur Ihre eigenen/.test(maske) && !/Ihrer Praxis/.test(maske), '6. der Hinweis spricht von den eigenen Daten, nicht von der Praxis')
      const wahl = await js(`[...document.querySelectorAll('#anmeldung-kontowahl .kontoknopf')].map((b) => b.innerText.replace(/\\s+/g, ' ').trim())`)
      pruefe(wahl.length === 1 && wahl[0].includes('Dr. Anna Beispiel-Neu') && wahl[0].includes(KONTEN[0].email), `6. das andere bekannte Konto steht zum Anklicken da, das angemeldete nicht (${wahl.join(' | ')})`)
      await bild('maske-kontowahl')
      await klick('#anmeldung-kontowahl .kontoknopf')
      await bis(`document.getElementById('anmeldung-email')?.value === '${KONTEN[0].email}' && document.activeElement?.id === 'anmeldung-passwort'`, '6. ein Klick trägt die E-Mail-Adresse ein, der Cursor steht im Passwortfeld')
      const fertigOhne = await melde(KONTEN[2], false)
      await fertigOhne()
      await bis(`(document.getElementById('angemeldeter-name')?.textContent ?? '') === 'Kein Arzt im Konto'`, '6. ohne Eintrag: rechts oben „Kein Arzt im Konto“')
      await reiter('pruefzeiten')
      await bis(`!!document.querySelector('#lanr-leiste.fehlt') && /noch keine LANR/.test(document.getElementById('lanr-leiste').innerText)`, '6. der Reiter zeigt den Hinweis, dass die LANR fehlt')
      await reiter('einstellungen')
      await bis(`/tragen Sie hier Name und LANR ein/.test(document.getElementById('aerzte-leer')?.textContent ?? '') && document.getElementById('kontoarzt-name')?.value === ''`, '6. die Einstellungen bitten, Name und LANR hier einzutragen')
      await bild('ohne-arzt')

      // ── 7. Von Hand eintragen ──
      const C = '010000101' // 010000 → Prüfziffer 1
      await reiter('pruefzeiten')
      await klick('#lanr-zu-einstellungen')
      await bis(`document.activeElement?.id === 'kontoarzt-name'`, '7. „Zu den Einstellungen“ führt ins Feld für den Namen')
      await tippe('#kontoarzt-name', 'Carla Test')
      await tippe('#kontoarzt-lanr', '010000 2 01')
      await bis(`document.getElementById('kontoarzt-pruefung').className.includes('falsch') && /Prüfziffer/.test(document.getElementById('kontoarzt-pruefung').textContent)`, '7. schon beim Tippen: Prüfziffer passt nicht')
      await klick('#kontoarzt-speichern')
      await bis(`/Prüfziffer/.test(document.getElementById('kontoarzt-fehler')?.textContent ?? '') && document.getElementById('kontoarzt-lanr').value === '010000 2 01' && document.getElementById('kontoarzt-lanr').getAttribute('aria-invalid') === 'true'`, '7. „Speichern“ mit falscher Prüfziffer: Meldung, die Eingabe bleibt stehen und ist markiert')
      pruefe(KONTEN[2].arzt === null, '7. am Konto ist nichts gespeichert')
      await bild('hand-falsche-pruefziffer')
      // Die LANR eines anderen Kontos.
      await tippe('#kontoarzt-lanr', B)
      await klick('#kontoarzt-speichern')
      await bis(`/anderen Konto/.test(document.getElementById('kontoarzt-fehler')?.textContent ?? '')`, '7. die LANR eines anderen Kontos: abgelehnt, mit Meldung')
      // Der Dienst ist nicht erreichbar: Die Eingabe bleibt, nichts gilt halb.
      await tippe('#kontoarzt-lanr', '010000 1 01')
      await bis(`document.getElementById('kontoarzt-pruefung').className.includes('gut')`, '7. beim Tippen: gültig')
      gestoert = true
      await klick('#kontoarzt-speichern')
      await bis(`/nicht erreichbar/.test(document.getElementById('kontoarzt-fehler')?.textContent ?? '') && document.getElementById('kontoarzt-name').value === 'Carla Test'`, '7. Dienst gestört: Meldung, die Eingabe bleibt stehen')
      pruefe((await js(`document.getElementById('angemeldeter-name')?.textContent ?? ''`)) === 'Kein Arzt im Konto', '7. und rechts oben steht weiter „Kein Arzt im Konto“')
      gestoert = false
      await klick('#kontoarzt-speichern')
      await bis(`!!document.getElementById('kontoarzt-gespeichert') && !document.getElementById('kontoarzt-fehler') && !document.getElementById('aerzte-leer')`, '7. „Speichern“: gespeichert, Hinweis und Meldung sind weg')
      pruefe(JSON.stringify(KONTEN[2].arzt) === JSON.stringify({ name: 'Carla Test', lanr: C, umfang: 1 }), `7. der Arzt steht am Konto (${JSON.stringify(KONTEN[2].arzt)})`)
      await bis(`(document.getElementById('angemeldeter-name')?.textContent ?? '') === 'Carla Test' && (document.getElementById('angemeldeter-arzt')?.innerText ?? '').includes('LANR ${C}')`, '7. rechts oben steht Carla Test mit ihrer LANR — ohne Neustart')
      pruefe(await js(`document.getElementById('kontoarzt-lanr').value === '${C}' && document.getElementById('kontoarzt-speichern').disabled`), '7. das Feld zeigt die LANR ohne Leerzeichen, „Speichern“ ruht')
      await bild('hand-eingetragen')
      await reiter('pruefzeiten')
      await bis(`!document.querySelector('#lanr-leiste.fehlt')`, '7. der Hinweis „LANR fehlt“ ist aus dem Reiter verschwunden')
      // Berichtigen: halber Versorgungsauftrag.
      await reiter('einstellungen')
      await js(`(() => { const f = document.getElementById('kontoarzt-umfang'); f.value = '0.5'; f.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await bis(`!document.getElementById('kontoarzt-speichern').disabled`, '7. eine Änderung weckt „Speichern“')
      await klick('#kontoarzt-speichern')
      await bis(`!!document.getElementById('kontoarzt-gespeichert') && document.getElementById('kontoarzt-umfang').value === '0.5'`, '7. berichtigt: halber Versorgungsauftrag')
      pruefe(KONTEN[2].arzt?.umfang === 0.5, '7. auch am Konto')
      // Sperren und wieder entsperren: Der Arzt kommt vom Konto zurück.
      await klick('#leiste-abmelden')
      await bis(`${offen} && /Carla Test/.test(document.querySelector('dialog.willkommen')?.innerText ?? '')`, '7. die Maske grüßt Carla Test')
    } catch (e) {
      pruefe(false, `Ausnahme: ${e.message}`)
    }
    try {
      fs.rmSync(werkzeug)
    } catch {
      /* egal */
    }
    console.log(fehler.length ? `\nPROBE ARZT: ${fehler.length} FEHLT` : '\nPROBE ARZT: in Ordnung')
    app.exit(fehler.length ? 1 : 0)
  })
})
