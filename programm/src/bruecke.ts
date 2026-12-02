import type { Lizenzstand } from '../../kern/produkt/lizenzstand'
import type { LokalerStand } from '../../kern/ziffernvorschlag/lokal'

/** Was das Fenster über die Lizenz erfährt — den Schlüssel selbst nie. */
export interface Lizenzauskunft extends Lizenzstand {
  /** Der Stand in einem Satz. */
  text: string
  /** Ein Schlüssel ist eingetragen, gilt aber nicht für den eingestellten KV-Bezirk. */
  unpassend: boolean
  /** Diese Fassung des Programms kann Lizenzen prüfen. */
  annahme: boolean
  /** In dieser Fassung ist ein Dienst für Updates und KI eingerichtet. */
  dienst: boolean
}

/** Ein Stück der KI-Antwort, wie der Hauptprozess es durchreicht. */
export interface Antwortstueck {
  art: 'text' | 'suche' | 'quellen' | 'ende' | 'fehler'
  text?: string
  anfrage?: string
  quellen?: { titel: string }[]
  vollstaendig?: boolean
  meldung?: string
}

/** Was das Fenster über `preload.cjs` vom Hauptprozess erreicht — und sonst nichts. */
export interface Bruecke {
  ziffern: {
    lade(): Promise<{ daten: unknown; quelle: 'datei' | 'sicherung' | 'unlesbar' | 'leer' }>
    speichere(daten: LokalerStand): Promise<{ ok: boolean; meldung?: string }>
  }
  abrechnungen: {
    lade(): Promise<{ name: string; geaendert: number; daten: Uint8Array }[]>
    anzahl(): Promise<number>
    speichere(datei: { name: string; geaendert: number; daten: Uint8Array }): Promise<{ ok: boolean; meldung?: string }>
    loesche(namen: string[]): Promise<{ ok: boolean; entfernt: number }>
    loescheAlle(): Promise<{ ok: boolean; entfernt: number }>
  }
  einstellungen: {
    lade(): Promise<unknown>
    speichere(daten: object): Promise<{ ok: boolean }>
  }
  programm: {
    sucheAktualisierung(): Promise<'neuer' | 'aktuell' | 'unerreichbar'>
    oeffneDatenordner(): Promise<{ ok: boolean }>
  }
  lizenz: {
    stand(): Promise<Lizenzauskunft>
    setze(schluessel: string): Promise<{ ok: true; stand: Lizenzauskunft } | { ok: false; meldung: string }>
    entferne(): Promise<{ ok: true; stand: Lizenzauskunft }>
    /** Fragt den Dienst, ob er die Lizenz für die KI annimmt. */
    pruefeKi(): Promise<{ ok: boolean; meldung?: string; eingerichtet?: boolean }>
  }
  meldung: {
    /** Ist ein Dienst eingerichtet, der Meldungen annimmt? */
    verfuegbar(): Promise<boolean>
    /** Ein Bild dieses Fensters (PNG als Daten-Adresse). */
    bildschirmfoto(): Promise<{ ok: true; bild: string } | { ok: false }>
    sende(meldung: {
      art: 'fehler' | 'wunsch'
      text: string
      bild: string | null
      kontakt: string
      umgebung: { ansicht: string; lizenz: string; ebm: string; fenster: string }
    }): Promise<{ ok: true; nr: number } | { ok: false; meldung?: string }>
  }
  ki: {
    frage(id: number, verlauf: { rolle: 'nutzer' | 'assistent'; text: string }[], gruendlich: boolean): Promise<{ ok: boolean }>
    abbrich(id: number): Promise<{ ok: boolean }>
    beiAusgabe(hoerer: (id: number, ausgabe: Antwortstueck) => void): void
  }
}

declare global {
  interface Window {
    ziffernlotse?: Bruecke
  }
}
