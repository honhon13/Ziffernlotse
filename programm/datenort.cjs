'use strict'

/**
 * Wo die Daten einer Praxis liegen — ein eigener Ordner je Kundenkonto.
 *
 * Mehrere Praxen können sich einen Rechner (und ein Benutzerkonto des
 * Betriebssystems) teilen. Jede sieht nach der Anmeldung nur ihre eigenen
 * Daten: Einstellungen mit Ärzten und LANR, Zifferneingabe, CON-Versionen mit
 * Erledigt-Haken, Lizenz und Anmeldung.
 *
 * ── Ablage im Datenordner des Programms ─────────────────────────────────────
 *   konten.json              welche Konten dieser Rechner kennt und welches aktiv ist
 *   konten/<ordner>/…        die Daten eines Kontos (Dateien wie unten in KONTODATEN);
 *                            was Patientenbezug hat, liegt dort verschlüsselt (`tresor.cjs`)
 *   ki-modell/, aktualisierung.json
 *                            gehören keiner Praxis und bleiben gemeinsam (das
 *                            Sprachmodell ist 3 GB groß und kommt nur einmal)
 * Der Ordnername ist zufällig — er verrät weder Praxis noch E-Mail-Adresse.
 *
 * ── Bestand von früher ──────────────────────────────────────────────────────
 * Bis zu diesem Release lag alles direkt im Datenordner. Diese Daten gehören
 * dem Konto, das zuletzt auf dem Rechner angemeldet war (E-Mail in der alten
 * `konto.json`); war dort keines vermerkt, dem ersten, das sich anmeldet. Sie
 * ziehen dann in dessen Ordner um. Meldet sich vorher ein anderes Konto an,
 * bleiben sie unberührt liegen — es sieht sie nicht.
 *
 * Ohne Dienst (ein Bau ohne Anmeldung, Proben im Entwicklungslauf) gibt es
 * keine Konten: Dann liegt alles wie bisher direkt im Datenordner.
 */

const { app } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

/** Was einer Praxis gehört — alles andere im Datenordner ist gemeinsam. */
const KONTODATEN = ['konto.json', 'lizenz.json', 'einstellungen.json', 'zifferneingabe.json', 'zifferneingabe.vorher.json', 'pakete', 'abrechnungen']
const ORDNERNAME = /^[0-9a-f]{16}$/
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const basis = () => app.getPath('userData')
const verzeichnisdatei = () => path.join(basis(), 'konten.json')
const kontenordner = () => path.join(basis(), 'konten')
const gleicheMail = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase()

let mitKonten = false
/** Das Verzeichnis, wie es zuletzt gelesen oder geschrieben wurde — `ordner()` wird oft gefragt. */
let gemerkt = null

function liesVerzeichnis() {
  if (gemerkt) return { aktiv: gemerkt.aktiv, konten: gemerkt.konten.map((k) => ({ ...k })) }
  gemerkt = liesVonPlatte()
  return liesVerzeichnis()
}

function liesVonPlatte() {
  try {
    const roh = JSON.parse(fs.readFileSync(verzeichnisdatei(), 'utf8'))
    const konten = (Array.isArray(roh?.konten) ? roh.konten : [])
      .filter((k) => k && ORDNERNAME.test(k.ordner) && typeof k.email === 'string' && MAIL.test(k.email) && k.email.length <= 200)
      .map((k) => ({ ordner: k.ordner, email: k.email, kunde: Number.isSafeInteger(k.kunde) && k.kunde > 0 ? k.kunde : null }))
    const aktiv = konten.some((k) => k.ordner === roh?.aktiv) ? roh.aktiv : null
    return { aktiv, konten }
  } catch {
    return { aktiv: null, konten: [] }
  }
}

function schreibeVerzeichnis(v) {
  fs.mkdirSync(basis(), { recursive: true })
  const neben = `${verzeichnisdatei()}.neu`
  fs.writeFileSync(neben, JSON.stringify(v), { mode: 0o600 })
  fs.renameSync(neben, verzeichnisdatei())
  gemerkt = { aktiv: v.aktiv, konten: v.konten.map((k) => ({ ...k })) }
}

/**
 * Der Ordner für die Daten der Praxis, die gerade dran ist. Ohne aktives Konto
 * (noch nie angemeldet, oder die Daten wurden gelöscht) der Datenordner selbst.
 */
function ordner() {
  if (!mitKonten) return basis()
  const aktiv = liesVerzeichnis().aktiv
  return aktiv ? path.join(kontenordner(), aktiv) : basis()
}

/** Der Dienst nennt E-Mail-Adresse und Kundennummer des aktiven Kontos: im Verzeichnis nachtragen (der Ordner bleibt). */
function merkeAktiv(email, kunde) {
  if (!mitKonten) return
  const v = liesVerzeichnis()
  const eintrag = v.konten.find((k) => k.ordner === v.aktiv)
  if (!eintrag) return
  const nr = Number.isSafeInteger(kunde) && kunde > 0 ? kunde : eintrag.kunde
  const adresse = typeof email === 'string' && MAIL.test(email) && email.length <= 200 ? email : eintrag.email
  if (nr === eintrag.kunde && adresse === eintrag.email) return
  // Eine Nummer oder Adresse, die schon einem anderen Ordner gehört, wird nicht übernommen.
  if (v.konten.some((k) => k !== eintrag && ((nr !== null && k.kunde === nr) || gleicheMail(k.email, adresse)))) return
  eintrag.kunde = nr
  eintrag.email = adresse
  try {
    schreibeVerzeichnis(v)
  } catch {
    /* Dann beim nächsten Abgleich. */
  }
}

/** Der Ordner eines Kontos, das dieser Rechner schon kennt — sonst `null`. Wechselt nichts. */
function ordnerVon(email) {
  if (!mitKonten) return null
  const eintrag = liesVerzeichnis().konten.find((k) => gleicheMail(k.email, email))
  return eintrag ? path.join(kontenordner(), eintrag.ordner) : null
}

/**
 * Die anderen Konten, die dieser Rechner schon kennt (ohne das gerade aktive) —
 * für die Auswahl auf der Willkommensmaske. Der Name ist der des Arztes aus der
 * `konto.json` des Kontos (kein Patientenbezug); fehlt er, bleibt die E-Mail-Adresse.
 */
function weitereKonten() {
  if (!mitKonten) return []
  const v = liesVerzeichnis()
  return v.konten
    .filter((k) => k.ordner !== v.aktiv)
    .slice(0, 12)
    .map((k) => {
      let name = null
      try {
        const n = JSON.parse(fs.readFileSync(path.join(kontenordner(), k.ordner, 'konto.json'), 'utf8'))?.arzt?.name
        if (typeof n === 'string' && n.trim()) name = n.trim().slice(0, 120)
      } catch {
        /* ohne Namen */
      }
      return { email: k.email, name }
    })
}

/** Ist gerade der Ordner eines Kontos dran (und nicht der Datenordner selbst)? */
const mitKonto = () => mitKonten && liesVerzeichnis().aktiv !== null

/** Wem der Bestand von früher gehört: die E-Mail in der alten `konto.json` (oder niemand Bestimmtes). */
function altbesitzer() {
  try {
    const roh = JSON.parse(fs.readFileSync(path.join(basis(), 'konto.json'), 'utf8'))
    return typeof roh?.email === 'string' && MAIL.test(roh.email) ? roh.email : null
  } catch {
    return null
  }
}

const altbestand = () => KONTODATEN.filter((name) => fs.existsSync(path.join(basis(), name)))

/** Zieht den Bestand von früher in den Ordner eines Kontos um — was dort schon liegt, wird nicht überschrieben. */
function ziehUm(ziel) {
  fs.mkdirSync(ziel, { recursive: true, mode: 0o700 })
  for (const name of altbestand()) {
    const nach = path.join(ziel, name)
    if (fs.existsSync(nach)) continue
    try {
      fs.renameSync(path.join(basis(), name), nach)
    } catch {
      /* Was sich nicht verschieben lässt, bleibt liegen — es geht nichts verloren. */
    }
  }
}

/**
 * Nach einer Anmeldung: Das Konto mit dieser E-Mail-Adresse (oder Kundennummer
 * vom Dienst) ist ab jetzt dran. Kennt der Rechner es noch nicht, bekommt es
 * einen eigenen Ordner. `gewechselt`: Vorher war ein anderes Konto dran (oder
 * fremde Daten lagen im Fenster) — der Aufrufer leert Zwischenspeicher und Fenster.
 */
function wechsle(email, kunde = null) {
  if (!mitKonten) return { gewechselt: false }
  const v = liesVerzeichnis()
  const vorher = v.aktiv
  const nr = Number.isSafeInteger(kunde) && kunde > 0 ? kunde : null
  // Die Kundennummer entscheidet; die E-Mail-Adresse nur, solange keine andere Nummer dagegen spricht.
  let eintrag = (nr !== null && v.konten.find((k) => k.kunde === nr)) || v.konten.find((k) => gleicheMail(k.email, email) && (k.kunde === null || nr === null || k.kunde === nr))
  if (!eintrag) {
    let name
    do name = crypto.randomBytes(8).toString('hex')
    while (v.konten.some((k) => k.ordner === name))
    eintrag = { ordner: name, email, kunde: nr }
    v.konten.push(eintrag)
  }
  eintrag.email = email
  if (nr !== null) eintrag.kunde = nr
  const ziel = path.join(kontenordner(), eintrag.ordner)
  fs.mkdirSync(ziel, { recursive: true, mode: 0o700 })
  const zielWarLeer = !KONTODATEN.some((name) => fs.existsSync(path.join(ziel, name)))
  // Der Bestand von früher gehört diesem Konto, wenn es zuletzt angemeldet war — oder keins vermerkt ist.
  const besitzer = altbesitzer()
  if (altbestand().length > 0 && (besitzer === null || gleicheMail(besitzer, email))) ziehUm(ziel)
  v.aktiv = eintrag.ordner
  schreibeVerzeichnis(v)
  // Die erste Anmeldung überhaupt: Was bisher direkt im Datenordner lag, ist jetzt genau der Inhalt
  // dieses Ordners — das Fenster zeigt schon das Richtige und muss nicht neu laden.
  const nahtlos = vorher === null && zielWarLeer && altbestand().length === 0
  return { gewechselt: vorher !== eintrag.ordner && !nahtlos }
}

/**
 * Beim Start: Ist der Rechner noch nach alter Art angemeldet (alles direkt im
 * Datenordner), zieht der Bestand gleich in den Ordner dieses Kontos.
 */
function richteDatenortEin({ konten }) {
  mitKonten = konten === true
  if (!mitKonten || liesVerzeichnis().aktiv) return
  try {
    const roh = JSON.parse(fs.readFileSync(path.join(basis(), 'konto.json'), 'utf8'))
    if (typeof roh?.email === 'string' && MAIL.test(roh.email) && typeof roh.ausweis === 'string' && roh.ausweis) wechsle(roh.email)
  } catch {
    /* Noch nie angemeldet — dann entscheidet die erste Anmeldung. */
  }
}

/** Einstellungen → Konto: Die Daten des aktiven Kontos verschwinden von diesem Rechner. */
function loescheAktiveDaten() {
  if (!mitKonten) return { ok: false }
  const v = liesVerzeichnis()
  if (!v.aktiv) return { ok: false }
  try {
    fs.rmSync(path.join(kontenordner(), v.aktiv), { recursive: true, force: true })
    schreibeVerzeichnis({ aktiv: null, konten: v.konten.filter((k) => k.ordner !== v.aktiv) })
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

module.exports = { ordner, ordnerVon, weitereKonten, mitKonto, merkeAktiv, basis, wechsle, richteDatenortEin, loescheAktiveDaten, KONTODATEN }
