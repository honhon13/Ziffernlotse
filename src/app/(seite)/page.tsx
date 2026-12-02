import { REGELN } from '@kern/kvabrechnung/regeln'
import { KULANZTAGE, TESTTAGE } from '@kern/produkt/lizenzstand'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { TARIFE, preisJahr, preistext, tarif } from '@kern/produkt/tarife'
import { REGIONSREGELN, STANDARDPROFIL, VERFUEGBARE_REGIONEN, giltFuer } from '@kern/produkt/regionen'
import { EBM_STAND } from '@kern/ziffernvorschlag/ebmzeiten'
import { anbieter } from '@/lib/anbieter'
import { ladeKasse } from '@/lib/paddle'
import { Bezirkswahl, Kaufknopf } from './kaufknopf'
import { Testfehler } from './testfehler'
import { TEST_AUFBEWAHRUNG_TAGE } from '@/lib/admin/erfassung'
import { PLATTFORMEN, ladeProgrammstand, type Plattform } from '@/lib/programmstand'

// Der Stand des Programms kommt von GitHub — zehn Minuten gemerkt.
export const revalidate = 600

const ARTEN = [
  { farbe: 'var(--rot)', titel: 'Streichen', text: 'Ziffern, die sich ausschließen, zu oft stehen oder deren Voraussetzung fehlt.' },
  { farbe: 'var(--gruen)', titel: 'Nachtragen', text: 'Zuschläge und Pauschalen, die nach der Datei zustehen, aber fehlen.' },
  { farbe: 'var(--gelb)', titel: 'Prüfen', text: 'Auffälliges, das nur der Blick in die Akte klären kann.' },
  { farbe: 'var(--lila)', titel: 'Potenzial', text: 'Leistungen, die bei diesen Patienten möglich wären — etwa Vorsorgen und Impfungen.' },
]

export default async function Startseite() {
  const a = anbieter()
  const kasse = ladeKasse()
  const auskunft = await ladeProgrammstand()
  const stand = auskunft.ok ? auskunft.stand : null
  const bundesweit = REGELN.filter((r) => !REGIONSREGELN[r.id] && giltFuer(r.id, STANDARDPROFIL)).length
  const bezirke = VERFUEGBARE_REGIONEN.map((r) => ({ ...r, eigene: REGELN.filter((x) => REGIONSREGELN[x.id] === r.id).length }))
  const bezirksnamen = bezirke.map((r) => r.name).join(' und ')
  const bestellen = (name: string) =>
    a.email ? `mailto:${a.email}?subject=${encodeURIComponent(`${PRODUKTNAME} ${name}: Lizenz anfragen`)}` : '#preise'
  const datum = stand?.veroeffentlichtAm ? new Date(stand.veroeffentlichtAm).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' }) : null

  return (
    <>
      <section className="buehne">
        <div className="breite">
          <div>
            <h1>Die Probeabrechnung prüfen, bevor die KV es tut.</h1>
            <p className="unter">
              {PRODUKTNAME} liest die Probeabrechnung Ihrer Praxis und zeigt je Patient, was zu streichen, nachzutragen oder zu prüfen ist — auf Ihrem Rechner. Die Abrechnungsdaten verlassen ihn nicht.
            </p>
            <div className="knoepfe">
              <a className="knopf haupt" href="#laden">
                {TESTTAGE} Tage kostenlos testen
              </a>
              <a className="knopf leise" href="#funktionen">
                Was es prüft
              </a>
            </div>
            <p className="klein">
              Für hausärztliche Praxen in {bezirksnamen} · Windows und Mac · danach ab {preistext(tarif('basis').preisMonat)} im Monat
            </p>
          </div>
          <div className="muster" aria-hidden="true">
            <h3>Beispiel: ein Quartal, vier Arten von Hinweisen</h3>
            <ul>
              <li>
                <i style={{ background: 'var(--rot)' }} />
                <span>03230 neben 35110 am selben Tag</span>
                <b>streichen</b>
              </li>
              <li>
                <i style={{ background: 'var(--gruen)' }} />
                <span>Chronikerzuschlag 03220 fehlt</span>
                <b>nachtragen</b>
              </li>
              <li>
                <i style={{ background: 'var(--gelb)' }} />
                <span>03221 ohne zweiten Kontakt</span>
                <b>prüfen</b>
              </li>
              <li>
                <i style={{ background: 'var(--lila)' }} />
                <span>Gesundheitsuntersuchung möglich</span>
                <b>Potenzial</b>
              </li>
            </ul>
            <p className="anmerkung">Erfundene Beispiele. Jeder Hinweis nennt die Fundstelle im EBM.</p>
          </div>
        </div>
      </section>

      <section className="block" id="funktionen">
        <div className="breite">
          <h2>Was {PRODUKTNAME} für Sie tut</h2>
          <p className="einleitung">
            {bundesweit} bundeseinheitliche Regeln aus dem EBM {EBM_STAND}, dazu die Regeln der eigenen KV ({bezirke.map((r) => `${r.kurz}: ${r.eigene}`).join(', ')}) — von Hand abgeleitet, jede mit Fundstelle. Regeln einer KV gelten nie in einer anderen. Geprüft wird das jüngste Quartal; die Vorquartale dienen als Vorgeschichte.
          </p>
          <div className="arten">
            {ARTEN.map((art) => (
              <div key={art.titel} style={{ borderTopColor: art.farbe }}>
                <b>{art.titel}</b>
                <span>{art.text}</span>
              </div>
            ))}
          </div>
          <div className="spalten">
            <div className="kachel">
              <h3>Prüfung</h3>
              <p>Probeabrechnung (.CON) laden, Ergebnis je Patient mit Datum und Ziffer. Erledigtes abhaken, nach Art, Datum oder Namen filtern, Ziffer per Klick kopieren.</p>
            </div>
            <div className="kachel">
              <h3>Zifferneingabe</h3>
              <p>Ziffern eintragen und das Zeitprofil im Blick behalten: Tages- und Quartalsgrenzen nach den Prüfzeiten des EBM. Unzulässige Kombinationen werden gleich abgewiesen — mit Begründung.</p>
            </div>
            <div className="kachel">
              <h3>Immer der aktuelle EBM</h3>
              <p>Gibt die KBV eine neue Fassung heraus, bringt das nächste Update sie mit. Das Programm lädt es beim Start von selbst und meldet die neue Fassung.</p>
            </div>
          </div>
          <p className="hinweis">
            Ein Hinweis ist ein Prüfauftrag, kein Befund: Ob eine Ziffer gestrichen oder nachgetragen wird, entscheiden Sie anhand der Akte. Die Verantwortung für die Abrechnung bleibt bei der Praxis.
          </p>
        </div>
      </section>

      <section className="block grau" id="datenschutz">
        <div className="breite">
          <h2>Die Abrechnung bleibt in der Praxis</h2>
          <p className="einleitung">Eine Probeabrechnung enthält Namen, Geburtsdaten und Diagnosen. Deshalb ist {PRODUKTNAME} ein Programm für Ihren Rechner und kein Portal.</p>
          <div className="sicher">
            <span aria-hidden="true" style={{ fontSize: 28 }}>
              🔒
            </span>
            <div>
              <strong>Kein Upload, kein Konto, kein Server mit Patientendaten</strong>
              Das Fenster, das die Datei liest, hat technisch keine Verbindung nach außen. Auch die Lizenz wird auf Ihrem Rechner geprüft — das Programm meldet sich dafür nirgends.
            </div>
          </div>
          <div className="spalten zwei">
            <div className="kachel">
              <h3>Was den Rechner verlässt</h3>
              <ul>
                <li>Die Frage, ob es ein Update gibt — ohne Kennung, ohne Lizenz, ohne Daten.</li>
                <li>Nur im Tarif Pro und nur auf Knopfdruck: der Text, den Sie selbst in das Fragefeld der KI-Frage tippen. Nichts aus einer Probeabrechnung.</li>
              </ul>
            </div>
            <div className="kachel">
              <h3>Was auf dem Rechner bleibt</h3>
              <ul>
                <li>Die Probeabrechnungen — auf Wunsch gespeichert, unter Windows verschlüsselt, jederzeit löschbar.</li>
                <li>Ihre Einträge, Erledigt-Haken und Einstellungen.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="block" id="laden">
        <div className="breite">
          <h2>Herunterladen und {TESTTAGE} Tage testen</h2>
          <p className="einleitung">
            Ohne Zahlungsdaten und ohne Abo — nur Praxis und E-Mail-Adresse, damit wir Ihnen im Test helfen können. Beim ersten Start wählen Sie KV-Bezirk und Fachgruppe — dann laden Sie die Probeabrechnung aus Ihrer Praxissoftware.
            {stand ? ` Aktuell ist die Fassung ${stand.version}${datum ? ` vom ${datum}` : ''}${stand.ebm ? ` mit dem EBM ${stand.ebm.stand}` : ''}.` : ''}
          </p>
          <form className="testformular" method="post" action="/api/programm/test">
          <Testfehler />
          <div className="testangaben">
            <label>
              Praxis
              <input type="text" name="praxis" required minLength={2} maxLength={120} autoComplete="organization" placeholder="Praxis Dr. Muster" />
            </label>
            <label>
              E-Mail-Adresse
              <input type="email" name="email" required maxLength={200} autoComplete="email" placeholder="praxis@beispiel.de" />
            </label>
            <label>
              Ihr Name (freiwillig)
              <input type="text" name="name" maxLength={120} autoComplete="name" />
            </label>
            <label className="falle" aria-hidden="true">
              Webseite
              <input type="text" name="webseite" tabIndex={-1} autoComplete="off" />
            </label>
            <label className="haken">
              <input type="checkbox" name="kontakt" value="ja" />
              <span>Ja, Sie dürfen mich während des Tests per E-Mail zu Fragen und kurz vor Testende ansprechen (jederzeit widerrufbar).</span>
            </label>
            <p className="klein">
              Wir speichern Praxis, E-Mail-Adresse und Zeitpunkt, um Ihren Test zuzuordnen und Fragen zu beantworten. Ohne Kauf löschen wir die Angaben nach {TEST_AUFBEWAHRUNG_TAGE} Tagen. Mehr in der{' '}
              <a href="/datenschutz#test">Datenschutzerklärung</a>.
            </p>
          </div>
          <div className="laden">
            {(Object.keys(PLATTFORMEN) as Plattform[]).map((p) => (
              <div className="kachel" key={p}>
                <h3>{PLATTFORMEN[p].titel}</h3>
                <p>{PLATTFORMEN[p].system}</p>
                {stand?.dateien[p] ? (
                  <button type="submit" name="plattform" value={p} className="knopf haupt">
                    Für {PLATTFORMEN[p].titel} laden
                  </button>
                ) : (
                  <p className="warnung">Diese Fassung steht gerade nicht bereit. Bitte später noch einmal versuchen.</p>
                )}
                <small>
                  {p === 'windows'
                    ? 'Beim ersten Start meldet Windows „Der Computer wurde durch Windows geschützt“: „Weitere Informationen“ und dann „Trotzdem ausführen“ wählen.'
                    : 'Das Abbild öffnen und das Programm in „Programme“ ziehen. Beim ersten Start in den Systemeinstellungen unter „Datenschutz & Sicherheit“ einmal „Dennoch öffnen“ wählen.'}
                </small>
              </div>
            ))}
          </div>
          </form>
          <p className="hinweis">Die Meldungen erscheinen, weil die Installationsdateien noch nicht mit einem Herstellerzertifikat signiert sind. Updates prüft das Programm selbst anhand einer Prüfsumme.</p>
        </div>
      </section>

      <section className="block grau" id="preise">
        <div className="breite">
          <h2>Preise: Basis und Pro</h2>
          <p className="einleitung">
            Eine Lizenz gilt für eine Praxis und ihren KV-Bezirk, jeweils für ein Jahr. Beide Tarife prüfen gleich gründlich — Pro bringt zusätzlich die KI-Frage mit. Nach dem Kauf erhalten Sie sofort Ihren Lizenzschlüssel und tragen ihn in den Einstellungen ein; fertig.
          </p>
          <Bezirkswahl zeigen={kasse !== null} regionen={VERFUEGBARE_REGIONEN.map(({ id, name, kurz }) => ({ id, name, kurz }))}>
            <div className="tarife">
              {TARIFE.map((t) => (
                <div className={t.id === 'pro' ? 'tarif empfohlen' : 'tarif'} key={t.id}>
                  <div className="tarifkopf">
                    <h3>{t.name}</h3>
                    {t.id === 'pro' ? <span className="marke-klein">mit KI</span> : null}
                  </div>
                  <p className="preis">
                    <b>{preistext(t.preisMonat)}</b> je Monat
                  </p>
                  <p className="netto">
                    je Praxis, jährlich abgerechnet: {preistext(preisJahr(t))} im Jahr zzgl. USt.
                  </p>
                  <p className="fuer">{t.fuer}</p>
                  <ul>
                    {t.leistungen.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                  {kasse ? (
                    <Kaufknopf preis={kasse.preise[t.id]} token={kasse.clientToken} sandbox={kasse.sandbox} klasse={t.id === 'pro' ? 'knopf haupt' : 'knopf'}>
                      {t.name} kaufen
                    </Kaufknopf>
                  ) : (
                    <a className={t.id === 'pro' ? 'knopf haupt' : 'knopf'} href={bestellen(t.name)}>
                      {t.name} anfragen
                    </a>
                  )}
                </div>
              ))}
            </div>
          </Bezirkswahl>
          <div className="spalten zwei">
            <div className="kachel">
              <h3>So funktioniert die KI-Frage in Pro</h3>
              <p>
                Sie beschreiben einen Fall in eigenen Worten — ohne Namen, Geburtsdaten oder Nummern — und erhalten Ziffernvorschläge mit Fundstelle im EBM. Nur der getippte Text geht hinaus, und nur auf Knopfdruck; die Probeabrechnung bleibt auch in Pro auf Ihrem Rechner. Beantwortet wird die Frage von einem Sprachmodell (Claude von Anthropic). Antworten können falsch sein; maßgeblich ist der Wortlaut des EBM.
              </p>
            </div>
            <div className="kachel">
              <h3>Gut zu wissen</h3>
              <ul>
                <li>{TESTTAGE} Tage kostenlos testen — mit allem aus Basis, ohne Anmeldung und ohne Zahlungsdaten.</li>
                <li>Jährliche Abrechnung, Laufzeit ein Jahr. Das Abo verlängert sich um ein weiteres Jahr, wenn Sie es nicht vorher kündigen; zur Verlängerung kommt der neue Schlüssel per E-Mail.</li>
                <li>Wechsel von Basis zu Pro jederzeit — eine kurze E-Mail genügt, der Rest des Jahres wird anteilig berechnet. Sie erhalten einen neuen Schlüssel, Ihre Daten im Programm bleiben.</li>
                <li>Bezahlung über Paddle, unseren Zahlungsanbieter — etwa per Karte oder PayPal. Paddle stellt die Rechnung mit ausgewiesener Umsatzsteuer.</li>
                <li>Regeln für die KV-Bezirke {bezirksnamen}; weitere Bezirke sind in Vorbereitung.</li>
                <li>Läuft eine Lizenz aus, bleibt das Programm noch {KULANZTAGE} Tage nutzbar; die KI-Frage endet mit dem Datum.</li>
              </ul>
            </div>
          </div>
          <p className="hinweis">
            {a.email ? (
              <>
                Fragen zur Lizenz: <a href={`mailto:${a.email}?subject=${encodeURIComponent(`${PRODUKTNAME}: Lizenz`)}`}>{a.email}</a>. Es gelten die <a href="/agb">AGB</a>.
              </>
            ) : (
              <>
                Der Bestellweg folgt in Kürze. Es gelten die <a href="/agb">AGB</a>.
              </>
            )}
          </p>
        </div>
      </section>
    </>
  )
}
