import type { Metadata } from 'next'
import { TESTTAGE } from '@kern/produkt/lizenzstand'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { tarif } from '@kern/produkt/tarife'
import { ANFRAGEN_JE_FENSTER, FENSTER_MS } from '@kern/ziffernvorschlag/begrenzung'
import { TEST_AUFBEWAHRUNG_TAGE } from '@/lib/admin/erfassung'
import { BILD_AUFBEWAHRUNG_TAGE } from '@/lib/meldung'
import { anbieter } from '@/lib/anbieter'
import { veroeffentlichteFassung } from '@/lib/admin/rechtstexte'
import { Rechtstextseite } from '../rechtstextseite'

export const metadata: Metadata = { title: 'Datenschutz' }
// Der Text kann sich im Adminbereich ändern — bei jedem Aufruf nachsehen.
export const dynamic = 'force-dynamic'

const OFFEN = <span className="offen">noch nicht eingetragen</span>
const STAND = 'Dezember 2026'

/**
 * Was hier steht, beschreibt, wie Programm und Dienst gebaut sind — das lässt
 * sich am Quelltext nachprüfen (programm/main.cjs, src/app/api/programm/…,
 * kern/ziffernvorschlag/eingabe.ts). Rechtsgrundlagen, Fristen, die Angaben
 * zum Verantwortlichen und zu den Auftragsverarbeitern sind vor der
 * Veröffentlichung rechtlich zu prüfen; Offenes ist gelb markiert.
 */
/** Im Adminbereich veröffentlichte Fassung — sonst der eingebaute Entwurf unten. */
export default async function DatenschutzSeite() {
  const fassung = await veroeffentlichteFassung('datenschutz')
  return fassung ? <Rechtstextseite art="datenschutz" fassung={fassung} /> : <Eingebaut />
}

function Eingebaut() {
  const a = anbieter()
  const basis = tarif('basis').name
  const pro = tarif('pro').name
  return (
    <div className="text">
      <h1>Datenschutzerklärung</h1>
      {a.oeffentlich ? null : (
        <p className="entwurf">
          Entwurf. Die technische Beschreibung entspricht dem Stand des Programms. Rechtsgrundlagen, Speicherfristen, die Angaben zu Paddle und den Auftragsverarbeitern (insbesondere zur Datenübermittlung in die USA) und die zuständige Aufsichtsbehörde sind vor der Veröffentlichung rechtlich zu prüfen; gelb markierte Stellen sind zu ergänzen.
        </p>
      )}

      <h2>1. Auf einen Blick</h2>
      <ul>
        <li>
          <strong>Abrechnungsdaten verlassen Ihren Rechner nicht</strong> — in keinem Tarif. {PRODUKTNAME} prüft die Probeabrechnung auf dem Rechner der Praxis; wir erhalten keine Patientendaten.
        </li>
        <li>
          <strong>Tarif {basis}:</strong> Das Programm verbindet sich nur, um nach Updates zu fragen — ohne Kennung, ohne Lizenz, ohne Daten aus dem Programm.
        </li>
        <li>
          <strong>Tarif {pro}:</strong> Zusätzlich geht, nur wenn Sie eine KI-Frage abschicken, der Text, den Sie selbst eintippen, über unseren Dienst an Anthropic (Claude-API, USA) und wird dort beantwortet. Wir speichern weder Frage noch Antwort.
        </li>
        <li>
          <strong>Kauf und Zahlung</strong> wickelt Paddle als Wiederverkäufer ab. Wir erhalten von Paddle nur, was wir für die Lizenz brauchen (Name der Praxis, E-Mail, Tarif, Laufzeit), und schicken Ihnen die Zugangsdaten für das Programm per E-Mail. Zahlungsdaten wie Kartennummern sehen wir nie.
        </li>
        <li>
          <strong>Testversion:</strong> Zum Herunterladen tragen Sie Praxis und E-Mail-Adresse ein. Wir nutzen sie, um Ihren Test zuzuordnen und Fragen zu beantworten, und löschen sie ohne Kauf nach {TEST_AUFBEWAHRUNG_TAGE} Tagen.
        </li>
        <li>
          <strong>Fehler melden:</strong> Nur wenn Sie im Programm über den Käfer unten rechts einen Fehler oder Wunsch absenden, erhalten wir Ihre Beschreibung und, wenn Sie es nicht abwählen, ein Bild des Programmfensters, auf dem das Programm Namen und Patientennummern vorher abdeckt (Abschnitt 7).
        </li>
        <li>
          <strong>Kundenkonto:</strong> Beim Öffnen des Programms melden Sie sich mit E-Mail-Adresse und Passwort an. Dabei gehen nur diese, der KV-Bezirk und eine Gerätebezeichnung an uns — keine Patientendaten. Zusätzlich gleicht das Programm alle sechs Stunden die Lizenz ab (Abschnitt 6).
        </li>
        <li>Die Website setzt keine Cookies und misst keine Reichweite. Erst wenn Sie auf „kaufen“ klicken, wird die Kasse von Paddle geladen.</li>
      </ul>

      <h2>2. Verantwortlicher</h2>
      <p>
        {a.name ?? OFFEN}
        {a.anschrift.length > 0 ? `, ${a.anschrift.join(', ')}` : null}
        {a.vertretung ? `, vertreten durch ${a.vertretung}` : null}
      </p>
      <p>E-Mail: {a.email ? <a href={`mailto:${a.email}`}>{a.email}</a> : OFFEN}</p>
      <p>Datenschutzbeauftragter: {OFFEN} (nur anzugeben, falls einer benannt ist)</p>

      <h2>3. Das Programm: Verarbeitung auf Ihrem Rechner</h2>
      <p>
        {PRODUKTNAME} liest und prüft Probeabrechnungen ausschließlich auf dem Rechner, auf dem es installiert ist. Das Fenster, das die Datei liest, hat technisch keine Verbindung nach außen. Patientendaten aus der Probeabrechnung — Namen, Geburtsdaten, Diagnosen, Leistungen — werden weder an uns noch an Dritte übertragen; wir erhalten sie nicht und verarbeiten sie nicht. Das gilt im Tarif {basis} wie im Tarif {pro}.
      </p>
      <p>Auf Ihrem Rechner speichert das Programm in seinem Datenordner:</p>
      <ul>
        <li>auf Wunsch die geladenen Probeabrechnungen (abschaltbar; unter Windows mit dem Schutz des Benutzerkontos verschlüsselt, unter macOS im Schutz der Festplattenverschlüsselung),</li>
        <li>die Erledigt-Haken, die Einträge der Zifferneingabe und Ihre Einstellungen,</li>
        <li>den Lizenzschlüssel, den das Programm über Ihr Kundenkonto erhält, und das Datum des ersten Starts,</li>
        <li>zum Kundenkonto: Ihre E-Mail-Adresse, einen zufälligen Ausweis dieses Rechners, den Zeitpunkt des letzten Abgleichs und einen nicht umkehrbaren Hash Ihres Passworts (scrypt), damit sich das Programm auch ohne Internet öffnen lässt — nicht das Passwort selbst.</li>
      </ul>
      <p>
        Diese Daten verarbeitet die Praxis selbst und in eigener Verantwortung; wir haben darauf keinen Zugriff. Sie lassen sich im Programm jederzeit löschen. Auch die Lizenz wird auf Ihrem Rechner geprüft; Verbindungen dafür gibt es nur für die Anmeldung und den Abgleich (Abschnitt 6).
      </p>

      <h2>4. Update-Anfrage (beide Tarife)</h2>
      <p>
        Beim Start, zweimal täglich und auf Knopfdruck fragt das Programm unseren Dienst nach der aktuellen Fassung und lädt sie gegebenenfalls. Die Anfrage enthält keine Kennung, keine Lizenz und keine Daten aus dem Programm. Technisch fallen dabei die IP-Adresse, der Zeitpunkt und die aufgerufene Adresse an; die Installationsdatei selbst liefert GitHub aus (Abschnitt 8).
      </p>
      <p>
        Zweck: das Programm und das Regelwerk aktuell und sicher zu halten, insbesondere neue Fassungen des EBM auszuliefern. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Updates sind Teil der Lizenz) und lit. f DSGVO (berechtigtes Interesse an einer sicheren, aktuellen Software, auch im Testzeitraum).
      </p>

      <h2>5. KI-Frage (nur Tarif {pro})</h2>
      <p>
        Mit einer Lizenz im Tarif {pro} können Sie im Programm einen Fall in eigenen Worten beschreiben und erhalten Ziffernvorschläge mit Fundstelle im EBM. Eine Verbindung entsteht nur, wenn Sie eine Frage abschicken oder „KI-Verbindung prüfen“ wählen. Im Tarif {basis} und im Testzeitraum ist die KI-Frage nicht verfügbar; dann findet diese Übertragung nicht statt.
      </p>
      <p>
        <strong>Was übertragen wird:</strong> der Text, den Sie in das Fragefeld tippen, samt dem bisherigen Gesprächsverlauf dieser Frage, und Ihr Lizenzschlüssel als Ausweis. Der Lizenzschlüssel enthält Lizenznummer, Namen der Praxis, Gültigkeit, Tarif und KV-Bezirk. Nichts aus einer Probeabrechnung wird übertragen.
      </p>
      <p>
        <strong>Was wir damit tun:</strong> Unser Dienst prüft den Lizenzschlüssel (Unterschrift, Datum, Tarif, Sperrliste) und reicht nur den Fragetext an die Claude-API von Anthropic weiter; die Antwort wird an das Programm zurückgegeben. Wir speichern weder Frage noch Antwort noch den Lizenzschlüssel; in unseren Serverprotokollen stehen nur Statuscodes und Zahlen. Zum Schutz vor Missbrauch zählen wir Anfragen kurzzeitig im Arbeitsspeicher (höchstens {ANFRAGEN_JE_FENSTER} Fragen in {FENSTER_MS / 60_000} Minuten je Lizenz; Fehlversuche je IP-Adresse). Diese Zähler werden nicht dauerhaft gespeichert und verfallen nach {FENSTER_MS / 60_000} Minuten.
      </p>
      <p>
        <strong>Keine Patientendaten eingeben:</strong> Beschreiben Sie Fälle bitte ohne Namen, Geburtsdaten, Versicherten- oder Fallnummern und ohne andere Angaben, die einen Patienten erkennbar machen. Das Programm und unser Dienst weisen Eingaben ab, die danach aussehen. Die KI-Frage ist nicht dafür bestimmt, Gesundheitsdaten identifizierbarer Personen zu verarbeiten; eine Übermittlung solcher Daten an uns oder Anthropic ist nicht vorgesehen.
      </p>
      <p>
        <strong>Anthropic als Auftragsverarbeiter:</strong> Anthropic verarbeitet die Fragen in unserem Auftrag auf Grundlage eines Vertrags zur Auftragsverarbeitung (Art. 28 DSGVO). Nach den gewerblichen Bedingungen von Anthropic werden Eingaben und Antworten über die API nicht zum Training von Modellen verwendet. Anthropic speichert sie nach eigenen Angaben nur für einen begrenzten Zeitraum, um Missbrauch zu erkennen; Frist: {OFFEN}
      </p>
      <p>
        <strong>Übermittlung in die USA:</strong> Die Verarbeitung durch Anthropic kann in den USA stattfinden. Grundlage der Übermittlung: {OFFEN} (Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy Framework, sofern Anthropic zertifiziert ist, andernfalls Standardvertragsklauseln nach Art. 46 Abs. 2 lit. c DSGVO).
      </p>
      <p>
        <strong>Rechtsgrundlage:</strong> Art. 6 Abs. 1 lit. b DSGVO — die KI-Frage ist Bestandteil des gebuchten Tarifs {pro}. Ihre Nutzung ist freiwillig; die Prüfung der Abrechnung arbeitet vollständig ohne sie.
      </p>
      <p>
        <strong>Keine automatisierte Entscheidung:</strong> Die Antworten sind Vorschläge. Ob eine Ziffer abgerechnet wird, entscheidet die Praxis; eine automatisierte Entscheidung im Sinne von Art. 22 DSGVO findet nicht statt.
      </p>

      <h2>6. Kauf, Zahlung und Lizenz</h2>
      <p>
        <strong>Paddle als Wiederverkäufer:</strong> Lizenzen verkauft Paddle.com Market Limited, Judd House, 18–29 Mora Street, London EC1V 8BT, Vereinigtes Königreich („Paddle“), als Wiederverkäufer (Merchant of Record). Paddle nimmt Ihre Bestellung entgegen, wickelt die Zahlung ab, stellt die Rechnung aus und führt die Umsatzsteuer ab. Dafür verarbeitet Paddle Ihre Angaben in der Kasse — Name, E-Mail-Adresse, Land und Postleitzahl, gegebenenfalls Firmenname, Anschrift und Umsatzsteuer-Identifikationsnummer, Zahlungsdaten — in eigener Verantwortung. Es gilt die Datenschutzerklärung von Paddle (paddle.com/legal/privacy). Für das Vereinigte Königreich besteht ein Angemessenheitsbeschluss der EU-Kommission. Zahlungsdaten wie Kartennummern oder Kontodaten erhalten wir nicht.
      </p>
      <p>
        <strong>Die Kasse auf unserer Website:</strong> Die Kasse von Paddle (das Skript Paddle.js von cdn.paddle.com) wird erst geladen, wenn Sie auf „kaufen“ klicken. Ab dann verarbeitet Paddle Verbindungs- und Gerätedaten, die für eine sichere Zahlung und zur Betrugsabwehr nötig sind, und kann dafür Cookies oder ähnliche Techniken einsetzen. Weil das für den von Ihnen ausdrücklich gewünschten Kauf unbedingt erforderlich ist, ist dafür keine Einwilligung nötig (§ 25 Abs. 2 Nr. 2 TDDDG). Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO.
      </p>
      <p>
        <strong>Was wir von Paddle erhalten:</strong> Nach einer Zahlung meldet Paddle unserem Dienst die Transaktion. Daraus und aus Ihrem Kundenkonto bei Paddle lesen wir Name der Praxis bzw. Ihren Namen, E-Mail-Adresse, Tarif, Laufzeit und KV-Bezirk und richten damit die Lizenz ein. Haben Sie noch kein Kundenkonto für das Programm, legen wir eines an und schicken Ihnen die Zugangsdaten per E-Mail; sonst eine Bestätigung des Kaufs, ebenso bei jeder jährlichen Verlängerung. Diese Angaben, den ausgestellten Lizenzschlüssel, Beträge und Stand Ihres Abos (etwa eine Kündigung) speichern wir außerdem in unserer Kundenverwaltung, um Lizenzen, Verlängerungen und Rechnungsfragen nachvollziehen zu können. Sie liegt auf unserem Server bei Hetzner in der EU (Abschnitt 9).
      </p>
      <p>
        <strong>Versand der E-Mail:</strong> E-Mails mit Zugangsdaten, Kaufbestätigung oder einem Code für ein neues Passwort versenden wir über den Mailserver unseres Webhostings bei der Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Deutschland, als Auftragsverarbeiter; übermittelt werden E-Mail-Adresse, Name der Praxis und der Inhalt der E-Mail (z. B. Startpasswort, Lizenznummer, Laufzeit). Eine Übermittlung in Drittländer findet dabei nicht statt.
      </p>
      <p id="kundenkonto">
        <strong>Kundenkonto für die Anmeldung im Programm:</strong> Für die Nutzung des Programms richten wir Ihrer Praxis ein Kundenkonto ein — beim Laden der Testversion, beim Kauf oder von Hand (E-Mail-Adresse und Startpasswort, das Sie bei der ersten Anmeldung ändern). Wir speichern dazu die E-Mail-Adresse, das Passwort nur als nicht umkehrbaren Hash (scrypt), den Zeitpunkt der letzten Anmeldung und je angemeldetem Rechner einen Zufallswert (nur als SHA-256-Hash) mit einer kurzen Gerätebezeichnung (Betriebssystem und Programmversion) und dem Zeitpunkt der letzten Prüfung. Bei der Anmeldung und bei jedem Öffnen schickt das Programm E-Mail-Adresse bzw. Zufallswert, Passwort und den eingestellten KV-Bezirk; beim Abgleich im Hintergrund (alle sechs Stunden) nur den Zufallswert und den KV-Bezirk. Unser Dienst antwortet mit dem aktuellen Lizenzschlüssel oder damit, dass der Zugang beendet ist. Fehlversuche bei der Anmeldung zählen wir je E-Mail-Adresse und IP-Adresse für 15 Minuten, um Passwörter vor Ausprobieren zu schützen. Für „Passwort vergessen“ schicken wir einen Code (30 Minuten gültig) per E-Mail an die hinterlegte Adresse. Patientendaten oder Inhalte aus dem Programm werden dabei nicht übertragen. Ohne Kundenkonto lässt sich das Programm nicht nutzen. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung der Lizenz) und lit. f DSGVO (Schutz des Kontos vor Missbrauch). Speicherdauer: solange das Kundenkonto besteht; Abmelden im Programm löscht den Ausweis des Rechners, das Konto löschen wir auf Wunsch oder mit dem Ende der Geschäftsbeziehung. Konkrete Frist: {OFFEN}
      </p>
      <p>
        <strong>Sperrliste:</strong> Wird eine Lizenz erstattet, zurückgebucht oder unberechtigt weitergegeben, nehmen wir ihre Lizenznummer in eine Sperrliste auf, die unser Dienst für die KI-Frage prüft. Die Sperrliste enthält nur Lizenznummern.
      </p>
      <p>
        Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Vertrag), Art. 6 Abs. 1 lit. c DSGVO (handels- und steuerrechtliche Aufbewahrungspflichten) und Art. 6 Abs. 1 lit. f DSGVO (Schutz vor Weitergabe von Lizenzen). Speicherdauer: für die Dauer des Abos; danach, soweit gesetzlich vorgeschrieben, bis zum Ende der Aufbewahrungsfristen nach § 147 AO und § 257 HGB (je nach Unterlage bis zu zehn Jahre), sonst Löschung. Konkrete Fristen: {OFFEN}
      </p>

      <h2>7. Kontakt per E-Mail</h2>
      <p>
        Schreiben Sie uns, etwa für eine Lizenzanfrage, verarbeiten wir Ihre E-Mail-Adresse, Ihren Namen und den Inhalt der Nachricht, um die Anfrage zu beantworten. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO, soweit es um einen Vertrag geht, sonst Art. 6 Abs. 1 lit. f DSGVO. Wir löschen die Nachrichten, wenn sie erledigt sind und keine Aufbewahrungspflicht besteht. Bitte senden Sie uns keine Patientendaten oder Probeabrechnungen per E-Mail. E-Mail-Anbieter: {OFFEN}
      </p>
      <p id="meldung">
        <strong>Fehler melden und Wünsche äußern im Programm:</strong> Über den Käfer unten rechts im Programm können Sie uns einen Fehler oder Wunsch schicken. Eine Verbindung entsteht nur, wenn Sie „Senden“ wählen. Übertragen werden: die Art (Fehler oder Wunsch), Ihre Beschreibung, auf Wunsch Ihre E-Mail-Adresse für Rückfragen, technische Angaben (Programmversion, Betriebssystem, geöffneter Reiter, Lizenzstand, EBM-Fassung, Fenstergröße), ein eingetragener Lizenzschlüssel als Absender (er enthält Lizenznummer und Namen der Praxis) und — wenn Sie es nicht abwählen — ein Bildschirmfoto des Programmfensters. Vor der Aufnahme deckt das Programm Namen, Patientennummern und Geburtsdaten ab; im Meldefenster sehen Sie das Bild, bevor es gesendet wird, und können weitere Stellen schwärzen oder ohne Bild senden. Bitte achten Sie darauf, dass Bild und Text keine Angaben enthalten, die einen Patienten erkennbar machen. Wir speichern die Meldung in unserer Kundenverwaltung (Datenbank-Anbieter: {OFFEN}), um den Fehler zu beheben und Ihnen zu antworten. Bilder löschen wir {BILD_AUFBEWAHRUNG_TAGE} Tage, nachdem die Meldung erledigt ist; erreicht uns versehentlich ein Bild mit Patientendaten, löschen wir es sofort. Text und technische Angaben bewahren wir auf, solange sie für die Weiterentwicklung nötig sind. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Fehlerbehebung als Teil der Lizenz) und lit. f DSGVO (berechtigtes Interesse an einem fehlerfreien Programm, auch im Testzeitraum). Die Meldung ist freiwillig.
      </p>

      <h2>8. Diese Website und die Downloads</h2>
      <p>
        Beim Aufruf der Website und des Dienstes verarbeitet unser Hoster technisch notwendige Verbindungsdaten (IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browserkennung) in Serverprotokollen, um die Seite auszuliefern und vor Angriffen zu schützen. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO. Speicherdauer der Protokolle beim Hoster: {OFFEN}
        {' '}Downloads des Programms zählen wir nur nach Tag, Plattform und Land (aus der IP-Adresse abgeleitet vom Hoster); die IP-Adresse selbst speichern wir dabei nicht.
      </p>
      <p>
        Die Website setzt keine Cookies, speichert nichts in Ihrem Browser, bindet beim Aufruf keine Schriften oder Skripte Dritter ein und verwendet keine Reichweitenmessung. Eine Einwilligung nach § 25 TDDDG ist daher nicht erforderlich. Einzige Ausnahme ist die Kasse von Paddle, die erst auf Ihren Klick auf „kaufen“ geladen wird (Abschnitt 6).
      </p>
      <p id="test">
        <strong>Anmeldung zur Testversion:</strong> Bevor Sie die Testversion laden, tragen Sie den Namen der Praxis, Ihre E-Mail-Adresse, den KV-Bezirk und freiwillig Ihren Namen ein. Wir speichern diese Angaben mit Zeitpunkt und gewählter Plattform (Windows oder Mac) in unserer Kundenverwaltung und richten damit ein Testkonto mit einer {TESTTAGE}-tägigen Testlizenz ein (Zugangsdaten auf der nächsten Seite und per E-Mail), um den Test Ihrer Praxis zuzuordnen, Ihre Fragen dazu zu beantworten und Sie bei einem späteren Kauf wiederzuerkennen. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Anbahnung eines Vertrags) und Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse, unser Angebot an interessierte Praxen zu richten). Ansprechen per E-Mail während des Tests und kurz vor seinem Ende nur, wenn Sie das Kästchen dafür angekreuzt haben (Art. 6 Abs. 1 lit. a DSGVO); die Einwilligung können Sie jederzeit per E-Mail widerrufen. Kaufen Sie keine Lizenz, löschen wir die Angaben {TEST_AUFBEWAHRUNG_TAGE} Tage nach dem Download. Die Angaben sind freiwillig; ohne sie ist der Download über die Website nicht möglich. Speicherort: unser Server bei Hetzner in der EU (Abschnitt 9).
      </p>
      <p>Die Installationsdateien und Updates liefert GitHub aus. Dabei erhält GitHub Ihre IP-Adresse und die üblichen Verbindungsdaten. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (zuverlässige Auslieferung der Software).</p>

      <h2>9. Empfänger und Auftragsverarbeiter</h2>
      <ul>
        <li>
          <strong>Hosting von Website, Dienst und Kundenverwaltung:</strong> Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Deutschland, als Auftragsverarbeiter (Art. 28 DSGVO). Der Server steht in einem Rechenzentrum von Hetzner in Helsinki (Finnland), also in der Europäischen Union; eine Übermittlung in Drittländer findet dabei nicht statt.
        </li>
        <li>
          <strong>Auslieferung der Installationsdateien:</strong> GitHub, Inc., San Francisco, USA. Grundlage der Übermittlung: {OFFEN}
        </li>
        <li>
          <strong>Beantwortung der KI-Frage (nur Tarif {pro}):</strong> Anthropic, PBC, San Francisco, USA (Claude-API). Grundlage der Übermittlung: siehe Abschnitt 5.
        </li>
        <li>
          <strong>Kauf und Zahlung:</strong> Paddle.com Market Limited, London, Vereinigtes Königreich — als Wiederverkäufer eigenverantwortlich (Abschnitt 6).
        </li>
        <li>
          <strong>Versand der E-Mails (Zugangsdaten, Kaufbestätigung, Code für ein neues Passwort):</strong> Hetzner Online GmbH, Gunzenhausen, Deutschland, über den Mailserver unseres Webhostings, als Auftragsverarbeiter (Abschnitt 6).
        </li>
        <li>
          <strong>Unser Postfach für Anfragen:</strong> {OFFEN}
        </li>
        <li>
          <strong>Steuerberatung und Buchhaltung</strong> erhalten Vertrags- und Rechnungsdaten, soweit für die Buchführung erforderlich: {OFFEN}
        </li>
      </ul>
      <p>Eine Übermittlung an weitere Dritte findet nicht statt, es sei denn, wir sind gesetzlich dazu verpflichtet.</p>

      <h2>10. Für Praxen: Berufsgeheimnis und Auftragsverarbeitung</h2>
      <p>
        Weil Probeabrechnungen den Rechner nicht verlassen, offenbart die Praxis uns durch die Nutzung von {PRODUKTNAME} keine Patientengeheimnisse. Das gilt auch für Fehlermeldungen: Das Programm deckt Namen und Nummern auf dem Bildschirmfoto ab, und die Praxis sieht vor dem Senden, was übertragen wird (Abschnitt 7). Für die KI-Frage im Tarif {pro} stellen wir auf Wunsch einen Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO bereit, der Anthropic als Unterauftragsverarbeiter nennt: {OFFEN}
      </p>

      <h2>11. Ihre Rechte</h2>
      <p>Sie haben gegenüber uns das Recht auf</p>
      <ul>
        <li>Auskunft über die zu Ihnen gespeicherten Daten (Art. 15 DSGVO),</li>
        <li>Berichtigung unrichtiger Daten (Art. 16 DSGVO),</li>
        <li>Löschung (Art. 17 DSGVO) und Einschränkung der Verarbeitung (Art. 18 DSGVO),</li>
        <li>Datenübertragbarkeit (Art. 20 DSGVO),</li>
        <li>
          <strong>Widerspruch</strong> gegen Verarbeitungen, die auf Art. 6 Abs. 1 lit. f DSGVO beruhen, aus Gründen, die sich aus Ihrer besonderen Situation ergeben (Art. 21 DSGVO).
        </li>
      </ul>
      <p>
        Eine formlose Nachricht an {a.email ? <a href={`mailto:${a.email}`}>{a.email}</a> : 'die oben genannte Adresse'} genügt. Daten, die das Programm nur auf Ihrem Rechner speichert, liegen uns nicht vor; Sie können sie dort selbst einsehen und löschen.
      </p>
      <p>Sie haben außerdem das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu beschweren (Art. 77 DSGVO). Für uns zuständig ist: {OFFEN}</p>

      <h2>12. Pflicht zur Bereitstellung</h2>
      <p>
        Für den Test brauchen wir Praxis, E-Mail-Adresse und KV-Bezirk (für das Testkonto). Für eine Lizenz sind die Angaben in der Kasse von Paddle erforderlich; ohne sie kann kein Kauf zustande kommen und kein Lizenzschlüssel ausgestellt werden. Die KI-Frage ist freiwillig.
      </p>

      <h2>13. Änderungen</h2>
      <p>Wir passen diese Erklärung an, wenn sich das Programm, der Dienst oder die Rechtslage ändern. Es gilt die jeweils hier veröffentlichte Fassung. Stand: {STAND}.</p>
    </div>
  )
}
