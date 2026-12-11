import { describe, expect, it } from 'vitest'
import { bilanz, lizenzvergleich, richtungVon, type Bilanzversion } from './bilanz'
import type { Vergleichsbefund } from './conpaket'
import { centVon } from './ebm'
import type { Hinweiskategorie } from './typen'

/** Die Euro-Bilanz eines Quartals aus seinen Versionen. Alle Daten erfunden. */

const Q = '2026-4'
const befund = (regel: string, patient: string, gop: string, kategorie: Hinweiskategorie, punkte: number): Vergleichsbefund => ({ schluessel: `${regel}|${patient}|${Q}|${gop}`, regel, gop, patientennummer: patient, quartal: Q, kategorie, punkte })
const version = (nr: number, befunde: Vergleichsbefund[], erledigt: string[] = []): Bilanzversion => ({ id: `paket-${nr}`, bezeichnung: `v0${nr}`, hochgeladen: `2026-11-0${nr}T08:00:00.000Z`, befunde, erledigt: new Set(erledigt) })

const chroniker = befund('CHRONIKER_FEHLT', '1', '03220', 'NACHTRAGEN', 130)
const grippe = befund('IMPFUNG_GRIPPE_MOEGLICH', '2', '89111', 'POTENZIAL', 80)
const doppelt = befund('DOPPELT', '3', '03230', 'ENTFERNEN', 128)
const pruefen = befund('UHRZEIT_FEHLT', '4', '03230', 'PRUEFEN', 128)
const gu = befund('VORSORGE_GESUNDHEITSUNTERSUCHUNG', '5', '01732', 'POTENZIAL', 326)

describe('Euro-Bilanz', () => {
  it('ordnet die Arten der Hinweise einer Richtung zu', () => {
    expect([richtungVon('NACHTRAGEN'), richtungVon('POTENZIAL'), richtungVon('ENTFERNEN'), richtungVon('PRUEFEN')]).toEqual(['mehr', 'mehr', 'vermieden', 'pruefen'])
  })

  it('eine Version: Haken zählen als abgehakt, der Rest ist offen', () => {
    const b = bilanz(Q, [version(1, [chroniker, grippe, doppelt, pruefen], [chroniker.schluessel, doppelt.schluessel, pruefen.schluessel])])
    expect(b.mehr.abgehakt).toEqual({ anzahl: 1, cent: centVon(130, Q) })
    expect(b.mehr.offen).toEqual({ anzahl: 1, cent: centVon(80, Q) })
    expect(b.mehr.bestaetigt.anzahl).toBe(0)
    expect(b.vermieden.abgehakt).toEqual({ anzahl: 1, cent: centVon(128, Q) })
    // „Prüfen" wird gezählt, aber nicht in Euro geführt.
    expect(b.pruefen.abgehakt).toEqual({ anzahl: 1, cent: 0 })
    expect(b.umgesetztCent).toBe(centVon(130, Q))
  })

  it('mehrere Versionen: Was in der jüngsten nicht mehr steht, hat die Datei bestätigt', () => {
    const b = bilanz(Q, [
      // Bewusst verkehrt herum übergeben: Maßgeblich ist der Upload.
      version(2, [grippe, gu], [gu.schluessel]),
      version(1, [chroniker, grippe, doppelt], [chroniker.schluessel]),
    ])
    expect(b.versionen.map((v) => v.bezeichnung)).toEqual(['v01', 'v02'])
    // Chroniker und Doppelte sind weg: bestätigt — mit oder ohne Haken.
    expect(b.mehr.bestaetigt).toEqual({ anzahl: 1, cent: centVon(130, Q) })
    expect(b.vermieden.bestaetigt).toEqual({ anzahl: 1, cent: centVon(128, Q) })
    // Neu in v02 und abgehakt.
    expect(b.mehr.abgehakt).toEqual({ anzahl: 1, cent: centVon(326, Q) })
    // In beiden, ohne Haken.
    expect(b.mehr.offen).toEqual({ anzahl: 1, cent: centVon(80, Q) })
    expect(b.umgesetztCent).toBe(centVon(130, Q) + centVon(326, Q))
  })

  it('ein Haken aus einer früheren Version gilt weiter, solange der Hinweis noch dasteht', () => {
    const b = bilanz(Q, [version(1, [grippe], [grippe.schluessel]), version(2, [grippe])])
    expect(b.mehr.abgehakt.anzahl).toBe(1)
    expect(b.mehr.offen.anzahl).toBe(0)
  })

  it('jeder Hinweis zählt einmal, auch wenn er in allen Versionen steht', () => {
    const b = bilanz(Q, [version(1, [grippe, chroniker]), version(2, [grippe, chroniker]), version(3, [grippe, chroniker])])
    expect(b.mehr.offen.anzahl).toBe(2)
  })

  it('nennt die Regeln mit dem meisten umgesetzten Wert', () => {
    const zweite = befund('CHRONIKER_FEHLT', '6', '03220', 'NACHTRAGEN', 130)
    const b = bilanz(Q, [version(1, [chroniker, zweite, gu, grippe, doppelt], [chroniker.schluessel, zweite.schluessel, gu.schluessel, doppelt.schluessel])])
    expect(b.regeln.map((r) => [r.regel, r.richtung, r.anzahl])).toEqual([
      ['VORSORGE_GESUNDHEITSUNTERSUCHUNG', 'mehr', 1],
      ['CHRONIKER_FEHLT', 'mehr', 2],
      ['DOPPELT', 'vermieden', 1],
    ])
  })

  it('ohne Versionen ist alles null', () => {
    const b = bilanz(Q, [])
    expect(b.umgesetztCent).toBe(0)
    expect(b.versionen).toEqual([])
  })

  it('stellt das zusätzliche Honorar neben den Lizenzpreis des Quartals', () => {
    expect(lizenzvergleich({ umgesetztCent: 120_000 }, 'basis')).toEqual({ tarif: 'basis', angenommen: false, lizenzCent: 15_000, saldoCent: 105_000, faktor: 8 })
    expect(lizenzvergleich({ umgesetztCent: 120_000 }, 'pro')).toMatchObject({ lizenzCent: 24_000, faktor: 5 })
    // Ohne Lizenz (Testzeitraum): Basis als Maß, als Annahme gekennzeichnet.
    expect(lizenzvergleich({ umgesetztCent: 0 }, null)).toEqual({ tarif: 'basis', angenommen: true, lizenzCent: 15_000, saldoCent: -15_000, faktor: null })
  })
})
