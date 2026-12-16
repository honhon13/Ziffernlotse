'use strict'

/**
 * Die Verschlüsselung der Praxisdaten auf der Platte — ein Schlüssel je Kundenkonto.
 *
 * ── Was verschlüsselt wird ──────────────────────────────────────────────────
 * Alles mit Patientenbezug im Datenordner des Kontos (`datenort.cjs`):
 *   pakete/dateien/*.dat   die hochgeladenen CON-Dateien
 *   pakete/bestand.json    Versionen und Erledigt-Haken
 *   zifferneingabe.json    (+ .vorher.json) die Zifferneingabe
 * Nicht verschlüsselt bleibt, was vor dem Entsperren gebraucht wird und keine
 * Patientendaten enthält: `konto.json`, `lizenz.json`, `einstellungen.json`.
 *
 * ── Wie ─────────────────────────────────────────────────────────────────────
 * Jedes Konto bekommt einen zufälligen Datenschlüssel (32 Byte, AES-256-GCM).
 * Er verlässt den Rechner nie und liegt nur verpackt in `tresor.json`:
 *   mitPasswort   verpackt mit einem Schlüssel aus dem Passwort (scrypt, eigenes
 *                 Salz) — so öffnet das Passwort auch ohne Internet
 *   mitHilfe      verpackt mit der Wiederherstellungshilfe, die der Dienst nach
 *                 geprüftem Passwort (oder Code aus der E-Mail) mitschickt — so
 *                 bleiben die Daten nach „Passwort vergessen“ und nach einem
 *                 neuen Startpasswort lesbar. Die Hilfe allein öffnet nichts:
 *                 Die Daten liegen nur hier.
 * Ohne Passwort und ohne Anmeldung beim Dienst ist der Ordner eines Kontos
 * nicht lesbar — auch nicht für eine andere Praxis am selben Rechner.
 *
 * Eingerichtet wird der Tresor bei der ersten Anmeldung, bei der der Dienst
 * eine Hilfe schickt (ohne sie gäbe es nach „Passwort vergessen“ kein Zurück).
 * Solange ein Konto keinen Tresor hat — älterer Dienst, Bau ohne Dienst —
 * liegen seine Daten wie bisher da. Was schon da ist, wird beim Einrichten und
 * bei jedem Öffnen nachträglich verschlüsselt (`verschluessleDatei`).
 *
 * Der geöffnete Schlüssel steht nur im Arbeitsspeicher, bis das Programm
 * schließt oder ein anderes Konto drankommt. Jedes Öffnen des Programms
 * beginnt verschlossen: Bis das Passwort stimmt, gibt es nichts zu lesen und
 * nichts zu schreiben.
 */

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const datenort = require('./datenort.cjs')

const MARKE = Buffer.from('ZT1')
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const HILFE = /^[A-Za-z0-9_-]{43}$/

const tresordatei = (ordner = datenort.ordner()) => path.join(ordner, 'tresor.json')

/** Der geöffnete Datenschlüssel und der Ordner, zu dem er gehört. */
let offen = null

function liesTresor(ordner) {
  try {
    const t = JSON.parse(fs.readFileSync(tresordatei(ordner), 'utf8'))
    return t && t.v === 1 && typeof t.salz === 'string' ? t : null
  } catch {
    return null
  }
}

function packe(schluessel, klartext) {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', schluessel, iv)
  const daten = Buffer.concat([c.update(klartext), c.final()])
  return { iv, marke: c.getAuthTag(), daten }
}
function oeffnePaket(schluessel, iv, marke, daten) {
  const d = crypto.createDecipheriv('aes-256-gcm', schluessel, iv)
  d.setAuthTag(marke)
  return Buffer.concat([d.update(daten), d.final()])
}

const b64 = (p) => ({ iv: p.iv.toString('base64url'), marke: p.marke.toString('base64url'), daten: p.daten.toString('base64url') })
function ausB64(schluessel, p) {
  try {
    if (!p || typeof p.iv !== 'string' || typeof p.marke !== 'string' || typeof p.daten !== 'string') return null
    const klar = oeffnePaket(schluessel, Buffer.from(p.iv, 'base64url'), Buffer.from(p.marke, 'base64url'), Buffer.from(p.daten, 'base64url'))
    return klar.length === 32 ? klar : null
  } catch {
    return null
  }
}

const ausPasswort = (passwort, salz) => crypto.scryptSync(passwort, salz, 32, SCRYPT)
// Die Hilfe ist schon ein Zufallswert — ein Hash mit festem Zweck genügt als Schlüssel.
const ausHilfe = (hilfe) => crypto.createHash('sha256').update('ziffernlotse-tresor-hilfe:').update(hilfe).digest()

function schreibeTresor(ordner, t) {
  fs.mkdirSync(ordner, { recursive: true, mode: 0o700 })
  const neben = `${tresordatei(ordner)}.neu`
  fs.writeFileSync(neben, JSON.stringify(t), { mode: 0o600 })
  fs.renameSync(neben, tresordatei(ordner))
}

/** Hat das aktive Konto einen Tresor? */
const eingerichtet = () => fs.existsSync(tresordatei())
/** Ein Tresor ist da, aber (noch) nicht geöffnet: nichts lesen, nichts schreiben. */
const verschlossen = () => eingerichtet() && !(offen && offen.ordner === datenort.ordner())
const schluessel = () => (offen && offen.ordner === datenort.ordner() && eingerichtet() ? offen.schluessel : null)

/**
 * Nach geprüftem Passwort: den Tresor des aktiven Kontos öffnen — oder, wenn es noch keinen gibt und der
 * Dienst eine Hilfe geschickt hat, einrichten.
 *
 * @param {object} o
 * @param {string} o.passwort   das Passwort, das ab jetzt gilt
 * @param {string[]} [o.auch]   weitere Passwörter, die es bis eben gewesen sein können (das Startpasswort beim Ändern)
 * @param {string} [o.hilfe]    die Wiederherstellungshilfe vom Dienst (fehlt ohne Internet)
 * @returns {{ok: boolean, aufgeschlossen?: boolean}}  `aufgeschlossen`: Vorher war der Tresor verschlossen —
 *   das Fenster hat noch nichts von den Daten gesehen und lädt neu.
 */
function oeffne({ passwort, auch = [], hilfe }) {
  const ordner = datenort.ordner()
  const mitHilfe = typeof hilfe === 'string' && HILFE.test(hilfe) ? hilfe : null
  const t = liesTresor(ordner)
  if (!t) {
    if (fs.existsSync(tresordatei(ordner))) return { ok: false }
    // Ohne Hilfe kein Tresor: Sonst wären die Daten nach „Passwort vergessen“ verloren.
    if (!mitHilfe || !datenort.mitKonto()) return { ok: true, aufgeschlossen: false }
    const neu = crypto.randomBytes(32)
    const salz = crypto.randomBytes(16)
    schreibeTresor(ordner, { v: 1, salz: salz.toString('base64url'), mitPasswort: b64(packe(ausPasswort(passwort, salz), neu)), mitHilfe: b64(packe(ausHilfe(mitHilfe), neu)) })
    offen = { ordner, schluessel: neu }
    return { ok: true, aufgeschlossen: false }
  }
  const war = verschlossen()
  const salz = Buffer.from(t.salz, 'base64url')
  let gefunden = null
  let passwortPasst = false
  for (const p of [passwort, ...auch]) {
    gefunden = ausB64(ausPasswort(p, salz), t.mitPasswort)
    if (gefunden) {
      passwortPasst = p === passwort
      break
    }
  }
  const hilfePasst = mitHilfe ? ausB64(ausHilfe(mitHilfe), t.mitHilfe) : null
  gefunden = gefunden ?? hilfePasst
  if (!gefunden) return { ok: false }
  // Neues Passwort (vergessen, neues Startpasswort, eigenes festgelegt) oder neue Hilfe: frisch verpacken.
  if (!passwortPasst || (mitHilfe && !hilfePasst)) {
    try {
      schreibeTresor(ordner, { ...t, mitPasswort: b64(packe(ausPasswort(passwort, salz), gefunden)), ...(mitHilfe ? { mitHilfe: b64(packe(ausHilfe(mitHilfe), gefunden)) } : {}) })
    } catch {
      /* Dann beim nächsten Öffnen — der Schlüssel ist ja da. */
    }
  }
  offen = { ordner, schluessel: gefunden }
  return { ok: true, aufgeschlossen: war }
}

/** Ein anderes Konto ist dran oder die Daten sind gelöscht: Der Schlüssel verschwindet aus dem Arbeitsspeicher. */
function schliesse() {
  offen?.schluessel.fill(0)
  offen = null
}

/** Für die Platte: mit Tresor verschlüsselt, ohne Tresor unverändert. Verschlossen: Ausnahme. */
function verpacke(puffer) {
  if (!eingerichtet()) return puffer
  const s = schluessel()
  if (!s) throw new Error('verschlossen')
  const p = packe(s, puffer)
  return Buffer.concat([MARKE, p.iv, p.marke, p.daten])
}

const istVerpackt = (roh) => roh.length >= MARKE.length + 28 && roh.subarray(0, MARKE.length).equals(MARKE)

/** Von der Platte: Was verschlüsselt ist, wird geöffnet (verschlossen: Ausnahme); alles andere kommt, wie es ist. */
function entpacke(roh) {
  if (!istVerpackt(roh)) return roh
  const s = schluessel()
  if (!s) throw new Error('verschlossen')
  return oeffnePaket(s, roh.subarray(3, 15), roh.subarray(15, 31), roh.subarray(31))
}

/** Eine Datei lesen — `null`, wenn es sie nicht gibt, sie sich nicht öffnen lässt oder der Tresor verschlossen ist. */
function lies(datei) {
  if (verschlossen()) return null
  try {
    return entpacke(fs.readFileSync(datei))
  } catch {
    return null
  }
}

/** Eine Datei, die noch im Klartext daliegt, nachträglich verschlüsseln. `true`, wenn sie danach verschlüsselt ist. */
function verschluessleDatei(datei, klartextVon = (roh) => roh) {
  if (!schluessel()) return false
  try {
    const roh = fs.readFileSync(datei)
    if (istVerpackt(roh)) return true
    const klar = klartextVon(roh)
    if (!klar) return false
    fs.writeFileSync(`${datei}.neu`, verpacke(klar), { mode: 0o600 })
    fs.renameSync(`${datei}.neu`, datei)
    return true
  } catch {
    return false
  }
}

module.exports = { oeffne, schliesse, eingerichtet, verschlossen, verpacke, entpacke, istVerpackt, lies, verschluessleDatei }
