'use strict'

/**
 * Was das Fenster über die Brücke (`preload.cjs`) erreichen kann: der Speicher
 * der Zifferneingabe, die CON-Pakete, Einstellungen, Lizenz, Kundenkonto,
 * Meldungen und der KI-Lotse.
 *
 * ── Speicher ────────────────────────────────────────────────────────────────
 * Eine Datei `zifferneingabe.json` im Datenordner des Kontos (`datenort.cjs`:
 * jedes Kundenkonto hat auf dem Rechner seinen eigenen Ordner). Darin stehen
 * die eingetragenen Ziffern (Ziffer, Tag, Anzahl, Prüfzeit) — kein Patient,
 * kein Name. Sie bleibt beim Schließen und bei Updates erhalten. Geschrieben
 * wird erst in eine Nebendatei und dann umbenannt; der Stand davor bleibt als
 * `zifferneingabe.vorher.json` liegen und springt ein, falls die Datei einmal
 * unlesbar ist. Mit Kundenkonto liegt beides verschlüsselt da (`tresor.cjs`).
 *
 * ── CON-Pakete ──────────────────────────────────────────────────────────────
 * Die hochgeladenen .con-Dateien, als Versionen (`pakete.cjs`) — die einzigen
 * Patientendaten, die das Programm speichert.
 *
 * ── KI-Lotse ───────────────────────────────────────────────────────────────
 * Ein Sprachmodell, das auf diesem Rechner läuft (`ki-lokal.cjs`). Seine
 * Fragen und Antworten verlassen den Rechner nicht; nach außen geht nur,
 * einmal auf Knopfdruck, der Download des Modells.
 *
 * ── Lizenz ──────────────────────────────────────────────────────────────────
 * Der Lizenzschlüssel (`lizenz.cjs`) kommt nur über das Kundenkonto; das
 * Fenster kann ihn weder eintragen noch lesen — es sieht nur, was gilt.
 *
 * ── Kundenkonto ─────────────────────────────────────────────────────────────
 * Anmeldung mit E-Mail und Passwort, Willkommensmaske bei jedem Öffnen; das
 * Programm holt sich den Schlüssel selbst und gleicht ihn alle sechs Stunden
 * mit dem Admin-Bereich ab (`konto.cjs`).
 */

const { app, BrowserWindow, ipcMain, powerMonitor, session, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const kern = require('./erzeugt/kern.cjs')
const datenort = require('./datenort.cjs')
const tresor = require('./tresor.cjs')
const { entferneLizenz, lizenzstand, meldeAusweis, pruefeSchluesselVorab, uebernimmSchluessel } = require('./lizenz.cjs')
const { richteKiEin } = require('./ki-lokal.cjs')
const { richteKontoEin } = require('./konto.cjs')
const { richtePaketeEin } = require('./pakete.cjs')

const MAX_SPEICHER_BYTES = 8 * 1024 * 1024

// ── Speicher ─────────────────────────────────────────────────────────────────

const speicherdatei = () => path.join(datenort.ordner(), 'zifferneingabe.json')
const vorherdatei = () => path.join(datenort.ordner(), 'zifferneingabe.vorher.json')

function leseDatei(datei) {
  try {
    const inhalt = JSON.parse(fs.readFileSync(datei, 'utf8'))
    return inhalt && typeof inhalt === 'object' && !Array.isArray(inhalt) ? inhalt : null
  } catch {
    return null
  }
}

/** Wie `leseDatei`, aber durch den Tresor des Kontos (`tresor.cjs`): Die Zifferneingabe liegt verschlüsselt. */
function leseGeschuetzt(datei) {
  try {
    const roh = tresor.lies(datei)
    const inhalt = roh ? JSON.parse(roh.toString('utf8')) : null
    return inhalt && typeof inhalt === 'object' && !Array.isArray(inhalt) ? inhalt : null
  } catch {
    return null
  }
}

/** Der gespeicherte Stand; `quelle` sagt, ob die Sicherung einspringen musste. */
function leseZiffern() {
  // Vor dem Entsperren gibt es nichts zu lesen — das Fenster lädt nach dem Öffnen neu.
  if (tresor.verschlossen()) return { daten: null, quelle: 'leer' }
  const haupt = leseGeschuetzt(speicherdatei())
  if (haupt) return { daten: haupt, quelle: 'datei' }
  const gibtDatei = fs.existsSync(speicherdatei())
  const vorher = leseGeschuetzt(vorherdatei())
  if (vorher) return { daten: vorher, quelle: 'sicherung' }
  return { daten: null, quelle: gibtDatei ? 'unlesbar' : 'leer' }
}

function schreibeZiffern(daten) {
  if (!daten || typeof daten !== 'object' || Array.isArray(daten)) return { ok: false, meldung: 'Der Stand ist nicht lesbar.' }
  if (tresor.verschlossen()) return { ok: false, meldung: 'Bitte zuerst entsperren.' }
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
    fs.writeFileSync(neben, tresor.verpacke(Buffer.from(text, 'utf8')), { mode: 0o600 })
    // Nur ein lesbarer Stand wird zur Sicherung — eine kaputte Datei soll die gute Sicherung nicht überschreiben.
    if (leseGeschuetzt(ziel)) {
      fs.copyFileSync(ziel, vorherdatei())
      tresor.verschluessleDatei(vorherdatei())
    }
    fs.renameSync(neben, ziel)
    return { ok: true }
  } catch {
    return { ok: false, meldung: 'Der Stand ließ sich nicht speichern (Datenordner nicht beschreibbar?).' }
  }
}

// ── Einstellungen ────────────────────────────────────────────────────────────
// Reihenfolge der Reiter, Startansicht, Darstellung — eine kleine Datei im
// Datenordner. Was darin gilt, entscheidet die Oberfläche (sie liest tolerant).

const einstellungsdatei = () => path.join(datenort.ordner(), 'einstellungen.json')

/** Mit Kundenkonto steht der Arzt am Konto; nur ein Bau ohne Dienst hält ihn in `einstellungen.json`. */
let arztAusKonto = false

/**
 * Schreibt die Einstellungen. Den Arzt (`aerzte`) schreibt nur `aerzte:speichere`
 * — was das Fenster sonst schickt, lässt ihn stehen, wie er in der Datei ist.
 * Mit Kundenkonto fällt eine Ärzteliste von früher (bis Dezember 2026, mehrere
 * Ärzte je Praxis) beim nächsten Schreiben weg: Der Arzt kommt aus dem Login.
 */
function schreibeEinstellungen(daten, aerzte) {
  if (!daten || typeof daten !== 'object' || Array.isArray(daten)) return { ok: false }
  try {
    const inhalt = { ...daten }
    delete inhalt.aerzte
    const bisher = arztAusKonto ? undefined : aerzte === undefined ? leseDatei(einstellungsdatei())?.aerzte : aerzte
    if (Array.isArray(bisher)) inhalt.aerzte = bisher
    const text = JSON.stringify(inhalt)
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

// ── Arzt und LANR ────────────────────────────────────────────────────────────
// Ein Login, ein Arzt. Mit Kundenkonto ist die einzige Quelle das Konto
// (`konto.cjs`): Name, LANR, Versorgungsauftrag. Sie kommen vom Testformular
// der Website oder aus dem Admin — und die Einstellungen können sie eintragen
// und berichtigen: Das Fenster schickt sie über `aerzte:speichere`, gespeichert
// wird am Konto (`konto.setzeArzt`), nicht in `einstellungen.json`.
// Ein Bau ohne Dienst (Entwicklung, Proben) hält den einen Arzt in `aerzte`
// in `einstellungen.json`; geprüft wird hier, mit derselben Regel wie im
// Fenster (`kern/kvabrechnung/arztnummer.ts`).
// Nach jeder Änderung erfahren es alle Fenster sofort.

const ladeAerzteOhneKonto = () => kern.leseAerzte(leseDatei(einstellungsdatei())?.aerzte)

const meldeAerzte = (aerzte) => {
  for (const fenster of BrowserWindow.getAllWindows()) if (!fenster.isDestroyed()) fenster.webContents.send('aerzte:geaendert', aerzte)
}

function speichereAerzte(roh) {
  const geprueft = kern.pruefeAerzte(roh)
  if (!geprueft.ok) return geprueft
  const geschrieben = schreibeEinstellungen(leseDatei(einstellungsdatei()) ?? {}, geprueft.aerzte)
  if (!geschrieben.ok) return { ok: false, meldung: 'Der Arzt ließ sich nicht speichern (Datenordner nicht beschreibbar?).' }
  meldeAerzte(geprueft.aerzte)
  return { ok: true, aerzte: geprueft.aerzte }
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
  // Nur im Entwicklungslauf: Proben, die nicht um die Anmeldung gehen, laufen ohne Kundenkonto (wie ein Bau ohne Dienst).
  const kontodienst = !app.isPackaged && process.env.ZL_PROBE_OHNE_KONTO === '1' ? null : dienst
  // Mit Kundenkonto hat jedes Konto seinen eigenen Datenordner; ein Bestand von früher zieht jetzt um.
  datenort.richteDatenortEin({ konten: kontodienst !== null })
  arztAusKonto = kontodienst !== null
  /** Der eingestellte KV-Bezirk — eine Lizenz gilt je Bezirk. */
  const bezirk = () => kern.leseProfil(leseDatei(einstellungsdatei())?.profil).region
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

  // Ein Login, ein Arzt: mit Konto der Arzt des Kontos, sonst der in den Einstellungen (Bau ohne Dienst).
  // `konto` steht weiter unten — gefragt wird erst, wenn das Fenster etwas will.
  const aerzteJetzt = () => (kontodienst === null ? ladeAerzteOhneKonto() : konto.arzt() ? [konto.arzt()] : [])
  const pakete = richtePaketeEin({ ipcMain, nur, einstellungen: () => leseDatei(einstellungsdatei()), eigeneLanr: () => aerzteJetzt().map((a) => a.lanr) })

  ipcMain.handle('einstellungen:lade', nur(() => leseDatei(einstellungsdatei())))
  ipcMain.handle('einstellungen:speichere', nur((_e, daten) => schreibeEinstellungen(daten)))
  // Mit Konto: der Arzt des Logins (kein Geheimnis — auch die Willkommensmaske nennt ihn).
  ipcMain.handle('aerzte:lade', nur(() => aerzteJetzt()))
  // Mit Konto speichert der Dienst am Konto (ein Arzt, nie keiner); ohne Dienst die Datei.
  ipcMain.handle('aerzte:speichere', nur((_e, aerzte) => (kontodienst === null ? speichereAerzte(aerzte) : konto.setzeArzt(aerzte))))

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
  ipcMain.handle('programm:oeffneDatenordner', nur(async () => ({ ok: (await shell.openPath(datenort.ordner())) === '' })))

  ipcMain.handle('lizenz:stand', nur(() => ({ ...lizenzstand(bezirk()), dienst: dienst !== null })))
  // ── Kundenkonto (konto.cjs) ────────────────────────────────────────────────
  // Die vierte Ausnahme vom „kein Netzwerk": die Anmeldung mit E-Mail und
  // Passwort und danach gelegentlich eine Prüfung im Hintergrund.
  const konto = richteKontoEin({
    dienst: kontodienst,
    pruefeVorab: pruefeSchluesselVorab,
    // Ein anderes Konto ist dran (oder die Daten des Kontos sind gelöscht): Nichts von der Praxis davor
    // bleibt im Arbeitsspeicher oder im Fenster — Zwischenspeicher leeren, Fenster neu laden.
    // Der Tresor des Kontos ist offen: Was noch im Klartext daliegt (Bestand von früher), wird jetzt verschlüsselt.
    geoeffnet: () => {
      pakete.vergiss()
      tresor.verschluessleDatei(speicherdatei())
      tresor.verschluessleDatei(vorherdatei())
      pakete.verschluessle()
    },
    gewechselt: () => {
      pakete.vergiss()
      setImmediate(async () => {
        await session.defaultSession.clearStorageData({ storages: ['localstorage'] }).catch(() => {})
        for (const fenster of BrowserWindow.getAllWindows()) if (!fenster.isDestroyed()) fenster.webContents.reload()
      })
    },
    bezirk,
    uebernimm: uebernimmSchluessel,
    entferne: () => entferneLizenz(bezirk()),
    setzeBezirk: (region) => {
      const e = leseDatei(einstellungsdatei()) ?? {}
      schreibeEinstellungen({ ...e, profil: { ...kern.leseProfil(e.profil), region } })
    },
    geaendert: () => {
      for (const fenster of BrowserWindow.getAllWindows()) if (!fenster.isDestroyed()) fenster.webContents.send('konto:geaendert')
    },
    // In den Einstellungen oder im Admin umgestellt (Name, LANR, Versorgungsauftrag): Alle Reiter rechnen sofort mit dem neuen Stand.
    arztGeaendert: (arzt) => {
      meldeAerzte(arzt ? [arzt] : [])
      for (const fenster of BrowserWindow.getAllWindows()) if (!fenster.isDestroyed()) fenster.webContents.send('konto:geaendert')
    },
  })
  ipcMain.handle('konto:stand', nur(() => konto.stand()))
  ipcMain.handle('konto:anmelden', nur((_e, eingabe) => konto.anmelden(eingabe)))
  ipcMain.handle('konto:entsperren', nur((_e, eingabe) => konto.entsperren(eingabe)))
  ipcMain.handle('konto:sperren', nur(() => konto.sperren()))
  ipcMain.handle('konto:abgleichen', nur(async () => ({ erreicht: (await konto.pruefe()).erreicht })))
  ipcMain.handle('konto:code', nur((_e, email) => konto.code(email)))
  ipcMain.handle('konto:zuruecksetzen', nur((_e, eingabe) => konto.zuruecksetzen(eingabe)))
  ipcMain.handle('konto:abmelden', nur(() => konto.abmelden()))
  ipcMain.handle('konto:loescheDaten', nur(() => konto.loescheDaten()))
  // Kurz nach dem Start und danach alle sechs Stunden mit dem Admin abgleichen (Tarif, Laufzeit, Bezirk, Sperre).
  // Nur im Entwicklungslauf lässt sich der Takt verkürzen (`probe-konto.cjs`).
  const takt = (!app.isPackaged && Number(process.env.ZL_PROBE_PRUEFTAKT)) || 6 * 60 * 60 * 1000
  setTimeout(() => void konto.pruefe().catch(() => {}), Math.min(15_000, takt)).unref?.()
  setInterval(() => void konto.pruefe().catch(() => {}), takt).unref?.()
  // Sperrt die Praxis den Rechner oder geht er schlafen, kommt die Willkommensmaske wieder.
  const sperreAlle = () => {
    if (!konto.stand().entsperrt) return
    konto.sperren()
    for (const fenster of BrowserWindow.getAllWindows()) if (!fenster.isDestroyed()) fenster.webContents.send('konto:geaendert')
  }
  powerMonitor.on('lock-screen', sperreAlle)
  powerMonitor.on('suspend', sperreAlle)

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

  // ── KI-Lotse (ki-lokal.cjs) ────────────────────────────────────────────────
  richteKiEin({ ipcMain, nur, dienst })
}

module.exports = { richteDiensteEin, leseZiffern, schreibeZiffern, pruefeMeldung }
