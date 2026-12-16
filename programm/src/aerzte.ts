import { MAX_AERZTE, UMFANG_TITEL, VERSORGUNGSUMFAENGE, erzeugeAerztequelle, lanrleiste, pruefeLanr, type Arztfeld } from '../../kern/kvabrechnung/arztnummer'
import type { Reiterkennung } from '../../kern/kvabrechnung/programmoberflaeche'
import './bruecke'
import { h } from './dom'
import { k as konto } from './konto'

/**
 * Der Arzt mit LANR im Fenster — ein Login, ein Arzt.
 *
 * Mit Kundenkonto kommen Name, LANR und Versorgungsauftrag aus dem Konto
 * (eingetragen im Admin-Bereich, `programm/konto.cjs`); die Einstellungen
 * zeigen sie nur an. Jede weitere Ärztin und jeder weitere Arzt der Praxis
 * meldet sich mit einem eigenen Konto an — mit eigenen, getrennten Daten.
 * Nur ein Bau ohne Dienst (Entwicklung, Proben) trägt den einen Arzt in den
 * Einstellungen ein (`einstellungen.json` über `window.ziffernlotse.aerzte`).
 * Jeder Reiter, der eine LANR zeigt, liest sie aus `quelle` und zeichnet bei
 * einer Änderung sofort neu; oben steht dort die Leiste `lanrleisteElement`.
 */

/** Kommt der Arzt aus dem Kundenkonto (statt aus den Einstellungen)? */
export const arztAusKonto = (): boolean => konto.stand?.dienst === true

/** Der angemeldete Arzt — für die Zeile rechts oben. `null` ohne Anmeldung oder ohne Eintrag. */
export function angemeldeterArzt(): { name: string; lanr: string } | null {
  const a = quelle.aerzte()[0]
  return a ? { name: a.name, lanr: a.lanr } : null
}

const ERSATZSPEICHER = 'ziffernlotse.aerzte'

export const quelle = erzeugeAerztequelle({
  lade: async () => (window.ziffernlotse ? window.ziffernlotse.aerzte.lade() : JSON.parse(localStorage.getItem(ERSATZSPEICHER) ?? 'null')),
  speichere: async (aerzte) => {
    if (window.ziffernlotse) return window.ziffernlotse.aerzte.speichere(aerzte)
    localStorage.setItem(ERSATZSPEICHER, JSON.stringify(aerzte))
    return { ok: true }
  },
})

/** Einmal beim Start: laden und auf Änderungen aus dem Hauptprozess hören. */
export async function ladeAerzte(): Promise<void> {
  await quelle.lade()
  window.ziffernlotse?.aerzte.beiAenderung((roh) => quelle.uebernimm(roh))
}

// ── Karte in den Einstellungen ──────────────────────────────────────────────

/** Was gerade getippt, aber (noch) nicht gespeichert ist — überlebt das Neuzeichnen. */
const k = {
  neu: { name: '', lanr: '', umfang: '1' },
  /** Eine abgelehnte Änderung an einer bestehenden Zeile: Sie bleibt sichtbar, mit Meldung. */
  zeile: null as null | { stelle: number; name: string; lanr: string; umfang: string },
  fehler: null as null | { stelle: number | 'neu'; feld?: Arztfeld; meldung: string },
  gespeichert: null as string | null,
}

/** Prüft die LANR schon beim Tippen und sagt, was nicht stimmt — gespeichert wird erst mit „Hinzufügen“ bzw. beim Verlassen des Feldes. */
function livepruefung(feld: HTMLInputElement, ausgabe: HTMLElement): void {
  const wert = feld.value.replace(/\s+/g, '')
  if (wert.length < 9 && /^\d*$/.test(wert)) {
    ausgabe.textContent = wert ? `${wert.length} von 9 Ziffern` : ''
    ausgabe.className = 'lanr-live'
    feld.removeAttribute('aria-invalid')
    return
  }
  const p = pruefeLanr(wert)
  ausgabe.textContent = p.ok ? `Gültig · Arztnummer ${p.arztnummer}, Prüfziffer ${p.pruefziffer}, Fachgruppe ${p.fachgruppe}` : p.meldung
  ausgabe.className = p.ok ? 'lanr-live gut' : 'lanr-live falsch'
  if (p.ok) feld.removeAttribute('aria-invalid')
  else feld.setAttribute('aria-invalid', 'true')
}

/** Mit Kundenkonto: der Arzt dieses Logins — nur zum Ansehen. */
function kontoarztkarte(zeichne: (fokus?: string) => void): HTMLElement {
  const a = quelle.aerzte()[0] ?? null
  const p = a ? pruefeLanr(a.lanr) : null
  const email = konto.stand?.email ?? ''
  const abgleich = h(
    'button',
    {
      class: 'knopf klein',
      id: 'arzt-abgleichen',
      click: async () => {
        k.gespeichert = 'Frage beim Anbieter nach …'
        zeichne('arzt-abgleichen')
        const r = await window.ziffernlotse?.konto.abgleichen().catch(() => ({ erreicht: false }))
        await ladeAerzteNeu()
        k.gespeichert = r?.erreicht ? (quelle.aerzte().length ? 'Abgeglichen.' : 'Abgeglichen — im Konto ist noch kein Arzt eingetragen.') : 'Der Anbieter ist gerade nicht erreichbar.'
        zeichne('arzt-abgleichen')
      },
    },
    'Jetzt abgleichen'
  )
  return h(
    'section',
    { class: 'karte aerzte', id: 'aerzte' },
    h('h2', {}, 'Arzt dieses Logins'),
    a
      ? h(
          'dl',
          { class: 'kontoarzt', id: 'kontoarzt' },
          h('dt', {}, 'Name'),
          h('dd', { id: 'kontoarzt-name' }, a.name),
          h('dt', {}, 'LANR'),
          h('dd', { id: 'kontoarzt-lanr', class: 'mono' }, a.lanr, p?.ok ? h('small', {}, ` · Fachgruppe ${p.fachgruppe}`) : null),
          h('dt', {}, 'Versorgungsauftrag'),
          h('dd', { id: 'kontoarzt-umfang' }, UMFANG_TITEL[String(a.umfang)])
        )
      : h('p', { class: 'lanr-leer', id: 'aerzte-leer', role: 'alert' }, 'Für dieses Konto ist noch kein Arzt mit LANR hinterlegt. Bitte wenden Sie sich an den Anbieter — sobald er eingetragen ist, übernimmt das Programm ihn beim nächsten Abgleich.'),
    h(
      'p',
      { class: 'hinweis' },
      `Jedes Login gehört genau einer Ärztin oder einem Arzt${email ? ` (hier: ${email})` : ''}. Name, LANR und Versorgungsauftrag kommen aus dem Kundenkonto und gelten in allen Reitern; ändern kann sie der Anbieter. Weitere Ärztinnen und Ärzte der Praxis melden sich mit einem eigenen Konto an — ihre Daten bleiben getrennt.`
    ),
    h('div', { class: 'knoepfe' }, abgleich),
    k.gespeichert ? h('p', { class: 'fuss', role: 'status', id: 'aerzte-gespeichert' }, k.gespeichert) : null
  )
}

/** Den Arzt noch einmal vom Hauptprozess holen (nach einem Abgleich). */
async function ladeAerzteNeu(): Promise<void> {
  const vorher = JSON.stringify(quelle.aerzte())
  const roh = await window.ziffernlotse?.aerzte.lade().catch(() => null)
  if (JSON.stringify(roh ?? []) !== vorher) quelle.uebernimm(roh ?? [])
}

export function aerztekarte(zeichne: (fokus?: string) => void): HTMLElement {
  if (arztAusKonto()) return kontoarztkarte(zeichne)
  const aerzte = quelle.aerzte()
  const setze = async (liste: unknown[], stelle: number | 'neu', fokus?: string) => {
    const antwort = await quelle.setze(liste)
    if (antwort.ok) {
      k.fehler = null
      k.zeile = null
      k.gespeichert = 'Gespeichert. Alle Reiter verwenden den neuen Stand.'
      if (stelle === 'neu') k.neu = { name: '', lanr: '', umfang: '1' }
    } else {
      k.fehler = { stelle: antwort.stelle === undefined ? stelle : stelle === 'neu' ? 'neu' : antwort.stelle, feld: antwort.feld, meldung: antwort.meldung }
      k.gespeichert = null
    }
    zeichne(fokus)
  }

  const zeilen = aerzte.map((a, i) => {
    const sicht = k.zeile?.stelle === i ? k.zeile : { stelle: i, name: a.name, lanr: a.lanr, umfang: String(a.umfang) }
    const fehler = k.fehler?.stelle === i ? k.fehler : null
    const aendere = (feld: 'name' | 'lanr' | 'umfang') => (ereignis: Event) => {
      const wert = (ereignis.target as HTMLInputElement | HTMLSelectElement).value
      const neu = { name: sicht.name, lanr: sicht.lanr, umfang: sicht.umfang, [feld]: wert }
      k.zeile = { stelle: i, ...neu }
      void setze(aerzte.map((x, j) => (j === i ? { ...neu, umfang: Number(neu.umfang) } : x)), i, `arzt-${feld}-${i}`)
    }
    const live = h('small', { class: 'lanr-live', id: `arzt-lanr-${i}-pruefung`, 'aria-live': 'polite' })
    return h(
      'li',
      { class: fehler ? 'arzt falsch' : 'arzt', 'data-lanr': a.lanr },
      h('label', { class: 'beschriftung', for: `arzt-name-${i}` }, 'Name'),
      h('input', { id: `arzt-name-${i}`, type: 'text', maxlength: 80, autocomplete: 'off', value: sicht.name, 'aria-invalid': fehler?.feld === 'name' ? 'true' : undefined, change: aendere('name') }),
      h('label', { class: 'beschriftung', for: `arzt-lanr-${i}` }, 'LANR'),
      h('input', {
        id: `arzt-lanr-${i}`,
        type: 'text',
        inputmode: 'numeric',
        maxlength: 13,
        autocomplete: 'off',
        spellcheck: 'false',
        value: sicht.lanr,
        'aria-invalid': fehler?.feld === 'lanr' ? 'true' : undefined,
        'aria-describedby': `arzt-lanr-${i}-pruefung`,
        input: (ereignis) => livepruefung(ereignis.target as HTMLInputElement, live),
        change: aendere('lanr'),
      }),
      umfangwahl(`arzt-umfang-${i}`, sicht.umfang, aendere('umfang')),
      h('button', { id: `arzt-entfernen-${i}`, class: 'knopf klein', 'aria-label': `${a.name} entfernen`, click: () => void setze(aerzte.filter((_, j) => j !== i), i, aerzte.length > 1 ? 'arzt-neu-name' : 'arzt-neu-name') }, 'Entfernen'),
      live,
      fehler ? h('p', { class: 'fehler flach', role: 'alert', id: `arzt-fehler-${i}` }, fehler.meldung) : null
    )
  })

  // Ein Login, ein Arzt: Ist er eingetragen, gibt es kein Feld für einen zweiten.
  const neuFehler = k.fehler?.stelle === 'neu' ? k.fehler : null
  const neuLive = h('small', { class: 'lanr-live', id: 'arzt-neu-pruefung', 'aria-live': 'polite' })
  const hinzufuegen = () => void setze([...aerzte, { ...k.neu, umfang: Number(k.neu.umfang) }], 'neu', 'arzt-neu-name')

  return h(
    'section',
    { class: 'karte aerzte', id: 'aerzte' },
    h('h2', {}, 'Arzt'),
    h('p', { class: 'hinweis' }, 'Name und lebenslange Arztnummer (LANR) der Ärztin oder des Arztes, der mit diesem Programm arbeitet — genau einer. Nur hier eingetragen — alle Reiter lesen sie von hier und übernehmen eine Änderung sofort. Die LANR hat 9 Ziffern: Arztnummer (Stellen 1–6), Prüfziffer (7), Fachgruppe (8–9). Der Versorgungsauftrag bestimmt die Quartalsgrenze der Prüfzeiten.'),
    aerzte.length ? h('ol', { class: 'aerzteliste', id: 'aerzteliste' }, ...zeilen) : h('p', { class: 'lanr-leer', id: 'aerzte-leer' }, 'Noch niemand eingetragen.'),
    aerzte.length >= MAX_AERZTE ? null : h(
      'form',
      {
        class: neuFehler ? 'arzt neu falsch' : 'arzt neu',
        id: 'arzt-neu',
        submit: (ereignis) => {
          ereignis.preventDefault()
          hinzufuegen()
        },
      },
      h('label', { class: 'beschriftung', for: 'arzt-neu-name' }, 'Name'),
      h('input', { id: 'arzt-neu-name', type: 'text', maxlength: 80, autocomplete: 'off', placeholder: 'z. B. Dr. Anna Beispiel', value: k.neu.name, 'aria-invalid': neuFehler?.feld === 'name' ? 'true' : undefined, input: (ereignis) => (k.neu.name = (ereignis.target as HTMLInputElement).value) }),
      h('label', { class: 'beschriftung', for: 'arzt-neu-lanr' }, 'LANR'),
      h('input', {
        id: 'arzt-neu-lanr',
        type: 'text',
        inputmode: 'numeric',
        maxlength: 13,
        autocomplete: 'off',
        spellcheck: 'false',
        placeholder: '9 Ziffern',
        value: k.neu.lanr,
        'aria-invalid': neuFehler?.feld === 'lanr' ? 'true' : undefined,
        'aria-describedby': 'arzt-neu-pruefung',
        input: (ereignis) => {
          k.neu.lanr = (ereignis.target as HTMLInputElement).value
          livepruefung(ereignis.target as HTMLInputElement, neuLive)
        },
      }),
      umfangwahl('arzt-neu-umfang', k.neu.umfang, (ereignis) => (k.neu.umfang = (ereignis.target as HTMLSelectElement).value)),
      h('button', { id: 'arzt-hinzufuegen', class: 'knopf haupt', type: 'submit' }, 'Hinzufügen'),
      neuLive,
      neuFehler ? h('p', { class: 'fehler flach', role: 'alert', id: 'arzt-fehler-neu' }, neuFehler.meldung) : null
    ),
    k.gespeichert && !k.fehler ? h('p', { class: 'fuss', role: 'status', id: 'aerzte-gespeichert' }, k.gespeichert) : null
  )
}

/** Auswahl des Versorgungsauftrags (voll, drei Viertel, halb). */
function umfangwahl(id: string, wert: string, aendere: (ereignis: Event) => void): HTMLElement {
  return h(
    'label',
    { class: 'umfang' },
    h('span', { class: 'beschriftung' }, 'Versorgungsauftrag'),
    h('select', { id, change: aendere }, ...VERSORGUNGSUMFAENGE.map((u) => h('option', { value: String(u), selected: String(u) === wert }, UMFANG_TITEL[String(u)])))
  )
}

/** Vergisst Entwürfe und Meldungen, wenn die Einstellungen verlassen werden. */
export function vergissEntwuerfe(): void {
  k.zeile = null
  k.fehler = null
  k.gespeichert = null
}

// ── Leiste in den Reitern ───────────────────────────────────────────────────

/**
 * Der Arzt dieses Logins, oben im Reiter. Ist er eingetragen, ist es
 * eine schlichte Zeile in der Bezugsleiste (`oberflaeche.ts`); fehlt er,
 * ein gut sichtbarer Hinweis mit Knopf. Wozu der Reiter die LANR braucht, steht
 * im Tooltip — sichtbar nur, wenn etwas zu tun ist.
 */
export function lanrleisteElement(reiter: Reiterkennung, inDatei: Iterable<string>, zuDenEinstellungen: () => void): HTMLElement {
  const l = lanrleiste(quelle.aerzte(), reiter, inDatei)
  // Andere Ärzte der Praxis in derselben Datei: Die Prüfung sieht sie (Regeln je Behandlungsfall der Praxis), Auswertungen je Arzt nicht.
  const unbekannt =
    l.unbekannt.length && !l.fehlt
      ? h(
          'small',
          { class: 'unbekannt', id: 'lanr-unbekannt' },
          `In der aktiven Version ${l.unbekannt.length === 1 ? 'steht auch eine andere LANR' : `stehen auch ${l.unbekannt.length} andere LANR`} (${l.unbekannt.join(', ')}). Prüfzeiten und Zifferneingabe zählen nur die LANR dieses Logins.`
        )
      : null
  if (!l.fehlt) {
    return h(
      'div',
      { class: 'bezug-zeile lanrleiste', id: 'lanr-leiste', role: 'status', 'data-reiter': reiter, title: l.zweck },
      h('span', { class: 'was' }, h('span', { id: 'lanr-text' }, l.text), unbekannt),
      h('button', { class: 'textknopf', id: 'lanr-zu-einstellungen', click: zuDenEinstellungen }, l.link)
    )
  }
  return h(
    'div',
    { class: 'lanrleiste fehlt', id: 'lanr-leiste', role: 'alert', 'data-reiter': reiter },
    h('span', { class: 'zeichen', 'aria-hidden': 'true' }, '!'),
    h('div', { class: 'was' }, h('strong', { id: 'lanr-text' }, l.text), h('small', {}, l.zweck), unbekannt),
    h('button', { class: 'knopf haupt', id: 'lanr-zu-einstellungen', click: zuDenEinstellungen }, l.link)
  )
}
