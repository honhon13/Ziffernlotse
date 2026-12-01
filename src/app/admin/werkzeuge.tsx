'use client'

import { useActionState, useState } from 'react'
import type { Pruefung } from './aktionen'
import { schluesselPruefen } from './aktionen'

/** Kleine Helfer mit JavaScript im Browser. */

export function Kopieren({ text, titel = 'Kopieren' }: { text: string; titel?: string }) {
  const [fertig, setFertig] = useState(false)
  return (
    <button
      type="button"
      className="knopf klein"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setFertig(true)
          setTimeout(() => setFertig(false), 1800)
        } catch {}
      }}
    >
      {fertig ? 'Kopiert ✓' : titel}
    </button>
  )
}

/** Fragt vor einer Aktion nach — für Sperren und Löschen. */
export function Bestaetigen({ frage, children, className = 'knopf klein gefahr' }: { frage: string; children: React.ReactNode; className?: string }) {
  return (
    <button type="submit" className={className} onClick={(e) => (!window.confirm(frage) ? e.preventDefault() : undefined)}>
      {children}
    </button>
  )
}

export function Pruefer() {
  const [ergebnis, pruefen, laeuft] = useActionState<Pruefung | null, FormData>(schluesselPruefen, null)
  const a = ergebnis?.angaben
  return (
    <form action={pruefen} className="formular">
      <label className="feld">
        Lizenzschlüssel
        <textarea name="schluessel" placeholder="ZL1-…" spellCheck={false} className="mono" required />
      </label>
      <div className="knoepfe">
        <button type="submit" className="knopf haupt klein" disabled={laeuft}>
          Prüfen
        </button>
      </div>
      {ergebnis ? <p className={`meldung ${ergebnis.ok ? 'ok' : 'fehler'}`} style={{ margin: 0 }}>{ergebnis.text}</p> : null}
      {a ? (
        <dl className="angaben">
          <dt>Lizenznummer</dt>
          <dd>{a.bekannt ? <a href={`/admin/lizenzen/${encodeURIComponent(a.nr)}`}>{a.nr}</a> : `${a.nr} (nicht in der Datenbank)`}</dd>
          <dt>Praxis</dt>
          <dd>{a.kunde}</dd>
          <dt>Tarif</dt>
          <dd>{a.tarif}</dd>
          <dt>Gültig bis</dt>
          <dd>{a.bis}</dd>
          <dt>KV-Bezirk</dt>
          <dd>{a.regionen}</dd>
          <dt>Ausgestellt</dt>
          <dd>{a.ausgestellt}</dd>
          {a.gesperrt ? (
            <>
              <dt>Achtung</dt>
              <dd style={{ color: 'var(--rot)' }}>Diese Lizenz ist gesperrt.</dd>
            </>
          ) : null}
        </dl>
      ) : null}
    </form>
  )
}
