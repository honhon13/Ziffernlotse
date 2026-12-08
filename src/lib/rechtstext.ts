/**
 * Rechtstexte (AGB, Datenschutzerklärung, Impressum), die im Adminbereich bearbeitet
 * und auf der Website gezeigt werden.
 *
 * Der Editor liefert HTML. Bevor es gespeichert und bevor es auf der Website
 * ausgegeben wird, läuft es durch `saeubere`: Erlaubt ist nur eine kleine
 * Liste von Auszeichnungen (Absatz, Überschrift, fett, kursiv, Listen, Link,
 * Markierung für offene Stellen, einfache Tabellen) — ohne Attribute außer
 * `href` an Links. Skripte, Stile, Ereignisse und fremde Einbettungen fallen
 * weg. Läuft im Browser (Einfügen aus Word) wie auf dem Server.
 */

export type RechtstextArt = 'agb' | 'datenschutz' | 'impressum'

export const RECHTSTEXTE: Record<RechtstextArt, { titel: string; kurz: string; pfad: string }> = {
  agb: { titel: 'Allgemeine Geschäftsbedingungen', kurz: 'AGB', pfad: '/agb' },
  datenschutz: { titel: 'Datenschutzerklärung', kurz: 'Datenschutz', pfad: '/datenschutz' },
  impressum: { titel: 'Impressum', kurz: 'Impressum', pfad: '/impressum' },
}

export const RECHTSTEXT_ARTEN = Object.keys(RECHTSTEXTE) as RechtstextArt[]
export const istRechtstextArt = (wert: unknown): wert is RechtstextArt => typeof wert === 'string' && wert in RECHTSTEXTE

/** Höchstlänge eines gespeicherten Textes (Zeichen HTML). */
export const RECHTSTEXT_MAX = 300_000

/** Erlaubte Auszeichnungen; links der Name im Eingang, rechts, was ausgegeben wird. */
const ERLAUBT: Record<string, string> = {
  p: 'p', div: 'p',
  h1: 'h2', h2: 'h2', h3: 'h3', h4: 'h4',
  strong: 'strong', b: 'strong', em: 'em', i: 'em', u: 'u', s: 's', mark: 'mark', sub: 'sub', sup: 'sup',
  ul: 'ul', ol: 'ol', li: 'li', blockquote: 'blockquote',
  a: 'a', br: 'br', hr: 'hr',
  table: 'table', thead: 'thead', tbody: 'tbody', tr: 'tr', th: 'th', td: 'td',
}
const LEER = new Set(['br', 'hr'])
/** Diese Elemente fallen samt Inhalt weg. */
const MIT_INHALT_WEG = /<(script|style|iframe|object|embed|template|svg|math|noscript|textarea|select|title|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b((?:[^<>"']|"[^"]*"|'[^']*')*)>/g
const ATTRIBUT = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

const maskiere = (text: string) => text.replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#[0-9]{1,7}|#x[0-9a-fA-F]{1,6});)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const attributwert = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Nur Web-, Mail- und seiteninterne Adressen. Alles mit Entitäten, Leer- oder Steuerzeichen fällt weg. */
export function sichereAdresse(roh: string): string | null {
  const adresse = roh.trim()
  if (!adresse || adresse.length > 2000) return null
  if (/[\s\u0000-\u001f\u007f]|&#|&colon;|\\/i.test(adresse)) return null
  if (/^(https?:\/\/|mailto:)/i.test(adresse)) return adresse
  if (adresse.startsWith('/') && !adresse.startsWith('//')) return adresse
  if (adresse.startsWith('#')) return adresse
  return null
}

/** HTML auf die erlaubten Auszeichnungen beschränken. */
export function saeubere(html: string): string {
  let eingang = String(html ?? '').slice(0, RECHTSTEXT_MAX * 2)
  eingang = eingang.replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<!\[CDATA\[[\s\S]*?(\]\]>|$)/g, '').replace(/<![^>]*>/g, '').replace(/<\?[^>]*>/g, '')
  for (let vorher = ''; vorher !== eingang; ) {
    vorher = eingang
    eingang = eingang.replace(MIT_INHALT_WEG, '')
  }

  let aus = ''
  let letzte = 0
  for (const treffer of eingang.matchAll(TAG)) {
    aus += maskiere(eingang.slice(letzte, treffer.index))
    letzte = treffer.index! + treffer[0].length
    const schliessend = treffer[1] === '/'
    const name = ERLAUBT[treffer[2].toLowerCase()]
    if (!name) continue
    if (schliessend) {
      if (!LEER.has(name)) aus += `</${name}>`
      continue
    }
    let attribute = ''
    if (name === 'a' || name === 'td' || name === 'th') {
      for (const a of treffer[3].matchAll(ATTRIBUT)) {
        const schluessel = a[1].toLowerCase()
        const wert = a[2] ?? a[3] ?? a[4] ?? ''
        if (name === 'a' && schluessel === 'href') {
          const ziel = sichereAdresse(wert)
          if (ziel) attribute += ` href="${attributwert(ziel)}"`
          if (ziel && /^https?:/i.test(ziel)) attribute += ' rel="noopener noreferrer"'
        } else if ((schluessel === 'colspan' || schluessel === 'rowspan') && /^[1-9][0-9]?$/.test(wert)) {
          attribute += ` ${schluessel}="${wert}"`
        }
      }
    }
    aus += `<${name}${attribute}>`
  }
  aus += maskiere(eingang.slice(letzte))
  // Leere Absätze aus dem Editor (<p></p>, <p><br></p>) am Anfang und Ende weg.
  return aus.replace(/^(\s*<p>(\s|<br>)*<\/p>)+/, '').replace(/(<p>(\s|<br>)*<\/p>\s*)+$/, '').trim()
}

/** Steht etwas Lesbares drin (nicht nur leere Absätze)? */
export const hatInhalt = (html: string): boolean => saeubere(html).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0

/** Offene Stellen (Markierungen) zählen — der Adminbereich warnt vor dem Veröffentlichen. */
export const offeneStellen = (html: string): number => (saeubere(html).match(/<mark>/g) ?? []).length
