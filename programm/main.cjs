'use strict'

/**
 * Ziffernlotse — das Fenster um die lokale Auswertung.
 *
 * ── Wofür es das Programm gibt ──────────────────────────────────────────────
 * Die Probeabrechnung enthält Namen, Diagnosen und Leistungstage. Dieses
 * Programm liest sie auf dem Rechner der Praxis und wertet sie dort aus. Es
 * hat keinen Server und kein Konto.
 *
 * ── Der Programmname ohne Umlaut ────────────────────────────────────────────
 * Programm- und Dateinamen bleiben ASCII: Mit einem Umlaut im Namen der
 * Programmdatei stürzt Electron unter macOS beim Start ab (im Bau
 * nachgestellt, mit zwei Electron-Fassungen).
 *
 * ── Kein Netzwerk im Fenster — technisch erzwungen ──────────────────────────
 * Jede Anfrage des Fensters, die nicht auf eine Datei des Programms selbst
 * zeigt, wird abgebrochen (`onBeforeRequest`). Die erste Verbindung nach
 * außen ist die Aktualisierung: die Frage nach einer neueren Fassung beim
 * Start und, auf Knopfdruck, ihr Download (siehe „Aktualisierung" unten und
 * `aktualisierung.cjs`). Sie geht vom Hauptprozess aus und trägt keine Daten.
 * Dazu: keine Node-Schnittstellen im Fenster, Sandbox, kein neues Fenster,
 * kein Verlassen der Seite, keine Berechtigungen (Kamera, Standort …). Wer
 * das lockert, hebt den Zweck des Programms auf.
 *
 * ── Zifferneingabe und KI-Lotse ─────────────────────────────────────────────
 * Die Zifferneingabe speichert ihre Einträge in einer Datei im Datenordner.
 * Ihr KI-Lotse ist ein Sprachmodell, das auf diesem Rechner rechnet
 * (`ki-lokal.cjs`): Fragen und Antworten verlassen den Rechner nicht. Die
 * zweite Verbindung nach außen ist, einmal auf Knopfdruck, der Download des
 * Modells vom eigenen Server — ohne Daten. Das Fenster bleibt dabei ohne Netz;
 * es erreicht den Hauptprozess über eine schmale Brücke (`preload.cjs`,
 * `dienste.cjs`).
 *
 * ── Fehler melden (Käfer unten rechts) ──────────────────────────────────────
 * Die dritte Verbindung nach außen, nur auf Knopfdruck: Beschreibung und, auf
 * Wunsch, ein Bild DIESES Fensters gehen vom Hauptprozess an den Produktdienst.
 * Vor der Aufnahme deckt die Oberfläche Namen und Nummern ab; die Praxis sieht
 * das Bild, bevor es gesendet wird (`src/meldung.ts`, `dienste.cjs`).
 *
 * ── Lizenz ──────────────────────────────────────────────────────────────────
 * Geprüft wird die Lizenz ohne Verbindung (`lizenz.cjs`): Die Unterschrift des
 * Schlüssels wird mit dem öffentlichen Schlüssel verglichen, der im Programm
 * steckt. Das Programm meldet sich dafür nirgends.
 */

const { app, BrowserWindow, Menu, session, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {
  arbeitsordner,
  ebmIstNeuer,
  einzugsplan,
  entpackeMac,
  findeStreukopien,
  leseMacKennung,
  oeffneMacPaket,
  zieheEin,
  istNeuer,
  ladeDatei,
  leseAngebot,
  macPaket,
  schreibeMacTauschskript,
  starteMacTausch,
  starteWindowsEinrichtung,
} = require('./aktualisierung.cjs')

const { richteDiensteEin } = require('./dienste.cjs')

const SEITE = path.join(__dirname, 'app', 'index.html')

// Datumsfelder und Zahlen in deutscher Schreibweise — gleich, wie das Betriebssystem eingestellt ist.
app.commandLine.appendSwitch('lang', 'de-DE')

// ── Aktualisierung ───────────────────────────────────────────────────────────
// Die EINE Ausnahme vom „kein Netzwerk": Beim Start fragt das Programm die
// Produktdienst, welche Fassung die aktuelle ist, und lädt sie auf
// Wunsch. Beides geht vom Hauptprozess aus, über eine eigene Sitzung, die nur
// drei Ziele kennt (siehe `zielErlaubt`), und trägt keine Daten — keine
// Kennung, nichts aus einer Probeabrechnung. Das Fenster, das die Datei liest,
// bleibt ohne jede Verbindung.
// Die Adresse steckt im Bau (`bauen.mjs` schreibt sie nach `app/stand.json`).
// Ein Bau ohne Adresse sucht nicht nach Updates.
const STAND = (() => {
  try {
    return require('./app/stand.json')
  } catch {
    return {}
  }
})()
// Nur im Entwicklungslauf (nie im installierten Programm) lässt sich der Dienst
// auf einen Nachbau umlenken — damit prüft `programm/probe.cjs` den ganzen Weg.
const DIENST = (!app.isPackaged && process.env.ZL_DIENST_PROBE) || (typeof STAND.dienst === 'string' ? STAND.dienst : null)
// Ohne Dienst zeigen die Adressen auf einen Namen, den es nicht gibt (`.invalid`) — sie werden dann nie aufgerufen.
const BASIS = DIENST ?? 'https://ziffernlotse.invalid'
const VERSIONSADRESSE = `${BASIS}/api/programm/version`
const PLATTFORM = process.platform === 'darwin' ? 'mac' : 'windows'
const LADEADRESSE = `${BASIS}/api/programm/laden/${PLATTFORM}`
// Die beiden Adressen, die das Fenster zu sehen bekommt, zeigen immer auf den echten Dienst — nie auf den Nachbau der Probe.
const SEITENBASIS = typeof STAND.dienst === 'string' ? STAND.dienst : 'https://ziffernlotse.invalid'
const DOWNLOADSEITE = `${SEITENBASIS}/?laden=${PLATTFORM}#laden`
// Kein echtes Ziel: Der Knopf „Update installieren" ist ein Link auf diese
// Adresse; der Hauptprozess fängt ihn ab und beginnt die Installation.
const INSTALLIEREN = `${SEITENBASIS}/?installieren=${PLATTFORM}`

/** Wohin die Sitzung der Aktualisierung überhaupt darf. */
function zielErlaubt(adresse) {
  if (adresse === VERSIONSADRESSE || adresse === LADEADRESSE) return true
  try {
    // GitHub liefert die Datei über eine kurzlebige Adresse auf diesem Namen aus.
    const ziel = new URL(adresse)
    return ziel.protocol === 'https:' && ziel.hostname.endsWith('.githubusercontent.com')
  } catch {
    return false
  }
}

let sitzungAktualisierung = null
function aktualisierungssitzung() {
  if (!sitzungAktualisierung) {
    sitzungAktualisierung = session.fromPartition('aktualisierung', { cache: false })
    sitzungAktualisierung.webRequest.onBeforeRequest((anfrage, weiter) => weiter({ cancel: !zielErlaubt(anfrage.url) }))
  }
  return sitzungAktualisierung
}

/**
 * Meldet dem Fenster den Stand. Hinein gelangen nur die hier gebauten Werte.
 *
 * Gewartet wird einzig auf das ERSTE Laden der Seite (`fenster.geladen`).
 * Nicht auf `isLoading()`: Ein Klick auf den Knopf „Update installieren" ist
 * für Electron der Beginn einer Navigation, die wir abbrechen — in dem Moment
 * gilt das Fenster als „lädt", und ein „fertig geladen" kommt nie. Genau daran
 * hing die erste Fassung: Jede Meldung, auch die Fehlermeldung, blieb liegen.
 */
function melde(fenster, stand) {
  if (fenster.isDestroyed()) return
  const skript = `window.dispatchEvent(new CustomEvent('kv-aktualisierung', { detail: ${JSON.stringify(stand)} }))`
  void fenster.geladen.then(() => (fenster.isDestroyed() ? null : fenster.webContents.executeJavaScript(skript))).catch(() => {})
}

/** Das Angebot des Dienstes, sobald es eine neuere Fassung gibt. */
let angebot = null
let installiert = false

/** Die EBM-Fassung dieses Baus (`bauen.mjs` schreibt sie); `null`, wenn sie fehlt — dann wird nichts von selbst geladen. */
const EIGENER_EBM = STAND.ebm ?? null

/**
 * Ein neuer EBM wird beim Start von selbst installiert — aber je Version nur
 * einmal am Tag. Scheitert die Installation (kein Schreibrecht, Download
 * abgebrochen), startet das Programm sonst in einer Schleife neu.
 */
function darfVonSelbst(version) {
  const datei = path.join(app.getPath('userData'), 'aktualisierung.json')
  try {
    const bisher = JSON.parse(fs.readFileSync(datei, 'utf8'))
    if (bisher.version === version && Date.now() - bisher.am < 24 * 60 * 60 * 1000) return false
  } catch {
    /* Noch kein Versuch vermerkt. */
  }
  try {
    fs.writeFileSync(datei, JSON.stringify({ version, am: Date.now() }))
  } catch {
    // Lässt sich der Versuch nicht vermerken, lieber nicht von selbst installieren.
    return false
  }
  return true
}

async function pruefeAktualisierung(fenster, beimStart = false) {
  if (!DIENST) return 'unerreichbar'
  try {
    const antwort = await aktualisierungssitzung().fetch(VERSIONSADRESSE, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (!antwort.ok) return 'unerreichbar'
    const gelesen = leseAngebot(await antwort.json(), PLATTFORM)
    if (!gelesen || !istNeuer(gelesen.version, app.getVersion())) return 'aktuell'
    // Bringt die Version einen neueren EBM mit? Dann sagt die Leiste das — und beim Start lädt das Programm sie von selbst.
    const ebm = ebmIstNeuer(gelesen.ebm, EIGENER_EBM) ? gelesen.ebm.stand : null
    angebot = { ...gelesen, ebmNeu: ebm }
    melde(fenster, { phase: 'verfuegbar', version: gelesen.version, seite: DOWNLOADSEITE, installieren: gelesen.datei ? INSTALLIEREN : null, ebm })
    // Die Probe im Bau (nur ungepackt) darf den Weg ohne fertiges Paket gehen.
    const selbstMoeglich = app.isPackaged || (!app.isPackaged && process.env.ZL_PROBE_SELBST === '1')
    if (beimStart && ebm && gelesen.datei && selbstMoeglich && darfVonSelbst(gelesen.version)) void installiereAktualisierung(fenster)
    return 'neuer'
  } catch {
    // Ohne Netz oder bei einer Störung: Das Programm arbeitet wie gewohnt weiter.
    return 'unerreichbar'
  }
}

async function installiereAktualisierung(fenster) {
  if (installiert || !angebot?.datei) return
  installiert = true
  const { version, datei, ebmNeu: ebm } = angebot
  const scheitere = (meldung) => {
    installiert = false
    melde(fenster, { phase: 'fehler', version, seite: DOWNLOADSEITE, installieren: INSTALLIEREN, meldung, ebm })
  }

  try {
    // Sofort zeigen, dass der Klick angekommen ist.
    melde(fenster, { phase: 'laedt', version, prozent: 0, ebm })

    // macOS: Vor dem Laden klären, ob sich das Programm hier überhaupt ersetzen lässt.
    let paket = null
    if (PLATTFORM === 'mac') {
      const lage = macPaket(process.execPath)
      if (!lage.ok) return scheitere(lage.grund)
      paket = lage.paket
    }

    const ordner = arbeitsordner()
    const ziel = path.join(ordner, PLATTFORM === 'mac' ? 'Ziffernlotse.zip' : 'Ziffernlotse-Setup.exe')
    const sitzung = aktualisierungssitzung()
    await ladeDatei((adresse, angaben) => sitzung.fetch(adresse, angaben), LADEADRESSE, ziel, datei, (prozent) => melde(fenster, { phase: 'laedt', version, prozent, ebm }))
    melde(fenster, { phase: 'installiert', version, ebm })

    if (PLATTFORM === 'mac') {
      const neu = entpackeMac(ziel, ordner)
      starteMacTausch(schreibeMacTauschskript(ordner), process.pid, paket, neu)
    } else {
      starteWindowsEinrichtung(ziel)
    }
    // Kurz warten, damit die Meldung noch zu sehen ist; dann Platz machen.
    setTimeout(() => app.quit(), 900)
  } catch (fehler) {
    scheitere(fehler instanceof Error ? fehler.message.slice(0, 200) : 'Das Update ließ sich nicht installieren.')
  }
}

function erlaubt(adresse) {
  return adresse.startsWith('file://') || adresse.startsWith('devtools://') || adresse.startsWith('blob:') || adresse.startsWith('data:')
}

function oeffneFenster() {
  const fenster = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 720,
    minHeight: 560,
    title: 'Ziffernlotse',
    backgroundColor: '#f6f8f9',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
      webSecurity: true,
      devTools: !app.isPackaged,
      spellcheck: false,
    },
  })

  // Zwei Links kennt der Hauptprozess: den zur Downloadseite (öffnet den Browser
  // des Rechners, nie dieses Fenster) und den, der die Installation anstößt.
  const nachDraussen = (adresse) => {
    if (adresse === DOWNLOADSEITE) void shell.openExternal(DOWNLOADSEITE)
    // Erst nach dem Abbruch der Navigation beginnen — nicht mitten darin.
    else if (adresse === INSTALLIEREN) setTimeout(() => void installiereAktualisierung(fenster), 50)
  }
  fenster.webContents.setWindowOpenHandler(({ url }) => {
    nachDraussen(url)
    return { action: 'deny' }
  })
  fenster.webContents.on('will-navigate', (ereignis, adresse) => {
    if (erlaubt(adresse)) return
    ereignis.preventDefault()
    nachDraussen(adresse)
  })
  // Erfüllt sich, sobald die Seite zum ersten Mal steht (siehe `melde`).
  fenster.geladen = new Promise((fertig) => fenster.webContents.once('did-finish-load', fertig))
  void fenster.loadFile(SEITE)
  // Eben in den Ordner „Programme" gezogen: einmal sagen, wo das Programm jetzt liegt.
  const umzug = process.argv.includes('--aus-abbild') ? 'abbild' : process.argv.includes('--umgezogen') ? 'kopie' : null
  if (umzug) void fenster.geladen.then(() => fenster.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('kv-umzug', { detail: ${JSON.stringify(umzug)} }))`)).catch(() => {})
  void pruefeAktualisierung(fenster, true)
  // Ein Programm, das tagelang offen bleibt, fragt zweimal am Tag nach — und zeigt dann nur die Leiste:
  // Mitten in der Arbeit installiert es nichts von selbst.
  const nachfrage = setInterval(() => {
    if (fenster.isDestroyed()) clearInterval(nachfrage)
    else void pruefeAktualisierung(fenster)
  }, 12 * 60 * 60 * 1000)
  fenster.on('closed', () => clearInterval(nachfrage))
}

// ── Ein fester Ort (macOS) ───────────────────────────────────────────────────
// Aus dem Abbild oder aus „Downloads" gestartet, zieht das Programm in den
// Ordner „Programme" und übergibt dorthin (Begründung in `aktualisierung.cjs`).
// Gibt `true` zurück, wenn dieses Exemplar sich gleich beendet.
function sucheFestenOrt() {
  if (process.platform !== 'darwin' || !app.isPackaged) return false
  try {
    const plan = einzugsplan(process.execPath, app.getVersion())
    if (plan.art === 'bleiben') return false
    if (plan.art === 'einziehen' && !zieheEin(plan.laufend, plan.ziel)) return false

    // Kopien aus „Downloads" und Co. in den Papierkorb — sonst startet man sie beim nächsten Mal wieder.
    if (plan.laufend.includes('/AppTranslocation/')) {
      const kennung = leseMacKennung(plan.ziel)
      if (kennung) for (const kopie of findeStreukopien(path.basename(plan.ziel), kennung)) void shell.trashItem(kopie).catch(() => {})
    }
    oeffneMacPaket(plan.ziel, plan.laufend.startsWith('/Volumes/') ? '--aus-abbild' : '--umgezogen')
    return true
  } catch {
    return false
  }
}

app.whenReady().then(() => {
  if (sucheFestenOrt()) {
    // Kurz Zeit für den Papierkorb, dann Platz machen für das Programm aus „Programme".
    setTimeout(() => app.quit(), 700)
    return
  }

  // Der Riegel: nichts verlässt den Rechner.
  session.defaultSession.webRequest.onBeforeRequest((anfrage, weiter) => weiter({ cancel: !erlaubt(anfrage.url) }))
  // Keine Berechtigungen (Kamera, Standort, Mitteilungen …) — mit einer Ausnahme:
  // in die Zwischenablage SCHREIBEN, für „Nummer kopieren". Lesen bleibt gesperrt.
  const darfKopieren = (recht) => recht === 'clipboard-sanitized-write'
  session.defaultSession.setPermissionRequestHandler((_inhalt, recht, weiter) => weiter(darfKopieren(recht)))
  session.defaultSession.setPermissionCheckHandler((_inhalt, recht) => darfKopieren(recht))

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
      {
        label: 'Bearbeiten',
        submenu: [
          { role: 'undo', label: 'Widerrufen' },
          { role: 'redo', label: 'Wiederholen' },
          { type: 'separator' },
          { role: 'cut', label: 'Ausschneiden' },
          { role: 'copy', label: 'Kopieren' },
          // Einfügen in die Felder der Zifferneingabe und den Lizenzschlüssel — über das Menü, nicht über eine Berechtigung der Seite.
          { role: 'paste', label: 'Einfügen' },
          { role: 'selectAll', label: 'Alles auswählen' },
        ],
      },
      {
        label: 'Ansicht',
        submenu: [
          { role: 'zoomIn', label: 'Vergrößern' },
          { role: 'zoomOut', label: 'Verkleinern' },
          { role: 'resetZoom', label: 'Originalgröße' },
          { type: 'separator' },
          { role: 'togglefullscreen', label: 'Vollbild' },
        ],
      },
      { label: 'Fenster', submenu: [{ role: 'minimize', label: 'Minimieren' }, { role: 'close', label: 'Schließen' }] },
    ])
  )

  richteDiensteEin({
    dienst: DIENST,
    seite: SEITE,
    // „Nach Updates suchen" in den Einstellungen: dieselbe Frage wie beim Start.
    sucheAktualisierung: () => {
      const fenster = BrowserWindow.getAllWindows()[0]
      return fenster ? pruefeAktualisierung(fenster) : Promise.resolve('unerreichbar')
    },
  })
  oeffneFenster()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) oeffneFenster()
  })
})

// Kein Link führt nach draußen — auch nicht über das Betriebssystem.
app.on('web-contents-created', (_ereignis, inhalt) => {
  inhalt.on('will-attach-webview', (ereignis) => ereignis.preventDefault())
})

app.on('window-all-closed', () => app.quit())
