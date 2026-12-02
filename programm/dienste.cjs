'use strict'

/**
 * Was das Fenster über die Brücke (`preload.cjs`) erreichen kann: der Speicher
 * der Zifferneingabe und die KI-Frage.
 *
 * ── Speicher ────────────────────────────────────────────────────────────────
 * Eine Datei `zifferneingabe.json` im Datenordner des Programms. Darin stehen
 * die eingetragenen Ziffern (Ziffer, Tag, Anzahl, Prüfzeit) — kein Patient,
 * kein Name. Sie bleibt beim Schließen und bei Updates erhalten. Geschrieben
 * wird erst in eine Nebendatei und dann umbenannt; der Stand davor bleibt als
 * `zifferneingabe.vorher.json` liegen und springt ein, falls die Datei einmal
 * unlesbar ist.
 *
 * ── Probeabrechnungen ───────────────────────────────────────────────────────
 * Auf Wunsch bleiben die geladenen .CON-Dateien im Ordner `abrechnungen`
 * liegen — die einzigen Patientendaten, die das Programm speichert. Näheres
 * steht bei den Funktionen unten.
 *
 * ── KI-Frage ────────────────────────────────────────────────────────────────
 * Die zweite Ausnahme vom „kein Netzwerk" (die erste ist die Aktualisierung):
 * Auf Knopfdruck schickt der HAUPTPROZESS den Text der Frage an den
 * Produktdienst, der ihn an die Claude-API weiterreicht. Das Fenster selbst
 * bleibt ohne Verbindung. Die eigene Sitzung kennt genau eine Adresse. Hinaus
 * geht nur ein Gespräch in den Grenzen von `pruefeVerlauf` — höchstens zwölf
 * Beiträge von je 2.000 Zeichen; eine Probeabrechnung passt da nicht hindurch.
 *
 * ── Lizenz ──────────────────────────────────────────────────────────────────
 * Der Ausweis für die KI-Frage ist der Lizenzschlüssel (`lizenz.cjs`). Das
 * Fenster kann ihn eintragen und entfernen, aber nicht lesen — es sieht nur,
 * was gilt. Der Dienst prüft die Unterschrift, das Datum, den Zusatz „KI" und
 * seine Sperrliste.
 */

const { app, ipcMain, safeStorage, session, shell } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const kern = require('./erzeugt/kern.cjs')
const { entferneLizenz, kiAusweis, lizenzstand, meldeAusweis, setzeLizenz } = require('./lizenz.cjs')

/** Windows: mit dem Schutz des Benutzerkontos verschlüsseln. */
const verschluesselt = () => process.platform === 'win32' && safeStorage.isEncryptionAvailable()

const MAX_SPEICHER_BYTES = 8 * 1024 * 1024
const MAX_BEITRAEGE = 12
const MAX_ZEICHEN = 2000

// ── Speicher ─────────────────────────────────────────────────────────────────

const speicherdatei = () => path.join(app.getPath('userData'), 'zifferneingabe.json')
const vorherdatei = () => path.join(app.getPath('userData'), 'zifferneingabe.vorher.json')

function leseDatei(datei) {
  try {
    const inhalt = JSON.parse(fs.readFileSync(datei, 'utf8'))
    return inhalt && typeof inhalt === 'object' && !Array.isArray(inhalt) ? inhalt : null
  } catch {
    return null
  }
}

/** Der gespeicherte Stand; `quelle` sagt, ob die Sicherung einspringen musste. */
function leseZiffern() {
  const haupt = leseDatei(speicherdatei())
  if (haupt) return { daten: haupt, quelle: 'datei' }
  const gibtDatei = fs.existsSync(speicherdatei())
  const vorher = leseDatei(vorherdatei())
  if (vorher) return { daten: vorher, quelle: 'sicherung' }
  return { daten: null, quelle: gibtDatei ? 'unlesbar' : 'leer' }
}

function schreibeZiffern(daten) {
  if (!daten || typeof daten !== 'object' || Array.isArray(daten)) return { ok: false, meldung: 'Der Stand ist nicht lesbar.' }
  let text
  try {
    text = JSON.stringify(daten)
  } catch {
    return { ok: false, meldung: 'Der Stand ist nicht lesbar.' }
  }
  if (Buffer.byteLength(text) > MAX_SPEICHER_BYTES) return { ok: false, meldung: 'Der Stand ist zu groß geworden.' }
  try {
    const ziel = speicherdatei()
    fs.mkdirSync(path.dirname(ziel), { recursive: true })
    const neben = `${ziel}.neu`
    fs.writeFileSync(neben, text, { mode: 0o600 })
    // Nur ein lesbarer Stand wird zur Sicherung — eine kaputte Datei soll die gute Sicherung nicht überschreiben.
    if (leseDatei(ziel)) fs.copyFileSync(ziel, vorherdatei())
    fs.renameSync(neben, ziel)
    return { ok: true }
  } catch {
    return { ok: false, meldung: 'Der Stand ließ sich nicht speichern (Datenordner nicht beschreibbar?).' }
  }
}

// ── Probeabrechnungen ────────────────────────────────────────────────────────
// Die geladenen .CON-Dateien bleiben auf Wunsch (Einstellungen) auf diesem
// Rechner liegen, damit sie beim nächsten Start wieder da sind. Das SIND
// Patientendaten — die einzigen, die das Programm speichert:
//   - eigener Ordner `abrechnungen` im Datenordner, nur für das eigene Konto lesbar
//   - unter Windows zusätzlich mit dem Schutz des Benutzerkontos verschlüsselt
//     (unter macOS nicht: Das Programm ist nicht mit einem gekauften Zertifikat signiert, und der Schlüsselbund fragte nach jedem Update nach dem Anmeldepasswort — dort schützt FileVault die Platte)
//   - nie mehr als die Dateien, die die Oberfläche behält (je Quartal die jüngste)
// Welche Datei bleibt und welche weicht, entscheidet die Oberfläche (dateiwahl.ts).

const MAX_ABRECHNUNG_BYTES = 80 * 1024 * 1024
const MAX_ABRECHNUNGEN = 24
const abrechnungsordner = () => path.join(app.getPath('userData'), 'abrechnungen')
const abrechnungsliste = () => path.join(abrechnungsordner(), 'liste.json')
/** Der Dateiname auf der Platte verrät nichts über den Namen der Abrechnung. */
const abrechnungsdatei = (name) => path.join(abrechnungsordner(), `${crypto.createHash('sha256').update(name).digest('hex').slice(0, 24)}.dat`)

function leseAbrechnungsliste() {
  const roh = leseDatei(abrechnungsliste())
  const eintraege = Array.isArray(roh?.dateien) ? roh.dateien : []
  return eintraege.filter((e) => e && typeof e.name === 'string' && e.name.length > 0 && e.name.length <= 200 && Number.isFinite(e.geaendert))
}

function schreibeAbrechnungsliste(dateien) {
  fs.mkdirSync(abrechnungsordner(), { recursive: true, mode: 0o700 })
  const neben = `${abrechnungsliste()}.neu`
  fs.writeFileSync(neben, JSON.stringify({ dateien }), { mode: 0o600 })
  fs.renameSync(neben, abrechnungsliste())
}

function ladeAbrechnungen() {
  const geladen = []
  for (const eintrag of leseAbrechnungsliste()) {
    try {
      const roh = fs.readFileSync(abrechnungsdatei(eintrag.name))
      const marke = roh.subarray(0, 2).toString()
      let daten = null
      if (marke === 'A1' && verschluesselt()) daten = Buffer.from(safeStorage.decryptString(roh.subarray(2)), 'base64')
      if (marke === 'A0') daten = roh.subarray(2)
      if (daten) geladen.push({ name: eintrag.name, geaendert: eintrag.geaendert, daten: new Uint8Array(daten) })
    } catch {
      // Eine Datei, die fehlt oder sich nicht lesen lässt, wird übergangen — die übrigen bleiben.
    }
  }
  return geladen
}

function speichereAbrechnung(eingabe) {
  const { name, geaendert, daten } = eingabe ?? {}
  if (typeof name !== 'string' || name.length === 0 || name.length > 200 || !Number.isFinite(geaendert)) return { ok: false, meldung: 'Die Datei ist nicht lesbar.' }
  if (!(daten instanceof Uint8Array) || daten.byteLength === 0 || daten.byteLength > MAX_ABRECHNUNG_BYTES) return { ok: false, meldung: 'Die Datei ist leer oder zu groß.' }
  try {
    const liste = leseAbrechnungsliste().filter((e) => e.name !== name)
    if (liste.length >= MAX_ABRECHNUNGEN) return { ok: false, meldung: 'Es sind schon sehr viele Probeabrechnungen gespeichert. Bitte ältere entfernen.' }
    fs.mkdirSync(abrechnungsordner(), { recursive: true, mode: 0o700 })
    const puffer = Buffer.from(daten.buffer, daten.byteOffset, daten.byteLength)
    const inhalt = verschluesselt() ? Buffer.concat([Buffer.from('A1'), safeStorage.encryptString(puffer.toString('base64'))]) : Buffer.concat([Buffer.from('A0'), puffer])
    const ziel = abrechnungsdatei(name)
    fs.writeFileSync(`${ziel}.neu`, inhalt, { mode: 0o600 })
    fs.renameSync(`${ziel}.neu`, ziel)
    schreibeAbrechnungsliste([...liste, { name, geaendert }])
    return { ok: true }
  } catch {
    return { ok: false, meldung: 'Die Probeabrechnung ließ sich nicht speichern (Datenordner nicht beschreibbar?).' }
  }
}

/** Entfernt die genannten Abrechnungen — oder, ohne Namen, alle. */
function loescheAbrechnungen(namen) {
  try {
    const liste = leseAbrechnungsliste()
    const weg = Array.isArray(namen) ? liste.filter((e) => namen.includes(e.name)) : liste
    for (const e of weg) fs.rmSync(abrechnungsdatei(e.name), { force: true })
    if (Array.isArray(namen)) schreibeAbrechnungsliste(liste.filter((e) => !namen.includes(e.name)))
    // Alle: den Ordner samt allem, was darin liegen mag.
    else fs.rmSync(abrechnungsordner(), { recursive: true, force: true })
    return { ok: true, entfernt: weg.length }
  } catch {
    return { ok: false, entfernt: 0 }
  }
}

// ── Einstellungen ────────────────────────────────────────────────────────────
// Reihenfolge der Reiter, Startansicht, Darstellung — eine kleine Datei im
// Datenordner. Was darin gilt, entscheidet die Oberfläche (sie liest tolerant).

const einstellungsdatei = () => path.join(app.getPath('userData'), 'einstellungen.json')

function schreibeEinstellungen(daten) {
  if (!daten || typeof daten !== 'object' || Array.isArray(daten)) return { ok: false }
  try {
    const text = JSON.stringify(daten)
    if (Buffer.byteLength(text) > 64 * 1024) return { ok: false }
    fs.mkdirSync(path.dirname(einstellungsdatei()), { recursive: true })
    const neben = `${einstellungsdatei()}.neu`
    fs.writeFileSync(neben, text, { mode: 0o600 })
    fs.renameSync(neben, einstellungsdatei())
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

// ── KI-Frage ─────────────────────────────────────────────────────────────────

/** Nimmt nur ein Gespräch in engen Grenzen an — mehr kann das Fenster über diesen Weg nicht hinausgeben. */
function pruefeVerlauf(roh) {
  if (!Array.isArray(roh) || roh.length === 0 || roh.length > MAX_BEITRAEGE) return null
  const verlauf = []
  for (const eintrag of roh) {
    const { rolle, text } = eintrag ?? {}
    if ((rolle !== 'nutzer' && rolle !== 'assistent') || typeof text !== 'string' || text.trim() === '') return null
    // Die Antworten der KI dürfen länger sein als eine Frage; sie stammen von dort und gehen nur zurück.
    if (text.length > (rolle === 'nutzer' ? MAX_ZEICHEN : 12_000)) return null
    verlauf.push({ rolle, text })
  }
  return verlauf
}

/** Lässt von der Antwort nur durch, was die Oberfläche kennt. */
function pruefeAusgabe(a) {
  if (!a || typeof a !== 'object') return null
  if (a.art === 'text' && typeof a.text === 'string') return { art: 'text', text: a.text.slice(0, 20_000) }
  if (a.art === 'suche' && typeof a.anfrage === 'string') return { art: 'suche', anfrage: a.anfrage.slice(0, 200) }
  if (a.art === 'quellen' && Array.isArray(a.quellen)) {
    return { art: 'quellen', quellen: a.quellen.filter((q) => q && typeof q.titel === 'string').slice(0, 30).map((q) => ({ titel: q.titel.slice(0, 200) })) }
  }
  if (a.art === 'ende') return { art: 'ende', vollstaendig: a.vollstaendig !== false }
  if (a.art === 'fehler' && typeof a.meldung === 'string') return { art: 'fehler', meldung: a.meldung.slice(0, 300) }
  return null
}

// ── Meldungen ────────────────────────────────────────────────────────────────

const MAX_MELDUNG_TEXT = 4000
const MAX_MELDUNG_BILD = 3_000_000
const MELDUNG_UMGEBUNG = ['ansicht', 'lizenz', 'ebm', 'fenster']

/** Lässt eine Meldung nur in der bekannten Form hinaus: Art, Text, ein JPEG, eine E-Mail, vier kurze Angaben. */
function pruefeMeldung(roh) {
  const { art, text, bild, kontakt, umgebung } = roh ?? {}
  if (art !== 'fehler' && art !== 'wunsch') return null
  if (typeof text !== 'string' || text.trim().length < 3 || text.length > MAX_MELDUNG_TEXT) return null
  if (bild !== null && (typeof bild !== 'string' || bild.length > MAX_MELDUNG_BILD || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(bild))) return null
  if (typeof kontakt !== 'string' || kontakt.length > 200) return null
  const angaben = {}
  for (const name of MELDUNG_UMGEBUNG) {
    const wert = umgebung?.[name]
    if (typeof wert === 'string') angaben[name] = wert.slice(0, 80)
  }
  return { art, text: text.trim(), bild, kontakt: kontakt.trim(), umgebung: angaben }
}

function richteDiensteEin({ dienst, seite, sucheAktualisierung }) {
  // Ohne Dienst (ein Bau ohne `ZIFFERNLOTSE_DIENST`) gibt es keine KI-Frage.
  const KI_ADRESSE = dienst ? `${dienst}/api/programm/ki` : null
  /** Der eingestellte KV-Bezirk — eine Lizenz gilt je Bezirk. */
  const bezirk = () => kern.leseProfil(leseDatei(einstellungsdatei())?.profil).region
  let sitzung = null
  const kiSitzung = () => {
    if (!sitzung) {
      sitzung = session.fromPartition('ki', { cache: false })
      sitzung.webRequest.onBeforeRequest((anfrage, weiter) => weiter({ cancel: KI_ADRESSE === null || anfrage.url !== KI_ADRESSE }))
    }
    return sitzung
  }
  // Nur die eigene Seite des Programms darf die Brücke benutzen.
  const gleich = (adresse) => (process.platform === 'win32' ? adresse.toLowerCase() : adresse)
  const eigeneSeite = gleich(pathToFileURL(seite).href)
  const vomProgramm = (ereignis) => {
    try {
      const adresse = new URL(ereignis.senderFrame?.url ?? '')
      adresse.hash = ''
      adresse.search = ''
      return gleich(adresse.href) === eigeneSeite
    } catch {
      return false
    }
  }
  const nur = (handler) => (ereignis, ...argumente) => (vomProgramm(ereignis) ? handler(ereignis, ...argumente) : { ok: false, meldung: 'Nicht erlaubt.' })

  ipcMain.handle('ziffern:lade', nur(() => leseZiffern()))
  ipcMain.handle('ziffern:speichere', nur((_e, daten) => schreibeZiffern(daten)))

  ipcMain.handle('abrechnungen:lade', nur(() => ladeAbrechnungen()))
  ipcMain.handle('abrechnungen:anzahl', nur(() => leseAbrechnungsliste().length))
  ipcMain.handle('abrechnungen:speichere', nur((_e, eingabe) => speichereAbrechnung(eingabe)))
  ipcMain.handle('abrechnungen:loesche', nur((_e, namen) => loescheAbrechnungen(Array.isArray(namen) ? namen.filter((n) => typeof n === 'string').slice(0, 100) : [])))
  ipcMain.handle('abrechnungen:loescheAlle', nur(() => loescheAbrechnungen(null)))

  ipcMain.handle('einstellungen:lade', nur(() => leseDatei(einstellungsdatei())))
  ipcMain.handle('einstellungen:speichere', nur((_e, daten) => schreibeEinstellungen(daten)))

  let suchtGerade = false
  ipcMain.handle('programm:sucheAktualisierung', nur(async () => {
    // Nicht öfter als eine Frage zur selben Zeit — der Knopf lässt sich schnell mehrfach drücken.
    if (suchtGerade || !sucheAktualisierung) return 'unerreichbar'
    suchtGerade = true
    try {
      return await sucheAktualisierung()
    } finally {
      suchtGerade = false
    }
  }))
  ipcMain.handle('programm:oeffneDatenordner', nur(async () => ({ ok: (await shell.openPath(app.getPath('userData'))) === '' })))

  ipcMain.handle('lizenz:stand', nur(() => ({ ...lizenzstand(bezirk()), dienst: KI_ADRESSE !== null })))
  ipcMain.handle('lizenz:setze', nur((_e, eingabe) => {
    const antwort = setzeLizenz(eingabe, bezirk())
    return antwort.ok ? { ok: true, stand: { ...antwort.stand, dienst: KI_ADRESSE !== null } } : antwort
  }))
  ipcMain.handle('lizenz:entferne', nur(() => ({ ok: true, stand: { ...entferneLizenz(bezirk()).stand, dienst: KI_ADRESSE !== null } })))
  // Fragt den Dienst, ob er die Lizenz für die KI annimmt (Sperrliste, Einrichtung) — nur auf Knopfdruck.
  ipcMain.handle('lizenz:pruefeKi', nur(async () => {
    if (!KI_ADRESSE) return { ok: false, meldung: 'In dieser Fassung des Programms ist kein Dienst für die KI-Frage eingerichtet.' }
    const ausweis = kiAusweis(bezirk())
    if (!ausweis) return { ok: false, meldung: 'Die KI-Frage gehört zum Tarif Pro. Ihre Lizenz ist eine Basis-Lizenz.' }
    try {
      const antwort = await kiSitzung().fetch(KI_ADRESSE, { headers: { Authorization: `Bearer ${ausweis}` }, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10_000) })
      if (antwort.status === 401 || antwort.status === 403) return { ok: false, meldung: 'Der Dienst nimmt diese Lizenz für die KI-Frage nicht an. Bitte wenden Sie sich an den Anbieter.' }
      if (antwort.status === 429) return { ok: false, meldung: 'Zu viele Anfragen. Bitte ein paar Minuten warten.' }
      if (!antwort.ok) return { ok: false, meldung: `Der Dienst antwortet nicht wie erwartet (Antwort ${antwort.status}).` }
      const auskunft = await antwort.json().catch(() => ({}))
      return { ok: true, eingerichtet: auskunft?.eingerichtet !== false }
    } catch {
      return { ok: false, meldung: 'Der Dienst ist nicht erreichbar. Besteht eine Internetverbindung?' }
    }
  }))

  // ── Fehler melden und Wünsche äußern (Käfer unten rechts) ──────────────────
  // Die dritte Ausnahme vom „kein Netzwerk": nur auf Knopfdruck und nur, was die
  // Praxis im Meldefenster gesehen hat. Das Bild nimmt der Hauptprozess auf —
  // von DIESEM Fenster, nicht vom Bildschirm. Vorher hat die Oberfläche Namen
  // und Nummern abgedeckt (`src/meldung.ts`).
  const MELDUNG_ADRESSE = dienst ? `${dienst}/api/programm/meldung` : null
  let meldesitzung = null
  const meldeSitzung = () => {
    if (!meldesitzung) {
      meldesitzung = session.fromPartition('meldung', { cache: false })
      meldesitzung.webRequest.onBeforeRequest((anfrage, weiter) => weiter({ cancel: MELDUNG_ADRESSE === null || anfrage.url !== MELDUNG_ADRESSE }))
    }
    return meldesitzung
  }
  ipcMain.handle('meldung:verfuegbar', nur(() => MELDUNG_ADRESSE !== null))
  ipcMain.handle('meldung:bild', nur(async (ereignis) => {
    try {
      const bild = await ereignis.sender.capturePage()
      if (bild.isEmpty()) return { ok: false }
      // Auf hochauflösenden Bildschirmen doppelt so groß — für eine Meldung genügen 1600 Punkte Breite.
      const klein = bild.getSize().width > 1600 ? bild.resize({ width: 1600, quality: 'good' }) : bild
      return { ok: true, bild: klein.toDataURL() }
    } catch {
      return { ok: false }
    }
  }))
  let meldetGerade = false
  ipcMain.handle('meldung:sende', nur(async (_e, eingabe) => {
    const meldung = pruefeMeldung(eingabe)
    if (!meldung) return { ok: false, meldung: 'Die Meldung ist nicht lesbar oder zu lang.' }
    if (!MELDUNG_ADRESSE) return { ok: false, meldung: 'In dieser Fassung des Programms ist kein Dienst für Meldungen eingerichtet.' }
    if (meldetGerade) return { ok: false, meldung: 'Es wird schon eine Meldung gesendet.' }
    meldetGerade = true
    try {
      // Version, Plattform und System trägt der Hauptprozess selbst ein — nicht das Fenster.
      meldung.umgebung = {
        ...meldung.umgebung,
        version: app.getVersion(),
        plattform: process.platform === 'darwin' ? 'Mac' : process.platform === 'win32' ? 'Windows' : process.platform,
        system: `${process.getSystemVersion?.() ?? ''} ${process.arch}`.trim(),
      }
      const ausweis = meldeAusweis()
      const antwort = await meldeSitzung().fetch(MELDUNG_ADRESSE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(ausweis ? { Authorization: `Bearer ${ausweis}` } : {}) },
        body: JSON.stringify(meldung),
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
      })
      const auskunft = await antwort.json().catch(() => ({}))
      if (!antwort.ok) return { ok: false, meldung: typeof auskunft?.fehler === 'string' ? auskunft.fehler.slice(0, 300) : `Der Dienst antwortet mit ${antwort.status}.` }
      return { ok: true, nr: Number(auskunft?.nr) || 0 }
    } catch {
      return { ok: false, meldung: 'Der Dienst ist nicht erreichbar. Besteht eine Internetverbindung? Ihre Eingaben bleiben stehen.' }
    } finally {
      meldetGerade = false
    }
  }))

  const laufend = new Map()
  ipcMain.handle('ki:abbruch', nur((_e, id) => {
    laufend.get(id)?.abort()
    return { ok: true }
  }))
  ipcMain.handle('ki:frage', nur(async (ereignis, id, rohVerlauf, gruendlich) => {
    const ziel = ereignis.sender
    const sende = (ausgabe) => {
      if (!ziel.isDestroyed()) ziel.send('ki:ausgabe', id, ausgabe)
    }
    const scheitere = (meldung) => {
      sende({ art: 'fehler', meldung })
      return { ok: false }
    }
    if (typeof id !== 'number' || laufend.size >= 2) return scheitere('Es läuft schon eine Frage.')
    const verlauf = pruefeVerlauf(rohVerlauf)
    if (!verlauf) return scheitere('Die Frage ist nicht lesbar oder zu lang.')
    if (!KI_ADRESSE) return scheitere('In dieser Fassung des Programms ist kein Dienst für die KI-Frage eingerichtet.')
    const code = kiAusweis(bezirk())
    if (!code) return scheitere('Die KI-Frage gehört zum Tarif Pro. Eine gültige Pro-Lizenz fehlt.')

    const abbruch = new AbortController()
    laufend.set(id, abbruch)
    try {
      const antwort = await kiSitzung().fetch(KI_ADRESSE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${code}` },
        body: JSON.stringify({ verlauf, gruendlich: gruendlich === true }),
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.any([abbruch.signal, AbortSignal.timeout(300_000)]),
      })
      if (!antwort.ok || !antwort.body) {
        const meldung = await antwort.json().then((j) => (typeof j?.fehler === 'string' ? j.fehler.slice(0, 300) : null)).catch(() => null)
        return scheitere(meldung ?? `Der Dienst antwortet mit ${antwort.status}.`)
      }
      // Eine Zeile JSON je Ereignis (NDJSON), wie in der Webanwendung.
      const leser = antwort.body.getReader()
      const dekoder = new TextDecoder()
      let rest = ''
      let beendet = false
      for (;;) {
        const { done, value } = await leser.read()
        if (done) break
        rest += dekoder.decode(value, { stream: true })
        const zeilen = rest.split('\n')
        rest = zeilen.pop() ?? ''
        for (const zeile of zeilen) {
          if (!zeile.trim()) continue
          let ausgabe = null
          try {
            ausgabe = pruefeAusgabe(JSON.parse(zeile))
          } catch {
            /* Eine unlesbare Zeile wird übergangen. */
          }
          if (!ausgabe) continue
          if (ausgabe.art === 'ende' || ausgabe.art === 'fehler') beendet = true
          sende(ausgabe)
        }
      }
      if (!beendet) sende({ art: 'ende', vollstaendig: false })
      return { ok: true }
    } catch {
      if (abbruch.signal.aborted) {
        sende({ art: 'ende', vollstaendig: false })
        return { ok: true }
      }
      return scheitere('Die Verbindung zum Dienst ist abgebrochen. Besteht eine Internetverbindung?')
    } finally {
      laufend.delete(id)
    }
  }))
}

module.exports = { richteDiensteEin, leseZiffern, schreibeZiffern, pruefeVerlauf, pruefeAusgabe, pruefeMeldung }
