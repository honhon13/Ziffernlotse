/**
 * Was eine neue Fassung des Programms bringt — gezeigt beim ersten Start nach
 * einem Update.
 *
 * ── Ein neuer Eintrag (bei jeder Änderung, die die Praxis bemerkt) ───────────
 * Unten an `NEUERUNGEN` anhängen, NIE einen alten Eintrag umbenennen oder
 * löschen (das Programm merkt sich die Kennung des zuletzt gezeigten):
 *
 *   kennung  eindeutig, Datum vorne: '2026-12-07-neuerungen'
 *   datum    Tag der Änderung, 'JJJJ-MM-TT' — die Liste ist danach sortiert
 *   art      'fehlerbehebung' | 'regeln' | 'funktion'
 *   kurz     höchstens zwei Sätze, was sich geändert hat — aus Sicht der Praxis
 *   tour     NUR bei 'funktion' (und dort Pflicht): die Schritte der Führung
 *
 * Ein Tour-Schritt springt (falls `ansicht` gesetzt) in einen Reiter und hebt
 * dann `ziel` hervor:
 *   'reiter:<kennung>'   den Reiter in der Seitenleiste (auch 'reiter:einstellungen')
 *   '#<id>'              ein Element mit dieser id — sie muss in `programm/src`
 *                        als `id: '<id>'` stehen (der Test prüft das)
 * Fehlt das Ziel im Fenster (Reiter ausgeblendet, Lizenz gesperrt), steht die
 * Erklärung in der Mitte.
 *
 * Die Versionsnummer kennt ein Eintrag nicht: Sie entsteht erst im Bau. Ein Bau
 * bringt alle Einträge mit, die bis dahin auf `main` stehen; das Programm zeigt
 * jeder Praxis die, die sie noch nicht gesehen hat — auch wenn sie mehrere
 * Fassungen übersprungen hat.
 *
 * Diese Datei rechnet nur — sie kennt weder Datei noch Fenster.
 */

export type Neuerungsart = 'fehlerbehebung' | 'regeln' | 'funktion'

export interface Tourschritt {
  /** In diesen Reiter springen, bevor das Ziel hervorgehoben wird. */
  ansicht?: string
  ziel: string
  titel: string
  text: string
}

export interface Neuerung {
  kennung: string
  datum: string
  art: Neuerungsart
  kurz: string
  tour?: Tourschritt[]
}

export const NEUERUNGEN: readonly Neuerung[] = [
  {
    kennung: '2026-12-05-vorhalte-pruefzeiten',
    datum: '2026-12-05',
    art: 'funktion',
    kurz: 'Zwei neue Reiter: „Vorhaltepauschale“ zeigt die zehn Kriterien je Quartal, „Prüfzeiten GKV“ das Tages- und Quartalsprofil der Plausibilitätsprüfung.',
    tour: [
      {
        ansicht: 'vorhaltepauschale',
        ziel: 'reiter:vorhaltepauschale',
        titel: 'Vorhaltepauschale',
        text: 'Für jedes Quartal der aktiven Version sehen Sie, welche der zehn Kriterien erfüllt sind und was bis zum nächsten Zuschlag noch fehlt.',
      },
      {
        ansicht: 'pruefzeiten',
        ziel: 'reiter:pruefzeiten',
        titel: 'Prüfzeiten GKV',
        text: 'Tages- und Quartalsprofil je Arzt, gerechnet wie bei der Plausibilitätsprüfung der KV. Auffällige Tage und Quartale sind markiert.',
      },
    ],
  },
  {
    kennung: '2026-12-07-neuerungen',
    datum: '2026-12-07',
    art: 'funktion',
    kurz: 'Nach einem Update zeigt Ziffernlotse jetzt kurz, was sich geändert hat. Neue Funktionen stellt eine kleine Tour vor, die Sie jederzeit überspringen können.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#neuerungen-zeigen',
        titel: 'Neuerungen ansehen',
        text: 'Unter Einstellungen → Updates finden Sie die Neuerungen der installierten Version jederzeit wieder, samt dieser Tour.',
      },
    ],
  },  {
    kennung: '2026-12-07-lanr',
    datum: '2026-12-07',
    art: 'funktion',
    kurz: 'Ärzte mit LANR und Versorgungsauftrag sowie die Praxisangaben der Vorhaltepauschale tragen Sie jetzt nur noch in den Einstellungen ein, die LANR-Prüfziffer wird dabei geprüft. Alle Reiter lesen diese Angaben von dort und übernehmen jede Änderung sofort.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#aerzte',
        titel: 'Ärzte und LANR',
        text: 'Hier tragen Sie jede Ärztin und jeden Arzt mit Namen, LANR und Versorgungsauftrag ein. Eine falsche Prüfziffer meldet das Programm sofort.',
      },
      {
        ansicht: 'pruefung',
        ziel: '#lanr-leiste',
        titel: 'In jedem Reiter',
        text: 'Oben in jedem Reiter stehen die hinterlegten Ärzte. Fehlt die LANR, führt ein Knopf direkt in die Einstellungen.',
      },
    ],
  },
  {
    kennung: '2026-12-08-tagesprofil-con',
    datum: '2026-12-08',
    art: 'funktion',
    kurz: 'Die Zifferneingabe zeigt das Tagesprofil jetzt für jeden gewählten Tag, berechnet aus den CON-Dateien des aktiven Pakets. Was Sie von Hand eintragen, kommt hinzu, ohne dass eine Leistung doppelt zählt.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#tagesprofil',
        titel: 'Tagesprofil des gewählten Tages',
        text: 'Wählen Sie oben einen Tag: Hier stehen seine Leistungen aus der CON-Datei und Ihre Einträge von Hand, zusammen gemessen an der Grenze von 12 Stunden.',
      },
    ],
  },
  {
    kennung: '2026-12-08-vorhalte-version',
    datum: '2026-12-08',
    art: 'fehlerbehebung',
    kurz: 'Nach dem Wechsel der aktiven Version zeigt der Reiter „Vorhaltepauschale“ wieder das jüngste Quartal der neuen Version statt des zuletzt gewählten.',
  },
  {
    kennung: '2026-12-08-regeln-geriatrie-gu',
    datum: '2026-12-08',
    art: 'regeln',
    kurz: 'Genauere Hinweise zu Geriatrie (zweites Basisassessment, mehr geriatrische Diagnosen), Versorgungspauschale und 03221; neu ist der Hinweis auf fehlendes Labor 32880 bis 32882 bei der Gesundheitsuntersuchung.',
  },
  {
    kennung: '2026-12-09-alle-kven',
    datum: '2026-12-09',
    art: 'regeln',
    kurz: 'Alle 17 KV-Bezirke stehen jetzt zur Wahl: Es gelten überall die bundeseinheitlichen Regeln, dazu die Impfziffern der jeweiligen KV, wo sie öffentlich vorliegen — meist mit Vergütung.',
  },
  {
    kennung: '2026-12-09-hoechstzahlen-patient',
    datum: '2026-12-09',
    art: 'funktion',
    kurz: 'In der Zifferneingabe können Sie jetzt freiwillig einen Patienten aus der CON-Datei wählen. Dann zählt sie, wie oft Ziffern mit Höchstzahl bei ihm im Quartal schon stehen, und sperrt, was darüber hinausginge.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#patientensuche',
        titel: 'Patient wählen',
        text: 'Name oder Patientennummer eintippen und wählen: Die Eingabe zeigt dann, wie oft eine Ziffer mit Höchstzahl schon steht, und lässt eine Ziffer über der Grenze nicht mehr zu.',
      },
    ],
  },
  {
    kennung: '2026-12-10-patient-pflicht',
    datum: '2026-12-10',
    art: 'funktion',
    kurz: 'In der Zifferneingabe gehört jetzt zu jedem Eintrag ein Patient: aus der CON-Datei gewählt oder über „+ Neuer Patient“ anonym angelegt, ohne Namen und weitere Angaben.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#patientensuche',
        titel: 'Erst den Patienten wählen',
        text: 'Ohne Patient wird nichts eingetragen. Wer noch in keiner CON-Datei steht, kommt über „+ Neuer Patient“ dazu und bleibt anonym.',
      },
    ],
  },
  {
    kennung: '2026-12-10-aufgeraeumt',
    datum: '2026-12-10',
    art: 'funktion',
    kurz: 'Die Reiter sind aufgeräumt: Oben steht in einer Zeile, welche Version und welche Ärzte gelten, mit Link zum Dateiupload und zu den Einstellungen. Die CON-Dateien zeigt nur noch der Dateiupload, die Warnungen der Zifferneingabe stehen in einem Kasten.',
    tour: [
      {
        ansicht: 'pruefung',
        ziel: '#bezug',
        titel: 'Version und Ärzte auf einen Blick',
        text: 'Hier steht, gegen welche Version geprüft wird und für welche Ärzte. Geändert wird beides dort, wo es hingehört: im Dateiupload und in den Einstellungen.',
      },
    ],
  },
  {
    kennung: '2026-12-10-vorschlaege-patient',
    datum: '2026-12-10',
    art: 'funktion',
    kurz: 'Ist in der Zifferneingabe ein Patient gewählt, schlägt das Programm aus seinen letzten Quartalen vor, was heute zusätzlich in Frage kommt: fällige Impfungen, Vorsorge wie die Gesundheitsuntersuchung und Pauschalen. Ein Klick übernimmt die Ziffer in die Auswahl.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#patientensuche',
        titel: 'Vorschläge zum Patienten',
        text: 'Nach der Wahl des Patienten erscheinen unter der Auswahl Vorschläge aus der aktiven CON-Datei. Sie sind Hinweise: Was andernorts geimpft oder untersucht wurde, kennt die Datei nicht.',
      },
    ],
  },
  {
    kennung: '2026-12-11-faellig-bilanz',
    datum: '2026-12-11',
    art: 'funktion',
    kurz: 'Zwei neue Reiter: Die „Fällig-Liste“ zeigt je Patient, was beim nächsten Besuch ansteht. Die „Bilanz“ rechnet in Euro aus, was die Hinweise im Quartal gebracht haben.',
    tour: [
      {
        ansicht: 'faellig',
        ziel: 'reiter:faellig',
        titel: 'Fällig-Liste',
        text: 'Für alle Patienten der letzten Quartale: fällige Impfungen, Vorsorge und Pauschalen. Suchen Sie den Patienten, der heute kommt, und öffnen Sie ihn mit einem Klick in der Zifferneingabe.',
      },
      {
        ansicht: 'bilanz',
        ziel: 'reiter:bilanz',
        titel: 'Bilanz',
        text: 'Was aus den Hinweisen der Prüfung geworden ist — umgesetzt, in der Datei bestätigt oder noch offen — und wie das neben dem Preis der Lizenz steht.',
      },
    ],
  },
  {
    kennung: '2026-12-11-einfacher',
    datum: '2026-12-11',
    art: 'funktion',
    kurz: 'Die Zifferneingabe rechnet die Prüfzeiten jetzt je Arzt und an seiner eigenen Grenze; alle Tage des Quartals stehen nur noch unter „Prüfzeiten GKV“. Die Prüfung ist kürzer: die Kacheln zählen und filtern, Zeitraum und Export sitzen in je einem Menü.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#zeitkacheln',
        titel: 'Zeitprofil je Arzt',
        text: 'Eingetragen wird für den gewählten Arzt. Diese Kacheln zeigen sein Quartal an seiner Grenze; „Alle Tage in Prüfzeiten GKV“ öffnet die ganze Übersicht.',
      },
      {
        ansicht: 'pruefung',
        ziel: '#pruefergebnis',
        titel: 'Prüfung aufgeräumt',
        text: 'Die Kacheln oben zählen und filtern zugleich. Steht in jeder Zeile einer Regel derselbe Satz, steht er nun einmal oben; CSV und Drucken liegen unter „Exportieren“.',
      },
    ],
  },
  {
    kennung: '2026-12-11-kundenkonto',
    datum: '2026-12-11',
    art: 'funktion',
    kurz: 'Anmelden mit E-Mail und Passwort: Die Lizenz kommt danach von selbst, auch jede Verlängerung. Ein eingetragener Lizenzschlüssel gilt weiter.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#lizenz',
        titel: 'Kundenkonto',
        text: 'Unter Lizenz melden Sie sich mit den Zugangsdaten vom Anbieter an. Danach braucht es nur noch gelegentlich eine Internetverbindung; Patientendaten gehen dabei nicht hinaus.',
      },
    ],
  },
  {
    kennung: '2026-12-11-willkommensmaske',
    datum: '2026-12-11',
    art: 'funktion',
    kurz: 'Willkommensmaske mit Passwort bei jedem Öffnen und nach einer Pause schützt die Patientendaten. Lizenz, Tarif und KV-Bezirk kommen nur noch über Ihr Kundenkonto.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#sperre-minuten',
        titel: 'Automatisch abmelden',
        text: 'Hier stellen Sie ein, nach wie vielen Minuten ohne Eingabe das Programm sperrt. Ihre Arbeit bleibt dabei erhalten.',
      },
    ],
  },
  {
    kennung: '2026-12-11-abmelden-leiste',
    datum: '2026-12-11',
    art: 'funktion',
    kurz: 'Abmelden links unten in der Seitenleiste: Das Programm zeigt sofort die Willkommensmaske, Ihr Passwort öffnet es wieder.',
    tour: [
      {
        ziel: '#leiste-abmelden',
        titel: 'Abmelden',
        text: 'Wenn Sie den Platz verlassen: ein Klick hier, und die Willkommensmaske verdeckt alles. Mit Ihrem Passwort geht es genau dort weiter.',
      },
    ],
  },
  {
    kennung: '2026-12-12-hochrechnung-pruefzeiten',
    datum: '2026-12-12',
    art: 'funktion',
    kurz: 'Die Hochrechnung auf das Quartalsende ist zurück: im laufenden Quartal als eigene Kachel in der Zifferneingabe und neu auch in „Prüfzeiten GKV“. Beide Ansichten zeigen ihre Kacheln jetzt in derselben Reihenfolge.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#kachel-hochrechnung',
        titel: 'Hochrechnung Quartalsende',
        text: 'Was bisher zusammenkam, über die Werktage auf das ganze Quartal hochgerechnet: So sehen Sie früh, ob der Arzt die Quartalsgrenze erreichen würde.',
      },
      {
        ansicht: 'pruefzeiten',
        ziel: '#pz-hochrechnung',
        titel: 'Auch in Prüfzeiten GKV',
        text: 'Für das laufende Quartal steht die Hochrechnung neben dem Quartalsprofil, im Diagramm als gestrichelter Balken. Gerechnet wird bis zum letzten Tag der Datei.',
      },
    ],
  },
  {
    kennung: '2026-12-12-gleichnamige-patienten',
    datum: '2026-12-12',
    art: 'funktion',
    kurz: 'Patienten mit gleichem Namen stehen jetzt überall mit Geburtsdatum da und lassen sich einzeln wählen. Gesucht werden kann auch nach Geburtsdatum oder nach Name mit Jahr, etwa „Müller 1960“.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#patientensuche',
        titel: 'Gleichnamige Patienten',
        text: 'Tragen mehrere Patienten denselben Namen, stehen alle untereinander, gelb markiert und mit Geburtsdatum. Ziffern, Vorgeschichte und Höchstzahlen gehören immer nur zu der gewählten Person.',
      },
    ],
  },
  {
    kennung: '2026-12-12-pruefzeiten-kalender',
    datum: '2026-12-12',
    art: 'funktion',
    kurz: 'Der Reiter „Prüfzeiten GKV“ hat oben eine zweite Ansicht: Die Kalenderansicht zeigt je Tag, wie viele Patienten da waren und wie hoch das Tagesprofil war. Ein Klick auf einen Tag zeigt die Patienten mit ihren Ziffern, offene Prüfhinweise sind markiert.',
    tour: [
      {
        ansicht: 'pruefzeiten',
        ziel: '#pz-ansicht-kalender',
        titel: 'Kalenderansicht',
        text: 'Hier wechseln Sie zum Kalender: Die Farbe zeigt das Tagesprofil, rot ist über dem Tageslimit. Marken zeigen offene Prüfhinweise, ungewöhnlich volle Tage und Leistungen an Wochenende oder Feiertag.',
      },
    ],
  },
  {
    kennung: '2026-12-13-neues-aussehen',
    datum: '2026-12-13',
    art: 'funktion',
    kurz: 'Das Programm hat ein neues Aussehen: eine blaue Seitenleiste, kantigere Felder und kräftigere Farben. Die aktive Version und die Ärzte der Praxis stehen jetzt in einer Fußleiste am unteren Fensterrand und bleiben beim Blättern sichtbar.',
    tour: [
      {
        ansicht: 'pruefung',
        ziel: '#bezug',
        titel: 'Version und Ärzte unten',
        text: 'Die aktive Version und die Ärzte der Praxis stehen jetzt hier unten und bleiben beim Blättern sichtbar. Die Links rechts führen wie bisher zum Dateiupload und in die Einstellungen.',
      },
    ],
  },
  {
    kennung: '2026-12-13-eine-lizenz',
    datum: '2026-12-13',
    art: 'funktion',
    kurz: 'Es gibt nur noch eine Lizenz, und sie enthält alle Funktionen. Eine bisherige Basis- oder Pro-Lizenz stellt das Programm beim nächsten Abgleich von selbst um.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#lizenz',
        titel: 'Eine Lizenz mit allem',
        text: 'Hier sehen Sie Ihre Lizenz. Basis und Pro gibt es nicht mehr: Jede Lizenz enthält jetzt alle Funktionen, Sie müssen dafür nichts tun.',
      },
    ],
  },
  {
    kennung: '2026-12-13-ki-lotse',
    datum: '2026-12-13',
    art: 'funktion',
    kurz: 'Neu in der Zifferneingabe: der KI-Lotse. Er erklärt die Vorschläge zum Patienten in einfachen Worten und beantwortet Rückfragen zum EBM, komplett auf Ihrem Rechner und ohne Internet.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#lotse-schalter',
        titel: 'Der KI-Lotse',
        text: 'Hier öffnen Sie den KI-Lotsen; beim ersten Mal lädt er einmalig sein Sprachmodell (rund 3 GB). Danach steht bei jedem Vorschlag „Erklären“, und welche Ziffern in Frage kommen, berechnet weiter die Regelprüfung.',
      },
    ],
  },
  {
    kennung: '2026-12-13-neues-logo',
    datum: '2026-12-13',
    art: 'funktion',
    kurz: 'Ziffernlotse hat ein neues Logo: das Z als Kurs vom Startpunkt zur Pfeilspitze. Sie finden es oben in der Seitenleiste, als Programmsymbol und auf der Website.',
    tour: [
      {
        ansicht: 'pruefung',
        ziel: '#leistenkopf',
        titel: 'Das neue Logo',
        text: 'Das Z steht für Ziffernlotse und ist zugleich ein Kurs: vom Startpunkt bis zur Pfeilspitze, so wie das Programm Sie durch die Abrechnung lotst.',
      },
    ],
  },
  {
    kennung: '2026-12-13-daten-je-konto',
    datum: '2026-12-13',
    art: 'funktion',
    kurz: 'Jedes Kundenkonto hat auf dem Rechner jetzt seine eigenen Daten. Über „Anderes Konto anmelden“ auf der Willkommensmaske sieht eine andere Praxis nur ihre eigenen Daten; CON-Dateien, Erledigt-Haken und Zifferneingabe liegen verschlüsselt da und öffnen sich nur mit dem Passwort des Kontos.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#lizenz',
        titel: 'Eigene, verschlüsselte Daten je Konto',
        text: 'Ihre bisherigen Daten gehören Ihrem Konto, sind unverändert da und jetzt verschlüsselt. Unter „Kundenkonto“ entfernt „Daten dieses Kontos löschen“ alles, was Ihr Konto auf diesem Rechner gespeichert hat – Daten anderer Konten bleiben unberührt.',
      },
    ],
  },
  {
    kennung: '2026-12-14-ki-lotse-stabil',
    datum: '2026-12-14',
    art: 'fehlerbehebung',
    kurz: 'Der KI-Lotse antwortet jetzt nur noch mit der eigentlichen deutschen Antwort, ohne das „Nachdenken“ des Sprachmodells davor – und schneller. Das Sprachmodell läuft getrennt vom Programm: Reicht der Arbeitsspeicher einmal nicht, meldet der KI-Lotse das, und Ziffernlotse läuft weiter.',
  },
  {
    kennung: '2026-12-14-testzeit',
    datum: '2026-12-14',
    art: 'funktion',
    kurz: 'Der kostenlose Test dauert jetzt 7 Tage, laufende Tests behalten ihr bisheriges Enddatum. Die Seitenleiste zeigt, wie lange er noch läuft; danach sind Prüfung und Zifferneingabe gesperrt, bis eine Lizenz da ist.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#lizenz',
        titel: 'Testzeitraum im Blick',
        text: 'Hier steht, bis wann Ihr Test läuft. Nach dem Kauf kommt die Lizenz von selbst – Ihre Zugangsdaten bleiben dieselben.',
      },
    ],
  },
  {
    kennung: '2026-12-16-sprachmodell-einstellungen',
    datum: '2026-12-16',
    art: 'funktion',
    kurz: 'Das Sprachmodell des KI-Lotsen löschen Sie jetzt in den Einstellungen statt in der Zifferneingabe. Der Knopf erscheint dort, sobald das Modell auf dem Rechner liegt.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#sprachmodell-entfernen',
        titel: 'Sprachmodell entfernen',
        text: 'Hier geben Sie die rund 3 GB des Sprachmodells wieder frei. Der KI-Lotse bietet danach wieder das Herunterladen an.',
      },
    ],
  },
  {
    kennung: '2026-12-16-ein-arzt-je-login',
    datum: '2026-12-16',
    art: 'funktion',
    kurz: 'Jede Ärztin und jeder Arzt hat jetzt ein eigenes Login mit eigenen, getrennten Daten. Name und LANR kommen aus dem Kundenkonto und stehen rechts oben; Prüfzeiten, Zifferneingabe mit ihren Höchstzahlen und Bilanz zählen nur die eigene LANR.',
    tour: [
      {
        ziel: '#angemeldeter-arzt',
        titel: 'Wer angemeldet ist',
        text: 'Rechts oben steht der Arzt dieses Logins mit seiner LANR. Weitere Ärztinnen und Ärzte der Praxis melden sich mit ihrem eigenen Konto an — ihre Dateien und Einträge bleiben getrennt.',
      },
      {
        ansicht: 'einstellungen',
        ziel: '#aerzte',
        titel: 'Arzt dieses Logins',
        text: 'Name, LANR und Versorgungsauftrag kommen aus Ihrem Kundenkonto; eine Liste mehrerer Ärzte gibt es hier nicht mehr. Sie können sie hier eintragen und berichtigen.',
      },
    ],
  },
  {
    kennung: '2026-12-16-vorhalte-fehlt',
    datum: '2026-12-16',
    art: 'funktion',
    kurz: 'Im Reiter „Vorhaltepauschale“ steht neben jedem Prozentwert jetzt auch, wie viele Leistungen bis zum Ziel noch fehlen oder schon darüber hinaus erbracht sind. Unter „Praxisgröße“ steht, wie viele Behandlungsfälle bis zur nächsten Stufe fehlen.',
    tour: [
      {
        ansicht: 'vorhaltepauschale',
        ziel: '#vp-kriterien',
        titel: 'Fehlt / darüber',
        text: 'Die neue Spalte zeigt je Kriterium in Rot, wie viele Leistungen bei der heutigen Fallzahl noch fehlen, und in Grün, wie viele schon über dem Ziel liegen.',
      },
    ],
  },
  {
    kennung: '2026-12-17-sperren-abmelden',
    datum: '2026-12-17',
    art: 'funktion',
    kurz: 'Der Knopf links unten heißt jetzt „Sperren“ – er hat schon immer nur die Willkommensmaske gezeigt. „Von diesem Rechner abmelden“ steht in den Einstellungen unter Kundenkonto.',
    tour: [
      {
        ziel: '#leiste-abmelden',
        titel: 'Sperren',
        text: 'Ein Klick, und die Willkommensmaske verdeckt alles; Sie bleiben angemeldet, Ihr Passwort öffnet wieder. Ganz abmelden können Sie den Rechner in den Einstellungen unter Kundenkonto.',
      },
    ],
  },
  {
    kennung: '2026-12-17-ein-arzt-aufgeraeumt',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Prüfzeiten GKV zeigt keine Auswahl „Arzt“ mehr: Gezählt wird immer die LANR Ihres Logins, Ihr Name steht rechts oben. Texte, die noch von mehreren Ärzten oder einem Tarif sprachen, sind angepasst.',
  },
  {
    kennung: '2026-12-17-hausaerzte-vorschlag',
    datum: '2026-12-17',
    art: 'funktion',
    kurz: 'Nennt die Abrechnung mehrere LANR, während bei „Hausärztinnen und Hausärzte“ noch 1 steht, schlägt das Programm deren Zahl vor. So stimmt die Fallzahl je Hausarzt in der Vorhaltepauschale.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#praxis-hausaerzte',
        titel: 'Zahl der Hausärzte',
        text: 'Steht hier noch 1, obwohl in Ihrer Datei mehrere LANR Leistungen haben, fragt das Programm nach: übernehmen oder bei 1 lassen. Halbe Stellen tragen Sie von Hand ein.',
      },
    ],
  },
  {
    kennung: '2026-12-17-weniger-doppelt',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Weniger Doppeltes: Ihr Name steht nur noch rechts oben, nicht zusätzlich in jeder Fußleiste. Der Hinweis auf andere LANR in der Datei erscheint nur in Dateiupload, Prüfzeiten GKV und Zifferneingabe; „Jetzt abgleichen“ gibt es einmal unter Kundenkonto.',
  },
  {
    kennung: '2026-12-17-kontowechsel',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Kontowechsel auf der Willkommensmaske: Konten, die dieser Rechner schon kennt, stehen zum Anklicken da – es fehlt nur noch das Passwort. Die Maske begrüßt dabei nicht mehr die zuletzt angemeldete Person.',
  },
  {
    kennung: '2026-12-17-summen-klarer',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Die Prüfung nennt Streichrisiko und mögliches Mehrhonorar getrennt statt in einer Summe. Die Bilanz zeigt vor dem ersten Haken, was möglich ist.',
  },
  {
    kennung: '2026-12-17-eine-quartalswahl',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Vorhaltepauschale, Prüfzeiten GKV und Bilanz wählen das Quartal jetzt mit denselben Knöpfen. Das gewählte Quartal bleibt beim Wechsel zwischen diesen Reitern stehen.',
  },
  {
    kennung: '2026-12-17-einstellungen-geordnet',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Die Einstellungen beginnen jetzt mit Praxis, Arzt und Kundenkonto; Darstellung und Reiter stehen am Ende. Eine Leiste oben springt direkt zu jedem Abschnitt.',
  },
  {
    kennung: '2026-12-17-regel-ansehen',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'In der Prüfung zeigt „Regel ansehen“ an jeder aufgeklappten Regel, was sie prüft und woher sie stammt. Das Regelwerk hat ein Suchfeld und ist nach Art der Hinweise gegliedert.',
  },
  {
    kennung: '2026-12-17-vorhalte-offene-zuerst',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Vorhaltepauschale: Die offenen Kriterien stehen jetzt oben, die erfüllten darunter. Die lange Ziffernliste je Kriterium ist eingeklappt und öffnet sich mit einem Klick.',
  },
  {
    kennung: '2026-12-17-weniger-leeres',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Im Dateiupload erscheint die Filterzeile erst ab sechs Versionen, vorher über „Versionen filtern“. Prüfzeiten GKV zeigt den Vergleich zum Vorjahr nur noch, wenn die Version das Vorjahresquartal enthält.',
  },
  {
    kennung: '2026-12-17-passwort-anzeigen',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Auf der Willkommensmaske lässt sich das Passwort mit „Anzeigen“ lesbar machen. Ist die Feststelltaste an, steht das unter dem Feld.',
  },
  {
    kennung: '2026-12-17-bag-vorschlag',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Nennt die Abrechnung mehrere LANR und fehlt der Haken „Fachgleiche BAG oder angestellte Hausärzte“, weist das Programm in den Einstellungen und in der Vorhaltepauschale darauf hin. Gesetzt wird der Haken nur von Ihnen.',
  },
  {
    kennung: '2026-12-17-zuruecksetzen-klein',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Zifferneingabe: „Werte zurücksetzen“ ist keine eigene Karte mehr, sondern eine Zeile am Ende. Sie erscheint erst, wenn etwas gespeichert ist.',
  },
  {
    kennung: '2026-12-17-zeiten-eine-einheit',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Prüfzeiten GKV schreibt Zeiten jetzt wie die Zifferneingabe in Stunden und Minuten statt als Kommazahl. Die Zifferneingabe sagt dazu, wenn ihr Quartalsprofil Ihre Einträge von Hand enthält.',
  },
  {
    kennung: '2026-12-17-praxisname-aus-lizenz',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Ist in den Einstellungen kein Name der Praxis eingetragen, zeigt die Seitenleiste den Namen aus der Lizenz. Ein eigener Eintrag geht weiterhin vor.',
  },
  {
    kennung: '2026-12-17-kleinigkeiten',
    datum: '2026-12-17',
    art: 'fehlerbehebung',
    kurz: 'Die Fällig-Liste hat wie die Prüfung ein Menü „Exportieren“ für CSV und Drucken. Reiter ohne aktive Version zeigen überall dieselbe Karte, und „Woher die Zeiten kommen“ ist als Aufklapper erkennbar.',
  },
  {
    kennung: '2026-12-27-ki-lotse-fragen',
    datum: '2026-12-27',
    art: 'funktion',
    kurz: 'Der KI-Lotse beantwortet freie Fragen zu Ziffern, etwa nach Mindestminuten, Altersgrenzen oder „Welche Ziffern kann ich bei diesem Patienten noch setzen?“. Die Fakten kommen aus dem hinterlegten EBM und der Regelprüfung, und eine Antwort mit einer Ziffer, die dort nicht steht, wird nicht gezeigt.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#lotse-schalter',
        titel: 'Den KI-Lotsen fragen',
        text: 'Fragen Sie in eigenen Worten nach einer Leistung oder einer Ziffer. Über jeder Antwort stehen die Angaben aus den Daten des Programms mit Fundstelle.',
      },
    ],
  },
  {
    kennung: '2026-12-27-ebm-1-2027',
    datum: '2026-12-27',
    art: 'regeln',
    kurz: 'Der EBM 1/2027 ist hinterlegt: Gestrichene Ziffern wie 03008, 01480 und 01647 meldet die Prüfung ab dem Quartal 1/2027, und die Zifferneingabe nimmt sie ab Januar nicht mehr an. Das Quartal 4/2026 prüft und rechnet das Programm weiter nach dem EBM 4/2026.',
  },
  {
    kennung: '2026-12-28-ki-lotse-warum-leistung',
    datum: '2026-12-28',
    art: 'funktion',
    kurz: 'An jedem Hinweis der Prüfung steht jetzt „Warum?“: Der KI-Lotse zeigt, was aufgefallen ist, welche Regel dahintersteht und was Schritt für Schritt zu tun ist. In der Zifferneingabe können Sie außerdem beschreiben, was Sie gemacht haben, und das Programm ordnet die passenden Ziffern aus dem EBM zu.',
    tour: [
      {
        ziel: 'reiter:pruefung',
        titel: '„Warum?“ an jedem Hinweis',
        text: 'Ein Klick auf „Warum?“ neben einem Hinweis zeigt den Befund, die Regel mit Fundstelle und die Schritte zur Korrektur. Das geht auch, wenn das Sprachmodell nicht geladen ist.',
      },
      {
        ansicht: 'ziffern',
        ziel: '#lotse-schalter',
        titel: 'Leistung beschreiben',
        text: 'Wählen Sie im KI-Lotsen „Leistung beschreiben“ und schreiben Sie zum Beispiel „Hausbesuch, 20 Minuten Gespräch, Wundversorgung“. Das Programm nennt je Leistung die Ziffer und was die Legende verlangt.',
      },
    ],
  },
  {
    kennung: '2026-12-30-ki-lotse-praxis-akte-beispiele',
    datum: '2026-12-30',
    art: 'funktion',
    kurz: 'Der KI-Lotse beantwortet jetzt auch Fragen zur eigenen Praxis, etwa „Wie viele Prüfzeit-Stunden habe ich noch?“ oder „Wer ist für die Vorsorge fällig?“, mit denselben Zahlen wie die Reiter. Zu jeder Ziffer zeigt er, was in die Akte gehört, und Beispielfragen zum Anklicken ersparen das Tippen.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#lotse-schalter',
        titel: 'Fragen zur eigenen Praxis',
        text: 'Fragen Sie den KI-Lotsen nach Prüfzeit, fälligen Patienten oder dem Ertrag der Prüfung. Die Zahlen rechnet das Programm wie in den Reitern „Prüfzeiten GKV“, „Fällig-Liste“ und „Bilanz“, auch ohne geladenes Sprachmodell.',
      },
      {
        ansicht: 'ziffern',
        ziel: '#lotse-schalter',
        titel: 'Was gehört in die Akte?',
        text: 'Auf „Was gehört für die 03230 in die Akte?“ zeigt der Lotse eine kurze Liste aus dem Wortlaut der Legende und dem Regelwerk. Unter jeder Antwort stehen Fragen zum Anklicken, die zum gewählten Patienten passen.',
      },
    ],
  },
  {
    kennung: '2026-12-30-ki-lotse-neues-aussehen',
    datum: '2026-12-30',
    art: 'funktion',
    kurz: 'Der KI-Lotse ist übersichtlicher: vier Einstiege zum Anklicken, das Ergebnis mit dem Plus-Knopf steht zuerst, Einzelheiten klappen bei Bedarf auf. Ein einziges Feld nimmt Fragen und Leistungsbeschreibungen, und jede Antwort zeigt, ob sie aus den Programmdaten stammt oder von der KI formuliert ist.',
    tour: [
      {
        ansicht: 'ziffern',
        ziel: '#lotse-schalter',
        titel: 'KI-Lotse in neuem Aussehen',
        text: 'Vier Einstiege führen zu Leistung, Patient, Akte und Praxiszahlen; Fragen und Leistungsbeschreibungen tippen Sie in dasselbe Feld. Eingetragen wird weiterhin nur per Klick.',
      },
    ],
  },
  {
    kennung: '2026-12-30-ki-lotse-genauere-antworten',
    datum: '2026-12-30',
    art: 'fehlerbehebung',
    kurz: 'Der KI-Lotse antwortet genauer: Er nennt zuerst die gefragte Zahl, zählt keine langen Ziffernlisten mehr auf und erklärt unsichere Vorschläge verständlich. „Wie viel Zeit bleibt mir heute noch bis zur Tagesgrenze?“ und „Fasse die Lage zusammen“ beantwortet jetzt das Programm selbst.',
  },
  {
    kennung: '2027-01-01-lanr-selbst-eintragen',
    datum: '2027-01-01',
    art: 'funktion',
    kurz: 'Name und LANR aus der Anmeldung zur Testversion stehen nach dem Anmelden gleich im Programm. Unter Einstellungen → „Arzt dieses Logins“ können Sie Name, LANR und Versorgungsauftrag jetzt selbst eintragen und berichtigen.',
    tour: [
      {
        ansicht: 'einstellungen',
        ziel: '#aerzte',
        titel: 'LANR selbst eintragen',
        text: 'Fehlt die LANR oder stimmt etwas nicht, tragen Sie es hier ein und drücken „Speichern“. Gespeichert wird an Ihrem Kundenkonto — dafür braucht es eine Internetverbindung; danach rechnen alle Reiter mit dem neuen Stand.',
      },
    ],
  },
  {
    kennung: '2027-01-02-pruefung-balken-im-feld',
    datum: '2027-01-02',
    art: 'funktion',
    kurz: 'Im Reiter „Prüfung“ zeigt jedes der vier Felder, wie viele Vorschläge noch offen sind, mit einem Balken, der mit jedem Haken sinkt. Beim Rollen bleiben die Balken als schmale Leiste über der Liste stehen.',
    tour: [
      {
        ansicht: 'pruefung',
        ziel: 'reiter:pruefung',
        titel: 'Sehen, was noch offen ist',
        text: 'In jedem Feld stehen die offenen Vorschläge, der offene Betrag und rechts ein Balken. Jeder Haken lässt den passenden Balken sinken; ist eine Art fertig, erscheint ein Häkchen.',
      },
    ],
  },
]

export const ART_TITEL: Record<Neuerungsart, string> = { funktion: 'Neue Funktion', regeln: 'Regelwerk', fehlerbehebung: 'Fehlerbehebung' }

/** Abkürzungen, nach denen ein Punkt keinen Satz beendet. */
const ABKUERZUNGEN = new Set(['z', 'b', 'd', 'h', 'u', 'a', 's', 'nr', 'bzw', 'ggf', 'vgl', 'ca', 'usw', 'inkl', 'etc', 'abs', 'kap', 'ff', 'evtl', 'max', 'min', 'zzgl', 'dr', 'gop'])

/** Zählt Sätze: ein Satzzeichen am Ende oder vor einem großgeschriebenen Wort — nicht nach „z. B.“, „Nr.“ und ähnlichen. */
export function saetze(text: string): number {
  let zahl = 0
  for (const t of text.trim().matchAll(/([A-Za-zÄÖÜäöüß0-9]*)([.!?…])[“”"»)]?(?=\s+[„"»(]?[A-ZÄÖÜ0-9]|\s*$)/g)) {
    if (t[2] === '.' && ABKUERZUNGEN.has(t[1].toLowerCase())) continue
    zahl++
  }
  return zahl
}

/**
 * Welche Neuerungen beim Start zu zeigen sind — und was danach als gesehen gilt.
 *
 *   gesehen      Kennung des zuletzt gezeigten Eintrags (aus den Einstellungen)
 *   schonBenutzt Das Programm lief schon einmal (vor dieser Funktion gab es noch
 *                keine Kennung): dann alles zeigen, was die Liste kennt.
 * Beim allerersten Start gibt es nichts zu melden — die Praxis kennt nichts Altes.
 */
export function neuerungenBeimStart(gesehen: string | null, schonBenutzt: boolean, liste: readonly Neuerung[] = NEUERUNGEN): { zeigen: Neuerung[]; gesehen: string | null } {
  const neueste = liste.at(-1)?.kennung ?? gesehen
  if (gesehen === null) return { zeigen: schonBenutzt ? [...liste] : [], gesehen: neueste }
  const stelle = liste.findIndex((n) => n.kennung === gesehen)
  // Unbekannt (eine ältere Fassung zurückgespielt?): nichts zeigen, ab jetzt neu zählen.
  if (stelle < 0) return { zeigen: [], gesehen: neueste }
  return { zeigen: liste.slice(stelle + 1), gesehen: neueste }
}

/** Höchstens so viele Einträge stehen auf der Karte, der Rest als „… weitere“. */
export const KARTE_HOECHSTENS = 4
/** Eine Tour über mehrere übersprungene Fassungen bleibt kurz. */
export const TOUR_HOECHSTENS = 8

/** Was die Karte nach einem Update zeigt: neueste zuerst; die Tour in der Reihenfolge, in der die Funktionen kamen. */
export function zusammenfassung(liste: readonly Neuerung[]): { titel: string; eintraege: Neuerung[]; weitere: number; tour: Tourschritt[] } {
  const neuesteZuerst = [...liste].reverse()
  return {
    titel: liste.length > 1 ? 'Neu seit Ihrem letzten Update' : 'Neu in dieser Version',
    eintraege: neuesteZuerst.slice(0, KARTE_HOECHSTENS),
    weitere: Math.max(0, liste.length - KARTE_HOECHSTENS),
    tour: liste.flatMap((n) => n.tour ?? []).slice(0, TOUR_HOECHSTENS),
  }
}
