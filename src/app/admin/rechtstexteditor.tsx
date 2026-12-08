'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { offeneStellen, saeubere, sichereAdresse } from '@/lib/rechtstext'
import { rechtstextSpeichern } from './aktionen'

/**
 * Editor für AGB und Datenschutz: ein bearbeitbares Feld mit Werkzeugleiste
 * (Absatzformat, fett, kursiv, unterstrichen, durchgestrichen, Listen,
 * Einrücken, Link, „offen" markieren, Trennlinie, Format entfernen,
 * Rückgängig/Wiederholen) und einer HTML-Ansicht.
 *
 * Die Befehle laufen über `document.execCommand` — veraltet, aber in allen
 * Browsern vorhanden und mit eigener Rückgängig-Liste; für ein paar Seiten
 * Rechtstext genügt das, ohne ein Editor-Paket mitzuschleppen. Was eingefügt
 * oder gespeichert wird, läuft durch `saeubere` (src/lib/rechtstext.ts); der
 * Server säubert beim Speichern noch einmal.
 */

type Zustand = Record<'bold' | 'italic' | 'underline' | 'strikeThrough' | 'insertUnorderedList' | 'insertOrderedList' | 'mark', boolean> & { block: string }
const LEER: Zustand = { bold: false, italic: false, underline: false, strikeThrough: false, insertUnorderedList: false, insertOrderedList: false, mark: false, block: 'p' }

const BLOECKE = [
  { wert: 'p', titel: 'Absatz' },
  { wert: 'h2', titel: 'Überschrift' },
  { wert: 'h3', titel: 'Unterüberschrift' },
  { wert: 'blockquote', titel: 'Hervorgehoben' },
]

const maskiere = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** Reiner Text aus der Zwischenablage → Absätze. */
const textAlsHtml = (t: string) =>
  t
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((absatz) => `<p>${maskiere(absatz).replace(/\n/g, '<br>')}</p>`)
    .join('')

const zaehle = (html: string) => {
  const text = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z#0-9]+;/gi, 'x')
  const woerter = text.split(/\s+/).filter(Boolean).length
  return { woerter, zeichen: text.replace(/\s+/g, ' ').trim().length }
}

function Knopf({ titel, kurz, aktiv, onClick, children, breit }: { titel: string; kurz?: string; aktiv?: boolean; onClick: () => void; children: React.ReactNode; breit?: boolean }) {
  return (
    <button
      type="button"
      className={`wz${aktiv ? ' an' : ''}${breit ? ' breit' : ''}`}
      title={kurz ? `${titel} (${kurz})` : titel}
      aria-label={titel}
      aria-pressed={aktiv === undefined ? undefined : aktiv}
      // Fokus im Textfeld lassen — sonst geht die Auswahl verloren.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

const Linie = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)

export function Rechtstexteditor({ art, titel, anfang, vorlage, vorlageStand }: { art: string; titel: string; anfang: string; vorlage: string; vorlageStand: string }) {
  const feld = useRef<HTMLDivElement>(null)
  const formular = useRef<HTMLFormElement>(null)
  const inhalt = useRef<HTMLInputElement>(null)
  const absenden = useRef(false)
  const [quelle, setQuelle] = useState<string | null>(null)
  const [zustand, setZustand] = useState<Zustand>(LEER)
  const [geaendert, setGeaendert] = useState(false)
  const [stand, setStand] = useState(() => ({ ...zaehle(anfang), offen: offeneStellen(anfang) }))

  const html = useCallback(() => (quelle !== null ? quelle : (feld.current?.innerHTML ?? '')), [quelle])
  const nachAenderung = useCallback(() => {
    setGeaendert(true)
    const h = feld.current?.innerHTML ?? ''
    setStand({ ...zaehle(h), offen: (h.match(/<mark[\s>]/g) ?? []).length })
  }, [])

  useEffect(() => {
    if (feld.current) feld.current.innerHTML = anfang
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p')
    } catch {}
  }, [anfang])

  // Welche Knöpfe gerade „an" sind, folgt der Auswahl.
  useEffect(() => {
    const pruefe = () => {
      const auswahl = document.getSelection()
      const knoten = auswahl?.anchorNode ?? null
      if (!feld.current || !knoten || !feld.current.contains(knoten)) return
      const element = knoten.nodeType === 1 ? (knoten as Element) : knoten.parentElement
      const q = (befehl: string) => {
        try {
          return document.queryCommandState(befehl)
        } catch {
          return false
        }
      }
      let block = 'p'
      try {
        block = (document.queryCommandValue('formatBlock') || 'p').toLowerCase().replace(/[<>]/g, '')
      } catch {}
      setZustand({
        bold: q('bold'),
        italic: q('italic'),
        underline: q('underline'),
        strikeThrough: q('strikeThrough'),
        insertUnorderedList: q('insertUnorderedList'),
        insertOrderedList: q('insertOrderedList'),
        mark: !!element?.closest('mark'),
        block: BLOECKE.some((b) => b.wert === block) ? block : 'p',
      })
    }
    document.addEventListener('selectionchange', pruefe)
    return () => document.removeEventListener('selectionchange', pruefe)
  }, [])

  // Nicht gespeicherte Änderungen nicht still verlieren.
  useEffect(() => {
    if (!geaendert) return
    const warnen = (e: BeforeUnloadEvent) => {
      if (absenden.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warnen)
    return () => window.removeEventListener('beforeunload', warnen)
  }, [geaendert])

  const befehl = (name: string, wert?: string) => {
    feld.current?.focus()
    document.execCommand(name, false, wert)
    nachAenderung()
  }

  const link = () => {
    const auswahl = document.getSelection()
    const bisher = auswahl?.anchorNode?.parentElement?.closest('a')?.getAttribute('href') ?? 'https://'
    const eingabe = window.prompt('Adresse des Links (https://…, mailto:… oder /seite):', bisher)
    if (eingabe === null) return
    const ziel = sichereAdresse(eingabe)
    if (!ziel) {
      window.alert('Diese Adresse wird nicht angenommen. Erlaubt sind https://…, http://…, mailto:… und Seiten dieser Website (/…).')
      return
    }
    if (!auswahl || auswahl.isCollapsed) befehl('insertHTML', `<a href="${maskiere(ziel).replace(/"/g, '&quot;')}">${maskiere(ziel)}</a>`)
    else befehl('createLink', ziel)
  }

  /** Gelbe Markierung für offene Stellen ein- und ausschalten. */
  const markieren = () => {
    const auswahl = document.getSelection()
    if (!auswahl || auswahl.rangeCount === 0 || !feld.current) return
    const knoten = auswahl.anchorNode
    const vorhanden = (knoten?.nodeType === 1 ? (knoten as Element) : knoten?.parentElement)?.closest('mark')
    if (vorhanden && feld.current.contains(vorhanden)) {
      const bereich = document.createRange()
      bereich.selectNode(vorhanden)
      auswahl.removeAllRanges()
      auswahl.addRange(bereich)
      befehl('insertHTML', vorhanden.innerHTML)
      return
    }
    if (auswahl.isCollapsed) {
      befehl('insertHTML', '<mark>[offen: …]</mark>&nbsp;')
      return
    }
    const behaelter = document.createElement('div')
    behaelter.appendChild(auswahl.getRangeAt(0).cloneContents())
    befehl('insertHTML', `<mark>${saeubere(behaelter.innerHTML).replace(/<\/?(p|h2|h3|h4|blockquote|ul|ol|li)>/g, ' ').trim()}</mark>`)
  }

  const einfuegen = (e: React.ClipboardEvent) => {
    e.preventDefault()
    const daten = e.clipboardData
    const roh = daten.getData('text/html')
    const sauber = roh ? saeubere(roh.replace(/^[\s\S]*<body[^>]*>/i, '').replace(/<\/body>[\s\S]*$/i, '')) : textAlsHtml(daten.getData('text/plain'))
    befehl('insertHTML', sauber)
  }

  const tasten = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      link()
    }
  }

  const umschalten = () => {
    if (quelle === null) {
      setQuelle(saeubere(feld.current?.innerHTML ?? '').replace(/(<\/(p|h2|h3|h4|li|ul|ol|blockquote|table|tr)>)/g, '$1\n'))
    } else {
      const neu = saeubere(quelle)
      setQuelle(null)
      // Nach dem Umschalten ist das Feld wieder da.
      requestAnimationFrame(() => {
        if (feld.current) feld.current.innerHTML = neu
        nachAenderung()
      })
    }
  }

  const vorlageLaden = () => {
    if (!window.confirm(`Den Text im Editor durch die Vorlage (Entwurf vom ${vorlageStand}) ersetzen? Gespeichert wird erst, wenn Sie „Als Entwurf speichern" oder „Veröffentlichen" wählen.`)) return
    setQuelle(null)
    requestAnimationFrame(() => {
      if (feld.current) feld.current.innerHTML = vorlage
      nachAenderung()
    })
  }

  const beimAbsenden = (e: React.FormEvent<HTMLFormElement>) => {
    const knopf = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const h = html()
    if (knopf?.value === 'veroeffentlichen') {
      const offen = offeneStellen(h)
      const frage = offen
        ? `Der Text enthält noch ${offen === 1 ? 'eine gelb markierte offene Stelle' : `${offen} gelb markierte offene Stellen`}. Trotzdem auf der Website veröffentlichen?`
        : `Diese Fassung als ${titel} auf der Website veröffentlichen?`
      if (!window.confirm(frage)) {
        e.preventDefault()
        return
      }
    }
    if (inhalt.current) inhalt.current.value = h
    absenden.current = true
  }

  const quelleAn = quelle !== null
  return (
    <form ref={formular} action={rechtstextSpeichern} onSubmit={beimAbsenden} className="editor">
      <input type="hidden" name="art" value={art} />
      <input ref={inhalt} type="hidden" name="inhalt" defaultValue="" />
      <div className="werkzeuge" role="toolbar" aria-label="Werkzeuge zum Bearbeiten">
        <select
          aria-label="Absatzformat"
          value={zustand.block}
          disabled={quelleAn}
          onChange={(e) => befehl('formatBlock', e.target.value === 'p' ? 'P' : e.target.value.toUpperCase())}
        >
          {BLOECKE.map((b) => (
            <option key={b.wert} value={b.wert}>
              {b.titel}
            </option>
          ))}
        </select>
        <span className="trenner" />
        <Knopf titel="Fett" kurz="Strg+B" aktiv={zustand.bold} onClick={() => befehl('bold')}>
          <b>F</b>
        </Knopf>
        <Knopf titel="Kursiv" kurz="Strg+I" aktiv={zustand.italic} onClick={() => befehl('italic')}>
          <i style={{ fontFamily: 'Georgia, serif' }}>K</i>
        </Knopf>
        <Knopf titel="Unterstrichen" kurz="Strg+U" aktiv={zustand.underline} onClick={() => befehl('underline')}>
          <u>U</u>
        </Knopf>
        <Knopf titel="Durchgestrichen" aktiv={zustand.strikeThrough} onClick={() => befehl('strikeThrough')}>
          <s>S</s>
        </Knopf>
        <span className="trenner" />
        <Knopf titel="Aufzählung" aktiv={zustand.insertUnorderedList} onClick={() => befehl('insertUnorderedList')}>
          <Linie d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
        </Knopf>
        <Knopf titel="Nummerierte Liste" aktiv={zustand.insertOrderedList} onClick={() => befehl('insertOrderedList')}>
          <Linie d="M10 6h10M10 12h10M10 18h10M4 5h1.5v4M4 9h3M4 15.5a1.5 1.5 0 0 1 3 0c0 1.5-3 2-3 3.5h3" />
        </Knopf>
        <Knopf titel="Weniger einrücken" onClick={() => befehl('outdent')}>
          <Linie d="M21 6H11M21 12h-8M21 18H11M7 9l-3 3 3 3" />
        </Knopf>
        <Knopf titel="Mehr einrücken" onClick={() => befehl('indent')}>
          <Linie d="M21 6H11M21 12h-8M21 18H11M4 9l3 3-3 3" />
        </Knopf>
        <span className="trenner" />
        <Knopf titel="Link einfügen oder ändern" kurz="Strg+K" onClick={link}>
          <Linie d="M10 14a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7M14 10a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7" />
        </Knopf>
        <Knopf titel="Link entfernen" onClick={() => befehl('unlink')}>
          <Linie d="M10 14a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-2.2-8.3M14 10a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 2.2 8.3M3 3l18 18" />
        </Knopf>
        <Knopf titel="Als offene Stelle markieren (gelb)" aktiv={zustand.mark} onClick={markieren} breit>
          <span className="markierknopf">offen</span>
        </Knopf>
        <Knopf titel="Trennlinie" onClick={() => befehl('insertHorizontalRule')}>
          <Linie d="M4 12h16" />
        </Knopf>
        <Knopf titel="Formatierung entfernen" onClick={() => befehl('removeFormat')}>
          <Linie d="M6 5h12M12 5l-4 14M4 20l16-16" />
        </Knopf>
        <span className="trenner" />
        <Knopf titel="Rückgängig" kurz="Strg+Z" onClick={() => befehl('undo')}>
          <Linie d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" />
        </Knopf>
        <Knopf titel="Wiederholen" kurz="Strg+Umschalt+Z" onClick={() => befehl('redo')}>
          <Linie d="M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3" />
        </Knopf>
        <span className="rechts">
          <Knopf titel={quelleAn ? 'Zurück zur Textansicht' : 'HTML-Quelltext bearbeiten'} aktiv={quelleAn} onClick={umschalten} breit>
            <span className="mono">&lt;/&gt;</span>
          </Knopf>
          <Knopf titel="Vorlage laden" onClick={vorlageLaden} breit>
            Vorlage
          </Knopf>
        </span>
      </div>
      {quelleAn ? (
        <textarea
          className="quelltext"
          aria-label={`${titel} als HTML`}
          value={quelle}
          spellCheck={false}
          onChange={(e) => {
            setQuelle(e.target.value)
            setGeaendert(true)
            setStand({ ...zaehle(e.target.value), offen: offeneStellen(e.target.value) })
          }}
        />
      ) : (
        <div
          ref={feld}
          className="blatt text-inhalt"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={titel}
          spellCheck
          lang="de"
          onInput={nachAenderung}
          onPaste={einfuegen}
          onKeyDown={tasten}
        />
      )}
      <div className="editorfuss">
        <span>
          {stand.woerter.toLocaleString('de-DE')} Wörter · {stand.zeichen.toLocaleString('de-DE')} Zeichen
          {stand.offen ? (
            <>
              {' · '}
              <mark>{stand.offen === 1 ? '1 offene Stelle' : `${stand.offen} offene Stellen`}</mark>
            </>
          ) : null}
          {geaendert ? ' · nicht gespeichert' : null}
        </span>
        <span className="aktionen">
          <button type="submit" name="aktion" value="entwurf" className="knopf">
            Als Entwurf speichern
          </button>
          <button type="submit" name="aktion" value="veroeffentlichen" className="knopf haupt">
            Veröffentlichen
          </button>
        </span>
      </div>
    </form>
  )
}
