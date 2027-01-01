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
  /** In dieser Fassung ist ein Dienst für Updates und Kundenkonto eingerichtet. */
  dienst: boolean
}

/** Ein Stück der Antwort des KI-Lotsen, wie der Hauptprozess es durchreicht (`ki-lokal.cjs`). */
export interface Antwortstueck {
  art: 'status' | 'text' | 'ersetze' | 'ende' | 'fehler'
  text?: string
  vollstaendig?: boolean
  /** Bei `ende`: wie lange die Antwort gedauert hat. */
  sekunden?: number
  meldung?: string
}

/** Der Stand des Sprachmodells auf diesem Rechner. */
export interface KiStand {
  zustand: 'fehlt' | 'laedt' | 'bereit' | 'fehler'
  geladen: number
  gesamt: number
  prozent: number
  modell: string
  herkunft: string
  meldung: string | null
  /** Das Modell ist gerade im Arbeitsspeicher — die nächste Antwort kommt ohne Start. */
  aktiv: boolean
}

/** Was an das Modell geht: Anweisung samt Angaben (`kern/ziffernvorschlag/lotse.ts`) und das Gespräch. */
export interface Lotsenanfrage {
  system: string
  nachrichten: { rolle: 'nutzer' | 'assistent'; text: string }[]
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
    bilanz(quartal?: string): Promise<{ ok: true; quartale: string[]; bilanz: Bilanz | null; unlesbar: string[]; /** Die LANR dieses Logins, auf die die Bilanz beschränkt ist (leer: ganze Praxis). */ lanr?: string[] } | { ok: false; meldung: string }>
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
  /** Der Arzt dieses Logins mit LANR — einzige Quelle, geprüft im Hauptprozess. Mit Kundenkonto speichert `speichere` am Konto (über den Dienst). */
  aerzte: {
    lade(): Promise<unknown>
    speichere(aerzte: Arzt[]): Promise<{ ok: true; aerzte: Arzt[] } | { ok: false; meldung: string; stelle?: number; feld?: 'name' | 'lanr' | 'umfang' }>
    beiAenderung(hoerer: (aerzte: unknown) => void): void
  }
  programm: {
    sucheAktualisierung(): Promise<'neuer' | 'aktuell' | 'unerreichbar'>
    oeffneDatenordner(): Promise<{ ok: boolean }>
  }
  lizenz: {
    stand(): Promise<Lizenzauskunft>
  }
  konto: {
    stand(): Promise<Kontostand>
    /** Anmeldung mit E-Mail und Passwort (die erste auf diesem Rechner braucht Internet). Ist es ein anderes Konto als bisher, lädt das Fenster danach neu — mit dessen eigenen Daten. */
    anmelden(eingabe: { email: string; passwort: string; neu?: string }): Promise<Kontoergebnis>
    /** Die Willkommensmaske öffnen — mit Internet fragt der Dienst, sonst der lokale Hash. */
    entsperren(eingabe: { passwort: string; neu?: string }): Promise<Kontoergebnis>
    /** Die Maske wieder vorziehen (Inaktivität, „Sperren“). */
    sperren(): Promise<{ ok: true }>
    /** Sofort mit dem Admin-Bereich abgleichen. `erreicht`: Der Dienst hat geantwortet. */
    abgleichen(): Promise<{ erreicht: boolean }>
    /** Schickt einen Code für ein neues Passwort an die Adresse (wenn es sie gibt). */
    code(email: string): Promise<{ ok: boolean; meldung?: string }>
    zuruecksetzen(eingabe: { email: string; code: string; neu: string }): Promise<Kontoergebnis>
    abmelden(): Promise<{ ok: true }>
    /** Abmelden und alles löschen, was dieses Konto auf diesem Rechner gespeichert hat. Das Fenster lädt danach neu. */
    loescheDaten(): Promise<{ ok: boolean; meldung?: string }>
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
  /** Der KI-Lotse — ein Sprachmodell auf diesem Rechner. */
  ki: {
    stand(): Promise<KiStand>
    /** Lädt das Sprachmodell einmal herunter (oder setzt fort). */
    laden(): Promise<{ ok: boolean; meldung?: string }>
    ladenAbbrechen(): Promise<{ ok: boolean }>
    /** Löscht das Sprachmodell vom Rechner. */
    entfernen(): Promise<{ ok: boolean }>
    frage(id: number, anfrage: Lotsenanfrage): Promise<{ ok: boolean }>
    abbrich(id: number): Promise<{ ok: boolean }>
    beiAusgabe(hoerer: (id: number, ausgabe: Antwortstueck) => void): void
    beiStand(hoerer: (stand: KiStand) => void): void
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
  /** Die Daten dieses Kontos liegen verschlüsselt auf dem Rechner (Schlüssel je Konto). */
  verschluesselt?: boolean
  /** Der Arzt, dem dieses Konto gehört (ein Login, ein Arzt) — `null`, solange keiner eingetragen ist. */
  arzt?: Arzt | null
  /** Andere Konten, die dieser Rechner schon kennt (ohne das angemeldete) — zum Anklicken beim Kontowechsel. */
  weitere?: { email: string; name: string | null }[]
}

export type Kontoergebnis =
  | {
      ok: true
      bezirkGewechselt: string | null
      ohneNetz?: boolean
      /** Ein anderes Konto als bisher: Der Hauptprozess lädt das Fenster neu — mit dessen eigenen Daten. */
      gewechselt?: boolean
      /** Die verschlüsselten Daten des Kontos sind erst jetzt lesbar: Das Fenster lädt sich neu. */
      neuLaden?: boolean
    }
  | { ok: false; meldung: string | null; mussAendern?: boolean; beendet?: boolean }
