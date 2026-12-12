import type { Lizenzstand } from '../../kern/produkt/lizenzstand'
import type { LokalerStand } from '../../kern/ziffernvorschlag/lokal'
import type { Arzt } from '../../kern/kvabrechnung/arztnummer'
import type { Bilanz } from '../../kern/kvabrechnung/bilanz'
import type { ConPaket, Vergleichsart, Vergleichszeile } from '../../kern/kvabrechnung/conpaket'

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

/** Versionen und welche aktiv ist. `speichert`: liegen sie auf der Platte oder nur im Arbeitsspeicher? */
export interface Paketstand {
  pakete: ConPaket[]
  aktiv: string | null
  speichert: boolean
  /** In der Fällig-Liste ausgeblendete Vorschläge (`faelligschluessel`). */
  faelligAus: string[]
}

export type Paketantwort = { ok: true; stand: Paketstand } | { ok: false; meldung: string }

export interface Versionsvergleich {
  ok: true
  basis: ConPaket
  neu: ConPaket
  zusammenfassung: Record<Vergleichsart, number>
  /** Wie viele Haken aus der Basis in die neue Version übernommen wurden. */
  uebernommen: number
  zeilen: Vergleichszeile[]
  hinweis: string | null
}

/** Was das Fenster über `preload.cjs` vom Hauptprozess erreicht — und sonst nichts. */
export interface Bruecke {
  ziffern: {
    lade(): Promise<{ daten: unknown; quelle: 'datei' | 'sicherung' | 'unlesbar' | 'leer' }>
    speichere(daten: LokalerStand): Promise<{ ok: boolean; meldung?: string }>
  }
  pakete: {
    stand(): Promise<Paketstand>
    hochladen(eingabe: { dateien: { name: string; geaendert: number; daten: Uint8Array }[]; kommentar: string; aktivieren: boolean }): Promise<{ ok: true; paket: ConPaket; stand: Paketstand } | { ok: false; meldung: string; fehler: string[] }>
    aktiviere(id: string): Promise<Paketantwort>
    kommentiere(id: string, text: string): Promise<Paketantwort>
    /** Eine Version samt Dateien und Erledigt-Haken; ohne ID die aktive. */
    lade(id?: string): Promise<{ ok: true; paket: ConPaket; dateien: { name: string; geaendert: number; daten: Uint8Array }[]; erledigt: string[] } | { ok: false; meldung: string }>
    setzeErledigt(id: string, schluessel: string[], erledigt: boolean): Promise<{ ok: boolean }>
    loescheErledigt(id: string): Promise<{ ok: boolean }>
    vergleiche(basis: string, neu: string): Promise<Versionsvergleich | { ok: false; meldung: string }>
    /** Fällig-Liste: Vorschläge ausblenden (`aus`) oder wieder zeigen — gilt über alle Versionen. */
    setzeFaelligAus(schluessel: string[], aus: boolean): Promise<{ ok: boolean; faelligAus?: string[] }>
    /** Die Euro-Bilanz eines Prüfquartals aus allen seinen Versionen; ohne Quartal das der aktiven. */
    bilanz(quartal?: string): Promise<{ ok: true; quartale: string[]; bilanz: Bilanz | null; unlesbar: string[] } | { ok: false; meldung: string }>
    /** Einmal beim Start: bisherige Probeabrechnungen und Haken als Version v01 übernehmen. */
    migriere(erledigt: string[]): Promise<{ ok: boolean; migriert: boolean; gespeichert: boolean; meldung?: string }>
    sichere(): Promise<{ ok: boolean }>
    nurImArbeitsspeicher(): Promise<{ ok: boolean }>
    loescheAlle(): Promise<{ ok: boolean }>
  }
  einstellungen: {
    lade(): Promise<unknown>
    speichere(daten: object): Promise<{ ok: boolean }>
  }
  /** Die Ärzte der Praxis mit LANR — einzige Quelle, geprüft im Hauptprozess. */
  aerzte: {
    lade(): Promise<unknown>
    speichere(aerzte: Arzt[]): Promise<{ ok: true; aerzte: Arzt[] } | { ok: false; meldung: string; stelle?: number; feld?: 'name' | 'lanr' }>
    beiAenderung(hoerer: (aerzte: unknown) => void): void
  }
  programm: {
    sucheAktualisierung(): Promise<'neuer' | 'aktuell' | 'unerreichbar'>
    oeffneDatenordner(): Promise<{ ok: boolean }>
  }
  lizenz: {
    stand(): Promise<Lizenzauskunft>
    /** Fragt den Dienst, ob er die Lizenz für die KI annimmt. */
    pruefeKi(): Promise<{ ok: boolean; meldung?: string; eingerichtet?: boolean }>
  }
  konto: {
    stand(): Promise<Kontostand>
    /** Erste Anmeldung auf diesem Rechner (braucht Internet). */
    anmelden(eingabe: { email: string; passwort: string; neu?: string }): Promise<Kontoergebnis>
    /** Die Willkommensmaske öffnen — mit Internet fragt der Dienst, sonst der lokale Hash. */
    entsperren(eingabe: { passwort: string; neu?: string }): Promise<Kontoergebnis>
    /** Die Maske wieder vorziehen (Inaktivität, „Sperren“). */
    sperren(): Promise<{ ok: true }>
    /** Sekunden seit der letzten Maus- oder Tastatureingabe am ganzen Rechner (nicht nur in diesem Fenster). */
    leerlauf?(): Promise<number>
    /** Sofort mit dem Admin-Bereich abgleichen. `erreicht`: Der Dienst hat geantwortet. */
    abgleichen(): Promise<{ erreicht: boolean }>
    /** Schickt einen Code für ein neues Passwort an die Adresse (wenn es sie gibt). */
    code(email: string): Promise<{ ok: boolean; meldung?: string }>
    zuruecksetzen(eingabe: { email: string; code: string; neu: string }): Promise<Kontoergebnis>
    abmelden(): Promise<{ ok: true }>
    beiAenderung(hoerer: () => void): void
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

/** Das Kundenkonto, wie das Fenster es sieht — ohne den Ausweis des Rechners. */
export interface Kontostand {
  /** Dieser Bau kennt einen Dienst — sonst gibt es keine Anmeldung. */
  dienst: boolean
  /** Dieser Rechner ist mit einem Kundenkonto angemeldet. */
  angemeldet: boolean
  /** In dieser Sitzung mit dem Passwort geöffnet — sonst zeigt das Fenster die Willkommensmaske. */
  entsperrt: boolean
  email: string | null
  /** Wann der Dienst zuletzt geantwortet hat (ISO). */
  geprueft: string | null
  /** Warum die Anmeldung endete — vom Dienst. */
  hinweis: string | null
}

export type Kontoergebnis =
  | { ok: true; bezirkGewechselt: string | null; ohneNetz?: boolean }
  | { ok: false; meldung: string | null; mussAendern?: boolean; beendet?: boolean }
