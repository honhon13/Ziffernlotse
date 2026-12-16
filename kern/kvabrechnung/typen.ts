/**
 * Datentypen der KV-Abrechnungsprüfung (docs/kv-abrechnung.md).
 *
 * ── Zwei Welten, die sich nicht berühren ────────────────────────────────────
 * `Fall`, `Leistung` und `Diagnose` entstehen im Browser aus der
 * Probeabrechnung (.CON) und verlassen ihn nie: Sie tragen Diagnosen,
 * Geburtsdaten und Leistungstage. `Hinweis` ist das Einzige, was an den Server
 * geht — und er trägt davon nichts: nur die Patientennummer aus InterARZT, das
 * Quartal, die Ziffer und die Regel, die angeschlagen hat.
 *
 * Wer `Hinweis` um ein Feld erweitert, erweitert das, was über Patienten in
 * der Datenbank steht. Das ist eine Datenschutzentscheidung und keine
 * Formsache.
 */

/** Ein Quartal als `JJJJ-Q`, z. B. `2026-4`. Sortiert als Text richtig. */
export type Quartal = string

export interface Leistung {
  /** Leistungstag als `JJJJ-MM-TT`. */
  datum: string
  /** Die Ziffer, wie sie in der Datei steht — mit Zusatzbuchstabe (`03220H`). */
  gop: string
  /** Multiplikator (Feld 5005), sonst 1. InterARZT schreibt stattdessen jede Leistung einzeln. */
  anzahl: number
  /** Feld 5003 ist gefüllt: Betriebsstätte des Facharztes, an den vermittelt wurde (zur 03008). */
  vermittelt?: boolean
  /** Feld 5010 ist gefüllt: Chargennummer des Impfstoffs. */
  charge?: boolean
  /** Feld 5099: lebenslange Arztnummer dessen, der die Leistung erbracht hat. */
  lanr?: string
  /** Feld 5006 (Uhrzeit, `HHMM`): Die KV verlangt sie, wenn am selben Tag mehrere Arzt-Patienten-Kontakte stattfanden. Bleibt im Browser. */
  uhrzeit?: string
}

export interface Diagnose {
  icd: string
  /** Diagnosensicherheit: G gesichert, V Verdacht, Z Zustand nach, A Ausschluss. */
  sicherheit: string | null
  dauerdiagnose: boolean
}

/**
 * Ein Behandlungsfall: eine Person in einem Quartal.
 *
 * Mehrere Scheine derselben Person im selben Quartal werden zusammengeführt.
 * Das ist die Sicht des EBM („im Behandlungsfall") — mit einer Ungenauigkeit:
 * Wechselt jemand im Quartal die Krankenkasse, sind es abrechnungstechnisch
 * zwei Fälle. `kostentraeger` hält deshalb fest, wie viele es waren, und die
 * Regeln, denen das etwas ausmacht, halten sich dann zurück.
 */
export interface Fall {
  patientennummer: string
  quartal: Quartal
  /** `JJJJ-MM-TT` oder `null`. Bleibt im Browser. */
  geburtsdatum: string | null
  geschlecht: string | null
  /** Unterschiedliche Kostenträgerkennungen der zusammengeführten Scheine. */
  kostentraeger: string[]
  scheine: number
  leistungen: Leistung[]
  diagnosen: Diagnose[]
}

/** Name zu einer Patientennummer — nur im Arbeitsspeicher des Browsers. */
export interface Personenname {
  name: string
  vorname: string
  /** Die Patientennummer aus der Datei — für die Anzeige neben dem Pseudonym. */
  nummer?: string
  /** Geburtsdatum (JJJJ-MM-TT, Feld 3103) — unterscheidet Personen gleichen Namens. */
  geburtsdatum?: string
}

export interface Dateiinhalt {
  /** Quartale, zu denen die Datei Scheine enthält. */
  quartale: Quartal[]
  faelle: Fall[]
  namen: Map<string, Personenname>
  /** Scheine, die übersprungen wurden (Notfall, Belegarzt, ohne Patientennummer). */
  uebersprungen: number
  /** Auffälligkeiten beim Lesen, für die Anzeige — ohne Patientenbezug. */
  warnungen: string[]
  /** Ärzte aus dem Kopf der Datei (Satzart besa: 0212 LANR, 0220 Vorname, 0221 Name). */
  aerzte?: Map<string, string>
}

export type Hinweiskategorie = 'NACHTRAGEN' | 'ENTFERNEN' | 'PRUEFEN' | 'POTENZIAL'

/**
 * Zahlen, die den Hinweistext füllen. Bewusst eng: nur Zählwerte und ein
 * Bezugsquartal. Kein Freitext, keine Diagnose, kein Datum eines Besuchs.
 */
export interface Hinweisangaben {
  /** Wie oft die Ziffer im Fall steht bzw. wie viele Gespräche es praxisweit sind. */
  anzahl?: number
  /** Tage mit dokumentierter Leistung im Quartal. */
  tage?: number
  /** In wie vielen der letzten vier Quartale es einen Fall gab. */
  quartale?: number
  /** Praxisweite Regeln: Zahl der Behandlungsfälle bzw. der Fälle mit 03100. */
  faelle?: number
  /** Praxisweite Regeln: zulässige Höchstzahl. */
  grenze?: number
  /** Das Quartal, auf das sich der Hinweis bezieht (z. B. das Vorquartal). */
  bezug?: Quartal
  /** Eine zweite Ziffer, mit der die erste kollidiert. */
  neben?: string
}

/** Das, was den Browser verlässt. Siehe Kopfkommentar. */
export interface Hinweis {
  /** `regel|patientennummer|quartal|gop` — die Identität über Läufe hinweg. */
  schluessel: string
  regel: string
  /** Leer bei praxisweiten Hinweisen. */
  patientennummer: string
  quartal: Quartal
  /** Die Ziffer ohne Zusatzbuchstabe. */
  gop: string
  /** Bewertung in Punkten; bei „Entfernen" der gefährdete Betrag. */
  punkte: number
  angaben: Hinweisangaben
  /**
   * Die Leistungstage (`JJJJ-MM-TT`), an denen die Ziffer zu korrigieren ist —
   * siehe `leistungstage.ts`. Nur dort vorhanden, wo die Datei gelesen wurde;
   * an den Server gehen sie nicht und in der Datenbank stehen sie nicht.
   */
  tage?: string[]
  /** `ziffer`: Dort steht sie. `eintragen`: Sie fehlt und gehört an diesen Tag. `offen`: Sie fehlt, ihr Tag steht nicht fest — die Tage kommen in Frage. */
  tagbezug?: 'ziffer' | 'eintragen' | 'offen'
}

/**
 * Praxisweite Zählwerte eines Quartals — für die Übersicht.
 *
 * Reine Summen über alle Fälle: wie viele Behandlungsfälle, wie viele
 * Hausbesuche, wie viele Impfungen. Kein Wert lässt sich einer Person
 * zuordnen. Sie gehen mit dem Prüflauf an den Server, damit die Übersicht an
 * jedem Arbeitsplatz steht.
 */
export interface Kennzahlen {
  /** Behandlungsfälle mit mindestens einem Kontakttag. */
  faelle: number
  scheine: number
  /** Abgerechnete Gespräche 03230. */
  gespraeche: number
  /** Fälle mit Chronikerpauschale 03220. */
  chroniker: number
  /** Fälle mit Versorgungspauschale 03100. */
  versorgungspauschalen: number
  /** Punkte der hier bewerteten Pauschalen und Gespräche — eine Teilsumme. */
  pauschalenPunkte: number
  // Zählwerte der Kriterien der Vorhaltepauschale (`vorhaltepauschale.ts`).
  besuche: number
  geriatrie: number
  pflegeheim: number
  impfungen: number
  kleinchirurgie: number
  ultraschall: number
  basisdiagnostik: number
  video: number
}
