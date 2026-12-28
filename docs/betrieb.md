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

## 2. Produktdienst auf dem eigenen Server (Hetzner)

Der Dienst läuft als Container auf einem Server von Hetzner, **Prod und Staging nebeneinander** auf derselben Maschine. Auf den Server kommt nur der Dienst; das Programm läuft weiter bei den Praxen.

```
Internet ─▶ Caddy (80/443, Zertifikate) ─┬─▶ prod     (prod.env,    PROGRAMM_KANAL=stabil) ─┐
                                         └─▶ staging  (staging.env, PROGRAMM_KANAL=beta,    ├─▶ Postgres
                                              hinter Passwort außer /api/*)                  ┘   (je eigene DB + Benutzer)
```

Dateien: `Dockerfile`, `deploy/` (Compose, Caddy, Skripte), `.github/workflows/dienst.yml`.

### Server einrichten (einmal)

1. **Server anlegen:** Hetzner Cloud, Ubuntu 24.04, x86 (CX/CPX — nicht ARM/CAX, dafür wird das Bild nicht gebaut), 2 GB Arbeitsspeicher genügen. In Betrieb: CPX12 in Helsinki. Ein anderer Standort ändert die Angabe in der Datenschutzerklärung (Abschnitt 9). Beim Anlegen den eigenen SSH-Schlüssel hinterlegen. Bei Hetzner den **Auftragsverarbeitungsvertrag** abschließen (Konsole → Einstellungen) — er gehört in die Datenschutzerklärung.
2. **DNS:** A- (und AAAA-)Einträge für die Prod-Domain und `staging.<domain>` auf den Server.
3. **Grundeinrichtung:**
   ```
   scp -r deploy root@<server>:/root/ziffernlotse-deploy
   ssh root@<server> sh /root/ziffernlotse-deploy/einrichten.sh
   ```
   Updates, Docker, Firewall (nur 22/80/443), SSH nur mit Schlüssel, Benutzer `deploy`, `/opt/ziffernlotse`, tägliche Sicherung, Sprachmodell des KI-Lotsen (`modell-holen.sh`, einmal rund 3,1 GB nach `/opt/ziffernlotse/modelle`). Caddy liefert es unter `https://<domain>/modelle/…` aus — die Programme laden es von dort statt von Hugging Face (USA).
4. **Werte eintragen** (als `deploy`: `sudo -iu deploy`, dann `cd /opt/ziffernlotse`):
   - `.env` — Domains, Staging-Passwort (Hash), drei Datenbankpasswörter (`openssl rand -hex 24`). Vorlage: `deploy/env.example`.
   - `prod.env` — die Variablen der Tabelle unten und aus 2a/2b. `DATABASE_URL` setzt Compose selbst.
   - `staging.env` — **eigene** Werte, nichts von Prod (Abschnitt 7).
   - `LIZENZ_PRIVAT` in einer Zeile: `awk '{printf "%s\\n", $0}' ~/.ziffernlotse/lizenz-privat.pem` und das Ergebnis eintragen.
5. **Zugang zu den Bildern:** Auf GitHub einen *classic* Zugangsschlüssel nur mit `read:packages` erzeugen, dann als `deploy`: `docker login ghcr.io -u <github-name>` (Schlüssel als Passwort).
6. **Ausrollen von GitHub aus:**
   - Schlüsselpaar nur dafür: `ssh-keygen -t ed25519 -f ausrollen -N ''`.
   - Öffentlichen Teil beim Server in `/home/deploy/.ssh/authorized_keys` eintragen, **mit erzwungenem Befehl**: `command="/opt/ziffernlotse/ausrollen.sh",restrict ssh-ed25519 AAAA… github-ausrollen`. Der Schlüssel kann dann nur ausrollen — keine Shell, kein Lesen der `.env`.
   - Im Repository Settings → Environments `staging` und `prod` anlegen (bei `prod`: „Required reviewers" = Sie). Secrets: `HETZNER_HOST`, `HETZNER_SSH_KEY` (privater Teil), `HETZNER_KNOWN_HOSTS` (`ssh-keyscan <server>`).
7. **Erster Start:** Actions → „Dienst ausrollen" → Run workflow → `staging`. Danach dasselbe mit `prod`. Bis dahin stehen in `.env` Platzhalter-Bilder; das erste Ausrollen ersetzt sie. Caddy holt die Zertifikate beim ersten Aufruf.
8. **Sicherung außer Haus:** Hetzner Storage Box (BX11) anlegen, `SICHERUNG_ZIEL=…` in `.env`, den Schlüssel von `deploy` (`ssh-keygen` als deploy) dort hinterlegen. Ohne das liegen die Sicherungen nur auf demselben Server. Zusätzlich in der Hetzner-Konsole **Backups** für den Server einschalten (+20 %).

### Im Alltag

| Was | Wie |
|---|---|
| Neue Fassung erproben | Push auf `main` (Dienst betroffen) → Tests, Bild `sha-<commit>`, **automatisch auf Staging**. |
| Nach Prod bringen | Actions → „Dienst ausrollen" → `prod`, auf `main` (oder einem älteren Commit). Es wird nicht neu gebaut: Ausgerollt wird das Bild des jüngsten Commits bis dahin, der den Dienst geändert hat — genau das, was auf Staging lief. Commits, die nur Programm oder Doku ändern, brauchen kein eigenes Bild. |
| Zurück | Dasselbe mit einem älteren Commit. Bilder bleiben eine Woche nach ihrer letzten Nutzung auf dem Server. |
| Kommt eine Fassung nicht hoch | `ausrollen.sh` wartet bis 90 s auf `/api/gesund` (Dienst **und** Datenbank) und stellt sonst selbst die vorige wieder her; der Lauf bei GitHub wird rot. |
| Variable ändern | `prod.env` bearbeiten, dann `docker compose up -d prod`. Kein neuer Bau nötig — alle Seiten werden beim Aufruf erzeugt. |
| Protokoll | `docker compose logs -f prod` (je Dienst höchstens 100 MB, dann rotiert). |
| Konfiguration aus `deploy/` geändert | Datei nach `/opt/ziffernlotse/` kopieren, `docker compose up -d`. Oder alles auf einmal: die beiden Befehle aus Schritt 3 noch einmal — `einrichten.sh` ersetzt die Dateien aus `deploy/`, lässt `.env`, `prod.env`, `staging.env` stehen und startet Caddy neu. |
| Sprachmodell fehlt / neues Modell | `sudo -iu deploy /opt/ziffernlotse/modell-holen.sh` (prüft Größe und Prüfsumme; tut nichts, wenn es schon da ist). Wechselt das Modell, gehören neue Werte in `programm/ki-lokal.cjs` **und** `deploy/modell-holen.sh` (ein Test vergleicht beide), und das Skript muss gelaufen sein, **bevor** ein Programm mit dem neuen Modell gebaut wird. |
| Sicherung zurückspielen | Siehe Kopf von `deploy/sichern.sh`. |

**Länder bei Downloads:** Auf dem eigenen Server gibt es keine Quelle für das Land — die Zählung führt es leer. Steht später Cloudflare davor, liefert es das Land (`deploy/Caddyfile`, Kopf X-Land); dann aber Caddy die Adressen von Cloudflare als vertrauenswürdig eintragen, sonst zählen die Bremsen alle Besucher als einen.

**Was der Server ist:** Auf ihm liegt `LIZENZ_PRIVAT`, und der Dienst nennt dem Programm die Prüfsummen der Updates. Wer den Server übernimmt, kann Lizenzen ausstellen und bestimmen, was in den Praxen installiert wird. Deshalb: Anmeldung nur per Schlüssel, keine weiteren Dienste auf der Maschine, Updates automatisch, `.env`-Dateien nur für `deploy` lesbar.

### Variablen

| Variable | Wozu |
|---|---|
| `PROGRAMM_GITHUB_TOKEN` | Fein abgestufter Zugangsschlüssel von GitHub, nur dieses Repository, „Contents: Read". Damit findet der Dienst die Installationsdateien. |
| `ANBIETER_NAME`, `ANBIETER_ANSCHRIFT`, `KONTAKT_EMAIL` … | Impressum, Datenschutz, Kontakt (siehe `.env.example`). |
| `SEITE_OEFFENTLICH` | `1`, sobald die Rechtstexte geprüft sind. Bis dahin steht „Vorschau" auf der Seite, und Suchmaschinen werden gebeten, sie nicht aufzunehmen. |

Die Seiten werden bei jedem Aufruf erzeugt; eine geänderte Variable gilt nach `docker compose up -d prod` (bzw. `staging`).

## 2a. Verkauf über Paddle

Paddle ist Wiederverkäufer (Merchant of Record): Paddle kassiert, stellt die Rechnung und führt die Umsatzsteuer ab. Der Dienst stellt nach jeder Zahlung den Lizenzschlüssel aus (`src/lib/paddle.ts`, `src/lib/lizenzdienst.ts`). Zum Erproben alles zuerst in der **Sandbox** von Paddle einrichten (`PADDLE_UMGEBUNG=sandbox`), dann mit den Live-Werten wiederholen.

1. **Produkt und Preis** (Catalog → Products): ein Produkt „Ziffernlotse" mit einem Preis, **jährlich wiederkehrend**, Steuer **exklusive**: 1.188 € / Jahr (99 € im Monat).

   Die Preisnummer (`pri_…`) kommt nach `PADDLE_PREIS`. Der Betrag steht auch in `kern/produkt/tarife.ts` — bei einer Preisänderung beides anpassen.

   Bis Dezember 2026 gab es zwei Preise (Basis 600 €, Pro 960 €). Laufen noch Abos zu diesen Preisen, ihre Preisnummern in `PADDLE_PREIS_BASIS` und `PADDLE_PREIS_PRO` stehen lassen: Dann stellt der Dienst auch bei deren Verlängerung den Schlüssel aus (mit allem) und trägt im Adminbereich den alten Preis ein. Die alten Preise in Paddle archivieren, nicht löschen.
2. **Website freigeben** (Checkout → Website approval): die Domain des Dienstes. Unter Checkout settings die Standard-Adresse für Zahlungslinks auf die Website setzen.
3. **Client-Token** (Developer tools → Authentication → Client-side tokens) → `PADDLE_CLIENT_TOKEN`.
4. **API-Schlüssel** (Developer tools → Authentication → API keys), Rechte: Lesen von Transaktionen, Abos, Kunden und Firmen → `PADDLE_API_KEY`.
5. **Webhook** (Developer tools → Notifications): Ziel `https://<Dienst>/api/paddle/webhook`, Ereignisse `transaction.completed`, für den Adminbereich zusätzlich alle `subscription.*` (Kündigungen, nächste Zahlung) und `adjustment.created`/`adjustment.updated` (Erstattungen). Das Geheimnis → `PADDLE_WEBHOOK_SECRET`.
6. **Privater Lizenzschlüssel beim Dienst:** Inhalt von `~/.ziffernlotse/lizenz-privat.pem` → `LIZENZ_PRIVAT` in `prod.env` (Staging hat ein eigenes Paar, Abschnitt 7). Wer Zugang zu dieser Variable hat, kann Lizenzen ausstellen.
7. **E-Mail mit dem Schlüssel:** über den eigenen Mailserver per SMTP: `SMTP_HOST`, `SMTP_PORT` (587 mit STARTTLS oder 465 mit TLS), `SMTP_BENUTZER`, `SMTP_PASSWORT`, Absender → `LIZENZ_ABSENDER` (z. B. `Ziffernlotse <lizenz@ziffernlotse.de>`). Damit die Mails nicht im Spam landen: SPF der Domain muss den Mailserver erlauben, DKIM für die Domain einrichten.

Sobald `PADDLE_CLIENT_TOKEN` und `PADDLE_PREIS` gesetzt sind, zeigt die Preisseite „kaufen" statt „anfragen". Ohne Versand per E-Mail funktioniert der Kauf trotzdem — die Praxis sieht den Schlüssel auf der Bestätigungsseite —, aber Verlängerungen kämen dann nicht an.

**Probe in der Sandbox:** die Lizenz kaufen (Testkarte `4242 4242 4242 4242`), der Schlüssel erscheint auf `/lizenz/fertig` und kommt per E-Mail; im Programm eintragen. Im Protokoll (`docker compose logs staging`) steht `[paddle] Lizenz ZL-… ausgestellt`. Die Sandbox gehört nach Staging (Abschnitt 7).

**Was Paddle auslöst:**

| Fall | Was geschieht |
|---|---|
| Kauf | Schlüssel bis Ende des bezahlten Jahres, sofort auf der Seite und per E-Mail |
| Jährliche Verlängerung | neuer Schlüssel per E-Mail, gleiche Nummer |
| Altes Abo (Basis/Pro) auf 99 € umstellen | in Paddle das Abo auf den neuen Preis ändern, „Prorate and charge now" → der Webhook trägt die Lizenz und 99 € im Admin ein |
| Kündigung | nichts zu tun — der Schlüssel endet mit dem bezahlten Jahr |
| Erstattung, Rückbuchung | im Adminbereich als erstattet markiert; Lizenz dort sperren (das Programm ist beim nächsten Abgleich zu) |

Die Lizenznummer ergibt sich aus dem Abo bei Paddle (`ZL-` + Nummer des Abos ohne `sub_`); so findet man zu jeder Lizenz das Abo.

## 2b. Adminbereich

Unter `/admin`: Kunden, Lizenzen und Schlüssel verwalten, Testversionen (Downloads), Umsatz (MRR, Zahlungen, Kosten), Protokoll. Code: `src/app/admin/`, `src/lib/admin/`.

1. **Datenbank:** die Postgres auf dem Server (Abschnitt 2), je Umgebung eine eigene Datenbank. `DATABASE_URL` setzt `deploy/docker-compose.yml` selbst. Die Tabellen legt der erste Aufruf an. Fehlt die Datenbank, meldet `/api/gesund` 503 und das Ausrollen geht zurück — eine eingebaute Ersatzdatenbank gibt es nur beim Entwickeln.
2. **`ADMIN_EMAIL`** setzen: die Adresse, mit der man sich anmeldet — oder mehrere, durch Komma getrennt (`a@beispiel.de, b@beispiel.de`). Jeder Admin hat ein eigenes Passwort und eigene Sitzungen; wer aus der Liste gestrichen wird, ist sofort abgemeldet. Die Einstellungen zeigen, wer noch das Startpasswort hat.
3. Neu ausrollen, `/admin` öffnen, mit der Adresse und dem **Startpasswort** anmelden (bekommen Sie getrennt; im Repository steht nur sein Hash). Danach unter Einstellungen ein eigenes Passwort vergeben.
4. Einmal **Einstellungen → Abgleich mit Paddle**: holt Käufe aus der Zeit vor der Datenbank. Danach kommt alles über den Webhook (Abschnitt 2a, Punkt 5 — die zusätzlichen Ereignisse abonnieren).

**Sicherheit:** Passwort als scrypt-Hash, Sitzung im httpOnly-Cookie (14 Tage, 3 Tage Leerlauf), nach 5 Fehlversuchen 15 Minuten Pause, alle Aktionen im Protokoll. Passwort ändern meldet andere Geräte ab.

**Passwort vergessen:** auf dem Server in `/opt/ziffernlotse`, für einen Admin: `docker compose exec -T postgres psql -U postgres -d ziffernlotse_prod -c "DELETE FROM admin_benutzer WHERE email = 'adresse@beispiel.de'; DELETE FROM admin_sitzungen WHERE email = 'adresse@beispiel.de';"` (dasselbe wie `npm run admin -- zuruecksetzen adresse@beispiel.de`; ohne Adresse für alle: `DELETE FROM admin_benutzer; DELETE FROM admin_sitzungen; DELETE FROM admin_versuche;`). Dann gilt für ihn wieder das Startpasswort. Ein anderes Startpasswort: `npm run admin -- hash` → `ADMIN_PASSWORT_HASH`.

**Neuer Reiter:** Seite unter `src/app/admin/(bereich)/<pfad>/page.tsx` anlegen und eine Zeile in `src/lib/admin/reiter.ts` ergänzen. Links zu anderen Diensten ohne Code: Einstellungen → Eigene Reiter.

**Testversion:** Die Website fragt vor dem Download nach Praxis und E-Mail (`/api/programm/test`); die Praxis erscheint unter Testversionen mit Status „Testet". Ohne Lizenz werden Tester nach 180 Tagen gelöscht (steht so in der Datenschutzerklärung). Ist die Datenbank nicht erreichbar, geht der Download trotzdem durch.

**Fehler und Wünsche:** Im Programm sitzt unten rechts ein Käfer. Darüber meldet eine Praxis einen Fehler oder äußert einen Wunsch — mit Beschreibung und, auf Wunsch, einem Bildschirmfoto des Programmfensters, auf dem sie Pfeile setzen und Stellen schwärzen kann. Namen, Patientennummern und Geburtsdaten deckt das Programm vor der Aufnahme selbst ab (`programm/src/meldung.ts`, Elemente mit `data-geheim`). Die Meldung geht an `/api/programm/meldung` und erscheint im Adminbereich unter **Fehler und Wünsche** (Zahl der neuen in der Seitenleiste). Dort: Status Neu → In Arbeit → Erledigt/Abgelehnt, eine Notiz, „Praxis antworten" per E-Mail, „Kopieren" (Beschreibung samt Version für die Entwicklung), Bild oder ganze Meldung löschen. Bilder erledigter und abgelehnter Meldungen werden nach 90 Tagen gelöscht. Nötig ist dafür nur die Datenbank (Punkt 1) — ohne sie sagt das Programm, dass Meldungen noch nicht angenommen werden. Wer neue Stellen mit Patientendaten in die Oberfläche bringt, markiert sie mit `'data-geheim': true`.

**Erklärvideo:** Unter **Website → Erklärvideo** lädt man das kurze Video für die Startseite hoch (MP4 mit H.264, höchstens 300 MB). Das Vorschaubild schneidet der Browser aus dem Video, oder man wählt ein eigenes. Ein neues Video ersetzt das alte; ohne Video blendet die Startseite den Abschnitt aus. Das Video liegt in der Datenbank (Tabellen `medien`, `medien_teile`, Stücke zu 1 MiB) — es übersteht also jedes Ausrollen, ist in der täglichen Sicherung enthalten (die wird um die Größe des Videos größer) und braucht auf dem Server nichts Zusätzliches. Prod und Staging haben je ihr eigenes. Ausgeliefert wird es unter `/api/medien/erklaervideo-<nr>.mp4` mit Range-Anfragen (nötig für Safari auf dem iPhone); weil die Nummer mit jedem Upload wechselt, dürfen Browser es ein Jahr zwischenspeichern.

**Was gespeichert wird:** Kunden (aus Paddle, aus der Testanmeldung oder von Hand), Lizenzen, ausgestellte Schlüssel, Zahlungen, Stand der Abos, Kosten, Protokoll. Downloads nur als Zahl je Tag, Plattform und Land. Ohne `DATABASE_URL` läuft der Dienst wie bisher, nur ohne Erfassung.

**Sperren** im Adminbereich wirkt beim nächsten Abgleich des Programms (beim Öffnen, spätestens nach sechs Stunden).

## 3. Adresse ins Programm

Im Repository unter Settings → Secrets and variables → Actions → **Variables**: `ZIFFERNLOTSE_DIENST` = Adresse des Prod-Dienstes (`https://…`, ohne Pfad), `ZIFFERNLOTSE_DIENST_STAGING` = Adresse von Staging. Dann unter Actions „Ziffernlotse bauen" starten, Kanal `stabil` (für die Praxen) oder `beta` (für Staging, Abschnitt 7).

Die Adresse steckt danach fest im Programm. **Programme, die ohne Adresse gebaut wurden, finden kein Update** — wer eine solche Fassung hat, lädt die neue einmal von der Website. Die Adresse später zu ändern heißt: Die alte muss so lange weiterleiten, bis alle Programme aktualisiert sind.

## 4. Lizenz von Hand ausstellen

Nur nötig für Lizenzen außerhalb von Paddle (Pilotpraxen, Ersatz).

```
npm run lizenz -- ausstellen --nr ZL-2027-0001 --kunde "Praxis Beispiel" --bis 2027-12-31 --region kvwl
```

Die Lizenz steht in `kern/produkt/tarife.ts`: **eine Lizenz mit allem**, 99 € je Praxis und Monat (netto). Sie enthält alle Zusätze (derzeit `ki`). Website, AGB und Programm lesen Name und Preis von dort. Lizenzen der früheren Tarife Basis (50 €) und Pro (80 €) behalten im Adminbereich ihre Kennung und ihren Preis; ihr Schlüssel wird beim nächsten Abgleich des Programms mit allen Zusätzen neu ausgestellt.

Ausgegeben wird der Schlüssel (`ZL1-…`). Die Praxis fügt ihn unter Einstellungen → Lizenz ein.

- **Nummer:** frei wählbar, aber je Lizenz eindeutig — über sie wird gesperrt.
- **Verlängern:** neuen Schlüssel mit neuem Datum ausstellen; die Praxis trägt ihn ein.
- **Ablauf:** Nach dem Datum bleibt das Programm 14 Tage nutzbar, dann sind Prüfung und Zifferneingabe gesperrt.
- **Sperren:** im Adminbereich. Das Programm erfährt es beim nächsten Abgleich über das Kundenkonto; ohne Verbindung gilt eine ausgestellte Lizenz bis zu ihrem Datum.

`npm run lizenz -- pruefen "<Schlüssel>"` zeigt, was in einem Schlüssel steht.

## 4a. Kundenkonto (Anmeldung im Programm)

Lizenz und Schlüssel werden **nur im Adminbereich** verwaltet. Die Praxis bekommt nur Zugangsdaten (E-Mail und Startpasswort); einen Schlüssel sieht sie nie und kann im Programm keinen eintragen. Ein früher von Hand eingetragener Schlüssel ohne Konto gilt nicht mehr (das Programm entfernt ihn beim Start).

Woher Konten kommen:

- **Testversion** (Formular auf der Website): Kunde mit Status „Test“, Konto mit zufälligem Startpasswort und eine Testlizenz (volle Lizenz, Standard 7 Tage = `TESTTAGE`, Preis 0, Quelle `test`, gewählter KV-Bezirk; die Testzeit einer Praxis lässt sich auf der Seite ihrer Testlizenz unter „Testzeit“ verlängern oder kürzen). Die Zugangsdaten stehen auf `/testversion` (nur im Fragment der Adresse) und gehen per E-Mail hinaus.
- **Kauf über Paddle**: Hat der Kunde noch kein Konto, legt der Webhook eins an und schickt die Zugangsdaten; sonst eine Kaufbestätigung (ohne Schlüssel).
- **Von Hand**: Lizenz ausstellen (`/admin/lizenzen/neu`, Abschnitt „Anmeldung im Programm“) oder beim Kunden (`/admin/kunden/<id>`: E-Mail ändern, neues Startpasswort, alle Rechner abmelden, Konto löschen).

Umstellen im Admin (Lizenzseite): Tarif, KV-Bezirk, Kunde (Bearbeiten), Laufzeit (Verlängern), Sperre. Das Programm übernimmt es beim nächsten Abgleich: bei jedem Öffnen (Entsperren mit Passwort) und alle sechs Stunden. Der Dienst gibt dabei einen gespeicherten Schlüssel nur aus, wenn sein Inhalt (Nummer, Praxis, Datum, Tarif, Bezirk) genau zur Lizenz passt, sonst stellt er mit `LIZENZ_PRIVAT` einen neuen aus. Der KV-Bezirk im Programm folgt der Lizenz und lässt sich dort nicht umstellen.

Im Programm: Bei jedem Öffnen liegt die Willkommensmaske über dem ganzen Fenster; ebenso nach der eingestellten Zeit ohne Eingabe (Einstellungen → Sicherheit, Standard 5 Minuten), beim Sperren des Rechners und im Ruhezustand. Beim ersten Mal ersetzt die Praxis das Startpasswort, ebenso nach einem neuen Startpasswort vom Admin. Ohne Internet öffnet ein lokaler scrypt-Hash des Passworts; die Lizenz gilt dann bis zu ihrem Datum. Ist der Kunde deaktiviert, die Lizenz gesperrt oder das Konto gelöscht, entfernt das Programm beim nächsten Abgleich Schlüssel und Hash.

Gespeichert: Tabelle `konten` (E-Mail, Passwort nur als scrypt-Hash) und `konto_geraete` (je Rechner nur der SHA-256 eines Zufallswerts). Mit eingerichtetem Mailserver (`SMTP_…`, `LIZENZ_ABSENDER`) gehen Zugangsdaten, Kaufbestätigungen und Codes für „Passwort vergessen“ per E-Mail; ohne sie bekommen Tester die Zugangsdaten nur auf der Downloadseite und Käufer gar nicht (dann von Hand weitergeben).

Bestehende Kunden, die bisher nur einen Schlüssel hatten: Im Admin beim Kunden ein Konto mit Startpasswort anlegen und die Zugangsdaten schicken.

## 5. Was das Programm nach außen sendet

| Wann | Wohin | Was |
|---|---|---|
| Start, zweimal täglich, „Nach Updates suchen" | `/api/programm/version` | nichts — keine Kennung, keine Lizenz |
| Update laden | `/api/programm/laden/…`, dann GitHub | nichts |
| KI-Lotse: Sprachmodell laden (einmal, nur auf Knopfdruck) | `/modelle/…` auf dem eigenen Server (Caddy, feste Datei, Prüfsumme) | nichts — keine Kennung, keine Lizenz. Fragen und Antworten des KI-Lotsen bleiben auf dem Rechner |
| Anmeldung und jedes Öffnen (Willkommensmaske); alle sechs Stunden Abgleich | `/api/programm/konto` | E-Mail bzw. Ausweis des Rechners, Passwort (Anmeldung, Öffnen), KV-Bezirk, System und Version; beim Abgleich nur Ausweis und KV-Bezirk |
| Fehler melden / Wunsch äußern (Käfer unten rechts, nur auf Knopfdruck) | `/api/programm/meldung` | Beschreibung, Art, auf Wunsch ein Bild des Programmfensters (Namen und Nummern abgedeckt), E-Mail für Rückfragen, Version und Reiter, ein eingetragener Lizenzschlüssel |

Die Lizenz selbst wird ohne Verbindung geprüft; der Schlüssel kommt über das Kundenkonto. Der Dienst speichert dabei nichts außer den Meldungen (Adminbereich → Fehler und Wünsche; Bilder erledigter Meldungen nach 90 Tagen gelöscht); Downloads werden nur gezählt (Tag, Plattform, Land). In seinen Logs stehen Statuscodes und Zahlen.

## 6. EBM

`.github/workflows/ebm-aktualisieren.yml` prüft montags die Fassung der KBV, erzeugt die Daten neu und schreibt sie auf `main`. Den Bau des Programms danach von Hand starten (Actions → „Ziffernlotse bauen“ → „Run workflow“); er läuft nur noch auf Knopfdruck. Erst dann laden Programme mit älterem EBM das Update beim nächsten Start von selbst. Die regionalen Ziffern der KVWL (`kern/ziffernvorschlag/regional.ts`) werden von Hand gepflegt. Bekommt der Mac-Teil des Baus von GitHub keinen Rechner („The job was not acquired by Runner of type hosted“), startet `.github/workflows/programm-nochmal.yml` ihn bis zu fünfmal von selbst neu; der Lauf wird dann erst rot und später grün. Erreicht der EBM-Abgleich die KBV nicht, versucht er es fünfmal und bricht dann mit „Die KBV ist nicht erreichbar“ ab; ein Neustart von Hand genügt.

### Wenn ein neues Quartal kommt

- **Ein Quartal, eine Fassung.** Hinterlegt ist die aktuelle Fassung als Ganzes. Zu jeder früheren steht in `kern/ziffernvorschlag/ebmvorfassung.daten.ts` nur, was in ihr anders war (entfallene oder geänderte Zeilen des Anhangs 3 und der Regeltabelle, Preise der entfallenen Ziffern, damals noch nicht vorhandene Ziffern). Der Lauf erzeugt diesen Eintrag beim Wechsel von selbst (`werkzeuge/ebm-vorfassung.ts`). Damit prüft und rechnet das Programm ein altes Quartal nach dem EBM, der damals galt: Prüfung, Prüfzeiten GKV und Zifferneingabe (nach dem gewählten Tag) fragen mit dem Quartal (`ebmZeit`, `istEbmZiffer`, `hoechstzahl`, `ausschlussbezug`, `gestrichen`). Quartale vor der ältesten hinterlegten Fassung (4/2026) werden wie diese behandelt.
- **Entfallene Ziffern belegen.** Der Lauf nennt in seiner Zusammenfassung die Ziffern, die nicht mehr im EBM stehen. Ein geändertes Layout des PDF sähe genauso aus — deshalb jede Gruppe an einem Beschluss des Bewertungsausschusses oder am Wortlaut belegen (kbv.de → Praxis → Abrechnung → EBM nennt die Beschlüsse je Quartal), bevor die Fassung zu den Praxen geht. Die Regel `EBM_GESTRICHEN` meldet solche Ziffern ab dem Quartal, in dem sie fehlen; ihre Fundstelle nennt die Beschlüsse und ist bei der nächsten Streichung zu ergänzen.
- **Handgeschriebene Regeln nachziehen.** Regeln, die eine gestrichene Ziffer zum Gegenstand haben, bekommen `gueltigBis` (so `VERMITTLUNG_OHNE_FACHARZT` für die 03008 mit 4/2026). Die Punktzahlen in `kern/kvabrechnung/ebm.ts` und der Orientierungswert des Jahres sind von Hand gepflegt.
- **Scheitert ein Test an der neuen Fassung**, bleibt alles beim Alten und der Lauf steht rot. Erst klären, ob der EBM sich geändert hat oder das Einlesen etwas verliert, dann den Test anpassen. Zum Ausprobieren lässt sich der Lauf von Hand auf einem anderen Zweig starten („Run workflow“ → Zweig wählen, bei unveränderter Fassung mit „erzwingen“): Das Ergebnis landet auf dem Zweig, ausgerollt wird nichts.

Stand 1/2027 (Dezember 2026): Gegenüber 4/2026 fehlen 137 Ziffern. Belegt sind sie so: Zuschläge zur Terminvermittlung 03008, 03010, 04008, 04010 samt Allgemeiner Bestimmung 4.3.10 (Bewertungsausschuss, 848. Sitzung) und die Zuschläge der Fachgruppen dazu, 01322, 01323, 01710, 30705 (Erweiterter Bewertungsausschuss, 88. Sitzung); Hygienezuschläge 03020, 04020, xx215 und 30703 (Bewertungsausschuss, 864. Sitzung); ePA 01431, 01647, 01648 (Erweiterter Bewertungsausschuss, 88. Sitzung); Organspende-Beratung 01480 und Zuschläge zur Kurzzeittherapie 35591 bis 35599 (Bewertungsausschuss, 848. Sitzung); 31950 bis 31999 waren laut Präambel 31.8.1 bis zum 31. Dezember 2026 befristet. Neu sind 02370 bis 02372. Im Wortlaut des Kapitels 3 hat sich sonst nichts geändert.

## 7. Staging

Staging ist eine zweite, vollständige Umgebung auf demselben Server: `https://staging.<domain>`, hinter einem Passwort (außer `/api/*`, dorthin fragen Staging-Programm und Paddle-Sandbox). Dort landet jede Änderung an `main` zuerst (Abschnitt 2).

**Strikt getrennt von Prod — sonst ist es kein Staging:**

| | Prod | Staging |
|---|---|---|
| Datenbank | `ziffernlotse_prod` | `ziffernlotse_staging` (eigener Benutzer, kommt an Prod nicht heran) |
| Paddle | Live | **Sandbox** (`PADDLE_UMGEBUNG=sandbox`, eigene Preise, eigener Webhook auf Staging) |
| Lizenzschlüssel | `lizenz-privat.pem` | **eigenes Paar** (`npm run lizenz -- schluesselpaar --staging`), öffentlicher Teil **nicht** in `lizenzschluessel.ts`, sondern nur in `LIZENZ_OEFFENTLICH_ZUSATZ` (staging.env) und in der Repository-Variable `LIZENZ_OEFFENTLICH_STAGING` — Staging-Lizenzen gelten nur im Beta-Programm |
| E-Mail (SMTP) | an | aus oder eigenes Testpostfach — sonst gehen Test-Mails an echte Adressen |
| Programm-Fassungen | `programm-v…` (Latest) | `programm-beta-v…` (Vorabversion) |
| Suchmaschinen | nach `SEITE_OEFFENTLICH=1` | nie (Passwort, `noindex`) |

**Ein Programm für Staging:** Actions → „Ziffernlotse bauen" → Kanal `beta`. Es bekommt die Staging-Adresse eingebaut, wird als Vorabversion `programm-beta-v…` veröffentlicht und nur vom Staging-Dienst angeboten (`PROGRAMM_KANAL=beta`); der Prod-Dienst sieht es nie. Ein Staging-Programm aktualisiert sich nur auf Staging-Fassungen, ein Prod-Programm nur auf Prod-Fassungen.

**Lizenzschlüssel für Staging (einmal):**
1. Auf dem eigenen Rechner im Repository: `npm run lizenz -- schluesselpaar --staging`. Legt `~/.ziffernlotse/lizenz-staging.pem` an (sichern wie den Prod-Schlüssel) und gibt den öffentlichen Teil aus. Die Liste in `kern/produkt/lizenzschluessel.ts` bleibt unverändert — so soll es sein.
2. In `staging.env`: `LIZENZ_PRIVAT` = Ausgabe von `awk '{printf "%s\\n", $0}' ~/.ziffernlotse/lizenz-staging.pem`, `LIZENZ_OEFFENTLICH_ZUSATZ` = der öffentliche Teil. Dann `docker compose up -d staging`. Im Staging-Admin unter Schlüssel steht danach „Bereit".
3. Auf GitHub (Settings → Secrets and variables → Actions → Variables): `LIZENZ_OEFFENTLICH_STAGING` = der öffentliche Teil. Nur Beta-Bauten bauen ihn ein; Programme für die Praxen (Kanal `stabil`) kennen ihn nie.

**Achtung:** Staging- und Prod-Programm sind für das Betriebssystem dasselbe Programm (gleicher Name, gleicher Datenordner). Das Staging-Programm deshalb **nicht auf einem Rechner einer Praxis** und nicht neben dem eigenen Prod-Programm installieren, sondern auf einem Testrechner oder in einer virtuellen Maschine. Die Lizenz dort: eine auf Staging ausgestellte (Beta-Programm), eine auf Prod ausgestellte Test-Lizenz oder der Testzeitraum.

**Ablauf einer Änderung:**
1. Push auf `main` → Staging läuft mit der neuen Fassung des Dienstes.
2. Betrifft es das Programm: „Ziffernlotse bauen", Kanal `beta` → auf dem Testrechner ausprobieren (Update, Anmeldung, Meldung kommen auf Staging an).
3. Passt alles: „Dienst ausrollen" → `prod` (gleicher Commit), und „Ziffernlotse bauen", Kanal `stabil`.

## 8. Signierte Installationsdateien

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
