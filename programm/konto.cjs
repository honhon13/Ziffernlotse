'use strict'

/**
 * Das Kundenkonto im Hauptprozess: anmelden, bei jedem Öffnen entsperren,
 * im Hintergrund abgleichen, abmelden. Der Dienst dazu:
 * `src/app/api/programm/konto/route.ts`.
 *
 * Lizenz und Schlüssel verwaltet allein der Anbieter im Admin-Bereich (Tarif,
 * Laufzeit, KV-Bezirk, Sperre). Die Praxis hat nur ihre Zugangsdaten; den
 * passenden Schlüssel holt sich das Programm selbst. Ein von Hand
 * eingetragener Schlüssel (der Weg bis Dezember 2026) gilt nicht mehr.
 *
 * ── Was gespeichert wird ────────────────────────────────────────────────────
 *   konto.json im Datenordner des Programms
 *     email     die Adresse, mit der sich die Praxis angemeldet hat
 *     ausweis   ein Zufallswert vom Dienst, der diesen Rechner ausweist
 *     kennung   ein scrypt-Hash des Passworts (mit Salz) — damit die
 *               Willkommensmaske auch ohne Internet entsperren kann. Das
 *               Passwort selbst bleibt nirgends liegen.
 *     geprueft  wann der Dienst zuletzt geantwortet hat (ISO-Zeit)
 *     hinweis   warum die Anmeldung endete (vom Dienst), bis zur nächsten
 * Ob die Maske gerade offen ist („entsperrt“), steht nur im Arbeitsspeicher:
 * Jedes Öffnen des Programms beginnt gesperrt.
 *
 * ── Wann eine Verbindung nötig ist ──────────────────────────────────────────
 * Bei der ersten Anmeldung auf einem Rechner. Danach fragt das Programm bei
 * jedem Entsperren und alle sechs Stunden beim Dienst nach (neuer Schlüssel,
 * wenn der Anbieter etwas umgestellt hat). Ohne Netz entsperrt der lokale
 * Hash, und die Lizenz gilt bis zu ihrem Datum. Antwortet der Dienst, dass
 * der Zugang beendet ist (Kunde deaktiviert, Lizenz gesperrt, Konto gelöscht
 * oder Rechner abgemeldet), entfernt das Programm Schlüssel und Hash.
 *
 * Hinaus gehen nur: E-Mail, Passwort (bei Anmeldung und Entsperren),
 * KV-Bezirk, System und Version des Programms — keine Patientendaten.
 */

const { app, session } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const MAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i
const AUSWEIS = /^[A-Za-z0-9_-]{20,100}$/
const KENNUNG = /^s1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

/** Der lokale Hash des Passworts (für das Entsperren ohne Internet). */
function kennungVon(passwort) {
  const salz = crypto.randomBytes(16)
  return `s1$${salz.toString('base64url')}$${crypto.scryptSync(passwort, salz, 32, SCRYPT).toString('base64url')}`
}

function passtZuKennung(passwort, kennung) {
  if (!kennung || !KENNUNG.test(kennung)) return false
  const [, salz, hash] = kennung.split('$')
  const soll = Buffer.from(hash, 'base64url')
  const ist = crypto.scryptSync(passwort, Buffer.from(salz, 'base64url'), soll.length, SCRYPT)
  return crypto.timingSafeEqual(soll, ist)
}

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
      kennung: typeof roh.kennung === 'string' && KENNUNG.test(roh.kennung) ? roh.kennung : null,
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
 * @param {(region: string) => void} o.setzeBezirk  den KV-Bezirk umstellen (wenn die Lizenz nur für einen anderen gilt)
 * @param {() => void} o.geaendert  alle Fenster neu zeichnen lassen
 */
function richteKontoEin({ dienst, bezirk, uebernimm, entferne, setzeBezirk, geaendert }) {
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

  // Jedes Öffnen beginnt gesperrt.
  let entsperrt = false

  // Ein von Hand eingetragener Schlüssel ohne Anmeldung gilt nicht mehr: Lizenzen kommen nur noch über das Konto.
  if (ADRESSE && !lies().ausweis) entferne()

  /** Was das Fenster sehen darf — ohne Ausweis und ohne Hash. */
  function stand() {
    const m = lies()
    const angemeldet = !!(m.email && m.ausweis)
    return { dienst: ADRESSE !== null, angemeldet, entsperrt: angemeldet && entsperrt, email: m.email ?? null, geprueft: m.geprueft ?? null, hinweis: m.hinweis ?? null }
  }

  /** Den Schlüssel vom Dienst verwahren; der KV-Bezirk folgt der Lizenz. */
  function nimmSchluessel(schluessel) {
    const ergebnis = uebernimm(schluessel)
    if (!ergebnis.ok) return { ok: false, meldung: ergebnis.meldung ?? 'Der Lizenzschlüssel vom Dienst ließ sich nicht übernehmen.' }
    let bezirkGewechselt = null
    const regionen = ergebnis.regionen ?? []
    if (regionen.length > 0 && !regionen.includes(bezirk())) {
      bezirkGewechselt = regionen[0]
      setzeBezirk(regionen[0])
    }
    return { ok: true, neu: ergebnis.neu === true, bezirkGewechselt }
  }

  /** Der Dienst sagt: Zugang beendet. Schlüssel und Hash weg, Ausweis vergessen. */
  function beende(m, hinweis) {
    entsperrt = false
    entferne()
    schreibe({ email: m.email ?? null, ausweis: null, geprueft: null, hinweis, kennung: null })
  }

  /** Nach einer erfolgreichen Anmeldung: Schlüssel verwahren, Ausweis und Hash merken. */
  function nimmAn(daten, email, passwort) {
    if (typeof daten.schluessel !== 'string' || typeof daten.token !== 'string' || !AUSWEIS.test(daten.token)) return { ok: false, meldung: 'Der Dienst antwortet nicht wie erwartet.' }
    const s = nimmSchluessel(daten.schluessel)
    if (!s.ok) return s
    const merk = { email: typeof daten.email === 'string' && MAIL.test(daten.email) ? daten.email : email, ausweis: daten.token, geprueft: new Date().toISOString(), hinweis: null, kennung: kennungVon(passwort) }
    if (!schreibe(merk)) return { ok: false, meldung: 'Die Anmeldung ließ sich nicht speichern. Ist der Datenordner des Programms schreibbar?' }
    entsperrt = true
    return { ok: true, bezirkGewechselt: s.bezirkGewechselt }
  }

  /** Erste Anmeldung auf diesem Rechner — braucht einmal Internet. */
  async function anmelden(eingabe) {
    const email = typeof eingabe?.email === 'string' ? eingabe.email.trim().slice(0, 200) : ''
    const passwort = typeof eingabe?.passwort === 'string' ? eingabe.passwort.slice(0, 200) : ''
    const neu = typeof eingabe?.neu === 'string' && eingabe.neu ? eingabe.neu.slice(0, 200) : undefined
    if (!MAIL.test(email)) return { ok: false, meldung: 'Bitte die E-Mail-Adresse angeben, die Sie vom Anbieter bekommen haben.' }
    if (!passwort) return { ok: false, meldung: 'Bitte das Passwort eingeben.' }
    if (!ADRESSE) return { ok: false, meldung: 'In dieser Fassung des Programms ist keine Anmeldung eingerichtet.' }
    const a = await frage({ aktion: 'anmelden', email, passwort, ...(neu ? { neu } : {}) })
    if (!a) return { ok: false, meldung: 'Der Dienst ist nicht erreichbar. Für die erste Anmeldung auf diesem Rechner braucht es eine Internetverbindung.' }
    if (a.status === 409 || (a.status === 422 && a.daten.mussAendern)) return { ok: false, mussAendern: true, meldung: a.status === 422 ? fehlertext(a) : null }
    if (a.status !== 200) return { ok: false, meldung: fehlertext(a) }
    return nimmAn(a.daten, email, neu ?? passwort)
  }

  /**
   * Entsperren bei jedem Öffnen und nach der Pause. Mit Internet entscheidet der Dienst
   * (und bringt den aktuellen Schlüssel mit), ohne Internet der lokale Hash.
   */
  async function entsperren(eingabe) {
    const m = lies()
    if (!m.ausweis) return { ok: false, meldung: 'Bitte melden Sie sich an.' }
    const passwort = typeof eingabe?.passwort === 'string' ? eingabe.passwort.slice(0, 200) : ''
    const neu = typeof eingabe?.neu === 'string' && eingabe.neu ? eingabe.neu.slice(0, 200) : undefined
    if (!passwort) return { ok: false, meldung: 'Bitte das Passwort eingeben.' }
    const a = await frage({ aktion: 'entsperren', passwort, ...(neu ? { neu } : {}) }, m.ausweis)
    // Nicht erreichbar oder gestört: Der lokale Hash entscheidet — die Lizenz gilt bis zu ihrem Datum.
    if (!a || a.status >= 500) {
      if (!m.kennung) return { ok: false, meldung: 'Der Dienst ist nicht erreichbar. Bitte einmal mit Internetverbindung entsperren.' }
      if (!passtZuKennung(passwort, m.kennung)) return { ok: false, meldung: 'Das Passwort stimmt nicht.' }
      entsperrt = true
      return { ok: true, bezirkGewechselt: null, ohneNetz: true }
    }
    if (a.status === 409 || (a.status === 422 && a.daten.mussAendern)) return { ok: false, mussAendern: true, meldung: a.status === 422 ? fehlertext(a) : null }
    if (a.status === 401 && a.daten.falsch) return { ok: false, meldung: fehlertext(a) }
    if (a.status === 401 || a.status === 403) {
      beende(m, fehlertext(a))
      return { ok: false, beendet: true, meldung: fehlertext(a) }
    }
    if (a.status !== 200 || typeof a.daten.schluessel !== 'string') return { ok: false, meldung: fehlertext(a) }
    const s = nimmSchluessel(a.daten.schluessel)
    if (!s.ok) return s
    schreibe({ ...m, geprueft: new Date().toISOString(), hinweis: null, kennung: kennungVon(neu ?? passwort) })
    entsperrt = true
    return { ok: true, bezirkGewechselt: s.bezirkGewechselt }
  }

  /** Nach Inaktivität, beim Sperren des Rechners oder von Hand: die Maske kommt wieder. */
  function sperren() {
    entsperrt = false
    return { ok: true }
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
    // Der alte Ausweis dieses Rechners (falls einer da war) wird nicht mehr gebraucht.
    const alt = lies().ausweis
    if (alt) void frage({ aktion: 'abmelden' }, alt)
    return nimmAn(a.daten, email, neu)
  }

  /** Abmelden auf diesem Rechner: Ausweis beim Dienst ungültig machen (wenn erreichbar), Schlüssel und Hash entfernen. */
  async function abmelden() {
    const m = lies()
    if (m.ausweis) await frage({ aktion: 'abmelden' }, m.ausweis)
    entsperrt = false
    entferne()
    schreibe({ email: m.email ?? null, ausweis: null, geprueft: null, hinweis: null, kennung: null })
    return { ok: true }
  }

  let prueftGerade = false
  /**
   * Der Abgleich mit dem Admin-Bereich (nach dem Start, alle sechs Stunden, „Jetzt abgleichen“).
   * `erreicht`: Der Dienst hat geantwortet. `anders`: Schlüssel, Bezirk oder Zugang haben sich geändert.
   */
  async function pruefe() {
    if (prueftGerade) return { erreicht: false, anders: false }
    const m = lies()
    if (!m.ausweis) return { erreicht: false, anders: false }
    prueftGerade = true
    try {
      const a = await frage({ aktion: 'pruefen' }, m.ausweis)
      // Nicht erreichbar oder vorübergehend gestört: weiterarbeiten wie bisher, später noch einmal.
      if (!a || a.status === 429 || a.status >= 500) return { erreicht: false, anders: false }
      if (a.status === 401 || a.status === 403) {
        beende(m, fehlertext(a))
        geaendert()
        return { erreicht: true, anders: true }
      }
      if (a.status !== 200 || typeof a.daten.schluessel !== 'string') return { erreicht: false, anders: false }
      const s = nimmSchluessel(a.daten.schluessel)
      schreibe({ ...lies(), geprueft: new Date().toISOString(), hinweis: null })
      // Neuer Schlüssel (Verlängerung, anderer Tarif oder Bezirk): alle Fenster zeigen den neuen Stand.
      const anders = s.ok && (s.neu || s.bezirkGewechselt !== null)
      if (anders) geaendert()
      return { erreicht: true, anders }
    } finally {
      prueftGerade = false
    }
  }

  return { stand, anmelden, entsperren, sperren, code, zuruecksetzen, abmelden, pruefe }
}

module.exports = { richteKontoEin }
