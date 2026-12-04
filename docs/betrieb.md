# Betrieb

## 1. Schlüsselpaar für Lizenzen (einmal)

```
npm ci
npm run lizenz -- schluesselpaar
```

- Der **private** Schlüssel landet in `~/.ziffernlotse/lizenz-privat.pem`. Wer ihn hat, kann Lizenzen ausstellen: sichern (Passwortmanager), nie ins Repository, nie in eine E-Mail oder einen Chat.
- Der **öffentliche** Schlüssel wird in `kern/produkt/lizenzschluessel.ts` eingetragen. Diese Datei committen und pushen. Programm und Dienst prüfen Lizenzen damit.

Solange die Liste leer ist, läuft das Programm nur im Testzeitraum und nimmt keine Lizenz an.

**Schlüsselwechsel:** `npm run lizenz -- schluesselpaar --schluessel <neue Datei>`. Der neue öffentliche Schlüssel kommt vorn in die Liste, der alte bleibt, bis alle Lizenzen damit abgelaufen sind.

## 2. Produktdienst bei Vercel

Neues Projekt aus diesem Repository (Framework: Next.js, Wurzelverzeichnis: das Repository). Variablen — als „Sensitive", nur Production:

| Variable | Wozu |
|---|---|
| `PROGRAMM_GITHUB_TOKEN` | Fein abgestufter Zugangsschlüssel von GitHub, nur dieses Repository, „Contents: Read". Damit findet der Dienst die Installationsdateien. |
| `ANTHROPIC_API_KEY` | Für die KI-Frage. In der Claude Console ein monatliches Ausgabenlimit setzen. |
| `LIZENZ_GESPERRT` | Optional: gesperrte Lizenznummern, durch Komma getrennt. |
| `ANBIETER_NAME`, `ANBIETER_ANSCHRIFT`, `KONTAKT_EMAIL` … | Impressum, Datenschutz, Kontakt (siehe `.env.example`). |
| `SEITE_OEFFENTLICH` | `1`, sobald die Rechtstexte geprüft sind. Bis dahin steht „Vorschau" auf der Seite, und Suchmaschinen werden gebeten, sie nicht aufzunehmen. |

Nach einer Änderung der Variablen neu ausrollen — Startseite und Rechtsseiten werden beim Bau erzeugt.

## 2a. Verkauf über Paddle

Paddle ist Wiederverkäufer (Merchant of Record): Paddle kassiert, stellt die Rechnung und führt die Umsatzsteuer ab. Der Dienst stellt nach jeder Zahlung den Lizenzschlüssel aus (`src/lib/paddle.ts`, `src/lib/lizenzdienst.ts`). Zum Erproben alles zuerst in der **Sandbox** von Paddle einrichten (`PADDLE_UMGEBUNG=sandbox`), dann mit den Live-Werten wiederholen.

1. **Produkte und Preise** (Catalog → Products): ein Produkt „Ziffernlotse" mit zwei Preisen, beide **jährlich wiederkehrend**, Steuer **exklusive**:
   - Basis: 600 € / Jahr
   - Pro: 960 € / Jahr

   Die Preisnummern (`pri_…`) kommen nach `PADDLE_PREIS_BASIS` und `PADDLE_PREIS_PRO`. Die Beträge stehen auch in `kern/produkt/tarife.ts` — bei einer Preisänderung beides anpassen.
2. **Website freigeben** (Checkout → Website approval): die Domain des Dienstes. Unter Checkout settings die Standard-Adresse für Zahlungslinks auf die Website setzen.
3. **Client-Token** (Developer tools → Authentication → Client-side tokens) → `PADDLE_CLIENT_TOKEN`.
4. **API-Schlüssel** (Developer tools → Authentication → API keys), Rechte: Lesen von Transaktionen, Abos, Kunden und Firmen → `PADDLE_API_KEY`.
5. **Webhook** (Developer tools → Notifications): Ziel `https://<Dienst>/api/paddle/webhook`, Ereignisse `transaction.completed`, für den Adminbereich zusätzlich alle `subscription.*` (Kündigungen, nächste Zahlung) und `adjustment.created`/`adjustment.updated` (Erstattungen). Das Geheimnis → `PADDLE_WEBHOOK_SECRET`.
6. **Privater Lizenzschlüssel beim Dienst:** Inhalt von `~/.ziffernlotse/lizenz-privat.pem` → `LIZENZ_PRIVAT` (Sensitive, nur Production). Wer Zugang zu dieser Variable hat, kann Lizenzen ausstellen.
7. **E-Mail mit dem Schlüssel:** Konto bei resend.com, eigene Domain bestätigen, API-Schlüssel → `RESEND_API_KEY`, Absender → `LIZENZ_ABSENDER` (z. B. `Ziffernlotse <lizenz@ihre-domain.de>`).

Sobald `PADDLE_CLIENT_TOKEN` und beide Preise gesetzt sind, zeigt die Preisseite „kaufen" statt „anfragen". Ohne Versand per E-Mail funktioniert der Kauf trotzdem — die Praxis sieht den Schlüssel auf der Bestätigungsseite —, aber Verlängerungen kämen dann nicht an.

**Probe in der Sandbox:** Basis kaufen (Testkarte `4242 4242 4242 4242`), der Schlüssel erscheint auf `/lizenz/fertig` und kommt per E-Mail; im Programm eintragen. Im Vercel-Log steht `[paddle] Lizenz ZL-… ausgestellt`.

**Was Paddle auslöst:**

| Fall | Was geschieht |
|---|---|
| Kauf | Schlüssel bis Ende des bezahlten Jahres, sofort auf der Seite und per E-Mail |
| Jährliche Verlängerung | neuer Schlüssel per E-Mail, gleiche Nummer |
| Wechsel Basis → Pro | in Paddle das Abo auf den Pro-Preis ändern, „Prorate and charge now" → neuer Schlüssel mit KI per E-Mail |
| Wechsel Pro → Basis | in Paddle zum Ende des Jahres ändern; die nächste Verlängerung bringt den Basis-Schlüssel |
| Kündigung | nichts zu tun — der Schlüssel endet mit dem bezahlten Jahr |
| Erstattung, Rückbuchung | im Adminbereich als erstattet markiert; Lizenz dort sperren (wirkt auf die KI-Frage) |

Die Lizenznummer ergibt sich aus dem Abo bei Paddle (`ZL-` + Nummer des Abos ohne `sub_`); so findet man zu jeder Lizenz das Abo.

## 2b. Adminbereich

Unter `/admin`: Kunden, Lizenzen und Schlüssel verwalten, Testversionen (Downloads), Umsatz (MRR, Zahlungen, Kosten), Protokoll. Code: `src/app/admin/`, `src/lib/admin/`.

1. **Datenbank:** Vercel → Projekt → Storage → Create Database → **Neon** (Free genügt) → mit dem Projekt verbinden (Production und Preview). Vercel setzt `DATABASE_URL` selbst. Die Tabellen legt der erste Aufruf an.
2. **`ADMIN_EMAIL`** setzen: die Adresse, mit der man sich anmeldet.
3. Neu ausrollen, `/admin` öffnen, mit der Adresse und dem **Startpasswort** anmelden (bekommen Sie getrennt; im Repository steht nur sein Hash). Danach unter Einstellungen ein eigenes Passwort vergeben.
4. Einmal **Einstellungen → Abgleich mit Paddle**: holt Käufe aus der Zeit vor der Datenbank. Danach kommt alles über den Webhook (Abschnitt 2a, Punkt 5 — die zusätzlichen Ereignisse abonnieren).

**Sicherheit:** Passwort als scrypt-Hash, Sitzung im httpOnly-Cookie (14 Tage, 3 Tage Leerlauf), nach 5 Fehlversuchen 15 Minuten Pause, alle Aktionen im Protokoll. Passwort ändern meldet andere Geräte ab.

**Passwort vergessen:** `DATABASE_URL="…" npm run admin -- zuruecksetzen` (Wert aus Vercel → Storage → Neon → `.env.local`). Dann gilt wieder das Startpasswort. Ein anderes Startpasswort: `npm run admin -- hash` → `ADMIN_PASSWORT_HASH`.

**Neuer Reiter:** Seite unter `src/app/admin/(bereich)/<pfad>/page.tsx` anlegen und eine Zeile in `src/lib/admin/reiter.ts` ergänzen. Links zu anderen Diensten ohne Code: Einstellungen → Eigene Reiter.

**Testversion:** Die Website fragt vor dem Download nach Praxis und E-Mail (`/api/programm/test`); die Praxis erscheint unter Testversionen mit Status „Testet". Ohne Lizenz werden Tester nach 180 Tagen gelöscht (steht so in der Datenschutzerklärung). Ist die Datenbank nicht erreichbar, geht der Download trotzdem durch.

**Fehler und Wünsche:** Im Programm sitzt unten rechts ein Käfer. Darüber meldet eine Praxis einen Fehler oder äußert einen Wunsch — mit Beschreibung und, auf Wunsch, einem Bildschirmfoto des Programmfensters, auf dem sie Pfeile setzen und Stellen schwärzen kann. Namen, Patientennummern und Geburtsdaten deckt das Programm vor der Aufnahme selbst ab (`programm/src/meldung.ts`, Elemente mit `data-geheim`). Die Meldung geht an `/api/programm/meldung` und erscheint im Adminbereich unter **Fehler und Wünsche** (Zahl der neuen in der Seitenleiste). Dort: Status Neu → In Arbeit → Erledigt/Abgelehnt, eine Notiz, „Praxis antworten" per E-Mail, „Kopieren" (Beschreibung samt Version für die Entwicklung), Bild oder ganze Meldung löschen. Bilder erledigter und abgelehnter Meldungen werden nach 90 Tagen gelöscht. Nötig ist dafür nur die Datenbank (Punkt 1) — ohne sie sagt das Programm, dass Meldungen noch nicht angenommen werden. Wer neue Stellen mit Patientendaten in die Oberfläche bringt, markiert sie mit `'data-geheim': true`.

**Was gespeichert wird:** Kunden (aus Paddle, aus der Testanmeldung oder von Hand), Lizenzen, ausgestellte Schlüssel, Zahlungen, Stand der Abos, Kosten, Protokoll. Downloads nur als Zahl je Tag, Plattform und Land. Ohne `DATABASE_URL` läuft der Dienst wie bisher, nur ohne Erfassung.

**Sperren** im Adminbereich wirkt wie `LIZENZ_GESPERRT` (beides gilt) — nach höchstens einer Minute.

## 3. Adresse ins Programm

Im Repository unter Settings → Secrets and variables → Actions → **Variables**: `ZIFFERNLOTSE_DIENST` = Adresse des Dienstes (`https://…`, ohne Pfad). Dann unter Actions „Ziffernlotse bauen" starten.

Die Adresse steckt danach fest im Programm. **Programme, die ohne Adresse gebaut wurden, finden kein Update** — wer eine solche Fassung hat, lädt die neue einmal von der Website. Die Adresse später zu ändern heißt: Die alte muss so lange weiterleiten, bis alle Programme aktualisiert sind.

## 4. Lizenz von Hand ausstellen

Nur nötig für Lizenzen außerhalb von Paddle (Pilotpraxen, Ersatz).

```
npm run lizenz -- ausstellen --nr ZL-2027-0001 --kunde "Praxis Beispiel" --bis 2027-12-31 --tarif basis
npm run lizenz -- ausstellen --nr ZL-2027-0002 --kunde "Praxis Beispiel" --bis 2027-12-31 --tarif pro
```

Die Tarife stehen in `kern/produkt/tarife.ts`: **Basis** 50 € und **Pro** 80 € je Praxis und Monat (netto). Pro ist Basis mit der KI-Frage — im Schlüssel steht dafür der Zusatz `ki`. Website, AGB und Programm lesen Namen und Preise von dort.

Ausgegeben wird der Schlüssel (`ZL1-…`). Die Praxis fügt ihn unter Einstellungen → Lizenz ein.

- **Nummer:** frei wählbar, aber je Lizenz eindeutig — über sie wird gesperrt.
- **Verlängern:** neuen Schlüssel mit neuem Datum ausstellen; die Praxis trägt ihn ein.
- **Tarif wechseln:** neuen Schlüssel mit dem anderen Tarif und einer neuen Nummer ausstellen; die Praxis trägt ihn ein. Beim Wechsel von Pro zu Basis die alte Pro-Nummer in `LIZENZ_GESPERRT` aufnehmen, sonst kann der alte Schlüssel die KI-Frage bis zu seinem Datum weiter nutzen.
- **Ablauf:** Nach dem Datum bleibt das Programm 14 Tage nutzbar, dann sind Prüfung und Zifferneingabe gesperrt. Die KI-Frage endet mit dem Datum.
- **Sperren:** Nummer in `LIZENZ_GESPERRT` aufnehmen. Das wirkt auf die KI-Frage. Die lokale Prüfung fragt bewusst nirgends nach — eine ausgestellte Lizenz gilt dort bis zu ihrem Datum.

`npm run lizenz -- pruefen "<Schlüssel>"` zeigt, was in einem Schlüssel steht.

## 5. Was das Programm nach außen sendet

| Wann | Wohin | Was |
|---|---|---|
| Start, zweimal täglich, „Nach Updates suchen" | `/api/programm/version` | nichts — keine Kennung, keine Lizenz |
| Update laden | `/api/programm/laden/…`, dann GitHub | nichts |
| KI-Frage, „KI-Verbindung prüfen" (nur Tarif Pro, nur auf Knopfdruck) | `/api/programm/ki` | der getippte Text und der Lizenzschlüssel |
| Fehler melden / Wunsch äußern (Käfer unten rechts, nur auf Knopfdruck) | `/api/programm/meldung` | Beschreibung, Art, auf Wunsch ein Bild des Programmfensters (Namen und Nummern abgedeckt), E-Mail für Rückfragen, Version und Reiter, ein eingetragener Lizenzschlüssel |

Die Lizenz selbst wird ohne Verbindung geprüft. Der Dienst speichert dabei nichts außer den Meldungen (Adminbereich → Fehler und Wünsche; Bilder erledigter Meldungen nach 90 Tagen gelöscht); Downloads werden nur gezählt (Tag, Plattform, Land). In seinen Logs stehen Statuscodes und Zahlen.

## 6. EBM

`.github/workflows/ebm-aktualisieren.yml` prüft montags die Fassung der KBV, erzeugt die Daten neu und schreibt sie auf `main`. Den Bau des Programms danach von Hand starten (Actions → „Ziffernlotse bauen“ → „Run workflow“); er läuft nur noch auf Knopfdruck. Erst dann laden Programme mit älterem EBM das Update beim nächsten Start von selbst. Die regionalen Ziffern der KVWL (`kern/ziffernvorschlag/regional.ts`) werden von Hand gepflegt.

## 7. Signierte Installationsdateien

Der Lauf „Ziffernlotse bauen“ signiert von selbst, sobald die Zugangsdaten unten hinterlegt sind (Settings → Secrets and variables → Actions). Fehlt etwas, baut er wie bisher unsigniert und zeigt eine Warnung; ist eine Plattform nur halb eingerichtet, bricht er mit dem Namen des fehlenden Eintrags ab. Kostenlose „Open-Source-Zertifikate“, denen Windows und macOS vertrauen, gibt es für ein kostenpflichtiges Programm nicht: SignPath Foundation nimmt nur reine Open-Source-Projekte, ein selbst erzeugtes Zertifikat beseitigt keine Warnung.

### macOS: Apple Developer ID und Notarisierung

1. Am [Apple Developer Program](https://developer.apple.com/programs/) teilnehmen (99 USD im Jahr, als Person oder Firma; eine Firma braucht eine D-U-N-S-Nummer).
2. Auf einem Mac in Xcode → Settings → Accounts → Manage Certificates → „+“ → **Developer ID Application** anlegen (oder unter developer.apple.com → Certificates mit einer Zertifikatsanfrage aus der Schlüsselbundverwaltung). Nur der Kontoinhaber darf es anlegen.
3. In der Schlüsselbundverwaltung das Zertifikat samt privatem Schlüssel als `.p12` exportieren und ein Passwort vergeben. Dann `base64 -i zertifikat.p12 | pbcopy`.
4. Unter [App Store Connect → Benutzer und Zugriff → Integrationen → App Store Connect API](https://appstoreconnect.apple.com/access/integrations/api) einen Teamschlüssel mit der Rolle „Developer“ anlegen und die `.p8`-Datei laden (geht nur einmal). Schlüssel-ID und Issuer-ID stehen auf derselben Seite.
5. Als **Secrets** eintragen:

| Secret | Inhalt |
|---|---|
| `MAC_ZERTIFIKAT_P12` | die base64-Zeichenfolge aus Schritt 3 |
| `MAC_ZERTIFIKAT_PASSWORT` | das Passwort der `.p12` |
| `APPLE_API_KEY_P8` | der ganze Text der `.p8`-Datei, mit `-----BEGIN PRIVATE KEY-----` |
| `APPLE_API_KEY_ID` | die Schlüssel-ID (10 Zeichen) |
| `APPLE_API_ISSUER` | die Issuer-ID (UUID) |

Der Lauf signiert dann mit Hardened Runtime (`programm/signieren-mac.cjs`), lässt App und Abbild von Apple notarisieren und heftet den Nachweis an. Das dauert meist wenige Minuten länger.

### Windows: Azure Artifact Signing

Microsoft vergibt hierüber das Zertifikat selbst, für rund 10 USD im Monat (Basic, 5.000 Signaturen). Stand Ende 2026 nur für **Organisationen** in EU, USA, Kanada und UK mit überprüfbarem Firmennamen (Handelsregister o. Ä.), für Einzelpersonen nur in USA und Kanada.

1. Ein Azure-Konto anlegen und im Portal ein **Artifact Signing Account** erstellen (Region z. B. West Europe). Der Endpunkt steht in der Übersicht, etwa `https://weu.codesigning.azure.net/`.
2. Dort die **Identitätsprüfung** (Public Trust) für die Firma beantragen; Microsoft prüft einige Tage.
3. Danach ein **Certificate Profile** vom Typ „Public Trust“ anlegen.
4. In Microsoft Entra ID → App-Registrierungen eine App anlegen und ein Client-Secret erzeugen. Dieser App im Signing Account die Rolle **Artifact Signing Certificate Profile Signer** geben (ältere Bezeichnung „Trusted Signing Certificate Profile Signer“).
5. Eintragen:

| Art | Name | Inhalt |
|---|---|---|
| Secret | `AZURE_TENANT_ID` | Verzeichnis-ID (Mandant) der App-Registrierung |
| Secret | `AZURE_CLIENT_ID` | Anwendungs-ID der App-Registrierung |
| Secret | `AZURE_CLIENT_SECRET` | das Client-Secret |
| Variable | `AZURE_SIGNATUR_ENDPUNKT` | der Endpunkt aus Schritt 1 |
| Variable | `AZURE_SIGNATUR_KONTO` | Name des Signing Accounts |
| Variable | `AZURE_SIGNATUR_PROFIL` | Name des Certificate Profiles |

Signiert werden Programm, Einrichtung und Deinstallation. Auch signiert zeigt Windows SmartScreen bei einem neuen Herausgeber anfangs noch einen Hinweis, bis genug Downloads Ansehen aufgebaut haben; das legt sich mit der Zeit und gilt dann für alle folgenden Fassungen. Wer keine Firma hat, braucht stattdessen ein OV-Zertifikat mit Cloud-Signatur (etwa SSL.com eSigner oder Certum SimplySign); dafür müsste der Lauf angepasst werden.

Nach dem ersten signierten Bau den Hinweis auf der Website (`src/app/(seite)/page.tsx`, „Dennoch öffnen“) für macOS entfernen.
