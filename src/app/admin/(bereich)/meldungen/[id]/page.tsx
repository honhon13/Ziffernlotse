import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ladeMeldung, ladeProtokoll } from '@/lib/admin/daten'
import { zeitpunkt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { BILD_AUFBEWAHRUNG_TAGE, MELDUNGSARTEN, MELDUNGSSTATUS, leseUmgebung } from '@/lib/meldung'
import { meldungBearbeiten, meldungBildLoeschen, meldungLoeschen } from '../../../aktionen'
import { ArtMarke, Meldung, MeldungsMarke, Seitenkopf, type Suche } from '../../../teile'
import { Bestaetigen, Kopieren } from '../../../werkzeuge'

export const metadata: Metadata = { title: 'Meldung' }

const LIZENZSTAND: Record<string, string> = { test: 'im Test', testende: 'Test abgelaufen', aktiv: 'Lizenz aktiv', kulanz: 'Lizenz in der Kulanzfrist', abgelaufen: 'Lizenz abgelaufen' }

export default async function MeldungSeite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Suche }) {
  await brauchtAdmin()
  const id = Number((await params).id)
  const m = Number.isInteger(id) && id > 0 ? await ladeMeldung(id) : null
  if (!m) notFound()
  const verlauf = await ladeProtokoll(20, `meldung:${id}`)
  const u = leseUmgebung(m.umgebung)
  const erste = m.text.split('\n')[0].slice(0, 80)
  const betreff = `${m.art === 'fehler' ? 'Ihre Fehlermeldung' : 'Ihr Wunsch'} an Ziffernlotse (#${m.id}): ${erste}`
  // Für die Entwicklung: alles Nötige in einem Block zum Kopieren.
  const zusammenfassung = [
    `${MELDUNGSARTEN[m.art]} #${m.id} vom ${zeitpunkt(m.angelegt)}`,
    `Version ${u.version ?? '?'} · ${u.plattform ?? '?'}${u.system ? ` (${u.system})` : ''} · Reiter ${u.ansicht ?? '?'} · EBM ${u.ebm ?? '?'}`,
    '',
    m.text,
  ].join('\n')

  return (
    <>
      <Seitenkopf
        titel={erste || `Meldung ${m.id}`}
        text={
          <>
            <ArtMarke art={m.art} /> <MeldungsMarke status={m.status} /> · #{m.id} · {zeitpunkt(m.angelegt)}
          </>
        }
        zurueck={{ href: '/admin/meldungen', titel: 'Fehler und Wünsche' }}
      >
        {m.status !== 'arbeit' && m.status !== 'erledigt' ? (
          <form action={meldungBearbeiten}>
            <input type="hidden" name="id" value={m.id} />
            <input type="hidden" name="status" value="arbeit" />
            <button type="submit" className="knopf klein">
              In Arbeit nehmen
            </button>
          </form>
        ) : null}
        {m.status !== 'erledigt' ? (
          <form action={meldungBearbeiten}>
            <input type="hidden" name="id" value={m.id} />
            <input type="hidden" name="status" value="erledigt" />
            <button type="submit" className="knopf haupt klein">
              Erledigt
            </button>
          </form>
        ) : null}
      </Seitenkopf>
      <Meldung suche={await searchParams} />

      <div className="karte">
        <div className="kopf2">
          <h2>Beschreibung</h2>
          <Kopieren text={zusammenfassung} titel="Kopieren" />
        </div>
        <p className="meldungstext">{m.text}</p>
      </div>

      {m.bild ? (
        <div className="karte">
          <div className="kopf2">
            <h2>Bildschirmfoto</h2>
            <form action={meldungBildLoeschen}>
              <input type="hidden" name="id" value={m.id} />
              <Bestaetigen frage="Das Bild dieser Meldung löschen? Text und Angaben bleiben.">Bild löschen</Bestaetigen>
            </form>
          </div>
          <a className="bildschirmfoto" href={`/admin/meldungen/${m.id}/bild`} target="_blank" rel="noopener" title="In voller Größe öffnen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/admin/meldungen/${m.id}/bild`} alt="Bildschirmfoto des Programms, von der Praxis markiert" />
          </a>
          <p style={{ color: 'var(--tinte-3)', fontSize: 13.5, marginTop: 8 }}>Namen und Nummern hat das Programm vor der Aufnahme unkenntlich gemacht; schwarze Flächen hat die Praxis selbst gesetzt.</p>
        </div>
      ) : m.hatte_bild ? (
        <div className="karte">
          <h2>Bildschirmfoto</h2>
          <p className="leer">Das Bild ist gelöscht ({m.abgeschlossen ? `${BILD_AUFBEWAHRUNG_TAGE} Tage nach dem Abschluss oder von Hand` : 'von Hand'}).</p>
        </div>
      ) : null}

      <div className="raster">
        <div className="karte">
          <h2>Angaben</h2>
          <dl className="angaben">
            <dt>Praxis</dt>
            <dd>
              {m.kunde_id ? <a href={`/admin/kunden/${m.kunde_id}`}>{m.praxis || 'Kunde'}</a> : m.praxis || 'unbekannt (ohne Lizenz)'}
              {m.lizenz_nr ? (
                <>
                  {' · '}
                  <a className="mono" href={`/admin/lizenzen/${encodeURIComponent(m.lizenz_nr)}`}>
                    {m.lizenz_nr}
                  </a>
                </>
              ) : null}
            </dd>
            <dt>Rückfragen an</dt>
            <dd>{m.kontakt ? <a href={`mailto:${m.kontakt}?subject=${encodeURIComponent(betreff)}`}>{m.kontakt}</a> : 'keine Adresse angegeben'}</dd>
            <dt>Version</dt>
            <dd>{u.version ?? '—'}</dd>
            <dt>System</dt>
            <dd>{[u.plattform, u.system].filter(Boolean).join(' · ') || '—'}</dd>
            <dt>Geöffnet war</dt>
            <dd>{u.ansicht ?? '—'}</dd>
            <dt>Lizenz im Programm</dt>
            <dd>{u.lizenz ? (LIZENZSTAND[u.lizenz] ?? u.lizenz) : '—'}</dd>
            <dt>EBM</dt>
            <dd>{u.ebm ?? '—'}</dd>
            <dt>Fenster</dt>
            <dd>{u.fenster ?? '—'}</dd>
          </dl>
        </div>

        <div className="karte">
          <h2>Bearbeiten</h2>
          <form action={meldungBearbeiten} className="formular">
            <input type="hidden" name="id" value={m.id} />
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Status</legend>
              <div className="statuswahl">
                {Object.entries(MELDUNGSSTATUS).map(([wert, titel]) => (
                  <label key={wert}>
                    <input type="radio" name="status" value={wert} defaultChecked={m.status === wert} />
                    {titel}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="feld">
              Notiz <small>nur hier sichtbar — etwa was zu tun ist oder in welcher Version es behoben ist</small>
              <textarea name="notiz" defaultValue={m.notiz} maxLength={4000} />
            </label>
            <div className="knoepfe">
              <button type="submit" className="knopf haupt klein">
                Speichern
              </button>
              {m.kontakt ? (
                <a className="knopf klein" href={`mailto:${m.kontakt}?subject=${encodeURIComponent(betreff)}`}>
                  Praxis antworten
                </a>
              ) : null}
            </div>
          </form>
        </div>
      </div>

      <div className="raster">
        <div className="karte">
          <h2>Verlauf</h2>
          {verlauf.length === 0 ? (
            <p className="leer">Noch nichts.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, fontSize: 14.5 }}>
              {verlauf.map((p) => (
                <li key={p.id}>
                  {zeitpunkt(p.zeit)} · {p.aktion}
                  {p.details && p.wer !== 'programm' ? ` · ${p.details}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="karte">
          <h2>Löschen</h2>
          <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 12 }}>Entfernt die Meldung samt Bild endgültig — etwa bei versehentlich gesendeten Patientendaten.</p>
          <form action={meldungLoeschen}>
            <input type="hidden" name="id" value={m.id} />
            <Bestaetigen frage={`Meldung #${m.id} endgültig löschen?`}>Meldung löschen</Bestaetigen>
          </form>
        </div>
      </div>
    </>
  )
}
