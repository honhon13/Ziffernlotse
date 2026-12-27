'use strict'

/**
 * Der KI-Lotse: ein kleines Sprachmodell, das auf DIESEM Rechner läuft.
 *
 * ── Was er tut ──────────────────────────────────────────────────────────────
 * Er erklärt die Vorschläge der Regelprüfung in einfachen Worten und
 * beantwortet Rückfragen zum EBM. Welche Ziffern fehlen, erlaubt sind oder in
 * Frage kommen, rechnet weiter die Regelprüfung aus (`kern/`). Das Fenster
 * baut die Anfrage samt EBM-Auszügen (`kern/ziffernvorschlag/lotse.ts`); hier
 * läuft nur das Modell darüber.
 *
 * ── Kein Text verlässt den Rechner ──────────────────────────────────────────
 * Das Modell rechnet über llama.cpp (`node-llama-cpp`) in einem eigenen Prozess (`ki-motor.cjs`), ohne
 * Netz. Die Anfrage geht über die Brücke (`preload.cjs`) vom Fenster hierher
 * und nirgends sonst hin.
 *
 * ── Das Modell ──────────────────────────────────────────────────────────────
 * Gemma 4 E2B von Google (Apache 2.0) in der Fassung Q4_K_M, rund 3,1 GB. Es
 * steckt nicht in der Installationsdatei — die bliebe sonst nicht handlich.
 * Auf Knopfdruck lädt das Programm es EINMAL vom eigenen Server des Anbieters
 * (Hetzner, EU: `<dienst>/modelle/<datei>`, ausgeliefert von Caddy, dorthin
 * geholt mit `deploy/modell-holen.sh`) — nicht von Hugging Face in den USA.
 * Fest eingetragen sind Größe und Prüfsumme: Eine Datei, die nicht Byte für
 * Byte stimmt, wird nicht benutzt. Ein abgebrochener Download macht beim
 * nächsten Mal dort weiter, wo er stand. Die Sitzung des Downloads kennt nur
 * die Adresse des eigenen Servers und sendet nichts außer der Anfrage nach der
 * Datei.
 *
 * ── Arbeitsspeicher ─────────────────────────────────────────────────────────
 * Geladen wird das Modell erst bei der ersten Frage (das dauert ein paar
 * Sekunden) und nach zehn Minuten ohne Frage wieder entladen.
 */

const { app, BrowserWindow, session } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const MODELL = Object.freeze({
  name: 'Gemma 4 E2B',
  herkunft: 'Google, Lizenz Apache 2.0',
  datei: 'gemma-4-E2B-it-Q4_K_M.gguf',
  // Herkunft der Datei auf dem Server: huggingface.co/unsloth/gemma-4-E2B-it-GGUF, Commit
  // 0314792d7f1f7e229411f620751375812bb9faf2 (deploy/modell-holen.sh holt sie von dort).
  bytes: 3_106_738_272,
  sha256: '740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8',
})

// Nur im Entwicklungslauf: eine kleine Datei vom Nachbau der Probe statt des echten Modells,
// und ein Modell, das feste Sätze schreibt (`probe-ki.cjs`).
const PROBE_MODELL = (() => {
  if (app.isPackaged || !process.env.ZL_PROBE_KI_MODELL) return null
  try {
    const m = JSON.parse(process.env.ZL_PROBE_KI_MODELL)
    return { ...MODELL, ...m }
  } catch {
    return null
  }
})()
const ATTRAPPE = !app.isPackaged && process.env.ZL_PROBE_KI === 'attrappe'
const modell = () => PROBE_MODELL ?? MODELL

/** Der eigene Server (wie für Updates und Kundenkonto); ohne ihn gibt es keinen Download. Setzt `richteKiEin`. */
let dienst = null
const modelladresse = () => (dienst ? `${dienst.replace(/\/+$/, '')}/modelle/${encodeURIComponent(modell().datei)}` : null)

const MAX_SYSTEM = 16_000
const MAX_NACHRICHTEN = 12
const MAX_FRAGE = 4_000
const MAX_ANTWORT = 8_000
const LEERLAUF_MS = 10 * 60 * 1000

const ordner = () => path.join(app.getPath('userData'), 'ki-modell')
const modellpfad = () => path.join(ordner(), modell().datei)
const teilpfad = () => `${modellpfad()}.teil`

// ── Stand ────────────────────────────────────────────────────────────────────

const zustand = {
  /** 'fehlt' | 'laedt' | 'bereit' | 'fehler' */
  art: 'fehlt',
  geladen: 0,
  meldung: null,
}

function stand() {
  const m = modell()
  return {
    zustand: zustand.art,
    geladen: zustand.geladen,
    gesamt: m.bytes,
    prozent: m.bytes > 0 ? Math.min(100, Math.floor((zustand.geladen / m.bytes) * 100)) : 0,
    modell: m.name,
    herkunft: m.herkunft,
    meldung: zustand.meldung,
    aktiv: motorGeladen,
  }
}

function meldeStand() {
  const s = stand()
  for (const fenster of BrowserWindow.getAllWindows()) if (!fenster.isDestroyed()) fenster.webContents.send('ki:stand', s)
}

/** Liegt das Modell schon da? Die Prüfsumme ist beim Download geprüft worden; hier zählt die Größe. */
function pruefeVorhanden() {
  if (zustand.art === 'laedt') return
  try {
    const groesse = fs.statSync(modellpfad()).size
    if (groesse === modell().bytes) {
      zustand.art = 'bereit'
      zustand.geladen = groesse
      zustand.meldung = null
      return
    }
  } catch {
    /* Noch nicht geladen. */
  }
  if (zustand.art === 'bereit') zustand.art = 'fehlt'
  try {
    zustand.geladen = fs.statSync(teilpfad()).size
  } catch {
    zustand.geladen = 0
  }
}

// ── Download ─────────────────────────────────────────────────────────────────

/** Wohin die Sitzung des Downloads darf: nur der Ordner /modelle/ des eigenen Servers (im Entwicklungslauf auch über http, für den Nachbau). */
function zielErlaubt(adresse, basis = dienst) {
  try {
    if (!basis) return false
    const ziel = new URL(adresse)
    const eigen = new URL(basis)
    if (ziel.origin !== eigen.origin || !ziel.pathname.startsWith('/modelle/')) return false
    return ziel.protocol === 'https:' || (!app.isPackaged && ziel.protocol === 'http:')
  } catch {
    return false
  }
}

let ladesitzung = null
function downloadsitzung() {
  if (!ladesitzung) {
    ladesitzung = session.fromPartition('ki-modell', { cache: false })
    ladesitzung.webRequest.onBeforeRequest((anfrage, weiter) => weiter({ cancel: !zielErlaubt(anfrage.url) }))
  }
  return ladesitzung
}

/** Freier Platz im Datenordner in Bytes — `null`, wenn das System es nicht sagt. */
function freierPlatz() {
  try {
    const s = fs.statfsSync(app.getPath('userData'))
    return Number(s.bavail) * Number(s.bsize)
  } catch {
    return null
  }
}

/** Die Prüfsumme über den schon geladenen Teil — damit ein fortgesetzter Download am Ende die ganze Datei prüft. */
function hasheVorhandenes(datei, hash) {
  return new Promise((fertig, scheitere) => {
    const strom = fs.createReadStream(datei)
    strom.on('data', (stueck) => hash.update(stueck))
    strom.on('end', fertig)
    strom.on('error', scheitere)
  })
}

let download = null

async function lade() {
  if (download || zustand.art === 'bereit') return { ok: true }
  const m = modell()
  const abbruch = new AbortController()
  download = abbruch
  zustand.art = 'laedt'
  zustand.meldung = null
  meldeStand()
  let griff = null
  try {
    fs.mkdirSync(ordner(), { recursive: true })
    let schon = 0
    try {
      schon = fs.statSync(teilpfad()).size
    } catch {
      schon = 0
    }
    if (schon > m.bytes) {
      fs.rmSync(teilpfad(), { force: true })
      schon = 0
    }
    const frei = freierPlatz()
    if (frei !== null && frei < m.bytes - schon + 300 * 1024 * 1024) {
      throw new Error(`Zu wenig Speicherplatz: Für das Sprachmodell werden rund ${Math.ceil((m.bytes - schon) / 1e9 + 0.3)} GB frei gebraucht.`)
    }

    // Schon ganz da (nach einem Abbruch kurz vor dem Umbenennen): nur noch prüfen.
    if (schon === m.bytes) {
      const hash = crypto.createHash('sha256')
      await hasheVorhandenes(teilpfad(), hash)
      if (hash.digest('hex') === m.sha256) {
        fs.renameSync(teilpfad(), modellpfad())
        zustand.art = 'bereit'
        zustand.geladen = m.bytes
        return { ok: true }
      }
      fs.rmSync(teilpfad(), { force: true })
      schon = 0
    }

    const adresse = modelladresse()
    if (!adresse) throw new Error('Dieses Programm ist mit keinem Server verbunden — das Sprachmodell lässt sich nicht laden.')
    const antwort = await downloadsitzung().fetch(adresse, {
      headers: schon > 0 ? { Range: `bytes=${schon}-` } : {},
      credentials: 'omit',
      cache: 'no-store',
      signal: abbruch.signal,
    })
    if (antwort.status === 200 && schon > 0) schon = 0 // Der Server setzt nicht fort: von vorn.
    else if (antwort.status === 404) throw new Error('Das Sprachmodell liegt auf dem Server noch nicht bereit. Bitte später noch einmal versuchen.')
    else if (!antwort.ok) throw new Error(`Der Download antwortet mit ${antwort.status}. Bitte später noch einmal versuchen.`)
    if (!antwort.body) throw new Error('Der Download liefert keine Daten.')

    const hash = crypto.createHash('sha256')
    if (schon > 0) await hasheVorhandenes(teilpfad(), hash)
    griff = fs.openSync(teilpfad(), schon > 0 ? 'a' : 'w')
    zustand.geladen = schon
    let zuletzt = 0
    const leser = antwort.body.getReader()
    for (;;) {
      const { done, value } = await leser.read()
      if (done) break
      hash.update(value)
      fs.writeSync(griff, value)
      zustand.geladen += value.byteLength
      if (zustand.geladen > m.bytes) throw new Error('Die Datei ist größer als erwartet — sie wird nicht benutzt.')
      if (Date.now() - zuletzt > 400) {
        zuletzt = Date.now()
        meldeStand()
      }
    }
    fs.closeSync(griff)
    griff = null
    if (zustand.geladen !== m.bytes) throw new Error('Der Download ist unvollständig. Bitte noch einmal starten — er setzt dort fort, wo er stand.')
    if (hash.digest('hex') !== m.sha256) {
      fs.rmSync(teilpfad(), { force: true })
      zustand.geladen = 0
      throw new Error('Die geladene Datei stimmt nicht mit der Prüfsumme überein und wurde verworfen. Bitte noch einmal laden.')
    }
    fs.renameSync(teilpfad(), modellpfad())
    zustand.art = 'bereit'
    zustand.meldung = null
    return { ok: true }
  } catch (fehler) {
    if (griff !== null) {
      try {
        fs.closeSync(griff)
      } catch {
        /* schon zu */
      }
    }
    if (abbruch.signal.aborted) {
      zustand.art = 'fehlt'
      zustand.meldung = null
      return { ok: false, meldung: 'Abgebrochen.' }
    }
    zustand.art = 'fehler'
    zustand.meldung = fehler instanceof Error && fehler.message ? fehler.message.slice(0, 300) : 'Der Download ist gescheitert.'
    if (/fetch|net::|network|ENOTFOUND|ECONN/i.test(zustand.meldung)) zustand.meldung = 'Der Server ist nicht erreichbar. Besteht eine Internetverbindung? Der Download setzt beim nächsten Versuch fort.'
    return { ok: false, meldung: zustand.meldung }
  } finally {
    download = null
    meldeStand()
  }
}

async function entferne() {
  download?.abort()
  await entladeMotor()
  fs.rmSync(ordner(), { recursive: true, force: true })
  zustand.art = 'fehlt'
  zustand.geladen = 0
  zustand.meldung = null
  meldeStand()
  return { ok: true }
}

// ── Das Modell ───────────────────────────────────────────────────────────────
//
// Das Modell rechnet in einem eigenen Prozess (`ki-motor.cjs`): Im Hauptprozess von Electron stürzte beim
// Laden das ganze Programm ab (Chromiums Speicherverwaltung gibt llama.cpp den großen Block nicht und bricht hart
// ab). Stürzt der Motor ab, meldet der KI-Lotse das — das Programm läuft weiter. Entladen heißt: den Prozess
// beenden; so ist der Arbeitsspeicher sicher wieder frei.

/** Der laufende Motor: `{ prozess, sende, beende }` — oder null. */
let motor = null
/** Ob der Motor das Modell schon im Speicher hat (für die Anzeige). */
let motorGeladen = false
let leerlauf = null
/** Laufende Fragen beim Motor: id → { sende, fertig } */
const beimMotor = new Map()

/**
 * Nur im Entwicklungslauf: `ZL_KI_NODE=<Pfad zu node>` rechnet das Modell in reinem Node statt im
 * `utilityProcess` — unter Linux stürzt auch der (gleiche Speicherverwaltung wie das Programm), die Probe mit
 * echtem Modell braucht das dort (`probe-ki.cjs`, ZL_PROBE_KI=echt).
 */
const NODE_FUER_MOTOR = !app.isPackaged && process.env.ZL_KI_NODE ? process.env.ZL_KI_NODE : null

function starteMotor() {
  const skript = path.join(__dirname, 'ki-motor.cjs')
  let prozess
  let sende
  if (NODE_FUER_MOTOR) {
    prozess = require('node:child_process').fork(skript, [], { execPath: NODE_FUER_MOTOR, cwd: __dirname, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] })
    sende = (n) => prozess.connected && prozess.send(n)
    prozess.on('message', (n) => vomMotor(n))
  } else {
    const { utilityProcess } = require('electron')
    prozess = utilityProcess.fork(skript, [], { serviceName: 'Ziffernlotse KI-Lotse', stdio: 'inherit' })
    sende = (n) => prozess.postMessage(n)
    prozess.on('message', (n) => vomMotor(n))
  }
  const eigen = { prozess, sende, beende: () => prozess.kill() }
  prozess.on('exit', (code) => {
    if (motor !== eigen) return
    motor = null
    motorGeladen = false
    const offen = [...beimMotor.values()]
    beimMotor.clear()
    for (const f of offen)
      f.fertig({
        ok: false,
        absturz: true,
        meldung: `Das Sprachmodell ist auf diesem Rechner abgebrochen (Code ${code ?? '–'}). Meist reicht der freie Arbeitsspeicher nicht (es braucht rund 4 GB): andere Programme schließen und noch einmal fragen. Ziffernlotse selbst läuft weiter.`,
      })
    meldeStand()
  })
  return eigen
}

function vomMotor(n) {
  if (!n || typeof n !== 'object') return
  if (n.art === 'geladen') {
    if (!motorGeladen) {
      motorGeladen = true
      meldeStand()
    }
    return
  }
  const f = beimMotor.get(n.id)
  if (!f) return
  if (n.ausgabe) f.sende(n.ausgabe)
  else if (n.art === 'fertig') f.fertig({ ok: true, vollstaendig: n.vollstaendig !== false })
  else if (n.art === 'fehler') f.fertig({ ok: false, meldung: String(n.meldung ?? '') })
}

async function entladeMotor() {
  clearTimeout(leerlauf)
  const m = motor
  motor = null
  motorGeladen = false
  if (!m) return
  try {
    m.beende()
  } catch {
    /* Schon beendet. */
  }
  meldeStand()
}

function merkeLeerlauf() {
  clearTimeout(leerlauf)
  leerlauf = setTimeout(() => {
    if (beimMotor.size === 0) void entladeMotor()
  }, LEERLAUF_MS)
  leerlauf.unref?.()
}

/** Nimmt eine Anfrage nur in der bekannten Form an. */
function pruefeAnfrage(roh) {
  const { system, nachrichten } = roh ?? {}
  if (typeof system !== 'string' || system.trim() === '' || system.length > MAX_SYSTEM) return null
  if (!Array.isArray(nachrichten) || nachrichten.length === 0 || nachrichten.length > MAX_NACHRICHTEN) return null
  const geprueft = []
  for (const n of nachrichten) {
    const { rolle, text } = n ?? {}
    if ((rolle !== 'nutzer' && rolle !== 'assistent') || typeof text !== 'string' || text.trim() === '') return null
    if (text.length > (rolle === 'nutzer' ? MAX_FRAGE : MAX_ANTWORT)) return null
    geprueft.push({ rolle, text })
  }
  if (geprueft.at(-1).rolle !== 'nutzer') return null
  return { system, nachrichten: geprueft }
}

const warte = (ms) => new Promise((fertig) => setTimeout(fertig, ms))

/** Nur im Entwicklungslauf: feste Sätze statt eines Modells — die Probe prüft damit Brücke und Oberfläche. */
async function attrappe(anfrage, sende, signal) {
  // „Probe: erfinde“ — die Attrappe nennt eine Ziffer, die es nicht gibt: Der Lotse darf die Antwort nicht zeigen.
  const erfunden = /Probe: erfinde/.test(anfrage.nachrichten.at(-1).text)
  const ziffer = erfunden
    ? '03999'
    : /\b(\d{5})\b/.exec(anfrage.nachrichten.at(-1).text)?.[1] ?? /\*\*(\d{5}[A-Z]?)\*\*/.exec(anfrage.system)?.[1] ?? '—'
  const teile = ['Die **', ziffer, '** kommt in Frage, weil die Regelprüfung ihre Bedingungen ', 'bei diesem Patienten erfüllt sieht.\n\n', '- Ansetzen nur, wenn die Leistung heute erbracht und dokumentiert ist\n\n', `Quelle: Beispielantwort ohne Sprachmodell (${anfrage.nachrichten.length} Nachrichten)`]
  for (const t of teile) {
    if (signal.aborted) return
    await warte(60)
    sende({ art: 'text', text: t })
  }
}

async function beantworte(anfrage, sende, signal) {
  if (ATTRAPPE) return attrappe(anfrage, sende, signal)
  if (!motorGeladen) sende({ art: 'status', text: 'Das Sprachmodell startet …' })
  clearTimeout(leerlauf)
  if (!motor) motor = starteMotor()
  const m = motor
  const id = Math.random().toString(36).slice(2)
  try {
    const ergebnis = await new Promise((fertig) => {
      beimMotor.set(id, { sende, fertig })
      m.sende({ art: 'frage', id, modellpfad: modellpfad(), anfrage })
      signal.addEventListener('abort', () => m.sende({ art: 'abbruch', id }), { once: true })
    })
    if (!ergebnis.ok) throw Object.assign(new Error(ergebnis.meldung), { absturz: ergebnis.absturz === true })
  } finally {
    beimMotor.delete(id)
    merkeLeerlauf()
  }
}

/** Was das Fenster über die Brücke erreicht: Stand, Laden, Entfernen, Fragen. */
function richteKiEin({ ipcMain, nur, dienst: basis }) {
  dienst = typeof basis === 'string' && basis ? basis : null
  pruefeVorhanden()
  ipcMain.handle(
    'ki:stand',
    nur(() => {
      pruefeVorhanden()
      return stand()
    })
  )
  ipcMain.handle('ki:laden', nur(() => lade()))
  ipcMain.handle(
    'ki:ladenAbbrechen',
    nur(() => {
      download?.abort()
      return { ok: true }
    })
  )
  ipcMain.handle('ki:entfernen', nur(() => entferne()))

  const laufend = new Map()
  ipcMain.handle(
    'ki:abbruch',
    nur((_e, id) => {
      laufend.get(id)?.abort()
      return { ok: true }
    })
  )
  ipcMain.handle(
    'ki:frage',
    nur(async (ereignis, id, roh) => {
      const ziel = ereignis.sender
      const sende = (ausgabe) => {
        if (!ziel.isDestroyed()) ziel.send('ki:ausgabe', id, ausgabe)
      }
      const scheitere = (meldung) => {
        sende({ art: 'fehler', meldung })
        return { ok: false }
      }
      if (typeof id !== 'number' || laufend.size > 0) return scheitere('Es läuft schon eine Frage.')
      const anfrage = pruefeAnfrage(roh)
      if (!anfrage) return scheitere('Die Frage ist nicht lesbar oder zu lang.')
      pruefeVorhanden()
      if (zustand.art !== 'bereit' && !ATTRAPPE) return scheitere('Das Sprachmodell ist noch nicht geladen.')

      const abbruch = new AbortController()
      laufend.set(id, abbruch)
      const beginn = Date.now()
      try {
        await beantworte(anfrage, sende, abbruch.signal)
        sende({ art: 'ende', vollstaendig: !abbruch.signal.aborted, sekunden: Math.max(1, Math.round((Date.now() - beginn) / 1000)) })
        return { ok: true }
      } catch (fehler) {
        const text = fehler instanceof Error ? fehler.message : String(fehler)
        if (fehler?.absturz) return scheitere(text)
        if (/memory|alloc|VRAM|out of/i.test(text)) return scheitere('Für das Sprachmodell reicht der Arbeitsspeicher dieses Rechners nicht (es braucht rund 4 GB frei). Andere Programme schließen und noch einmal versuchen.')
        return scheitere(`Das Sprachmodell ließ sich nicht starten: ${text.slice(0, 200)}`)
      } finally {
        laufend.delete(id)
      }
    })
  )
  app.on('before-quit', () => {
    download?.abort()
    void entladeMotor()
  })
}

module.exports = { richteKiEin, MODELL, zielErlaubt, pruefeAnfrage }
