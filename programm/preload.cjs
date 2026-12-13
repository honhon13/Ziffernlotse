'use strict'

/**
 * Die Brücke zwischen Fenster und Hauptprozess — bewusst schmal.
 *
 * Das Fenster hat weiter keine Node-Schnittstellen und keine Verbindung nach
 * außen. Es bekommt genau diese Aufrufe:
 *
 *   ziffern    die Einträge der Zifferneingabe lesen und speichern (eine Datei
 *              im Datenordner des Programms)
 *   pakete     CON-Pakete (Versionen) hochladen, aktivieren, vergleichen, laden;
 *              Erledigt-Haken je Version; ausgeblendete Vorschläge der
 *              Fällig-Liste; die Euro-Bilanz eines Quartals
 *   einstellungen  Reihenfolge der Reiter, Startansicht, Darstellung lesen und speichern
 *   aerzte     die Ärzte der Praxis mit LANR lesen und speichern (die einzige
 *              Quelle dafür) und hören, wenn sie sich ändern
 *   programm   nach Updates suchen, den Datenordner im Dateimanager öffnen
 *   lizenz     den Lizenzschlüssel eintragen und entfernen, den Stand erfahren
 *              — lesen kann das Fenster den Schlüssel nicht
 *   konto      mit E-Mail und Passwort anmelden (beim ersten Mal mit neuem
 *              Passwort), Code für ein neues Passwort anfordern, abmelden,
 *              den Stand erfahren und hören, wenn er sich ändert — den
 *              Ausweis des Rechners sieht das Fenster nicht
 *   ki         der KI-Lotse auf diesem Rechner: Stand, Sprachmodell laden oder
 *              entfernen, eine Frage stellen, abbrechen, die Antwort Stück für
 *              Stück hören
 *   meldung    ein Bild dieses Fensters aufnehmen, einen Fehler oder Wunsch senden
 *
 * Was jeder Aufruf annimmt, prüft der Hauptprozess (`dienste.cjs`).
 */

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('ziffernlotse', {
  ziffern: {
    lade: () => ipcRenderer.invoke('ziffern:lade'),
    speichere: (daten) => ipcRenderer.invoke('ziffern:speichere', daten),
  },
  pakete: {
    stand: () => ipcRenderer.invoke('pakete:stand'),
    hochladen: (eingabe) => ipcRenderer.invoke('pakete:hochladen', eingabe),
    aktiviere: (id) => ipcRenderer.invoke('pakete:aktiviere', id),
    kommentiere: (id, text) => ipcRenderer.invoke('pakete:kommentiere', id, text),
    lade: (id) => ipcRenderer.invoke('pakete:lade', id),
    setzeErledigt: (id, schluessel, erledigt) => ipcRenderer.invoke('pakete:setzeErledigt', id, schluessel, erledigt),
    loescheErledigt: (id) => ipcRenderer.invoke('pakete:loescheErledigt', id),
    vergleiche: (basis, neu) => ipcRenderer.invoke('pakete:vergleiche', basis, neu),
    setzeFaelligAus: (schluessel, aus) => ipcRenderer.invoke('pakete:setzeFaelligAus', schluessel, aus),
    bilanz: (quartal) => ipcRenderer.invoke('pakete:bilanz', quartal),
    migriere: (erledigt) => ipcRenderer.invoke('pakete:migriere', erledigt),
    sichere: () => ipcRenderer.invoke('pakete:sichere'),
    nurImArbeitsspeicher: () => ipcRenderer.invoke('pakete:nurImArbeitsspeicher'),
    loescheAlle: () => ipcRenderer.invoke('pakete:loescheAlle'),
  },
  einstellungen: {
    lade: () => ipcRenderer.invoke('einstellungen:lade'),
    speichere: (daten) => ipcRenderer.invoke('einstellungen:speichere', daten),
  },
  aerzte: {
    lade: () => ipcRenderer.invoke('aerzte:lade'),
    speichere: (aerzte) => ipcRenderer.invoke('aerzte:speichere', aerzte),
    beiAenderung: (hoerer) => {
      ipcRenderer.on('aerzte:geaendert', (_ereignis, aerzte) => hoerer(aerzte))
    },
  },
  programm: {
    sucheAktualisierung: () => ipcRenderer.invoke('programm:sucheAktualisierung'),
    oeffneDatenordner: () => ipcRenderer.invoke('programm:oeffneDatenordner'),
  },
  lizenz: {
    stand: () => ipcRenderer.invoke('lizenz:stand'),
  },
  konto: {
    stand: () => ipcRenderer.invoke('konto:stand'),
    anmelden: (eingabe) => ipcRenderer.invoke('konto:anmelden', eingabe),
    entsperren: (eingabe) => ipcRenderer.invoke('konto:entsperren', eingabe),
    sperren: () => ipcRenderer.invoke('konto:sperren'),
    abgleichen: () => ipcRenderer.invoke('konto:abgleichen'),
    code: (email) => ipcRenderer.invoke('konto:code', email),
    zuruecksetzen: (eingabe) => ipcRenderer.invoke('konto:zuruecksetzen', eingabe),
    abmelden: () => ipcRenderer.invoke('konto:abmelden'),
    loescheDaten: () => ipcRenderer.invoke('konto:loescheDaten'),
    beiAenderung: (hoerer) => {
      ipcRenderer.on('konto:geaendert', () => hoerer())
    },
  },
  meldung: {
    verfuegbar: () => ipcRenderer.invoke('meldung:verfuegbar'),
    bildschirmfoto: () => ipcRenderer.invoke('meldung:bild'),
    sende: (meldung) => ipcRenderer.invoke('meldung:sende', meldung),
  },
  ki: {
    stand: () => ipcRenderer.invoke('ki:stand'),
    laden: () => ipcRenderer.invoke('ki:laden'),
    ladenAbbrechen: () => ipcRenderer.invoke('ki:ladenAbbrechen'),
    entfernen: () => ipcRenderer.invoke('ki:entfernen'),
    frage: (id, anfrage) => ipcRenderer.invoke('ki:frage', id, anfrage),
    abbrich: (id) => ipcRenderer.invoke('ki:abbruch', id),
    beiAusgabe: (hoerer) => {
      ipcRenderer.on('ki:ausgabe', (_ereignis, id, ausgabe) => hoerer(id, ausgabe))
    },
    beiStand: (hoerer) => {
      ipcRenderer.on('ki:stand', (_ereignis, stand) => hoerer(stand))
    },
  },
})
