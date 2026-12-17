import {
  PAKETQUARTALE,
  VERGLEICHSART_TITEL,
  filterePakete,
  filtereVergleich,
  zeitraeume,
  zeitraumText,
  type ConPaket,
  type Paketfilter,
  type Sortierfeld,
  type Sortierung,
  type Vergleichsart,
  type Vergleichsfilter,
} from '../../kern/kvabrechnung/conpaket'
import { KATEGORIEN, KATEGORIE_UEBERSCHRIFT } from '../../kern/kvabrechnung/konfiguration'
import { quartalAlsText } from '../../kern/kvabrechnung/quartal'
import type { Hinweiskategorie } from '../../kern/kvabrechnung/typen'
import type { Paketstand, Versionsvergleich } from './bruecke'
import { h } from './dom'

/**
 * Der Reiter „Dateiupload": CON-Pakete hochladen, die Versionen sehen,
 * eine zur Prüfung aktivieren und zwei vergleichen.
 *
 * Geprüft, gespeichert und verglichen wird im Hauptprozess (`pakete.cjs`);
 * die Regeln dafür stehen in `kern/kvabrechnung/conpaket.ts`. Löschen gibt es
 * hier bewusst nicht — alte Versionen bleiben vollständig erhalten.
 */

export interface Uploadumgebung {
  stand: Paketstand | null
  zeichne: (fokus?: string) => void
  /** Nach Upload, Aktivierung oder Vergleich: Stand und aktive Version neu laden. */
  neuLaden: () => Promise<void>
  zurPruefung: () => void
}

const u = {
  /** Ausgewählte, noch nicht hochgeladene Dateien. */
  auswahl: [] as File[],
  kommentar: '',
  aktivieren: true,
  laedt: false,
  fehler: null as { meldung: string; fehler: string[] } | null,
  erfolg: null as string | null,
  filter: {} as Paketfilter,
  /** Die Filterzeile von Hand eingeblendet (bei wenigen Versionen steht sie sonst nicht da). */
  filterGezeigt: false,
  sortierung: { feld: 'hochgeladen', richtung: 'ab' } as Sortierung,
  /** Versionen, deren Dateien aufgeklappt sind. */
  offen: new Set<string>(),
  /** Version, deren Kommentar gerade bearbeitet wird. */
  bearbeitet: null as string | null,
  basis: '',
  neu: '',
  vergleicht: false,
  vergleich: null as Versionsvergleich | null,
  vergleichsfehler: null as string | null,
  vergleichsfilter: {} as Vergleichsfilter,
  alleZeilen: false,
}

const ZEILEN_ZUERST = 200

const datumUhrzeit = (iso: string) => {
  const d = new Date(iso)
  return `${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}, ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`
}
const groesse = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('de-DE')} KB`)

/** „aktiv" oder „archiviert" als Marke. */
export function statusmarke(p: ConPaket): HTMLElement {
  return h('span', { class: `rolle${p.status === 'aktiv' ? ' prueft' : ''}` }, p.status === 'aktiv' ? 'aktiv' : 'archiviert')
}

export function paketdatum(p: ConPaket): string {
  return datumUhrzeit(p.hochgeladen)
}

async function hochladen(umgebung: Uploadumgebung): Promise<void> {
  const bruecke = window.ziffernlotse
  if (!bruecke || u.laedt) return
  u.laedt = true
  u.fehler = null
  u.erfolg = null
  umgebung.zeichne()
  try {
    const dateien = await Promise.all(u.auswahl.map(async (f) => ({ name: f.name, geaendert: f.lastModified, daten: new Uint8Array(await f.arrayBuffer()) })))
    const antwort = await bruecke.pakete.hochladen({ dateien, kommentar: u.kommentar, aktivieren: u.aktivieren })
    if (!antwort.ok) {
      u.fehler = { meldung: antwort.meldung, fehler: antwort.fehler }
    } else {
      u.auswahl = []
      u.kommentar = ''
      u.erfolg = `${antwort.paket.bezeichnung} ist gespeichert${antwort.paket.status === 'aktiv' ? ' und aktiv — die Prüfung läuft jetzt gegen diese Version.' : ' (archiviert). Mit „Zur Prüfung aktivieren“ wird sie zur Grundlage der Prüfung.'}`
      await umgebung.neuLaden()
    }
  } catch {
    u.fehler = { meldung: 'Die Dateien ließen sich nicht lesen.', fehler: [] }
  }
  u.laedt = false
  umgebung.zeichne()
}

async function aktiviere(umgebung: Uploadumgebung, p: ConPaket): Promise<void> {
  const antwort = await window.ziffernlotse?.pakete.aktiviere(p.id)
  if (!antwort) return
  if (!antwort.ok) u.fehler = { meldung: antwort.meldung, fehler: [] }
  else u.erfolg = `${p.bezeichnung} ist jetzt aktiv. Die bisher aktive Version ist archiviert.`
  await umgebung.neuLaden()
  umgebung.zeichne()
}

async function vergleiche(umgebung: Uploadumgebung): Promise<void> {
  const bruecke = window.ziffernlotse
  if (!bruecke || !u.basis || !u.neu) return
  u.vergleicht = true
  u.vergleichsfehler = null
  u.vergleich = null
  umgebung.zeichne()
  const antwort = await bruecke.pakete.vergleiche(u.basis, u.neu).catch(() => ({ ok: false as const, meldung: 'Der Vergleich ist gescheitert.' }))
  u.vergleicht = false
  if (antwort.ok) {
    u.vergleich = antwort
    u.vergleichsfilter = {}
    u.alleZeilen = false
    // Übernommene Haken gelten auch in der Prüfung, wenn die neue Version die aktive ist.
    if (antwort.uebernommen > 0) await umgebung.neuLaden()
  } else u.vergleichsfehler = antwort.meldung
  umgebung.zeichne()
}

// ── Upload ───────────────────────────────────────────────────────────────────

export function uploadkarte(umgebung: Uploadumgebung): HTMLElement {
  const nimm = (liste: FileList | null | undefined) => {
    if (!liste || liste.length === 0) return
    // Dieselbe Datei zweimal gewählt: einmal behalten.
    const neu = [...liste].filter((f) => !u.auswahl.some((a) => a.name === f.name && a.size === f.size && a.lastModified === f.lastModified))
    u.auswahl = [...u.auswahl, ...neu]
    u.fehler = null
    u.erfolg = null
    umgebung.zeichne()
  }
  const feld = h('input', {
    type: 'file',
    id: 'con-dateien',
    multiple: true,
    accept: '.con,.CON',
    hidden: true,
    'aria-label': 'CON-Dateien auswählen',
    change: (e) => {
      const ziel = e.target as HTMLInputElement
      nimm(ziel.files)
      ziel.value = ''
    },
  })
  const ablage = h(
    'div',
    {
      class: 'ablage',
      dragover: (e) => {
        e.preventDefault()
        ablage.classList.add('zieht')
      },
      dragleave: () => ablage.classList.remove('zieht'),
      drop: (e) => {
        e.preventDefault()
        ablage.classList.remove('zieht')
        if (!u.laedt) nimm((e as DragEvent).dataTransfer?.files)
      },
    },
    h('p', {}, u.laedt ? 'Prüfe und speichere …' : `Die ${PAKETQUARTALE} .con-Dateien der letzten ${PAKETQUARTALE} Quartale aus InterARZT hierher ziehen oder auswählen — mehrere auf einmal.`),
    feld,
    h('button', { class: 'knopf', disabled: u.laedt, click: () => feld.click() }, u.auswahl.length > 0 ? 'Weitere Dateien wählen' : 'Dateien auswählen')
  )

  const karte = h(
    'section',
    { class: 'karte dateien' },
    h('h2', {}, 'Neues CON-Paket hochladen'),
    h('p', { class: 'hinweis' }, `Ein Paket sind genau ${PAKETQUARTALE} aufeinanderfolgende Quartale, jedes einmal. Geprüft wird das jüngste; die drei davor sind die Vorgeschichte für Chronikerpauschale, Vorsorge-Fristen und Krankheitsfall. Jeder Upload wird eine neue Version — ältere bleiben erhalten.`),
    ablage
  )

  if (u.auswahl.length > 0) {
    karte.append(
      h(
        'ul',
        { class: 'auswahlliste', 'aria-label': 'Ausgewählte Dateien' },
        ...u.auswahl.map((f, i) =>
          h(
            'li',
            {},
            h('span', { class: 'dateiname' }, f.name),
            h('span', { class: 'fuss' }, groesse(f.size)),
            h(
              'button',
              {
                class: 'knopf klein',
                'aria-label': `${f.name} aus der Auswahl nehmen`,
                title: 'Aus der Auswahl nehmen',
                disabled: u.laedt,
                click: () => {
                  u.auswahl = u.auswahl.filter((_, j) => j !== i)
                  umgebung.zeichne()
                },
              },
              '✕'
            )
          )
        )
      ),
      h(
        'div',
        { class: 'leiste' },
        h('input', {
          type: 'text',
          id: 'paket-kommentar',
          class: 'kommentarfeld',
          maxlength: 300,
          placeholder: 'Kommentar (optional), z. B. „nach Korrektur Liste vom 05.12.“',
          'aria-label': 'Kommentar zur Version',
          value: u.kommentar,
          input: (e) => {
            u.kommentar = (e.target as HTMLInputElement).value
          },
        }),
        h(
          'label',
          { class: 'schalter' },
          h('input', {
            type: 'checkbox',
            id: 'paket-aktivieren',
            checked: u.aktivieren,
            change: (e) => {
              u.aktivieren = (e.target as HTMLInputElement).checked
            },
          }),
          'Danach gleich zur Prüfung aktivieren'
        )
      ),
      h(
        'div',
        { class: 'leiste' },
        h('button', { id: 'paket-hochladen', class: 'knopf haupt', disabled: u.laedt, click: () => void hochladen(umgebung) }, `${u.auswahl.length} ${u.auswahl.length === 1 ? 'Datei' : 'Dateien'} als neue Version hochladen`),
        h(
          'button',
          {
            class: 'knopf',
            disabled: u.laedt,
            click: () => {
              u.auswahl = []
              u.fehler = null
              umgebung.zeichne()
            },
          },
          'Auswahl leeren'
        )
      )
    )
  }

  if (u.fehler) {
    const kasten = h('div', { class: 'fehler', role: 'alert', id: 'upload-fehler' }, h('strong', {}, 'Das CON-Paket wurde nicht gespeichert.'))
    const gruende = u.fehler.fehler.length > 0 ? u.fehler.fehler : [u.fehler.meldung.replace(/^Das CON-Paket wurde nicht gespeichert\.\s*/, '')]
    kasten.append(h('ul', {}, ...gruende.map((g) => h('li', {}, g))))
    karte.append(kasten)
  }
  if (u.erfolg) karte.append(h('p', { class: 'erfolg', role: 'status', id: 'upload-erfolg' }, u.erfolg))
  if (umgebung.stand && !umgebung.stand.speichert) karte.append(h('p', { class: 'fuss oben' }, '„Probeabrechnungen speichern“ ist in den Einstellungen ausgeschaltet: Die Versionen gelten, bis das Programm schließt.'))
  return karte
}

// ── Versionsliste ────────────────────────────────────────────────────────────

/** Ab so vielen Versionen steht die Filterzeile von selbst da. */
const FILTER_AB = 6

function versionsliste(umgebung: Uploadumgebung): HTMLElement {
  const pakete = umgebung.stand?.pakete ?? []
  const karte = h('section', { class: 'karte versionen' }, h('h2', {}, `Versionen (${pakete.length})`))
  if (pakete.length === 0) {
    karte.append(h('p', { class: 'hinweis' }, 'Noch keine Version. Die erste hochgeladene wird automatisch aktiv.'))
    return karte
  }
  karte.append(h('p', { class: 'hinweis' }, 'Genau eine Version ist aktiv — gegen sie laufen alle Prüfungen. Aktivieren archiviert die bisherige; gelöscht wird nichts.'))

  const filter = u.filter
  const setze = (neu: Partial<Paketfilter>, fokus?: string) => {
    u.filter = { ...u.filter, ...neu }
    umgebung.zeichne(fokus)
  }
  // Mit wenigen Versionen sieht man alle auf einen Blick: Die Filter stehen erst ab FILTER_AB Versionen da, vorher auf Wunsch.
  const filterNoetig = pakete.length >= FILTER_AB || u.filterGezeigt || Object.values(filter).some(Boolean)
  karte.append(
    filterNoetig
      ? h(
      'div',
      { class: 'leiste filter', role: 'group', 'aria-label': 'Versionen filtern' },
      h(
        'select',
        { id: 'filter-zeitraum', 'aria-label': 'Quartalszeitraum', change: (e) => setze({ zeitraum: (e.target as HTMLSelectElement).value || undefined }) },
        h('option', { value: '' }, 'Alle Quartalszeiträume'),
        ...zeitraeume(pakete).map((z) => h('option', { value: z.wert, selected: filter.zeitraum === z.wert }, z.text))
      ),
      h(
        'span',
        { class: 'datumsfilter', role: 'group', 'aria-label': 'Uploadzeitraum' },
        h('span', { class: 'beschriftung' }, 'Upload'),
        h('input', { type: 'date', id: 'filter-upload-von', 'aria-label': 'Upload ab', value: filter.uploadVon ?? '', change: (e) => setze({ uploadVon: (e.target as HTMLInputElement).value || undefined }, 'filter-upload-von') }),
        h('span', { 'aria-hidden': 'true' }, '–'),
        h('input', { type: 'date', id: 'filter-upload-bis', 'aria-label': 'Upload bis', value: filter.uploadBis ?? '', change: (e) => setze({ uploadBis: (e.target as HTMLInputElement).value || undefined }, 'filter-upload-bis') })
      ),
      h(
        'select',
        { id: 'filter-status', 'aria-label': 'Status', change: (e) => setze({ status: ((e.target as HTMLSelectElement).value || undefined) as Paketfilter['status'] }) },
        h('option', { value: '' }, 'Alle Status'),
        h('option', { value: 'aktiv', selected: filter.status === 'aktiv' }, 'aktiv'),
        h('option', { value: 'archiviert', selected: filter.status === 'archiviert' }, 'archiviert')
      ),
      h('input', { type: 'search', id: 'filter-text', placeholder: 'Bezeichnung, Kommentar, Dateiname', 'aria-label': 'Freitext', value: filter.text ?? '', input: (e) => setze({ text: (e.target as HTMLInputElement).value }, 'filter-text') }),
      Object.values(filter).some(Boolean) && h('button', { class: 'knopf klein', click: () => setze({ zeitraum: undefined, uploadVon: undefined, uploadBis: undefined, status: undefined, text: '' }) }, 'Filter aufheben')
    )
      : h(
          'button',
          {
            class: 'textknopf',
            id: 'filter-zeigen',
            click: () => {
              u.filterGezeigt = true
              umgebung.zeichne('filter-text')
            },
          },
          'Versionen filtern'
        )
  )

  const gezeigt = filterePakete(pakete, filter, u.sortierung)
  const kopf = (feld: Sortierfeld, titel: string, klasse = '') => {
    const aktiv = u.sortierung.feld === feld
    return h(
      'th',
      { class: klasse, 'aria-sort': aktiv ? (u.sortierung.richtung === 'auf' ? 'ascending' : 'descending') : undefined },
      h(
        'button',
        {
          class: 'sortierknopf',
          title: `Nach ${titel} sortieren`,
          click: () => {
            u.sortierung = { feld, richtung: aktiv && u.sortierung.richtung === 'ab' ? 'auf' : aktiv ? 'ab' : feld === 'bezeichnung' ? 'auf' : 'ab' }
            umgebung.zeichne()
          },
        },
        titel,
        aktiv ? (u.sortierung.richtung === 'auf' ? ' ▲' : ' ▼') : ''
      )
    )
  }

  const tabelle = h(
    'table',
    { class: 'versionstabelle' },
    h('thead', {}, h('tr', {}, kopf('bezeichnung', 'Bezeichnung', 'v-name'), kopf('zeitraum', 'Quartalszeitraum', 'v-zeitraum'), kopf('hochgeladen', 'Uploaddatum', 'v-datum'), kopf('status', 'Status', 'v-status'), h('th', { class: 'v-kommentar' }, 'Kommentar'), h('th', { class: 'v-aktion' }, ''))),
    h('tbody', {})
  )
  const rumpf = tabelle.tBodies[0]
  for (const p of gezeigt) {
    const offen = u.offen.has(p.id)
    rumpf.append(
      h(
        'tr',
        { class: p.status === 'aktiv' ? 'aktiv' : '', 'data-paket': p.id },
        h(
          'td',
          {},
          h(
            'button',
            {
              class: 'textknopf bezeichnung',
              'aria-expanded': String(offen),
              title: 'Dateien dieser Version zeigen',
              click: () => {
                if (offen) u.offen.delete(p.id)
                else u.offen.add(p.id)
                umgebung.zeichne()
              },
            },
            `${offen ? '▾' : '▸'} ${p.bezeichnung}`
          )
        ),
        h('td', {}, zeitraumText(p.von, p.bis)),
        h('td', {}, datumUhrzeit(p.hochgeladen)),
        h('td', {}, statusmarke(p)),
        h(
          'td',
          { class: 'kommentar', title: p.kommentar },
          u.bearbeitet === p.id ? kommentarfeld(umgebung, p) : p.kommentar || h('span', { class: 'fuss' }, '—'),
          u.bearbeitet === p.id
            ? null
            : h(
                'button',
                {
                  class: 'knopf klein',
                  title: 'Kommentar bearbeiten',
                  'aria-label': `Kommentar zu ${p.bezeichnung} bearbeiten`,
                  click: () => {
                    u.bearbeitet = p.id
                    umgebung.zeichne(`kommentar-${p.id}`)
                  },
                },
                '✎'
              )
        ),
        h(
          'td',
          { class: 'aktionen' },
          p.status === 'aktiv'
            ? h('button', { class: 'knopf klein', click: umgebung.zurPruefung }, 'Zur Prüfung')
            : h('button', { class: 'knopf klein haupt', 'data-aktion': 'aktivieren', click: () => void aktiviere(umgebung, p) }, 'Zur Prüfung aktivieren')
        )
      )
    )
    if (offen) {
      rumpf.append(
        h(
          'tr',
          { class: 'paketdateien' },
          h(
            'td',
            { colspan: 6 },
            h('p', { class: 'fuss' }, `Hochgeladen am ${datumUhrzeit(p.hochgeladen)} von ${p.hochgeladenVon || 'unbekannt'}${p.uebernommen ? ' · aus den bisher gespeicherten Probeabrechnungen übernommen' : ''}`),
            h(
              'table',
              {},
              h('thead', {}, h('tr', {}, h('th', { class: 'b-quartal' }, 'Quartal'), h('th', {}, 'Dateiname'), h('th', {}, 'BSNR'), h('th', { class: 'zahl' }, 'Größe'), h('th', {}, 'Prüfsumme (SHA-256)'))),
              h(
                'tbody',
                {},
                ...p.dateien.map((d) =>
                  h(
                    'tr',
                    {},
                    h('td', {}, h('b', {}, quartalAlsText(d.quartal))),
                    h('td', { class: 'dateiname', title: d.name }, d.name),
                    h('td', {}, d.bsnr ?? '—'),
                    h('td', { class: 'zahl' }, groesse(d.groesse)),
                    h('td', { class: 'pruefsumme', title: d.pruefsumme }, `${d.pruefsumme.slice(0, 16)}…`)
                  )
                )
              )
            )
          )
        )
      )
    }
  }
  karte.append(tabelle)
  if (gezeigt.length === 0) karte.append(h('p', { class: 'leer' }, 'Keine Version passt zu den Filtern.'))
  return karte
}

function kommentarfeld(umgebung: Uploadumgebung, p: ConPaket): HTMLElement {
  const speichere = async (feld: HTMLInputElement) => {
    u.bearbeitet = null
    await window.ziffernlotse?.pakete.kommentiere(p.id, feld.value)
    await umgebung.neuLaden()
    umgebung.zeichne()
  }
  const feld: HTMLInputElement = h('input', {
    type: 'text',
    id: `kommentar-${p.id}`,
    maxlength: 300,
    value: p.kommentar,
    'aria-label': `Kommentar zu ${p.bezeichnung}`,
    keydown: (e) => {
      const taste = (e as KeyboardEvent).key
      if (taste === 'Enter') void speichere(feld)
      if (taste === 'Escape') {
        u.bearbeitet = null
        umgebung.zeichne()
      }
    },
  })
  return h('span', { class: 'kommentarbearbeitung' }, feld, h('button', { class: 'knopf klein haupt', click: () => void speichere(feld) }, 'Sichern'))
}

// ── Vergleich ────────────────────────────────────────────────────────────────

function vergleichskarte(umgebung: Uploadumgebung): HTMLElement | null {
  const pakete = [...(umgebung.stand?.pakete ?? [])].sort((a, b) => b.nummer - a.nummer)
  if (pakete.length < 2) return null
  // Vorschlag: neu = die aktive (oder die jüngste), Basis = die Version davor.
  const ids = pakete.map((p) => p.id)
  if (!ids.includes(u.neu)) u.neu = umgebung.stand?.aktiv ?? pakete[0].id
  if (!ids.includes(u.basis) || u.basis === u.neu) u.basis = pakete.find((p) => p.id !== u.neu && p.nummer < (pakete.find((x) => x.id === u.neu)?.nummer ?? 0))?.id ?? pakete.find((p) => p.id !== u.neu)!.id

  const wahl = (id: string, titel: string, wert: string, setze: (v: string) => void) =>
    h(
      'label',
      { class: 'wahl' },
      h('span', { class: 'beschriftung' }, titel),
      h(
        'select',
        {
          id,
          change: (e) => {
            setze((e.target as HTMLSelectElement).value)
            u.vergleich = null
            umgebung.zeichne()
          },
        },
        ...pakete.map((p) => h('option', { value: p.id, selected: p.id === wert }, `${p.bezeichnung}${p.status === 'aktiv' ? ' (aktiv)' : ''}`))
      )
    )

  const karte = h(
    'section',
    { class: 'karte vergleich', id: 'vergleich' },
    h('h2', {}, 'Versionen vergleichen'),
    h('p', { class: 'hinweis' }, 'Eine bereits abgearbeitete Basis-Version gegen eine neue: Was ist behoben, was weiterhin offen, was neu? Bei „weiterhin offen“ wird der Haken „erledigt“ aus der Basis in die neue Version übernommen.'),
    h(
      'div',
      { class: 'leiste' },
      wahl('vergleich-basis', 'Basis (abgearbeitet)', u.basis, (v) => (u.basis = v)),
      wahl('vergleich-neu', 'Neue Version', u.neu, (v) => (u.neu = v)),
      h('button', { id: 'vergleichen', class: 'knopf haupt', disabled: u.vergleicht || u.basis === u.neu, click: () => void vergleiche(umgebung) }, u.vergleicht ? 'Vergleiche …' : 'Vergleichen')
    )
  )
  if (u.basis === u.neu) karte.append(h('p', { class: 'warnung' }, 'Bitte zwei verschiedene Versionen wählen.'))
  if (u.vergleichsfehler) karte.append(h('p', { class: 'fehler', role: 'alert' }, u.vergleichsfehler))
  const v = u.vergleich
  if (!v) return karte

  karte.append(h('p', { class: 'fuss oben' }, `${v.basis.bezeichnung} → ${v.neu.bezeichnung}`))
  if (v.hinweis) karte.append(h('p', { class: 'warnung' }, v.hinweis))
  const arten: Vergleichsart[] = ['behoben', 'weiterhin', 'neu']
  karte.append(
    h(
      'div',
      { class: 'kacheln drei', role: 'group', 'aria-label': 'Nach Ergebnis filtern', id: 'vergleich-zusammenfassung' },
      ...arten.map((a) =>
        h(
          'button',
          {
            class: `kachel vergleich-${a}${u.vergleichsfilter.art && u.vergleichsfilter.art !== a ? ' blass' : ''}`,
            'aria-pressed': String(u.vergleichsfilter.art === a),
            'data-art': a,
            click: () => {
              u.vergleichsfilter = { ...u.vergleichsfilter, art: u.vergleichsfilter.art === a ? undefined : a }
              umgebung.zeichne()
            },
          },
          h('span', { class: 'titel' }, VERGLEICHSART_TITEL[a]),
          h('span', { class: 'zahl' }, v.zusammenfassung[a].toLocaleString('de-DE')),
          h('span', { class: 'betrag' }, a === 'behoben' ? 'nur in der Basis' : a === 'weiterhin' ? 'in beiden' : 'nur in der neuen Version')
        )
      )
    )
  )
  if (v.uebernommen > 0) karte.append(h('p', { class: 'erfolg flach', role: 'status' }, `${v.uebernommen.toLocaleString('de-DE')} Haken „erledigt“ aus der Basis in ${v.neu.bezeichnung} übernommen.`))

  const f = u.vergleichsfilter
  const setze = (neu: Partial<Vergleichsfilter>, fokus?: string) => {
    u.vergleichsfilter = { ...u.vergleichsfilter, ...neu }
    umgebung.zeichne(fokus)
  }
  karte.append(
    h(
      'div',
      { class: 'leiste' },
      h(
        'select',
        { id: 'vergleich-status', 'aria-label': 'Bearbeitungsstatus', change: (e) => setze({ status: ((e.target as HTMLSelectElement).value || undefined) as Vergleichsfilter['status'] }) },
        h('option', { value: '' }, 'Offen und erledigt'),
        h('option', { value: 'offen', selected: f.status === 'offen' }, 'Nur offen'),
        h('option', { value: 'erledigt', selected: f.status === 'erledigt' }, 'Nur erledigt')
      ),
      h(
        'select',
        { id: 'vergleich-kategorie', 'aria-label': 'Art des Befunds', change: (e) => setze({ kategorie: ((e.target as HTMLSelectElement).value || undefined) as Hinweiskategorie | undefined }) },
        h('option', { value: '' }, 'Alle Arten'),
        ...KATEGORIEN.map((k) => h('option', { value: k, selected: f.kategorie === k }, KATEGORIE_UEBERSCHRIFT[k]))
      ),
      h('input', { type: 'search', id: 'vergleich-text', 'data-geheim': true, placeholder: 'Patientennummer, Name, Ziffer', 'aria-label': 'Im Vergleich suchen', value: f.text ?? '', input: (e) => setze({ text: (e.target as HTMLInputElement).value }, 'vergleich-text') })
    )
  )

  const zeilen = filtereVergleich(v.zeilen, f)
  const gezeigt = u.alleZeilen ? zeilen : zeilen.slice(0, ZEILEN_ZUERST)
  const liste = h(
    'table',
    { class: 'vergleichstabelle', id: 'vergleich-liste' },
    h('thead', {}, h('tr', {}, h('th', { class: 'g-ergebnis' }, 'Ergebnis'), h('th', { class: 'g-ziffer' }, 'Ziffer'), h('th', { class: 'g-person' }, 'Patient'), h('th', {}, 'Befund'), h('th', { class: 'g-status' }, 'Status'))),
    h(
      'tbody',
      {},
      ...gezeigt.map((z) =>
        h(
          'tr',
          { 'data-art': z.art },
          h('td', {}, h('span', { class: `rolle vergleich-${z.art}` }, VERGLEICHSART_TITEL[z.art])),
          h('td', {}, h('span', { class: `ziffer ${z.befund.kategorie}` }, z.befund.gop)),
          h('td', { 'data-geheim': true, title: z.befund.person ?? '' }, z.befund.person ?? ''),
          h('td', { class: 'befundtext', title: z.befund.text ?? '' }, z.befund.text ?? z.befund.regel),
          h('td', {}, z.erledigt ? (z.art === 'weiterhin' && z.erledigtBasis ? 'erledigt (aus Basis)' : 'erledigt') : 'offen')
        )
      )
    )
  )
  karte.append(h('p', { class: 'fuss oben' }, `${zeilen.length.toLocaleString('de-DE')} von ${v.zeilen.length.toLocaleString('de-DE')} Befunden`), liste)
  if (zeilen.length === 0) karte.append(h('p', { class: 'leer' }, 'Kein Befund passt zu den Filtern.'))
  if (!u.alleZeilen && zeilen.length > ZEILEN_ZUERST) {
    karte.append(
      h(
        'button',
        {
          class: 'mehr',
          click: () => {
            u.alleZeilen = true
            umgebung.zeichne()
          },
        },
        `Alle ${zeilen.length.toLocaleString('de-DE')} anzeigen`
      )
    )
  }
  return karte
}

export function dateiuploadAnsicht(umgebung: Uploadumgebung): HTMLElement[] {
  if (!window.ziffernlotse) return [h('p', { class: 'karte' }, 'Der Dateiupload braucht das Programm auf diesem Rechner.')]
  return [uploadkarte(umgebung), versionsliste(umgebung), vergleichskarte(umgebung)].filter((x): x is HTMLElement => x !== null)
}

/** Nach „Alle CON-Pakete entfernen" in den Einstellungen. */
export function vergissVergleich(): void {
  u.vergleich = null
  u.basis = ''
  u.neu = ''
  u.offen.clear()
}
