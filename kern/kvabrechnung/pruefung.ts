import { leistungstage } from './leistungstage'
import { verschiebeQuartal } from './quartal'
import { REGELN, giltIm, type Bestand, type Treffer } from './regeln'
import { STANDARDPROFIL, giltFuer, mitRegion, type Profil } from '../produkt/regionen'
import { gestrichen } from '../ziffernvorschlag/ebmzeiten'
import type { Dateiinhalt, Fall, Hinweis, Personenname, Quartal } from './typen'

/**
 * Führt die gelesenen Dateien zusammen und wendet das Regelwerk an.
 *
 * Läuft im Browser, wie der Parser: Hier liegen Diagnosen und Leistungstage
 * im Speicher, und heraus kommen nur `Hinweis`e (siehe `typen.ts`).
 */

export interface Gesamtbestand extends Bestand {
  quartale: Quartal[]
  namen: Map<string, Personenname>
  anzahlFaelle: number
  uebersprungen: number
  warnungen: string[]
  /** Ärzte aus den Köpfen der Dateien: LANR → Name (leer, wenn die Datei keinen nennt). */
  aerzte: Map<string, string>
}

/**
 * Baut aus mehreren Dateien einen Bestand.
 *
 * ── Dasselbe Quartal in zwei Dateien ────────────────────────────────────────
 * Für das laufende Quartal entsteht bei jeder Optimierung eine neue Datei, und
 * im Ordner liegen dann mehrere Stände. Zusammenzählen wäre falsch — jede
 * Ziffer stünde doppelt da. Es gewinnt je Quartal die Datei, die ZULETZT
 * übergeben wurde; die Oberfläche sortiert dafür nach Änderungsdatum und nennt
 * die verdrängten Dateien beim Namen.
 */
export function baueBestand(dateien: readonly Dateiinhalt[]): Gesamtbestand {
  const jeQuartal = new Map<Quartal, Map<string, Fall>>()
  const namen = new Map<string, Personenname>()
  const aerzte = new Map<string, string>()
  const warnungen: string[] = []
  let uebersprungen = 0

  for (const datei of dateien) {
    uebersprungen += datei.uebersprungen
    warnungen.push(...datei.warnungen)
    for (const [nummer, name] of datei.namen) namen.set(nummer, name.geburtsdatum || !namen.get(nummer)?.geburtsdatum ? name : { ...name, geburtsdatum: namen.get(nummer)!.geburtsdatum })
    for (const [lanr, name] of datei.aerzte ?? []) if (name || !aerzte.has(lanr)) aerzte.set(lanr, name)

    // Erst leeren, dann füllen: Die spätere Datei ERSETZT das Quartal.
    for (const quartal of datei.quartale) jeQuartal.set(quartal, new Map())
    for (const fall of datei.faelle) jeQuartal.get(fall.quartal)?.set(fall.patientennummer, fall)
  }

  let anzahlFaelle = 0
  for (const faelle of jeQuartal.values()) anzahlFaelle += faelle.size

  return {
    quartale: [...jeQuartal.keys()].sort(),
    namen,
    aerzte,
    anzahlFaelle,
    uebersprungen,
    warnungen,
    fall: (patientennummer, quartal) => jeQuartal.get(quartal)?.get(patientennummer),
    istGeladen: (quartal) => jeQuartal.has(quartal),
    faelleIm: (quartal) => [...(jeQuartal.get(quartal)?.values() ?? [])],
  }
}

/**
 * Das Quartal, das das Programm prüft: immer das jüngste geladene. Alle
 * älteren sind Vorgeschichte — sie machen die Regeln genauer, bekommen aber
 * selbst keine Vorschläge mehr: An einem abgeschlossenen Quartal lässt sich
 * nichts mehr ändern.
 */
export function juengstesQuartal(quartale: readonly Quartal[]): Quartal | null {
  return quartale.length > 0 ? [...quartale].sort().at(-1)! : null
}

/** Welche der drei Vorquartale fehlen? Erst mit allen dreien (vier Quartale im Ganzen) urteilen die zurückblickenden Regeln sicher. */
export function fehlendeVorquartale(bestand: Pick<Bestand, 'istGeladen'>, quartal: Quartal): Quartal[] {
  return [3, 2, 1].map((zurueck) => verschiebeQuartal(quartal, -zurueck)).filter((q) => !bestand.istGeladen(q))
}

export function hinweisschluessel(regel: string, patientennummer: string, quartal: Quartal, gop: string): string {
  return `${regel}|${patientennummer}|${quartal}|${gop}`
}

/**
 * Wendet alle gültigen Regeln auf die gewählten Quartale an.
 *
 * Geprüft werden nur `pruefquartale`; die übrigen geladenen Quartale dienen
 * als Vorgeschichte. Ein abgeschlossenes Quartal noch einmal zu prüfen brächte
 * Hinweise, die niemand mehr umsetzen kann.
 */
export function pruefe(bestand: Bestand, pruefquartale: readonly Quartal[], profil: Profil = STANDARDPROFIL): Hinweis[] {
  // Regionale Daten (Impfziffern, Kontaktkennzeichen) gelten für den Bezirk des Profils.
  return mitRegion(profil.region, () => pruefeImBezirk(bestand, pruefquartale, profil))
}

function pruefeImBezirk(bestand: Bestand, pruefquartale: readonly Quartal[], profil: Profil): Hinweis[] {
  const hinweise = new Map<string, Hinweis>()

  const merke = (regelId: string, patientennummer: string, quartal: Quartal, t: Treffer, fall?: Fall) => {
    const schluessel = hinweisschluessel(regelId, patientennummer, quartal, t.gop)
    hinweise.set(schluessel, {
      // Der Tag, an dem die Ziffer steht oder hingehört — bleibt auf dem Rechner (leistungstage.ts).
      ...(fall ? leistungstage(fall, t.gop, t) : null),
      schluessel,
      regel: regelId,
      patientennummer,
      quartal,
      gop: t.gop,
      punkte: Math.max(0, Math.round(t.punkte)),
      angaben: t.angaben ?? {},
    })
  }

  for (const quartal of pruefquartale) {
    if (!bestand.istGeladen(quartal)) continue
    // Nur, was im eingestellten KV-Bezirk und für die Fachgruppe gilt (kern/produkt/regionen.ts).
    const regeln = REGELN.filter((r) => giltIm(r, quartal) && giltFuer(r.id, profil))
    const faelle = bestand.faelleIm(quartal)

    for (const r of regeln) {
      if (r.pruefe) {
        for (const fall of faelle) {
          for (const t of r.pruefe(fall, bestand)) {
            // Eine Ziffer, die der EBM im Quartal nicht mehr führt, meldet EBM_GESTRICHEN — ein zweiter
            // Hinweis zu ihr (Frist, Ausschluss) wäre gegenstandslos.
            if (r.id !== 'EBM_GESTRICHEN' && r.kategorie !== 'NACHTRAGEN' && r.kategorie !== 'POTENZIAL' && gestrichen(t.gop, quartal)) continue
            merke(r.id, fall.patientennummer, quartal, t, fall)
          }
        }
      }
      if (r.pruefePraxis) {
        for (const t of r.pruefePraxis(quartal, bestand)) merke(r.id, '', quartal, t)
      }
    }
  }

  return [...hinweise.values()]
}
