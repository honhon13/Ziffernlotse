import type { Metadata } from 'next'
import { KULANZTAGE, TESTTAGE } from '@kern/produkt/lizenzstand'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { anbieter } from '@/lib/anbieter'

export const metadata: Metadata = { title: 'AGB' }

const OFFEN = <span className="offen">vom Anbieter festzulegen</span>

/**
 * Kein fertiger Vertragstext. Fest steht, was das Programm tut (Testzeitraum,
 * Lizenz, Kulanzfrist) — das steht hier, damit Vertrag und Programm
 * übereinstimmen. Alles Rechtliche ist offen und gehört in anwaltliche Hand.
 */
export default function Agb() {
  const a = anbieter()
  return (
    <div className="text">
      <h1>Allgemeine Geschäftsbedingungen</h1>
      {a.oeffentlich ? null : <p className="entwurf">Entwurf — kein fertiger Vertragstext. Die Punkte beschreiben, wie das Programm arbeitet; Preise, Laufzeit, Kündigung, Gewährleistung und Haftung sind festzulegen und anwaltlich zu prüfen.</p>}

      <h2>1. Gegenstand</h2>
      <p>
        {PRODUKTNAME} ist ein Programm für Windows und macOS, das die Probeabrechnung einer Arztpraxis nach einem hinterlegten Regelwerk prüft und Hinweise gibt. Es richtet sich an Ärztinnen, Ärzte und ihre Praxen, nicht an Verbraucher.
      </p>

      <h2>2. Hinweise sind Prüfaufträge</h2>
      <p>
        Das Programm zeigt, was nach dem Regelwerk auffällt oder möglich wäre. Es ersetzt weder die Kenntnis des EBM noch eine Abrechnungsberatung. Ob eine Leistung abgerechnet, gestrichen oder nachgetragen wird, entscheidet die Praxis anhand ihrer Dokumentation; die Verantwortung für die Abrechnung bleibt bei ihr.
      </p>

      <h2>3. Testzeitraum</h2>
      <p>Ohne Lizenz lässt sich das Programm {TESTTAGE} Tage ab dem ersten Start nutzen, ohne die KI-Frage. Danach sind Prüfung und Zifferneingabe gesperrt; die auf dem Rechner gespeicherten Daten bleiben erhalten und lassen sich löschen.</p>

      <h2>4. Lizenz</h2>
      <p>
        Die Lizenz gilt für eine Praxis und einen KV-Bezirk bis zu dem Datum, das im Lizenzschlüssel steht. Nach Ablauf bleibt das Programm noch {KULANZTAGE} Tage nutzbar, danach ist es gesperrt, bis ein neuer Schlüssel eingetragen ist. Anzahl der Arbeitsplätze und Weitergabe: {OFFEN}
      </p>

      <h2>5. Zusatz „KI-Frage“</h2>
      <p>Die KI-Frage ist ein gesondert zu buchender Zusatz. Antworten stammen von einem Sprachmodell und können falsch sein; maßgeblich ist der Wortlaut des EBM. Umfang und Grenzen der Nutzung: {OFFEN}</p>

      <h2>6. Preise, Laufzeit, Kündigung</h2>
      <p>{OFFEN}</p>

      <h2>7. Updates und Verfügbarkeit</h2>
      <p>Während der Laufzeit erhält die Praxis die Updates des Programms, darunter neue Fassungen des EBM. Für die Prüfung selbst ist keine Verbindung nötig. Zusagen zur Verfügbarkeit des Update- und KI-Dienstes: {OFFEN}</p>

      <h2>8. Gewährleistung und Haftung</h2>
      <p>{OFFEN}</p>

      <h2>9. Datenschutz</h2>
      <p>Abrechnungsdaten verlassen den Rechner der Praxis nicht. Näheres steht in der Datenschutzerklärung. Für die KI-Frage ist gegebenenfalls ein Vertrag zur Auftragsverarbeitung zu schließen: {OFFEN}</p>
    </div>
  )
}
