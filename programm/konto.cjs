'use strict'

/**
 * Das Kundenkonto im Hauptprozess: anmelden, gelegentlich im Hintergrund
 * prüfen, abmelden. Der Dienst dazu: `src/app/api/programm/konto/route.ts`.
 *
 * ── Was gespeichert wird ────────────────────────────────────────────────────
 *   konto.json im Datenordner des Programms
 *     email     die Adresse, mit der sich die Praxis angemeldet hat
 *     ausweis   ein Zufallswert vom Dienst, der diesen Rechner ausweist —
 *               NICHT das Passwort. Das Passwort bleibt nirgends liegen.
 *     geprueft  wann der Dienst zuletzt geantwortet hat (ISO-Zeit)
 *     hinweis   warum die Anmeldung endete (vom Dienst), bis zur nächsten
 * Den Lizenzschlüssel, den der Dienst schickt, verwahrt `lizenz.cjs` wie
 * einen eingetippten — geprüft wird er dort ohne Verbindung.
 *
 * ── Wann eine Verbindung nötig ist ──────────────────────────────────────────
 * Bei der Anmeldung und danach etwa alle 30 Tage im Hintergrund (öfter, wenn
 * die Lizenz bald endet — dann kommt so der Schlüssel der Verlängerung).
 * Ohne Netz läuft das Programm weiter wie bisher. Antwortet der Dienst, dass
 * der Zugang beendet ist (Kunde deaktiviert, Lizenz gesperrt, Konto gelöscht
 * oder Rechner abgemeldet), entfernt das Programm den Schlüssel und bittet
 * beim nächsten Bild um eine neue Anmeldung.
 *
 * Hinaus gehen nur: E-Mail, Passwort (nur bei der Anmeldung), KV-Bezirk,
 * System und Version des Programms — keine Patientendaten.
 */

const { app, session } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const PRUEF_TAGE = 30
const BALD_TAGE = 14
const MAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i
const AUSWEIS = /^[A-Za-z0-9_-]{20,100}$/

const datei = () => path.join(app.getPath('userData'), 'konto.json')

function lies() {
  try {
    const roh = JSON.parse(fs.readFileSync(datei(), 'utf8'))
    if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return {}
    return {
      email: typeof roh.email === 'string' && MAIL.test(roh.email) && roh.email.length <= 200 ? roh.email : null,
      ausweis: typeof roh.ausweis === 'string' && AUSWEIS.test(roh.ausweis) ? roh.ausweis : null,
      geprueft: typeof roh.geprueft === 'string' && !Number.isNaN(Date.parse(roh.geprueft)) ? roh.geprueft : null,
      hinweis: typeof roh.hinweis === 'string' ? roh.hinweis.slice(0, 300) : null,
    }
  } catch {
    return {}
  }
}

function schreibe(merk) {
  try {
    fs.mkdirSync(path.dirname(datei()), { recursive: true })
    const neben = `${datei()}.neu`
    fs.writeFileSync(neben, JSON.stringify(merk), { mode: 0o600 })
    fs.renameSync(neben, datei())
    return true
  } catch {
    return false
  }
}

/**
 * @param {object} o
 * @param {string|null} o.dienst   Adresse des Produktdienstes, `null` in einem Bau ohne Dienst
 * @param {() => string} o.bezirk  der eingestellte KV-Bezirk
 * @param {(schluessel: string) => {ok: boolean, neu?: boolean, regionen?: string[], meldung?: string}} o.uebernimm  den Schlüssel vom Dienst verwahren
 * @param {() => void} o.entferne  den Schlüssel entfernen
 * @param {() => {zustand: string, tage: number}} o.lizenz  der Stand der Lizenz
 * @param {(region: string) => void} o.setzeBezirk  den KV-Bezirk umstellen (wenn die Lizenz nur für einen anderen gilt)
 * @param {() => void} o.geaendert  alle Fenster neu zeichnen lassen
 */
function richteKontoEin({ dienst, bezirk, uebernimm, entferne, lizenz, setzeBezirk, geaendert }) {
  const ADRESSE = dienst ? `${dienst}/api/programm/konto` : null
  let sitzung = null
  const kontoSitzung = () => {
    if (!sitzung) {
      sitzung = session.fromPartition('konto', { cache: false })
      sitzung.webRequest.onBeforeRequest((anfrage, weiter) => weiter({ cancel: ADRESSE === null || anfrage.url !== ADRESSE }))
    }
    return sitzung
  }
  const geraet = () => `${process.platform === 'darwin' ? 'Mac' : process.platform === 'win32' ? 'Windows' : process.platform} · ${app.getVersion()}`

  /** Eine Frage an den Dienst. `null`, wenn er nicht erreichbar ist. */
  async function frage(koerper, ausweis = null) {
    if (!ADRESSE) return null
    try {
      const antwort = await kontoSitzung().fetch(ADRESSE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(ausweis ? { Authorization: `Bearer ${ausweis}` } : {}) },
        body: JSON.stringify({ ...koerper, region: bezirk(), geraet: geraet() }),
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      })
      const daten = await antwort.json().catch(() => ({}))
      return { status: antwort.status, daten: daten && typeof daten === 'object' ? daten : {} }
    } catch {
      return null
    }
  }

  const fehlertext = (a) => (typeof a.daten.fehler === 'string' ? a.daten.fehler.slice(0, 300) : `Der Dienst antwortet nicht wie erwartet (${a.status}).`)

  /** Was das Fenster sehen darf — ohne Ausweis. */
  function stand() {
    const m = lies()
    return { dienst: ADRESSE !== null, angemeldet: !!(m.email && m.ausweis), email: m.email ?? null, geprueft: m.geprueft ?? null, hinweis: m.hinweis ?? null }
  }

  /** Nach einer erfolgreichen Anmeldung: Schlüssel verwahren, Ausweis merken. */
  function nimmAn(daten, email) {
    if (typeof daten.schluessel !== 'string' || typeof daten.token !== 'string' || !AUSWEIS.test(daten.token)) return { ok: false, meldung: 'Der Dienst antwortet nicht wie erwartet.' }
    const ergebnis = uebernimm(daten.schluessel)
    if (!ergebnis.ok) return { ok: false, meldung: ergebnis.meldung ?? 'Der Lizenzschlüssel vom Dienst ließ sich nicht übernehmen.' }
    let bezirkGewechselt = null
    const regionen = ergebnis.regionen ?? []
    if (regionen.length > 0 && !regionen.includes(bezirk())) {
      bezirkGewechselt = regionen[0]
      setzeBezirk(regionen[0])
    }
    if (!schreibe({ email: typeof daten.email === 'string' && MAIL.test(daten.email) ? daten.email : email, ausweis: daten.token, geprueft: new Date().toISOString(), hinweis: null })) {
      return { ok: false, meldung: 'Die Anmeldung ließ sich nicht speichern. Ist der Datenordner des Programms schreibbar?' }
    }
    return { ok: true, bezirkGewechselt }
  }

  async function anmelden(eingabe) {
    const email = typeof eingabe?.email === 'string' ? eingabe.email.trim().slice(0, 200) : ''
    const passwort = typeof eingabe?.passwort === 'string' ? eingabe.passwort.slice(0, 200) : ''
    const neu = typeof eingabe?.neu === 'string' && eingabe.neu ? eingabe.neu.slice(0, 200) : undefined
    if (!MAIL.test(email)) return { ok: false, meldung: 'Bitte die E-Mail-Adresse angeben, die Sie vom Anbieter bekommen haben.' }
    if (!passwort) return { ok: false, meldung: 'Bitte das Passwort eingeben.' }
    if (!ADRESSE) return { ok: false, meldung: 'In dieser Fassung des Programms ist keine Anmeldung eingerichtet.' }
    const a = await frage({ aktion: 'anmelden', email, passwort, ...(neu ? { neu } : {}) })
    if (!a) return { ok: false, meldung: 'Der Dienst ist nicht erreichbar. Für die Anmeldung braucht es einmal eine Internetverbindung.' }
    if (a.status === 409 || (a.status === 422 && a.daten.mussAendern)) return { ok: false, mussAendern: true, meldung: a.status === 422 ? fehlertext(a) : null }
    if (a.status !== 200) return { ok: false, meldung: fehlertext(a) }
    return nimmAn(a.daten, email)
  }

  async function code(eingabe) {
    const email = typeof eingabe === 'string' ? eingabe.trim().slice(0, 200) : ''
    if (!MAIL.test(email)) return { ok: false, meldung: 'Bitte zuerst Ihre E-Mail-Adresse eintragen.' }
    const a = await frage({ aktion: 'code', email })
    if (!a) return { ok: false, meldung: 'Der Dienst ist nicht erreichbar. Besteht eine Internetverbindung?' }
    if (a.status !== 200) return { ok: false, meldung: fehlertext(a) }
    return { ok: true }
  }

  async function zuruecksetzen(eingabe) {
    const email = typeof eingabe?.email === 'string' ? eingabe.email.trim().slice(0, 200) : ''
    const c = typeof eingabe?.code === 'string' ? eingabe.code.slice(0, 20) : ''
    const neu = typeof eingabe?.neu === 'string' ? eingabe.neu.slice(0, 200) : ''
    if (!MAIL.test(email) || !c.trim() || !neu) return { ok: false, meldung: 'Bitte E-Mail-Adresse, Code und neues Passwort eintragen.' }
    const a = await frage({ aktion: 'zuruecksetzen', email, code: c, neu })
    if (!a) return { ok: false, meldung: 'Der Dienst ist nicht erreichbar. Besteht eine Internetverbindung?' }
    if (a.status !== 200) return { ok: false, meldung: fehlertext(a) }
    return nimmAn(a.daten, email)
  }

  /** Abmelden auf diesem Rechner: Ausweis beim Dienst ungültig machen (wenn erreichbar), Schlüssel entfernen. */
  async function abmelden() {
    const m = lies()
    if (m.ausweis) await frage({ aktion: 'abmelden' }, m.ausweis)
    entferne()
    schreibe({ email: m.email ?? null, ausweis: null, geprueft: null, hinweis: null })
    return { ok: true }
  }

  /** Ist eine Hintergrundprüfung fällig? */
  function faellig(jetzt = Date.now()) {
    const m = lies()
    if (!ADRESSE || !m.ausweis) return false
    if (!m.geprueft || jetzt - Date.parse(m.geprueft) >= PRUEF_TAGE * 86_400_000 || Date.parse(m.geprueft) > jetzt) return true
    const l = lizenz()
    // Läuft die Lizenz bald ab (oder ist sie es schon), täglich nach der Verlängerung fragen.
    return (l.zustand !== 'aktiv' || l.tage <= BALD_TAGE) && jetzt - Date.parse(m.geprueft) >= 86_400_000
  }

  let prueftGerade = false
  /** Die Hintergrundprüfung. `true`, wenn sich etwas geändert hat. */
  async function pruefe({ immer = false } = {}) {
    if (prueftGerade || (!immer && !faellig())) return false
    const m = lies()
    if (!m.ausweis) return false
    prueftGerade = true
    try {
      const a = await frage({ aktion: 'pruefen' }, m.ausweis)
      // Nicht erreichbar oder vorübergehend gestört: weiterarbeiten wie bisher, später noch einmal.
      if (!a || a.status === 429 || a.status >= 500) return false
      if (a.status === 401 || a.status === 403) {
        entferne()
        schreibe({ email: m.email ?? null, ausweis: null, geprueft: null, hinweis: fehlertext(a) })
        geaendert()
        return true
      }
      if (a.status !== 200 || typeof a.daten.schluessel !== 'string') return false
      const ergebnis = uebernimm(a.daten.schluessel)
      schreibe({ ...m, geprueft: new Date().toISOString(), hinweis: null })
      // Neuer Schlüssel (etwa nach einer Verlängerung): alle Fenster zeigen den neuen Stand.
      if (ergebnis.ok && ergebnis.neu) geaendert()
      return ergebnis.ok && ergebnis.neu === true
    } finally {
      prueftGerade = false
    }
  }

  return { stand, anmelden, code, zuruecksetzen, abmelden, pruefe, faellig }
}

module.exports = { richteKontoEin }
