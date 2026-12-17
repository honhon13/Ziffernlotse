/**
 * Das Zeitprofil: Prüfzeiten zusammenzählen und an den Aufgreifgrenzen der
 * Plausibilitätsprüfung messen.
 *
 * ── Die Regel (Richtlinien nach § 106d SGB V) ───────────────────────────────
 * Auffällig ist eine Ärztin mit vollem Versorgungsauftrag, wenn die Summe der
 * Prüfzeiten
 *   · im TAGESPROFIL an mindestens 3 Tagen im Quartal 12 Stunden übersteigt
 *   · oder im QUARTALSPROFIL 780 Stunden übersteigt.
 * Welche Ziffer wohin zählt, steht im Anhang 3 des EBM („Eignung der
 * Prüfzeit"): Leistungen am Tag zählen in beide Profile, Pauschalen nur ins
 * Quartal, delegierbare Leistungen gar nicht.
 *
 * ── Was eine Überschreitung bedeutet ────────────────────────────────────────
 * Keine Kürzung. Sie ist ein Aufgreifkriterium: Die KV sieht dann genauer
 * hin. Was erbracht und dokumentiert ist, bleibt abrechenbar. Die Warnungen
 * hier sollen deshalb informieren, nicht vom Abrechnen abhalten.
 *
 * ── Was hier NICHT gerechnet wird ───────────────────────────────────────────
 * Auf- und Abschläge (Allgemeine Bestimmungen 1.7), die Fußnoten des
 * Anhangs 3 und die Anrechnung von Assistenten. Und: Gezählt wird nur, was hier
 * eingetragen ist, nicht die Abrechnung in InterARZT.
 *
 * Diese Datei rechnet nur — sie läuft im Browser wie auf dem Server.
 */

export type Eignung = 'TAG_UND_QUARTAL' | 'NUR_QUARTAL' | 'KEINE'
export const EIGNUNGEN: readonly Eignung[] = ['TAG_UND_QUARTAL', 'NUR_QUARTAL', 'KEINE']
export const EIGNUNG_TITEL: Record<Eignung, string> = {
  TAG_UND_QUARTAL: 'Tages- und Quartalsprofil',
  NUR_QUARTAL: 'Nur Quartalsprofil',
  KEINE: 'Keine Eignung',
}

/** 12 Stunden. */
export const TAGESGRENZE = 12 * 60
/** 780 Stunden — voller Versorgungsauftrag. */
export const QUARTALSGRENZE = 780 * 60
/** Ab so vielen Tagen über der Tagesgrenze ist das Quartal auffällig. */
export const AUFFAELLIGE_TAGE = 3
/** Ab diesem Anteil einer Grenze wird vorgewarnt. */
export const VORWARNUNG = 0.75
/**
 * Ab diesem Anteil der Grenze wird der Balken ROT — bevor die Grenze erreicht
 * ist. Am Tag sind das 10 Std. 48 Min. von 12 Stunden, im Quartal 702 von 780
 * Stunden: Dann ist noch Luft für etwa eine Stunde am Tag bzw. gut eine Woche
 * im Quartal — genug, um zu reagieren, zu wenig, um es zu übersehen.
 * Gelb beginnt bei `VORWARNUNG` (9 Stunden am Tag, 585 Stunden im Quartal).
 */
export const KRITISCH = 0.9

export interface Zeiteintrag {
  /** `JJJJ-MM-TT`. */
  tag: string
  anzahl: number
  pruefzeitMinuten: number
  eignung: Eignung
}

export const tagesminuten = (e: Zeiteintrag) => (e.eignung === 'TAG_UND_QUARTAL' ? e.anzahl * e.pruefzeitMinuten : 0)
export const quartalsminuten = (e: Zeiteintrag) => (e.eignung === 'KEINE' ? 0 : e.anzahl * e.pruefzeitMinuten)

export type Stufe = 'ruhig' | 'vorwarnung' | 'ueber'

export interface Warnung {
  stufe: 'vorwarnung' | 'ueber'
  text: string
}

export interface Tagesstand {
  tag: string
  /** Zählt ins Tagesprofil. */
  tagesprofil: number
  /** Zählt ins Quartalsprofil. */
  quartalsprofil: number
  eintraege: number
}

export interface Monatsstand {
  /** `JJJJ-MM`. */
  monat: string
  tagesprofil: number
  quartalsprofil: number
  eintraege: number
  /** Der Tag mit dem höchsten Tagesprofil. */
  hoechsterTag: { tag: string; minuten: number } | null
  tageUeberGrenze: number
}

export interface Zeitstand {
  tage: Tagesstand[]
  monate: Monatsstand[]
  /** Summe des Quartalsprofils. */
  quartal: number
  /** Tage, an denen das Tagesprofil über 12 Stunden liegt. */
  tageUeberGrenze: string[]
  /** Das Tagesprofil am Stichtag. */
  heute: number
  /** Hochgerechnetes Quartalsprofil; `null` außerhalb des laufenden Quartals oder ohne Einträge. */
  hochrechnung: number | null
  warnungen: Warnung[]
}

const stunden = (minuten: number) => {
  const gesamt = Math.round(minuten)
  const h = Math.floor(gesamt / 60)
  const m = gesamt % 60
  return m === 0 ? `${h.toLocaleString('de-DE')} Std.` : `${h.toLocaleString('de-DE')} Std. ${m} Min.`
}
/** „16,31 €" */
export const alsEuro = (cent: number) => `${(cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** „4 Std. 12 Min." */
export const alsDauer = stunden

/**
 * Die Farbe eines Fortschrittsbalkens: grün, ab 75 % gelb, ab 90 % rot.
 *
 * Anders als `stufeVon` (für die Texte: „Vorwarnung“, „Grenze überschritten“)
 * wird der Balken schon VOR der Grenze rot — er soll warnen, solange sich
 * noch etwas ändern lässt.
 */
export type Ampel = 'gruen' | 'gelb' | 'rot'
export function ampelVon(wert: number, grenze: number): Ampel {
  return wert >= grenze * KRITISCH ? 'rot' : wert >= grenze * VORWARNUNG ? 'gelb' : 'gruen'
}

export function stufeVon(wert: number, grenze: number): Stufe {
  return wert > grenze ? 'ueber' : wert >= grenze * VORWARNUNG ? 'vorwarnung' : 'ruhig'
}

/** Montag bis Freitag zwischen zwei Tagen, beide eingeschlossen. Feiertage zählen mit — die Rechnung ist eine Näherung. */
export function werktage(von: string, bis: string): number {
  let anzahl = 0
  for (let t = Date.parse(von); t <= Date.parse(bis); t += 86_400_000) {
    const wochentag = new Date(t).getUTCDay()
    if (wochentag >= 1 && wochentag <= 5) anzahl++
  }
  return anzahl
}

/** Die Hochrechnung eines Quartalsprofils auf das Quartalsende — mit den Werktagen, auf denen sie steht. */
export interface Hochrechnung {
  /** Hochgerechnetes Quartalsprofil in Minuten. */
  minuten: number
  /** Werktage vom Quartalsbeginn bis zum Stichtag (vollständig bis, höchstens heute). */
  werktageVergangen: number
  werktageGesamt: number
  /** Bis zu diesem Tag liegen die Leistungen vor. */
  stichtag: string
}

/**
 * Hochgerechnet wird über die Werktage: Was bis zum Stichtag zusammenkam,
 * geteilt durch die vergangenen Werktage, mal alle Werktage des Quartals. Das
 * unterstellt, dass bis zum Stichtag alles vorliegt und der Rest des Quartals
 * so läuft wie der Anfang. Stichtag ist `vollstaendigBis`, aber nie vor dem
 * Quartalsbeginn und nie nach heute.
 *
 * `null` außerhalb des laufenden Quartals oder solange nichts gezählt ist.
 * Dieselbe Rechnung für die Zifferneingabe (`bewerte`) und „Prüfzeiten GKV“.
 */
export function rechneQuartalHoch(minuten: number, beginn: string, ende: string, heute: string, vollstaendigBis: string = heute): Hochrechnung | null {
  const laufend = heute >= beginn && heute <= ende
  if (!laufend || minuten <= 0) return null
  const stichtag = vollstaendigBis < beginn ? beginn : vollstaendigBis > heute ? heute : vollstaendigBis
  const werktageVergangen = werktage(beginn, stichtag)
  if (werktageVergangen <= 0) return null
  const werktageGesamt = werktage(beginn, ende)
  return { minuten: Math.round((minuten / werktageVergangen) * werktageGesamt), werktageVergangen, werktageGesamt, stichtag }
}

/**
 * Bewertet die Einträge EINES Quartals.
 *
 * `beginn`/`ende`: erster und letzter Tag des Quartals. `heute`: liegt er im
 * Quartal, wird hochgerechnet.
 *
 * Hochgerechnet wird über die Werktage: Was bis heute zusammenkam, geteilt
 * durch die vergangenen Werktage, mal alle Werktage des Quartals. Das
 * unterstellt, dass bis heute alles eingetragen ist und der Rest des Quartals
 * so läuft wie der Anfang.
 */
export function bewerte(
  eintraege: readonly Zeiteintrag[],
  beginn: string,
  ende: string,
  heute: string,
  /**
   * Bis zu welchem Tag die Einträge vollständig sind — Standard: heute. Mit
   * einer Probeabrechnung von vorletzter Woche wäre „bis heute" falsch: Die
   * Hochrechnung teilte dann durch Tage, für die noch nichts vorliegt, und
   * fiele zu niedrig aus.
   */
  vollstaendigBis: string = heute,
  /** Grenze des Quartalsprofils in Minuten — 780 Stunden bei vollem Versorgungsauftrag, anteilig bei weniger. */
  quartalsgrenze: number = QUARTALSGRENZE
): Zeitstand {
  const jeTag = new Map<string, Tagesstand>()
  for (const e of eintraege) {
    if (e.tag < beginn || e.tag > ende) continue
    const stand = jeTag.get(e.tag) ?? { tag: e.tag, tagesprofil: 0, quartalsprofil: 0, eintraege: 0 }
    stand.tagesprofil += tagesminuten(e)
    stand.quartalsprofil += quartalsminuten(e)
    stand.eintraege += 1
    jeTag.set(e.tag, stand)
  }
  const tage = [...jeTag.values()].sort((a, b) => b.tag.localeCompare(a.tag))

  const jeMonat = new Map<string, Monatsstand>()
  for (const t of tage) {
    const monat = t.tag.slice(0, 7)
    const stand = jeMonat.get(monat) ?? { monat, tagesprofil: 0, quartalsprofil: 0, eintraege: 0, hoechsterTag: null, tageUeberGrenze: 0 }
    stand.tagesprofil += t.tagesprofil
    stand.quartalsprofil += t.quartalsprofil
    stand.eintraege += t.eintraege
    if (t.tagesprofil > (stand.hoechsterTag?.minuten ?? 0)) stand.hoechsterTag = { tag: t.tag, minuten: t.tagesprofil }
    if (t.tagesprofil > TAGESGRENZE) stand.tageUeberGrenze += 1
    jeMonat.set(monat, stand)
  }
  const monate = [...jeMonat.values()].sort((a, b) => a.monat.localeCompare(b.monat))

  const quartal = tage.reduce((summe, t) => summe + t.quartalsprofil, 0)
  const tageUeberGrenze = tage.filter((t) => t.tagesprofil > TAGESGRENZE).map((t) => t.tag)
  const heuteMinuten = jeTag.get(heute)?.tagesprofil ?? 0

  const laufend = heute >= beginn && heute <= ende
  const hochrechnung = rechneQuartalHoch(quartal, beginn, ende, heute, vollstaendigBis)?.minuten ?? null

  const warnungen: Warnung[] = []
  if (laufend && heuteMinuten > TAGESGRENZE) {
    warnungen.push({ stufe: 'ueber', text: `Heute liegt das Tagesprofil bei ${stunden(heuteMinuten)} — über der Grenze von 12 Stunden.` })
  } else if (laufend && heuteMinuten >= TAGESGRENZE * VORWARNUNG) {
    warnungen.push({
      stufe: 'vorwarnung',
      text: `Heute liegt das Tagesprofil bei ${stunden(heuteMinuten)} — bis zur Grenze von 12 Stunden bleiben ${stunden(TAGESGRENZE - heuteMinuten)}.`,
    })
  }
  if (tageUeberGrenze.length >= AUFFAELLIGE_TAGE) {
    warnungen.push({
      stufe: 'ueber',
      text: `${tageUeberGrenze.length} Tage im Quartal liegen über 12 Stunden. Ab ${AUFFAELLIGE_TAGE} Tagen ist das Tagesprofil auffällig.`,
    })
  } else if (tageUeberGrenze.length > 0) {
    const frei = AUFFAELLIGE_TAGE - tageUeberGrenze.length
    warnungen.push({
      stufe: 'vorwarnung',
      text: `${tageUeberGrenze.length === 1 ? '1 Tag liegt' : `${tageUeberGrenze.length} Tage liegen`} im Quartal über 12 Stunden. Auffällig wird es ab ${AUFFAELLIGE_TAGE} — ${frei === 1 ? 'ein weiterer Tag' : `${frei} weitere Tage`} und die Grenze ist erreicht.`,
    })
  }
  if (quartal > quartalsgrenze) {
    warnungen.push({ stufe: 'ueber', text: `Das Quartalsprofil liegt bei ${stunden(quartal)} — über der Grenze von ${stunden(quartalsgrenze)}.` })
  } else if (hochrechnung !== null && hochrechnung > quartalsgrenze) {
    warnungen.push({
      stufe: 'vorwarnung',
      text: `Hochgerechnet endet das Quartal bei ${stunden(hochrechnung)} — über der Grenze von ${stunden(quartalsgrenze)}.`,
    })
  } else if (quartal >= quartalsgrenze * VORWARNUNG) {
    warnungen.push({
      stufe: 'vorwarnung',
      text: `Das Quartalsprofil liegt bei ${stunden(quartal)} — bis ${stunden(quartalsgrenze)} bleiben ${stunden(quartalsgrenze - quartal)}.`,
    })
  }

  return { tage, monate, quartal, tageUeberGrenze, heute: heuteMinuten, hochrechnung, warnungen }
}

// ── Vorschau: Was ändert eine Auswahl? ───────────────────────────────────────

/** Der Stand, auf den eine Auswahl aufsetzt — ohne die einzelnen Einträge. */
export interface Vorschaubasis {
  tag: string
  /** Tagesprofil des gewählten Tages bisher. */
  tagMinuten: number
  /** Quartalsprofil bisher. */
  quartal: number
  /** Tage über 12 Stunden im Quartal bisher. */
  tageUeber: number
  /** Liegt heute im Quartal des gewählten Tages? Nur dann wird hochgerechnet. */
  laufend: boolean
  werktageVergangen: number
  werktageGesamt: number
  /**
   * Letzter Leistungstag der Probeabrechnung, falls eine geladen ist. Ein
   * neuer Eintrag für einen Tag bis dahin führt den Tag der Datei weiter: Er
   * zählt obendrauf (`verbinde`).
   */
  abgedecktBis?: string | null
  /** Grenze des Quartalsprofils in Minuten; fehlt sie, gelten 780 Stunden. */
  quartalsgrenze?: number
}

export interface Vorschau {
  tagMinuten: number
  quartal: number
  tageUeber: number
  hochrechnung: number | null
  warnungen: Warnung[]
}

/**
 * Rechnet eine Auswahl auf den Stand auf — VOR dem Speichern, damit die
 * Ärztin sieht, was die Auswahl bewirkt, solange sie noch wählen kann.
 */
export function vorschau(basis: Vorschaubasis, posten: readonly Omit<Zeiteintrag, 'tag'>[]): Vorschau {
  const mitTag = posten.map((p) => ({ ...p, tag: basis.tag }))
  const tagMinuten = basis.tagMinuten + mitTag.reduce((s, p) => s + tagesminuten(p), 0)
  const quartal = basis.quartal + mitTag.reduce((s, p) => s + quartalsminuten(p), 0)
  const tageUeber = basis.tageUeber + (basis.tagMinuten <= TAGESGRENZE && tagMinuten > TAGESGRENZE ? 1 : 0)
  const hochrechnung =
    basis.laufend && quartal > 0 && basis.werktageVergangen > 0
      ? Math.round((quartal / basis.werktageVergangen) * basis.werktageGesamt)
      : null

  const warnungen: Warnung[] = []
  if (tagMinuten > TAGESGRENZE) {
    const schonDrueber = basis.tagMinuten > TAGESGRENZE
    const zaehlung = schonDrueber
      ? `Der Tag liegt schon über 12 Stunden; im Quartal ${tageUeber === 1 ? 'ist es 1 solcher Tag' : `sind es ${tageUeber} solche Tage`}`
      : `Es wäre der ${tageUeber}. Tag über 12 Stunden im Quartal`
    warnungen.push({
      stufe: tageUeber >= AUFFAELLIGE_TAGE ? 'ueber' : 'vorwarnung',
      text: `Der Tag läge bei ${stunden(tagMinuten)}. ${zaehlung}. ${
        tageUeber >= AUFFAELLIGE_TAGE ? `Ab ${AUFFAELLIGE_TAGE} Tagen ist das Tagesprofil auffällig.` : `Auffällig wird es ab ${AUFFAELLIGE_TAGE}.`
      }`,
    })
  } else if (tagMinuten >= TAGESGRENZE * VORWARNUNG) {
    warnungen.push({ stufe: 'vorwarnung', text: `Der Tag läge bei ${stunden(tagMinuten)} — bis 12 Stunden bleiben ${stunden(TAGESGRENZE - tagMinuten)}.` })
  }
  const grenze = basis.quartalsgrenze ?? QUARTALSGRENZE
  if (quartal > grenze) {
    warnungen.push({ stufe: 'ueber', text: `Das Quartal läge bei ${stunden(quartal)} — über ${stunden(grenze)}.` })
  } else if (hochrechnung !== null && hochrechnung > grenze) {
    warnungen.push({ stufe: 'vorwarnung', text: `Hochgerechnet endete das Quartal bei ${stunden(hochrechnung)} — über ${stunden(grenze)}.` })
  } else if (quartal >= grenze * VORWARNUNG) {
    warnungen.push({ stufe: 'vorwarnung', text: `Das Quartal läge bei ${stunden(quartal)} — bis ${stunden(grenze)} bleiben ${stunden(grenze - quartal)}.` })
  }
  return { tagMinuten, quartal, tageUeber, hochrechnung, warnungen }
}

// ── Ziffern aus einer Antwort lesen ──────────────────────────────────────────

export interface Ziffernvorschlag {
  gop: string
  bezeichnung: string
  /** `null`: Die Antwort nennt keine Prüfzeit. */
  pruefzeitMinuten: number | null
  eignung: Eignung | null
}

const ZEILE = /^ZIFFER\|(\d{5}[A-Z]?)\|([^|\n]{0,160})\|(\d{1,3}|\?)\|(TQ|Q|K|\?)\s*$/
const KUERZEL: Record<string, Eignung> = { TQ: 'TAG_UND_QUARTAL', Q: 'NUR_QUARTAL', K: 'KEINE' }

/** Ist das eine der Maschinenzeilen, mit denen die Antwort ihre Ziffern meldet? Auch halb angekommene. */
export const istZiffernzeile = (zeile: string) => /^ZIFFER(\||$)/.test(zeile.trim()) || /^ZIFF?E?R?$/.test(zeile.trim())

/**
 * Liest die Ziffern einer Antwort.
 *
 * Das Modell hängt je Vorschlag eine Zeile `ZIFFER|03230|Bezeichnung|10|TQ`
 * an (docs/ziffernvorschlag.md). Fehlen die Zeilen, werden die fett gesetzten
 * Ziffern des Textes genommen — dann ohne Prüfzeit, die trägt die Ärztin ein.
 */
export function leseVorschlaege(text: string): Ziffernvorschlag[] {
  const gefunden = new Map<string, Ziffernvorschlag>()
  for (const roh of text.split('\n')) {
    const treffer = ZEILE.exec(roh.trim())
    if (!treffer || gefunden.has(treffer[1])) continue
    gefunden.set(treffer[1], {
      gop: treffer[1],
      bezeichnung: treffer[2].trim(),
      pruefzeitMinuten: treffer[3] === '?' ? null : Number(treffer[3]),
      eignung: KUERZEL[treffer[4]] ?? null,
    })
  }
  if (gefunden.size > 0) return [...gefunden.values()]

  for (const treffer of text.matchAll(/\*\*(\d{5}[A-Z]?)\*\*\s*[–—-]\s*([^.\n]{0,160})/g)) {
    if (!gefunden.has(treffer[1])) {
      gefunden.set(treffer[1], { gop: treffer[1], bezeichnung: treffer[2].trim(), pruefzeitMinuten: null, eignung: null })
    }
  }
  return [...gefunden.values()]
}

/** Der Text ohne die Maschinenzeilen — so wird er gezeigt, kopiert und im Gespräch weitergeführt. */
export function ohneZiffernzeilen(text: string): string {
  return text
    .split('\n')
    .filter((zeile) => !istZiffernzeile(zeile))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
}

// ── Eine Übernahme prüfen ────────────────────────────────────────────────────

export interface Uebernahmeposten {
  gop: string
  bezeichnung: string
  anzahl: number
  pruefzeitMinuten: number
  eignung: Eignung
}

const ganz = (wert: unknown, von: number, bis: number): wert is number =>
  typeof wert === 'number' && Number.isInteger(wert) && wert >= von && wert <= bis

/**
 * Liest, was der Browser zum Speichern schickt. Unbekannte Felder fallen weg.
 * Der Tag darf höchstens ein Quartal zurück- und nicht vorausliegen: Das
 * Zeitprofil ist ein Arbeitswerkzeug für das laufende Quartal, kein Archiv.
 */
export function leseUebernahme(
  roh: unknown,
  heute: string
): { ok: true; tag: string; posten: Uebernahmeposten[] } | { ok: false; meldung: string } {
  const { tag, posten } = (roh ?? {}) as { tag?: unknown; posten?: unknown }
  if (typeof tag !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(tag) || Number.isNaN(Date.parse(tag))) {
    return { ok: false, meldung: 'Bitte einen Tag angeben.' }
  }
  if (tag > heute) return { ok: false, meldung: 'Der Tag liegt in der Zukunft.' }
  if (Date.parse(heute) - Date.parse(tag) > 190 * 86_400_000) return { ok: false, meldung: 'Der Tag liegt zu weit zurück.' }
  if (!Array.isArray(posten) || posten.length === 0) return { ok: false, meldung: 'Bitte mindestens eine Ziffer auswählen.' }
  if (posten.length > 20) return { ok: false, meldung: 'Zu viele Ziffern auf einmal.' }

  const gelesen: Uebernahmeposten[] = []
  for (const eintrag of posten) {
    const p = (eintrag ?? {}) as Record<string, unknown>
    if (typeof p.gop !== 'string' || !/^\d{5}[A-Z]?$/.test(p.gop)) return { ok: false, meldung: 'Eine Ziffer ist nicht lesbar.' }
    if (!ganz(p.anzahl, 1, 200)) return { ok: false, meldung: `Bitte die Anzahl für ${p.gop} prüfen (1 bis 200).` }
    if (!ganz(p.pruefzeitMinuten, 0, 600)) return { ok: false, meldung: `Bitte die Prüfzeit für ${p.gop} angeben (0 bis 600 Minuten).` }
    if (!EIGNUNGEN.includes(p.eignung as Eignung)) return { ok: false, meldung: `Bitte für ${p.gop} angeben, in welches Profil die Zeit zählt.` }
    gelesen.push({
      gop: p.gop,
      bezeichnung: typeof p.bezeichnung === 'string' ? p.bezeichnung.trim().slice(0, 160) : '',
      anzahl: p.anzahl,
      pruefzeitMinuten: p.pruefzeitMinuten,
      eignung: p.eignung as Eignung,
    })
  }
  return { ok: true, tag, posten: gelesen }
}
