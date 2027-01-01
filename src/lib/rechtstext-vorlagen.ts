import { KULANZTAGE, TESTTAGE } from '@kern/produkt/lizenzstand'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { VERFUEGBARE_REGIONEN } from '@kern/produkt/regionen'
import { LIZENZ, preistext } from '@kern/produkt/tarife'
import { BILD_AUFBEWAHRUNG_TAGE, TEST_AUFBEWAHRUNG_TAGE } from './fristen'
import { saeubere, type RechtstextArt } from './rechtstext'

/**
 * AGB, Datenschutzerklärung und Impressum — eine Quelle für drei Stellen:
 *
 * - die Website zeigt sie, solange im Adminbereich nichts veröffentlicht ist
 *   (src/app/(seite)/agb, …/datenschutz, …/impressum),
 * - der Editor im Adminbereich (Reiter „Rechtstexte") bietet sie als Vorlage an,
 * - die Entwürfe für die anwaltliche Prüfung (Projektablage recht/) setzen
 *   denselben Text ein (`npm run rechtstexte` schreibt ihn heraus).
 *
 * Was in der Einrichtung des Dienstes steht (ANBIETER_*, KONTAKT_EMAIL), wird
 * eingesetzt. Gelb markiert (<mark>) bleibt, was noch zu entscheiden oder
 * rechtlich zu prüfen ist. Der Text beschreibt, wie Programm und Dienst
 * gebaut sind — wer daran etwas ändert, ändert ihn hier mit.
 */
export const VORLAGE_STAND = '17. Dezember 2026'

/** Angaben zum Anbieter, soweit eingerichtet (src/lib/anbieter.ts). */
export interface Anbieterangaben {
  name: string | null
  anschrift: string[]
  vertretung: string | null
  register: string[]
  email: string | null
}

const OHNE_ANGABEN: Anbieterangaben = { name: null, anschrift: [], vertretung: null, register: [], email: null }

const maskiere = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const offen = (was: string) => `<mark>[${was}]</mark>`
const mail = (a: Anbieterangaben) => (a.email ? `<a href="mailto:${maskiere(a.email)}">${maskiere(a.email)}</a>` : offen('Kontakt-E-Mail'))

/** „Muster GmbH, Weg 1, 12345 Ort, vertreten durch …" — oder gelb, was fehlt. */
function anbieterzeile(a: Anbieterangaben): string {
  const teile = [
    a.name ? maskiere(a.name) : offen('Firma der GmbH (Name noch offen)'),
    a.anschrift.length ? a.anschrift.map(maskiere).join(', ') : offen('Anschrift'),
  ]
  if (a.vertretung) teile.push(`vertreten durch ${maskiere(a.vertretung)}`)
  if (a.register.length) teile.push(a.register.map(maskiere).join(', '))
  return teile.join(', ')
}

const monatspreis = () => preistext(LIZENZ.preisMonat)
const bezirke = () => VERFUEGBARE_REGIONEN.length

/** Dienstleister — an mehreren Stellen gleich benannt. */
const HETZNER = 'Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Deutschland'
const PADDLE = 'Paddle.com Market Limited, Judd House, 18–29 Mora Street, London EC1V 8BT, Vereinigtes Königreich'
const GITHUB = 'GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, USA'

// ── AGB ─────────────────────────────────────────────────────────────────────

export function agbVorlage(a: Anbieterangaben): string {
  return saeubere(`<h2>§ 1 Geltungsbereich, Anbieter, Kundenkreis</h2>
<ol>
  <li>Diese Allgemeinen Geschäftsbedingungen (AGB) gelten für die Überlassung und Nutzung der Software „${PRODUKTNAME}“ (nachfolgend „Programm“) und der damit verbundenen Online-Dienste (nachfolgend gemeinsam „Leistungen“) im Verhältnis zwischen ${anbieterzeile(a)}, E-Mail: ${mail(a)} (nachfolgend „Anbieter“) und dem Kunden.</li>
  <li>Die Leistungen richten sich ausschließlich an Unternehmer im Sinne von § 14 BGB, insbesondere an Vertragsärztinnen und Vertragsärzte, Berufsausübungsgemeinschaften, Medizinische Versorgungszentren und deren Praxispersonal (nachfolgend „Kunde“ oder „Praxis“). Verbraucher im Sinne von § 13 BGB sind vom Vertragsschluss ausgeschlossen. Mit dem Kauf bestätigt der Kunde, in Ausübung seiner gewerblichen oder selbständigen beruflichen Tätigkeit zu handeln.</li>
  <li>Abweichende, entgegenstehende oder ergänzende Geschäftsbedingungen des Kunden werden nicht Vertragsbestandteil, auch wenn der Anbieter ihnen nicht ausdrücklich widerspricht.</li>
  <li>Für den Kaufvorgang und die Zahlung gelten zusätzlich die Bedingungen des Wiederverkäufers Paddle (§ 3).</li>
</ol>
<h2>§ 2 Begriffe</h2>
<ul>
  <li><strong>Programm:</strong> die Desktop-Anwendung „${PRODUKTNAME}“ für Windows und macOS einschließlich ihrer Updates.</li>
  <li><strong>Probeabrechnung / CON-Datei:</strong> die Abrechnungsdatei der Praxis im KVDT-Format (Endung .CON), die die Praxis aus ihrem Praxisverwaltungssystem (PVS) exportiert.</li>
  <li><strong>CON-Paket:</strong> ein Satz von CON-Dateien eines Quartals, den die Praxis im Reiter „Dateiupload“ in Versionen im Programm ablegt.</li>
  <li><strong>Regelwerk:</strong> die im Programm hinterlegten Prüfregeln, abgeleitet aus dem Einheitlichen Bewertungsmaßstab (EBM) und regionalen Vorgaben der zuständigen Kassenärztlichen Vereinigung (KV).</li>
  <li><strong>Hinweis:</strong> jede Ausgabe des Programms, die auf eine mögliche Unstimmigkeit, eine fehlende oder eine möglicherweise abrechenbare Leistung aufmerksam macht.</li>
  <li><strong>Kundenkonto:</strong> E-Mail-Adresse und Passwort, mit denen sich eine Ärztin oder ein Arzt im Programm anmeldet. Jedes Kundenkonto gehört genau einer Ärztin oder einem Arzt (Name, LANR, Versorgungsauftrag) und braucht eine eigene Lizenz; die Daten mehrerer Konten auf demselben Rechner bleiben getrennt. Über das Kundenkonto erhält das Programm den Lizenzschlüssel vom Server des Anbieters und gleicht ihn beim Öffnen und alle sechs Stunden ab. Lizenz, Laufzeit und KV-Bezirk verwaltet allein der Anbieter.</li>
  <li><strong>Lizenzschlüssel:</strong> ein digital signierter Schlüssel mit Lizenznummer, Namen der Praxis, Gültigkeitsende und KV-Bezirk, den das Programm über das Kundenkonto erhält; die Praxis trägt ihn nicht selbst ein.</li>
  <li><strong>KI-Lotse:</strong> der im Programm enthaltene Assistent in der Zifferneingabe, der mit einem Sprachmodell ausschließlich auf dem Rechner der Praxis Fragen zur Abrechnung beantwortet und Vorschläge der Regelprüfung erklärt.</li>
  <li><strong>Sprachmodell:</strong> die Modelldatei, die der KI-Lotse zum Antworten braucht (derzeit „Gemma 4 E2B“ von Google, rund 3,1 GB). Die Praxis lädt sie einmalig auf Knopfdruck vom Server des Anbieters; danach arbeitet der KI-Lotse ohne Verbindung.</li>
  <li><strong>Online-Dienste:</strong> der Update-Dienst, die Anmeldung und der Lizenzabgleich über das Kundenkonto und die Meldefunktion („Fehler melden / Wunsch äußern“), jeweils über den Server des Anbieters.</li>
</ul>
<h2>§ 3 Vertragsschluss, Kauf über Paddle</h2>
<ol>
  <li>Die Darstellung des Programms und der Lizenz auf der Website des Anbieters ist kein bindendes Angebot.</li>
  <li>Den Verkauf und die Zahlungsabwicklung übernimmt die ${PADDLE} („Paddle“), als Wiederverkäufer (Merchant of Record). Der Kaufvertrag über die Lizenz kommt mit Paddle zustande; Paddle stellt die Rechnung aus und führt die Umsatzsteuer ab. Es gelten insoweit die Käuferbedingungen von Paddle.</li>
  <li>Für die Nutzung des Programms, die Lizenz, den KI-Lotsen und die Online-Dienste gelten im Verhältnis zwischen Kunde und Anbieter diese AGB. Der Nutzungsvertrag mit dem Anbieter kommt zustande ${offen('PLATZHALTER: Zeitpunkt – z. B. mit Abschluss des Kaufs bei Paddle / mit der ersten Anmeldung im Programm / mit Zustimmung beim ersten Start')}.</li>
  <li>Nach Eingang der Zahlung richtet der Anbieter die Lizenz automatisch ein; hat die Praxis noch kein Kundenkonto, erhält sie die Zugangsdaten per E-Mail an die bei Paddle angegebene Adresse. Der Anbieter kann Lizenzen auch außerhalb von Paddle unmittelbar ausstellen (z. B. auf Rechnung); dann gilt ${offen('PLATZHALTER: Regelung für Direktverkauf')}.</li>
</ol>
<h2>§ 4 Leistungsbeschreibung</h2>
<ol>
  <li>Der Anbieter überlässt dem Kunden das Programm für die Dauer der Lizenz zur Nutzung auf eigenen Rechnern. Das Programm prüft die Probeabrechnung der Praxis auf dem Rechner, auf dem es installiert ist, und zeigt Hinweise an.</li>
  <li>Es gibt eine Lizenz; sie enthält alle Funktionen des Programms, derzeit insbesondere:
    <ul>
${LIZENZ.leistungen.map((l) => `      <li>${maskiere(l)};</li>`).join('\n')}
      <li>Anzeige der Ärztin oder des Arztes des Kundenkontos mit lebenslanger Arztnummer (LANR); Auswertungen je Arzt (z. B. Prüfzeiten) für diese LANR;</li>
      <li>Meldefunktion für Fehler und Wünsche und Hinweise zu Neuerungen nach Updates.</li>
    </ul>
  </li>
  <li><strong>KV-Bezirk.</strong> Das Regelwerk liegt derzeit für alle ${bezirke()} KV-Bezirke vor und ist für den hausärztlichen Versorgungsbereich ausgelegt. Die Lizenz gilt für den im Lizenzschlüssel genannten KV-Bezirk.</li>
  <li><strong>Systemvoraussetzungen:</strong> ${offen('PLATZHALTER: unterstützte Versionen von Windows und macOS, Prozessor; unterstützte PVS-Exporte')}. Für den KI-Lotsen empfiehlt der Anbieter 8 GB Arbeitsspeicher und rund 4 GB freien Speicherplatz. Für die Prüfung und den KI-Lotsen ist keine Internetverbindung erforderlich; für die Anmeldung, den Lizenzabgleich, Updates, Meldungen und das einmalige Laden des Sprachmodells ist sie erforderlich.</li>
  <li>Eine Anbindung an das Praxisverwaltungssystem, eine Übermittlung an die KV oder eine Änderung der Abrechnungsdatei durch das Programm erfolgt nicht. Das Programm liest die CON-Datei nur.</li>
  <li>Eine Einrichtung, Schulung oder individuelle Beratung ist nicht geschuldet, sofern nicht gesondert vereinbart.</li>
</ol>
<h2>§ 5 Charakter der Hinweise, Verantwortung der Praxis</h2>
<ol>
  <li>Die Hinweise des Programms und die Antworten des KI-Lotsen sind Prüfaufträge: Sie zeigen, was nach dem hinterlegten Regelwerk auffällt oder möglich wäre. Sie ersetzen weder die Kenntnis des EBM und der regionalen Abrechnungsbestimmungen noch eine Abrechnungs-, Rechts- oder Steuerberatung.</li>
  <li>Ob eine Leistung abgerechnet, gestrichen, geändert oder nachgetragen wird, entscheidet allein die Praxis auf Grundlage ihrer Dokumentation und der tatsächlich erbrachten Leistungen. Die Verantwortung für die Richtigkeit und Vollständigkeit der Abrechnung gegenüber der Kassenärztlichen Vereinigung bleibt bei der Praxis bzw. der abrechnenden Ärztin / dem abrechnenden Arzt.</li>
  <li>Das Regelwerk bildet nicht alle Abrechnungsbestimmungen ab. Insbesondere können Sonderverträge, Selektivverträge, Einzelfallentscheidungen der KV, Ausnahmen für einzelne Fachgruppen und kurzfristige Änderungen fehlen. Fehlt ein Hinweis, bedeutet das nicht, dass die Abrechnung richtig ist.</li>
  <li>Das Programm trifft keine Entscheidungen über Diagnose oder Behandlung und dient nicht medizinischen Zwecken.</li>
</ol>
<h2>§ 6 Testzeitraum</h2>
<ol>
  <li>Mit dem Download über die Website erhält der Interessent ein Testkonto mit einer Testlizenz über ${TESTTAGE} Tage mit allem, was die Lizenz enthält, einschließlich des KI-Lotsen. Im Einzelfall kann der Anbieter den Testzeitraum verlängern.</li>
  <li>Für den Download gibt der Interessent den Namen der Praxis, Namen und LANR der testenden Ärztin oder des testenden Arztes, eine E-Mail-Adresse und den KV-Bezirk an (Einzelheiten in der Datenschutzerklärung).</li>
  <li>Der Test ist kostenlos, endet von selbst und geht nicht in ein kostenpflichtiges Abonnement über. Danach sind Prüfung und Zifferneingabe gesperrt; die auf dem Rechner gespeicherten Daten bleiben erhalten und können vom Kunden gelöscht werden.</li>
  <li>Für den Testzeitraum gelten die Haftungsregeln des § 16 mit der Maßgabe, dass ${offen('PLATZHALTER: z. B. Haftung nur für Vorsatz und grobe Fahrlässigkeit, entsprechend §§ 521, 599 BGB')}.</li>
</ol>
<h2>§ 7 Nutzungsrechte</h2>
<ol>
  <li>Der Anbieter räumt dem Kunden für die Dauer der Lizenz das einfache, nicht übertragbare und nicht unterlizenzierbare Recht ein, das Programm in der Praxis des Kunden für eigene Zwecke der Abrechnungsprüfung zu nutzen.</li>
  <li>Eine Lizenz gilt für eine Ärztin oder einen Arzt (ein Kundenkonto) und einen KV-Bezirk. Das Kundenkonto darf auf ${offen('PLATZHALTER: Anzahl')} Rechnern derselben Praxis angemeldet werden. Arbeiten mehrere Ärztinnen und Ärzte einer Praxis mit dem Programm, braucht jede und jeder ein eigenes Kundenkonto mit eigener Lizenz.</li>
  <li>Der Kunde darf das Programm nicht vermieten, verleihen, weiterveräußern oder Dritten (insbesondere anderen Praxen) zur Nutzung überlassen. Er darf die Zugangsdaten seines Kundenkontos nicht an Dritte – auch nicht an andere Ärztinnen und Ärzte derselben Praxis – weitergeben und hat sie vor unbefugtem Zugriff zu schützen; jede Ärztin und jeder Arzt nutzt ein eigenes Kundenkonto mit eigener Lizenz. Das Startpasswort ist bei der ersten Anmeldung zu ändern.</li>
  <li>Eine Bearbeitung, Rückübersetzung (Dekompilierung) oder Umgehung der Lizenzprüfung ist nur in den Grenzen der §§ 69d, 69e UrhG zulässig.</li>
  <li>Bei Weitergabe oder missbräuchlicher Nutzung kann der Anbieter die Lizenz sperren oder das Kundenkonto deaktivieren. Der Zugang im Programm endet dann beim nächsten Abgleich.</li>
  <li>Alle Rechte an Programm, Regelwerk, Dokumentation und Marke verbleiben beim Anbieter bzw. dessen Lizenzgebern. Für das Sprachmodell und die Open-Source-Bestandteile gilt § 18 Abs. 2.</li>
</ol>
<h2>§ 8 Preis</h2>
<table>
  <tr><th>Lizenz</th><th>Leistung</th><th>Preis je Ärztin oder Arzt (Kundenkonto)</th></tr>
  <tr><td><strong>${maskiere(LIZENZ.name)}</strong></td><td>Alle Funktionen nach § 4 Abs. 2 einschließlich KI-Lotse, alle Updates</td><td>${monatspreis()} / Monat, abgerechnet monatlich im Voraus</td></tr>
</table>
<ol>
  <li>Alle Preise verstehen sich zuzüglich der gesetzlichen Umsatzsteuer. Maßgeblich ist der bei Vertragsschluss in der Kasse angezeigte Preis.</li>
  <li>Die Rechnung stellt Paddle als Wiederverkäufer aus.</li>
</ol>
<h2>§ 9 Zahlung, Erstattung, Rückbuchung</h2>
<ol>
  <li>Die Zahlung erfolgt über Paddle mit den dort angebotenen Zahlungsarten monatlich im Voraus.</li>
  <li>Wird eine Zahlung erstattet oder zurückgebucht, endet die Lizenz für den betroffenen Zeitraum. Der Anbieter ist berechtigt, die Lizenz zu sperren.</li>
  <li>Erstattungen richten sich nach ${offen('PLATZHALTER: Erstattungsregel, z. B. keine anteilige Erstattung bei Kündigung; Kulanz nach Paddle-Bedingungen')}.</li>
</ol>
<h2>§ 10 Laufzeit, Verlängerung, Kündigung</h2>
<ol>
  <li>Die Lizenz wird als Abonnement auf unbestimmte Zeit geschlossen. Ein Abrechnungszeitraum dauert einen Monat ab dem Kauf; das Abonnement verlängert sich jeweils um einen weiteren Monat, wenn es nicht gekündigt wird.</li>
  <li>Der Kunde kann jederzeit zum Ende des laufenden Abrechnungsmonats kündigen, über den Link in den E-Mails von Paddle oder in Textform an den Anbieter. Die Lizenz bleibt bis zum Ende des bezahlten Monats nutzbar; eine anteilige Erstattung erfolgt nicht. Der Anbieter kann mit einer Frist von ${offen('PLATZHALTER: z. B. einem Monat')} zum Ende eines Abrechnungsmonats kündigen.</li>
  <li>Das Recht zur außerordentlichen Kündigung aus wichtigem Grund bleibt unberührt. Ein wichtiger Grund liegt für den Anbieter insbesondere vor, wenn der Kunde seine Zugangsdaten an Dritte weitergibt oder mit der Zahlung in Verzug ist.</li>
  <li>Jede Verlängerung übernimmt das Programm über das Kundenkonto von selbst. Deaktiviert der Anbieter das Kundenkonto oder sperrt er die Lizenz, endet der Zugang im Programm beim nächsten Abgleich.</li>
  <li>Nach Ablauf des Gültigkeitsdatums bleibt das Programm noch ${KULANZTAGE} Tage nutzbar (Kulanzfrist). Danach sind Prüfung und Zifferneingabe gesperrt, bis die Lizenz verlängert ist. Die lokal gespeicherten Daten bleiben erhalten.</li>
  <li><strong>Frühere Tarife:</strong> Lizenzen, die vor der Umstellung auf eine Lizenz zu den früheren Tarifen Basis oder Pro mit jährlicher Laufzeit gekauft wurden, enthalten ab der Umstellung den vollen Funktionsumfang. Sie werden ab der Umstellung mit dem Preis nach § 8 berechnet; den Unterschied zum bisherigen Preis für den Rest des bezahlten Jahres rechnet Paddle anteilig ab. Mit dem Ende des bezahlten Jahres gehen sie in das monatliche Abonnement nach Abs. 1 und 2 über. ${offen('Prüfen: Zulässigkeit der Preisänderung während der Laufzeit – Zustimmung des Kunden oder Sonderkündigungsrecht erforderlich?')}</li>
</ol>
<h2>§ 11 Updates und Pflege des Regelwerks</h2>
<ol>
  <li>Während der Laufzeit erhält der Kunde die Updates des Programms und des Regelwerks. Das Programm sucht beim Start, zweimal täglich und auf Knopfdruck nach Updates und lädt sie nach Bestätigung bzw. automatisch.</li>
  <li>Der Anbieter bemüht sich, neue Fassungen des EBM und Änderungen der regionalen Regeln zeitnah einzupflegen. ${offen('PLATZHALTER: ggf. Zusage, z. B. „in der Regel vor Beginn des Quartals, für das die Änderung gilt, spätestens innerhalb von … Wochen nach Veröffentlichung“')}.</li>
  <li>Der Kunde ist gehalten, Updates zeitnah einzuspielen. Für Hinweise einer veralteten Programmfassung übernimmt der Anbieter keine Verantwortung.</li>
  <li>Der Anbieter kann Funktionen ändern, wenn das für die Anpassung an geänderte Abrechnungsbestimmungen, Sicherheit oder technische Entwicklung erforderlich ist und der Kernumfang (§ 4) erhalten bleibt. Das gilt auch für das Sprachmodell des KI-Lotsen; ein neues Sprachmodell lädt das Programm nur auf Knopfdruck der Praxis.</li>
</ol>
<h2>§ 12 Verfügbarkeit der Online-Dienste</h2>
<ol>
  <li>Die Prüfung der Probeabrechnung und der KI-Lotse arbeiten ohne Verbindung und sind von der Verfügbarkeit der Online-Dienste unabhängig. Ohne Verbindung gilt eine Lizenz bis zu ihrem Datum.</li>
  <li>Für die Online-Dienste schuldet der Anbieter eine Verfügbarkeit von ${offen('PLATZHALTER: keine Zusage / … % im Jahresmittel')}. Wartungsfenster, Störungen bei Dritten (insbesondere Hetzner, GitHub und Paddle) und höhere Gewalt bleiben außer Betracht.</li>
</ol>
<h2>§ 13 KI-Lotse</h2>
<ol>
  <li>Der KI-Lotse beantwortet in der Zifferneingabe Fragen zur Abrechnung des gewählten Patienten und Tages und erklärt die Vorschläge der Regelprüfung. Dazu erhält das Sprachmodell die Ergebnisse der Regelprüfung, Auszüge aus dem EBM und die Angaben der Zifferneingabe ohne Namen und Nummern des Patienten.</li>
  <li>Das Sprachmodell läuft ausschließlich auf dem Rechner der Praxis. Fragen, Antworten und die Angaben aus der Zifferneingabe verlassen den Rechner dabei nicht; der Anbieter erhält davon keine Kenntnis. Das Gespräch wird nicht gespeichert und endet spätestens mit dem Schließen des Programms.</li>
  <li>Das Sprachmodell stammt von einem Dritten (derzeit „Gemma 4 E2B“ von Google, freigegeben unter der Apache-Lizenz 2.0). Der Anbieter hat es nicht selbst trainiert. Die Praxis lädt es einmalig auf Knopfdruck vom Server des Anbieters in der EU und kann es im Programm jederzeit wieder entfernen. Das Programm prüft die geladene Datei anhand einer Prüfsumme.</li>
  <li>Antworten eines Sprachmodells können falsch, unvollständig oder veraltet sein. Das Programm zeigt die Ergebnisse der Regelprüfung getrennt von der Antwort an; maßgeblich ist allein der Wortlaut des EBM und der regionalen Bestimmungen. Die Antworten sind Vorschläge; eine automatisierte Entscheidung findet nicht statt. Eine vorgeschlagene Ziffer übernimmt das Programm nur auf Knopfdruck der Praxis.</li>
  <li>Wie schnell der KI-Lotse antwortet, hängt vom Rechner der Praxis ab. Eine Antwortzeit schuldet der Anbieter nicht; die Zahl der Fragen ist nicht begrenzt.</li>
</ol>
<h2>§ 14 Pflichten des Kunden</h2>
<ol>
  <li>Der Kunde stellt die Systemvoraussetzungen bereit und schützt die Rechner, auf denen das Programm läuft, nach dem Stand der Technik (Benutzerkonten, Bildschirmsperre, Festplattenverschlüsselung, Virenschutz). Das Programm verschlüsselt gespeicherte Probeabrechnungen, Erledigt-Haken und die Zifferneingabe mit einem Schlüssel des Kundenkontos; das ersetzt den Schutz des Rechners nicht, weil Einstellungen und Angaben zum Kundenkonto unverschlüsselt im Datenordner liegen und die Daten bei geöffnetem Programm lesbar sind. Der Kunde hält sein Passwort geheim und gibt es nicht an Dritte weiter.</li>
  <li>Der Kunde sichert seine Daten regelmäßig. Das Programm ersetzt keine Datensicherung des Praxisverwaltungssystems. Unter Windows entfernt die Deinstallation des Programms dessen Datenordner mit allen dort gespeicherten Daten aller Kundenkonten des Rechners.</li>
  <li>Der Kunde prüft jeden Hinweis und jede Antwort des KI-Lotsen anhand seiner Dokumentation, bevor er die Abrechnung ändert (§ 5).</li>
  <li>Bei Meldungen über die Meldefunktion übermittelt der Kunde keine Angaben, die Patienten identifizierbar machen. Er prüft das Bildschirmfoto im Vorschaufenster vor dem Senden und schwärzt erforderlichenfalls weitere Bereiche.</li>
  <li>Der Kunde meldet erkannte Fehler möglichst nachvollziehbar (Meldefunktion oder E-Mail).</li>
</ol>
<h2>§ 15 Mängelrechte</h2>
<ol>
  <li>Der Anbieter hält das Programm während der Laufzeit in einem zum vertragsgemäßen Gebrauch geeigneten Zustand. Ein Mangel liegt nicht vor, wenn das Regelwerk eine Abrechnungsbestimmung nicht oder nicht vollständig abbildet, sofern das Programm insoweit nicht ausdrücklich eine Prüfung zusagt, oder wenn eine Antwort des KI-Lotsen im Einzelfall unzutreffend ist (§ 13 Abs. 4). ${offen('Formulierung prüfen – AGB-rechtliche Zulässigkeit')}</li>
  <li>Mängel beseitigt der Anbieter nach seiner Wahl durch Update, Umgehungslösung oder Hinweis in angemessener Frist.</li>
  <li>Die verschuldensunabhängige Haftung des Anbieters für bereits bei Vertragsschluss vorhandene Mängel (§ 536a Abs. 1 Alt. 1 BGB) ist ausgeschlossen.</li>
  <li>Das Recht zur Minderung kann ${offen('PLATZHALTER: nur durch Rückforderung / nur bei Unstreitigkeit')} geltend gemacht werden.</li>
  <li>${offen('PLATZHALTER: Verjährung')}</li>
</ol>
<h2>§ 16 Haftung</h2>
<ol>
  <li>Der Anbieter haftet unbeschränkt bei Vorsatz und grober Fahrlässigkeit, bei Verletzung von Leben, Körper oder Gesundheit, nach dem Produkthaftungsgesetz und im Umfang einer übernommenen Garantie.</li>
  <li>Bei leicht fahrlässiger Verletzung einer wesentlichen Vertragspflicht (Pflicht, deren Erfüllung die ordnungsgemäße Durchführung des Vertrags überhaupt erst ermöglicht und auf deren Einhaltung der Kunde regelmäßig vertrauen darf) ist die Haftung auf den vertragstypischen, vorhersehbaren Schaden begrenzt, höchstens jedoch auf ${offen('PLATZHALTER: Betrag, z. B. die Summe der in den zwölf Monaten vor dem Schadensereignis gezahlten Entgelte')}.</li>
  <li>Im Übrigen ist die Haftung für leichte Fahrlässigkeit ausgeschlossen.</li>
  <li>Für Honorarverluste, Honorarkürzungen, Rückforderungen und Regresse der Kassenärztlichen Vereinigung oder der Krankenkassen haftet der Anbieter nur nach Abs. 1 und 2, und nur insoweit, als die Praxis ihrer Pflicht aus § 5 Abs. 2 und § 14 Abs. 3 nachgekommen ist. ${offen('Formulierung prüfen – AGB-rechtliche Zulässigkeit')}</li>
  <li>Für Datenverlust haftet der Anbieter nur in Höhe des Aufwands, der bei regelmäßiger Datensicherung durch den Kunden zur Wiederherstellung erforderlich gewesen wäre.</li>
  <li>Die Haftungsbeschränkungen gelten auch zugunsten der Mitarbeiter und Erfüllungsgehilfen des Anbieters.</li>
</ol>
<h2>§ 17 Datenschutz und Schweigepflicht</h2>
<ol>
  <li>Abrechnungsdaten aus der Probeabrechnung und alles, was der KI-Lotse verarbeitet, werden ausschließlich auf dem Rechner der Praxis verarbeitet und nicht an den Anbieter übertragen. Der Anbieter erhält davon keine Kenntnis.</li>
  <li>Soweit dem Anbieter bei der Meldefunktion trotz der Schutzmaßnahmen (§ 14 Abs. 4) personenbezogene Daten von Patienten zur Kenntnis gelangen, verarbeitet er sie ausschließlich nach Weisung des Kunden auf Grundlage des Vertrags zur Auftragsverarbeitung (Anlage zu diesen AGB) und ist zur Verschwiegenheit nach § 203 Abs. 4 StGB verpflichtet; er verpflichtet seine Mitwirkenden entsprechend.</li>
  <li>Einzelheiten zur Verarbeitung personenbezogener Daten der Kunden (Kauf, Lizenz, Kundenkonto, Kontakt, Testanmeldung) enthält die Datenschutzerklärung.</li>
</ol>
<h2>§ 18 Rechte Dritter</h2>
<ol>
  <li>Der Anbieter steht dafür ein, dass das Programm frei von Rechten Dritter ist, die einer vertragsgemäßen Nutzung entgegenstehen. Macht ein Dritter solche Rechte geltend, informiert der Kunde den Anbieter unverzüglich und überlässt ihm die Abwehr.</li>
  <li>Das Programm enthält Open-Source-Komponenten (u. a. Electron, Chromium, Node.js, llama.cpp und node-llama-cpp); das Sprachmodell des KI-Lotsen steht unter der Apache-Lizenz 2.0. Für diese Bestandteile gelten deren Lizenzbedingungen, die im Programm bzw. unter ${offen('PLATZHALTER: Fundstelle der Lizenzhinweise')} abrufbar sind.</li>
</ol>
<h2>§ 19 Änderungen dieser AGB</h2>
<ol>
  <li>Der Anbieter kann diese AGB mit Wirkung für die Zukunft ändern, soweit dies aus triftigem Grund (Änderung der Rechtslage, der Abrechnungsbestimmungen, des Sprachmodells oder der Zahlungsabwicklung) erforderlich ist und den Kunden nicht unangemessen benachteiligt.</li>
  <li>Änderungen werden dem Kunden mindestens ${offen('PLATZHALTER: sechs Wochen')} vor Inkrafttreten in Textform mitgeteilt. Widerspricht der Kunde nicht bis zum Inkrafttreten, gelten sie als angenommen; auf diese Folge wird in der Mitteilung hingewiesen. Im Fall des Widerspruchs kann jede Partei zum Zeitpunkt des Inkrafttretens kündigen.</li>
  <li>Preisänderungen teilt der Anbieter mindestens ${offen('PLATZHALTER: sechs Wochen')} vor ihrem Wirksamwerden in Textform mit. Der Kunde kann bis dahin zum Zeitpunkt des Wirksamwerdens kündigen.</li>
</ol>
<h2>§ 20 Schlussbestimmungen</h2>
<ol>
  <li>Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des UN-Kaufrechts (CISG).</li>
  <li>Ausschließlicher Gerichtsstand für alle Streitigkeiten aus diesem Vertrag ist, soweit der Kunde Kaufmann, juristische Person des öffentlichen Rechts oder öffentlich-rechtliches Sondervermögen ist, ${offen('PLATZHALTER: Ort')}.</li>
  <li>Erklärungen nach diesen AGB bedürfen der Textform (z. B. E-Mail), sofern nichts anderes bestimmt ist.</li>
  <li>Sollte eine Bestimmung unwirksam sein, bleibt die Wirksamkeit der übrigen Bestimmungen unberührt; es gelten die gesetzlichen Vorschriften.</li>
</ol>`)
}

// ── Datenschutzerklärung ────────────────────────────────────────────────────

export function datenschutzVorlage(a: Anbieterangaben): string {
  return saeubere(`<h2>1. Auf einen Blick</h2>
<ul>
  <li><strong>Abrechnungsdaten verlassen Ihren Rechner nicht</strong> – nie. ${PRODUKTNAME} prüft die Probeabrechnung auf dem Rechner der Praxis; wir erhalten keine Patientendaten.</li>
  <li><strong>KI-Lotse:</strong> Der KI-Assistent in der Zifferneingabe läuft mit einem Sprachmodell auf Ihrem Rechner. Fragen, Antworten und Angaben zum Patienten gehen weder an uns noch an einen KI-Anbieter. Nur das Sprachmodell selbst laden Sie einmalig auf Knopfdruck von unserem Server (Abschnitt 5).</li>
  <li><strong>Kundenkonto:</strong> Beim Öffnen des Programms melden Sie sich mit E-Mail-Adresse und Passwort an; das Programm gleicht außerdem alle sechs Stunden die Lizenz ab. Dabei gehen nur Zugangsdaten, KV-Bezirk und eine Gerätebezeichnung an uns; unser Server antwortet mit Lizenz sowie Name, LANR und Versorgungsauftrag der Ärztin oder des Arztes des Kontos (Abschnitt 6).</li>
  <li><strong>Updates:</strong> Das Programm fragt nach Updates – ohne Kennung, ohne Lizenz, ohne Daten aus dem Programm (Abschnitt 4).</li>
  <li><strong>Kauf und Zahlung</strong> wickelt Paddle als Wiederverkäufer ab. Wir erhalten von Paddle nur, was wir für die Lizenz brauchen. Zahlungsdaten wie Kartennummern sehen wir nie.</li>
  <li><strong>Testversion:</strong> Zum Herunterladen tragen Sie Praxis, Ihren Namen, Ihre LANR, E-Mail-Adresse und KV-Bezirk ein. Ohne Kauf löschen wir die Angaben nach ${TEST_AUFBEWAHRUNG_TAGE} Tagen.</li>
  <li><strong>Fehler melden:</strong> Nur wenn Sie im Programm über den Käfer etwas absenden, erhalten wir Ihre Beschreibung und – wenn Sie es nicht abwählen – ein Bild des Programmfensters, auf dem Namen, Patientennummern und Geburtsdaten abgedeckt sind.</li>
  <li><strong>Alles in der EU:</strong> Website, Server, Datenbank, E-Mail-Versand und das Sprachmodell zum Herunterladen betreiben wir selbst auf einem Server der Hetzner Online GmbH in Helsinki (Finnland).</li>
  <li>Die Website setzt keine Cookies und misst keine Reichweite. Erst wenn Sie auf „kaufen“ klicken, wird die Kasse von Paddle geladen.</li>
</ul>
<h2>2. Verantwortlicher</h2>
<p>${anbieterzeile(a)}<br>
E-Mail: ${mail(a)}<br>
Datenschutzbeauftragter: ${offen('PLATZHALTER: nur falls benannt')}</p>
<h2>3. Das Programm: Verarbeitung auf Ihrem Rechner</h2>
<p>${PRODUKTNAME} liest und prüft Probeabrechnungen ausschließlich auf dem Rechner, auf dem es installiert ist. Das Fenster, das die Datei liest, hat technisch keine Verbindung nach außen. Patientendaten aus der Probeabrechnung – Namen, Geburtsdaten, Versichertendaten, Diagnosen, Leistungen – werden weder an uns noch an Dritte übertragen; wir erhalten sie nicht und verarbeiten sie nicht.</p>
<p>Auf Ihrem Rechner speichert das Programm in seinem Datenordner:</p>
<ul>
  <li>auf Wunsch die geladenen Probeabrechnungen und CON-Pakete mit ihren Versionen (abschaltbar),</li>
  <li>Name, lebenslange Arztnummer (LANR) und Versorgungsauftrag der Ärztin oder des Arztes des Kundenkontos (vom Server des Anbieters),</li>
  <li>die Erledigt-Haken, die Einträge der Zifferneingabe und Ihre Einstellungen,</li>
  <li>zur Verschlüsselung: den Datenschlüssel des Kundenkontos, nur in verpackter Form (siehe unten),</li>
  <li>das Sprachmodell des KI-Lotsen, sobald Sie es geladen haben (eine Modelldatei ohne personenbezogene Daten),</li>
  <li>den Lizenzschlüssel, den das Programm über Ihr Kundenkonto erhält, und das Datum des ersten Starts,</li>
  <li>zum Kundenkonto: Ihre E-Mail-Adresse, einen zufälligen Ausweis dieses Rechners, den Zeitpunkt des letzten Abgleichs und einen nicht umkehrbaren Hash Ihres Passworts (scrypt), damit sich das Programm auch ohne Internet öffnen lässt – nicht das Passwort selbst.</li>
</ul>
<p><strong>Verschlüsselung:</strong> Probeabrechnungen und CON-Pakete, die Erledigt-Haken und die Zifferneingabe liegen auf beiden Systemen (Windows und macOS) verschlüsselt im Datenordner (AES-256-GCM). Jedes Kundenkonto hat dafür einen eigenen, zufälligen Schlüssel, der auf Ihrem Rechner entsteht und ihn nicht verlässt. Er ist dort nur verpackt abgelegt und lässt sich mit Ihrem Passwort öffnen oder – nach „Passwort vergessen“ – mit einem Wiederherstellungswert, den unser Server Ihrem Programm erst nach geprüfter Anmeldung schickt (Abschnitt 6). Bei jedem Öffnen des Programms sind die Daten verschlossen, bis das Passwort eingegeben ist; ein anderes Kundenkonto am selben Rechner kann sie nicht lesen. Nicht verschlüsselt sind Ihre Einstellungen, der Lizenzschlüssel, die Angaben zum Kundenkonto und das Sprachmodell; sie enthalten keine Patientendaten. Unter Windows entfernt die Deinstallation des Programms den Datenordner; unter macOS löschen Sie die Daten vorher im Programm.</p>
<p>Diese Daten verarbeitet die Praxis selbst und in eigener Verantwortung; wir haben darauf keinen Zugriff. Sie lassen sich im Programm jederzeit löschen. Auch die Lizenz wird auf Ihrem Rechner geprüft; Verbindungen dafür gibt es nur für die Anmeldung und den Abgleich (Abschnitt 6).</p>
<h2>4. Update-Anfrage</h2>
<p>Beim Start, zweimal täglich und auf Knopfdruck fragt das Programm unseren Server nach der aktuellen Fassung von Programm und Regelwerk und lädt sie gegebenenfalls. Die Anfrage enthält keine Kennung, keine Lizenz und keine Daten aus dem Programm. Technisch fallen dabei die IP-Adresse, der Zeitpunkt und die aufgerufene Adresse an; ein Zugriffsprotokoll legen wir darüber nicht an. Die Installationsdatei selbst liefert GitHub aus (Abschnitt 9). Jede geladene Datei wird vor der Installation anhand ihrer Signatur bzw. Prüfsumme kontrolliert.</p>
<p><strong>Zweck:</strong> das Programm und das Regelwerk aktuell und sicher zu halten, insbesondere neue Fassungen des EBM auszuliefern. <strong>Rechtsgrundlage:</strong> Art. 6 Abs. 1 lit. b DSGVO (Updates sind Teil der Lizenz) und lit. f DSGVO (berechtigtes Interesse an einer sicheren, aktuellen Software, auch im Testzeitraum).</p>
<h2>5. KI-Lotse und Download des Sprachmodells</h2>
<p><strong>Verarbeitung nur auf Ihrem Rechner:</strong> Der KI-Lotse in der Zifferneingabe beantwortet Fragen zur Abrechnung und erklärt Vorschläge der Regelprüfung. Dafür gibt das Programm dem Sprachmodell Ihre Frage und Angaben zum gewählten Behandlungstag: Ziffern, Diagnosen (ICD-Kodes), Alter und Geschlecht des Patienten, die Ergebnisse der Regelprüfung, Prüfzeiten und Auszüge aus dem EBM – ohne Namen, Geburtsdatum und Nummern des Patienten. Das Sprachmodell läuft vollständig auf Ihrem Rechner. Weder Fragen noch Antworten noch diese Angaben werden an uns oder an Dritte übertragen; das Gespräch wird nicht gespeichert und endet spätestens mit dem Schließen des Programms. Wir sind für diese Verarbeitung nicht verantwortlich; sie liegt allein bei der Praxis.</p>
<p><strong>Download des Sprachmodells:</strong> Bevor Sie den KI-Lotsen das erste Mal nutzen, lädt das Programm auf Ihren Knopfdruck einmalig die Modelldatei (derzeit „Gemma 4 E2B“ von Google, rund 3,1 GB) von unserem Server bei Hetzner in Helsinki (Abschnitt 10). Dabei fallen technisch Ihre IP-Adresse, der Zeitpunkt, die angefragte Datei und die übliche Gerätekennung der Verbindung (User-Agent) an; wir nutzen sie nur, um die Datei auszuliefern, und legen darüber kein Zugriffsprotokoll an. Das Programm schickt dabei keine Lizenz, keine Kennung und keine Daten aus dem Programm mit, und es setzt für diese Verbindung keine Cookies. Ohne Ihren Klick findet die Verbindung nicht statt; einen abgebrochenen Download setzt das Programm später fort. Eine Übermittlung in Drittländer findet dabei nicht statt.</p>
<p><strong>Rechtsgrundlage:</strong> Art. 6 Abs. 1 lit. b DSGVO – der KI-Lotse ist Bestandteil der Lizenz und des Tests. Seine Nutzung ist freiwillig; die Prüfung der Abrechnung arbeitet vollständig ohne ihn. Das Sprachmodell lässt sich im Programm jederzeit wieder entfernen. <strong>Keine automatisierte Entscheidung:</strong> Die Antworten sind Vorschläge; eine Ziffer übernimmt das Programm nur auf Ihren Knopfdruck. Eine Entscheidung im Sinne von Art. 22 DSGVO findet nicht statt.</p>
<h2>6. Kauf, Zahlung, Lizenz und Kundenkonto</h2>
<p><strong>Paddle als Wiederverkäufer:</strong> Lizenzen verkauft ${PADDLE} („Paddle“), als Wiederverkäufer (Merchant of Record). Paddle nimmt Ihre Bestellung entgegen, wickelt die Zahlung ab, stellt die Rechnung aus und führt die Umsatzsteuer ab. Dafür verarbeitet Paddle Ihre Angaben in der Kasse – Name, E-Mail-Adresse, Land und Postleitzahl, gegebenenfalls Firmenname, Anschrift und USt-IdNr., Zahlungsdaten – in eigener Verantwortung nach seiner Datenschutzerklärung (paddle.com/legal/privacy). Für das Vereinigte Königreich besteht ein Angemessenheitsbeschluss der EU-Kommission. Zahlungsdaten wie Kartennummern oder Kontodaten erhalten wir nicht.</p>
<p><strong>Die Kasse auf unserer Website:</strong> Die Kasse von Paddle (das Skript Paddle.js von cdn.paddle.com) wird erst geladen, wenn Sie auf „kaufen“ klicken. Ab dann verarbeitet Paddle Verbindungs- und Gerätedaten, die für eine sichere Zahlung und zur Betrugsabwehr nötig sind, und kann dafür Cookies oder ähnliche Techniken einsetzen. Weil das für den von Ihnen ausdrücklich gewünschten Kauf unbedingt erforderlich ist, ist dafür keine Einwilligung nötig (§ 25 Abs. 2 Nr. 2 TDDDG). Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO.</p>
<p><strong>Was wir von Paddle erhalten:</strong> Nach einer Zahlung meldet Paddle unserem Server die Transaktion. Daraus und aus Ihrem Kundenkonto bei Paddle lesen wir Name der Praxis bzw. Ihren Namen, E-Mail-Adresse, Laufzeit, KV-Bezirk, Beträge (netto, Steuer, Gebühr) und den Stand Ihres Abos (etwa eine Kündigung) und richten damit die Lizenz ein. Die Bestätigungsseite nach dem Kauf fragt dazu mit der Transaktionsnummer bei unserem Server nach. Haben Sie noch kein Kundenkonto, legen wir eines an und schicken Ihnen die Zugangsdaten per E-Mail; sonst eine Bestätigung des Kaufs, ebenso bei jeder Verlängerung. Diese Angaben und den ausgestellten Lizenzschlüssel speichern wir in unserer Kundenverwaltung, um Lizenzen, Verlängerungen und Rechnungsfragen nachvollziehen zu können.</p>
<p><strong>Versand der E-Mails:</strong> E-Mails mit Zugangsdaten, Kaufbestätigung oder einem Code für ein neues Passwort versenden wir über unseren eigenen Server bei der ${HETZNER}; übermittelt werden E-Mail-Adresse, Name der Praxis und der Inhalt der E-Mail (z. B. Startpasswort, Lizenznummer, Laufzeit). ${offen('PLATZHALTER: Mailserver bestätigen – eigener Versand vom Server oder Postfach/Relay bei Hetzner bzw. einem anderen Anbieter')}. Eine Übermittlung in Drittländer findet dabei nicht statt.</p>
<p><strong>Kundenkonto für die Anmeldung im Programm:</strong> Für die Nutzung des Programms richten wir Ihrer Praxis ein Kundenkonto ein – beim Laden der Testversion, beim Kauf oder von Hand (E-Mail-Adresse und Startpasswort, das Sie bei der ersten Anmeldung ändern). Jedes Kundenkonto gehört genau einer Ärztin oder einem Arzt; dazu speichern wir deren Namen, lebenslange Arztnummer (LANR) und Versorgungsauftrag (aus der Testanmeldung, von Ihnen in den Einstellungen des Programms oder von uns eingetragen) und schicken sie bei jeder Anmeldung und jedem Abgleich an das Programm, das damit die Auswertungen je Arzt rechnet. Tragen Sie diese Angaben in den Einstellungen des Programms ein oder ändern Sie sie, sendet das Programm sie zusammen mit dem Zufallswert des Rechners an unseren Server. Wir speichern außerdem die E-Mail-Adresse, das Passwort nur als nicht umkehrbaren Hash (scrypt), den Zeitpunkt der letzten Anmeldung und je angemeldetem Rechner einen Zufallswert (nur als SHA-256-Hash) mit einer kurzen Gerätebezeichnung (Betriebssystem und Programmversion) und dem Zeitpunkt der letzten Prüfung. Bei der Anmeldung und bei jedem Öffnen sendet das Programm E-Mail-Adresse bzw. Zufallswert, Passwort und den eingestellten KV-Bezirk, beim Abgleich im Hintergrund (alle sechs Stunden) nur den Zufallswert und den KV-Bezirk. Unser Server antwortet mit dem aktuellen Lizenzschlüssel oder damit, dass der Zugang beendet ist. Fehlversuche bei der Anmeldung zählen wir je E-Mail- und IP-Adresse für 15 Minuten im Arbeitsspeicher, um Passwörter vor Ausprobieren zu schützen. Für „Passwort vergessen“ schicken wir einen Code (30 Minuten gültig) per E-Mail an die hinterlegte Adresse. Zu jedem Kundenkonto speichern wir außerdem einen zufälligen Wiederherstellungswert und schicken ihn nach jeder geprüften Anmeldung an das Programm; mit ihm bleiben die verschlüsselten Daten auf Ihrem Rechner (Abschnitt 3) auch nach einem neuen Passwort lesbar. Der Wert allein öffnet nichts: Die verschlüsselten Daten und ihr Schlüssel liegen nur auf Ihrem Rechner, wir haben darauf keinen Zugriff. Patientendaten oder Inhalte aus dem Programm werden nicht übertragen. Ohne Kundenkonto lässt sich das Programm nicht nutzen. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung der Lizenz) und lit. f DSGVO (Schutz des Kontos vor Missbrauch). Speicherdauer: solange das Kundenkonto besteht; Abmelden im Programm löscht den Ausweis des Rechners. Frist nach Vertragsende: ${offen('PLATZHALTER: Löschfrist Kundenkonto')}.</p>
<p><strong>Sperren:</strong> Wird eine Lizenz erstattet, zurückgebucht oder unberechtigt weitergegeben, sperren wir sie bzw. deaktivieren das Kundenkonto. Das Programm erfährt das beim nächsten Abgleich und beendet den Zugang.</p>
<p><strong>Rechtsgrundlage:</strong> Art. 6 Abs. 1 lit. b DSGVO (Vertrag), lit. c DSGVO (handels- und steuerrechtliche Aufbewahrungspflichten) und lit. f DSGVO (Schutz vor Weitergabe von Lizenzen). <strong>Speicherdauer:</strong> für die Dauer des Abos; danach, soweit gesetzlich vorgeschrieben, bis zum Ende der Aufbewahrungsfristen nach § 147 AO und § 257 HGB (bis zu zehn bzw. acht Jahre je nach Unterlage), sonst Löschung nach ${offen('PLATZHALTER: z. B. 12 Monaten nach Vertragsende')}.</p>
<h2>7. Fehler melden und Wünsche äußern im Programm</h2>
<p>Über den Käfer unten rechts im Programm können Sie uns einen Fehler oder Wunsch schicken. Eine Verbindung entsteht nur, wenn Sie „Senden“ wählen. Übertragen werden: die Art (Fehler oder Wunsch), Ihre Beschreibung, auf Wunsch Ihre E-Mail-Adresse für Rückfragen, technische Angaben (Programmversion, Betriebssystem, geöffneter Reiter, Lizenzstand, EBM-Fassung, Fenstergröße), der Lizenzschlüssel als Absender (er enthält Lizenznummer und Namen der Praxis) und – wenn Sie es nicht abwählen – ein Bildschirmfoto des Programmfensters.</p>
<p>Vor der Aufnahme deckt das Programm Patientennamen, Patientennummern und Geburtsdaten ab. <strong>Andere Inhalte des Fensters, etwa Diagnosen, Ziffern, Datumsangaben, Arztnamen oder ein Gespräch mit dem KI-Lotsen, werden nicht automatisch abgedeckt.</strong> Im Meldefenster sehen Sie das Bild, bevor es gesendet wird, und können weitere Stellen schwärzen oder ohne Bild senden. Bitte achten Sie darauf, dass Bild und Text keine Angaben enthalten, die einen Patienten erkennbar machen. Erreicht uns dennoch ein Bild mit Patientendaten, verarbeiten wir es ausschließlich zur Fehlerbehebung nach dem Vertrag zur Auftragsverarbeitung, unterliegen der Schweigepflicht nach § 203 StGB und löschen es unverzüglich.</p>
<p>Wir speichern die Meldung in unserer Kundenverwaltung, um den Fehler zu beheben und Ihnen zu antworten. Bilder löschen wir ${BILD_AUFBEWAHRUNG_TAGE} Tage, nachdem die Meldung erledigt ist. Text und technische Angaben bewahren wir ${offen('PLATZHALTER: Frist, z. B. bis zu drei Jahre nach Erledigung')} auf. <strong>Rechtsgrundlage:</strong> Art. 6 Abs. 1 lit. b DSGVO (Fehlerbehebung als Teil der Lizenz) und lit. f DSGVO (berechtigtes Interesse an einem fehlerfreien Programm, auch im Testzeitraum). Die Meldung ist freiwillig.</p>
<h2>8. Kontakt per E-Mail</h2>
<p>Schreiben Sie uns, verarbeiten wir Ihre E-Mail-Adresse, Ihren Namen und den Inhalt der Nachricht, um die Anfrage zu beantworten. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO, soweit es um einen Vertrag geht, sonst lit. f DSGVO. Wir löschen die Nachrichten, wenn sie erledigt sind und keine Aufbewahrungspflicht besteht. Bitte senden Sie uns keine Patientendaten oder Probeabrechnungen per E-Mail. Postfach: ${offen('PLATZHALTER: Anbieter des Postfachs, Sitz/Serverstandort')}.</p>
<h2>9. Diese Website, Testanmeldung und Downloads</h2>
<p><strong>Aufruf der Website:</strong> Beim Aufruf verarbeitet unser Server technisch notwendige Verbindungsdaten (IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browserkennung), um die Seite auszuliefern. Ein Zugriffsprotokoll mit IP-Adressen legen wir nicht an. Zum Schutz vor Missbrauch zählen wir Anfragen je IP-Adresse kurzzeitig im Arbeitsspeicher (Testanmeldung, Anmeldung im Programm, Abruf nach dem Kauf, Meldungen); die Zähler werden nicht dauerhaft gespeichert. Fehlermeldungen des Servers enthalten keine IP-Adressen und werden nach Größe überschrieben. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO.</p>
<p>Die Website setzt keine Cookies, speichert nichts in Ihrem Browser, bindet beim Aufruf keine Schriften oder Skripte Dritter ein und verwendet keine Reichweitenmessung. Eine Einwilligung nach § 25 TDDDG ist daher nicht erforderlich. Einzige Ausnahme ist die Kasse von Paddle, die erst auf Ihren Klick geladen wird (Abschnitt 6).</p>
<p><strong>Anmeldung zur Testversion:</strong> Bevor Sie die Testversion laden, tragen Sie den Namen der Praxis, Ihren Namen und Ihre lebenslange Arztnummer (LANR), Ihre E-Mail-Adresse und den KV-Bezirk ein. Wir speichern diese Angaben mit Zeitpunkt und gewählter Plattform (Windows oder Mac) in unserer Kundenverwaltung und richten damit ein Testkonto mit einer ${TESTTAGE}-tägigen Testlizenz ein (Zugangsdaten auf der nächsten Seite und per E-Mail), um den Test Ihrer Praxis zuzuordnen, Ihre Fragen zu beantworten und Sie bei einem späteren Kauf wiederzuerkennen. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Anbahnung eines Vertrags) und lit. f DSGVO (berechtigtes Interesse, unser Angebot an interessierte Praxen zu richten). Per E-Mail sprechen wir Sie während des Tests und kurz vor seinem Ende nur an, wenn Sie das Kästchen dafür angekreuzt haben (Art. 6 Abs. 1 lit. a DSGVO); die Einwilligung können Sie jederzeit per E-Mail widerrufen. Kaufen Sie keine Lizenz, löschen wir die Angaben ${TEST_AUFBEWAHRUNG_TAGE} Tage nach dem Download. Ohne die Angaben ist der Download über die Website nicht möglich.</p>
<p><strong>Downloads:</strong> Wir zählen Downloads nur nach Tag, Plattform und Art (Erstinstallation oder Update); die IP-Adresse speichern wir dabei nicht. Die Installationsdateien und Updates liefert ${GITHUB}, aus; GitHub erhält dabei Ihre IP-Adresse und die üblichen Verbindungsdaten. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (zuverlässige Auslieferung signierter Software). Grundlage der Übermittlung: ${offen('PLATZHALTER: Angemessenheitsbeschluss EU-US Data Privacy Framework, sofern GitHub zertifiziert ist – sonst Standardvertragsklauseln')}.</p>
<p><strong>Verwaltungsbereich:</strong> Fehlgeschlagene Anmeldungen am Verwaltungsbereich der Website protokollieren wir mit IP-Adresse und Browserkennung, um Angriffe zu erkennen. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO. Löschfrist: ${offen('PLATZHALTER: z. B. 90 Tage')}.</p>
<h2>10. Hosting und Datensicherung</h2>
<p>Website, Server, Kundenverwaltung (Datenbank) und die Modelldatei des KI-Lotsen betreiben wir selbst auf einem gemieteten Server der ${HETZNER}, in deren Rechenzentrum in Helsinki (Finnland), also in der Europäischen Union. Hetzner stellt Server, Netz und Rechenzentrum und ist dafür unser Auftragsverarbeiter (Art. 28 DSGVO). Die Datenbank sichern wir täglich auf demselben Server und bewahren die Sicherungen 14 Tage auf. ${offen('Falls eingerichtet: zusätzlich in einer Hetzner Storage Box, Standort …')} Eine Übermittlung in Drittländer findet dabei nicht statt.</p>
<h2>11. Empfänger und Auftragsverarbeiter</h2>
<ul>
  <li><strong>Hosting von Website, Server, Datenbank, E-Mail-Versand und Sprachmodell:</strong> Hetzner Online GmbH, Deutschland, Rechenzentrum Helsinki (Finnland), als Auftragsverarbeiter (Abschnitt 10).</li>
  <li><strong>Kauf und Zahlung:</strong> Paddle.com Market Limited, Vereinigtes Königreich – als Wiederverkäufer eigenverantwortlich (Abschnitt 6).</li>
  <li><strong>Auslieferung der Installationsdateien und Updates:</strong> GitHub, Inc., USA (Abschnitt 9).</li>
  <li><strong>Postfach für Anfragen:</strong> ${offen('PLATZHALTER')}</li>
  <li><strong>Steuerberatung und Buchhaltung</strong> erhalten Vertrags- und Rechnungsdaten, soweit für die Buchführung erforderlich: ${offen('PLATZHALTER')}</li>
</ul>
<p>Einen KI-Anbieter setzen wir nicht ein. Eine Übermittlung an weitere Dritte findet nicht statt, es sei denn, wir sind gesetzlich dazu verpflichtet.</p>
<h2>12. Für Praxen: Berufsgeheimnis und Auftragsverarbeitung</h2>
<p>Weil Probeabrechnungen und alles, was der KI-Lotse verarbeitet, den Rechner nicht verlassen, offenbart die Praxis uns durch die Nutzung von ${PRODUKTNAME} keine Patientengeheimnisse. Für die einzige Funktion, bei der Inhalte aus der Praxis an uns gehen – die Fehlermeldung mit Bildschirmfoto –, gilt vorsorglich unser Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO, der uns und unseren Unterauftragsverarbeiter (Hetzner) zur Verschwiegenheit nach § 203 StGB verpflichtet. Er ist Bestandteil der AGB und kann unter ${offen('PLATZHALTER: Adresse')} abgerufen werden.</p>
<h2>13. Ihre Rechte</h2>
<p>Sie haben gegenüber uns das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und – bei Verarbeitungen auf Grundlage von Art. 6 Abs. 1 lit. f – das <strong>Recht auf Widerspruch</strong> aus Gründen, die sich aus Ihrer besonderen Situation ergeben (Art. 21). Eine erteilte Einwilligung können Sie jederzeit mit Wirkung für die Zukunft widerrufen (Art. 7 Abs. 3). Eine formlose Nachricht an ${mail(a)} genügt. Daten, die das Programm nur auf Ihrem Rechner speichert, liegen uns nicht vor; Sie können sie dort selbst einsehen und löschen.</p>
<p>Sie haben außerdem das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu beschweren (Art. 77 DSGVO). Für uns zuständig ist: ${offen('PLATZHALTER: Landesdatenschutzbehörde am Sitz des Anbieters')}.</p>
<h2>14. Pflicht zur Bereitstellung</h2>
<p>Für den Test über die Website brauchen wir Praxis, Namen und LANR der Ärztin oder des Arztes, E-Mail-Adresse und KV-Bezirk (für das Testkonto). Für eine Lizenz sind die Angaben in der Kasse von Paddle erforderlich; ohne sie kann kein Kauf zustande kommen und keine Lizenz eingerichtet werden. Meldungen und der KI-Lotse sind freiwillig.</p>
<h2>15. Änderungen</h2>
<p>Wir passen diese Erklärung an, wenn sich Programm, Dienste oder Rechtslage ändern. Es gilt die jeweils hier veröffentlichte Fassung. Stand: ${VORLAGE_STAND}.</p>`)
}

// ── Impressum ───────────────────────────────────────────────────────────────

/**
 * Impressum nach § 5 DDG und § 18 Abs. 2 MStV. Was in der Einrichtung des
 * Dienstes steht (ANBIETER_NAME, ANBIETER_ANSCHRIFT, …), wird eingesetzt,
 * der Rest bleibt gelb markiert.
 */
export function impressumVorlage(a: Anbieterangaben): string {
  const name = a.name ? maskiere(a.name) : offen('Firma der GmbH (Name noch offen)')
  const anschrift = a.anschrift.length ? a.anschrift.map(maskiere).join('<br>') : offen('Straße und Hausnummer<br>PLZ Ort<br>Land')
  const email = a.email ? `<a href="mailto:${maskiere(a.email)}">${maskiere(a.email)}</a>` : offen('E-Mail-Adresse')
  return saeubere(`<h2>Angaben gemäß § 5 DDG</h2>
<p>${name}<br>${anschrift}</p>
<p>Vertreten durch: ${a.vertretung ? maskiere(a.vertretung) : offen('Geschäftsführer der GmbH')}</p>
<h2>Kontakt</h2>
<p>E-Mail: ${email}<br>Telefon: ${offen('Telefonnummer oder ein anderer schneller elektronischer Kontaktweg')}</p>
<h2>Registereintrag und Umsatzsteuer</h2>
<p>${a.register.length ? a.register.map(maskiere).join('<br>') : `Handelsregister: ${offen('Amtsgericht …, HRB …')}<br>Umsatzsteuer-Identifikationsnummer nach § 27a UStG: ${offen('USt-IdNr. – falls vorhanden')}`}</p>
<h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
<p>${offen('Name und Anschrift der verantwortlichen Person')}</p>
<h2>Verbraucherstreitbeilegung</h2>
<p>Unser Angebot richtet sich ausschließlich an Unternehmer (Arztpraxen). Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p>
<h2>Haftung für Links</h2>
<p>Unsere Website enthält Links zu Websites Dritter (etwa Paddle). Für deren Inhalte sind allein deren Anbieter verantwortlich. Bei Bekanntwerden von Rechtsverletzungen entfernen wir solche Links umgehend.</p>`)
}

/** Die Vorlage für einen Rechtstext, mit den Angaben zum Anbieter, soweit eingerichtet. */
export function vorlageFuer(art: RechtstextArt, a: Anbieterangaben): string {
  if (art === 'agb') return agbVorlage(a)
  if (art === 'datenschutz') return datenschutzVorlage(a)
  return impressumVorlage(a)
}

/** Die Vorlagen ohne Angaben zum Anbieter (für die Entwürfe zur anwaltlichen Prüfung und die Tests). */
export const VORLAGEN: Record<RechtstextArt, string> = {
  agb: agbVorlage(OHNE_ANGABEN),
  datenschutz: datenschutzVorlage(OHNE_ANGABEN),
  impressum: impressumVorlage(OHNE_ANGABEN),
}
