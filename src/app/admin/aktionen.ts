'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { loescheVideo } from '@/lib/admin/medien'
import { alsTag, pruefeSchluessel, testEnde, TESTTAGE_MAX, type Lizenz } from '@kern/produkt/lizenz'
import { oeffentlicheSchluessel } from '@/lib/oeffentlich'
import { REGIONEN, region as bezirk } from '@kern/produkt/regionen'
import { LIZENZ, merkmaleVon, preistext, tarif, tarifVon, type TarifId } from '@kern/produkt/tarife'
import { gleicheAb } from '@/lib/admin/abgleich'
import { KUNDENSTATUS, ladeKunde, ladeLizenz, ladeMeldung, naechsteNummer } from '@/lib/admin/daten'
import { MELDUNGSSTATUS, type Meldungsstatus } from '@/lib/meldung'
import { zeile, zeilen } from '@/lib/admin/db'
import { gebuehrText, istGebuehr } from '@/lib/admin/kennzahlen'
import { vergissSperrliste } from '@/lib/admin/erfassung'
import { aenderePasswort, beendeAndereSitzungen, brauchtAdmin, meldeAb, meldeAn, protokolliere } from '@/lib/admin/zugang'
import { sendeZugangsdaten, signiere } from '@/lib/lizenzdienst'
import { arztMangel, kontoMangel, kontoVon, loescheKonto, meldeGeraeteAb, setzeArzt, setzeKonto } from '@/lib/admin/konten'
import { nimmVeroeffentlichungZurueck, speichereFassung, veroeffentlicheErneut } from '@/lib/admin/rechtstexte'
import { RECHTSTEXT_MAX, RECHTSTEXTE, hatInhalt, istRechtstextArt, saeubere, type RechtstextArt } from '@/lib/rechtstext'

/**
 * Alles, was im Adminbereich etwas ändert. Jede Aktion prüft zuerst die
 * Anmeldung (`brauchtAdmin`) — Server Actions sind von außen aufrufbar.
 * Next prüft bei Server Actions den Ursprung (Origin) der Anfrage.
 *
 * Ergebnis: Weiterleitung mit `?ok=…` oder `?fehler=…`; die Seite zeigt es oben.
 */

const text = (f: FormData, name: string, max = 500) => String(f.get(name) ?? '').trim().slice(0, max)
const TAG = /^\d{4}-\d{2}-\d{2}$/
const MAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i

function zurueck(pfad: string, art: 'ok' | 'fehler', meldung: string): never {
  revalidatePath('/admin', 'layout')
  const trenner = pfad.includes('?') ? '&' : '?'
  redirect(`${pfad}${trenner}${art}=${encodeURIComponent(meldung)}`)
}

/** Nur Pfade innerhalb des Adminbereichs als Rücksprung. */
const ziel = (f: FormData, standard: string) => {
  const z = text(f, 'zurueck', 300)
  return z.startsWith('/admin') && !z.startsWith('//') ? z.split(/[?#]/)[0] : standard
}

const fehlertext = (fehler: unknown) => (fehler instanceof Error ? fehler.message : 'Unbekannter Fehler.')

// ── Anmeldung ────────────────────────────────────────────────────────────────

export async function anmelden(f: FormData): Promise<void> {
  const ergebnis = await meldeAn(text(f, 'email', 200), String(f.get('passwort') ?? ''))
  if (!ergebnis.ok) redirect(`/admin/anmelden?fehler=${encodeURIComponent(ergebnis.fehler)}`)
  redirect('/admin')
}

export async function abmelden(): Promise<void> {
  await meldeAb()
  redirect('/admin/anmelden?ok=' + encodeURIComponent('Abgemeldet.'))
}

export async function passwortAendern(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const mangel = await aenderePasswort(admin, String(f.get('alt') ?? ''), String(f.get('neu') ?? ''), String(f.get('wiederholt') ?? ''))
  if (mangel) zurueck('/admin/einstellungen', 'fehler', mangel)
  zurueck('/admin/einstellungen', 'ok', 'Passwort geändert. Andere Geräte sind abgemeldet.')
}

export async function andereSitzungenBeenden(): Promise<void> {
  const admin = await brauchtAdmin()
  const n = await beendeAndereSitzungen(admin)
  zurueck('/admin/einstellungen', 'ok', n === 1 ? '1 andere Sitzung beendet.' : `${n} andere Sitzungen beendet.`)
}

// ── Kunden ───────────────────────────────────────────────────────────────────

export async function kundeSpeichern(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12)) || null
  const praxis = text(f, 'praxis', 120)
  const email = text(f, 'email', 200)
  const status = text(f, 'status', 20)
  const region = text(f, 'region', 20) || 'kvwl'
  const gebuehrEingabe = text(f, 'gebuehr', 12)
  const gebuehr = gebuehrEingabe ? Number(gebuehrEingabe) : null
  const zurueckPfad = id ? `/admin/kunden/${id}` : '/admin/kunden/neu'
  const vorher = id ? await ladeKunde(id) : null
  if (id && !vorher) zurueck('/admin/kunden', 'fehler', 'Diesen Kunden gibt es nicht.')
  if (!praxis) zurueck(zurueckPfad, 'fehler', 'Bitte den Namen der Praxis angeben.')
  if (email && !MAIL.test(email)) zurueck(zurueckPfad, 'fehler', 'Die E-Mail-Adresse sieht nicht richtig aus.')
  if (!(status in KUNDENSTATUS)) zurueck(zurueckPfad, 'fehler', 'Unbekannter Status.')
  if (!REGIONEN.some((r) => r.id === region)) zurueck(zurueckPfad, 'fehler', 'Unbekannter KV-Bezirk.')
  if (gebuehr !== null && !istGebuehr(gebuehr)) zurueck(zurueckPfad, 'fehler', `Bitte als monatliche Gebühr die Lizenz (${preistext(LIZENZ.preisMonat)}) wählen.`)
  if (status === 'kunde' && gebuehr === null) zurueck(zurueckPfad, 'fehler', `Ein zahlender Kunde braucht eine monatliche Gebühr: bitte die Lizenz (${preistext(LIZENZ.preisMonat)}) wählen.`)
  const werte = [praxis, text(f, 'ansprechpartner', 120), email, text(f, 'telefon', 60), text(f, 'ort', 120), region, status, text(f, 'notiz', 4000), f.get('kontakt') === 'ja', gebuehr]
  let neueId = id
  if (id) {
    await zeilen('UPDATE kunden SET praxis=$1, ansprechpartner=$2, email=$3, telefon=$4, ort=$5, region=$6, status=$7, notiz=$8, kontakt_erlaubt=$9, gebuehr_monat_cent=$10, geaendert=now() WHERE id=$11', [...werte, id])
    const aenderungen = [
      vorher!.status !== status ? `Status ${KUNDENSTATUS[vorher!.status] ?? vorher!.status} → ${KUNDENSTATUS[status as keyof typeof KUNDENSTATUS]}` : '',
      (vorher!.gebuehr_monat_cent ?? null) !== gebuehr ? `Gebühr ${gebuehrText(vorher!.gebuehr_monat_cent)} → ${gebuehrText(gebuehr)}` : '',
    ].filter(Boolean)
    await protokolliere(admin.email, 'Kunde geändert', `kunde:${id}`, [praxis, ...aenderungen].join(', '))
  } else {
    neueId = (await zeile<{ id: number }>('INSERT INTO kunden (praxis, ansprechpartner, email, telefon, ort, region, status, notiz, kontakt_erlaubt, gebuehr_monat_cent) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id', werte))!.id
    await protokolliere(admin.email, 'Kunde angelegt', `kunde:${neueId}`, `${praxis}, ${KUNDENSTATUS[status as keyof typeof KUNDENSTATUS]}${gebuehr ? `, ${gebuehrText(gebuehr)}` : ''}`)
  }
  zurueck(`/admin/kunden/${neueId}`, 'ok', id ? 'Gespeichert.' : 'Kunde angelegt.')
}

const SPERRGRUND_DEAKTIVIERT = 'Kunde deaktiviert'

/**
 * Deaktivieren ist umkehrbar: Der Kunde bleibt mit allem gespeichert, zählt
 * aber nicht mehr in MRR und Kennzahlen. Auf Wunsch werden dabei seine
 * Lizenzen gesperrt; beim Aktivieren werden genau diese Sperren wieder aufgehoben.
 */
export async function kundeAktivSetzen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  const kunde = id ? await ladeKunde(id) : null
  if (!kunde) zurueck('/admin/kunden', 'fehler', 'Diesen Kunden gibt es nicht.')
  const aktiv = text(f, 'aktiv', 2) === '1'
  const pfad = `/admin/kunden/${id}`
  if (kunde.aktiv === aktiv) zurueck(pfad, 'ok', aktiv ? 'Der Kunde ist bereits aktiv.' : 'Der Kunde ist bereits deaktiviert.')
  await zeilen('UPDATE kunden SET aktiv = $2, geaendert = now() WHERE id = $1', [id, aktiv])
  let lizenzen = 0
  if (!aktiv && f.get('sperren') === 'ja') {
    lizenzen = (await zeilen(`UPDATE lizenzen SET gesperrt = true, sperrgrund = $2, geaendert = now() WHERE kunde_id = $1 AND NOT gesperrt RETURNING nr`, [id, SPERRGRUND_DEAKTIVIERT])).length
  } else if (aktiv) {
    lizenzen = (await zeilen(`UPDATE lizenzen SET gesperrt = false, sperrgrund = '', geaendert = now() WHERE kunde_id = $1 AND gesperrt AND sperrgrund = $2 RETURNING nr`, [id, SPERRGRUND_DEAKTIVIERT])).length
  }
  if (lizenzen) vergissSperrliste()
  const zusatz = lizenzen ? (aktiv ? `, Sperre von ${lizenzen} Lizenz(en) aufgehoben` : `, ${lizenzen} Lizenz(en) gesperrt`) : ''
  await protokolliere(admin.email, aktiv ? 'Kunde aktiviert' : 'Kunde deaktiviert', `kunde:${id}`, `${kunde.praxis}${zusatz}`)
  zurueck(pfad, 'ok', aktiv ? `Wieder aktiv${zusatz}.` : `Deaktiviert — zählt nicht mehr in der MRR${zusatz}.`)
}

/**
 * Löscht den Kunden endgültig. Lizenzen und Zahlungen bleiben für die
 * Buchhaltung erhalten, verlieren aber die Zuordnung (ON DELETE SET NULL).
 */
export async function kundeLoeschen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  const kunde = id ? await ladeKunde(id) : null
  if (!kunde) zurueck('/admin/kunden', 'fehler', 'Diesen Kunden gibt es nicht.')
  if (text(f, 'bestaetigung', 200) !== kunde.praxis) zurueck(`/admin/kunden/${id}`, 'fehler', 'Zum Löschen bitte den Namen der Praxis genau eintippen.')
  await zeilen('DELETE FROM kunden WHERE id = $1', [id])
  await protokolliere(admin.email, 'Kunde gelöscht', `kunde:${id}`, `${kunde.praxis}${kunde.lizenzen ? `, ${kunde.lizenzen} Lizenz(en) ohne Zuordnung behalten` : ''}`)
  zurueck('/admin/kunden', 'ok', `„${kunde.praxis}" gelöscht.`)
}

// ── Kundenkonto (Anmeldung im Programm) ──────────────────────────────────────

/** E-Mail ändern und/oder neues Startpasswort vergeben. */
export async function kontoSpeichern(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  const kunde = id ? await ladeKunde(id) : null
  if (!kunde) zurueck('/admin/kunden', 'fehler', 'Diesen Kunden gibt es nicht.')
  const pfad = `/admin/kunden/${id}`
  const email = text(f, 'konto_email', 200).toLowerCase()
  const passwort = String(f.get('konto_passwort') ?? '').trim().slice(0, 200)
  const fehler = await setzeKonto(id, email, passwort)
  if (fehler) zurueck(pfad, 'fehler', fehler)
  await protokolliere(admin.email, passwort ? 'Konto: Startpasswort vergeben' : 'Konto geändert', `kunde:${id}`, email)
  if (!passwort) zurueck(pfad, 'ok', 'Gespeichert.')
  const versandt = f.get('konto_senden') === 'ja' && (await sendeZugangsdaten(email, kunde.praxis, passwort))
  zurueck(pfad, 'ok', versandt ? `Startpasswort vergeben und an ${email} geschickt.` : 'Startpasswort vergeben — bitte selbst an die Praxis weitergeben.')
}

/** Der Arzt des Kontos (ein Login, ein Arzt): Name, LANR, Versorgungsauftrag — kommt beim nächsten Abgleich im Programm an. */
export async function arztSpeichern(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  const kunde = id ? await ladeKunde(id) : null
  if (!kunde) zurueck('/admin/kunden', 'fehler', 'Diesen Kunden gibt es nicht.')
  const pfad = `/admin/kunden/${id}`
  const arzt = { name: text(f, 'arzt_name', 120), lanr: text(f, 'arzt_lanr', 20), umfang: text(f, 'arzt_umfang', 4) }
  const fehler = await setzeArzt(id, arzt)
  if (fehler) zurueck(pfad, 'fehler', fehler)
  await protokolliere(admin.email, 'Konto: Arzt geändert', `kunde:${id}`, arzt.name || arzt.lanr ? `${arzt.name.trim()}, LANR ${arzt.lanr.replace(/\s+/g, '')}` : 'entfernt')
  zurueck(pfad, 'ok', 'Arzt gespeichert. Das Programm übernimmt ihn bei der nächsten Anmeldung oder beim nächsten Abgleich.')
}

export async function kontoGeraeteAbmelden(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  const n = await meldeGeraeteAb(id)
  await protokolliere(admin.email, 'Konto: Rechner abgemeldet', `kunde:${id}`, `${n}`)
  zurueck(`/admin/kunden/${id}`, 'ok', `${n === 1 ? '1 Rechner' : `${n} Rechner`} abgemeldet — sie müssen sich bei der nächsten Prüfung neu anmelden.`)
}

export async function kontoEntfernen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  const weg = await loescheKonto(id)
  if (weg) await protokolliere(admin.email, 'Konto gelöscht', `kunde:${id}`)
  zurueck(`/admin/kunden/${id}`, 'ok', weg ? 'Konto gelöscht. Angemeldete Rechner verlieren den Zugang bei der nächsten Prüfung.' : 'Es gab kein Konto.')
}

// ── Lizenzen ─────────────────────────────────────────────────────────────────

/** Lizenz von Hand: legt sie an und stellt den Schlüssel aus. */
export async function lizenzAnlegen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const zurueckPfad = ziel(f, '/admin/lizenzen/neu')
  const kundeId = Number(text(f, 'kunde', 12))
  const kunde = kundeId ? await ladeKunde(kundeId) : null
  if (!kunde) zurueck(zurueckPfad, 'fehler', 'Bitte einen Kunden wählen (oder zuerst anlegen).')
  const tarifId: TarifId = LIZENZ.id
  const bis = text(f, 'bis', 10)
  if (!TAG.test(bis) || bis <= alsTag(Date.now())) zurueck(zurueckPfad, 'fehler', 'Das Datum „gültig bis" muss in der Zukunft liegen.')
  // Der Bezirk wird ausdrücklich gewählt — kein Rückgriff auf den Kunden oder Westfalen-Lippe.
  const region = text(f, 'region', 20)
  if (!bezirk(region)?.verfuegbar) zurueck(zurueckPfad, 'fehler', 'Bitte das Bundesland (KV-Bezirk) wählen, für das die Lizenz gilt.')
  const preisEingabe = text(f, 'preis', 12).replace(',', '.')
  const preisMonat = preisEingabe === '' ? tarif(tarifId).preisMonat : Number(preisEingabe)
  if (!Number.isFinite(preisMonat) || preisMonat < 0 || preisMonat > 100_000) zurueck(zurueckPfad, 'fehler', 'Der Preis je Monat ist keine gültige Zahl.')
  const nr = text(f, 'nr', 40) || (await naechsteNummer(new Date().getFullYear()))
  if (!/^[A-Z0-9-]{4,40}$/.test(nr)) zurueck(zurueckPfad, 'fehler', 'Die Lizenznummer darf nur aus Großbuchstaben, Ziffern und „-" bestehen.')
  if (await ladeLizenz(nr)) zurueck(zurueckPfad, 'fehler', `Die Nummer ${nr} gibt es schon.`)
  // Anmeldung im Programm: E-Mail und Startpasswort. Ein bestehendes Konto bleibt, außer es gibt ein neues Startpasswort.
  const kontoEmail = text(f, 'konto_email', 200)
  const kontoPasswort = String(f.get('konto_passwort') ?? '').trim().slice(0, 200)
  const kontoAendern = kontoPasswort !== '' || !(await kontoVon(kunde.id))
  if (kontoAendern) {
    const mangel = await kontoMangel(kunde.id, kontoEmail, kontoPasswort)
    if (mangel) zurueck(zurueckPfad, 'fehler', mangel)
  }
  // Ein Login, ein Arzt: Name, LANR und Versorgungsauftrag gleich mit (leer lassen = später auf der Kundenseite).
  const arzt = { name: text(f, 'arzt_name', 120), lanr: text(f, 'arzt_lanr', 20), umfang: text(f, 'arzt_umfang', 4) }
  const arztFehler = await arztMangel(kunde.id, arzt)
  if (typeof arztFehler === 'string') zurueck(zurueckPfad, 'fehler', arztFehler)

  const lizenz: Lizenz = { nr, kunde: kunde.praxis, bis, merkmale: [...tarif(tarifId).merkmale], regionen: [region], ausgestellt: alsTag(Date.now()) }
  let schluessel: string | null
  try {
    schluessel = signiere(lizenz)
  } catch (fehler) {
    zurueck(zurueckPfad, 'fehler', fehlertext(fehler))
  }
  await zeilen(
    `INSERT INTO lizenzen (nr, kunde_id, tarif, bis, ausgestellt, region, quelle, preis_monat_cent, notiz) VALUES ($1,$2,$3,$4,$5,$6,'manuell',$7,$8)`,
    [nr, kunde.id, tarifId, bis, lizenz.ausgestellt, region, Math.round(preisMonat * 100), text(f, 'notiz', 2000)]
  )
  // Eine bezahlte Lizenz macht den Kunden zum zahlenden Kunden (Gebühr nach Tarif, falls noch keine gewählt).
  // Eine kostenlose Lizenz (Preis 0, etwa zum Testen) ändert Status und Gebühr nicht.
  if (preisMonat > 0 && (kunde.status !== 'kunde' || !kunde.aktiv || !kunde.gebuehr_monat_cent)) {
    await zeilen(`UPDATE kunden SET status = 'kunde', aktiv = true, gebuehr_monat_cent = COALESCE(gebuehr_monat_cent, $2), geaendert = now() WHERE id = $1`, [kunde.id, tarif(tarifId).preisMonat * 100])
  }
  if (schluessel) await zeilen(`INSERT INTO schluessel (lizenz_nr, schluessel, tarif, bis, quelle) VALUES ($1,$2,$3,$4,'manuell')`, [nr, schluessel, tarifId, bis])
  await protokolliere(admin.email, 'Lizenz angelegt', nr, `${kunde.praxis} bis ${bis}${schluessel ? '' : ' (ohne Schlüssel: LIZENZ_PRIVAT fehlt)'}`)
  let kontoText = ''
  if (kontoAendern) {
    const fehler = await setzeKonto(kunde.id, kontoEmail, kontoPasswort)
    if (fehler) kontoText = ` Das Konto ließ sich nicht speichern: ${fehler}`
    else {
      await protokolliere(admin.email, 'Konto: Startpasswort vergeben', `kunde:${kunde.id}`, kontoEmail.toLowerCase())
      const versandt = f.get('konto_senden') === 'ja' && (await sendeZugangsdaten(kontoEmail.toLowerCase(), kunde.praxis, kontoPasswort))
      kontoText = versandt ? ` Zugangsdaten an ${kontoEmail.toLowerCase()} geschickt.` : ` Anmeldung für ${kontoEmail.toLowerCase()} eingerichtet — Startpasswort bitte selbst weitergeben.`
    }
  }
  if (arztFehler !== null && (await kontoVon(kunde.id))) {
    const fehler = await setzeArzt(kunde.id, arzt)
    if (fehler) kontoText += ` Der Arzt ließ sich nicht speichern: ${fehler}`
    else await protokolliere(admin.email, 'Konto: Arzt geändert', `kunde:${kunde.id}`, `${arztFehler.name}, LANR ${arztFehler.lanr}`)
  }
  zurueck(`/admin/lizenzen/${encodeURIComponent(nr)}`, 'ok', (schluessel ? 'Lizenz angelegt und Schlüssel ausgestellt.' : 'Lizenz angelegt. Ein Schlüssel ließ sich nicht ausstellen: LIZENZ_PRIVAT ist nicht gesetzt.') + kontoText)
}

/** Stellt einen neuen Schlüssel bis `bis` aus, speichert das Datum und kehrt mit Meldung zur Lizenzseite zurück. */
async function stelleNeuAus(admin: { email: string }, l: NonNullable<Awaited<ReturnType<typeof ladeLizenz>>>, bis: string, protokoll: string, meldung: string): Promise<never> {
  const pfad = `/admin/lizenzen/${encodeURIComponent(l.nr)}`
  const lizenz: Lizenz = { nr: l.nr, kunde: l.praxis ?? 'Praxis', bis, merkmale: merkmaleVon(l), regionen: [l.region], ausgestellt: alsTag(Date.now()) }
  let schluessel: string | null
  try {
    schluessel = signiere(lizenz)
  } catch (fehler) {
    zurueck(pfad, 'fehler', fehlertext(fehler))
  }
  if (!schluessel) zurueck(pfad, 'fehler', 'LIZENZ_PRIVAT ist nicht gesetzt — ohne privaten Schlüssel lässt sich kein Schlüssel ausstellen.')
  await zeilen('UPDATE lizenzen SET bis = $2, ausgestellt = $3, geaendert = now() WHERE nr = $1', [l.nr, bis, lizenz.ausgestellt])
  await zeilen(`INSERT INTO schluessel (lizenz_nr, schluessel, tarif, bis, quelle) VALUES ($1,$2,$3,$4,'manuell') ON CONFLICT (schluessel) DO NOTHING`, [l.nr, schluessel, l.tarif, bis])
  await protokolliere(admin.email, protokoll, l.nr, `gültig bis ${bis}`)
  zurueck(pfad, 'ok', `${meldung} Das Programm der Praxis holt den neuen Schlüssel beim nächsten Abgleich (beim Öffnen, spätestens nach sechs Stunden).`)
}

/** Neuer Schlüssel mit neuem Datum (oder demselben, etwa nach Namensänderung). */
export async function lizenzVerlaengern(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const nr = text(f, 'nr', 40)
  const l = await ladeLizenz(nr)
  if (!l) zurueck('/admin/lizenzen', 'fehler', 'Diese Lizenz gibt es nicht.')
  const bis = text(f, 'bis', 10)
  if (!TAG.test(bis)) zurueck(`/admin/lizenzen/${encodeURIComponent(nr)}`, 'fehler', 'Bitte ein Datum wählen.')
  await stelleNeuAus(admin, l, bis, 'Neuer Schlüssel', `Neuer Schlüssel bis ${bis} ausgestellt.`)
}

/**
 * Testzeit einer einzelnen Praxis abweichend vom Standard (TESTTAGE) einstellen:
 * Dauer in Tagen ab Testbeginn (Tag, an dem die Testlizenz angelegt wurde). Kürzen geht auch.
 */
export async function lizenzTestzeit(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const nr = text(f, 'nr', 40)
  const pfad = `/admin/lizenzen/${encodeURIComponent(nr)}`
  const l = await ladeLizenz(nr)
  if (!l) zurueck('/admin/lizenzen', 'fehler', 'Diese Lizenz gibt es nicht.')
  if (l.quelle !== 'test') zurueck(pfad, 'fehler', 'Das ist keine Testlizenz.')
  const tage = Number(text(f, 'tage', 4))
  if (!Number.isInteger(tage) || tage < 1 || tage > TESTTAGE_MAX) zurueck(pfad, 'fehler', `Bitte eine Testzeit von 1 bis ${TESTTAGE_MAX} Tagen eintragen.`)
  const bis = testEnde(alsTag(new Date(l.angelegt)), tage)
  await stelleNeuAus(admin, l, bis, 'Testzeit geändert', `Testzeit auf ${tage} ${tage === 1 ? 'Tag' : 'Tage'} gesetzt (bis ${bis}).`)
}

export async function lizenzBearbeiten(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const nr = text(f, 'nr', 40)
  const pfad = `/admin/lizenzen/${encodeURIComponent(nr)}`
  if (!(await ladeLizenz(nr))) zurueck('/admin/lizenzen', 'fehler', 'Diese Lizenz gibt es nicht.')
  const preis = Number(text(f, 'preis', 12).replace(',', '.'))
  if (!Number.isFinite(preis) || preis < 0) zurueck(pfad, 'fehler', 'Der Preis je Monat ist keine gültige Zahl.')
  const kundeId = Number(text(f, 'kunde', 12)) || null
  const alt = (await ladeLizenz(nr))!
  // Es gibt nur noch eine Lizenz: Alte Basis-/Pro-Lizenzen behalten ihre Kennung (und damit ihren Preis in der Übersicht).
  const tarifId = alt.tarif
  const region = text(f, 'region', 20) || alt.region
  if (region !== alt.region && !bezirk(region)?.verfuegbar) zurueck(pfad, 'fehler', 'Diesen KV-Bezirk gibt es (noch) nicht.')
  await zeilen('UPDATE lizenzen SET preis_monat_cent = $2, notiz = $3, kunde_id = $4, tarif = $5, region = $6, geaendert = now() WHERE nr = $1', [nr, Math.round(preis * 100), text(f, 'notiz', 2000), kundeId, tarifId, region])
  // Bezirk oder Praxis umgestellt: gleich den passenden Schlüssel ausstellen (sonst tut es der nächste Abgleich des Programms).
  const umgestellt = region !== alt.region || kundeId !== alt.kunde_id
  let zusatz = ''
  if (umgestellt) {
    const neu = await ladeLizenz(nr)
    try {
      const schluessel = signiere({ nr, kunde: neu?.praxis ?? 'Praxis', bis: alt.bis, merkmale: merkmaleVon(alt), regionen: [region], ausgestellt: alsTag(Date.now()) })
      if (schluessel) await zeilen(`INSERT INTO schluessel (lizenz_nr, schluessel, tarif, bis, quelle) VALUES ($1,$2,$3,$4,'manuell') ON CONFLICT (schluessel) DO NOTHING`, [nr, schluessel, tarifId, alt.bis])
    } catch {
      // Dann stellt der Abgleich des Programms den Schlüssel aus.
    }
    zusatz = ' Das Programm der Praxis übernimmt die Umstellung beim nächsten Abgleich (beim Öffnen, spätestens nach sechs Stunden).'
  }
  await protokolliere(admin.email, 'Lizenz geändert', nr, umgestellt ? `${bezirk(region)?.kurz ?? region}` : '')
  zurueck(pfad, 'ok', `Gespeichert.${zusatz}`)
}

export async function lizenzSperren(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const nr = text(f, 'nr', 40)
  const sperren = text(f, 'sperren', 5) === '1'
  const grund = text(f, 'grund', 300)
  const pfad = `/admin/lizenzen/${encodeURIComponent(nr)}`
  if (sperren && !grund) zurueck(pfad, 'fehler', 'Bitte einen Grund für die Sperre angeben.')
  const z = await zeile('UPDATE lizenzen SET gesperrt = $2, sperrgrund = $3, geaendert = now() WHERE nr = $1 RETURNING nr', [nr, sperren, sperren ? grund : ''])
  if (!z) zurueck('/admin/lizenzen', 'fehler', 'Diese Lizenz gibt es nicht.')
  vergissSperrliste()
  await protokolliere(admin.email, sperren ? 'Lizenz gesperrt' : 'Sperre aufgehoben', nr, grund)
  zurueck(pfad, 'ok', sperren ? 'Gesperrt. Das Programm der Praxis sperrt beim nächsten Abgleich (beim Öffnen, spätestens nach sechs Stunden).' : 'Sperre aufgehoben. Mit dem nächsten Abgleich ist das Programm wieder offen.')
}

// ── Schlüssel ────────────────────────────────────────────────────────────────

export interface Pruefung {
  ok: boolean
  text: string
  angaben?: { nr: string; kunde: string; bis: string; tarif: string; regionen: string; ausgestellt: string; bekannt: boolean; gesperrt: boolean }
}

/** Was steht in einem Schlüssel, und nimmt das Programm ihn an? */
export async function schluesselPruefen(_vorher: Pruefung | null, f: FormData): Promise<Pruefung> {
  await brauchtAdmin()
  const eingabe = String(f.get('schluessel') ?? '').slice(0, 2000)
  if (!eingabe.trim()) return { ok: false, text: 'Bitte einen Schlüssel einfügen.' }
  const lizenz = pruefeSchluessel(eingabe, oeffentlicheSchluessel())
  if (!lizenz) return { ok: false, text: 'Das Programm nimmt diesen Schlüssel nicht an: unvollständig, verändert oder mit einem unbekannten Schlüssel unterschrieben.' }
  const eintrag = await ladeLizenz(lizenz.nr)
  return {
    ok: true,
    text: 'Echt — das Programm nimmt diesen Schlüssel an.',
    angaben: {
      nr: lizenz.nr,
      kunde: lizenz.kunde,
      bis: lizenz.bis,
      tarif: tarifVon(lizenz.merkmale).name,
      regionen: lizenz.regionen.join(', ') || 'alle',
      ausgestellt: lizenz.ausgestellt,
      bekannt: !!eintrag,
      gesperrt: !!eintrag?.gesperrt,
    },
  }
}

// ── Kosten ───────────────────────────────────────────────────────────────────

export async function kostenSpeichern(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const bezeichnung = text(f, 'bezeichnung', 120)
  const betrag = Number(text(f, 'betrag', 12).replace(',', '.'))
  const rhythmus = text(f, 'rhythmus', 10)
  if (!bezeichnung || !Number.isFinite(betrag) || betrag < 0) zurueck('/admin/umsatz', 'fehler', 'Bitte Bezeichnung und Betrag angeben.')
  const monat = rhythmus === 'jahr' ? betrag / 12 : betrag
  await zeilen('INSERT INTO kosten (bezeichnung, betrag_monat_cent, kategorie) VALUES ($1, $2, $3)', [bezeichnung, Math.round(monat * 100), text(f, 'kategorie', 40) || 'Betrieb'])
  await protokolliere(admin.email, 'Kosten erfasst', '', `${bezeichnung}: ${betrag} €/${rhythmus === 'jahr' ? 'Jahr' : 'Monat'}`)
  zurueck('/admin/umsatz', 'ok', 'Kosten eingetragen.')
}

export async function kostenUmschalten(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  if (text(f, 'loeschen', 2) === '1') {
    await zeilen('DELETE FROM kosten WHERE id = $1', [id])
    await protokolliere(admin.email, 'Kosten gelöscht', `kosten:${id}`)
    zurueck('/admin/umsatz', 'ok', 'Gelöscht.')
  }
  await zeilen('UPDATE kosten SET aktiv = NOT aktiv WHERE id = $1', [id])
  zurueck('/admin/umsatz', 'ok', 'Geändert.')
}

// ── Paddle ───────────────────────────────────────────────────────────────────

export async function paddleAbgleichen(): Promise<void> {
  const admin = await brauchtAdmin()
  let meldung: string
  try {
    const a = await gleicheAb()
    meldung = `Abgleich fertig: ${a.kaeufe} Käufe aus ${a.transaktionen} Transaktionen, ${a.abos} Abos.${a.ohneSchluessel ? ' Ohne LIZENZ_PRIVAT wurden keine Schlüssel eingetragen.' : ''}`
    await protokolliere(admin.email, 'Abgleich mit Paddle', '', meldung)
  } catch (fehler) {
    zurueck('/admin/einstellungen', 'fehler', `Abgleich gescheitert: ${fehlertext(fehler)}`)
  }
  zurueck('/admin/einstellungen', 'ok', meldung)
}

// ── Eigene Reiter ────────────────────────────────────────────────────────────

export async function reiterAnlegen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const titel = text(f, 'titel', 40)
  const adresse = text(f, 'adresse', 500)
  let gueltig = false
  try {
    gueltig = new URL(adresse).protocol === 'https:'
  } catch {}
  if (!titel || !gueltig) zurueck('/admin/einstellungen', 'fehler', 'Bitte einen Titel und eine Adresse mit https:// angeben.')
  await zeilen('INSERT INTO admin_reiter (titel, adresse, reihenfolge) VALUES ($1, $2, (SELECT coalesce(max(reihenfolge), 0) + 1 FROM admin_reiter))', [titel, adresse])
  await protokolliere(admin.email, 'Reiter angelegt', '', `${titel} → ${adresse}`)
  zurueck('/admin/einstellungen', 'ok', `Reiter „${titel}" angelegt.`)
}

export async function reiterLoeschen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  await zeilen('DELETE FROM admin_reiter WHERE id = $1', [id])
  await protokolliere(admin.email, 'Reiter gelöscht', '', String(id))
  zurueck('/admin/einstellungen', 'ok', 'Reiter entfernt.')
}

// ── Fehler und Wünsche ───────────────────────────────────────────────────────

/** Status und Notiz einer Meldung. Erledigt/abgelehnt merkt sich den Zeitpunkt (für die Löschfrist der Bilder). */
export async function meldungBearbeiten(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  const vorher = id ? await ladeMeldung(id) : null
  if (!vorher) zurueck('/admin/meldungen', 'fehler', 'Diese Meldung gibt es nicht.')
  const status = (text(f, 'status', 20) || vorher.status) as Meldungsstatus
  if (!(status in MELDUNGSSTATUS)) zurueck(`/admin/meldungen/${id}`, 'fehler', 'Unbekannter Status.')
  const notiz = f.has('notiz') ? text(f, 'notiz', 4000) : vorher.notiz
  await zeilen(
    `UPDATE meldungen SET status = $1, notiz = $2, geaendert = now(),
       abgeschlossen = CASE WHEN $1 IN ('erledigt', 'abgelehnt') THEN COALESCE(abgeschlossen, now()) ELSE NULL END
     WHERE id = $3`,
    [status, notiz, id]
  )
  if (status !== vorher.status) await protokolliere(admin.email, 'Meldung bearbeitet', `meldung:${id}`, `${MELDUNGSSTATUS[vorher.status] ?? vorher.status} → ${MELDUNGSSTATUS[status]}`)
  // Aus der Liste heraus (Schnellwahl) zurück zur Liste, sonst zur Meldung.
  zurueck(ziel(f, `/admin/meldungen/${id}`), 'ok', status !== vorher.status ? `Meldung ${id}: ${MELDUNGSSTATUS[status]}.` : 'Gespeichert.')
}

export async function meldungBildLoeschen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  await zeilen('UPDATE meldungen SET bild = NULL, geaendert = now() WHERE id = $1', [id])
  await protokolliere(admin.email, 'Bild einer Meldung gelöscht', `meldung:${id}`, '')
  zurueck(`/admin/meldungen/${id}`, 'ok', 'Bild gelöscht.')
}

export async function meldungLoeschen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const id = Number(text(f, 'id', 12))
  await zeilen('DELETE FROM meldungen WHERE id = $1', [id])
  await protokolliere(admin.email, 'Meldung gelöscht', `meldung:${id}`, '')
  zurueck('/admin/meldungen', 'ok', `Meldung ${id} gelöscht.`)
}

// ── Rechtstexte (AGB, Datenschutz) ───────────────────────────────────────────

const rechtstextArt = (f: FormData): RechtstextArt => {
  const art = text(f, 'art', 20)
  return istRechtstextArt(art) ? art : 'agb'
}
const rechtstextPfad = (art: RechtstextArt) => `/admin/rechtstexte?art=${art}`
const websiteNeu = (art: RechtstextArt) => revalidatePath(RECHTSTEXTE[art].pfad)

export async function rechtstextSpeichern(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const art = rechtstextArt(f)
  const roh = String(f.get('inhalt') ?? '')
  const veroeffentlichen = text(f, 'aktion', 20) === 'veroeffentlichen'
  const t = RECHTSTEXTE[art]
  if (roh.length > RECHTSTEXT_MAX * 2) zurueck(rechtstextPfad(art), 'fehler', 'Der Text ist zu lang.')
  if (!hatInhalt(roh)) zurueck(rechtstextPfad(art), 'fehler', 'Der Text ist leer — nichts gespeichert.')
  let id = 0
  try {
    id = await speichereFassung(art, roh, veroeffentlichen, admin.email)
  } catch (fehler) {
    zurueck(rechtstextPfad(art), 'fehler', `Nicht gespeichert: ${fehlertext(fehler)}`)
  }
  await protokolliere(admin.email, veroeffentlichen ? `${t.kurz} veröffentlicht` : `${t.kurz} als Entwurf gespeichert`, `rechtstext:${id}`, `${saeubere(roh).length} Zeichen`)
  if (veroeffentlichen) websiteNeu(art)
  zurueck(rechtstextPfad(art), 'ok', veroeffentlichen ? `Fassung ${id} gespeichert und auf der Website veröffentlicht.` : `Fassung ${id} als Entwurf gespeichert. Die Website zeigt weiter die bisherige Fassung.`)
}

export async function rechtstextErneutVeroeffentlichen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const art = rechtstextArt(f)
  const alt = Number(text(f, 'id', 12))
  const id = await veroeffentlicheErneut(art, alt, admin.email)
  if (!id) zurueck(rechtstextPfad(art), 'fehler', 'Diese Fassung gibt es nicht.')
  await protokolliere(admin.email, `${RECHTSTEXTE[art].kurz} veröffentlicht`, `rechtstext:${id}`, `aus Fassung ${alt}`)
  websiteNeu(art)
  zurueck(rechtstextPfad(art), 'ok', `Fassung ${alt} ist wieder online (als neue Fassung ${id}).`)
}

export async function rechtstextZuruecknehmen(f: FormData): Promise<void> {
  const admin = await brauchtAdmin()
  const art = rechtstextArt(f)
  await nimmVeroeffentlichungZurueck(art)
  await protokolliere(admin.email, `${RECHTSTEXTE[art].kurz}: Veröffentlichung zurückgenommen`, `rechtstext:${art}`, 'Website zeigt den eingebauten Text')
  websiteNeu(art)
  zurueck(rechtstextPfad(art), 'ok', 'Die Website zeigt wieder den eingebauten Text.')
}

// ── Erklärvideo der Website ──────────────────────────────────────────────────
// Hochladen läuft nicht über eine Server Action (Größenlimit), sondern über /api/admin/erklaervideo.

export async function erklaervideoEntfernen(): Promise<void> {
  const admin = await brauchtAdmin()
  const weg = await loescheVideo()
  await protokolliere(admin.email, 'Erklärvideo entfernt', 'erklaervideo', weg ? '' : 'war keins da')
  revalidatePath('/')
  zurueck('/admin/erklaervideo', 'ok', 'Das Video ist entfernt. Die Startseite zeigt den Abschnitt nicht mehr.')
}
