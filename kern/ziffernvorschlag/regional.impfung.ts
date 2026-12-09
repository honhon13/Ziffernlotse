import type { Regionalziffer } from './regionaltypen'

/**
 * Bausteine für die Impfverzeichnisse der KV-Bezirke (`regional.<bezirk>.ts`).
 *
 * Die Buchstaben hinter einer Impfziffer sind bundesweit gleich (Schutzimpfungs-
 * Richtlinie): A/V erste Dosen, B/W letzte Dosis, R/X Auffrischung, Y erste
 * Dosis bei beruflicher oder Reiseindikation. Nummern und Vergütungen legt
 * jede KV in ihrer Impfvereinbarung selbst fest.
 */

export const REISE = 'berufliche bzw. Reiseindikation'

const DOSIS: Record<string, string> = {
  A: 'erste Dosen bzw. unvollständige Impfserie',
  B: 'letzte Dosis bzw. abgeschlossene Impfung',
  R: 'Auffrischung',
  V: 'erste Dosen bzw. unvollständige Impfserie',
  W: 'letzte Dosis bzw. abgeschlossene Impfung',
  X: 'Auffrischung',
  Y: 'erste Dosen bzw. unvollständige Impfserie',
}

/** [Nummer, Buchstaben („-" = ohne), Bezeichnung, Cent]. */
export type Impfgruppe = readonly [string, string, string, number | null]

/** Eine Zeile je Buchstabe — „89100", „ABR" → 89100A, 89100B, 89100R. */
export function entfalteImpfungen(gruppen: readonly Impfgruppe[]): Regionalziffer[] {
  return gruppen.flatMap(([nummer, buchstaben, titel, preisCent]) =>
    [...buchstaben].map((b) => {
      const buchstabe = b === '-' ? '' : b
      const stufe = DOSIS[buchstabe] ?? ''
      return {
        gop: `${nummer}${buchstabe}`,
        bezeichnung: `Impfung ${titel}${stufe ? ` — ${stufe}` : ''}`,
        preisCent,
        suchtext: `Impfung Schutzimpfung impfen ${titel} ${stufe}`,
      }
    })
  )
}

/** Was nicht dem Schema „Buchstabe = Dosis" folgt: [Ziffer, Bezeichnung, Cent]. */
export function einzelziffern(zeilen: readonly (readonly [string, string, number | null])[]): Regionalziffer[] {
  return zeilen.map(([gop, bezeichnung, preisCent]) => ({ gop, bezeichnung, preisCent, suchtext: `Impfung Schutzimpfung ${bezeichnung}` }))
}

/**
 * ── Der gemeinsame Katalog ──────────────────────────────────────────────────
 * Die Nummern der Schutzimpfungen folgen in allen KVen der Anlage 2 der
 * Schutzimpfungs-Richtlinie; verschieden sind Auswahl und Vergütung. Ein
 * Bezirk nimmt den Katalog, sagt je Preisgruppe, was er zahlt, und lässt weg,
 * was seine Liste nicht führt.
 */
export type Preisgruppe =
  | 'einfach'
  | 'influenza'
  | 'hpv'
  | 'menb'
  | 'menacwy'
  | 'rsv'
  | 'mpox'
  | 'rota'
  | 'chikungunya'
  | 'zweifach'
  | 'dtap'
  | 'mmr'
  | 'tdipv'
  | 'tdap'
  | 'tdapipv'
  | 'mmrv'
  | 'fuenffach'
  | 'sechsfach'

/** [Nummer, Buchstaben, Bezeichnung, Preisgruppe]. */
type Katalogzeile = readonly [string, string, string, Preisgruppe]

export const IMPFKATALOG: readonly Katalogzeile[] = [
  // ── Einfachimpfungen ─────────────────────────────────────────────────────
  ['89135', 'AB', 'Affenpocken (Mpox) — Indikationsimpfung', 'mpox'],
  ['89135', 'VW', `Affenpocken (Mpox) — ${REISE}`, 'mpox'],
  ['89139', 'Y', `Chikungunya — ${REISE}`, 'chikungunya'],
  ['89130', 'VWX', `Cholera — ${REISE}`, 'einfach'],
  ['89136', 'VW', `Dengue — ${REISE}`, 'einfach'],
  ['89100', 'ABR', 'Diphtherie — Standardimpfung, bis 17 Jahre', 'einfach'],
  ['89101', 'ABR', 'Diphtherie — Indikationsimpfung', 'einfach'],
  ['89102', 'ABR', 'Frühsommer-Meningoenzephalitis (FSME) — Indikationsimpfung', 'einfach'],
  ['89102', 'VWX', `Frühsommer-Meningoenzephalitis (FSME) — ${REISE}`, 'einfach'],
  ['89131', 'YX', `Gelbfieber — ${REISE} (nur zugelassene Gelbfieber-Impfstellen)`, 'einfach'],
  ['89103', 'AB', 'Haemophilus influenzae b (Hib) — Standardimpfung, Säuglinge und Kleinkinder', 'einfach'],
  ['89104', 'AB', 'Haemophilus influenzae b (Hib) — Indikationsimpfung', 'einfach'],
  ['89105', 'ABR', 'Hepatitis A — Indikationsimpfung', 'einfach'],
  ['89105', 'VWX', `Hepatitis A — ${REISE}`, 'einfach'],
  ['89106', 'AB', 'Hepatitis B — Standardimpfung, bis 17 Jahre', 'einfach'],
  ['89107', 'ABR', 'Hepatitis B — Indikationsimpfung', 'einfach'],
  ['89107', 'VWX', `Hepatitis B — ${REISE}`, 'einfach'],
  ['89108', 'ABR', 'Hepatitis B — Dialysepatienten', 'einfach'],
  ['89128', 'AB', 'Herpes zoster (Gürtelrose) — Standardimpfung, ab 60 Jahre', 'einfach'],
  ['89129', 'AB', 'Herpes zoster (Gürtelrose) — Indikationsimpfung, ab 18 Jahre', 'einfach'],
  ['89110', 'AB', 'Humane Papillomviren (HPV) — 9 bis 17 Jahre', 'hpv'],
  ['89111', '-', 'Influenza (Grippe) — Standardimpfung, ab 60 Jahre', 'influenza'],
  ['89112', '-', 'Influenza (Grippe) — Indikationsimpfung', 'influenza'],
  ['89112', 'Y', `Influenza (Grippe) — ${REISE}`, 'influenza'],
  ['89134', 'VWX', `Japanische Enzephalitis — ${REISE}`, 'einfach'],
  ['89113', 'AB', 'Masern — Standardimpfung, Kinder ab 11 Monaten', 'einfach'],
  ['89113', '-', 'Masern — Standardimpfung, Erwachsene', 'einfach'],
  ['89113', 'VW', `Masern — ${REISE}`, 'einfach'],
  ['89115', 'ABR', 'Meningokokken — Indikationsimpfung', 'einfach'],
  ['89115', 'VWX', `Meningokokken — ${REISE}`, 'einfach'],
  ['89116', 'AB', 'Meningokokken B — Standardimpfung, Kinder', 'menb'],
  ['89140', '-', 'Meningokokken A, C, W, Y — Standardimpfung, 12 bis 14 Jahre (Nachholung bis 24 Jahre)', 'menacwy'],
  ['89118', 'AB', 'Pneumokokken-Konjugatimpfstoff — Standardimpfung, Kinder bis 24 Monate', 'einfach'],
  ['89119', '-', 'Pneumokokken — Standardimpfung, ab 60 Jahre', 'einfach'],
  ['89120', '-', 'Pneumokokken — Indikationsimpfung', 'einfach'],
  ['89120', 'V', `Pneumokokken — ${REISE}`, 'einfach'],
  ['89121', 'ABR', 'Poliomyelitis (Kinderlähmung) — Standardimpfung, bis 17 Jahre', 'einfach'],
  ['89122', 'ABR', 'Poliomyelitis (Kinderlähmung) — Indikationsimpfung', 'einfach'],
  ['89122', 'VWX', `Poliomyelitis (Kinderlähmung) — ${REISE}`, 'einfach'],
  ['89137', '-', 'Respiratorische Synzytial-Viren (RSV) — Standardimpfung, ab 75 Jahre', 'rsv'],
  ['89138', '-', 'Respiratorische Synzytial-Viren (RSV) — Indikationsimpfung, ab 60 Jahre', 'rsv'],
  ['89127', 'AB', 'Rotavirus', 'rota'],
  ['89124', 'ABR', 'Tetanus (Wundstarrkrampf)', 'einfach'],
  ['89132', 'VWX', `Tollwut — ${REISE}`, 'einfach'],
  ['89133', 'Y', `Typhus (Injektion) — ${REISE}`, 'einfach'],
  ['89133', 'VW', `Typhus (oral) — ${REISE}`, 'einfach'],
  ['89125', 'AB', 'Varizellen (Windpocken) — Standardimpfung, bis 17 Jahre', 'einfach'],
  ['89126', 'AB', 'Varizellen (Windpocken) — Indikationsimpfung', 'einfach'],
  ['89126', 'VW', `Varizellen (Windpocken) — ${REISE}`, 'einfach'],
  // ── Kombinationen ────────────────────────────────────────────────────────
  ['89201', 'ABR', 'Diphtherie, Tetanus (Td)', 'zweifach'],
  ['89202', 'ABR', 'Hepatitis A und Hepatitis B (HA-HB)', 'zweifach'],
  ['89202', 'VWX', `Hepatitis A und Hepatitis B (HA-HB) — ${REISE}`, 'zweifach'],
  ['89300', 'AB', 'Diphtherie, Pertussis, Tetanus (DTaP)', 'dtap'],
  ['89301', 'AB', 'Masern, Mumps, Röteln (MMR)', 'mmr'],
  ['89301', 'VW', `Masern, Mumps, Röteln (MMR) — ${REISE}`, 'mmr'],
  ['89302', '-R', 'Diphtherie, Tetanus, Poliomyelitis (Td-IPV)', 'tdipv'],
  ['89303', '-R', 'Diphtherie, Pertussis (Keuchhusten), Tetanus (Tdap)', 'tdap'],
  ['89303', 'Y', `Diphtherie, Pertussis (Keuchhusten), Tetanus (Tdap) — ${REISE}`, 'tdap'],
  ['89400', '-R', 'Diphtherie, Pertussis (Keuchhusten), Tetanus, Poliomyelitis (Tdap-IPV)', 'tdapipv'],
  ['89401', 'AB', 'Masern, Mumps, Röteln, Varizellen (MMRV)', 'mmrv'],
  ['89401', 'VW', `Masern, Mumps, Röteln, Varizellen (MMRV) — ${REISE}`, 'mmrv'],
  ['89500', 'AB', 'Fünffachimpfung: Diphtherie, Pertussis, Tetanus, Poliomyelitis, Hib (DTaP-IPV-Hib)', 'fuenffach'],
  ['89600', 'AB', 'Sechsfachimpfung (DTaP-IPV-Hib-HB)', 'sechsfach'],
]

/**
 * Was eine Preisgruppe kostet: ein Betrag in Cent für alle Buchstaben, oder je
 * Buchstabe (Thüringen zahlt die letzte Dosis höher), `*` für die übrigen.
 * `null`, wo die öffentliche Liste der KV keinen Betrag nennt.
 */
export type Preis = number | null | Readonly<Record<string, number>>

export interface Katalogauswahl {
  preise: Readonly<Record<Preisgruppe, Preis>> | null
  /** Nummern (fünfstellig) oder Ziffern (mit Buchstabe), die die Liste der KV nicht führt. */
  ohne?: readonly string[]
}

function preisFuer(preis: Preis, buchstabe: string): number | null {
  if (preis === null || typeof preis === 'number') return preis
  return preis[buchstabe] ?? preis['*'] ?? null
}

/** Die Impfziffern eines Bezirks aus dem gemeinsamen Katalog. */
export function ausKatalog({ preise, ohne = [] }: Katalogauswahl): Regionalziffer[] {
  const weg = new Set(ohne)
  return IMPFKATALOG.flatMap(([nummer, buchstaben, titel, gruppe]) => {
    if (weg.has(nummer)) return []
    return entfalteImpfungen([[nummer, buchstaben, titel, null]])
      .filter((z) => !weg.has(z.gop))
      .map((z) => ({ ...z, preisCent: preise ? preisFuer(preise[gruppe], z.gop.slice(5)) : null }))
  })
}
