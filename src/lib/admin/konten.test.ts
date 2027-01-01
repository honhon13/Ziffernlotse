import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Lizenz } from '@kern/produkt/lizenz'
import { eingebaut, setzeDatenbank, zeile, zeilen } from './db'
import { entsperreGeraet, richteTestzugangEin, sorgeFuerKonto, erzeugeCode, kontoMangel, kontoVon, loescheKonto, meldeGeraeteAb, meldeKontoAn, pruefeGeraet, setzeArzt, setzeArztVomProgramm, setzeKonto, setzeMitCode } from './konten'

/** Im Test unterschreibt ein Stellvertreter — er schreibt Nummer, Bezirk und Datum in den „Schlüssel“. */
const ausgestellt: Lizenz[] = []
const signiere = (l: Lizenz) => {
  ausgestellt.push(l)
  return `ZL1-test.${l.nr}.${l.regionen[0]}.${l.bis}`
}
const START = 'start-Passwort-2027'
const anmeldung = (mehr: Partial<Parameters<typeof meldeKontoAn>[0]> = {}) => ({ email: 'Praxis@Beispiel.de', passwort: START, region: 'kvwl', geraet: 'Windows 1.0', ip: '10.0.0.1', ...mehr })

describe('Kundenkonto', () => {
  let kunde = 0
  beforeAll(async () => {
    setzeDatenbank(await eingebaut())
    kunde = (await zeile<{ id: number }>(`INSERT INTO kunden (praxis, email, status) VALUES ('Praxis Beispiel', 'praxis@beispiel.de', 'kunde') RETURNING id`))!.id
    await zeilen(`INSERT INTO lizenzen (nr, kunde_id, tarif, bis, ausgestellt, region) VALUES ('ZL-1', $1, 'basis', '2099-12-31', '2026-12-11', 'kvwl'), ('ZL-2', $1, 'pro', '2099-06-30', '2026-12-11', 'kvb')`, [kunde])
  })
  afterAll(() => setzeDatenbank(null))

  it('verlangt E-Mail und ein ordentliches Startpasswort', async () => {
    expect(await kontoMangel(kunde, 'keine-mail', START)).toMatch(/E-Mail/)
    expect(await kontoMangel(kunde, 'praxis@beispiel.de', '')).toMatch(/Startpasswort/)
    expect(await kontoMangel(kunde, 'praxis@beispiel.de', 'kurz')).toMatch(/Startpasswort braucht mindestens/)
    expect(await setzeKonto(kunde, 'Praxis@Beispiel.de', START)).toBeNull()
    expect(await kontoVon(kunde)).toMatchObject({ email: 'praxis@beispiel.de', muss_aendern: true, geraete: 0 })
    const andere = (await zeile<{ id: number }>(`INSERT INTO kunden (praxis) VALUES ('Andere') RETURNING id`))!.id
    expect(await kontoMangel(andere, 'praxis@beispiel.de', START)).toMatch(/anderer Kunde/)
  })

  it('lässt das Startpasswort stehen, wenn kein Schlüssel ausgestellt werden kann', async () => {
    expect(await meldeKontoAn(anmeldung({ neu: 'Eigenes-Passwort-99' }), () => null)).toMatchObject({ ok: false, status: 503 })
    expect(await kontoVon(kunde)).toMatchObject({ muss_aendern: true, geraete: 0 })
  })

  it('lässt beim ersten Mal nur mit neuem Passwort hinein', async () => {
    expect(await meldeKontoAn(anmeldung({ passwort: 'falsch-falsch-falsch' }), signiere)).toMatchObject({ ok: false, status: 401 })
    expect(await meldeKontoAn(anmeldung({ email: 'gibt-es@nicht.de' }), signiere)).toMatchObject({ ok: false, status: 401 })
    expect(await meldeKontoAn(anmeldung(), signiere)).toMatchObject({ ok: false, status: 409, mussAendern: true })
    expect(await meldeKontoAn(anmeldung({ neu: START }), signiere)).toMatchObject({ ok: false, status: 422 })
    expect(await meldeKontoAn(anmeldung({ neu: 'kurz' }), signiere)).toMatchObject({ ok: false, status: 422 })
    const a = await meldeKontoAn(anmeldung({ neu: 'Eigenes-Passwort-99' }), signiere)
    // Die Kundennummer geht mit — daran erkennt das Programm das Konto wieder (eigener Datenordner je Konto).
    expect(a).toMatchObject({ ok: true, email: 'praxis@beispiel.de', kunde, schluessel: 'ZL1-test.ZL-1.kvwl.2099-12-31' })
    expect(a.ok && a.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    // Die Wiederherstellungshilfe: ein Zufallswert je Konto, beim Konto vermerkt (bei jeder Anmeldung derselbe).
    expect(a.ok && a.hilfe).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect((await zeile<{ datenhilfe: string }>('SELECT datenhilfe FROM konten WHERE kunde_id = $1', [kunde]))?.datenhilfe).toBe(a.ok && a.hilfe)
    // Das Startpasswort gilt nicht mehr.
    expect(await meldeKontoAn(anmeldung(), signiere)).toMatchObject({ ok: false, status: 401 })
    expect(await kontoVon(kunde)).toMatchObject({ muss_aendern: false, geraete: 1 })
  })

  it('wählt die Lizenz des Bezirks und stellt fehlende Schlüssel einmal aus', async () => {
    const vorher = ausgestellt.length
    const bayern = await meldeKontoAn(anmeldung({ passwort: 'Eigenes-Passwort-99', region: 'kvb' }), signiere)
    expect(bayern).toMatchObject({ ok: true, schluessel: 'ZL1-test.ZL-2.kvb.2099-06-30' })
    expect(ausgestellt.length).toBe(vorher + 1)
    // Ohne passenden Bezirk: die am längsten gültige.
    expect(await meldeKontoAn(anmeldung({ passwort: 'Eigenes-Passwort-99', region: 'kvno' }), signiere)).toMatchObject({ ok: true, schluessel: 'ZL1-test.ZL-1.kvwl.2099-12-31' })
  })

  it('prüft im Hintergrund und beendet den Zugang bei Deaktivierung, Sperre und Abmeldung', async () => {
    const a = await meldeKontoAn(anmeldung({ passwort: 'Eigenes-Passwort-99' }), signiere)
    const token = a.ok ? a.token! : ''
    expect(await pruefeGeraet(token, 'kvwl', signiere)).toMatchObject({ ok: true, schluessel: 'ZL1-test.ZL-1.kvwl.2099-12-31' })
    expect(await pruefeGeraet('unbekannt-unbekannt-unbekannt', 'kvwl', signiere)).toMatchObject({ ok: false, status: 401 })

    // Verlängert: Die Prüfung bringt den neuen Schlüssel mit.
    await zeilen(`UPDATE lizenzen SET bis = '2100-12-31' WHERE nr = 'ZL-1'`)
    expect(await pruefeGeraet(token, 'kvwl', signiere)).toMatchObject({ ok: true, schluessel: 'ZL1-test.ZL-1.kvwl.2100-12-31' })

    await zeilen('UPDATE kunden SET aktiv = false WHERE id = $1', [kunde])
    expect(await pruefeGeraet(token, 'kvwl', signiere)).toMatchObject({ ok: false, status: 403 })
    expect(await meldeKontoAn(anmeldung({ passwort: 'Eigenes-Passwort-99' }), signiere)).toMatchObject({ ok: false, status: 403 })
    await zeilen('UPDATE kunden SET aktiv = true WHERE id = $1', [kunde])

    await zeilen('UPDATE lizenzen SET gesperrt = true WHERE kunde_id = $1', [kunde])
    expect(await pruefeGeraet(token, 'kvwl', signiere)).toMatchObject({ ok: false, status: 403, fehler: expect.stringMatching(/gesperrt/) })
    await zeilen('UPDATE lizenzen SET gesperrt = false WHERE kunde_id = $1', [kunde])

    expect(await meldeGeraeteAb(kunde)).toBeGreaterThan(0)
    expect(await pruefeGeraet(token, 'kvwl', signiere)).toMatchObject({ ok: false, status: 401 })
  })

  it('setzt mit einem Code aus der E-Mail ein neues Passwort', async () => {
    expect(await erzeugeCode('gibt-es@nicht.de')).toBeNull()
    const c = await erzeugeCode('PRAXIS@beispiel.de')
    expect(c?.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    const daten = { email: 'praxis@beispiel.de', neu: 'Ganz-neues-Passwort-1', region: 'kvwl', geraet: 'Mac' }
    expect(await setzeMitCode({ ...daten, code: 'AAAA-AAAA' }, signiere)).toMatchObject({ ok: false, status: 401 })
    const a = await setzeMitCode({ ...daten, code: c!.code.toLowerCase().replace('-', ' ') }, signiere)
    expect(a).toMatchObject({ ok: true })
    // Ein Code gilt nur einmal.
    expect(await setzeMitCode({ ...daten, code: c!.code }, signiere)).toMatchObject({ ok: false, status: 401 })
    expect(await meldeKontoAn(anmeldung({ passwort: 'Ganz-neues-Passwort-1', ip: '10.0.0.2' }), signiere)).toMatchObject({ ok: true })
  })

  it('entsperrt bei jedem Öffnen mit Ausweis und Passwort und folgt Umstellungen im Admin', async () => {
    const a = await meldeKontoAn(anmeldung({ passwort: 'Ganz-neues-Passwort-1', ip: '10.0.0.4' }), signiere)
    const token = a.ok ? a.token! : ''
    const d = { passwort: 'Ganz-neues-Passwort-1', region: 'kvwl', ip: '10.0.0.4' }
    expect(await entsperreGeraet(token, d, signiere)).toMatchObject({ ok: true, schluessel: 'ZL1-test.ZL-1.kvwl.2100-12-31' })
    // Falsches Passwort: nur „falsch“, der Rechner bleibt angemeldet.
    expect(await entsperreGeraet(token, { ...d, passwort: 'daneben-daneben-1' }, signiere)).toMatchObject({ ok: false, status: 401, falsch: true })
    expect(await entsperreGeraet('unbekannt-unbekannt-unbekannt', d, signiere)).toEqual({ ok: false, status: 401, fehler: expect.stringMatching(/gilt nicht mehr/) })
    // Im Admin auf Bayern umgestellt: Der nächste Schlüssel sagt es.
    await zeilen(`UPDATE lizenzen SET region = 'kvb' WHERE nr = 'ZL-1'`)
    expect(await entsperreGeraet(token, d, signiere)).toMatchObject({ ok: true, schluessel: 'ZL1-test.ZL-1.kvb.2100-12-31' })
    await zeilen(`UPDATE lizenzen SET region = 'kvwl' WHERE nr = 'ZL-1'`)
    // Neues Startpasswort vom Admin: erst ändern, dann weiter.
    expect(await setzeKonto(kunde, 'praxis@beispiel.de', 'admin-Start-2028')).toBeNull()
    expect(await entsperreGeraet(token, { ...d, passwort: 'admin-Start-2028' }, signiere)).toMatchObject({ ok: false, status: 409, mussAendern: true })
    expect(await entsperreGeraet(token, { ...d, passwort: 'admin-Start-2028', neu: 'Ganz-neues-Passwort-1' }, signiere)).toMatchObject({ ok: true })
    expect(await kontoVon(kunde)).toMatchObject({ muss_aendern: false })
  })

  it('bringt den Arzt des Kontos mit — ein Login, ein Arzt, eine LANR je Konto', async () => {
    const d = { passwort: 'Ganz-neues-Passwort-1', region: 'kvwl', ip: '10.0.0.5' }
    const a = await meldeKontoAn(anmeldung(d), signiere)
    // Noch nichts eingetragen: Das Programm erfährt es und zeigt den Hinweis.
    expect(a).toMatchObject({ ok: true, arzt: null })
    const token = a.ok ? a.token! : ''
    expect(await setzeArzt(kunde, { name: 'Dr. Anna Beispiel', lanr: '123456101', umfang: '1' })).toMatch(/Prüfziffer/)
    expect(await setzeArzt(kunde, { name: '', lanr: '123456601', umfang: '1' })).toMatch(/Namen/)
    expect(await setzeArzt(kunde, { name: '  Dr. Anna   Beispiel ', lanr: '123 456 601', umfang: '0.5' })).toBeNull()
    expect(await kontoVon(kunde)).toMatchObject({ arzt_name: 'Dr. Anna Beispiel', arzt_lanr: '123456601', arzt_umfang: 0.5 })
    const anna = { name: 'Dr. Anna Beispiel', lanr: '123456601', umfang: 0.5 }
    expect(await pruefeGeraet(token, 'kvwl', signiere)).toMatchObject({ ok: true, arzt: anna })
    expect(await entsperreGeraet(token, d, signiere)).toMatchObject({ ok: true, arzt: anna })
    expect(await meldeKontoAn(anmeldung(d), signiere)).toMatchObject({ ok: true, arzt: anna })
    // Dieselbe LANR an einem zweiten Konto: abgelehnt.
    const zweite = (await zeile<{ id: number }>(`INSERT INTO kunden (praxis, status) VALUES ('Praxis Beispiel', 'kunde') RETURNING id`))!.id
    expect(await setzeArzt(zweite, anna)).toMatch(/zuerst das Konto/)
    expect(await setzeKonto(zweite, 'bert@beispiel.de', START)).toBeNull()
    expect(await setzeArzt(zweite, anna)).toMatch(/anderen Konto/)
    expect(await setzeArzt(zweite, { name: 'Bert Muster', lanr: '250000703', umfang: 1 })).toBeNull()
    // Leer: wieder „nicht eingetragen“.
    expect(await setzeArzt(zweite, { name: '', lanr: '', umfang: '' })).toBeNull()
    expect(await kontoVon(zweite)).toMatchObject({ arzt_name: '', arzt_lanr: '' })

    // ── Im Programm selbst eingetragen (Einstellungen): gespeichert wird am Konto ──
    await zeilen(`INSERT INTO lizenzen (nr, kunde_id, tarif, bis, ausgestellt, region) VALUES ('ZL-3', $1, 'lizenz', '2099-12-31', '2026-12-11', 'kvwl')`, [zweite])
    const b = await meldeKontoAn(anmeldung({ email: 'bert@beispiel.de', neu: 'Zweites-Kennwort-55', ip: '10.0.0.6' }), signiere)
    expect(b).toMatchObject({ ok: true, arzt: null })
    const bert = b.ok ? b.token! : ''
    expect(await setzeArztVomProgramm('kein-gueltiger-ausweis-0123456789', { name: 'Bert Muster', lanr: '250000703', umfang: 1 })).toMatchObject({ ok: false, status: 401 })
    expect(await setzeArztVomProgramm(bert, { name: 'Bert Muster', lanr: '250000103', umfang: 1 })).toMatchObject({ ok: false, status: 422, fehler: expect.stringMatching(/Prüfziffer/) })
    expect(await setzeArztVomProgramm(bert, { name: '', lanr: '', umfang: 1 })).toMatchObject({ ok: false, status: 422 })
    // Die LANR eines anderen Kontos: abgelehnt — ohne zu verraten, wem sie gehört.
    const fremd = await setzeArztVomProgramm(bert, { name: 'Bert Muster', lanr: anna.lanr, umfang: 1 })
    expect(fremd).toMatchObject({ ok: false, status: 409, fehler: expect.stringMatching(/anderen Konto/) })
    expect(!fremd.ok && fremd.fehler).not.toMatch(/Kunde \d/)
    expect(await setzeArztVomProgramm(bert, { name: ' Bert  Muster ', lanr: '250 000 703', umfang: '0.75' })).toMatchObject({ ok: true, vorher: null, arzt: { name: 'Bert Muster', lanr: '250000703', umfang: 0.75 } })
    expect(await kontoVon(zweite)).toMatchObject({ arzt_name: 'Bert Muster', arzt_lanr: '250000703', arzt_umfang: 0.75 })
    // Der nächste Abgleich bringt ihn mit; berichtigen geht genauso.
    expect(await pruefeGeraet(bert, 'kvwl', signiere)).toMatchObject({ ok: true, arzt: { name: 'Bert Muster', lanr: '250000703', umfang: 0.75 } })
    expect(await setzeArztVomProgramm(bert, { name: 'Dr. Bert Muster', lanr: '250000703', umfang: 1 })).toMatchObject({ ok: true, vorher: { name: 'Bert Muster' }, arzt: { name: 'Dr. Bert Muster', umfang: 1 } })
    // Zugang beendet: keine Änderung mehr.
    await zeilen('UPDATE kunden SET aktiv = false WHERE id = $1', [zweite])
    expect(await setzeArztVomProgramm(bert, { name: 'Bert', lanr: '250000703', umfang: 1 })).toMatchObject({ ok: false, status: 403 })
    await zeilen('UPDATE kunden SET aktiv = true WHERE id = $1', [zweite])
  })

  it('verwirft einen Code nach fünf falschen Versuchen', async () => {
    const c = await erzeugeCode('praxis@beispiel.de')
    const daten = { email: 'praxis@beispiel.de', neu: 'Noch-ein-Passwort-22', region: 'kvwl', geraet: 'Mac' }
    for (let i = 0; i < 5; i++) await setzeMitCode({ ...daten, code: 'BBBB-BBBB' }, signiere)
    expect(await setzeMitCode({ ...daten, code: c!.code }, signiere)).toMatchObject({ ok: false, status: 401 })
  })

  it('bremst nach zehn Fehlversuchen', async () => {
    for (let i = 0; i < 10; i++) await meldeKontoAn(anmeldung({ passwort: 'falsch-falsch-falsch', ip: '10.0.0.9' }), signiere)
    expect(await meldeKontoAn(anmeldung({ passwort: 'Ganz-neues-Passwort-1', ip: '10.0.0.3' }), signiere)).toMatchObject({ ok: false, status: 429 })
  })

  it('richtet für die Testversion Konto und Testlizenz ein — und für einen Kauf ein Konto', async () => {
    const tester = (await zeile<{ id: number }>(`INSERT INTO kunden (praxis, email, status) VALUES ('Praxis Test', 'test@praxis.de', 'test') RETURNING id`))!.id
    const z = await richteTestzugangEin(tester, 'Test@Praxis.de', 'kvb', { name: 'Dr. Test', lanr: '345678805' })
    expect(z).toMatchObject({ email: 'test@praxis.de', passwort: expect.stringMatching(/^[A-Za-z0-9-]{14,20}$/) })
    expect(await zeile(`SELECT tarif, region, quelle, preis_monat_cent FROM lizenzen WHERE kunde_id = $1`, [tester])).toMatchObject({ tarif: 'lizenz', region: 'kvb', quelle: 'test', preis_monat_cent: 0 })
    // Ein Login, ein Arzt: Name und LANR aus dem Formular stehen gleich am Konto.
    expect(await kontoVon(tester)).toMatchObject({ email: 'test@praxis.de', muss_aendern: true, arzt_name: 'Dr. Test', arzt_lanr: '345678805' })
    // Noch einmal geladen: kein neues Passwort, keine zweite Lizenz.
    expect(await richteTestzugangEin(tester, 'test@praxis.de', 'kvb')).toBeNull()
    expect((await zeilen('SELECT 1 FROM lizenzen WHERE kunde_id = $1', [tester])).length).toBe(1)
    // Noch einmal geladen, mit anderer LANR: Der eingetragene Arzt bleibt (das Formular ist ohne Anmeldung erreichbar).
    expect(await richteTestzugangEin(tester, 'test@praxis.de', 'kvb', { name: 'Jemand Anderes', lanr: '111111101' })).toBeNull()
    expect(await kontoVon(tester)).toMatchObject({ arzt_name: 'Dr. Test', arzt_lanr: '345678805' })
    // Ein Testkonto ohne Arzt (von früher): Beim nächsten Laden kommen Name und LANR aus dem Formular ans Konto.
    await setzeArzt(tester, { name: '', lanr: '', umfang: 1 })
    expect(await richteTestzugangEin(tester, 'test@praxis.de', 'kvb', { name: `  Dr.  Test ${'x'.repeat(100)}`, lanr: '345678805' })).toBeNull()
    expect(await kontoVon(tester)).toMatchObject({ arzt_name: `Dr. Test ${'x'.repeat(71)}`, arzt_lanr: '345678805' })
    // Gehört die LANR schon einem anderen Konto, bleibt der Arzt leer — er lässt sich im Programm eintragen.
    const doppelt = (await zeile<{ id: number }>(`INSERT INTO kunden (praxis, email, status) VALUES ('Praxis Doppelt', 'doppelt@praxis.de', 'test') RETURNING id`))!.id
    expect(await richteTestzugangEin(doppelt, 'doppelt@praxis.de', 'kvwl', { name: 'Dr. Doppelt', lanr: '345678805' })).toMatchObject({ email: 'doppelt@praxis.de' })
    expect(await kontoVon(doppelt)).toMatchObject({ arzt_name: '', arzt_lanr: '' })
    // Ein zahlender Kunde ohne Arzt: Die Website trägt nichts ein.
    const zahlt = (await zeile<{ id: number }>(`INSERT INTO kunden (praxis, email, status) VALUES ('Praxis Zahlt', 'zahlt@praxis.de', 'kunde') RETURNING id`))!.id
    await zeilen(`INSERT INTO lizenzen (nr, kunde_id, tarif, bis, ausgestellt, region) VALUES ('ZL-9', $1, 'lizenz', '2099-12-31', '2026-12-11', 'kvwl')`, [zahlt])
    expect(await setzeKonto(zahlt, 'zahlt@praxis.de', START)).toBeNull()
    expect(await richteTestzugangEin(zahlt, 'zahlt@praxis.de', 'kvwl', { name: 'Dr. Zahlt', lanr: '111111101' })).toBeNull()
    expect(await kontoVon(zahlt)).toMatchObject({ arzt_lanr: '' })
    // Mit dem Startpasswort lässt sich das Programm öffnen.
    const a = await meldeKontoAn(anmeldung({ email: 'test@praxis.de', passwort: z!.passwort, neu: 'Eigenes-Kennwort-77', region: 'kvb', ip: '10.0.0.7' }), signiere)
    expect(a).toMatchObject({ ok: true })
    // Kauf: Konto nur, wenn noch keins da ist und die Adresse frei ist.
    const kaeufer = (await zeile<{ id: number }>(`INSERT INTO kunden (praxis, status) VALUES ('Praxis Kauf', 'kunde') RETURNING id`))!.id
    expect(await sorgeFuerKonto(kaeufer, 'test@praxis.de')).toBeNull()
    expect(await sorgeFuerKonto(kaeufer, 'kauf@praxis.de')).toMatchObject({ email: 'kauf@praxis.de' })
    expect(await sorgeFuerKonto(kaeufer, 'kauf@praxis.de')).toBeNull()
  })

  it('löscht das Konto mit dem Kunden oder allein', async () => {
    expect(await loescheKonto(kunde)).toBe(true)
    expect(await kontoVon(kunde)).toBeNull()
    expect(await loescheKonto(kunde)).toBe(false)
  })
})
