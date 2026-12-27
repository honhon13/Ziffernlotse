/**
 * Liest aus dem Wortlaut einer EBM-Ziffer, was sich maschinell prüfen lässt:
 * wie oft sie berechnungsfähig ist und neben welchen Ziffern nicht.
 *
 * ── Warum es das gibt ───────────────────────────────────────────────────────
 * Die handgeschriebenen Regeln (`regeln.ts`) decken ab, was in einer
 * Hausarztpraxis häufig ist. Der EBM enthält aber zu fast jeder Ziffer
 * Sätze wie „einmal im Behandlungsfall" oder „nicht neben den
 * Gebührenordnungspositionen …". Dieser Leser macht daraus eine Tabelle für
 * ALLE Ziffern (`ebmregeln.daten.ts`), und zwei allgemeine Regeln prüfen sie.
 *
 * ── Lieber nichts als etwas Falsches ────────────────────────────────────────
 * Ein Satz wird nur übernommen, wenn er vollständig verstanden ist. Enthält er
 * eine Bedingung oder Ausnahme („sofern", „mit Ausnahme", „es sei denn"), oder
 * geht er nach „berechnungsfähig" noch weiter, bleibt er außen vor. Die
 * Tabelle ist deshalb unvollständig — aber was darin steht, steht so im EBM.
 *
 * Aufgerufen wird der Leser nur beim Erzeugen der Daten
 * (`werkzeuge/ebm-legenden.ts`) und in den Tests; die Anwendung lädt die fertige
 * Tabelle.
 */

export type Bezug = 'sitzung' | 'tag' | 'fall' | 'krankheitsfall'

export interface Ebmregel {
  /** Höchstzahl je Bezug, soweit der Wortlaut eine nennt. */
  haeufigkeit: { hoechstens: number; bezug: Exclude<Bezug, 'sitzung'> } | null
  /** Je Bezug: Ziffern (`03370`), Bereiche (`35150-35152`) und Abschnitte (`A:35.2.1`). */
  nicht: Record<Bezug, string[]>
  /** Ziffern, zu denen diese ein Zuschlag ist. */
  zuschlagZu: string[]
}

const ZAHLWORT: Record<string, number> = { einmal: 1, zweimal: 2, dreimal: 3, viermal: 4, fünfmal: 5, sechsmal: 6, achtmal: 8, zehnmal: 10 }
const BEZUGSWORT: [RegExp, Bezug][] = [
  [/im Behandlungsfall/, 'fall'],
  [/am Behandlungstag|an demselben Tag|am selben Tag/, 'tag'],
  [/im Krankheitsfall/, 'krankheitsfall'],
  [/in derselben Sitzung/, 'sitzung'],
]
/** Bezüge, die der Leser nicht prüfen kann — ein Satz mit ihnen bleibt außen vor. */
const FREMDER_BEZUG = /Zyklusfall|Arztfall|Betriebsstättenfall|im Quartal der|Kalenderjahr|Lebensjahr|je Bein|je Sitzung|im Zeitraum|innerhalb von/
const VORBEHALT = /sofern|mit Ausnahme|ausgenommen|es sei denn|außer |wenn |soweit |nur dann|abweichend|im Notfall|Höchstwert/

/** `03370, 03372, 35150 bis 35152 und 37711` → `['03370','03372','35150-35152','37711']`. */
function liesZiffernliste(text: string): string[] {
  const teile: string[] = []
  for (const treffer of text.matchAll(/(\d{5})(?: bis (\d{5}))?/g)) {
    teile.push(treffer[2] ? `${treffer[1]}-${treffer[2]}` : treffer[1])
  }
  return teile
}

/** Abschnitte und Kapitel, auf die ein Satz verweist: `A:35.2.1`, `A:30.5`, `K:35`. */
function liesAbschnitte(text: string): string[] {
  const teile: string[] = []
  for (const treffer of text.matchAll(/Abschnitt(?:e|es|s)? ((?:\d{1,2}(?:\.\d+)+(?:, | und | bis | sowie )?)+)/g)) {
    for (const nummer of treffer[1].matchAll(/\d{1,2}(?:\.\d+)+/g)) teile.push(`A:${nummer[0]}`)
  }
  for (const treffer of text.matchAll(/Kapitel(?:s|n)? (\d{1,2})(?![.\d])/g)) teile.push(`K:${treffer[1].padStart(2, '0')}`)
  return teile
}

function trifftZiffer(liste: string[], gop: string): boolean {
  return liste.some((t) => (t.includes('-') ? gop >= t.slice(0, 5) && gop <= t.slice(6) : t === gop))
}

export function leseEbmregel(gop: string, text: string): Ebmregel {
  const regel: Ebmregel = { haeufigkeit: null, nicht: { sitzung: [], tag: [], fall: [], krankheitsfall: [] }, zuschlagZu: [] }

  // ── Zuschlag zu … ─────────────────────────────────────────────────────────
  const zuschlag = /^Zuschlag (?:zu|zur|im Zusammenhang mit) (?:der |den )?Gebührenordnungsposition(?:en)? ((?:\d{5}(?:, | und | oder | bis | sowie )?)+)/.exec(text)
  if (zuschlag) regel.zuschlagZu = liesZiffernliste(zuschlag[1]).filter((t) => !trifftZiffer([t], gop))

  // ── Häufigkeit ────────────────────────────────────────────────────────────
  // (a) Die Abrechnungsbestimmung am Ende der Legende: „… einmal im Behandlungsfall Die Gebührenordnungsposition …"
  //     — oder gefolgt von einer Anmerkung „Die Berechnung der Gebührenordnungsposition … ist … zu dokumentieren"
  //     (seit dem EBM 1/2027 bei vielen Ziffern).
  // (b) Ein eigener Satz: „Die Gebührenordnungsposition X ist im Behandlungsfall höchstens zweimal berechnungsfähig."
  const zahl = '(einmal|zweimal|dreimal|viermal|fünfmal|sechsmal|achtmal|zehnmal)'
  const bezug = '(im Behandlungsfall|am Behandlungstag|im Krankheitsfall)'
  const formen = [
    new RegExp(`(?<!mindestens )(?<!jeweils )(?:höchstens )?${zahl} ${bezug}(?= Die Gebührenordnungsposition| Die Berechnung der Gebührenordnungsposition| Der Höchstwert| Abrechnungs|$)`),
    new RegExp(`Die Gebührenordnungsposition ${gop} ist ${bezug} (?:nur |höchstens )?${zahl} berechnungsfähig\\.`),
    new RegExp(`Die Gebührenordnungsposition ${gop} ist (?:nur |höchstens )?${zahl} ${bezug} berechnungsfähig\\.`),
  ]
  for (const form of formen) {
    const treffer = form.exec(text)
    if (!treffer) continue
    const wort = treffer.slice(1).find((t) => t in ZAHLWORT)
    const wo = treffer.slice(1).find((t) => /^(im|am) /.test(t))
    if (wort && wo) {
      regel.haeufigkeit = { hoechstens: ZAHLWORT[wort], bezug: wo === 'im Behandlungsfall' ? 'fall' : wo === 'am Behandlungstag' ? 'tag' : 'krankheitsfall' }
      break
    }
  }

  // ── Ausschlüsse ───────────────────────────────────────────────────────────
  // Jeder Satz „Die Gebührenordnungsposition 12345 …" für sich — auch der erste, der ohne Punkt
  // auf die Abrechnungsbestimmung folgt.
  for (const satz of text.split(/ (?=Die Gebührenordnungsposition(?:en)? \d{5})/)) {
    const m = /^Die Gebührenordnungsposition(?:en)? ([\d, bisundowe]+?) (?:ist|sind) (.*?)nicht neben (.+?) berechnungsfähig\.(.*)$/.exec(satz)
    if (!m) continue
    const [, subjekt, davor, liste, danach] = m
    // Der Satz muss von DIESER Ziffer handeln und darf nach „berechnungsfähig." nicht weitergehen.
    if (!trifftZiffer(liesZiffernliste(subjekt), gop) || danach.trim() !== '') continue
    if (VORBEHALT.test(davor) || VORBEHALT.test(liste) || FREMDER_BEZUG.test(davor) || FREMDER_BEZUG.test(liste)) continue
    // „… und im Behandlungsfall nicht neben …" — zwei Bezüge in einem Satz: nicht sicher zu trennen.
    if (/nicht neben/.test(liste) && BEZUGSWORT.some(([wort]) => wort.test(liste))) continue

    const wo: Bezug = BEZUGSWORT.find(([wort]) => wort.test(davor))?.[1] ?? 'sitzung'
    const rest = davor.replace(/im Behandlungsfall|am Behandlungstag|an demselben Tag|am selben Tag|im Krankheitsfall|in derselben Sitzung/g, '').trim()
    // Steht vor „nicht neben" noch etwas anderes als der Bezug, ist der Satz nicht der einfache Fall.
    if (rest !== '' && rest !== 'auch') continue

    // Nur Verweise, die sich auflösen lassen: Ziffern, Bereiche, Abschnitte, Kapitel.
    const ohneVerweise = liste
      .replace(/\d{5}/g, '')
      .replace(/\d{1,2}(?:\.\d+)+/g, '')
      .replace(/\b\d{1,2}\b/g, '')
      .replace(/\b(?:der|den|des|die|und|bis|sowie|oder|nicht|neben|Gebührenordnungsposition(?:en)?|Abschnitt(?:e|es|s)?|Kapitel(?:s|n)?)\b/g, '')
      .replace(/[,\s]/g, '')
    if (ohneVerweise !== '') continue

    const ziele = [...liesZiffernliste(liste.replace(/\d{1,2}(?:\.\d+)+/g, '')), ...liesAbschnitte(liste)].filter((t) => t !== gop)
    for (const ziel of ziele) if (!regel.nicht[wo].includes(ziel)) regel.nicht[wo].push(ziel)
  }
  return regel
}

/**
 * Ersetzt Verweise auf Abschnitte und Kapitel durch Ziffernbereiche.
 * `abschnittVon` nennt zu jeder Ziffer des EBM ihren Abschnitt (`35.2.1`).
 * Ein Verweis, zu dem es keine Ziffern gibt, entfällt.
 */
export function loeseVerweise(liste: readonly string[], abschnittVon: ReadonlyMap<string, string>): string[] {
  const ergebnis: string[] = []
  for (const ziel of liste) {
    if (ziel.startsWith('K:')) {
      ergebnis.push(`${ziel.slice(2)}000-${ziel.slice(2)}999`)
      continue
    }
    if (!ziel.startsWith('A:')) {
      ergebnis.push(ziel)
      continue
    }
    const nummer = ziel.slice(2)
    // Nur Ziffern des eigenen Kapitels: Die Abschnitte stammen aus den Überschriften der
    // Gesamtfassung, und wo eine Überschrift unerkannt bleibt, läuft der vorige Abschnitt ins
    // nächste Kapitel weiter. Die ersten zwei Stellen einer Ziffer sind ihr Kapitel.
    const kapitel = nummer.split('.')[0].padStart(2, '0')
    const ziffern = [...abschnittVon]
      .filter(([gop, a]) => gop.startsWith(kapitel) && (a === nummer || a.startsWith(`${nummer}.`)))
      .map(([gop]) => gop)
      .sort()
    if (ziffern.length > 0) ergebnis.push(ziffern.length === 1 ? ziffern[0] : `${ziffern[0]}-${ziffern[ziffern.length - 1]}`)
  }
  return ergebnis
}

/** Eine Zeile der Tabelle: Ziffer, Punkte, Häufigkeit (`1f`, `2t`, `1k`), vier Ausschlusslisten, Zuschlag zu. */
export type Ebmregelzeile = readonly [gop: string, punkte: number | null, haeufigkeit: string, sitzung: string, tag: string, fall: string, krankheitsfall: string, zuschlagZu: string]

export function alsZeile(gop: string, punkte: number | null, regel: Ebmregel, abschnittVon: ReadonlyMap<string, string> = new Map()): Ebmregelzeile {
  const h = regel.haeufigkeit ? `${regel.haeufigkeit.hoechstens}${regel.haeufigkeit.bezug[0]}` : ''
  const liste = (ziele: string[]) => loeseVerweise(ziele, abschnittVon).join(' ')
  return [gop, punkte, h, liste(regel.nicht.sitzung), liste(regel.nicht.tag), liste(regel.nicht.fall), liste(regel.nicht.krankheitsfall), regel.zuschlagZu.join(' ')]
}

/** Hat die Zeile überhaupt einen Inhalt, den eine Regel prüfen könnte? */
export function hatInhalt(zeile: Ebmregelzeile): boolean {
  return zeile.slice(2).some((spalte) => spalte !== '')
}
