'use strict'

/**
 * Die Lizenz im Hauptprozess: merken, prüfen, Auskunft geben.
 *
 * Die Regeln stehen in `kern/produkt/lizenz.ts` (hier über `erzeugt/kern.cjs`).
 * Diese Datei kümmert sich nur um das Aufbewahren:
 *
 *   lizenz.json im Datenordner des Programms
 *     ersterStart  der Tag, an dem das Programm zum ersten Mal lief — Beginn
 *                  des Testzeitraums
 *     zuletzt      der späteste Tag, den das Programm gesehen hat. Steht die
 *                  Uhr des Rechners davor, zählt dieser Tag: Zurückstellen
 *                  verlängert nichts.
 *     schluessel   der eingetragene Lizenzschlüssel
 *
 * Geprüft wird ohne jede Verbindung. Der Schlüssel verlässt den Rechner nur
 * als Ausweis für die KI-Frage (`dienste.cjs`) — und nur, wenn die Lizenz die
 * KI enthält — und mit einer Fehlermeldung, die die Praxis selbst abschickt.
 */

const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const kern = require('./erzeugt/kern.cjs')

// Nur im Entwicklungslauf (nie im installierten Programm): Die Probe im Bau stellt sich mit einem
// eigenen Schlüsselpaar Lizenzen aus und nennt hier dessen öffentlichen Teil.
const OEFFENTLICH = !app.isPackaged && process.env.ZL_PROBE_OEFFENTLICH ? [process.env.ZL_PROBE_OEFFENTLICH] : kern.LIZENZ_OEFFENTLICH

const TAG = /^\d{4}-\d{2}-\d{2}$/
const datei = () => path.join(app.getPath('userData'), 'lizenz.json')

function lies() {
  try {
    const roh = JSON.parse(fs.readFileSync(datei(), 'utf8'))
    return roh && typeof roh === 'object' && !Array.isArray(roh) ? roh : {}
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

/** Der gemerkte Stand, um heute ergänzt. Schreibt nur, wenn sich etwas geändert hat. */
function merkzettel(jetzt = Date.now()) {
  const merk = lies()
  const heute = kern.alsTag(jetzt)
  const ersterStart = typeof merk.ersterStart === 'string' && TAG.test(merk.ersterStart) ? merk.ersterStart : heute
  const zuletzt = typeof merk.zuletzt === 'string' && TAG.test(merk.zuletzt) && merk.zuletzt > heute ? merk.zuletzt : heute
  const schluessel = typeof merk.schluessel === 'string' && merk.schluessel.length <= 2000 ? merk.schluessel : null
  if (merk.ersterStart !== ersterStart || merk.zuletzt !== zuletzt) schreibe({ ersterStart, zuletzt, ...(schluessel ? { schluessel } : {}) })
  return { ersterStart, heute: zuletzt, schluessel }
}

/** Was gilt heute für den eingestellten KV-Bezirk? Das bekommt auch das Fenster zu sehen. */
function lizenzstand(region, jetzt = Date.now()) {
  const merk = merkzettel(jetzt)
  const lizenz = merk.schluessel ? kern.pruefeSchluessel(merk.schluessel, OEFFENTLICH) : null
  const stand = kern.bewerte({ lizenz, ersterStart: merk.ersterStart, heute: merk.heute, region })
  return {
    ...stand,
    text: kern.standtext(stand),
    // Ein Schlüssel ist eingetragen, gilt aber nicht für diesen Bezirk (oder ist mit einem abgelösten Schlüssel unterschrieben).
    unpassend: merk.schluessel !== null && stand.nr === null,
    // Solange kein öffentlicher Schlüssel im Programm steckt, lässt sich keine Lizenz eintragen.
    annahme: OEFFENTLICH.length > 0,
  }
}

function setzeLizenz(eingabe, region) {
  if (typeof eingabe !== 'string' || eingabe.trim() === '') return { ok: false, meldung: 'Bitte den Lizenzschlüssel einfügen (er beginnt mit ZL1-).' }
  if (OEFFENTLICH.length === 0) return { ok: false, meldung: 'Diese Fassung des Programms nimmt noch keine Lizenzen an. Bitte das Programm aktualisieren.' }
  const schluessel = kern.normalisiere(eingabe)
  const lizenz = kern.pruefeSchluessel(schluessel, OEFFENTLICH)
  if (!lizenz) return { ok: false, meldung: 'Der Lizenzschlüssel ist unvollständig oder nicht echt. Bitte vollständig einfügen — von „ZL1-" bis zum letzten Zeichen.' }
  const merk = merkzettel()
  const stand = kern.bewerte({ lizenz, ersterStart: merk.ersterStart, heute: merk.heute, region })
  if (stand.nr === null) return { ok: false, meldung: 'Diese Lizenz gilt für einen anderen KV-Bezirk als den eingestellten.' }
  if (stand.zustand === 'abgelaufen') return { ok: false, meldung: `Diese Lizenz ist am ${stand.bis.slice(8, 10)}.${stand.bis.slice(5, 7)}.${stand.bis.slice(0, 4)} abgelaufen. Bitte den Schlüssel der Verlängerung eintragen.` }
  if (!schreibe({ ersterStart: merk.ersterStart, zuletzt: merk.heute, schluessel })) return { ok: false, meldung: 'Die Lizenz ließ sich nicht speichern. Ist der Datenordner des Programms schreibbar?' }
  return { ok: true, stand: lizenzstand(region) }
}

/**
 * Ein Schlüssel vom Dienst (Anmeldung mit Kundenkonto): nur die Unterschrift
 * wird geprüft. Ob er heute gilt und für welchen Bezirk, zeigt danach der Stand
 * — auch ein abgelaufener Schlüssel wird verwahrt, damit das Programm sagt, warum.
 */
function uebernimmSchluessel(eingabe) {
  if (typeof eingabe !== 'string') return { ok: false, meldung: 'Der Dienst hat keinen Lizenzschlüssel geschickt.' }
  if (OEFFENTLICH.length === 0) return { ok: false, meldung: 'Diese Fassung des Programms nimmt noch keine Lizenzen an. Bitte das Programm aktualisieren.' }
  const schluessel = kern.normalisiere(eingabe)
  const lizenz = kern.pruefeSchluessel(schluessel, OEFFENTLICH)
  if (!lizenz) return { ok: false, meldung: 'Der Lizenzschlüssel vom Dienst passt nicht zu dieser Fassung des Programms. Bitte das Programm aktualisieren.' }
  const merk = merkzettel()
  const neu = merk.schluessel !== schluessel
  if (neu && !schreibe({ ersterStart: merk.ersterStart, zuletzt: merk.heute, schluessel })) return { ok: false, meldung: 'Die Lizenz ließ sich nicht speichern. Ist der Datenordner des Programms schreibbar?' }
  return { ok: true, neu, regionen: lizenz.regionen }
}

function entferneLizenz(region) {
  const merk = merkzettel()
  schreibe({ ersterStart: merk.ersterStart, zuletzt: merk.heute })
  return { ok: true, stand: lizenzstand(region) }
}

/** Der Ausweis für die KI-Frage — nur, wenn die Lizenz heute gilt und die KI enthält. */
function kiAusweis(region) {
  const merk = merkzettel()
  return merk.schluessel && lizenzstand(region).ki ? merk.schluessel : null
}

/**
 * Der Ausweis zu einer Fehlermeldung: der eingetragene Schlüssel, sofern er echt ist — gleich welcher Tarif
 * und ob er noch gilt. Er ordnet die Meldung beim Anbieter der Lizenz zu; ohne ihn geht sie ohne Absender.
 */
function meldeAusweis() {
  const merk = merkzettel()
  return merk.schluessel && kern.pruefeSchluessel(merk.schluessel, OEFFENTLICH) ? merk.schluessel : null
}

module.exports = { lizenzstand, setzeLizenz, uebernimmSchluessel, entferneLizenz, kiAusweis, meldeAusweis }
