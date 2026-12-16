'use strict'

/**
 * CON-Pakete auf diesem Rechner — der Hauptprozess hinter dem Reiter
 * „Dateiupload" und hinter der Prüfung.
 *
 * Jeder Upload ist eine Version: die .con-Dateien der letzten vier Quartale.
 * Genau eine Version ist aktiv; gegen sie läuft die Prüfung. Was ein Paket
 * ist, wie es geprüft, aktiviert, verglichen und aus dem alten Speicher
 * übernommen wird, rechnet `kern/kvabrechnung/conpaket.ts` — hier steht nur,
 * wo es liegt.
 *
 * ── Ablage ──────────────────────────────────────────────────────────────────
 * (im Datenordner des Kontos, `datenort.cjs`)
 *   pakete/bestand.json         Versionen, Dateiangaben, Erledigt-Haken je Version
 *   pakete/dateien/<summe>.dat  der Inhalt jeder Datei, einmal je Prüfsumme
 *                               (ein Quartal, das in v02 und v03 gleich ist,
 *                               liegt nur einmal da)
 * Die .dat-Dateien SIND Patientendaten: Mit Kundenkonto liegen sie und der
 * Bestand verschlüsselt mit dem Schlüssel des Kontos da (`tresor.cjs`). Ohne
 * Tresor wie bisher: nur für das eigene Benutzerkonto lesbar, unter Windows
 * zusätzlich mit dessen Schutz verschlüsselt. Ist „Probeabrechnungen speichern" in den
 * Einstellungen aus, bleibt alles im Arbeitsspeicher, bis das Programm schließt.
 *
 * ── Migration ───────────────────────────────────────────────────────────────
 * Bis zu diesem Release lagen die Probeabrechnungen in `abrechnungen/` (je
 * Quartal die jüngste Fassung) und die Erledigt-Haken im Fenster. Beim ersten
 * Start werden sie zu Version v01; danach ist `abrechnungen/` weg.
 */

const { app, safeStorage } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const kern = require('./erzeugt/kern.cjs')
const datenort = require('./datenort.cjs')
const tresor = require('./tresor.cjs')

const MAX_DATEI_BYTES = 80 * 1024 * 1024
const MAX_DATEIEN = 12

/** Windows: mit dem Schutz des Benutzerkontos verschlüsseln. */
const verschluesselt = () => process.platform === 'win32' && safeStorage.isEncryptionAvailable()

const ordner = () => path.join(datenort.ordner(), 'pakete')
const bestandsdatei = () => path.join(ordner(), 'bestand.json')
const ablage = (pruefsumme) => path.join(ordner(), 'dateien', `${String(pruefsumme).replace(/[^0-9a-f]/gi, '').slice(0, 64)}.dat`)
const altordner = () => path.join(datenort.ordner(), 'abrechnungen')

function schreibeAtomar(ziel, inhalt) {
  fs.mkdirSync(path.dirname(ziel), { recursive: true, mode: 0o700 })
  fs.writeFileSync(`${ziel}.neu`, inhalt, { mode: 0o600 })
  fs.renameSync(`${ziel}.neu`, ziel)
}

function verpacke(puffer) {
  // Mit Kundenkonto verschlüsselt der Tresor des Kontos (`tresor.cjs`) — auf jedem System, nicht nur unter Windows.
  if (tresor.eingerichtet()) return tresor.verpacke(puffer)
  return verschluesselt() ? Buffer.concat([Buffer.from('A1'), safeStorage.encryptString(puffer.toString('base64'))]) : Buffer.concat([Buffer.from('A0'), puffer])
}
function entpacke(roh) {
  if (tresor.istVerpackt(roh)) return tresor.entpacke(roh)
  const marke = roh.subarray(0, 2).toString()
  if (marke === 'A1' && verschluesselt()) return Buffer.from(safeStorage.decryptString(roh.subarray(2)), 'base64')
  if (marke === 'A0') return roh.subarray(2)
  return null
}

/** Das Benutzerkonto des Rechners — „hochgeladen von". Benutzerkonten im Programm gibt es nicht. */
function konto() {
  try {
    return os.userInfo().username || 'unbekannt'
  } catch {
    return 'unbekannt'
  }
}

/** Beschreibt eine Datei für die Validierung — ohne sie zu speichern. */
function kandidat(name, geaendert, puffer) {
  const text = kern.dekodiereKvdt(puffer)
  return {
    name,
    groesse: puffer.byteLength,
    pruefsumme: crypto.createHash('sha256').update(puffer).digest('hex'),
    geaendert: Number.isFinite(geaendert) ? geaendert : Date.now(),
    ...kern.beschreibeDatei(text),
  }
}

/**
 * Der Speicher. `einstellungen()` liefert die gespeicherten Einstellungen —
 * daraus kommen „Probeabrechnungen speichern" und das Profil für die Prüfung.
 */
function erzeugeSpeicher({ einstellungen, eigeneLanr = () => [] }) {
  const aufPlatte = () => einstellungen()?.abrechnungenSpeichern !== false
  let bestand = null
  /** Inhalte, die (noch) nur im Arbeitsspeicher liegen. */
  const fluechtig = new Map()
  /** Prüfbefunde je Version und Profil — die Dateien einer Version ändern sich nie. */
  const befundspeicher = new Map()

  function lade() {
    if (bestand) return bestand
    let roh = null
    // Vor dem Entsperren gibt es nichts zu lesen — und der leere Stand wird nicht gemerkt.
    if (tresor.verschlossen()) return kern.leerBestand()
    try {
      const inhalt = aufPlatte() ? tresor.lies(bestandsdatei()) : null
      if (inhalt) roh = JSON.parse(inhalt.toString('utf8'))
    } catch {
      roh = null
    }
    bestand = kern.leseBestand(roh)
    return bestand
  }
  function setze(neu) {
    if (tresor.verschlossen()) throw new Error('verschlossen')
    bestand = neu
    if (aufPlatte()) schreibeAtomar(bestandsdatei(), tresor.verpacke(Buffer.from(JSON.stringify(neu), 'utf8')))
  }
  function legeAb(pruefsumme, puffer) {
    if (!aufPlatte()) return void fluechtig.set(pruefsumme, Buffer.from(puffer))
    const ziel = ablage(pruefsumme)
    if (!fs.existsSync(ziel)) schreibeAtomar(ziel, verpacke(Buffer.from(puffer)))
  }
  function inhalt(pruefsumme) {
    const hier = fluechtig.get(pruefsumme)
    if (hier) return hier
    const daten = entpacke(fs.readFileSync(ablage(pruefsumme)))
    if (!daten) throw new Error('unlesbar')
    return daten
  }

  // ── Migration ──────────────────────────────────────────────────────────────

  function alteAbrechnungen() {
    let liste = []
    try {
      const roh = JSON.parse(fs.readFileSync(path.join(altordner(), 'liste.json'), 'utf8'))
      liste = Array.isArray(roh?.dateien) ? roh.dateien.filter((e) => e && typeof e.name === 'string' && e.name.length > 0 && Number.isFinite(e.geaendert)) : []
    } catch {
      return []
    }
    const gelesen = []
    for (const e of liste) {
      try {
        const datei = path.join(altordner(), `${crypto.createHash('sha256').update(e.name).digest('hex').slice(0, 24)}.dat`)
        const daten = entpacke(fs.readFileSync(datei))
        if (daten) gelesen.push({ name: e.name, geaendert: e.geaendert, daten })
      } catch {
        /* Eine Datei, die fehlt oder sich nicht lesen lässt, wird übergangen. */
      }
    }
    return gelesen
  }

  /**
   * Übernimmt die bisherigen Probeabrechnungen und Haken — einmal. Gibt es
   * schon einen Bestand, geschieht nichts. `gespeichert` sagt dem Fenster, ob
   * es seine alten Haken vergessen darf.
   */
  function migriere(erledigt) {
    const haken = Array.isArray(erledigt) ? erledigt.filter((s) => typeof s === 'string' && s.length <= 200).slice(0, 200_000) : []
    if (fs.existsSync(bestandsdatei()) || (bestand && bestand.pakete.length > 0)) return { ok: true, migriert: false, gespeichert: true }
    const alt = aufPlatte() ? alteAbrechnungen() : []
    const kandidaten = alt.map((d) => ({ ...kandidat(d.name, d.geaendert, d.daten), daten: d.daten }))
    const neu = kern.migriere(kandidaten, haken, { hochgeladenVon: konto() })
    if (neu.pakete.length === 0 && haken.length === 0 && alt.length === 0) return { ok: true, migriert: false, gespeichert: true }
    try {
      for (const k of kandidaten) legeAb(k.pruefsumme, k.daten)
      setze(neu)
      if (aufPlatte()) fs.rmSync(altordner(), { recursive: true, force: true })
      return { ok: true, migriert: neu.pakete.length > 0, gespeichert: aufPlatte(), paket: neu.pakete[0] ?? null }
    } catch {
      return { ok: false, migriert: false, gespeichert: false, meldung: 'Die bisherigen Probeabrechnungen ließen sich nicht übernehmen (Datenordner nicht beschreibbar?).' }
    }
  }

  // ── Was das Fenster aufruft ────────────────────────────────────────────────

  function stand() {
    const b = lade()
    return { pakete: b.pakete, aktiv: kern.aktivesPaket(b)?.id ?? null, speichert: aufPlatte(), faelligAus: b.faelligAus ?? [] }
  }

  function hochladen(eingabe) {
    const roh = Array.isArray(eingabe?.dateien) ? eingabe.dateien : []
    if (roh.length > MAX_DATEIEN) return { ok: false, meldung: `Das CON-Paket wurde nicht gespeichert. Höchstens ${MAX_DATEIEN} Dateien auf einmal — gebraucht werden die 4 der letzten Quartale.`, fehler: [] }
    const kandidaten = []
    for (const d of roh) {
      const name = typeof d?.name === 'string' ? d.name.slice(0, 260) : ''
      if (!name || !(d.daten instanceof Uint8Array)) return { ok: false, meldung: 'Das CON-Paket wurde nicht gespeichert. Eine Datei ließ sich nicht lesen.', fehler: [] }
      if (d.daten.byteLength > MAX_DATEI_BYTES) return { ok: false, meldung: `Das CON-Paket wurde nicht gespeichert. „${name}“ ist zu groß.`, fehler: [] }
      const puffer = Buffer.from(d.daten.buffer, d.daten.byteOffset, d.daten.byteLength)
      kandidaten.push({ ...kandidat(name, Number(d.geaendert), puffer), puffer })
    }
    const pruefung = kern.pruefeDateien(kandidaten)
    if (!pruefung.ok) return { ok: false, meldung: pruefung.meldung, fehler: pruefung.fehler }
    try {
      for (const k of kandidaten) legeAb(k.pruefsumme, k.puffer)
      const { bestand: neu, paket } = kern.legeAn(lade(), {
        dateien: pruefung.dateien,
        kommentar: typeof eingabe.kommentar === 'string' ? eingabe.kommentar : '',
        hochgeladenVon: konto(),
        jetzt: new Date(),
        aktivieren: eingabe.aktivieren === true,
      })
      setze(neu)
      return { ok: true, paket, stand: stand() }
    } catch {
      return { ok: false, meldung: 'Das CON-Paket ließ sich nicht speichern (Datenordner nicht beschreibbar?).', fehler: [] }
    }
  }

  function aktiviere(id) {
    const ergebnis = kern.aktiviere(lade(), String(id))
    if (!ergebnis.ok) return ergebnis
    try {
      setze(ergebnis.bestand)
      return { ok: true, stand: stand() }
    } catch {
      return { ok: false, meldung: 'Die Version ließ sich nicht aktivieren (Datenordner nicht beschreibbar?).' }
    }
  }

  function kommentiere(id, text) {
    if (!lade().pakete.some((p) => p.id === id) || typeof text !== 'string') return { ok: false, meldung: 'Diese Version gibt es nicht.' }
    setze(kern.setzeKommentar(lade(), id, text))
    return { ok: true, stand: stand() }
  }

  /** Eine Version samt Dateien und Haken — ohne ID die aktive. */
  function ladePaket(id) {
    const b = lade()
    const paket = id ? b.pakete.find((p) => p.id === id) : kern.aktivesPaket(b)
    if (!paket) return { ok: false, meldung: 'Keine Version gefunden.' }
    try {
      const dateien = paket.dateien.map((d) => ({ name: d.name, geaendert: d.geaendert, daten: new Uint8Array(inhalt(d.pruefsumme)) }))
      return { ok: true, paket, dateien, erledigt: b.erledigt[paket.id] ?? [] }
    } catch {
      return { ok: false, paket, meldung: `Die Dateien der Version ${paket.bezeichnung} ließen sich nicht lesen.` }
    }
  }

  function setzeErledigt(id, schluessel, erledigt) {
    if (!lade().pakete.some((p) => p.id === id) || !Array.isArray(schluessel)) return { ok: false }
    const liste = schluessel.filter((s) => typeof s === 'string' && s.length <= 200).slice(0, 100_000)
    try {
      setze(kern.setzeErledigt(lade(), id, liste, erledigt === true))
      return { ok: true }
    } catch {
      return { ok: false }
    }
  }

  function loescheErledigt(id) {
    const b = lade()
    if (!b.pakete.some((p) => p.id === id)) return { ok: false }
    setze({ ...b, erledigt: { ...b.erledigt, [id]: [] } })
    return { ok: true }
  }

  /** Die Prüfbefunde einer Version, wie die Prüfung sie zeigt. */
  function befunde(paket) {
    const profil = kern.leseProfil(einstellungen()?.profil)
    const merker = `${paket.id}|${JSON.stringify(profil)}`
    if (befundspeicher.has(merker)) return befundspeicher.get(merker)
    const inhalte = paket.dateien.map((d) => kern.leseKvdt(kern.dekodiereKvdt(inhalt(d.pruefsumme))))
    const b = kern.baueBestand(inhalte)
    const liste = kern.pruefe(b, [paket.bis], profil).flatMap((h) => {
      const r = kern.regel(h.regel)
      if (!r) return []
      const name = b.namen.get(h.patientennummer)
      const person = h.patientennummer ? [h.patientennummer, kern.personentext(name)].filter(Boolean).join(' · ') : 'Ganze Praxis'
      // Welche Ärzte (LANR) im Fall Leistungen haben — für die Bilanz je Login (ein Login, ein Arzt).
      const lanr = h.patientennummer ? [...new Set((b.fall(h.patientennummer, h.quartal)?.leistungen ?? []).map((l) => l.lanr).filter(Boolean))] : []
      return [{ schluessel: h.schluessel, regel: h.regel, gop: h.gop, patientennummer: h.patientennummer, quartal: h.quartal, kategorie: r.kategorie, punkte: h.punkte, person, text: kern.hinweistext(h.regel, h.gop, h.angaben), tage: h.tage ?? [], lanr }]
    })
    befundspeicher.set(merker, liste)
    return liste
  }

  /**
   * Basis (bereits abgearbeitet) gegen neue Version. Für „weiterhin offen"
   * wird der Haken aus der Basis in die neue Version übernommen und gespeichert.
   */
  function vergleiche(basisId, neuId) {
    const b = lade()
    const basis = b.pakete.find((p) => p.id === basisId)
    const neu = b.pakete.find((p) => p.id === neuId)
    if (!basis || !neu) return { ok: false, meldung: 'Bitte zwei vorhandene Versionen wählen.' }
    if (basis.id === neu.id) return { ok: false, meldung: 'Bitte zwei verschiedene Versionen wählen.' }
    let ergebnis
    try {
      ergebnis = kern.vergleiche(befunde(basis), befunde(neu), new Set(b.erledigt[basis.id] ?? []), new Set(b.erledigt[neu.id] ?? []))
    } catch {
      return { ok: false, meldung: 'Die Dateien einer der beiden Versionen ließen sich nicht lesen.' }
    }
    if (ergebnis.uebernehmen.length > 0) setze(kern.setzeErledigt(lade(), neu.id, ergebnis.uebernehmen, true))
    const pruefquartal = basis.bis === neu.bis ? null : 'Die beiden Versionen prüfen verschiedene Quartale — gleiche Befunde kann es dann nicht geben.'
    return { ok: true, basis, neu, zusammenfassung: ergebnis.zusammenfassung, uebernommen: ergebnis.uebernehmen.length, zeilen: ergebnis.zeilen, hinweis: pruefquartal }
  }

  /** Fällig-Liste: Vorschläge ausblenden oder wieder einblenden — gilt über alle Versionen. */
  function setzeFaelligAus(schluessel, aus) {
    if (!Array.isArray(schluessel)) return { ok: false }
    const liste = schluessel.filter((s) => typeof s === 'string' && s.length > 0 && s.length <= 200).slice(0, 100_000)
    try {
      setze(kern.setzeFaelligAus(lade(), liste, aus === true))
      return { ok: true, faelligAus: lade().faelligAus ?? [] }
    } catch {
      return { ok: false }
    }
  }

  /**
   * Die Euro-Bilanz eines Prüfquartals aus ALLEN seinen Versionen (`bilanz.ts`);
   * ohne Quartal das der aktiven Version. `quartale`: wofür es Versionen gibt.
   * Ein Login, ein Arzt: Es zählen nur Hinweise zu Patienten, bei denen die LANR
   * dieses Logins im Quartal Leistungen hat (`eigeneLanr`; leer = alle).
   * Praxisweite Hinweise gehören keinem einzelnen Arzt und zählen dann nicht.
   */
  function bilanz(quartal) {
    const eigene = eigeneLanr()
    const nurEigene = (liste) => (eigene.length ? liste.filter((f) => (f.lanr ?? []).some((l) => eigene.includes(l))) : liste)
    const b = lade()
    const quartale = [...new Set(b.pakete.map((p) => p.bis))].sort().reverse()
    const gewaehlt = typeof quartal === 'string' && quartale.includes(quartal) ? quartal : (kern.aktivesPaket(b)?.bis ?? quartale[0] ?? null)
    if (!gewaehlt) return { ok: true, quartale, bilanz: null, unlesbar: [] }
    const versionen = []
    const unlesbar = []
    for (const p of b.pakete.filter((x) => x.bis === gewaehlt)) {
      try {
        versionen.push({ id: p.id, bezeichnung: p.bezeichnung, hochgeladen: p.hochgeladen, befunde: nurEigene(befunde(p)), erledigt: new Set(b.erledigt[p.id] ?? []) })
      } catch {
        unlesbar.push(p.bezeichnung)
      }
    }
    return { ok: true, quartale, bilanz: kern.bilanz(gewaehlt, versionen), unlesbar, lanr: eigene }
  }

  /** „Probeabrechnungen speichern" eingeschaltet: Was nur im Arbeitsspeicher lag, kommt auf die Platte. */
  function sichere() {
    if (!aufPlatte()) return { ok: false }
    try {
      for (const [summe, puffer] of fluechtig) {
        const ziel = ablage(summe)
        if (!fs.existsSync(ziel)) schreibeAtomar(ziel, verpacke(puffer))
      }
      fluechtig.clear()
      setze(lade())
      return { ok: true }
    } catch {
      return { ok: false }
    }
  }

  /** Ausgeschaltet: Die Dateien verschwinden von der Platte, die Versionen bleiben bis zum Schließen. */
  function nurImArbeitsspeicher() {
    try {
      const b = lade()
      for (const p of b.pakete) for (const d of p.dateien) if (!fluechtig.has(d.pruefsumme)) fluechtig.set(d.pruefsumme, inhalt(d.pruefsumme))
    } catch {
      /* Was sich nicht lesen ließ, ist ohnehin verloren. */
    }
    fs.rmSync(ordner(), { recursive: true, force: true })
    fs.rmSync(altordner(), { recursive: true, force: true })
    return { ok: true }
  }

  /** Einstellungen → Daten: alle Versionen entfernen — auch auf der Platte. */
  function loescheAlle() {
    try {
      fs.rmSync(ordner(), { recursive: true, force: true })
      fs.rmSync(altordner(), { recursive: true, force: true })
      bestand = kern.leerBestand()
      fluechtig.clear()
      befundspeicher.clear()
      return { ok: true }
    } catch {
      return { ok: false }
    }
  }

  /** Der Tresor des Kontos ist offen: Versionen und CON-Dateien, die noch im Klartext daliegen, verschlüsseln. */
  function verschluessle() {
    if (!tresor.eingerichtet() || tresor.verschlossen()) return
    tresor.verschluessleDatei(bestandsdatei())
    try {
      const dateien = path.join(ordner(), 'dateien')
      // Bisher: „A0“ + Inhalt, unter Windows „A1“ + mit dem Schutz des Benutzerkontos verschlüsselt.
      for (const name of fs.readdirSync(dateien)) if (name.endsWith('.dat')) tresor.verschluessleDatei(path.join(dateien, name), (roh) => entpacke(roh))
    } catch {
      /* Kein Ordner — nichts zu tun. */
    }
  }

  /** Ein anderes Konto ist dran: Nichts von der Praxis davor bleibt im Arbeitsspeicher. */
  function vergiss() {
    bestand = null
    fluechtig.clear()
    befundspeicher.clear()
  }

  return { vergiss, verschluessle, stand, hochladen, aktiviere, kommentiere, ladePaket, setzeErledigt, loescheErledigt, vergleiche, setzeFaelligAus, bilanz, migriere, sichere, nurImArbeitsspeicher, loescheAlle }
}

/** Meldet die Aufrufe an; `nur` lässt nur die eigene Seite des Programms durch. */
function richtePaketeEin({ ipcMain, nur, einstellungen, eigeneLanr = () => [] }) {
  const s = erzeugeSpeicher({ einstellungen, eigeneLanr })
  // Vor dem Entsperren (Tresor verschlossen) geht nichts — auch kein Löschen. Das Fenster lädt nach dem Öffnen neu.
  const sicher = (fn, verschlossen = { ok: false, meldung: 'Bitte zuerst entsperren.' }) => nur((_e, ...a) => {
    try {
      if (tresor.verschlossen()) return typeof verschlossen === 'function' ? verschlossen() : verschlossen
      return fn(...a)
    } catch {
      return { ok: false, meldung: 'Das ging schief. Bitte noch einmal versuchen.' }
    }
  })
  ipcMain.handle('pakete:stand', sicher(() => s.stand(), () => s.stand()))
  ipcMain.handle('pakete:hochladen', sicher((eingabe) => s.hochladen(eingabe)))
  ipcMain.handle('pakete:aktiviere', sicher((id) => s.aktiviere(id)))
  ipcMain.handle('pakete:kommentiere', sicher((id, text) => s.kommentiere(id, text)))
  ipcMain.handle('pakete:lade', sicher((id) => s.ladePaket(typeof id === 'string' ? id : null)))
  ipcMain.handle('pakete:setzeErledigt', sicher((id, schluessel, erledigt) => s.setzeErledigt(id, schluessel, erledigt)))
  ipcMain.handle('pakete:loescheErledigt', sicher((id) => s.loescheErledigt(id)))
  ipcMain.handle('pakete:vergleiche', sicher((basis, neu) => s.vergleiche(basis, neu)))
  ipcMain.handle('pakete:setzeFaelligAus', sicher((schluessel, aus) => s.setzeFaelligAus(schluessel, aus)))
  ipcMain.handle('pakete:bilanz', sicher((quartal) => s.bilanz(quartal)))
  // `gespeichert: false`: Das Fenster behält seine alten Haken, bis der Tresor offen ist.
  ipcMain.handle('pakete:migriere', sicher((erledigt) => s.migriere(erledigt), { ok: true, migriert: false, gespeichert: false }))
  ipcMain.handle('pakete:sichere', sicher(() => s.sichere()))
  ipcMain.handle('pakete:nurImArbeitsspeicher', sicher(() => s.nurImArbeitsspeicher()))
  ipcMain.handle('pakete:loescheAlle', sicher(() => s.loescheAlle()))
  return s
}

module.exports = { richtePaketeEin }
