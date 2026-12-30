import { CHRONIKER, CHRONIKER_INTENSIV, VERSORGUNGSPAUSCHALE } from '../kvabrechnung/ebm'
import { ausschlussbezug, grundziffer, hoechstzahl, regel, type Tabellenbezug } from '../kvabrechnung/regeln'
import { ebmPreisCent } from './ebmpreise'
import { SYNONYME, alleLegenden, fundstelle, legende, normalisiere, type Legende } from './ebmsuche'
import { ebmZeit } from './ebmzeiten'
import { alsEuro } from './zeitprofil'

/**
 * Was der KI-Lotse zu einer freien Frage WEISS — ohne Sprachmodell.
 *
 * ── Erst nachschlagen, dann formulieren ─────────────────────────────────────
 * Ein kleines Modell, das den EBM aus dem Gedächtnis beantworten soll, erfindet
 * Ziffern. Darum steht vor ihm dieses Nachschlagen: Es erkennt, wonach gefragt
 * wird, und holt die Fakten aus den Daten des Programms — Wortlaut, Höchstzahl,
 * Ausschlüsse, Altersgrenzen, Preis, je mit Fundstelle. Das Modell bekommt nur
 * diese Fakten zu lesen und macht daraus einen Satz. Findet das Nachschlagen
 * nichts, wird das Modell gar nicht erst gefragt.
 *
 * ── Was hier nicht steht ────────────────────────────────────────────────────
 * Kein Wissen aus dem Kopf: Jede Angabe ist aus dem Wortlaut gelesen oder
 * stammt aus einer Regel des Regelwerks. Was sich nicht sicher lesen lässt,
 * fehlt — der Wortlaut steht dann trotzdem dabei.
 */

// ── Altersgrenzen ────────────────────────────────────────────────────────────

/** Ein Altersbereich in vollendeten Lebensjahren, beide Grenzen eingeschlossen. `null`: offen. */
export interface Altersbereich {
  ab: number | null
  bis: number | null
}

export interface Altersangabe extends Altersbereich {
  gop: string
  titel: string
  /** Wie die Grenze in der Quelle steht: „ab 35 Jahren alle drei Jahre". */
  wortlaut: string
  fundstelle: string
}

/**
 * Altersgrenzen aus Richtlinien, die nicht in der Legende stehen, sondern in
 * der Fundstelle einer Regel. Der Text kommt aus der Regel; ein Test hält fest,
 * dass die Zahl dort steht.
 */
export const ALTER_AUS_REGELN: readonly { regel: string; ziffern: readonly string[]; ab: number; wortlaut: string }[] = [
  { regel: 'VORSORGE_GESUNDHEITSUNTERSUCHUNG', ziffern: ['01732'], ab: 35, wortlaut: 'ab 35 Jahren alle drei Jahre' },
  { regel: 'VORSORGE_HAUTKREBS', ziffern: ['01745', '01746'], ab: 35, wortlaut: 'ab 35 Jahren jedes zweite Kalenderjahr' },
  { regel: 'KREBSVORSORGE_MANN_MOEGLICH', ziffern: ['01731'], ab: 45, wortlaut: 'Männer ab 45 Jahren, einmal im Kalenderjahr' },
  { regel: 'IMPFUNG_GRIPPE_MOEGLICH', ziffern: ['89111'], ab: 60, wortlaut: 'Standardimpfung ab 60 Jahren' },
  { regel: 'IMPFUNG_STANDARD_AB_60', ziffern: ['89119', '89128'], ab: 60, wortlaut: 'ab 60' },
  { regel: 'IMPFUNG_STANDARD_AB_60', ziffern: ['89137'], ab: 75, wortlaut: 'RSV ab 75' },
]

/** Kurzer Name einer Ziffer für Listen: ohne „gemäß …" und Klammern, bei Impfziffern ohne die Dosis. */
export function kurztitel(l: Legende): string {
  // „Infusion Obligater Leistungsinhalt - …": Die Überschrift endet, wo der Leistungsinhalt beginnt.
  const roh = l.regional ? l.titel.replace(/ — (?:erste Dosen|letzte Dosis|Auffrischung|Erstimpfung|Zweitimpfung|Drittimpfung).*$/, '') : l.titel.split(/ (?:Obligater|Fakultativer) Leistungsinhalt\b/)[0]
  const kurz = roh.replace(/ nach der Gebührenordnungsposition (?=\d{5})/, ' ').replace(/ gemäß (?:Teil|Abschnitt|§|der Richtlinie|den Richtlinien) .*$/, '').replace(/\s*[-,–]\s*$/, '')
  return kurz.length > 130 ? `${kurz.slice(0, 130).replace(/\s+\S*$/, '')} …` : kurz
}

/** „ab Beginn des 19." heißt 18 Jahre alt, „bis zum vollendeten 66." höchstens 65. */
function altersausdruck(text: string): Altersbereich | null {
  let ab: number | null = null
  let bis: number | null = null
  const beginn = /ab Beginn des (\d+)\./.exec(text)
  const vollendet = /(?:ab|nach) (?:der |dem )?(?:Vollendung des|vollendeten) (\d+)\. Leb/.exec(text) ?? /ab dem Alter von (\d+) Jahren/.exec(text)
  const hoechstens = /bis (?:zum vollendeten|zur Vollendung des) (\d+)\. Leb/.exec(text)
  if (beginn) ab = Number(beginn[1]) - 1
  else if (vollendet) ab = Number(vollendet[1])
  if (hoechstens) bis = Number(hoechstens[1]) - 1
  return ab === null && bis === null ? null : { ab, bis }
}

/** Die Altersgrenze aus der Legende — nur aus Sätzen, die die Ziffer selbst an ein Alter binden. */
function altersgrenzeAusLegende(l: Legende): (Altersbereich & { wortlaut: string }) | null {
  // Untersuchungen im Kindesalter: „Untersuchung im 21. bis 24. Lebensmonat (U7)".
  const monate = /^Untersuchung (?:im|in der) (\d+)\. bis (\d+)\. (Lebensmonat|Lebenswoche)/.exec(l.text)
  if (monate) {
    const je = monate[3] === 'Lebensmonat' ? 12 : 52
    return { ab: Math.floor((Number(monate[1]) - 1) / je), bis: Math.floor((Number(monate[2]) - 1) / je), wortlaut: `${monate[1]}. bis ${monate[2]}. ${monate[3]}` }
  }
  if (l.regional) {
    // Nur Impfziffern: „über 60 Jahre", „bis 17 Jahre", „9 bis 14 Jahre".
    if (!l.gop.startsWith('89')) return null
    const m = /über (\d+) Jahre|(\d+) bis (?:\d+ bzw\. )?(\d+) Jahre|bis (\d+) Jahre/.exec(l.titel)
    if (!m) return null
    if (m[1]) return { ab: Number(m[1]), bis: null, wortlaut: m[0] }
    return m[4] ? { ab: null, bis: Number(m[4]), wortlaut: m[0] } : { ab: Number(m[2]), bis: Number(m[3]), wortlaut: m[0] }
  }
  // Der eigene Satz: „… ist (ausschließlich) bei Versicherten ab … (einmalig) berechnungsfähig."
  // Was danach noch weitergeht („… zweimal im Behandlungsfall", „nach der GOP 31101 …"), ist keine Altersgrenze.
  const satz = new RegExp(`Die Gebührenordnungsposition ${l.gop} ist (?:ausschließlich )?bei ((?:männlichen |weiblichen )?(?:Patienten|Patientinnen|Versicherten) (?:ab|bis) [^,;]*?(?:Lebensjahr(?:es)?|Jahren))( einmalig)? berechnungsfähig`).exec(l.text)
  if (satz) {
    const a = altersausdruck(satz[1])
    return a ? { ...a, wortlaut: `${satz[1]}${satz[2] ?? ''}` } : null
  }
  // Oder die Überschrift: „… bei Frauen bis zum vollendeten 22. Lebensjahr".
  const vorn = l.text.split(/ (?:Obligater|Fakultativer) Leistungsinhalt| Die Gebührenordnungsposition| Im Zusammenhang mit der/)[0]
  const titel = /bei (?:[A-ZÄÖÜ]\S*,? (?:und )?)+(?:ab|bis) [^,;]*?Lebensjahr(?:es)?/.exec(vorn)
  const beratung = titel ? null : /Einmalige Beratung (?:frühzeitig )?(nach Vollendung des \d+\. Lebensjahres)/.exec(l.text)
  const stelle = titel?.[0] ?? beratung?.[1]
  const a = stelle ? altersausdruck(stelle) : null
  return a ? { ...a, wortlaut: stelle!.replace(/^bei /, '') } : null
}

const ALTER = new Map<string, readonly Altersangabe[]>()

/** Alle Altersgrenzen, die Wortlaut, Regelwerk und Impfziffern des Bezirks nennen — Impfziffern je Nummer einmal. */
export function altersangaben(region: string): readonly Altersangabe[] {
  const fertig = ALTER.get(region)
  if (fertig) return fertig
  const angaben: Altersangabe[] = []
  const gesehen = new Set<string>()
  for (const l of alleLegenden(region)) {
    const g = altersgrenzeAusLegende(l)
    const gop = l.regional ? grundziffer(l.gop) : l.gop
    if (!g || gesehen.has(gop)) continue
    gesehen.add(gop)
    angaben.push({ gop, titel: kurztitel(l), fundstelle: fundstelle(l), ...g })
  }
  for (const r of ALTER_AUS_REGELN) {
    for (const gop of r.ziffern) {
      const l = legende(gop, region)
      if (!l || angaben.some((a) => a.gop === gop && a.ab === r.ab)) continue
      angaben.push({ gop, titel: kurztitel(l), ab: r.ab, bis: null, wortlaut: r.wortlaut, fundstelle: regel(r.regel)!.fundstelle })
    }
  }
  angaben.sort((a, b) => (a.ab ?? 0) - (b.ab ?? 0) || a.gop.localeCompare(b.gop))
  ALTER.set(region, angaben)
  return angaben
}

const ueberschneidet = (a: Altersbereich, b: Altersbereich) => (a.ab ?? 0) <= (b.bis ?? 200) && (b.ab ?? 0) <= (a.bis ?? 200)

export const alterstext = (b: Altersbereich): string =>
  b.ab !== null && b.bis !== null ? (b.ab === b.bis ? `mit ${b.ab} Jahren` : `von ${b.ab} bis ${b.bis} Jahren`) : b.ab !== null ? `ab ${b.ab} Jahren` : `unter ${(b.bis ?? 0) + 1} Jahren`

/**
 * Welche altersgebundenen Ziffern zu einem Bereich passen: `grenze` — die
 * Altersgrenze liegt im gefragten Bereich (bei „ab 35" alles, was mit 35 oder
 * später beginnt); `auch` — die Ziffer gilt dort ebenfalls, ihre Grenze liegt
 * aber anderswo (die 01732 ab 18).
 */
export function ziffernNachAlter(bereich: Altersbereich, region: string, nur: ReadonlySet<string> | null = null): { grenze: Altersangabe[]; auch: Altersangabe[] } {
  const passend = altersangaben(region).filter((a) => ueberschneidet(a, bereich) && (!nur || nur.has(a.gop)))
  const einAlter = bereich.ab !== null && bereich.ab === bereich.bis
  const imBereich = (a: Altersangabe) =>
    einAlter || (bereich.ab !== null && a.ab !== null && a.ab >= bereich.ab && (bereich.bis === null || a.ab <= bereich.bis)) || (bereich.bis !== null && a.bis !== null && a.bis <= bereich.bis)
  const grenze = passend.filter(imBereich)
  return { grenze, auch: passend.filter((a) => !imBereich(a) && !grenze.some((g) => g.gop === a.gop)) }
}

/** Die Altersbereiche in einer Frage: „ab 35 oder unter 30 Jahren" → [35, …] und […, 29]. */
export function altersbereiche(frage: string): Altersbereich[] {
  const text = ` ${normalisiere(frage)} `
  if (!/jahr|jaehrig|\balter\b|\balt\b|\baelter\b|\bjuenger\b/.test(text)) return []
  const bereiche: Altersbereich[] = []
  // „ab 10 Minuten", „unter 100 Euro", „bis 3 mal" meinen kein Alter; fünfstellige Zahlen sind Ziffern.
  const zahl = '(\\d{1,3})(?!\\d)(?! (?:minuten|min|euro|cent|punkte|mal|uhr|tage|tagen|wochen|monate|monaten|quartale|quartalen|prozent)\\b)'
  let rest = text
  const nimm = (muster: string, bau: (m: RegExpExecArray) => Altersbereich) => {
    for (const re = new RegExp(muster, 'g'); ; ) {
      const m = re.exec(rest)
      if (!m) return
      bereiche.push(bau(m))
      rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index + m[0].length)
    }
  }
  nimm(` (?:zwischen |von )?${zahl}(?: jahren?)? (?:und|bis) ${zahl}(?= jahr| ?jaehrig| )`, (m) => ({ ab: Math.min(Number(m[1]), Number(m[2])), bis: Math.max(Number(m[1]), Number(m[2])) }))
  nimm(` (?:ab|ueber|aelter als|mindestens)(?: dem| den| einem alter von)? ${zahl}`, (m) => ({ ab: Number(m[1]), bis: null }))
  nimm(` (?:unter|juenger als) ${zahl}`, (m) => ({ ab: null, bis: Math.max(0, Number(m[1]) - 1) }))
  nimm(` (?:bis|hoechstens)(?: zu| zum)? ${zahl}`, (m) => ({ ab: null, bis: Number(m[1]) }))
  nimm(` ${zahl}(?= jahr| ?jaehrig)`, (m) => ({ ab: Number(m[1]), bis: Number(m[1]) }))
  return bereiche.slice(0, 3)
}

// ── Wonach wird gefragt? ─────────────────────────────────────────────────────

/** Wörter, die nur die Frage bauen — übrig bleiben die, die eine Leistung nennen. */
const FUELLWOERTER = new Set(
  (
    'der die das und oder mit bei beim von vom fuer eine einer eines einem einen ein den dem des ist sind war im in zu zur zum auf aus an am als nach auch nicht wegen wird werden wurde habe hat haben dann noch nur mal so es gibt es sich ' +
    'wie was wann wo warum wieso weshalb wofuer womit welche welcher welches welchen welchem wer viel viele oft haeufig lange lang hoch genau eigentlich ueberhaupt ' +
    'ich wir man mir mich uns sie er ihm ihr ihn ihre ihrem ihrer sein seine seinem seiner meine meinem bitte danke hallo und dafuer dazu davon daran dabei damit darf etwas denn hier da ' +
    'kann kannst koennen koennte darf duerfen muss muessen soll sollte sollen will moechte wollen geht gehen lautet heisst bedeutet bedeuten meint nennt nenne zeig zeige sag sage erklaer erklaere erklaeren ' +
    'setzen setze einsetzen ansetzen abrechnen abgerechnet abrechenbar abrechnung abzurechnen rechne rechnen berechnen berechnungsfaehig eintragen eingetragen nehmen verwenden nutzen benutzen machen gemacht mache zaehlt gilt gelten beachten vorschlagen vorgeschlagen kommen kommt frage infrage ' +
    'beinhaltet beinhalten enthaelt enthalten umfasst umfassen gehoert gehoeren steht stehen betraegt betragen dauert dauern dauer zeit minute minuten mindestens mindestdauer mindestzeit hoechstens maximal stunde stunden ' +
    'ziffer ziffern gop gops ebm nummer nummern code codes position gebuehrenordnungsposition leistung leistungen abrechnungsziffer abrechnungsziffern inhalt leistungsinhalt definition beschreibung unterschied ' +
    'regel regeln regelwerk regelwerks regelwerkes anhand laut gemaess grundlage voraussetzung voraussetzungen bedingung bedingungen dokumentiert dokumentieren dokumentation ' +
    'akte akten patientenakte karteikarte festhalten festgehalten aufschreiben aufgeschrieben notieren notiert hinein rein faellig ' +
    'besonderes besondere besonderen bestimmte bestimmten wichtig noch zusaetzlich zusaetzliche zusaetzlichen weitere weiteren andere alle alles moeglich moegliche erlaubt offen fehlt fehlen vergessen ' +
    'neben zusammen kombinieren kombinierbar kombination gleichzeitig gemeinsam ausschluss ausgeschlossen schliesst schliessen ' +
    'wert euro geld punkt punkte preis kostet kosten bringt verguetung verguetet bewertung bewertet ' +
    'patient patienten patientin patientinnen person personen versicherte versicherten diesem dieser dieses diese diesen aktuell aktuellen aktuelle gewaehlten heute jetzt gerade ' +
    'ab bis unter ueber zwischen alter alters alt aelter juenger jahr jahre jahren jaehrig jaehrige jaehrigen lebensjahr lebensjahres altersgrenze altersgrenzen altersgebunden ' +
    'quartal tag taeglich einmal zweimal kalenderjahr behandlungsfall krankheitsfall ' +
    // „Fasse die Lage kurz zusammen“, „Wie viel Zeit habe ich schon verbraucht?“ — Wörter der Bitte, kein Thema im EBM.
    'kurz knapp fasse fass fassen zusammenfassen bleibt bleiben schon verbraucht uebrig'
  ).split(' ')
)
/** Nur diese Wörter: Es geht um die Lage in der Eingabe, nicht um eine Ziffer. */
const LAGEWOERTER = /^(lage|stand|ueberblick|uebersicht|zusammenfassung|vorschlag|vorschlaege|vorschlaegen|wichtig|wichtigste|wichtigsten|wichtiger|auswahl|ausgewaehlt|ausgewaehlte|ausgewaehlten|pruefzeit|pruefzeiten|tagesprofil|quartalsprofil|hochrechnung|diagnose|diagnosen)$/

/** Zusätzliche Alltagswörter, die nur der Lotse braucht (die Suche der Eingabe bleibt, wie sie ist). */
const LOTSENSYNONYME: Record<string, string[]> = {
  impf: ['impfung'],
  psychosomatik: ['psychosomatischer', 'psychosomatischen'],
  problemgespraech: ['problemorientiertes'],
  hausbesuch: ['besuch'],
  chroniker: ['chronischen'],
  chronisch: ['chronischen'],
  chronikerpauschale: ['chronischen'],
  chronikerzuschlag: ['chronischen'],
  checkup: ['gesundheitsuntersuchung'],
  gesundheitscheck: ['gesundheitsuntersuchung'],
  sterbebegleitung: ['palliativmedizinische'],
  grundpauschale: ['versichertenpauschale'],
  quartalspauschale: ['versichertenpauschale'],
  videosprechstunde: ['videosprechstunde'],
  belastungsekg: ['belastungs'],
  // „Blutdruck" meint die Langzeit-Blutdruckmessung, nicht jedes „Langzeit-…" (die Suche der Eingabe kennt beides).
  blutdruck: ['blutdruckmessung'],
  langzeitblutdruck: ['blutdruckmessung'],
  blutdruckmessung: ['blutdruckmessung'],
  // Wie eine Leistung erzählt wird: „Wunde genäht".
  wunde: ['wundversorgung', 'wunde', 'wunden'],
  genaeht: ['naht'],
  vernaeht: ['naht'],
  naehen: ['naht'],
  wundnaht: ['naht', 'wundversorgung'],
  gespritzt: ['injektion'],
  geimpft: ['impfung'],
}

/**
 * Namen aus dem Praxisalltag, die in keiner Überschrift des EBM stehen — so, wie das Regelwerk des Programms
 * die Ziffern nennt (`ebm.ts`, Titel der Regeln). Sie stehen in der Trefferliste vorn.
 */
const ALLTAGSNAMEN: Record<string, readonly string[]> = {
  chroniker: [CHRONIKER, CHRONIKER_INTENSIV],
  chronikerpauschale: [CHRONIKER, CHRONIKER_INTENSIV],
  chronikerzuschlag: [CHRONIKER, CHRONIKER_INTENSIV],
  chronikerziffer: [CHRONIKER, CHRONIKER_INTENSIV],
  versorgungspauschale: [VERSORGUNGSPAUSCHALE],
}

/** „zifffer" → „ziffer": Drei gleiche Buchstaben hintereinander gibt es fast nur als Tippfehler. */
const entdopple = (wort: string) => wort.replace(/([a-z])\1{2,}/g, '$1$1')
/** Ohne Beugungsendung: „psychosomatischen" → „psychosomatisch". */
const stamm = (wort: string) => (wort.length > 6 ? wort.replace(/(?:en|er|es|em|e|n|s)$/, '') : wort)

/** Wie viele Tippfehler (Buchstabe zu viel, zu wenig, falsch, vertauscht) zwischen zwei Wörtern liegen — ab `grenze` + 1 abgebrochen. */
export function abstand(a: string, b: string, grenze: number): number {
  if (Math.abs(a.length - b.length) > grenze) return grenze + 1
  let vorvor: number[] = []
  let vor = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const zeile = [i]
    for (let j = 1; j <= b.length; j++) {
      let wert = Math.min(vor[j] + 1, zeile[j - 1] + 1, vor[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) wert = Math.min(wert, vorvor[j - 2] + 1)
      zeile.push(wert)
    }
    if (Math.min(...zeile) > grenze) return grenze + 1
    vorvor = vor
    vor = zeile
  }
  return vor[b.length]
}
const erlaubteFehler = (wort: string) => (wort.length >= 9 ? 2 : wort.length >= 6 ? 1 : 0)

interface Eintrag {
  l: Legende
  titel: string[]
}
interface Wortschatz {
  eintraege: Eintrag[]
  woerter: string[]
}
const WORTSCHATZ = new Map<string, Wortschatz>()
function wortschatz(region: string): Wortschatz {
  let fertig = WORTSCHATZ.get(region)
  if (!fertig) {
    // Bei Impfziffern steht jede Nummer einmal — die Buchstaben (Dosis) nennt der Eintrag.
    const gesehen = new Set<string>()
    const eintraege = alleLegenden(region)
      .filter((l) => {
        const schluessel = l.regional ? `${grundziffer(l.gop)}|${kurztitel(l)}` : l.gop
        return gesehen.has(schluessel) ? false : (gesehen.add(schluessel), true)
      })
      // Die Überschrift und die Kurzlegende des Anhangs 3 — „Besuch", „Chronikerpauschale" stehen oft nur dort.
      .map((l) => ({ l, titel: [...new Set(normalisiere(`${ueberschrift(l)} ${ebmZeit(l.gop, region)?.bezeichnung ?? ''}`).split(' ').filter((w) => w.length > 2))] }))
    fertig = { eintraege, woerter: [...new Set([...eintraege.flatMap((e) => e.titel), ...Object.keys(SYNONYME), ...Object.keys(LOTSENSYNONYME)])].filter((w) => !/^\d/.test(w)) }
    WORTSCHATZ.set(region, fertig)
  }
  return fertig
}

/** Die ganze Überschrift einer Legende — `titel` ist auf 160 Zeichen gekürzt, und „chronischen Erkrankung" steht bei der 03220 dahinter. */
function ueberschrift(l: Legende): string {
  if (l.regional) return l.titel
  const ende = l.text.search(/ (?:Obligater Leistungsinhalt|Fakultativer Leistungsinhalt|Die Gebührenordnungsposition|Die Berechnung|Abrechnungsbestimmung|Anmerkung)/)
  return (ende > 20 ? l.text.slice(0, ende) : l.titel).slice(0, 320)
}

const synonyme = (wort: string): string[] => LOTSENSYNONYME[wort] ?? SYNONYME[wort] ?? LOTSENSYNONYME[stamm(wort)] ?? SYNONYME[stamm(wort)] ?? []

/** Passt ein Wort der Frage zu einem Wort der Überschrift? 1 = dasselbe Wort (gebeugt), 0,7 = Wortanfang, 0 = nein. */
function guete(wort: string, ziel: string): number {
  if (ziel === wort || stamm(ziel) === stamm(wort)) return 1
  const s = stamm(wort)
  return s.length >= 4 && ziel.startsWith(s) ? 0.7 : 0
}
const bekannt = (wort: string, w: Wortschatz) => wort in ALLTAGSNAMEN || synonyme(wort).length > 0 || w.woerter.some((z) => guete(wort, z) > 0)

/** Ein Wort der Frage in die Sprache des EBM: Tippfehler, zusammengesetzte Wörter. Leer: unbekannt. */
function deute(roh: string, w: Wortschatz): string[] {
  const wort = entdopple(roh)
  if (bekannt(wort, w)) return [wort]
  // „palliativziffer" → „palliativ", „gespraechsziffer" → „gespraech"
  const teil = /^(.{4,}?)s?(?:ziffern?|nummern?|gops?|leistung(?:en)?|zuschlag|abrechnung|pauschalen?)$/.exec(wort)?.[1]
  if (teil && bekannt(teil, w)) return [teil]
  // „grippeimpfung" → „grippe" + „impfung", „verbandswechsel" → „verband": der längste bekannte Wortanfang.
  for (let i = wort.length - 4; i >= 5; i--) {
    const kopf = wort.slice(0, i)
    if (!w.woerter.includes(kopf) && synonyme(kopf).length === 0 && !(kopf.length >= 6 && w.woerter.some((z) => z.startsWith(kopf)))) continue
    const rest = wort.slice(i).replace(/^s(?=.{4})/, '')
    return bekannt(rest, w) ? [kopf, rest] : [kopf]
  }
  const grenze = erlaubteFehler(wort)
  if (grenze > 0) {
    let bestes: string | null = null
    let fehler = grenze + 1
    for (const ziel of w.woerter) {
      // Der erste Buchstabe stimmt fast immer; das hält zufällige Treffer fern.
      if (ziel[0] !== wort[0]) continue
      const d = abstand(wort, ziel, grenze)
      if (d < fehler) {
        fehler = d
        bestes = ziel
      }
    }
    if (bestes) return [bestes]
  }
  return teil ? deute(teil, w) : []
}

const istFuellwort = (roh: string): boolean => {
  const wort = entdopple(roh)
  if (wort.length < 3 || FUELLWOERTER.has(wort)) return true
  return wort.length >= 6 && [...FUELLWOERTER].some((f) => f.length >= 6 && f[0] === wort[0] && abstand(wort, f, 1) <= 1)
}

/** Die Ziffern, deren Überschrift zu den Begriffen passt — beste zuerst; nur, was mit dem besten Treffer mithält. */
function sucheThema(begriffe: readonly string[], unbekannte: number, region: string): Legende[] {
  const w = wortschatz(region)
  // Je Begriff: Güte je Ziffer und wie selten er ist. Ein seltenes Wort („palliativ") sagt mehr als ein häufiges („Untersuchung").
  const gruppen = begriffe.map((begriff) => {
    // Das Wort selbst zählt voll; das Wort des EBM dafür nur genau so, wie es dort steht
    // („Grippe" → „Influenza" soll nicht auch „Haemophilus influenzae" treffen).
    const andere = synonyme(begriff)
    const werte = w.eintraege.map((e) => Math.max(0, ...e.titel.map((t) => Math.max(guete(begriff, t), andere.includes(t) ? 0.95 : 0))))
    const treffer = werte.filter((x) => x > 0).length
    return { werte, treffer, gewicht: treffer > 0 ? Math.log(1 + w.eintraege.length / treffer) : 0 }
  }).filter((g) => g.treffer > 0)
  if (gruppen.length === 0) return []
  const seltenste = gruppen.reduce((a, b) => (b.gewicht > a.gewicht ? b : a))
  // Ein unbekanntes Wort neben lauter Allerweltswörtern („Botox-Behandlung"): lieber nichts als irgendetwas.
  if (unbekannte > 0 && seltenste.treffer > 15) return []
  const bewertet = w.eintraege
    .map((e, i) => {
      if (seltenste.werte[i] === 0) return null
      let punkte = gruppen.reduce((s, g) => s + g.werte[i] * g.gewicht, 0)
      // Bei gleichem Treffer: Hausarztkapitel vor anderen, Hauptleistung vor Zuschlag.
      if (e.l.gop.startsWith('03')) punkte *= 1.08
      if (/^Zuschlag/.test(e.l.titel)) punkte *= 0.97
      return { l: e.l, punkte }
    })
    .filter((x): x is { l: Legende; punkte: number } => x !== null)
    .sort((a, b) => b.punkte - a.punkte || a.l.gop.localeCompare(b.l.gop))
  return bewertet.filter((b) => b.punkte >= bewertet[0].punkte * 0.6).map((b) => b.l)
}

/** Was die Wörter eines Satzes in den Daten treffen — für Fragen (`verstehe`) und für beschriebene Leistungen (`ziffernZuLeistung`). */
function themensuche(text: string, region: string): { lagewoerter: string[]; sachwoerter: string[]; unbekannte: string[]; treffer: Legende[] } {
  const w = wortschatz(region)
  const inhaltswoerter = [...new Set(text.split(' ').filter((x) => !/^\d/.test(x) && !istFuellwort(x)))]
  const lagewoerter = inhaltswoerter.filter((x) => LAGEWOERTER.test(x))
  const sachwoerter = inhaltswoerter.filter((x) => !LAGEWOERTER.test(x))
  const gedeutet = sachwoerter.map((x) => deute(x, w))
  const begriffe = [...new Set(gedeutet.flat().filter((x) => !istFuellwort(x)))]
  const unbekannte = sachwoerter.filter((_, i) => gedeutet[i].length === 0)
  const benannt = [...new Set(sachwoerter.flatMap((x) => ALLTAGSNAMEN[entdopple(x)] ?? []))].flatMap((g) => legende(g, region) ?? [])
  const gesucht = begriffe.length > 0 ? sucheThema(begriffe, unbekannte.length, region) : []
  return { lagewoerter, sachwoerter, unbekannte, treffer: [...benannt, ...gesucht.filter((l) => !benannt.includes(l))] }
}

/**
 * Die Ziffern, deren Überschrift zu einer frei beschriebenen Leistung passt („Hausbesuch“, „Wunde genäht“) —
 * die passendste zuerst. `unbekannt`: Wörter der Beschreibung, die in den Daten nicht vorkommen.
 */
export function ziffernZuLeistung(beschreibung: string, region: string): { treffer: Legende[]; unbekannt: string[] } {
  const { treffer, unbekannte, lagewoerter } = themensuche(normalisiere(beschreibung), region)
  return { treffer, unbekannt: [...unbekannte, ...lagewoerter] }
}

export type Frageart =
  /** „Welche Ziffern kann ich bei diesem Patienten noch setzen?" — die Liste der Regelprüfung. */
  | 'patient'
  /** „Welche Ziffern ab 35?" — die Liste der Altersgrenzen. */
  | 'alter'
  /** Eine Ziffer oder Leistung — Fakten für das Modell. */
  | 'ziffer'
  /** Vorschläge, Auswahl, Prüfzeit — die Lage in der Eingabe. */
  | 'lage'
  /** Dazu steht nichts in den Daten. */
  | 'nichts'

export interface Frageverstaendnis {
  art: Frageart
  /** Die gemeinten Ziffern, die passendste zuerst (höchstens `MAX_ZIFFERN`). */
  ziffern: string[]
  /** Weitere Ziffern zum Thema, die nur mit Namen genannt werden. */
  weitere: string[]
  alter: Altersbereich[]
  /** Fünfstellige Nummern der Frage, die in den Daten nicht vorkommen. */
  unbekannteZiffern: string[]
  /** Geht es auch um den gewählten Patienten? */
  zumPatienten: boolean
  /** Wird nach dem Nebeneinander gefragt? */
  kombination: boolean
  /** Die Frage nennt selbst kein Thema — sie setzt das Gespräch fort. */
  nachfrage?: boolean
}

/** So viele Ziffern gehen mit Wortlaut ans Modell — mehr verwirrt es. */
export const MAX_ZIFFERN = 4
const MAX_WEITERE = 12

const PATIENTENBEZUG = /\b(?:patient(?:en|in)?|person|ihm|ihr|ihn|seinem|ihrem|heute|vorschl\w+|diagnosen?)\b/

/**
 * Versteht eine Frage. `fruehere`: die Fragen davor, jüngste zuletzt — „Und wie
 * oft?" meint die Ziffer von eben.
 */
export function verstehe(frage: string, lage: { region: string; patientGewaehlt: boolean; alter?: number | null }, fruehere: readonly string[] = []): Frageverstaendnis {
  const { region } = lage
  const text = normalisiere(frage)
  const zumPatienten = lage.patientGewaehlt && PATIENTENBEZUG.test(text)
  // „Fasse … zusammen“ bittet um eine Zusammenfassung, nicht um das Nebeneinander zweier Ziffern.
  const kombination = /\b(?:neben|zusammen|kombin\w+|gleichzeitig|gemeinsam|ausschluss|ausgeschlossen|schliess\w+)\b/.test(text) && !/\bfass\w*\b.*\bzusammen\b/.test(text)
  const basis = { ziffern: [], weitere: [], alter: [], unbekannteZiffern: [], zumPatienten, kombination }

  // Genannte Ziffern gelten zuerst.
  const genannt = [...new Set(frage.toUpperCase().match(/(?<!\d)\d{5}[A-Z]?(?![\dA-Z])/g) ?? [])]
  const da = genannt.filter((g) => legende(g, region))
  const unbekannteZiffern = genannt.filter((g) => !legende(g, region))
  if (genannt.length > 0) return { ...basis, art: da.length > 0 ? 'ziffer' : 'nichts', ziffern: da.slice(0, MAX_ZIFFERN), unbekannteZiffern }

  const { lagewoerter, sachwoerter, unbekannte, treffer } = themensuche(text, region)

  let alter = altersbereiche(frage)
  // „in seinem Alter": das Alter des gewählten Patienten.
  if (alter.length === 0 && zumPatienten && lage.alter != null && /\balter\b/.test(text)) alter = [{ ab: lage.alter, bis: lage.alter }]
  // Ein Thema, das die Daten nicht kennen („Botox ab 60"), ist keine Frage nach Altersgrenzen.
  if (alter.length > 0 && (treffer.length > 0 || sachwoerter.length === 0)) {
    const thema = treffer.length > 0 ? new Set(treffer.map((l) => (l.regional ? grundziffer(l.gop) : l.gop))) : null
    // Mit Thema („Impfungen ab 60") nur, wenn es dazu Altersgrenzen gibt — sonst ist es eine Frage zum Thema.
    if (!thema || alter.some((b) => ziffernNachAlter(b, region, thema).grenze.length > 0)) return { ...basis, art: 'alter', alter, ziffern: thema ? [...thema] : [] }
  }

  if (treffer.length > 0) {
    const ziffern = treffer.slice(0, MAX_ZIFFERN).map((l) => l.gop)
    return { ...basis, art: 'ziffer', ziffern, weitere: treffer.slice(MAX_ZIFFERN, MAX_ZIFFERN + MAX_WEITERE).map((l) => l.gop) }
  }
  if (lagewoerter.length > 0) return { ...basis, art: 'lage' }

  // Nur Füllwörter: „Welche Ziffern gehen noch?" meint den Patienten …
  if (sachwoerter.length === 0 && (/\b(?:ziffern|gops?|leistungen)\b/.test(text) || /\bwas (?:kann|koennte|geht|fehlt|darf|ist noch)\b.*\b(?:noch|patient\w*|ihm|ihr)\b/.test(text) || /\bwas\b.*\bfaellig\b/.test(text))) return { ...basis, art: 'patient', zumPatienten: true }
  // … sonst geht das Gespräch weiter: „Und wie oft?", „Muss ich dafür etwas dokumentieren?" meinen die Ziffer von eben.
  // Nennt die Frage aber ein Wort, das die Daten nicht kennen („Botox“), ist es ein neues Thema ohne Treffer.
  for (const f of unbekannte.length > 0 ? [] : [...fruehere].reverse()) {
    const v = verstehe(f, lage)
    if (v.art === 'ziffer') return { ...v, kombination, zumPatienten: v.zumPatienten || zumPatienten, nachfrage: true }
    if (v.art === 'lage' || v.art === 'patient') return { ...basis, art: 'lage', nachfrage: true }
  }
  return { ...basis, art: sachwoerter.length === 0 && zumPatienten ? 'lage' : 'nichts' }
}

// ── Fakten zu einer Ziffer ───────────────────────────────────────────────────

export interface Zifferfakten {
  gop: string
  titel: string
  /** „mindestens 15 Minuten", „je vollendete 10 Minuten" — wörtlich aus der Legende. */
  dauer: string | null
  /** Der obligate Leistungsinhalt als Aufzählung — was erbracht sein muss. `null`: Die Legende nennt keinen. */
  obligat: string | null
  hoechstzahl: string | null
  alter: string | null
  preis: string | null
  fundstelle: string
  /** Der Wortlaut ohne die langen Ausschlusslisten, gekürzt. */
  wortlaut: string
}

const BEZUG_TEXT = { f: 'im Behandlungsfall (Quartal)', t: 'am Behandlungstag', k: 'im Krankheitsfall' } as const
const AUSSCHLUSS_TEXT: Record<Tabellenbezug, string> = {
  sitzung: 'nicht nebeneinander in derselben Sitzung',
  tag: 'nicht nebeneinander am selben Behandlungstag',
  fall: 'nicht nebeneinander im selben Behandlungsfall (Quartal)',
  krankheitsfall: 'nicht nebeneinander im selben Krankheitsfall',
}

/** Die Mindestdauer, wie sie im Leistungsinhalt steht. Die Prüfzeit ist etwas anderes und zählt hier nicht. */
export function dauertext(text: string): string | null {
  const inhalt = text.split(/ Die Gebührenordnungsposition | Bei der Nebeneinanderberechnung /)[0]
  const teile = [...inhalt.matchAll(/(?:mindestens \d+ Minuten|je (?:weitere )?(?:vollendete|angefangene) \d+ Minuten)/g)].map((m) => m[0])
  return teile.length > 0 ? [...new Set(teile)].join(', ') : null
}

const NACH_INHALT = ' Die Gebührenordnungsposition| Der Höchstwert| Abweichend von| Bei der Nebeneinanderberechnung| Erfolgt die| Die visuelle|$'

/**
 * Die Punkte des obligaten oder fakultativen Leistungsinhalts, einzeln und wörtlich aus der Legende —
 * ohne die Abrechnungsbestimmung am Ende („einmal im Behandlungsfall“). Leer: Die Legende nennt keinen.
 */
export function leistungsinhalt(text: string, art: 'Obligater' | 'Fakultativer'): string[] {
  const ende = art === 'Obligater' ? ` Fakultativer Leistungsinhalt|${NACH_INHALT}` : NACH_INHALT
  const m = new RegExp(`${art} Leistungsinhalt (.*?)(?=${ende})`).exec(text)
  if (!m) return []
  return m[1]
    .replace(/,? (?:einmal|zweimal|dreimal|höchstens \S+|je (?:vollendete|angefangene|Sitzung|Bein|Seite))\b[^-]*$/, '')
    .split(/(?:^|,? )- /)
    .map((x) => x.trim().replace(/,$/, ''))
    .filter(Boolean)
}

/** Der obligate Leistungsinhalt, wie er in der Legende steht — die Punkte durch Strichpunkt getrennt. */
function obligattext(text: string): string | null {
  const liste = leistungsinhalt(text, 'Obligater').join('; ')
  return liste === '' ? null : liste.length > 520 ? `${liste.slice(0, 520).replace(/\s+\S*$/, '')} …` : liste
}

/** Ab so vielen Ziffern hintereinander gilt eine Aufzählung als Liste, die das Sprachmodell nicht zu lesen braucht. */
const LANGE_LISTE = 6

/**
 * Kürzt lange Aufzählungen von Ziffern („… 01210, 01212, 01214, 01216 … 37320“) auf die erste und einen Vermerk.
 * Ein kleines Modell schreibt solche Listen sonst Ziffer für Ziffer ab, statt die Frage zu beantworten
 * (gesehen bei der 01450 mit rund 80 Ziffern). Der volle Wortlaut steht weiter in der Legende des Programms.
 */
export function kuerzeZiffernlisten(text: string): string {
  const liste = new RegExp(`(\\d{5})(?:(?:, | bis | und | oder | sowie )\\d{5}){${LANGE_LISTE - 1},}`, 'g')
  return text.replace(liste, '$1 und weiteren Ziffern (Aufzählung gekürzt)')
}

/** Der Wortlaut ohne Sätze, die nur Ausschlüsse aufzählen — die beantwortet die Tabelle. */
function wortlaut(l: Legende, hoechstens: number): string {
  const saetze = l.text.split(/ (?=(?:Die|Der|Das|Bei|Im|Für|Erfolgt|Sofern|Abweichend|Diese|Neben) [A-ZÄÖÜa-zäöü])/)
  const text = kuerzeZiffernlisten(saetze.filter((s) => !/nicht neben|Diese Ausschlüsse finden/.test(s)).join(' '))
  return text.length > hoechstens ? `${text.slice(0, hoechstens).replace(/\s+\S*$/, '')} …` : text
}

export function zifferfakten(gop: string, region: string, hoechstens = 900): Zifferfakten | null {
  const l = legende(gop, region)
  if (!l) return null
  const h = l.regional ? null : hoechstzahl(l.gop)
  const alter = altersangaben(region).filter((a) => a.gop === (l.regional ? grundziffer(l.gop) : l.gop))
  const cent = l.preisCent ?? ebmPreisCent(l.gop)
  return {
    gop: l.gop,
    titel: kurztitel(l),
    dauer: l.regional ? null : dauertext(l.text),
    obligat: l.regional ? null : obligattext(l.text),
    hoechstzahl: h ? `höchstens ${h.hoechstens}-mal ${BEZUG_TEXT[h.bezug]}` : null,
    alter: alter.length > 0 ? alter.map((a) => a.wortlaut).join('; ') : null,
    preis: cent === null ? null : `${alsEuro(cent)} laut ${l.regional ? 'Verzeichnis der KV' : 'EBM'}`,
    fundstelle: fundstelle(l),
    wortlaut: l.regional ? l.titel : wortlaut(l, hoechstens),
  }
}

/** Was die Tabelle zum Nebeneinander der genannten Ziffern sagt — je Paar ein Satz. */
export function ausschlussfakten(ziffern: readonly string[]): string[] {
  const saetze: string[] = []
  const ebm = ziffern.filter((g) => !/^[89]/.test(g))
  for (let i = 0; i < ebm.length; i++) {
    for (let j = i + 1; j < ebm.length; j++) {
      const bezug = ausschlussbezug(ebm[i], ebm[j])
      saetze.push(
        bezug
          ? `${ebm[i]} und ${ebm[j]}: laut EBM ${AUSSCHLUSS_TEXT[bezug]} berechnungsfähig.`
          : `${ebm[i]} und ${ebm[j]}: In den Daten steht kein Ausschluss. Sätze mit Bedingungen oder Ausnahmen wertet das Programm nicht aus — im Zweifel den Wortlaut lesen.`
      )
    }
  }
  return saetze
}

/** Häufige Hausarztziffern, neben denen eine Ziffer nicht geht — für „Was schließt die … aus?". */
export function ausgeschlosseneZiffern(gop: string, region: string): { gop: string; bezug: Tabellenbezug }[] {
  if (/^[89]/.test(gop)) return []
  return alleLegenden(region)
    .filter((l) => !l.regional && l.gop !== gop && /^(?:03|0141|0173|0174|351)/.test(l.gop))
    .map((l) => ({ gop: l.gop, bezug: ausschlussbezug(gop, l.gop) }))
    .filter((a): a is { gop: string; bezug: Tabellenbezug } => a.bezug !== null)
}

export const ausschlusstext = (bezug: Tabellenbezug): string => AUSSCHLUSS_TEXT[bezug]
