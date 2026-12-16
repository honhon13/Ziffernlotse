'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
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

/**
 * Bei der Lizenzvergabe: E-Mail und Startpasswort für die Anmeldung im Programm.
 * Folgt der Kundenauswahl im selben Formular. Hat der Kunde schon ein Konto,
 * bleibt es — auf Wunsch mit neuem Startpasswort.
 */
export function KontoFelder({
  kunden,
  startpasswort,
  versand,
}: {
  kunden: { id: number; email: string; konto: string | null; arzt_name: string | null; arzt_lanr: string | null; arzt_umfang: number | null; ansprechpartner: string }[]
  startpasswort: string
  versand: boolean
}) {
  const [kundeId, setKundeId] = useState<number | null>(null)
  const [neuesPasswort, setNeuesPasswort] = useState(false)
  const [email, setEmail] = useState('')
  const feld = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const auswahl = feld.current?.closest('form')?.querySelector<HTMLSelectElement>('select[name="kunde"]')
    if (!auswahl) return
    const folge = () => {
      const id = Number(auswahl.value) || null
      setKundeId(id)
      setNeuesPasswort(false)
      setEmail(kunden.find((k) => k.id === id)?.email ?? '')
    }
    folge()
    auswahl.addEventListener('change', folge)
    return () => auswahl.removeEventListener('change', folge)
  }, [kunden])
  const kunde = kunden.find((k) => k.id === kundeId) ?? null
  const konto = kunde?.konto ?? null
  return (
    <div ref={feld} className="feld" style={{ border: '1px solid var(--linie)', borderRadius: 4, padding: 14 }}>
      <strong style={{ display: 'block' }}>Anmeldung im Programm</strong>
      <small>Mit dieser E-Mail-Adresse und dem Startpasswort meldet sich die Praxis beim Start des Programms an; das Programm holt sich den Lizenzschlüssel dann selbst. Bei der ersten Anmeldung muss sie das Passwort ändern.</small>
      {konto ? (
        <>
          <p style={{ margin: '8px 0 4px' }}>
            Konto besteht: <span className="mono">{konto}</span> — bleibt, wie es ist.
          </p>
          <input type="hidden" name="konto_email" value={konto} />
          <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 500 }}>
            <input type="checkbox" checked={neuesPasswort} onChange={(e) => setNeuesPasswort(e.target.checked)} style={{ width: 18, height: 18 }} />
            Neues Startpasswort vergeben
          </label>
        </>
      ) : null}
      {!konto || neuesPasswort ? (
        <div className="reihe" style={{ marginTop: 8 }}>
          {konto ? null : (
            <label className="feld">
              E-Mail-Adresse für die Anmeldung
              <input type="email" name="konto_email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} required autoComplete="off" />
            </label>
          )}
          <label className="feld">
            Startpasswort
            <small>Mindestens 12 Zeichen. Vorschlag zufällig erzeugt.</small>
            <input type="text" name="konto_passwort" defaultValue={startpasswort} minLength={12} maxLength={200} required autoComplete="off" className="mono" />
          </label>
        </div>
      ) : null}
      {!konto || neuesPasswort ? (
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 500, marginTop: 8 }}>
          <input type="checkbox" name="konto_senden" value="ja" defaultChecked={versand} disabled={!versand} style={{ width: 18, height: 18 }} />
          {versand ? 'Zugangsdaten per E-Mail an die Praxis schicken' : 'Zugangsdaten per E-Mail schicken (nicht möglich: SMTP_… / LIZENZ_ABSENDER fehlen — bitte selbst weitergeben)'}
        </label>
      ) : null}
      {kunde ? <ArztFelder key={kunde.id} name={kunde.arzt_name || kunde.ansprechpartner} lanr={kunde.arzt_lanr ?? ''} umfang={kunde.arzt_umfang ?? 1} /> : null}
    </div>
  )
}

/**
 * Ein Login, ein Arzt: Name, LANR und Versorgungsauftrag am Konto. Das Programm übernimmt sie bei jeder
 * Anmeldung und zeigt sie nur an. Leer lassen = noch nicht eingetragen (das Programm zeigt dann einen Hinweis).
 */
export function ArztFelder({ name, lanr, umfang }: { name: string; lanr: string; umfang: number }) {
  return (
    <div style={{ marginTop: 12 }}>
      <strong style={{ display: 'block' }}>Arzt dieses Logins</strong>
      <small>Jede Ärztin und jeder Arzt hat ein eigenes Konto mit eigener Lizenz und Gebühr. Name, LANR und Versorgungsauftrag erscheinen im Programm rechts oben und gelten in allen Reitern; dort lassen sie sich nicht ändern.</small>
      <div className="reihe" style={{ marginTop: 8 }}>
        <label className="feld">
          Name
          <input type="text" name="arzt_name" defaultValue={name} maxLength={80} autoComplete="off" placeholder="z. B. Dr. Anna Beispiel" />
        </label>
        <label className="feld">
          LANR
          <small>9 Ziffern, mit Prüfziffer</small>
          <input type="text" name="arzt_lanr" defaultValue={lanr} inputMode="numeric" maxLength={13} autoComplete="off" className="mono" />
        </label>
        <label className="feld">
          Versorgungsauftrag
          <select name="arzt_umfang" defaultValue={String(umfang)}>
            <option value="1">voll</option>
            <option value="0.75">drei Viertel</option>
            <option value="0.5">halb</option>
          </select>
        </label>
      </div>
    </div>
  )
}
