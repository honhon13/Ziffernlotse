'use strict'

/**
 * Die Brücke zwischen Fenster und Hauptprozess — bewusst schmal.
 *
 * Das Fenster hat weiter keine Node-Schnittstellen und keine Verbindung nach
 * außen. Es bekommt genau diese Aufrufe:
 *
 *   ziffern    die Einträge der Zifferneingabe lesen und speichern (eine Datei
 *              im Datenordner des Programms)
 *   abrechnungen   geladene Probeabrechnungen auf diesem Rechner aufbewahren, laden, entfernen
 *   einstellungen  Reihenfolge der Reiter, Startansicht, Darstellung lesen und speichern
 *   programm   nach Updates suchen, den Datenordner im Dateimanager öffnen
 *   lizenz     den Lizenzschlüssel eintragen und entfernen, den Stand erfahren
 *              — lesen kann das Fenster den Schlüssel nicht
 *   ki         eine Frage stellen, abbrechen, die Antwort Stück für Stück hören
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
  abrechnungen: {
    lade: () => ipcRenderer.invoke('abrechnungen:lade'),
    anzahl: () => ipcRenderer.invoke('abrechnungen:anzahl'),
    speichere: (datei) => ipcRenderer.invoke('abrechnungen:speichere', datei),
    loesche: (namen) => ipcRenderer.invoke('abrechnungen:loesche', namen),
    loescheAlle: () => ipcRenderer.invoke('abrechnungen:loescheAlle'),
  },
  einstellungen: {
    lade: () => ipcRenderer.invoke('einstellungen:lade'),
    speichere: (daten) => ipcRenderer.invoke('einstellungen:speichere', daten),
  },
  programm: {
    sucheAktualisierung: () => ipcRenderer.invoke('programm:sucheAktualisierung'),
    oeffneDatenordner: () => ipcRenderer.invoke('programm:oeffneDatenordner'),
  },
  lizenz: {
    stand: () => ipcRenderer.invoke('lizenz:stand'),
    setze: (schluessel) => ipcRenderer.invoke('lizenz:setze', schluessel),
    entferne: () => ipcRenderer.invoke('lizenz:entferne'),
    pruefeKi: () => ipcRenderer.invoke('lizenz:pruefeKi'),
  },
  meldung: {
    verfuegbar: () => ipcRenderer.invoke('meldung:verfuegbar'),
    bildschirmfoto: () => ipcRenderer.invoke('meldung:bild'),
    sende: (meldung) => ipcRenderer.invoke('meldung:sende', meldung),
  },
  ki: {
    frage: (id, verlauf, gruendlich) => ipcRenderer.invoke('ki:frage', id, verlauf, gruendlich),
    abbrich: (id) => ipcRenderer.invoke('ki:abbruch', id),
    beiAusgabe: (hoerer) => {
      ipcRenderer.on('ki:ausgabe', (_ereignis, id, ausgabe) => hoerer(id, ausgabe))
    },
  },
})
