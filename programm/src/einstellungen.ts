import {
  PROGRAMMREITER,
  SCHRIFTGROESSEN,
  SCHRIFT_TITEL,
  SPERRMINUTEN,
  bagVorschlag, hausaerzteVorschlag,
  leseEinstellungen,
  lesePraxisangaben,
  setzeSichtbar,
  sichtbareReiter,
  standardeinstellungen,
  verschiebe,
  type Programmeinstellungen,
  type Reiterkennung,
  type Schriftgroesse,
  type Sperrminuten,
} from '../../kern/kvabrechnung/programmoberflaeche'
import { aerztekarte } from './aerzte'
import { setzeRegion } from '../../kern/produkt/regionen'
import './bruecke'
import { h } from './dom'
import { k } from './konto'
import { entferneSprachmodell, holeSprachmodellStand, sprachmodellGroesse, sprachmodellStand } from './lotse'
import { ladeLizenz, lizenzkarte, lizenzpraxis, profilfelder } from './lizenz'
import { symbol } from './seitenleiste'

/**
 * Die Einstellungen des Programms: Reiter (Reihenfolge, Ausblenden,
 * Startansicht), Darstellung, Praxis (KV-Bezirk, Fachgruppe), Ärzte mit LANR (`aerzte.ts`), Lizenz, Updates und die Daten auf diesem
 * Rechner. Gespeichert in `einstellungen.json` im Datenordner — sie überstehen
 * Schließen und Updates.
 */

const ERSATZSPEICHER = 'ziffernlotse.einstellungen'

export const e = {
  werte: standardeinstellungen(),
  update: null as null | 'sucht' | 'neuer' | 'aktuell' | 'unerreichbar',
  ordner: null as string | null,
  hakenFrage: false,
  paketFrage: false,
  standardFrage: false,
  praxisFehler: null as string | null,
  modellFrage: false,
  modellLoescht: false,
  modellAbgefragt: false,
}

/** Schriftgröße und Breite der Leiste wirken über Kennzeichen am Wurzelelement (stil.css). */
export function wendeDarstellungAn(): void {
  document.documentElement.dataset.schrift = e.werte.schrift
  // Impfziffern, Kontaktkennzeichen und Suche gelten für den eingestellten KV-Bezirk.
  setzeRegion(e.werte.profil.region)
}

/** Bis Dezember 2026 trug man diese Angaben im Reiter „Vorhaltepauschale“ ein (localStorage). */
const ALTE_PRAXISANGABEN = 'ziffernlotse.vorhaltepauschale'

export async function ladeEinstellungen(): Promise<void> {
  let roh: unknown = null
  try {
    roh = window.ziffernlotse ? await window.ziffernlotse.einstellungen.lade() : JSON.parse(localStorage.getItem(ERSATZSPEICHER) ?? 'null')
    e.werte = leseEinstellungen(roh)
  } catch {
    e.werte = standardeinstellungen()
  }
  wendeDarstellungAn()
  // Einmal: Was die Praxis früher im Reiter angegeben hatte, gilt jetzt in den Einstellungen.
  try {
    const alt = localStorage.getItem(ALTE_PRAXISANGABEN)
    if (alt !== null) {
      if (!(roh && typeof roh === 'object' && 'praxisangaben' in roh)) aendereEinstellungen({ ...e.werte, praxisangaben: lesePraxisangaben(JSON.parse(alt)) })
      localStorage.removeItem(ALTE_PRAXISANGABEN)
    }
  } catch {
    // Dann bleibt es beim Standard; die Angaben lassen sich in den Einstellungen eintragen.
  }
}

export function aendereEinstellungen(neu: Programmeinstellungen): void {
  if (neu === e.werte) return
  e.werte = neu
  wendeDarstellungAn()
  try {
    if (window.ziffernlotse) void window.ziffernlotse.einstellungen.speichere(neu).catch(() => {})
    else localStorage.setItem(ERSATZSPEICHER, JSON.stringify(neu))
  } catch {
    // Ohne Speicher gelten die Einstellungen, bis das Programm schließt.
  }
}

export interface Einstellungsumfeld {
  zeichne: (fokus?: string) => void
  /** Wie viele LANR im jüngsten Quartal der aktiven Version Leistungen haben (0 ohne Version) — für den Vorschlag bei den Hausärzten. */
  lanrInDatei: number
  version: string
  regeln: number
  /** Wie viele Erledigt-Haken gespeichert sind — und wie man sie löscht. */
  erledigt: number
  loescheErledigt: () => void
  /** EBM-Fassung in diesem Programm: „4/2026" und der Tag, an dem die KBV sie erzeugt hat. */
  ebm: { stand: string; erstellt: string }
  /** Wie viele Probeabrechnungen gerade geladen sind — und was die Einstellung dazu auslöst. */
  abrechnungen: number
  speichereAbrechnungen: () => void
  vergissAbrechnungen: () => void
  loescheAbrechnungen: () => void
  /** Nach einem anderen KV-Bezirk oder einer anderen Fachgruppe gelten andere Regeln: neu prüfen. */
  profilGeaendert: () => void
  geheZu: (id: Reiterkennung) => void
  /** Die Neuerungen der installierten Fassung noch einmal zeigen (samt Tour); `null`, wenn es keine gibt. */
  zeigeNeuerungen: (() => void) | null
}

function karte(titel: string, hinweis: string, ...inhalt: (Node | null)[]): HTMLElement {
  return h('section', { class: 'karte' }, h('h2', {}, titel), h('p', { class: 'hinweis' }, hinweis), ...inhalt)
}

function schalter(id: string, an: boolean, titel: string, unter: string, aendere: (an: boolean) => void, gesperrt = false): HTMLElement {
  return h(
    'label',
    { class: 'schalter' },
    h('input', { id, type: 'checkbox', role: 'switch', checked: an, disabled: gesperrt, change: (ereignis) => aendere((ereignis.target as HTMLInputElement).checked) }),
    h('span', {}, titel, h('small', {}, unter))
  )
}

/**
 * Das Sprachmodell des KI-Lotsen löschen — nur, wenn es (ganz oder teilweise) auf dem Rechner liegt. Es gilt für
 * alle Kundenkonten auf diesem Rechner; danach bietet der KI-Lotse in der Zifferneingabe wieder das Herunterladen an.
 */
function sprachmodellkarte(zeichne: (fokus?: string) => void): HTMLElement | null {
  if (!window.ziffernlotse) return null
  const stand = sprachmodellStand()
  if (!stand) {
    // Die Einstellungen können vor der Zifferneingabe offen sein: den Stand einmal holen.
    if (!e.modellAbgefragt) {
      e.modellAbgefragt = true
      void holeSprachmodellStand().then((s) => s && zeichne())
    }
    return null
  }
  if (stand.geladen <= 0 && !e.modellLoescht) return null
  const groesse = sprachmodellGroesse(stand.zustand === 'bereit' ? stand.gesamt : stand.geladen)
  const lage = stand.zustand === 'bereit' ? `Das Sprachmodell liegt auf diesem Rechner (${groesse}).` : stand.zustand === 'laedt' ? 'Das Sprachmodell wird gerade heruntergeladen.' : `Ein Teil des Sprachmodells liegt auf diesem Rechner (${groesse}).`
  return karte(
    'KI-Lotse',
    `${lage} Löschen gibt den Speicherplatz frei — für alle Kundenkonten auf diesem Rechner. Der KI-Lotse in der Zifferneingabe bietet danach wieder das Herunterladen an.`,
    e.modellFrage
      ? h(
          'div',
          { class: 'leiste unten rueckfrage' },
          h('span', {}, `Sprachmodell (${sprachmodellGroesse(stand.gesamt)}) von diesem Rechner löschen?${stand.zustand === 'laedt' ? ' Der laufende Download wird abgebrochen.' : ''} Ein laufendes Gespräch mit dem KI-Lotsen endet.`),
          h(
            'button',
            {
              id: 'sprachmodell-ja',
              class: 'knopf gefahr',
              disabled: e.modellLoescht,
              click: () => {
                e.modellLoescht = true
                zeichne()
                void entferneSprachmodell()
                  .catch(() => {})
                  .finally(() => {
                    e.modellLoescht = false
                    e.modellFrage = false
                    zeichne()
                  })
              },
            },
            e.modellLoescht ? 'Löscht …' : 'Ja, löschen'
          ),
          h(
            'button',
            {
              class: 'knopf',
              disabled: e.modellLoescht,
              click: () => {
                e.modellFrage = false
                zeichne('sprachmodell-entfernen')
              },
            },
            'Abbrechen'
          )
        )
      : h(
          'div',
          { class: 'leiste unten' },
          h(
            'button',
            {
              id: 'sprachmodell-entfernen',
              class: 'knopf',
              click: () => {
                e.modellFrage = true
                zeichne('sprachmodell-ja')
              },
            },
            'Sprachmodell entfernen'
          )
        )
  )
}

export function einstellungsansicht(u: Einstellungsumfeld): HTMLElement[] {
  const setze = (neu: Programmeinstellungen, fokus?: string) => {
    aendereEinstellungen(neu)
    u.zeichne(fokus)
  }
  const sichtbar = sichtbareReiter(e.werte)
  const vorschlag = hausaerzteVorschlag(e.werte.praxisangaben, u.lanrInDatei)

  // ── Reiter ──
  const reihen = h('ol', { class: 'reiterliste' })
  e.werte.reihenfolge.forEach((id, platz) => {
    const r = PROGRAMMREITER.find((x) => x.id === id)!
    const an = sichtbar.includes(id)
    reihen.append(
      h(
        'li',
        { class: an ? '' : 'aus' },
        h('span', { class: 'bild' }, symbol(id)),
        h('span', { class: 'was' }, h('b', {}, r.titel), h('span', {}, r.hinweis)),
        h('button', { id: `hoch-${id}`, class: 'knopf klein', 'aria-label': `${r.titel} nach oben`, disabled: platz === 0, click: () => setze(verschiebe(e.werte, id, -1), platz - 1 === 0 ? `runter-${id}` : `hoch-${id}`) }, '↑'),
        h('button', { id: `runter-${id}`, class: 'knopf klein', 'aria-label': `${r.titel} nach unten`, disabled: platz === e.werte.reihenfolge.length - 1, click: () => setze(verschiebe(e.werte, id, 1), platz + 1 === e.werte.reihenfolge.length - 1 ? `hoch-${id}` : `runter-${id}`) }, '↓'),
        h(
          'label',
          { class: 'zeigen' },
          h('input', { id: `zeigen-${id}`, type: 'checkbox', checked: an, disabled: an && sichtbar.length === 1, 'aria-label': `${r.titel} in der Seitenleiste zeigen`, change: (ereignis) => setze(setzeSichtbar(e.werte, id, (ereignis.target as HTMLInputElement).checked), `zeigen-${id}`) }),
          'Zeigen'
        )
      )
    )
  })
  const start = h('select', { id: 'startreiter', 'aria-label': 'Beim Start öffnen', change: (ereignis) => setze({ ...e.werte, start: (ereignis.target as HTMLSelectElement).value as Reiterkennung | 'zuletzt' }, 'startreiter') }, h('option', { value: 'zuletzt', selected: e.werte.start === 'zuletzt' }, 'Zuletzt benutzter Reiter'))
  for (const id of sichtbar) start.append(h('option', { value: id, selected: e.werte.start === id }, PROGRAMMREITER.find((x) => x.id === id)!.titel))

  // ── Darstellung ──
  const schrift = h('div', { class: 'leiste', role: 'group', 'aria-label': 'Schriftgröße' })
  for (const s of SCHRIFTGROESSEN) schrift.append(h('button', { id: `schrift-${s}`, class: 'knopf', 'aria-pressed': String(e.werte.schrift === s), click: () => setze({ ...e.werte, schrift: s as Schriftgroesse }, `schrift-${s}`) }, SCHRIFT_TITEL[s]))

  // ── Updates ──
  const updatetext = { sucht: 'Suche …', neuer: 'Es gibt eine neuere Fassung — oben erscheint die Leiste „Update verfügbar“.', aktuell: 'Das Programm ist auf dem neuesten Stand.', unerreichbar: 'Der Dienst für Updates ist nicht erreichbar. Besteht eine Internetverbindung?' }

  const [titel, reiter, darstellung, praxis, arzt, lizenz, sicherheit, updates, ...rest] = [
    h('div', { class: 'seitentitel' }, h('h1', {}, 'Einstellungen'), h('p', { class: 'fuss' }, 'Gelten für dieses Programm auf diesem Rechner und bleiben über Updates erhalten.')),
    karte(
      'Reiter',
      'Reihenfolge in der Seitenleiste ändern, Reiter ausblenden und festlegen, womit das Programm öffnet.',
      reihen,
      h('div', { class: 'leiste unten' }, h('label', { class: 'beschriftung', for: 'startreiter' }, 'Beim Start öffnen'), start)
    ),
    karte(
      'Darstellung',
      'Wie das Programm aussieht.',
      h('div', { class: 'leiste' }, h('span', { class: 'beschriftung' }, 'Schriftgröße'), schrift),
      schalter('schmal', e.werte.schmal, 'Seitenleiste schmal', 'Nur Symbole — mehr Platz für den Inhalt. Geht auch über den Pfeil unten in der Leiste.', (an) => setze({ ...e.werte, schmal: an }, 'schmal'))
    ),
    karte(
      'Praxis',
      'Danach richtet sich, welche Regeln gelten: Der EBM gilt überall, Impf- und DMP-Ziffern regelt jede KV selbst.',
      h(
        'div',
        { class: 'feldzeile' },
        h('label', { class: 'beschriftung', for: 'praxisname' }, 'Name der Praxis'),
        h('input', { id: 'praxisname', type: 'text', maxlength: 80, autocomplete: 'off', value: e.werte.praxisname, placeholder: lizenzpraxis() ? `${lizenzpraxis()} (aus der Lizenz)` : 'steht in der Seitenleiste', change: (ereignis) => setze({ ...e.werte, praxisname: (ereignis.target as HTMLInputElement).value.trim().slice(0, 80) }, 'praxisname') })
      ),
      h(
        'div',
        { class: 'feldzeile' },
        h('label', { class: 'beschriftung', for: 'praxis-hausaerzte' }, 'Hausärztinnen und Hausärzte'),
        h('input', {
          id: 'praxis-hausaerzte',
          type: 'number',
          min: '1',
          max: '50',
          step: '0.5',
          value: String(e.werte.praxisangaben.hausaerzte),
          change: (ereignis) => {
            const wert = Number((ereignis.target as HTMLInputElement).value)
            e.praxisFehler = Number.isFinite(wert) && wert >= 1 && wert <= 50 ? null : 'Bitte eine Zahl von 1 bis 50 eintragen (halbe Stellen gehen, z. B. 1,5).'
            // Wer hier selbst eine Zahl einträgt, hat entschieden — auch die 1 gilt dann als bestätigt.
            if (!e.praxisFehler) setze({ ...e.werte, praxisangaben: lesePraxisangaben({ ...e.werte.praxisangaben, hausaerzte: wert, hausaerzteBestaetigt: true }) }, 'praxis-hausaerzte')
            else u.zeichne('praxis-hausaerzte')
          },
        })
      ),
      e.praxisFehler ? h('p', { class: 'fehler', role: 'alert', id: 'praxis-fehler' }, e.praxisFehler) : null,
      vorschlag !== null
        ? h(
            'div',
            { class: 'warnung leiste', id: 'hausaerzte-vorschlag', role: 'status' },
            h('span', {}, `In der aktiven Version haben ${vorschlag.toLocaleString('de-DE')} LANR Leistungen, eingetragen ist 1. Mit 1 rechnet die Vorhaltepauschale alle Fälle der Praxis auf einen Hausarzt. Halbe Stellen zählen halb (z. B. 2,5).`),
            h('button', { class: 'knopf', id: 'hausaerzte-uebernehmen', click: () => setze({ ...e.werte, praxisangaben: lesePraxisangaben({ ...e.werte.praxisangaben, hausaerzte: vorschlag }) }, 'praxis-hausaerzte') }, `${vorschlag.toLocaleString('de-DE')} übernehmen`),
            h('button', { class: 'knopf', id: 'hausaerzte-lassen', click: () => setze({ ...e.werte, praxisangaben: lesePraxisangaben({ ...e.werte.praxisangaben, hausaerzteBestaetigt: true }) }, 'praxis-hausaerzte') }, 'Bei 1 lassen')
          )
        : null,
      h('p', { class: 'fuss oben' }, 'Für die Vorhaltepauschale: Fallzahl je Hausarzt. Die beiden Angaben darunter zählen dort als Kriterien.'),
      schalter('praxis-bag', e.werte.praxisangaben.bag, 'Fachgleiche (Teil-)BAG oder angestellte Hausärzte', 'Dann gilt die Zusammenarbeit als erfüllt, auch ohne die 99305 (Qualitätszirkel).', (an) => setze({ ...e.werte, praxisangaben: { ...e.werte.praxisangaben, bag: an } }, 'praxis-bag')),
      bagVorschlag(e.werte.praxisangaben, u.lanrInDatei)
        ? h(
            'div',
            { class: 'warnung leiste', id: 'bag-vorschlag', role: 'status' },
            h('span', {}, `In der aktiven Version haben ${u.lanrInDatei.toLocaleString('de-DE')} LANR Leistungen. Arbeiten sie als fachgleiche BAG oder angestellt zusammen, gilt das Kriterium „Zusammenarbeit“ der Vorhaltepauschale als erfüllt.`),
            h('button', { class: 'knopf', id: 'bag-uebernehmen', click: () => setze({ ...e.werte, praxisangaben: lesePraxisangaben({ ...e.werte.praxisangaben, bag: true }) }, 'praxis-bag') }, 'Haken setzen'),
            h('button', { class: 'knopf', id: 'bag-lassen', click: () => setze({ ...e.werte, praxisangaben: lesePraxisangaben({ ...e.werte.praxisangaben, bagBestaetigt: true }) }, 'praxis-bag') }, 'Trifft nicht zu')
          )
        : null,
      schalter('praxis-sprechzeiten', e.werte.praxisangaben.sprechzeiten, 'Die Praxis bietet die geforderten Sprechzeiten an', 'Personenbezogene Sprechzeiten, gemeldet im Mitgliederportal der KVWL.', (an) => setze({ ...e.werte, praxisangaben: { ...e.werte.praxisangaben, sprechzeiten: an } }, 'praxis-sprechzeiten')),
      profilfelder(e.werte.profil, (profil, fokus) => {
        aendereEinstellungen({ ...e.werte, profil })
        u.profilGeaendert()
        // Eine Lizenz gilt je KV-Bezirk — der Stand kann sich mit dem Bezirk ändern.
        void ladeLizenz().then(() => u.zeichne(fokus))
      })
    ),
    aerztekarte(u.zeichne),
    lizenzkarte(u.zeichne),
    karte(
      'Sicherheit',
      'Beim Öffnen und nach einer Pause erscheint die Willkommensmaske: Ohne Passwort ist nichts zu sehen. Das schützt die Patientendaten, wenn jemand anderes an den Rechner kommt.',
      h(
        'div',
        { class: 'leiste unten' },
        h('label', { class: 'beschriftung', for: 'sperre-minuten' }, 'Automatisch sperren nach'),
        h(
          'select',
          { id: 'sperre-minuten', change: (ereignis) => setze({ ...e.werte, sperreMinuten: Number((ereignis.target as HTMLSelectElement).value) as Sperrminuten }, 'sperre-minuten') },
          ...SPERRMINUTEN.map((m) => h('option', { value: String(m), selected: e.werte.sperreMinuten === m }, m === 1 ? '1 Minute ohne Eingabe' : `${m} Minuten ohne Eingabe`))
        )
      ),
      h('p', { class: 'fuss oben' }, 'Auch wenn der Rechner gesperrt wird oder in den Ruhezustand geht, sperrt das Programm. Ihre Arbeit bleibt dabei erhalten.')
    ),
    karte(
      'Updates',
      `Installiert ist die Fassung ${u.version} mit ${u.regeln} Regeln und dem EBM ${u.ebm.stand} (Fassung der KBV vom ${u.ebm.erstellt}). Das Programm fragt bei jedem Start und zweimal am Tag nach einer neueren. Bringt sie einen neuen EBM mit, lädt es sie beim Start von selbst und meldet es danach.`,
      h(
        'div',
        { class: 'leiste unten' },
        h(
          'button',
          {
            id: 'update-suchen',
            class: 'knopf',
            disabled: e.update === 'sucht' || !window.ziffernlotse,
            click: () => {
              e.update = 'sucht'
              u.zeichne()
              void (window.ziffernlotse?.programm.sucheAktualisierung() ?? Promise.resolve('unerreichbar' as const))
                .catch(() => 'unerreichbar' as const)
                .then((stand) => {
                  e.update = stand
                  u.zeichne('update-suchen')
                })
            },
          },
          'Nach Updates suchen'
        ),
        u.zeigeNeuerungen ? h('button', { id: 'neuerungen-zeigen', class: 'knopf', click: u.zeigeNeuerungen }, 'Neuerungen ansehen') : null,
        e.update ? h('span', { class: 'fuss', role: 'status' }, updatetext[e.update]) : null
      )
    ),
    ...[sprachmodellkarte(u.zeichne)].filter((karte): karte is HTMLElement => karte !== null),
    karte(
      'Daten auf diesem Rechner',
      'Die Probeabrechnung wird nur hier gelesen und ausgewertet und verlässt den Rechner nicht. Gespeichert sind die Erledigt-Haken der Prüfung (je Version), die Einträge der Zifferneingabe, diese Einstellungen — und, wenn eingeschaltet, die CON-Pakete aus dem Dateiupload. Nur die CON-Pakete enthalten Patientendaten. Nach außen geht nur die Frage nach einer neueren Fassung (ohne Daten), die Anmeldung mit dem Kundenkonto beim Öffnen und alle sechs Stunden der Abgleich der Lizenz (E-Mail, Passwort beim Öffnen, KV-Bezirk — keine Patientendaten), und, wenn Sie den KI-Lotsen einrichten, einmal der Download seines Sprachmodells. Der KI-Lotse selbst rechnet auf diesem Rechner.',
      schalter(
        'abrechnungen-speichern',
        e.werte.abrechnungenSpeichern,
        'Probeabrechnungen auf diesem Rechner speichern',
        `Die hochgeladenen CON-Pakete (alle Versionen) bleiben im Datenordner und sind beim nächsten Start wieder da. Sie enthalten Namen, Geburtsdaten und Diagnosen: ${k.stand?.verschluesselt ? 'Sie liegen verschlüsselt mit einem Schlüssel Ihres Kundenkontos da und lassen sich nur mit Ihrem Passwort öffnen.' : 'Unter Windows liegen sie mit dem Schutz des Benutzerkontos verschlüsselt, unter macOS schützt sie die Verschlüsselung der Festplatte (FileVault) — bitte prüfen, dass sie eingeschaltet ist.'} Ausschalten löscht die gespeicherten Dateien sofort; die Versionen gelten dann, bis das Programm schließt.`,
        (an) => {
          aendereEinstellungen({ ...e.werte, abrechnungenSpeichern: an })
          if (an) u.speichereAbrechnungen()
          else u.vergissAbrechnungen()
          u.zeichne('abrechnungen-speichern')
        },
        !window.ziffernlotse
      ),
      h(
        'div',
        { class: 'leiste unten' },
        h(
          'button',
          {
            class: 'knopf',
            disabled: !window.ziffernlotse,
            click: () => {
              void window.ziffernlotse?.programm.oeffneDatenordner().then((antwort) => {
                e.ordner = antwort.ok ? null : 'Der Datenordner ließ sich nicht öffnen.'
                if (e.ordner) u.zeichne()
              })
            },
          },
          'Datenordner öffnen'
        ),
        h('button', { class: 'knopf', click: () => u.geheZu('ziffern') }, 'Zifferneingabe: Werte zurücksetzen …'),
        h(
          'button',
          {
            id: 'abrechnungen-loeschen',
            class: 'knopf',
            disabled: u.abrechnungen === 0 || e.paketFrage,
            click: () => {
              e.paketFrage = true
              u.zeichne('pakete-ja')
            },
          },
          `Alle CON-Pakete entfernen (${u.abrechnungen} ${u.abrechnungen === 1 ? 'Version' : 'Versionen'})`
        ),
        e.hakenFrage
          ? null
          : h(
              'button',
              {
                id: 'haken-loeschen',
                class: 'knopf',
                disabled: u.erledigt === 0,
                click: () => {
                  e.hakenFrage = true
                  u.zeichne('haken-ja')
                },
              },
              `Erledigt-Haken der aktiven Version löschen (${u.erledigt.toLocaleString('de-DE')})`
            )
      ),
      e.hakenFrage
        ? h(
            'div',
            { class: 'leiste unten rueckfrage' },
            h('span', {}, `${u.erledigt.toLocaleString('de-DE')} Erledigt-Haken löschen? Die Hinweise gelten danach wieder als offen.`),
            h(
              'button',
              {
                id: 'haken-ja',
                class: 'knopf gefahr',
                click: () => {
                  u.loescheErledigt()
                  e.hakenFrage = false
                  u.zeichne()
                },
              },
              'Ja, löschen'
            ),
            h(
              'button',
              {
                class: 'knopf',
                click: () => {
                  e.hakenFrage = false
                  u.zeichne('haken-loeschen')
                },
              },
              'Abbrechen'
            )
          )
        : null,
      e.paketFrage
        ? h(
            'div',
            { class: 'leiste unten rueckfrage' },
            h('span', {}, `Alle ${u.abrechnungen} Versionen samt Dateien und Haken von diesem Rechner entfernen? Das lässt sich nicht rückgängig machen.`),
            h(
              'button',
              {
                id: 'pakete-ja',
                class: 'knopf gefahr',
                click: () => {
                  u.loescheAbrechnungen()
                  e.paketFrage = false
                  u.zeichne()
                },
              },
              'Ja, alle entfernen'
            ),
            h(
              'button',
              {
                class: 'knopf',
                click: () => {
                  e.paketFrage = false
                  u.zeichne('abrechnungen-loeschen')
                },
              },
              'Abbrechen'
            )
          )
        : null,
      e.ordner ? h('p', { class: 'fehler' }, e.ordner) : null
    ),
    karte(
      'Auf Standard zurücksetzen',
      'Stellt Reihenfolge, Startansicht und Darstellung wieder her. Praxis, Lizenz, Einträge und Haken bleiben.',
      h(
        'div',
        { class: 'leiste unten' },
        h(
          'button',
          {
            id: 'standard',
            class: 'knopf',
            click: () => setze({ ...standardeinstellungen(), zuletzt: e.werte.zuletzt, ebmGesehen: e.werte.ebmGesehen, profil: e.werte.profil, praxisname: e.werte.praxisname, praxisangaben: e.werte.praxisangaben, eingerichtet: e.werte.eingerichtet }, 'standard'),
          },
          'Einstellungen zurücksetzen'
        )
      )
    ),
  ]
  const standard = rest.pop()!
  const daten = rest.pop()!
  // Zuerst, was die Praxis einmal einträgt und was Geld oder Daten betrifft; Aussehen und Reiter zuletzt. `rest` ist die Karte des KI-Lotsen, wenn es sie gibt.
  const karten = [praxis, arzt, lizenz, sicherheit, daten, updates, ...rest, darstellung, reiter, standard]
  // Sprungleiste: Die Seite ist lang — ein Klick bringt die Karte in den Blick.
  const sprung = h(
    'nav',
    { class: 'leiste sprungleiste', id: 'einstellungen-sprung', 'aria-label': 'Abschnitte' },
    ...karten.map((k) => h('button', { class: 'knopf klein', click: () => k.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, k.querySelector('h2')?.textContent ?? ''))
  )
  return [titel, sprung, ...karten]
}
