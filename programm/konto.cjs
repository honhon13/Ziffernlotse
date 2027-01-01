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
 *     arzt      { name, lanr, umfang } — der Arzt, dem dieses Konto gehört
 *               (vom Dienst, bei jeder Anmeldung und jedem Abgleich). Ein
 *               Login, ein Arzt: Das Programm zeigt ihn rechts oben und
 *               rechnet in allen Reitern mit seiner LANR; eintragen und
 *               ändern lässt er sich in den Einstellungen (`setzeArzt`,
 *               gespeichert am Konto) und im Admin-Bereich.
 * Ob die Maske gerade offen ist („entsperrt“), steht nur im Arbeitsspeicher:
 * Jedes Öffnen des Programms beginnt gesperrt.
 *
 * ── Mehrere Konten auf einem Rechner ────────────────────────────────────────
 * Jedes Konto hat seinen eigenen Datenordner (`datenort.cjs`) — darin auch
 * seine `konto.json`. Meldet sich auf der Willkommensmaske ein anderes Konto
 * an, wechselt das Programm erst NACH geprüftem Passwort in dessen Ordner und
 * lädt das Fenster neu; von der Praxis davor bleibt nichts im Fenster.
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
const kern = require('./erzeugt/kern.cjs')
const datenort = require('./datenort.cjs')
const tresor = require('./tresor.cjs')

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

const datei = () => path.join(datenort.ordner(), 'konto.json')

/** Die E-Mail-Adresse, wie der Dienst sie nennt (der Anbieter kann sie umstellen) — sonst die bisherige. */
const adresseVon = (daten, bisher) => (typeof daten?.email === 'string' && MAIL.test(daten.email) && daten.email.length <= 200 ? daten.email : (bisher ?? null))

/** Der Hash zum Entsperren ohne Internet aus einer `konto.json` — `null`, wenn keiner da ist. */
const KENNUNG_IN = (pfad) => {
  try {
    const k = JSON.parse(fs.readFileSync(pfad, 'utf8'))?.kennung
    return typeof k === 'string' && KENNUNG.test(k) ? k : null
  } catch {
    return null
  }
}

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
      arzt: kern.arztAusKonto(roh.arzt),
    }
  } catch {
    return {}
  }
}

/** Der Arzt aus einer Antwort des Dienstes. Ein Dienst von vor dem Umbau schickt keinen: Dann bleibt der bisherige. */
const arztVon = (daten, bisher) => ('arzt' in daten ? kern.arztAusKonto(daten.arzt) : (bisher ?? null))
const gleicherArzt = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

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
 * @param {(schluessel: string) => {ok: boolean, meldung?: string}} o.pruefeVorab  passt der Schlüssel zu dieser Fassung? (ohne ihn zu verwahren)
 * @param {() => void} o.geoeffnet  der Tresor des Kontos ist offen: Zwischenspeicher leeren, Klartext von früher verschlüsseln
 * @param {() => void} o.gewechselt  ein anderes Konto ist dran: Zwischenspeicher leeren, Fenster neu laden
 * @param {(arzt: object|null) => void} [o.arztGeaendert]  der Arzt des Kontos hat sich geändert (im Admin umgestellt)
 */
function richteKontoEin({ dienst, bezirk, uebernimm, entferne, setzeBezirk, geaendert, pruefeVorab, gewechselt, geoeffnet, arztGeaendert = () => {} }) {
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
    return { dienst: ADRESSE !== null, angemeldet, entsperrt: angemeldet && entsperrt, email: m.email ?? null, geprueft: m.geprueft ?? null, hinweis: m.hinweis ?? null, verschluesselt: tresor.eingerichtet(), arzt: m.arzt ?? null, weitere: datenort.weitereKonten() }
  }

  /** Der Arzt des angemeldeten Kontos — `null` ohne Anmeldung oder solange keiner eingetragen ist. */
  function arzt() {
    return lies().arzt ?? null
  }

  /** Schreibt `konto.json` und sagt den Fenstern Bescheid, wenn sich der Arzt geändert hat. */
  function merke(merk) {
    const vorher = lies().arzt ?? null
    const ok = schreibe(merk)
    if (ok && !gleicherArzt(vorher, merk.arzt)) arztGeaendert(merk.arzt ?? null)
    return ok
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

  const TRESOR_ZU = { ok: false, meldung: 'Die gespeicherten Daten dieses Kontos lassen sich mit diesem Passwort nicht öffnen. Bitte einmal mit Internetverbindung anmelden.' }
  /**
   * Nach geprüftem Passwort: den Tresor des Kontos öffnen (`tresor.cjs`). `neuLaden`: Er war verschlossen —
   * das Fenster hat von den Daten noch nichts gesehen und lädt neu.
   */
  function oeffneTresor(passwort, auch, hilfe) {
    let t
    try {
      t = tresor.oeffne({ passwort, auch, hilfe })
    } catch {
      t = { ok: false }
    }
    if (!t.ok) return null
    geoeffnet()
    return { neuLaden: t.aufgeschlossen === true }
  }

  /** Der Dienst sagt: Zugang beendet. Schlüssel und Hash weg, Ausweis vergessen. */
  function beende(m, hinweis) {
    entsperrt = false
    entferne()
    schreibe({ email: m.email ?? null, ausweis: null, geprueft: null, hinweis, kennung: null, arzt: m.arzt ?? null })
  }

  /** Nach einer erfolgreichen Anmeldung: Schlüssel verwahren, Ausweis und Hash merken. */
  function nimmAn(daten, email, passwort, auch = []) {
    if (typeof daten.schluessel !== 'string' || typeof daten.token !== 'string' || !AUSWEIS.test(daten.token)) return { ok: false, meldung: 'Der Dienst antwortet nicht wie erwartet.' }
    // Erst prüfen, dann wechseln: Ein Schlüssel, den diese Fassung nicht annimmt, soll das Konto davor nicht verdrängen.
    const vorab = pruefeVorab(daten.schluessel)
    if (!vorab.ok) return { ok: false, meldung: vorab.meldung ?? 'Der Lizenzschlüssel vom Dienst ließ sich nicht übernehmen.' }
    const adresse = typeof daten.email === 'string' && MAIL.test(daten.email) ? daten.email : email
    // Ab hier gilt der Datenordner DIESES Kontos — Schlüssel, Bezirk und Anmeldung landen dort.
    let anderes = false
    try {
      anderes = datenort.wechsle(adresse, daten.kunde).gewechselt
      // Der Schlüssel der Praxis davor verschwindet aus dem Arbeitsspeicher.
      if (anderes) tresor.schliesse()
    } catch {
      return { ok: false, meldung: 'Die Anmeldung ließ sich nicht speichern. Ist der Datenordner des Programms schreibbar?' }
    }
    // Ein Ausweis, den dieser Rechner für das Konto schon hatte, wird nicht mehr gebraucht.
    const alt = lies().ausweis
    if (alt && alt !== daten.token) void frage({ aktion: 'abmelden' }, alt)
    const s = nimmSchluessel(daten.schluessel)
    // Der Tresor: mit dem Passwort, das jetzt gilt — oder (vergessen, neues Startpasswort) mit der Hilfe vom Dienst.
    const t = s.ok ? oeffneTresor(passwort, auch, daten.hilfe) : null
    if (s.ok && !t) {
      if (anderes) gewechselt()
      return TRESOR_ZU
    }
    const merk = s.ok ? { email: adresse, ausweis: daten.token, geprueft: new Date().toISOString(), hinweis: null, kennung: kennungVon(passwort), arzt: arztVon(daten, lies().arzt) } : null
    const gespeichert = merk !== null && merke(merk)
    entsperrt = gespeichert
    if (anderes) gewechselt()
    if (!s.ok) return s
    if (!gespeichert) return { ok: false, meldung: 'Die Anmeldung ließ sich nicht speichern. Ist der Datenordner des Programms schreibbar?' }
    return { ok: true, bezirkGewechselt: s.bezirkGewechselt, gewechselt: anderes, neuLaden: t.neuLaden && !anderes }
  }

  /**
   * Ohne Internet: Ein Konto, das dieser Rechner schon kennt, öffnet der lokale Hash
   * aus dessen eigenem Ordner — so lässt sich auch ohne Netz zwischen Praxen wechseln.
   */
  function ohneNetz(email, passwort) {
    const NEIN = { ok: false, meldung: 'Der Dienst ist nicht erreichbar. Für die erste Anmeldung auf diesem Rechner braucht es eine Internetverbindung.' }
    const ziel = datenort.ordnerVon(email)
    if (!ziel) return NEIN
    const kennung = KENNUNG_IN(path.join(ziel, 'konto.json'))
    if (!kennung) return NEIN
    if (!passtZuKennung(passwort, kennung)) return { ok: false, meldung: 'E-Mail-Adresse oder Passwort stimmen nicht.' }
    const anderes = datenort.wechsle(email).gewechselt
    if (anderes) tresor.schliesse()
    const t = lies().ausweis ? oeffneTresor(passwort, [], null) : null
    entsperrt = t !== null
    if (anderes) gewechselt()
    if (!entsperrt) return lies().ausweis ? TRESOR_ZU : NEIN
    return { ok: true, bezirkGewechselt: null, ohneNetz: true, gewechselt: anderes, neuLaden: t.neuLaden && !anderes }
  }

  /** Anmeldung mit E-Mail und Passwort — die erste auf diesem Rechner braucht einmal Internet. */
  async function anmelden(eingabe) {
    const email = typeof eingabe?.email === 'string' ? eingabe.email.trim().slice(0, 200) : ''
    const passwort = typeof eingabe?.passwort === 'string' ? eingabe.passwort.slice(0, 200) : ''
    const neu = typeof eingabe?.neu === 'string' && eingabe.neu ? eingabe.neu.slice(0, 200) : undefined
    if (!MAIL.test(email)) return { ok: false, meldung: 'Bitte die E-Mail-Adresse angeben, die Sie vom Anbieter bekommen haben.' }
    if (!passwort) return { ok: false, meldung: 'Bitte das Passwort eingeben.' }
    if (!ADRESSE) return { ok: false, meldung: 'In dieser Fassung des Programms ist keine Anmeldung eingerichtet.' }
    const a = await frage({ aktion: 'anmelden', email, passwort, ...(neu ? { neu } : {}) })
    if (!a) return ohneNetz(email, passwort)
    if (a.status === 409 || (a.status === 422 && a.daten.mussAendern)) return { ok: false, mussAendern: true, meldung: a.status === 422 ? fehlertext(a) : null }
    if (a.status !== 200) return { ok: false, meldung: fehlertext(a) }
    return nimmAn(a.daten, email, neu ?? passwort, neu ? [passwort] : [])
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
    const hier = datenort.ordner()
    const a = await frage({ aktion: 'entsperren', passwort, ...(neu ? { neu } : {}) }, m.ausweis)
    // Inzwischen ist ein anderes Konto dran (oder dieses hat sich neu angemeldet): Diese Antwort gehört nicht mehr hierher.
    if (datenort.ordner() !== hier || lies().ausweis !== m.ausweis) return { ok: false, meldung: 'Bitte melden Sie sich an.' }
    // Nicht erreichbar oder gestört: Der lokale Hash entscheidet — die Lizenz gilt bis zu ihrem Datum.
    if (!a || a.status >= 500) {
      if (!m.kennung) return { ok: false, meldung: 'Der Dienst ist nicht erreichbar. Bitte einmal mit Internetverbindung entsperren.' }
      if (!passtZuKennung(passwort, m.kennung)) return { ok: false, meldung: 'Das Passwort stimmt nicht.' }
      const t = oeffneTresor(passwort, [], null)
      if (!t) return TRESOR_ZU
      entsperrt = true
      return { ok: true, bezirkGewechselt: null, ohneNetz: true, neuLaden: t.neuLaden }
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
    const t = oeffneTresor(neu ?? passwort, neu ? [passwort] : [], a.daten.hilfe)
    if (!t) return TRESOR_ZU
    datenort.merkeAktiv(a.daten.email, a.daten.kunde)
    merke({ ...m, email: adresseVon(a.daten, m.email), geprueft: new Date().toISOString(), hinweis: null, kennung: kennungVon(neu ?? passwort), arzt: arztVon(a.daten, m.arzt) })
    entsperrt = true
    return { ok: true, bezirkGewechselt: s.bezirkGewechselt, neuLaden: t.neuLaden }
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
    // Den alten Ausweis dieses Rechners für das Konto (falls einer da war) meldet `nimmAn` ab.
    return nimmAn(a.daten, email, neu)
  }

  /** Abmelden auf diesem Rechner: Ausweis beim Dienst ungültig machen (wenn erreichbar), Schlüssel und Hash entfernen. */
  async function abmelden() {
    const m = lies()
    if (m.ausweis) await frage({ aktion: 'abmelden' }, m.ausweis)
    entsperrt = false
    entferne()
    schreibe({ email: m.email ?? null, ausweis: null, geprueft: null, hinweis: null, kennung: null, arzt: m.arzt ?? null })
    return { ok: true }
  }

  /**
   * Einstellungen → Kundenkonto: abmelden UND alles, was dieses Konto auf diesem Rechner
   * gespeichert hat, löschen (Einstellungen, Ärzte, Zifferneingabe, CON-Versionen, Lizenz).
   */
  async function loescheDaten() {
    if (!entsperrt) return { ok: false, meldung: 'Bitte zuerst entsperren.' }
    const m = lies()
    if (m.ausweis) await frage({ aktion: 'abmelden' }, m.ausweis)
    entsperrt = false
    tresor.schliesse()
    if (!datenort.loescheAktiveDaten().ok) return { ok: false, meldung: 'Die Daten ließen sich nicht löschen (Datenordner nicht beschreibbar?).' }
    gewechselt()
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
      const hier = datenort.ordner()
      const a = await frage({ aktion: 'pruefen' }, m.ausweis)
      // Inzwischen ist ein anderes Konto dran: Schlüssel und Vermerk dieser Antwort gehören nicht in dessen Ordner.
      // Oder dasselbe Konto hat sich währenddessen neu angemeldet („Passwort vergessen“, Anmeldung):
      // Dann galt die Frage einem Ausweis, den es nicht mehr gibt — ein 401 darauf darf die
      // frische Anmeldung (Ausweis, Hash, Schlüssel) nicht wieder beenden.
      if (datenort.ordner() !== hier || lies().ausweis !== m.ausweis) return { erreicht: false, anders: false }
      // Nicht erreichbar oder vorübergehend gestört: weiterarbeiten wie bisher, später noch einmal.
      if (!a || a.status === 429 || a.status >= 500) return { erreicht: false, anders: false }
      if (a.status === 401 || a.status === 403) {
        beende(m, fehlertext(a))
        geaendert()
        return { erreicht: true, anders: true }
      }
      if (a.status !== 200 || typeof a.daten.schluessel !== 'string') return { erreicht: false, anders: false }
      const s = nimmSchluessel(a.daten.schluessel)
      datenort.merkeAktiv(a.daten.email, a.daten.kunde)
      const jetzt = lies()
      merke({ ...jetzt, email: adresseVon(a.daten, jetzt.email), geprueft: new Date().toISOString(), hinweis: null, arzt: arztVon(a.daten, jetzt.arzt) })
      // Neuer Schlüssel (Verlängerung, anderer Tarif oder Bezirk): alle Fenster zeigen den neuen Stand.
      const anders = s.ok && (s.neu || s.bezirkGewechselt !== null)
      if (anders) geaendert()
      return { erreicht: true, anders }
    } finally {
      prueftGerade = false
    }
  }

  /**
   * Die Ärztin oder der Arzt trägt Name, LANR und Versorgungsauftrag in den Einstellungen selbst ein oder
   * berichtigt sie. Gespeichert wird am Kundenkonto (es bleibt die eine Quelle — auch für andere Rechner
   * desselben Logins und für den Admin); erst wenn der Dienst zugestimmt hat, gilt der neue Stand hier.
   */
  async function setzeArzt(roh) {
    const geprueft = kern.pruefeAerzte(Array.isArray(roh) ? roh : [roh])
    if (!geprueft.ok) return geprueft
    if (geprueft.aerzte.length !== 1) return { ok: false, feld: 'name', meldung: 'Zu jedem Login gehört eine Ärztin oder ein Arzt. Bitte Name und LANR eintragen.' }
    const m = lies()
    if (!m.ausweis || !entsperrt) return { ok: false, meldung: 'Bitte zuerst anmelden.' }
    const hier = datenort.ordner()
    const a = await frage({ aktion: 'arzt', ...geprueft.aerzte[0] }, m.ausweis)
    if (!a || a.status === 429 || a.status >= 500) return { ok: false, meldung: 'Der Arzt wird an Ihrem Kundenkonto gespeichert — dafür ist der Dienst gerade nicht erreichbar. Bitte die Internetverbindung prüfen und noch einmal speichern.' }
    // Inzwischen ist ein anderes Konto dran (oder abgemeldet): Die Antwort gehört nicht hierher.
    if (datenort.ordner() !== hier || lies().ausweis !== m.ausweis) return { ok: false, meldung: 'Bitte zuerst anmelden.' }
    if (a.status === 400) return { ok: false, meldung: 'Der Dienst kann den Arzt noch nicht aus dem Programm übernehmen. Bitte später noch einmal versuchen oder an den Anbieter wenden.' }
    const arztNeu = a.status === 200 ? kern.arztAusKonto(a.daten.arzt) : null
    if (!arztNeu) return { ok: false, ...(a.status === 409 || a.status === 422 ? { stelle: 0, feld: 'lanr' } : {}), meldung: fehlertext(a) }
    if (!merke({ ...lies(), arzt: arztNeu })) return { ok: false, meldung: 'Der Arzt ist am Kundenkonto gespeichert, ließ sich auf diesem Rechner aber nicht vermerken (Datenordner nicht beschreibbar?).' }
    return { ok: true, aerzte: [arztNeu] }
  }

  return { stand, arzt, setzeArzt, anmelden, entsperren, sperren, code, zuruecksetzen, abmelden, loescheDaten, pruefe }
}

module.exports = { richteKontoEin }
