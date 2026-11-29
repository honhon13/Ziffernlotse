'use strict'

/**
 * Selbstaktualisierung des Programms — laden, prüfen, austauschen.
 *
 * ── Warum eigener Code und nicht der eingebaute Updater ─────────────────────
 * Der Updater von Electron verlangt unter macOS eine mit Apple-Zertifikat
 * signierte App. Das Programm ist nur „ad hoc" signiert. Deshalb tauscht es
 * sich selbst aus: unter Windows über die stille Einrichtung, unter macOS über
 * ein kleines Skript, das nach dem Beenden das App-Paket ersetzt.
 *
 * ── Woran die Echtheit hängt ────────────────────────────────────────────────
 * An der Prüfsumme. Der Produktdienst nennt zu jeder Fassung den
 * SHA-256-Wert der Datei; geladen wird die Datei von GitHub. Stimmen Größe
 * oder Prüfsumme nicht, wird nichts installiert. Wer den Dienst
 * kontrolliert, kontrolliert damit auch, was installiert wird — das ist
 * derselbe Vertrauensanker wie beim Download von Hand.
 *
 * Diese Datei hat keine Abhängigkeit zu Electron, damit der Bau den Austausch
 * unter macOS wirklich ausführen und prüfen kann (.github/workflows/programm.yml).
 */

const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn, spawnSync } = require('node:child_process')

/** `1.2611.7` gegen `1.2611.12`: Zahl für Zahl, nicht als Text. */
function istNeuer(angeboten, vorhanden) {
  const zahlen = (v) => String(v).split('.').map((teil) => Number.parseInt(teil, 10))
  const a = zahlen(angeboten)
  const b = zahlen(vorhanden)
  if (a.some(Number.isNaN) || b.some(Number.isNaN)) return false
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  }
  return false
}

/** Liest aus der Antwort des Dienstes, was zur Plattform gehört — oder `null`. */
function leseAngebot(roh, plattform) {
  if (typeof roh !== 'object' || roh === null) return null
  const version = roh.version
  if (typeof version !== 'string' || !/^\d+(\.\d+){1,3}$/.test(version)) return null
  const datei = roh.dateien && typeof roh.dateien === 'object' ? roh.dateien[plattform] : null
  const brauchbar =
    datei && typeof datei.sha256 === 'string' && /^[0-9a-f]{64}$/.test(datei.sha256) && Number.isInteger(datei.bytes) && datei.bytes > 1_000_000 && datei.bytes < 1_000_000_000
  const e = roh.ebm
  const ebm = e && typeof e === 'object' && /^[1-4]\/\d{4}$/.test(e.stand) && /^\d{2}\.\d{2}\.\d{4}$/.test(e.erstellt) ? { stand: e.stand, erstellt: e.erstellt } : null
  return { version, datei: brauchbar ? { sha256: datei.sha256, bytes: datei.bytes } : null, ebm }
}

/**
 * Steckt in der angebotenen Version ein neuerer EBM als in dieser? Neuer ist
 * ein späteres Quartal — oder dasselbe Quartal in einer später erzeugten
 * Fassung (die KBV gibt ein Quartal gelegentlich berichtigt neu heraus).
 * Fehlt eine der beiden Angaben, wird nichts behauptet.
 */
function ebmIstNeuer(angebot, eigen) {
  const quartal = (f) => (f && /^[1-4]\/\d{4}$/.test(f.stand) ? Number(f.stand.slice(2)) * 10 + Number(f.stand[0]) : null)
  const tag = (f) => (f && /^\d{2}\.\d{2}\.\d{4}$/.test(f.erstellt) ? Number(f.erstellt.slice(6) + f.erstellt.slice(3, 5) + f.erstellt.slice(0, 2)) : null)
  const a = quartal(angebot)
  const b = quartal(eigen)
  if (a === null || b === null) return false
  if (a !== b) return a > b
  const ta = tag(angebot)
  const tb = tag(eigen)
  return ta !== null && tb !== null && ta > tb
}

/** Ein frischer, nur für diesen Benutzer lesbarer Arbeitsordner. */
function arbeitsordner() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ziffernlotse-update-'))
}

/**
 * Lädt die Datei, zählt mit und prüft Größe und Prüfsumme.
 * `hole` ist `fetch` der eigenen Sitzung; `melde(prozent)` berichtet den Fortschritt.
 */
async function ladeDatei(hole, adresse, ziel, erwartet, melde) {
  const antwort = await hole(adresse, { credentials: 'omit', cache: 'no-store', redirect: 'follow' })
  if (!antwort.ok || !antwort.body) throw new Error(`Der Download wurde abgelehnt (Antwort ${antwort.status}).`)

  const summe = crypto.createHash('sha256')
  const ausgabe = fs.createWriteStream(ziel, { mode: 0o600 })
  let bytes = 0
  let zuletzt = -1
  try {
    for await (const stueck of antwort.body) {
      bytes += stueck.length
      if (bytes > erwartet.bytes) throw new Error('Die geladene Datei ist größer als angekündigt.')
      summe.update(stueck)
      if (!ausgabe.write(stueck)) await new Promise((weiter) => ausgabe.once('drain', weiter))
      const prozent = Math.floor((bytes / erwartet.bytes) * 100)
      if (prozent !== zuletzt) melde((zuletzt = prozent))
    }
  } finally {
    await new Promise((weiter) => ausgabe.end(weiter))
  }
  if (bytes !== erwartet.bytes) throw new Error('Die geladene Datei ist unvollständig.')
  if (summe.digest('hex') !== erwartet.sha256) throw new Error('Die Prüfsumme der geladenen Datei stimmt nicht — es wird nichts installiert.')
}

/**
 * Wohin die neue Fassung gehört (macOS).
 *
 * Im Regelfall dorthin, wo das Programm liegt. Läuft es aber noch aus dem
 * geladenen Abbild oder von einem Zufallsort, an den macOS es verlegt hat
 * („Translocation"), lässt es sich dort nicht ersetzen — dann kommt die neue
 * Fassung in den Ordner „Programme" (ersatzweise „Programme" im Benutzerordner)
 * und startet von dort. Das Update erledigt so gleich das Einrichten mit.
 */
function macPaket(programmdatei, heim = os.homedir()) {
  const laufend = path.resolve(programmdatei, '..', '..', '..')
  if (!laufend.endsWith('.app')) return { ok: false, grund: 'Das Programm läuft nicht aus einem App-Paket.' }
  const schreibbar = (ordner) => {
    try {
      fs.accessSync(ordner, fs.constants.W_OK)
      return true
    } catch {
      return false
    }
  }

  const unterwegs = laufend.startsWith('/Volumes/') || laufend.includes('/AppTranslocation/')
  if (!unterwegs) {
    if (schreibbar(path.dirname(laufend)) && schreibbar(laufend)) return { ok: true, paket: laufend, umzug: false }
    return { ok: false, grund: 'In den Ordner des Programms darf nicht geschrieben werden. Bitte die neue Fassung über die Website laden.' }
  }

  const name = path.basename(laufend)
  const eigener = path.join(heim, 'Applications')
  for (const ordner of ['/Applications', eigener]) {
    try {
      if (ordner === eigener) fs.mkdirSync(eigener, { recursive: true })
    } catch {
      continue
    }
    const ziel = path.join(ordner, name)
    if (schreibbar(ordner) && (!fs.existsSync(ziel) || schreibbar(ziel))) return { ok: true, paket: ziel, umzug: true }
  }
  return { ok: false, grund: 'Das Programm läuft noch aus dem geladenen Abbild und lässt sich nicht in den Ordner „Programme" legen. Bitte von Hand dorthin ziehen.' }
}

/** Entpackt das Archiv und gibt das enthaltene App-Paket zurück (macOS). */
function entpackeMac(archiv, ordner) {
  const ziel = path.join(ordner, 'neu')
  fs.mkdirSync(ziel)
  // `ditto` erhält Signatur, Verknüpfungen und Rechte — `unzip` nicht zuverlässig.
  const lauf = spawnSync('/usr/bin/ditto', ['-x', '-k', archiv, ziel], { stdio: 'ignore' })
  if (lauf.status !== 0) throw new Error('Das geladene Archiv ließ sich nicht entpacken.')
  const apps = fs.readdirSync(ziel).filter((name) => name.endsWith('.app'))
  if (apps.length !== 1) throw new Error('Im geladenen Archiv steckt kein einzelnes App-Paket.')
  const neu = path.join(ziel, apps[0])
  if (spawnSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', neu], { stdio: 'ignore' }).status !== 0) {
    throw new Error('Das geladene App-Paket ist beschädigt (Signaturprüfung).')
  }
  return neu
}

/**
 * Das Skript, das nach dem Beenden das App-Paket austauscht und neu startet.
 * Pfade kommen als Argumente, nie in den Skripttext: `$1` Prozessnummer,
 * `$2` altes Paket, `$3` neues Paket.
 *
 * Scheitert das Einsetzen, kommt das alte Paket zurück — das Programm ist
 * danach in jedem Fall startbar. Gibt es am Ziel noch kein Paket (Umzug aus
 * dem Abbild in den Ordner „Programme"), wird das neue einfach hingelegt.
 */
const MAC_TAUSCHSKRIPT = `#!/bin/sh
pid="$1"; alt="$2"; neu="$3"; ablage="$alt.alt"
n=0
while kill -0 "$pid" 2>/dev/null && [ "$n" -lt 100 ]; do sleep 0.2; n=$((n+1)); done
rm -rf "$ablage"
if [ -e "$alt" ]; then
  if mv "$alt" "$ablage"; then
    if mv "$neu" "$alt"; then rm -rf "$ablage"; else mv "$ablage" "$alt"; fi
  fi
else
  mv "$neu" "$alt"
fi
/usr/bin/xattr -dr com.apple.quarantine "$alt" 2>/dev/null
[ "$4" = "ohne-start" ] || /usr/bin/open "$alt"
`

function schreibeMacTauschskript(ordner) {
  const skript = path.join(ordner, 'tausch.sh')
  fs.writeFileSync(skript, MAC_TAUSCHSKRIPT, { mode: 0o700 })
  return skript
}

/** Startet den Austausch losgelöst vom Programm, das sich gleich beendet (macOS). */
function starteMacTausch(skript, pid, alt, neu) {
  const lauf = spawn('/bin/sh', [skript, String(pid), alt, neu], { detached: true, stdio: 'ignore' })
  lauf.on('error', () => {})
  lauf.unref()
}

/**
 * Startet die Einrichtung still; sie wartet, bis das Programm beendet ist,
 * ersetzt es und startet es wieder (Windows, NSIS von electron-builder).
 */
function starteWindowsEinrichtung(einrichtung) {
  let lauf
  try {
    lauf = spawn(einrichtung, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' })
  } catch {
    throw new Error('Die geladene Einrichtung ließ sich nicht starten.')
  }
  // Ohne diesen Empfänger risse ein Startfehler das ganze Programm mit.
  lauf.on('error', () => {})
  lauf.unref()
}

// ── Ein fester Ort für das Programm (macOS) ──────────────────────────────────
//
// Wie bei einer App aus dem App Store soll es EIN Programm geben, das sich an
// seinem Ort erneuert. Das gelingt nur, wenn es an einem festen, beschreibbaren
// Ort liegt. Aus dem geladenen Abbild oder aus „Downloads" heraus startet macOS
// es dagegen von einem schreibgeschützten Zufallsort („Translocation") — dort
// lässt sich nichts ersetzen, und jedes Update legte bisher ein weiteres
// Programm daneben.
//
// Deshalb zieht das Programm beim ersten Start von selbst in den Ordner
// „Programme" und übergibt dorthin. Wer später doch wieder die alte Kopie
// öffnet, landet ebenfalls im Programm aus „Programme".

/** Läuft das Paket von einem Ort, an dem es sich nicht ersetzen lässt? */
function istUnterwegs(paket) {
  return paket.startsWith('/Volumes/') || paket.includes('/AppTranslocation/')
}

/** Version eines App-Pakets aus seiner Info.plist — oder `null`. */
function leseMacVersion(paket) {
  try {
    const plist = fs.readFileSync(path.join(paket, 'Contents', 'Info.plist'), 'utf8')
    return /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)?.[1] ?? null
  } catch {
    return null
  }
}

/** Kennung eines App-Pakets aus seiner Info.plist — oder `null`. */
function leseMacKennung(paket) {
  try {
    const plist = fs.readFileSync(path.join(paket, 'Contents', 'Info.plist'), 'utf8')
    return /<key>CFBundleIdentifier<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)?.[1] ?? null
  } catch {
    return null
  }
}

/**
 * Was beim Start zu tun ist:
 *   `bleiben`     — das Programm liegt gut, oder es gibt keinen besseren Ort;
 *   `uebergeben`  — in „Programme" liegt schon dieselbe oder eine neuere Fassung;
 *   `einziehen`   — dieses Paket nach „Programme" legen und von dort starten.
 */
function einzugsplan(programmdatei, eigeneVersion, heim = os.homedir(), ordner = ['/Applications']) {
  const laufend = path.resolve(programmdatei, '..', '..', '..')
  if (!laufend.endsWith('.app') || !istUnterwegs(laufend)) return { art: 'bleiben' }

  const name = path.basename(laufend)
  const eigener = path.join(heim, 'Applications')
  for (const o of [...ordner, eigener]) {
    try {
      if (o === eigener) fs.mkdirSync(eigener, { recursive: true })
      fs.accessSync(o, fs.constants.W_OK)
    } catch {
      continue
    }
    const ziel = path.join(o, name)
    if (!fs.existsSync(ziel)) return { art: 'einziehen', laufend, ziel }
    const dort = leseMacVersion(ziel)
    // Dort liegt schon dieselbe oder eine neuere Fassung: nichts kopieren, nur dorthin wechseln.
    if (dort && !istNeuer(eigeneVersion, dort)) return { art: 'uebergeben', laufend, ziel }
    try {
      fs.accessSync(ziel, fs.constants.W_OK)
      return { art: 'einziehen', laufend, ziel }
    } catch {
      continue
    }
  }
  return { art: 'bleiben' }
}

/** Legt das laufende Paket an den Zielort. Erst daneben kopieren, dann tauschen — nie ein halbes Paket. */
function zieheEin(laufend, ziel) {
  const neu = `${ziel}.neu`
  const ablage = `${ziel}.alt`
  fs.rmSync(neu, { recursive: true, force: true })
  fs.rmSync(ablage, { recursive: true, force: true })
  if (spawnSync('/usr/bin/ditto', [laufend, neu], { stdio: 'ignore' }).status !== 0) {
    fs.rmSync(neu, { recursive: true, force: true })
    return false
  }
  try {
    if (fs.existsSync(ziel)) fs.renameSync(ziel, ablage)
    fs.renameSync(neu, ziel)
  } catch {
    // Zurück zum alten Stand, wenn das Einsetzen scheitert.
    if (!fs.existsSync(ziel) && fs.existsSync(ablage)) fs.renameSync(ablage, ziel)
    fs.rmSync(neu, { recursive: true, force: true })
    return false
  }
  fs.rmSync(ablage, { recursive: true, force: true })
  spawnSync('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', ziel], { stdio: 'ignore' })
  return true
}

/**
 * Liegen gebliebene Kopien des Programms, die sich wegräumen lassen: gleicher
 * Name UND gleiche Kennung, in den Ordnern, in denen ein geladenes Programm
 * üblicherweise landet. Von einem Abbild lässt sich nichts löschen.
 */
function findeStreukopien(name, kennung, heim = os.homedir()) {
  const kopien = []
  for (const ordner of ['Downloads', 'Desktop', 'Documents']) {
    const kandidat = path.join(heim, ordner, name)
    if (fs.existsSync(kandidat) && leseMacKennung(kandidat) === kennung) kopien.push(kandidat)
  }
  return kopien
}

/** Öffnet ein App-Paket losgelöst — mit `--umgezogen`, wenn es eben eingezogen ist. */
function oeffneMacPaket(paket, merkmal) {
  const lauf = spawn('/usr/bin/open', ['-n', paket, ...(merkmal ? ['--args', merkmal] : [])], { detached: true, stdio: 'ignore' })
  lauf.on('error', () => {})
  lauf.unref()
}

module.exports = {
  ebmIstNeuer,
  einzugsplan,
  findeStreukopien,
  istUnterwegs,
  leseMacKennung,
  leseMacVersion,
  oeffneMacPaket,
  zieheEin,
  MAC_TAUSCHSKRIPT,
  arbeitsordner,
  entpackeMac,
  istNeuer,
  ladeDatei,
  leseAngebot,
  macPaket,
  schreibeMacTauschskript,
  starteMacTausch,
  starteWindowsEinrichtung,
}
