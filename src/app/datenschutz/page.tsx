import type { Metadata } from 'next'
import { TESTTAGE } from '@kern/produkt/lizenzstand'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { tarif } from '@kern/produkt/tarife'
import { ANFRAGEN_JE_FENSTER, FENSTER_MS } from '@kern/ziffernvorschlag/begrenzung'
import { anbieter } from '@/lib/anbieter'

export const metadata: Metadata = { title: 'Datenschutz' }

const OFFEN = <span className="offen">noch nicht eingetragen</span>
const STAND = 'November 2026'

/**
 * Was hier steht, beschreibt, wie Programm und Dienst gebaut sind — das lässt
 * sich am Quelltext nachprüfen (programm/main.cjs, src/app/api/programm/…,
 * kern/ziffernvorschlag/eingabe.ts). Rechtsgrundlagen, Fristen, die Angaben
 * zum Verantwortlichen und zu den Auftragsverarbeitern sind vor der
 * Veröffentlichung rechtlich zu prüfen; Offenes ist gelb markiert.
 */
export default function Datenschutz() {
  const a = anbieter()
  const basis = tarif('basis').name
  const pro = tarif('pro').name
  return (
    <div className="text">
      <h1>Datenschutzerklärung</h1>
      {a.oeffentlich ? null : (
        <p className="entwurf">
          Entwurf. Die technische Beschreibung entspricht dem Stand des Programms. Rechtsgrundlagen, Speicherfristen, die Angaben zu den Auftragsverarbeitern (insbesondere zur Datenübermittlung in die USA) und die zuständige Aufsichtsbehörde sind vor der Veröffentlichung rechtlich zu prüfen; gelb markierte Stellen sind zu ergänzen.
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
          <strong>Für Lizenz und Abrechnung</strong> verarbeiten wir die Vertragsdaten der Praxis (Name, Ansprechpartner, Anschrift, E-Mail, Tarif, Laufzeit).
        </li>
        <li>Die Website setzt keine Cookies und misst keine Reichweite.</li>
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
        <li>den Lizenzschlüssel und das Datum des ersten Starts (für den {TESTTAGE}-Tage-Test).</li>
      </ul>
      <p>
        Diese Daten verarbeitet die Praxis selbst und in eigener Verantwortung; wir haben darauf keinen Zugriff. Sie lassen sich im Programm jederzeit löschen. Auch die Lizenz wird auf Ihrem Rechner geprüft — dafür findet keine Verbindung statt.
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

      <h2>6. Lizenz, Vertrag und Zahlung</h2>
      <p>
        Für den Abschluss und die Abwicklung einer Lizenz ({basis} oder {pro}) verarbeiten wir: Name der Praxis, Ansprechpartner, Anschrift, E-Mail-Adresse, gegebenenfalls Telefonnummer und Umsatzsteuer-Identifikationsnummer, den gebuchten Tarif, Lizenznummer, KV-Bezirk, Laufzeit, Rechnungen und Zahlungseingänge. Den Lizenzschlüssel stellen wir mit diesen Angaben aus und senden ihn Ihnen per E-Mail.
      </p>
      <p>
        Zahlungen werden derzeit per Rechnung und Überweisung abgewickelt; dabei erhalten wir die Angaben, die Ihre Bank mit der Überweisung übermittelt (Name des Kontoinhabers, IBAN, Verwendungszweck). Ein Zahlungsdienstleister ist nicht eingebunden. Sobald einer eingebunden wird, wird er hier genannt: {OFFEN}
      </p>
      <p>
        Wird eine Lizenz gekündigt oder unberechtigt weitergegeben, nehmen wir ihre Lizenznummer in eine Sperrliste auf, die unser Dienst für die KI-Frage prüft. Die Sperrliste enthält nur Lizenznummern.
      </p>
      <p>
        Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Vertrag und vorvertragliche Anfragen), Art. 6 Abs. 1 lit. c DSGVO (handels- und steuerrechtliche Aufbewahrungspflichten) und Art. 6 Abs. 1 lit. f DSGVO (Schutz vor Weitergabe von Lizenzen). Speicherdauer: für die Dauer des Vertrags; danach, soweit gesetzlich vorgeschrieben, bis zum Ende der Aufbewahrungsfristen nach § 147 AO und § 257 HGB (je nach Unterlage bis zu zehn Jahre), sonst Löschung. Konkrete Fristen: {OFFEN}
      </p>

      <h2>7. Kontakt per E-Mail</h2>
      <p>
        Schreiben Sie uns, etwa für eine Lizenzanfrage, verarbeiten wir Ihre E-Mail-Adresse, Ihren Namen und den Inhalt der Nachricht, um die Anfrage zu beantworten. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO, soweit es um einen Vertrag geht, sonst Art. 6 Abs. 1 lit. f DSGVO. Wir löschen die Nachrichten, wenn sie erledigt sind und keine Aufbewahrungspflicht besteht. Bitte senden Sie uns keine Patientendaten oder Probeabrechnungen per E-Mail. E-Mail-Anbieter: {OFFEN}
      </p>

      <h2>8. Diese Website und die Downloads</h2>
      <p>
        Beim Aufruf der Website und des Dienstes verarbeitet unser Hoster technisch notwendige Verbindungsdaten (IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browserkennung) in Serverprotokollen, um die Seite auszuliefern und vor Angriffen zu schützen. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO. Speicherdauer der Protokolle beim Hoster: {OFFEN}
      </p>
      <p>
        Die Website setzt keine Cookies, speichert nichts in Ihrem Browser, bindet keine Schriften oder Skripte Dritter ein und verwendet keine Reichweitenmessung. Eine Einwilligung nach § 25 TDDDG ist daher nicht erforderlich.
      </p>
      <p>Die Installationsdateien und Updates liefert GitHub aus. Dabei erhält GitHub Ihre IP-Adresse und die üblichen Verbindungsdaten. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (zuverlässige Auslieferung der Software).</p>

      <h2>9. Empfänger und Auftragsverarbeiter</h2>
      <ul>
        <li>
          <strong>Hosting von Website und Dienst:</strong> Vercel Inc., San Francisco, USA. Grundlage der Übermittlung: {OFFEN}
        </li>
        <li>
          <strong>Auslieferung der Installationsdateien:</strong> GitHub, Inc., San Francisco, USA. Grundlage der Übermittlung: {OFFEN}
        </li>
        <li>
          <strong>Beantwortung der KI-Frage (nur Tarif {pro}):</strong> Anthropic, PBC, San Francisco, USA (Claude-API). Grundlage der Übermittlung: siehe Abschnitt 5.
        </li>
        <li>
          <strong>E-Mail:</strong> {OFFEN}
        </li>
        <li>
          <strong>Steuerberatung und Buchhaltung</strong> erhalten Vertrags- und Rechnungsdaten, soweit für die Buchführung erforderlich: {OFFEN}
        </li>
      </ul>
      <p>Eine Übermittlung an weitere Dritte findet nicht statt, es sei denn, wir sind gesetzlich dazu verpflichtet.</p>

      <h2>10. Für Praxen: Berufsgeheimnis und Auftragsverarbeitung</h2>
      <p>
        Weil Probeabrechnungen den Rechner nicht verlassen, offenbart die Praxis uns durch die Nutzung von {PRODUKTNAME} keine Patientengeheimnisse. Für die KI-Frage im Tarif {pro} stellen wir auf Wunsch einen Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO bereit, der Anthropic als Unterauftragsverarbeiter nennt: {OFFEN}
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
        Für den Test brauchen wir keine Daten von Ihnen. Für eine Lizenz sind die Vertragsdaten aus Abschnitt 6 erforderlich; ohne sie können wir keinen Lizenzschlüssel ausstellen. Die KI-Frage ist freiwillig.
      </p>

      <h2>13. Änderungen</h2>
      <p>Wir passen diese Erklärung an, wenn sich das Programm, der Dienst oder die Rechtslage ändern. Es gilt die jeweils hier veröffentlichte Fassung. Stand: {STAND}.</p>
    </div>
  )
}
