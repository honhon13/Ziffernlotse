import type { Metadata } from 'next'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { anbieter } from '@/lib/anbieter'

export const metadata: Metadata = { title: 'Datenschutz' }

const OFFEN = <span className="offen">noch nicht eingetragen</span>

/**
 * Was hier steht, beschreibt, wie Programm und Dienst gebaut sind — das lässt
 * sich am Quelltext nachprüfen. Rechtsgrundlagen, Fristen und die Angaben zum
 * Verantwortlichen sind vor der Veröffentlichung rechtlich zu prüfen.
 */
export default function Datenschutz() {
  const a = anbieter()
  return (
    <div className="text">
      <h1>Datenschutz</h1>
      {a.oeffentlich ? null : <p className="entwurf">Entwurf. Die technische Beschreibung entspricht dem Stand des Programms; Rechtsgrundlagen, Speicherfristen, Auftragsverarbeiter und Betroffenenrechte sind vor der Veröffentlichung rechtlich zu prüfen und zu ergänzen.</p>}

      <h2>Verantwortlich</h2>
      <p>
        {a.name ?? OFFEN}
        {a.anschrift.length > 0 ? `, ${a.anschrift.join(', ')}` : null} · E-Mail: {a.email ?? OFFEN}
      </p>

      <h2>Das Programm: Abrechnungsdaten bleiben auf Ihrem Rechner</h2>
      <p>
        {PRODUKTNAME} liest und prüft Probeabrechnungen ausschließlich auf dem Rechner, auf dem es installiert ist. Das Fenster, das die Datei liest, hat technisch keine Verbindung nach außen. Patientendaten werden weder an uns noch an Dritte übertragen; wir erhalten sie nicht und verarbeiten sie nicht.
      </p>
      <p>Auf Ihrem Rechner speichert das Programm, in seinem Datenordner:</p>
      <ul>
        <li>auf Wunsch die geladenen Probeabrechnungen (abschaltbar; unter Windows mit dem Schutz des Benutzerkontos verschlüsselt, unter macOS im Schutz der Festplattenverschlüsselung),</li>
        <li>die Erledigt-Haken, die Einträge der Zifferneingabe und Ihre Einstellungen,</li>
        <li>den Lizenzschlüssel und das Datum des ersten Starts.</li>
      </ul>
      <p>Für diese Daten ist die Praxis selbst verantwortlich. Sie lassen sich im Programm löschen.</p>

      <h2>Verbindungen des Programms nach außen</h2>
      <ul>
        <li>
          <strong>Update-Anfrage:</strong> Beim Start und zweimal täglich fragt das Programm diesen Dienst nach der aktuellen Fassung und lädt sie gegebenenfalls. Die Anfrage enthält keine Kennung, keine Lizenz und keine Daten aus dem Programm. Technisch fällt dabei die IP-Adresse an.
        </li>
        <li>
          <strong>KI-Frage (nur mit dem Zusatz, nur auf Knopfdruck):</strong> Übertragen werden der Text, den Sie in das Fragefeld tippen, und der Lizenzschlüssel als Ausweis. Der Text wird an die Claude-API von Anthropic weitergereicht und dort beantwortet. Wir speichern weder Frage noch Antwort; in unseren Serverprotokollen stehen nur Statuscodes und Zahlen. Bitte beschreiben Sie Fälle ohne Namen, Geburtsdaten und Nummern — das Programm weist Eingaben ab, die danach aussehen.
        </li>
      </ul>
      <p>Die Lizenz selbst wird auf Ihrem Rechner geprüft; dafür findet keine Verbindung statt.</p>

      <h2>Diese Website</h2>
      <p>Beim Aufruf der Website verarbeitet der Hoster technisch notwendige Verbindungsdaten (IP-Adresse, Zeitpunkt, aufgerufene Adresse). Die Website setzt keine Cookies, bindet keine Schriften oder Skripte Dritter ein und verwendet keine Reichweitenmessung. Die Installationsdateien liefert GitHub aus.</p>

      <h2>Empfänger und Auftragsverarbeiter</h2>
      <ul>
        <li>Hosting der Website und des Dienstes: {OFFEN}</li>
        <li>Auslieferung der Installationsdateien: GitHub</li>
        <li>Beantwortung der KI-Frage: Anthropic (Claude-API)</li>
      </ul>

      <h2>Ihre Rechte</h2>
      <p>Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Widerspruch und Beschwerde bei einer Aufsichtsbehörde: {OFFEN}</p>
    </div>
  )
}
