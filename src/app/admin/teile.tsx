import type { ReactNode } from 'react'
import { STATUSTEXT, euro, type Lizenzstatus } from '@/lib/admin/kennzahlen'
import { KUNDENSTATUS, type Kundenstatus } from '@/lib/admin/daten'
import { ALTE_TARIFE, tarifName } from '@kern/produkt/tarife'
import { MELDUNGSARTEN, MELDUNGSSTATUS, type Meldungsart, type Meldungsstatus } from '@/lib/meldung'

/** Bausteine der Seiten im Adminbereich. */

export type Suche = Promise<Record<string, string | string[] | undefined>>
export const eins = (wert: string | string[] | undefined): string => (Array.isArray(wert) ? wert[0] : wert) ?? ''

export function Meldung({ suche }: { suche: Record<string, string | string[] | undefined> }) {
  const ok = eins(suche.ok)
  const fehler = eins(suche.fehler)
  if (fehler) return <p className="meldung fehler" role="alert">{fehler}</p>
  if (ok) return <p className="meldung ok" role="status">{ok}</p>
  return null
}

export function Seitenkopf({ titel, text, zurueck, children }: { titel: string; text?: ReactNode; zurueck?: { href: string; titel: string }; children?: ReactNode }) {
  return (
    <>
      {zurueck ? (
        <a className="zurueck" href={zurueck.href}>
          ← {zurueck.titel}
        </a>
      ) : null}
      <div className="seitenkopf">
        <div>
          <h1>{titel}</h1>
          {text ? <p>{text}</p> : null}
        </div>
        {children ? <div className="aktionen">{children}</div> : null}
      </div>
    </>
  )
}

export function Zahl({ titel, wert, unter, betont }: { titel: string; wert: ReactNode; unter?: ReactNode; betont?: boolean }) {
  return (
    <div className={`zahl${betont ? ' betont' : ''}`}>
      <span>{titel}</span>
      <b>{wert}</b>
      {unter ? <small>{unter}</small> : null}
    </div>
  )
}

const LIZENZFARBE: Record<Lizenzstatus, string> = { aktiv: 'gut', laeuftAus: 'warn', gekuendigt: 'neutral', kulanz: 'warn', abgelaufen: 'schlecht', gesperrt: 'schlecht' }
export const LizenzMarke = ({ status }: { status: Lizenzstatus }) => <span className={`stand ${LIZENZFARBE[status]}`}>{STATUSTEXT[status]}</span>

const KUNDENFARBE: Record<Kundenstatus, string> = { interessent: 'neutral', test: 'blau', kunde: 'gut', ehemalig: 'neutral' }
export const KundenMarke = ({ status, aktiv = true }: { status: Kundenstatus; aktiv?: boolean }) => (
  <>
    <span className={`stand ${aktiv ? (KUNDENFARBE[status] ?? 'neutral') : 'neutral'}`}>{KUNDENSTATUS[status] ?? status}</span>
    {aktiv ? null : <span className="stand schlecht" style={{ marginLeft: 6 }}>Deaktiviert</span>}
  </>
)

const MELDUNGSFARBE: Record<Meldungsstatus, string> = { neu: 'blau', arbeit: 'warn', erledigt: 'gut', abgelehnt: 'neutral' }
export const MeldungsMarke = ({ status }: { status: Meldungsstatus }) => <span className={`stand ${MELDUNGSFARBE[status] ?? 'neutral'}`}>{MELDUNGSSTATUS[status] ?? status}</span>
export const ArtMarke = ({ art }: { art: Meldungsart }) => <span className={`stand ${art === 'fehler' ? 'schlecht' : 'lila'}`}>{MELDUNGSARTEN[art] ?? art}</span>

export const TarifMarke = ({ tarif }: { tarif: string }) => <span className={`stand ${tarif in ALTE_TARIFE ? 'neutral' : 'blau'}`}>{tarifName(tarif)}</span>

/** Säulen für eine Reihe von Werten (eine Reihe, darum ohne Legende — der Titel der Karte nennt sie). */
export function Saeulen({ werte, format = (n) => String(n), beschriftung }: { werte: { name: string; wert: number; titel?: string }[]; format?: (n: number) => string; beschriftung: string }) {
  const max = Math.max(1, ...werte.map((w) => w.wert))
  const jedeN = Math.max(1, Math.ceil(werte.length / 12))
  return (
    <figure style={{ margin: 0 }} aria-label={beschriftung}>
      <div className="saeulen">
        {werte.map((w) => {
          const h = `${(w.wert / max) * 100}%`
          return (
            <div key={w.name} className={`saeule${w.wert === 0 ? ' leer' : ''}`} tabIndex={0} title={`${w.titel ?? w.name}: ${format(w.wert)}`} style={{ ['--h' as string]: h }}>
              <i style={{ height: w.wert === 0 ? 2 : h }} />
              <span className="wert">{format(w.wert)}</span>
            </div>
          )
        })}
      </div>
      <div className="achse" aria-hidden="true">
        {werte.map((w, i) => (
          <span key={w.name}>{i % jedeN === 0 ? w.name : ''}</span>
        ))}
      </div>
    </figure>
  )
}

export function Anteile({ zeilen, format = euro }: { zeilen: { name: string; wert: number }[]; format?: (n: number) => string }) {
  const summe = zeilen.reduce((s, z) => s + z.wert, 0) || 1
  return (
    <div className="anteil">
      {zeilen.map((z) => (
        <div key={z.name}>
          <span>{z.name}</span>
          <span className="spur">
            <i style={{ width: `${(z.wert / summe) * 100}%` }} />
          </span>
          <span>{format(z.wert)}</span>
        </div>
      ))}
    </div>
  )
}

export function DatenbankFehlt() {
  return (
    <div className="karte">
      <h2>Die Datenbank ist noch nicht eingerichtet</h2>
      <p>
        Der Adminbereich speichert Kunden, Lizenzen und Zahlungen in Postgres. Auf dem Server setzt <code>deploy/docker-compose.yml</code> die Variable{' '}
        <code>DATABASE_URL</code> selbst — fehlt sie, läuft der Dienst nicht über Compose oder die Datenbank ist nicht erreichbar (docs/betrieb.md, Abschnitt 2).
      </p>
    </div>
  )
}
