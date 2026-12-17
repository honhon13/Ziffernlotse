import { REGELN } from '@kern/kvabrechnung/regeln'
import { KULANZTAGE, TESTTAGE } from '@kern/produkt/lizenzstand'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { LIZENZ, TARIFE, preistext } from '@kern/produkt/tarife'
import { REGIONSREGELN, STANDARDPROFIL, VERFUEGBARE_REGIONEN, giltFuer } from '@kern/produkt/regionen'
import { EBM_STAND } from '@kern/ziffernvorschlag/ebmzeiten'
import { NEUERUNGEN } from '@kern/produkt/neuerungen'
import { ladeKasse } from '@/lib/paddle'
import { Bezirkswahl, Kaufknopf } from './kaufknopf'
import { Testfehler } from './testfehler'
import { TEST_AUFBEWAHRUNG_TAGE } from '@/lib/admin/erfassung'
import { PLATTFORMEN, ladeProgrammstandGemerkt, type Plattform } from '@/lib/programmstand'
import { aktivesVideo } from '@/lib/admin/medien'
import { bildAdresse, dauertext, videoAdresse } from '@/lib/video'
import { SEITE_ADRESSE } from '@/lib/seite'
import type { Metadata } from 'next'

export const metadata: Metadata = { alternates: { canonical: '/' } }

// Der Stand des Programms kommt von GitHub — zehn Minuten gemerkt (`ladeProgrammstandGemerkt`).
// Das Erklärvideo kommt aus der Datenbank (Adminbereich → Erklärvideo); darum wird die Seite je Aufruf gebaut.
export const dynamic = 'force-dynamic'

/** Adresse für Lizenzanfragen und Fragen zur Lizenz (Johannes, 2026-12-15). */
const LIZENZ_EMAIL = 'info@ziffernlotse.de'

const ARTEN = [
  { farbe: 'var(--rot)', titel: 'Streichen', text: 'Ziffern, die sich ausschließen, zu oft stehen oder deren Voraussetzung fehlt.' },
  { farbe: 'var(--gruen)', titel: 'Nachtragen', text: 'Zuschläge und Pauschalen, die nach der Datei zustehen, aber fehlen.' },
  { farbe: 'var(--gelb)', titel: 'Prüfen', text: 'Auffälliges, das nur der Blick in die Akte klären kann.' },
  { farbe: 'var(--lila)', titel: 'Potenzial', text: 'Leistungen, die bei diesen Patienten möglich wären — etwa Vorsorgen und Impfungen.' },
]

/**
 * Die Reiter des Programms, je mit einem Bild aus einer erfundenen Praxis.
 * Die Bilder entstehen im echten Programmfenster (Testdaten aus `testhilfe.ts`)
 * und liegen in `public/bilder/` — 2560 × 1746 Pixel, WebP.
 */
const REITER = [
  {
    id: 'reiter-pruefung',
    bild: 'pruefung',
    titel: 'Prüfung',
    text: 'Das jüngste Quartal gegen alle Regeln, die drei Quartale davor als Vorgeschichte. Jeder Hinweis nennt Patient, Datum, Ziffer und die Fundstelle im EBM.',
    punkte: ['Nach Regel oder nach Patient sortiert, mit Betrag je Hinweis', 'Erledigtes abhaken, filtern, als CSV speichern oder drucken', 'Auch die DMP-Ziffern der KV Westfalen-Lippe, etwa für Diabetes'],
  },
  {
    id: 'reiter-dateiupload',
    bild: 'dateiupload',
    titel: 'Dateiupload mit Versionen',
    text: 'Die vier CON-Dateien der letzten vier Quartale bilden ein Paket. Jede neue Probeabrechnung wird eine eigene Version — ältere bleiben erhalten, geprüft wird genau eine, die aktive.',
    punkte: ['Zwei Versionen vergleichen: behoben, weiterhin offen, neu', 'Erledigt-Haken wandern mit, wenn ein Hinweis bleibt', 'Kommentar je Version, z. B. „nach Korrektur“'],
  },
  {
    id: 'reiter-vorhaltepauschale',
    bild: 'vorhaltepauschale',
    titel: 'Vorhaltepauschale',
    text: 'Die zehn Kriterien der Vorhaltepauschale nach den Vorgaben der KV Westfalen-Lippe, für jedes Quartal der aktiven Version: welche erfüllt sind, welche knapp, und was bis zum Zuschlag 03041 oder 03042 noch fehlt.',
    punkte: ['Je Kriterium: aktueller Anteil, Ziel und fehlende Leistungen', 'Im laufenden Quartal: wie viele Leistungen bis zum Quartalsende noch nötig sind', 'Zahl der Hausärzte, Zusammenarbeit und Sprechzeiten aus den Einstellungen'],
  },
  {
    id: 'reiter-pruefzeiten',
    bild: 'pruefzeiten',
    titel: 'Prüfzeiten GKV',
    text: 'Tages- und Quartalsprofil je Arzt, gerechnet wie bei der Plausibilitätsprüfung der KV mit den Prüfzeiten aus Anhang 3 des EBM. So sehen Sie früh, ob Tage über 12 Stunden oder das Quartal über 780 Stunden liegt.',
    punkte: ['Für Ihre LANR, je Quartal oder für einen einzelnen Monat', 'Vergleich mit Vorquartal und Vorjahr', 'Auffällige Tage rot, mit den Leistungen, die die Zeit ausmachen'],
  },
  {
    id: 'reiter-ziffern',
    bild: 'ziffern',
    titel: 'Zifferneingabe mit Tagesprofil',
    text: 'Für jeden gewählten Tag zeigt die Zifferneingabe die Leistungen aus den CON-Dateien der aktiven Version. Was Sie von Hand eintragen, kommt hinzu, ohne dass eine Leistung doppelt zählt.',
    punkte: ['Unzulässige Kombinationen werden gleich abgewiesen, mit Begründung', 'Vorschläge aus den letzten Quartalen des Patienten: fällige Impfungen, Vorsorge, Pauschalen', 'Hochrechnung bis Quartalsende', 'Der KI-Lotse erklärt Vorschläge und beantwortet Fragen — direkt auf Ihrem Rechner'],
  },
  {
    id: 'ki-lotse',
    bild: 'ki-lotse',
    // Standbild aus dem Erklärvideo (echtes Programm, erfundene Praxis, echte Antwort des Sprachmodells).
    breite: 1920,
    hoehe: 883,
    titel: 'KI-Lotse: erklärt jeden Vorschlag, offline',
    alt: 'Der KI-Lotse in der Zifferneingabe erklärt die Chronikerpauschale 03220, mit einer erfundenen Praxis',
    text: 'Bei jedem Vorschlag in der Zifferneingabe steht „Erklären“. Ein Klick, etwa bei der Chronikerpauschale 03220, und der KI-Lotse erklärt in Klartext, warum die Ziffer bei diesem Patienten in Frage kommt, mit Fundstelle im EBM. Rückfragen zum gewählten Patienten und Tag stellen Sie in eigenen Worten. Die Antwort schreibt ein Sprachmodell, das auf Ihrem Rechner läuft, ohne Cloud.',
    punkte: ['Welche Ziffern in Frage kommen, rechnet die Regelprüfung — der KI-Lotse erklärt nur', 'Keine Patientendaten verlassen den Rechner; das Sprachmodell laden Sie einmal auf Knopfdruck', 'Eingetragen wird nichts ohne Ihren Klick, und nur, was heute erbracht und in der Akte dokumentiert ist', 'Im Preis enthalten, ohne Zusatzkosten je Frage'],
  },
] as const satisfies readonly { id: string; bild: string; titel: string; text: string; punkte: readonly string[]; breite?: number; hoehe?: number; alt?: string }[]

const ALLTAG = [
  { titel: 'Ärzte und LANR an einer Stelle', text: 'Ärztinnen und Ärzte mit LANR und Versorgungsauftrag tragen Sie einmal in den Einstellungen ein. Die Prüfziffer wird geprüft, und alle Reiter übernehmen jede Änderung sofort.' },
  { titel: 'Immer der aktuelle EBM', text: 'Gibt die KBV eine neue Fassung heraus, bringt das nächste Update sie mit. Das Programm lädt es beim Start von selbst.' },
  { titel: 'Was ist neu?', text: 'Nach einem Update zeigt das Programm in zwei Sätzen, was sich geändert hat. Neue Funktionen stellt eine kurze Tour vor, die Sie jederzeit überspringen können.' },
  { titel: 'Fehler und Wünsche', text: 'Über den Käfer unten rechts schicken Sie uns einen Fehler oder Wunsch, auf Wunsch mit Bild des Fensters. Namen und Nummern deckt das Programm vorher ab.' },
] as const

const tagesdatum = (iso: string) => iso.split('-').reverse().join('.')

export default async function Startseite() {
  const kasse = ladeKasse()
  const [auskunft, video] = await Promise.all([ladeProgrammstandGemerkt(), aktivesVideo()])
  const stand = auskunft.ok ? auskunft.stand : null
  const bundesweit = REGELN.filter((r) => !REGIONSREGELN[r.id] && giltFuer(r.id, STANDARDPROFIL)).length
  const bezirke = VERFUEGBARE_REGIONEN.map((r) => ({ ...r, eigene: REGELN.filter((x) => REGIONSREGELN[x.id] === r.id).length }))
  const bezirksnamen = new Intl.ListFormat('de', { type: 'conjunction' }).format(bezirke.map((r) => r.name))
  const bestellen = () => `mailto:${LIZENZ_EMAIL}?subject=${encodeURIComponent(`${PRODUKTNAME}: Lizenz anfragen`)}`
  // Nur, was die herunterladbare Fassung schon kann: Einträge bis zu ihrem Tag.
  const fassungstag = stand?.veroeffentlichtAm ? new Date(stand.veroeffentlichtAm).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) : null
  const neu = fassungstag ? NEUERUNGEN.filter((n) => n.art !== 'fehlerbehebung' && n.datum <= fassungstag).slice(-4).reverse() : []
  const datum = stand?.veroeffentlichtAm ? new Date(stand.veroeffentlichtAm).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' }) : null

  // Strukturierte Daten für Suchmaschinen: was das Programm ist, worauf es läuft, was es kostet.
  const strukturiert = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: PRODUKTNAME,
    url: SEITE_ADRESSE,
    applicationCategory: 'BusinessApplication',
    operatingSystem: Object.values(PLATTFORMEN).map((p) => p.system).join(', '),
    inLanguage: 'de',
    description: `${PRODUKTNAME} prüft die Probeabrechnung einer hausärztlichen Praxis auf dem eigenen Rechner: was zu streichen, nachzutragen oder zu prüfen ist.`,
    image: `${SEITE_ADRESSE}/bilder/pruefung.webp`,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'EUR',
      price: LIZENZ.preisMonat,
      priceSpecification: { '@type': 'UnitPriceSpecification', price: LIZENZ.preisMonat, priceCurrency: 'EUR', unitText: 'Monat', valueAddedTaxIncluded: false },
    },
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(strukturiert).replace(/</g, '\\u003c') }} />
      <section className="buehne">
        <div className="breite">
          <div>
            <h1>Die Probeabrechnung prüfen, bevor die KV es tut.</h1>
            <p className="unter">
              {PRODUKTNAME} liest die Probeabrechnung Ihrer Praxis und zeigt je Patient, was zu streichen, nachzutragen oder zu prüfen ist. Dazu sehen Sie, wie es um Vorhaltepauschale und Prüfzeiten steht — alles auf Ihrem Rechner. Die Abrechnungsdaten verlassen ihn nicht.
            </p>
            <div className="knoepfe">
              <a className="knopf haupt" href="#laden">
                {TESTTAGE} Tage kostenlos testen
              </a>
              {video ? (
                <a className="knopf leise" href="#video">
                  {"▶\uFE0E"} Video ansehen{dauertext(video.dauer) ? ` (${dauertext(video.dauer)})` : ''}
                </a>
              ) : (
                <a className="knopf leise" href="#funktionen">
                  Was es prüft
                </a>
              )}
            </div>
            <p className="klein">
              Für hausärztliche Praxen in allen {bezirke.length} KV-Bezirken · Windows und Mac · danach {preistext(LIZENZ.preisMonat)} im Monat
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

      {video ? (
        <section className="block grau" id="video">
          <div className="breite">
            <h2>{PRODUKTNAME} in {video.dauer && video.dauer < 90 ? `${Math.round(video.dauer)} Sekunden` : 'einem kurzen Video'}</h2>
            <p className="einleitung">Ein kurzer Rundgang durch das Programm.</p>
            <figure className="erklaervideo">
              <video
                controls
                playsInline
                preload="metadata"
                poster={video.hatBild ? bildAdresse(video.id) : undefined}
                width={video.breite ?? 1920}
                height={video.hoehe ?? 1080}
                aria-label={`Erklärvideo zu ${PRODUKTNAME}`}
              >
                {/* Ohne Vorschaubild zeigt #t=0.1 auf dem iPhone das erste Bild statt einer schwarzen Fläche. */}
                <source src={video.hatBild ? videoAdresse(video.id) : `${videoAdresse(video.id)}#t=0.1`} type="video/mp4" />
                Ihr Browser kann das Video nicht abspielen. <a href={videoAdresse(video.id)}>Video herunterladen</a>
              </video>
            </figure>
          </div>
        </section>
      ) : null}

      <section className="block" id="funktionen">
        <div className="breite">
          <h2>Was {PRODUKTNAME} für Sie tut</h2>
          <p className="einleitung">
            {bundesweit} bundeseinheitliche Regeln aus dem EBM {EBM_STAND} für jeden angebotenen KV-Bezirk, dazu die eigenen Regeln einer KV, wo sie hinterlegt sind ({bezirke.filter((r) => r.eigene > 0).map((r) => `${r.kurz}: ${r.eigene}`).join(', ')}) — von Hand abgeleitet, jede mit Fundstelle. Regeln einer KV gelten nie in einer anderen. Dazu die Vorhaltepauschale und die Prüfzeiten, gerechnet aus derselben Probeabrechnung.
          </p>
          <div className="arten">
            {ARTEN.map((art) => (
              <div key={art.titel} style={{ borderTopColor: art.farbe }}>
                <b>{art.titel}</b>
                <span>{art.text}</span>
              </div>
            ))}
          </div>
          <div className="zeigen">
            {REITER.map((r, i) => (
              <article className={i % 2 ? 'zeile umgekehrt' : 'zeile'} id={r.id} key={r.id}>
                <div className="zeiletext">
                  <h3>{r.titel}</h3>
                  <p>{r.text}</p>
                  <ul>
                    {r.punkte.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
                <figure className="fenster">
                  <a href={`/bilder/${r.bild}.webp`} target="_blank" rel="noopener" aria-label={`Bild „${r.titel}“ groß öffnen`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/bilder/${r.bild}.webp`} width={'breite' in r ? r.breite : 2560} height={'hoehe' in r ? r.hoehe : 1746} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" alt={'alt' in r ? r.alt : `Reiter „${r.titel}“ im Programm, mit einer erfundenen Praxis`} />
                  </a>
                </figure>
              </article>
            ))}
          </div>
          <p className="anmerkung-bild">Alle Bilder zeigen eine erfundene Praxis mit erfundenen Patienten.</p>
          <div className="spalten vier">
            {ALLTAG.map((k) => (
              <div className="kachel" key={k.titel}>
                <h3>{k.titel}</h3>
                <p>{k.text}</p>
              </div>
            ))}
          </div>
          {neu.length ? (
            <div className="neu" id="neu">
              <h3>Zuletzt hinzugekommen</h3>
              <ul>
                {neu.map((n) => (
                  <li key={n.kennung}>
                    <time dateTime={n.datum}>{tagesdatum(n.datum)}</time>
                    <span>{n.kurz}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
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
              <strong>Kein Upload, keine Cloud-KI, kein Server mit Patientendaten</strong>
              Das Fenster, das die Datei liest, hat technisch keine Verbindung nach außen. Auch der KI-Lotse rechnet auf Ihrem Rechner. Für die Lizenz meldet sich das Programm nur mit Ihrem Kundenkonto an.
            </div>
          </div>
          <div className="spalten zwei">
            <div className="kachel">
              <h3>Was den Rechner verlässt</h3>
              <ul>
                <li>Die Frage, ob es ein Update gibt — ohne Kennung, ohne Lizenz, ohne Daten.</li>
                <li>Die Anmeldung mit Ihrem Kundenkonto und der Abgleich der Lizenz — E-Mail-Adresse, Passwort und KV-Bezirk, keine Daten aus dem Programm.</li>
                <li>Einmal auf Knopfdruck: das Laden des Sprachmodells für den KI-Lotsen (rund 3 GB von unserem Server in der EU). Fragen und Antworten bleiben danach auf dem Rechner.</li>
                <li>Nur wenn Sie einen Fehler oder Wunsch senden: Ihre Beschreibung und, wenn Sie es nicht abwählen, ein Bild des Programmfensters, auf dem Namen, Patientennummern und Geburtsdaten abgedeckt sind. Sie sehen es vor dem Senden.</li>
              </ul>
            </div>
            <div className="kachel">
              <h3>Was auf dem Rechner bleibt</h3>
              <ul>
                <li>Die Probeabrechnungen als CON-Pakete mit allen Versionen — auf Wunsch gespeichert, mit dem Schlüssel Ihres Kundenkontos verschlüsselt, jederzeit löschbar.</li>
                <li>Ärzte mit LANR, die Angaben der Praxis für die Vorhaltepauschale, Ihre Einträge, Erledigt-Haken und Einstellungen.</li>
                <li>Alles, was Sie den KI-Lotsen fragen, und seine Antworten. Das Gespräch wird nicht gespeichert.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="block" id="laden">
        <div className="breite">
          <h2>Herunterladen und {TESTTAGE} Tage testen</h2>
          <p className="einleitung">
            Ohne Zahlungsdaten und ohne Abo — nur Praxis, Ihr Name mit LANR, E-Mail-Adresse und KV-Bezirk. Jede Ärztin und jeder Arzt bekommt ein eigenes Login. Sie bekommen gleich Ihre Zugangsdaten (auf der nächsten Seite und per E-Mail), melden sich beim ersten Start an und laden dann die Probeabrechnung aus Ihrer Praxissoftware.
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
              KV-Bezirk
              <select name="region" defaultValue="kvwl" required>
                {VERFUEGBARE_REGIONEN.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Ihr Name (Ärztin oder Arzt)
              <input type="text" name="name" required minLength={2} maxLength={120} autoComplete="name" placeholder="Dr. Anna Muster" />
            </label>
            <label>
              Ihre LANR
              <input type="text" name="lanr" required inputMode="numeric" pattern="[0-9 ]{9,13}" maxLength={13} autoComplete="off" placeholder="9 Ziffern" />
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
              Wir speichern Praxis, Ihren Namen, Ihre LANR, E-Mail-Adresse, KV-Bezirk und Zeitpunkt, um Ihr Testkonto einzurichten und Fragen zu beantworten. Ohne Kauf löschen wir die Angaben nach {TEST_AUFBEWAHRUNG_TAGE} Tagen. Mehr in der{' '}
              <a href="/datenschutz">Datenschutzerklärung</a>.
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
          <h2>Preis: eine Lizenz mit allem</h2>
          <p className="einleitung">
            Es gibt nur eine Lizenz, und sie enthält alles: jede Prüfung, jeden Reiter, den KI-Lotsen und alle Updates. Sie gilt für eine Ärztin oder einen Arzt (ein Login) und den KV-Bezirk der Praxis und ist monatlich kündbar. Nach dem Kauf ist die Lizenz beim nächsten Öffnen da — Sie melden sich einfach mit Ihren Zugangsdaten an, einen Schlüssel brauchen Sie nicht.
          </p>
          <Bezirkswahl zeigen={kasse !== null} regionen={VERFUEGBARE_REGIONEN.map(({ id, name, kurz }) => ({ id, name, kurz }))}>
            <div className="tarife eine">
              {TARIFE.map((t) => (
                <div className="tarif empfohlen" key={t.id}>
                  <div className="tarifkopf">
                    <h3>Lizenz {t.name}</h3>
                    <span className="marke-klein">alles enthalten</span>
                  </div>
                  <p className="preis">
                    <b>{preistext(t.preisMonat)}</b> je Monat
                  </p>
                  <p className="netto">
                    je Ärztin oder Arzt (ein Login) zzgl. USt., monatlich kündbar
                  </p>
                  <p className="fuer">{t.fuer}</p>
                  <ul>
                    {t.leistungen.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                  {kasse ? (
                    <Kaufknopf preis={kasse.preise.lizenz} token={kasse.clientToken} sandbox={kasse.sandbox} klasse="knopf haupt">
                      Lizenz kaufen
                    </Kaufknopf>
                  ) : (
                    <a className="knopf haupt" href={bestellen()}>
                      Lizenz anfragen
                    </a>
                  )}
                </div>
              ))}
            </div>
          </Bezirkswahl>
          <div className="spalten zwei">
            <div className="kachel">
              <h3>So funktioniert der KI-Lotse</h3>
              <p>
                In der Zifferneingabe erklärt der KI-Lotse, warum eine Ziffer vorgeschlagen wird, und beantwortet Fragen zum gewählten Patienten und Tag. Er stützt sich auf die Ergebnisse der Regelprüfung und den EBM und läuft mit einem Sprachmodell auf Ihrem Rechner, ohne Cloud. Das Modell laden Sie einmal auf Knopfdruck. Antworten können falsch sein; maßgeblich ist der Wortlaut des EBM.
              </p>
            </div>
            <div className="kachel">
              <h3>Gut zu wissen</h3>
              <ul>
                <li>{TESTTAGE} Tage kostenlos testen — mit allem, ohne Zahlungsdaten.</li>
                <li>Das Abo kann monatlich gekündigt werden. Ohne Kündigung verlängert es sich jeweils um einen Monat; die Verlängerung übernimmt das Programm von selbst.</li>
                <li>Bezahlung über Paddle, unseren Zahlungsanbieter — etwa per Karte oder PayPal. Paddle stellt die Rechnung mit ausgewiesener Umsatzsteuer.</li>
                <li>Regeln für alle {bezirke.length} KV-Bezirke: {bezirksnamen}.</li>
                <li>Läuft eine Lizenz aus, bleibt das Programm noch {KULANZTAGE} Tage nutzbar.</li>
              </ul>
            </div>
          </div>
          <p className="hinweis">
            Fragen zur Lizenz: <a href={`mailto:${LIZENZ_EMAIL}?subject=${encodeURIComponent(`${PRODUKTNAME}: Lizenz`)}`}>{LIZENZ_EMAIL}</a>. Es gelten die <a href="/agb">AGB</a>.
          </p>
        </div>
      </section>
    </>
  )
}
