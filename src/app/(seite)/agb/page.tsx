import type { Metadata } from 'next'
import { KULANZTAGE, TESTTAGE } from '@kern/produkt/lizenzstand'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { TARIFE, preisJahr, preistext, tarif } from '@kern/produkt/tarife'
import { anbieter } from '@/lib/anbieter'
import { veroeffentlichteFassung } from '@/lib/admin/rechtstexte'
import { Rechtstextseite } from '../rechtstextseite'

export const metadata: Metadata = { title: 'AGB' }
// Der Text kann sich im Adminbereich ändern — bei jedem Aufruf nachsehen.
export const dynamic = 'force-dynamic'

const OFFEN = <span className="offen">vom Anbieter festzulegen</span>

/**
 * Kein fertiger Vertragstext. Fest steht, was das Programm tut (Testzeitraum,
 * Lizenz, Kulanzfrist) — das steht hier, damit Vertrag und Programm
 * übereinstimmen. Alles Rechtliche ist offen und gehört in anwaltliche Hand.
 */
/** Im Adminbereich veröffentlichte Fassung — sonst der eingebaute Entwurf unten. */
export default async function AgbSeite() {
  const fassung = await veroeffentlichteFassung('agb')
  return fassung ? <Rechtstextseite art="agb" fassung={fassung} /> : <Eingebaut />
}

function Eingebaut() {
  const a = anbieter()
  return (
    <div className="text">
      <h1>Allgemeine Geschäftsbedingungen</h1>
      {a.oeffentlich ? null : <p className="entwurf">Entwurf — kein fertiger Vertragstext. Die Punkte beschreiben, wie das Programm arbeitet; Tarife, Preise, Laufzeit und Kündigung stehen fest; Gewährleistung, Haftung und Arbeitsplätze sind festzulegen und anwaltlich zu prüfen.</p>}

      <h2>1. Gegenstand</h2>
      <p>
        {PRODUKTNAME} ist ein Programm für Windows und macOS, das die Probeabrechnung einer Arztpraxis nach einem hinterlegten Regelwerk prüft und Hinweise gibt. Es richtet sich an Ärztinnen, Ärzte und ihre Praxen, nicht an Verbraucher.
      </p>

      <h2>2. Hinweise sind Prüfaufträge</h2>
      <p>
        Das Programm zeigt, was nach dem Regelwerk auffällt oder möglich wäre. Es ersetzt weder die Kenntnis des EBM noch eine Abrechnungsberatung. Ob eine Leistung abgerechnet, gestrichen oder nachgetragen wird, entscheidet die Praxis anhand ihrer Dokumentation; die Verantwortung für die Abrechnung bleibt bei ihr.
      </p>

      <h2>3. Testzeitraum</h2>
      <p>Ohne Lizenz lässt sich das Programm {TESTTAGE} Tage ab dem ersten Start im Umfang des Tarifs {tarif('basis').name} nutzen, also ohne die KI-Frage. Der Test ist kostenlos und endet von selbst; er verlängert sich nicht in ein Abonnement. Danach sind Prüfung und Zifferneingabe gesperrt; die auf dem Rechner gespeicherten Daten bleiben erhalten und lassen sich löschen.</p>

      <h2>4. Lizenz</h2>
      <p>
        Die Lizenz gilt für eine Praxis, einen KV-Bezirk und einen Tarif bis zu dem Datum, das im Lizenzschlüssel steht — dem Ende des bezahlten Jahres. Nach Ablauf bleibt das Programm noch {KULANZTAGE} Tage nutzbar, danach ist es gesperrt, bis ein neuer Schlüssel eingetragen ist. Anzahl der Arbeitsplätze und Weitergabe: {OFFEN}
      </p>

      <h3>Kundenkonto</h3>
      <p>
        Statt eines Lizenzschlüssels kann der Anbieter der Praxis ein Kundenkonto einrichten: eine E-Mail-Adresse und ein Startpasswort, das die Praxis bei der ersten Anmeldung im Programm durch ein eigenes ersetzt. Das Programm holt sich die Lizenz dann selbst und fragt etwa alle 30 Tage im Hintergrund nach, ob sie noch gilt; Verlängerungen kommen so von selbst. Die Praxis hält ihr Passwort geheim und gibt es nicht an Dritte weiter. Endet die Lizenz, wird sie gesperrt oder deaktiviert der Anbieter das Kundenkonto, endet der Zugang im Programm spätestens bei der nächsten Prüfung. Ein eingetragener Lizenzschlüssel gilt daneben weiter.
      </p>

      <h2>5. Tarife</h2>
      <p>Es gibt zwei Tarife. Sie unterscheiden sich allein in der KI-Frage; Prüfung, Regelwerk und Updates sind in beiden gleich.</p>
      <ul>
        {TARIFE.map((t) => (
          <li key={t.id}>
            <strong>{t.name}:</strong> {t.leistungen.join('; ')}.
          </li>
        ))}
      </ul>
      <p>Der Tarif steht im Lizenzschlüssel. Für einen Wechsel stellt der Anbieter einen neuen Schlüssel aus; die Daten im Programm bleiben erhalten.</p>

      <h2>6. KI-Frage (Tarif {tarif('pro').name})</h2>
      <p>
        Die KI-Frage beantwortet ein Sprachmodell (Claude-API von Anthropic). Antworten können falsch oder unvollständig sein; maßgeblich ist der Wortlaut des EBM. In das Fragefeld gehören keine Angaben, die einen Patienten erkennbar machen — das Programm weist Eingaben ab, die nach Namen, Geburtsdaten oder Nummern aussehen. Die Zahl der Fragen ist zum Schutz des Dienstes begrenzt (derzeit 20 Fragen in 10 Minuten je Lizenz). Weitere Grenzen der Nutzung: {OFFEN}
      </p>

      <h2>7. Preise, Laufzeit, Kündigung</h2>
      <ul>
        {TARIFE.map((t) => (
          <li key={t.id}>
            {t.name}: {preistext(t.preisMonat)} je Praxis und Monat, abgerechnet jährlich im Voraus mit {preistext(preisJahr(t))} je Jahr, jeweils zuzüglich der gesetzlichen Umsatzsteuer.
          </li>
        ))}
      </ul>
      <p>
        Die Lizenz läuft ein Jahr ab dem Kauf und verlängert sich jeweils um ein weiteres Jahr, wenn sie nicht vor Ablauf gekündigt wird. Die Kündigung ist jederzeit zum Ende des laufenden Jahres möglich, über den Link in den E-Mails von Paddle oder formlos per E-Mail an den Anbieter. Mit jeder Verlängerung erhält die Praxis einen neuen Lizenzschlüssel per E-Mail.
      </p>
      <p>
        Ein Wechsel von {tarif('basis').name} zu {tarif('pro').name} ist jederzeit auf Wunsch der Praxis möglich; der Unterschied wird für den Rest des Jahres anteilig berechnet, und die Praxis erhält sofort einen neuen Schlüssel. Ein Wechsel von {tarif('pro').name} zu {tarif('basis').name} wird zum Ende des laufenden Jahres wirksam.
      </p>

      <h2>8. Kauf und Zahlung über Paddle</h2>
      <p>
        Den Verkauf und die Zahlungsabwicklung übernimmt Paddle.com Market Limited, Judd House, 18–29 Mora Street, London EC1V 8BT, Vereinigtes Königreich, als Wiederverkäufer (Merchant of Record). Vertragspartner für den Kauf und die Zahlung ist Paddle; es gelten zusätzlich dessen Käuferbedingungen. Paddle stellt die Rechnung aus und führt die Umsatzsteuer ab. Für die Nutzung des Programms, die Lizenz und die KI-Frage gelten diese AGB im Verhältnis zum Anbieter.
      </p>
      <p>Der Lizenzschlüssel wird nach Eingang der Zahlung automatisch erstellt, auf der Bestätigungsseite angezeigt und per E-Mail an die bei Paddle angegebene Adresse gesandt. Wird eine Zahlung erstattet oder zurückgebucht, endet die Lizenz; der Anbieter kann den Schlüssel dann für die KI-Frage sperren.</p>

      <h2>9. Updates und Verfügbarkeit</h2>
      <p>Während der Laufzeit erhält die Praxis die Updates des Programms, darunter neue Fassungen des EBM. Für die Prüfung selbst ist keine Verbindung nötig. Zusagen zur Verfügbarkeit des Update- und KI-Dienstes: {OFFEN}</p>

      <h2>10. Gewährleistung und Haftung</h2>
      <p>{OFFEN}</p>

      <h2>11. Datenschutz</h2>
      <p>Abrechnungsdaten verlassen den Rechner der Praxis nicht. Näheres steht in der Datenschutzerklärung. Für die KI-Frage im Tarif {tarif('pro').name} bietet der Anbieter einen Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO an. Inhalt und Unterauftragsverarbeiter: {OFFEN}</p>
    </div>
  )
}
