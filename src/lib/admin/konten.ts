import 'server-only'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import { alsTag, pruefeSchluessel, type Lizenz } from '@kern/produkt/lizenz'
import { oeffentlicheSchluessel } from '@/lib/oeffentlich'
import { merkmaleVon } from '@kern/produkt/tarife'
import { zeile, zeilen } from './db'
import { testEnde } from '@kern/produkt/lizenzstand'
import { naechsteNummer } from './daten'
import { MAX_ARZTNAME, arztAusKonto, pruefeAerzte, type Arzt } from '@kern/kvabrechnung/arztnummer'
import { hashePasswort, passwortMangel, pruefePasswort, zufallsPasswort } from './passwort'

/**
 * Das Kundenkonto: Anmeldung im Programm mit E-Mail und Passwort.
 *
 * ── Ablauf ──────────────────────────────────────────────────────────────────
 * Der Admin legt bei der Lizenzvergabe (oder beim Kunden) E-Mail und
 * Startpasswort fest. Bei der ersten Anmeldung im Programm muss die Praxis
 * das Startpasswort ändern. Danach bekommt das Programm
 *   - einen Geräteausweis (Zufallswert; hier nur sein SHA-256) und
 *   - den Lizenzschlüssel der passenden Lizenz des Kunden.
 * Das Passwort bleibt nicht im Programm. Mit dem Geräteausweis fragt das
 * Programm gelegentlich im Hintergrund nach (`pruefeGeraet`): Es bekommt den
 * aktuellen Schlüssel (etwa nach einer Verlängerung) — oder erfährt, dass der
 * Zugang beendet ist (Kunde deaktiviert, Lizenz gesperrt, Konto gelöscht).
 *
 * Ein Konto entsteht auch von selbst: beim Laden der Testversion auf der
 * Website (`richteTestzugangEin`, mit einer Testlizenz über TESTTAGE Tage)
 * und beim Kauf über Paddle (`sorgeFuerKonto`). Die Zugangsdaten gehen per
 * E-Mail hinaus; einen Lizenzschlüssel bekommt die Praxis nie zu sehen.
 *
 * ── Passwort vergessen ──────────────────────────────────────────────────────
 * Die Praxis bekommt einen Code per E-Mail (30 Minuten gültig, 5 Versuche)
 * und setzt damit im Programm ein neues Passwort.
 *
 * ── Ein Arzt je Konto (seit 2026-12-16) ──────────────────────────────────────
 * Jedes Konto gehört genau einer Ärztin oder einem Arzt mit eigener Lizenz
 * und eigener Gebühr. Name, LANR und Versorgungsauftrag trägt der Admin am
 * Konto ein (`setzeArzt`), das Testformular der Website bringt Name und LANR
 * gleich mit (`richteTestzugangEin`), und die Ärztin oder der Arzt kann sie in
 * den Einstellungen des Programms selbst eintragen und berichtigen
 * (`setzeArztVomProgramm`, seit 2027-01). Die eine Quelle bleibt das Konto:
 * Jede Antwort an das Programm bringt den Arzt mit (`arzt`). Eine LANR gehört höchstens
 * einem Konto.
 *
 * An den Dienst gehen dabei nur E-Mail, Passwort, KV-Bezirk und eine kurze
 * Gerätebezeichnung (System, Version) — keine Patientendaten.
 */

const sha = (wert: string) => createHash('sha256').update(wert).digest('hex')
const ATTRAPPE = 'scrypt$65536$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
export const MAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i
const VERSUCHE = 10
const CODE_MINUTEN = 30
const CODE_VERSUCHE = 5
const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export interface Konto {
  id: number
  kunde_id: number
  email: string
  muss_aendern: boolean
  letzte_anmeldung: Date | null
  angelegt: Date
  geraete: number
  arzt_name: string
  arzt_lanr: string
  arzt_umfang: number
}

const KONTO_SQL = `SELECT k.id, k.kunde_id, k.email, k.muss_aendern, k.letzte_anmeldung, k.angelegt, k.arzt_name, k.arzt_lanr, k.arzt_umfang,
  (SELECT count(*)::int FROM konto_geraete g WHERE g.konto_id = k.id) AS geraete FROM konten k`

export const kontoVon = (kundeId: number) => zeile<Konto>(`${KONTO_SQL} WHERE k.kunde_id = $1`, [kundeId])

/** Für die Lizenzvergabe: je Kunde die E-Mail der Kundendaten und, falls vorhanden, die des Kontos. */
export const kontenAuswahl = () =>
  zeilen<{ id: number; email: string; konto: string | null; arzt_name: string | null; arzt_lanr: string | null; arzt_umfang: number | null; ansprechpartner: string }>(
    'SELECT k.id, k.email, k.ansprechpartner, ko.email AS konto, ko.arzt_name, ko.arzt_lanr, ko.arzt_umfang FROM kunden k LEFT JOIN konten ko ON ko.kunde_id = k.id'
  )

/**
 * Legt das Konto an oder ändert es. `passwort` leer: Passwort bleibt (bei
 * einem neuen Konto Pflicht). Ein neues Passwort ist immer ein Startpasswort.
 * Ergebnis: Fehlertext oder `null`.
 */
export async function kontoMangel(kundeId: number, emailRoh: string, passwort: string): Promise<string | null> {
  const email = emailRoh.trim().toLowerCase()
  if (!MAIL.test(email) || email.length > 200) return 'Die E-Mail-Adresse für die Anmeldung sieht nicht richtig aus.'
  if (!passwort && !(await kontoVon(kundeId))) return 'Bitte ein Startpasswort angeben.'
  if (passwort) {
    const mangel = passwortMangel(passwort, passwort, email)
    if (mangel) return mangel.replace('Das neue Passwort', 'Das Startpasswort').replace('Das Passwort', 'Das Startpasswort')
  }
  const belegt = await zeile<{ kunde_id: number }>('SELECT kunde_id FROM konten WHERE lower(email) = $1 AND kunde_id <> $2', [email, kundeId])
  return belegt ? 'Mit dieser E-Mail-Adresse meldet sich schon ein anderer Kunde an.' : null
}

export async function setzeKonto(kundeId: number, emailRoh: string, passwort: string): Promise<string | null> {
  const mangel = await kontoMangel(kundeId, emailRoh, passwort)
  if (mangel) return mangel
  const email = emailRoh.trim().toLowerCase()
  const vorher = await kontoVon(kundeId)
  const hash = passwort ? await hashePasswort(passwort) : null
  if (vorher) {
    await zeilen(
      `UPDATE konten SET email = $2, passwort = COALESCE($3, passwort), muss_aendern = CASE WHEN $3::text IS NULL THEN muss_aendern ELSE true END,
         ruecksetz_hash = NULL, ruecksetz_ablauf = NULL, geaendert = now() WHERE kunde_id = $1`,
      [kundeId, email, hash]
    )
  } else {
    await zeilen('INSERT INTO konten (kunde_id, email, passwort) VALUES ($1, $2, $3)', [kundeId, email, hash])
  }
  return null
}

/**
 * Der Arzt des Kontos: Name, LANR, Versorgungsauftrag — alles leer lassen heißt „noch nicht eingetragen“.
 * Geprüft wie im Programm (Prüfziffer der LANR). Ergebnis: Fehlertext oder `null`.
 */
export async function setzeArzt(kundeId: number, roh: ArztEingabe): Promise<string | null> {
  if (!(await kontoVon(kundeId))) return 'Bitte zuerst das Konto anlegen.'
  const p = await arztMangel(kundeId, roh)
  if (typeof p === 'string') return p
  if (p === null) await zeilen(`UPDATE konten SET arzt_name = '', arzt_lanr = '', arzt_umfang = 1, geaendert = now() WHERE kunde_id = $1`, [kundeId])
  else await zeilen('UPDATE konten SET arzt_name = $2, arzt_lanr = $3, arzt_umfang = $4, geaendert = now() WHERE kunde_id = $1', [kundeId, p.name, p.lanr, p.umfang])
  return null
}

export interface ArztEingabe {
  name: string
  lanr: string
  umfang: string | number
}

/**
 * Prüft den Arzt, ohne zu speichern: Fehlertext, `null` (alles leer = nicht eingetragen) oder der geprüfte Arzt.
 * Die LANR darf an keinem anderen Konto stehen.
 */
export async function arztMangel(kundeId: number, roh: ArztEingabe): Promise<string | null | Arzt> {
  const name = roh.name.replace(/\s+/g, ' ').trim()
  const lanr = roh.lanr.replace(/\s+/g, '')
  if (!name && !lanr) return null
  const p = pruefeAerzte([{ name, lanr, umfang: Number(roh.umfang) || 1 }])
  if (!p.ok) return p.meldung
  const a = p.aerzte[0]
  const belegt = await lanrBelegt(a.lanr, kundeId)
  if (belegt !== null) return `Die LANR ${a.lanr} gehört schon zu einem anderen Konto (Kunde ${belegt}). Jede Ärztin und jeder Arzt hat genau ein Konto.`
  return a
}

/** Der Kunde, an dessen Konto die LANR schon steht — `null`, wenn sie frei ist (oder am eigenen Konto steht). */
const lanrBelegt = async (lanr: string, kundeId: number): Promise<number | null> =>
  (await zeile<{ kunde_id: number }>('SELECT kunde_id FROM konten WHERE arzt_lanr = $1 AND kunde_id <> $2', [lanr, kundeId]))?.kunde_id ?? null

/** Der Arzt eines Kontos für das Programm — `null`, solange nichts (Gültiges) eingetragen ist. */
const arztVon = (k: { arzt_name: string; arzt_lanr: string; arzt_umfang: number }): Arzt | null => arztAusKonto({ name: k.arzt_name, lanr: k.arzt_lanr, umfang: Number(k.arzt_umfang) })

/**
 * Legt ein Konto mit zufälligem Startpasswort an, wenn der Kunde noch keins hat (Kauf, Testversion).
 * Gibt das Startpasswort zurück — `null`, wenn es schon ein Konto gibt oder die Adresse vergeben ist.
 */
export async function sorgeFuerKonto(kundeId: number, emailRoh: string): Promise<{ email: string; passwort: string } | null> {
  const email = emailRoh.trim().toLowerCase()
  if (!MAIL.test(email) || (await kontoVon(kundeId))) return null
  if (await zeile('SELECT 1 FROM konten WHERE lower(email) = $1', [email])) return null
  const passwort = zufallsPasswort(14)
  return (await setzeKonto(kundeId, email, passwort)) ? null : { email, passwort }
}

/**
 * Testversion von der Website: Konto mit Startpasswort und eine kostenlose Testlizenz (volle Lizenz,
 * TESTTAGE Tage) — falls der Kunde noch keine Lizenz hat. Ohne Anmeldung startet das Programm nicht.
 */
export async function richteTestzugangEin(kundeId: number, email: string, region: string, arzt?: { name: string; lanr: string }): Promise<{ email: string; passwort: string } | null> {
  if (!(await zeile('SELECT 1 FROM lizenzen WHERE kunde_id = $1 LIMIT 1', [kundeId]))) {
    const heute = alsTag(Date.now())
    const bis = testEnde(heute)
    const nr = await naechsteNummer(new Date().getFullYear())
    await zeilen(
      `INSERT INTO lizenzen (nr, kunde_id, tarif, bis, ausgestellt, region, quelle, preis_monat_cent, notiz) VALUES ($1, $2, 'lizenz', $3, $4, $5, 'test', 0, 'Testzeitraum (Website)') ON CONFLICT (nr) DO NOTHING`,
      [nr, kundeId, bis, heute, region]
    )
  }
  const zugang = await sorgeFuerKonto(kundeId, email)
  // Ein Login, ein Arzt: Name und LANR aus dem Formular gehen ohne Handgriff ans Konto und stehen nach der Anmeldung im Programm.
  // Das gilt für das neue Konto — und für eines, das schon da ist, aber noch keinen Arzt hat (Testversion ein zweites Mal
  // geladen, Konto von früher), solange der Kunde nur testet. Ein eingetragener Arzt wird von der Website aus nie überschrieben:
  // Das Formular ist ohne Anmeldung erreichbar; ändern lässt er sich im Programm (angemeldet) oder im Admin.
  // Gehört die LANR schon einem anderen Konto, bleibt der Arzt leer (die Website verrät nicht, welche LANR vergeben sind).
  if (arzt && (zugang || (await arztFehltBeimTester(kundeId)))) await setzeArzt(kundeId, { name: arzt.name.replace(/\s+/g, ' ').trim().slice(0, MAX_ARZTNAME), lanr: arzt.lanr, umfang: 1 })
  return zugang
}

/** Hat der Kunde ein Konto ohne Arzt und keine andere Lizenz als die Testlizenz von der Website? */
const arztFehltBeimTester = async (kundeId: number): Promise<boolean> =>
  !!(await zeile(
    `SELECT 1 FROM konten ko WHERE ko.kunde_id = $1 AND ko.arzt_lanr = '' AND NOT EXISTS (SELECT 1 FROM lizenzen l WHERE l.kunde_id = ko.kunde_id AND l.quelle <> 'test')`,
    [kundeId]
  ))

/** Löscht das Konto; seine Rechner werden bei der nächsten Prüfung abgemeldet. */
export const loescheKonto = async (kundeId: number) => (await zeilen('DELETE FROM konten WHERE kunde_id = $1 RETURNING id', [kundeId])).length > 0

/** Meldet alle Rechner des Kontos ab: Sie müssen sich bei der nächsten Prüfung neu anmelden. */
export const meldeGeraeteAb = async (kundeId: number) =>
  (await zeilen('DELETE FROM konto_geraete WHERE konto_id IN (SELECT id FROM konten WHERE kunde_id = $1) RETURNING 1', [kundeId])).length

// ── Für das Programm ─────────────────────────────────────────────────────────

/** Was das Programm zurückbekommt. `status` ist der HTTP-Status der Antwort. */
export type Antwort =
  | { ok: true; token?: string; schluessel: string; email: string; /** Kundennummer — daran erkennt das Programm das Konto wieder, auch wenn sich die E-Mail-Adresse ändert (eigener Datenordner je Konto). */ kunde: number; /** Wiederherstellungshilfe für die Verschlüsselung im Programm (nur nach geprüftem Passwort oder Code). */ hilfe?: string; /** Der Arzt dieses Kontos (`null`: im Admin noch nicht eingetragen). */ arzt: Arzt | null }
  | { ok: false; status: number; fehler: string; mussAendern?: boolean; falsch?: boolean }

/** `falsch`: nur das Passwort stimmt nicht — der Rechner bleibt angemeldet. */
const nein = (status: number, fehler: string, mehr: { mussAendern?: boolean; falsch?: boolean } = {}): Antwort => ({ ok: false, status, fehler, ...mehr })
const BEENDET = 'Ihr Zugang zu Ziffernlotse ist beendet. Bitte wenden Sie sich an den Anbieter.'

interface KontoZeile {
  id: number
  kunde_id: number
  email: string
  passwort: string
  muss_aendern: boolean
  aktiv: boolean
  praxis: string
  arzt_name: string
  arzt_lanr: string
  arzt_umfang: number
}

const KONTO_MIT_KUNDE = 'SELECT ko.id, ko.kunde_id, ko.email, ko.passwort, ko.muss_aendern, ku.aktiv, ku.praxis, ko.arzt_name, ko.arzt_lanr, ko.arzt_umfang FROM konten ko JOIN kunden ku ON ku.id = ko.kunde_id'

/**
 * Der aktuelle Schlüssel des Kunden: die nicht gesperrte Lizenz, bevorzugt
 * für den KV-Bezirk des Programms, sonst die am längsten gültige. Fehlt zum
 * jüngsten Datum ein Schlüssel, wird er hier ausgestellt.
 */
export async function aktuellerSchluessel(kundeId: number, region: string, signiere: (l: Lizenz) => string | null): Promise<{ schluessel: string } | { status: number; fehler: string }> {
  const l = await zeile<{ nr: string; tarif: string; quelle: string; bis: string; region: string; praxis: string }>(
    `SELECT l.nr, l.tarif, l.quelle, l.bis, l.region, k.praxis FROM lizenzen l JOIN kunden k ON k.id = l.kunde_id
      WHERE l.kunde_id = $1 AND NOT l.gesperrt ORDER BY (l.region = $2) DESC, l.bis DESC, l.angelegt DESC LIMIT 1`,
    [kundeId, region]
  )
  if (!l) {
    const gesperrt = await zeile('SELECT 1 FROM lizenzen WHERE kunde_id = $1 AND gesperrt LIMIT 1', [kundeId])
    return gesperrt ? { status: 403, fehler: 'Ihre Lizenz ist gesperrt. Bitte wenden Sie sich an den Anbieter.' } : { status: 403, fehler: 'Zu Ihrem Konto gehört noch keine Lizenz. Bitte wenden Sie sich an den Anbieter.' }
  }
  // Ein gespeicherter Schlüssel taugt nur, wenn er genau das sagt, was im Admin steht — sonst (Tarif,
  // KV-Bezirk, Datum oder Praxis umgestellt) einen neuen ausstellen. So kommt jede Umstellung beim nächsten Abgleich an.
  const merkmale = merkmaleVon(l).sort()
  const vorhanden = await zeilen<{ schluessel: string }>('SELECT schluessel FROM schluessel WHERE lizenz_nr = $1 AND bis = $2 ORDER BY ausgestellt_am DESC LIMIT 5', [l.nr, l.bis])
  const echt = vorhanden.find((s) => {
    const inhalt = pruefeSchluessel(s.schluessel, oeffentlicheSchluessel())
    return (
      inhalt !== null &&
      inhalt.nr === l.nr &&
      inhalt.kunde === l.praxis &&
      inhalt.bis === l.bis &&
      inhalt.regionen.length === 1 &&
      inhalt.regionen[0] === l.region &&
      [...inhalt.merkmale].sort().join(',') === merkmale.join(',')
    )
  })
  if (echt) return { schluessel: echt.schluessel }
  let neu: string | null = null
  try {
    neu = signiere({ nr: l.nr, kunde: l.praxis, bis: l.bis, merkmale: merkmaleVon(l), regionen: [l.region], ausgestellt: alsTag(Date.now()) })
  } catch {
    neu = null
  }
  if (!neu) return { status: 503, fehler: 'Der Lizenzschlüssel lässt sich gerade nicht ausstellen. Bitte später noch einmal versuchen.' }
  await zeilen(`INSERT INTO schluessel (lizenz_nr, schluessel, tarif, bis, quelle) VALUES ($1,$2,$3,$4,'konto') ON CONFLICT (schluessel) DO NOTHING`, [l.nr, neu, l.tarif, l.bis])
  return { schluessel: neu }
}

async function zuViele(merkmale: string[]): Promise<boolean> {
  // Je Adresse und je IP-Adresse gezählt — wer viele Adressen durchprobiert, stößt an die Grenze seiner IP.
  const liste = await zeilen<{ anzahl: number }>(
    `SELECT count(*)::int AS anzahl FROM admin_versuche WHERE (merkmal = $1 OR merkmal = $2) AND zeit > now() - interval '15 minutes' GROUP BY merkmal`,
    merkmale
  )
  return liste.some((z) => z.anzahl >= VERSUCHE)
}

async function vermerkeFehlversuch(merkmale: string[]): Promise<void> {
  for (const m of merkmale) await zeilen('INSERT INTO admin_versuche (merkmal) VALUES ($1)', [m])
}

/**
 * Die Wiederherstellungshilfe des Kontos (siehe `schema.ts`, Spalte `datenhilfe`) — beim ersten Mal gewürfelt,
 * danach immer dieselbe. Sie geht nur hinaus, wenn gerade das Passwort oder der Code aus der E-Mail gestimmt hat.
 */
async function datenhilfe(kontoId: number): Promise<string> {
  const z = await zeile<{ datenhilfe: string }>('UPDATE konten SET datenhilfe = COALESCE(datenhilfe, $2) WHERE id = $1 RETURNING datenhilfe', [kontoId, randomBytes(32).toString('base64url')])
  return z!.datenhilfe
}

/** Gibt dem Rechner einen Ausweis und den Schlüssel (vorher mit `aktuellerSchluessel` geholt). */
async function oeffne(konto: KontoZeile, s: { schluessel: string }, geraet: string): Promise<Antwort> {
  const token = randomBytes(32).toString('base64url')
  await zeilen('INSERT INTO konto_geraete (token_hash, konto_id, geraet) VALUES ($1, $2, $3)', [sha(token), konto.id, geraet.slice(0, 120)])
  await zeilen('UPDATE konten SET letzte_anmeldung = now() WHERE id = $1', [konto.id])
  return { ok: true, token, schluessel: s.schluessel, email: konto.email, kunde: konto.kunde_id, hilfe: await datenhilfe(konto.id), arzt: arztVon(konto) }
}

export interface Anmeldedaten {
  email: string
  passwort: string
  /** Neues Passwort — Pflicht, solange das Startpasswort gilt. */
  neu?: string
  region: string
  geraet: string
  ip: string
}

/** Anmeldung im Programm mit E-Mail und Passwort. */
export async function meldeKontoAn(d: Anmeldedaten, signiere: (l: Lizenz) => string | null): Promise<Antwort> {
  const email = d.email.trim().toLowerCase().slice(0, 200)
  const merkmale = [`konto-mail:${email}`, `konto-ip:${d.ip}`]
  if (await zuViele(merkmale)) return nein(429, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.')
  const konto = MAIL.test(email) ? await zeile<KontoZeile>(`${KONTO_MIT_KUNDE} WHERE lower(ko.email) = $1`, [email]) : null
  // Auch ohne Konto rechnen — sonst verrät die Antwortzeit, welche Adressen es gibt.
  const passt = await pruefePasswort(d.passwort.slice(0, 200), konto?.passwort ?? ATTRAPPE)
  if (!konto || !passt) {
    await vermerkeFehlversuch(merkmale)
    return nein(401, 'E-Mail-Adresse oder Passwort stimmen nicht.')
  }
  const weiter = await nachPasswort(konto, d, merkmale[0], signiere)
  if (!('schluessel' in weiter)) return weiter
  return oeffne(konto, weiter, d.geraet)
}

/** Was nach einem richtigen Passwort kommt: Startpasswort ersetzen, Schlüssel holen. */
async function nachPasswort(
  konto: KontoZeile,
  d: { passwort: string; neu?: string; region: string },
  mailMerkmal: string,
  signiere: (l: Lizenz) => string | null
): Promise<{ schluessel: string } | Antwort> {
  if (!konto.aktiv) return nein(403, BEENDET)
  if (konto.muss_aendern) {
    if (!d.neu) return nein(409, 'Bitte legen Sie jetzt Ihr eigenes Passwort fest.', { mussAendern: true })
    const mangel = passwortMangel(d.neu, d.neu, konto.email.toLowerCase())
    if (mangel) return nein(422, mangel, { mussAendern: true })
    if (d.neu === d.passwort) return nein(422, 'Das neue Passwort muss sich vom Startpasswort unterscheiden.', { mussAendern: true })
  }
  await zeilen(`DELETE FROM admin_versuche WHERE merkmal = $1 OR zeit < now() - interval '1 day'`, [mailMerkmal])
  // Erst den Schlüssel — scheitert er, bleibt auch das Passwort, wie es war (die Praxis versucht es einfach noch einmal).
  const s = await aktuellerSchluessel(konto.kunde_id, d.region, signiere)
  if (!('schluessel' in s)) return nein(s.status, s.fehler)
  if (konto.muss_aendern && d.neu) await zeilen('UPDATE konten SET passwort = $2, muss_aendern = false, geaendert = now() WHERE id = $1', [konto.id, await hashePasswort(d.neu)])
  return s
}

/**
 * Entsperren bei jedem Öffnen des Programms (und nach der Pause): Der Rechner ist schon
 * angemeldet und schickt seinen Ausweis mit dem Passwort. Kein neuer Ausweis — nur die
 * Bestätigung, dass Passwort und Zugang noch gelten, und der aktuelle Schlüssel.
 */
export async function entsperreGeraet(
  token: string,
  d: { passwort: string; neu?: string; region: string; ip: string },
  signiere: (l: Lizenz) => string | null
): Promise<Antwort> {
  const konto = await zeile<KontoZeile>(`${KONTO_MIT_KUNDE} JOIN konto_geraete g ON g.konto_id = ko.id WHERE g.token_hash = $1`, [sha(token)])
  if (!konto) return nein(401, 'Diese Anmeldung gilt nicht mehr. Bitte melden Sie sich erneut an.')
  const merkmale = [`konto-mail:${konto.email.toLowerCase()}`, `konto-ip:${d.ip}`]
  if (await zuViele(merkmale)) return nein(429, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.')
  if (!(await pruefePasswort(d.passwort.slice(0, 200), konto.passwort))) {
    await vermerkeFehlversuch(merkmale)
    return nein(401, 'Das Passwort stimmt nicht.', { falsch: true })
  }
  const weiter = await nachPasswort(konto, d, merkmale[0], signiere)
  if (!('schluessel' in weiter)) return weiter
  await zeilen('UPDATE konto_geraete SET zuletzt = now() WHERE token_hash = $1', [sha(token)])
  await zeilen('UPDATE konten SET letzte_anmeldung = now() WHERE id = $1', [konto.id])
  return { ok: true, schluessel: weiter.schluessel, email: konto.email, kunde: konto.kunde_id, hilfe: await datenhilfe(konto.id), arzt: arztVon(konto) }
}

/** Die Hintergrundprüfung: Gilt der Ausweis noch, und welcher Schlüssel ist aktuell? */
export async function pruefeGeraet(token: string, region: string, signiere: (l: Lizenz) => string | null): Promise<Antwort> {
  const konto = await zeile<KontoZeile>(`${KONTO_MIT_KUNDE} JOIN konto_geraete g ON g.konto_id = ko.id WHERE g.token_hash = $1`, [sha(token)])
  if (!konto) return nein(401, 'Diese Anmeldung gilt nicht mehr. Bitte melden Sie sich erneut an.')
  if (!konto.aktiv) return nein(403, BEENDET)
  const s = await aktuellerSchluessel(konto.kunde_id, region, signiere)
  if (!('schluessel' in s)) return nein(s.status, s.fehler)
  await zeilen('UPDATE konto_geraete SET zuletzt = now() WHERE token_hash = $1', [sha(token)])
  return { ok: true, schluessel: s.schluessel, email: konto.email, kunde: konto.kunde_id, arzt: arztVon(konto) }
}

/**
 * Die Ärztin oder der Arzt trägt Name, LANR und Versorgungsauftrag in den Einstellungen des Programms selbst ein
 * oder berichtigt sie. Der Rechner weist sich mit seinem Ausweis aus; gespeichert wird am Konto — es bleibt die
 * eine Quelle, und der Admin sieht denselben Stand. Geprüft wie im Admin (Prüfziffer, eine LANR je Konto).
 */
export async function setzeArztVomProgramm(token: string, roh: ArztEingabe): Promise<{ ok: true; arzt: Arzt; email: string; kunde: number; vorher: Arzt | null } | Extract<Antwort, { ok: false }>> {
  const nichts = (status: number, fehler: string) => ({ ok: false as const, status, fehler })
  const konto = await zeile<KontoZeile>(`${KONTO_MIT_KUNDE} JOIN konto_geraete g ON g.konto_id = ko.id WHERE g.token_hash = $1`, [sha(token)])
  if (!konto) return nichts(401, 'Diese Anmeldung gilt nicht mehr. Bitte melden Sie sich erneut an.')
  if (!konto.aktiv) return nichts(403, BEENDET)
  const p = pruefeAerzte([{ name: roh.name, lanr: roh.lanr, umfang: Number(roh.umfang) || 1 }])
  if (!p.ok) return nichts(422, p.meldung)
  const a = p.aerzte[0]
  // Welchem Kunden die LANR gehört, erfährt das Programm nicht.
  if ((await lanrBelegt(a.lanr, konto.kunde_id)) !== null) return nichts(409, `Die LANR ${a.lanr} ist schon bei einem anderen Konto hinterlegt. Jede Ärztin und jeder Arzt hat genau ein Konto — bitte wenden Sie sich an den Anbieter.`)
  await zeilen('UPDATE konten SET arzt_name = $2, arzt_lanr = $3, arzt_umfang = $4, geaendert = now() WHERE id = $1', [konto.id, a.name, a.lanr, a.umfang])
  return { ok: true, arzt: a, email: konto.email, kunde: konto.kunde_id, vorher: arztVon(konto) }
}

/** Meldet einen Rechner ab (der Ausweis wird ungültig). */
export const meldeGeraetAb = (token: string) => zeilen('DELETE FROM konto_geraete WHERE token_hash = $1', [sha(token)])

/**
 * Passwort vergessen, Schritt 1: ein Code für die E-Mail. `null`, wenn es zur
 * Adresse kein (aktives) Konto gibt — die Antwort an das Programm ist dieselbe.
 */
export async function erzeugeCode(emailRoh: string): Promise<{ email: string; code: string } | null> {
  const email = emailRoh.trim().toLowerCase().slice(0, 200)
  if (!MAIL.test(email)) return null
  const konto = await zeile<KontoZeile>(`${KONTO_MIT_KUNDE} WHERE lower(ko.email) = $1`, [email])
  if (!konto || !konto.aktiv) return null
  let code = ''
  for (let i = 0; i < 8; i++) code += CODE_ZEICHEN[randomInt(CODE_ZEICHEN.length)]
  // Zähler der Fehlversuche steht vorn: <Versuche>:<Hash>
  await zeilen(`UPDATE konten SET ruecksetz_hash = $2, ruecksetz_ablauf = now() + interval '${CODE_MINUTEN} minutes' WHERE id = $1`, [konto.id, `0:${sha(code)}`])
  return { email: konto.email, code: `${code.slice(0, 4)}-${code.slice(4)}` }
}

/** Passwort vergessen, Schritt 2: mit dem Code ein neues Passwort setzen und gleich anmelden. */
export async function setzeMitCode(d: { email: string; code: string; neu: string; region: string; geraet: string }, signiere: (l: Lizenz) => string | null): Promise<Antwort> {
  const email = d.email.trim().toLowerCase().slice(0, 200)
  const konto = MAIL.test(email)
    ? await zeile<KontoZeile & { ruecksetz_hash: string | null; abgelaufen: boolean }>(
        `SELECT ko.id, ko.kunde_id, ko.email, ko.passwort, ko.muss_aendern, ku.aktiv, ku.praxis, ko.arzt_name, ko.arzt_lanr, ko.arzt_umfang, ko.ruecksetz_hash, (ko.ruecksetz_ablauf IS NULL OR ko.ruecksetz_ablauf < now()) AS abgelaufen
           FROM konten ko JOIN kunden ku ON ku.id = ko.kunde_id WHERE lower(ko.email) = $1`,
        [email]
      )
    : null
  const UNGUELTIG = 'Der Code stimmt nicht oder ist abgelaufen. Bitte einen neuen anfordern.'
  if (!konto || !konto.ruecksetz_hash || konto.abgelaufen) return nein(401, UNGUELTIG)
  const [versuche, hash] = konto.ruecksetz_hash.split(':')
  const code = d.code.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (sha(code) !== hash) {
    const n = Number(versuche) + 1
    await zeilen('UPDATE konten SET ruecksetz_hash = $2 WHERE id = $1', [konto.id, n >= CODE_VERSUCHE ? null : `${n}:${hash}`])
    return nein(401, UNGUELTIG)
  }
  const mangel = passwortMangel(d.neu, d.neu, email)
  if (mangel) return nein(422, mangel)
  await zeilen('UPDATE konten SET passwort = $2, muss_aendern = false, ruecksetz_hash = NULL, ruecksetz_ablauf = NULL, geaendert = now() WHERE id = $1', [konto.id, await hashePasswort(d.neu)])
  // Das Passwort ist gesetzt; ohne aktiven Kunden oder Lizenz gibt es trotzdem keinen Zugang.
  if (!konto.aktiv) return nein(403, BEENDET)
  const s = await aktuellerSchluessel(konto.kunde_id, d.region, signiere)
  if (!('schluessel' in s)) return nein(s.status, s.fehler)
  return oeffne(konto, s, d.geraet)
}
