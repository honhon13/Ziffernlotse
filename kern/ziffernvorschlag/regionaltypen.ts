/** Eine regionale Abrechnungsnummer (Impfziffer), die nicht im EBM steht. */
export interface Regionalziffer {
  /** Mit Buchstabe, wo es einen gibt: „89100A". */
  gop: string
  bezeichnung: string
  /** `null`, wo das Verzeichnis keinen Betrag nennt. */
  preisCent: number | null
  /** Für die Suche: alles, wonach jemand suchen könnte. */
  suchtext: string
  /** Wo sie steht; ohne Angabe das Verzeichnis des Bezirks (Impfziffern). */
  quelle?: Regionalquelle
}

/** Woher eine regionale Ziffer stammt — für die Fundstelle. */
export interface Regionalquelle {
  name: string
  stand: string
  adresse: string
}

/** Die regionalen Ziffern EINES KV-Bezirks samt Quelle. */
export interface Regionalverzeichnis {
  /** Kennung aus `kern/produkt/regionen.ts`. */
  region: string
  /** Die Fundstelle, ausgeschrieben. */
  quelle: string
  /** Kurz, für Fundstellen in Listen: „Symbolnummernverzeichnis der KVWL". */
  kurzquelle: string
  /** Wie die KV ihre Nummern nennt, vor der Nummer in Fundstellen: „SNR". */
  nummernart: string
  /** Fassung des Verzeichnisses — `null`, solange keines hinterlegt ist. */
  stand: string | null
  /** Wo es öffentlich steht; `null`, wenn nur im Mitgliederbereich der KV. */
  adresse: string | null
  ziffern: readonly Regionalziffer[]
}
