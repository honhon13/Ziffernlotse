import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { alsTag, tageZwischen, testDauer, TESTTAGE, TESTTAGE_MAX } from '@kern/produkt/lizenzstand'
import { REGIONEN, VERFUEGBARE_REGIONEN } from '@kern/produkt/regionen'
import { kundenAuswahl, ladeKunde, ladeLizenz, ladeProtokoll, schluesselVon } from '@/lib/admin/daten'
import { TT_MM_JJJJ, abstand, euro, lizenzStatus, zeitpunkt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { lizenzBearbeiten, lizenzSperren, lizenzTestzeit, lizenzVerlaengern } from '../../../aktionen'
import { LizenzMarke, Meldung, Seitenkopf, TarifMarke, type Suche } from '../../../teile'
import { Bestaetigen, Kopieren } from '../../../werkzeuge'

export const metadata: Metadata = { title: 'Lizenz' }

const ABOSTAND: Record<string, string> = { active: 'aktiv', trialing: 'Probezeit', past_due: 'Zahlung überfällig', paused: 'pausiert', canceled: 'beendet' }

export default async function LizenzSeite({ params, searchParams }: { params: Promise<{ nr: string }>; searchParams: Suche }) {
  await brauchtAdmin()
  const nr = decodeURIComponent((await params).nr)
  const l = await ladeLizenz(nr)
  if (!l) notFound()
  const [schluessel, kunden, kunde, verlauf] = await Promise.all([schluesselVon(nr), kundenAuswahl(), l.kunde_id ? ladeKunde(l.kunde_id) : null, ladeProtokoll(30, nr)])
  const heute = alsTag(Date.now())
  const status = lizenzStatus(l, heute)
  const naechstesJahr = alsTag(Date.parse(`${(l.bis > heute ? l.bis : heute)}T00:00:00Z`) + 365 * 86_400_000)
  const hier = `/admin/lizenzen/${encodeURIComponent(nr)}`
  const test = l.quelle === 'test'
  const testBeginn = alsTag(new Date(l.angelegt))
  const testTage = testDauer(testBeginn, l.bis)

  return (
    <>
      <Seitenkopf
        titel={l.nr}
        text={
          <>
            <LizenzMarke status={status} /> <TarifMarke tarif={l.tarif} /> · {l.kunde_id ? <a href={`/admin/kunden/${l.kunde_id}`}>{l.praxis}</a> : 'ohne Kunde'}
          </>
        }
        zurueck={{ href: '/admin/lizenzen', titel: 'Lizenzen' }}
      />
      <Meldung suche={await searchParams} />
      {l.gesperrt ? <p className="meldung fehler">Gesperrt: {l.sperrgrund || 'ohne Angabe'}. Das Programm der Praxis ist beim nächsten Abgleich zu (beim Öffnen, spätestens nach sechs Stunden).</p> : null}

      <div className="raster">
        <div className="karte">
          <h2>Angaben</h2>
          <dl className="angaben">
            <dt>Gültig bis</dt>
            <dd>
              {TT_MM_JJJJ(l.bis)} ({abstand(heute, l.bis)})
            </dd>
            <dt>Ausgestellt</dt>
            <dd>{TT_MM_JJJJ(l.ausgestellt)}</dd>
            <dt>Erstmals erfasst</dt>
            <dd>{zeitpunkt(l.angelegt)}</dd>
            <dt>KV-Bezirk</dt>
            <dd>{REGIONEN.find((r) => r.id === l.region)?.name ?? l.region}</dd>
            <dt>Quelle</dt>
            <dd>{l.quelle === 'paddle' ? 'Kauf über Paddle' : test ? `Testversion (Website), Test seit ${TT_MM_JJJJ(testBeginn)}` : 'von Hand ausgestellt'}</dd>
            <dt>Preis</dt>
            <dd>
              {euro(l.preis_monat_cent)} / Monat · {euro(l.preis_monat_cent * 12)} / Jahr
            </dd>
            {l.abo ? (
              <>
                <dt>Abo bei Paddle</dt>
                <dd>
                  <span className="mono">{l.abo}</span>
                  {l.abo_status ? ` · ${ABOSTAND[l.abo_status] ?? l.abo_status}` : ''}
                </dd>
                {l.naechste_zahlung ? (
                  <>
                    <dt>Nächste Zahlung</dt>
                    <dd>{TT_MM_JJJJ(l.naechste_zahlung)}</dd>
                  </>
                ) : null}
                {l.kuendigung_zum ? (
                  <>
                    <dt>Gekündigt zum</dt>
                    <dd>{TT_MM_JJJJ(l.kuendigung_zum)}</dd>
                  </>
                ) : null}
              </>
            ) : null}
            {kunde?.email ? (
              <>
                <dt>E-Mail</dt>
                <dd>{kunde.email}</dd>
              </>
            ) : null}
          </dl>
        </div>

        {test ? (
          <div className="karte">
            <h2>
              Testzeit <small>Standard {TESTTAGE} Tage</small>
            </h2>
            <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 12 }}>
              Diese Praxis testet {testTage === 1 ? '1 Tag' : `${testTage} Tage`} ab dem {TT_MM_JJJJ(testBeginn)}
              {testTage === TESTTAGE ? ' (Standard)' : ''}. Hier lässt sich ihre Testzeit verlängern oder kürzen; das Programm holt die Änderung beim nächsten Abgleich selbst. Kauft die
              Praxis, bekommt sie eine eigene Lizenz (über Paddle oder „Lizenz ausstellen“).
            </p>
            <form action={lizenzTestzeit} className="formular">
              <input type="hidden" name="nr" value={l.nr} />
              <label className="feld">
                Testzeit in Tagen ab Testbeginn
                <input type="number" name="tage" min={1} max={TESTTAGE_MAX} step={1} defaultValue={testTage} required />
              </label>
              <div className="knoepfe">
                <button type="submit" className="knopf haupt klein">
                  Testzeit speichern
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="karte">
            <h2>Verlängern</h2>
            <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 12 }}>
              {l.quelle === 'paddle'
                ? 'Läuft über Paddle: Jede Zahlung verlängert von selbst. Von Hand nur in Ausnahmefällen (Kulanz, Ersatz).'
                : 'Neues Datum. Das Programm der Praxis holt die Verlängerung beim nächsten Abgleich selbst — die Praxis muss nichts tun.'}
            </p>
            <form action={lizenzVerlaengern} className="formular">
              <input type="hidden" name="nr" value={l.nr} />
              <label className="feld">
                Neu gültig bis
                <input type="date" name="bis" defaultValue={naechstesJahr} required />
              </label>
              <div className="knoepfe">
                <button type="submit" className="knopf haupt klein">
                  Verlängern
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      <div className="karte">
        <h2>
          Schlüssel <small>{schluessel.length} ausgestellt</small>
        </h2>
        <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 12 }}>
          Nur zur Ansicht: Die Praxis bekommt keinen Schlüssel mehr, sondern meldet sich mit ihren Zugangsdaten an. Das Programm holt den passenden Schlüssel selbst — nach jeder Änderung
          von Tarif, KV-Bezirk oder Laufzeit einen neuen.
        </p>
        {schluessel.length === 0 ? (
          <p className="leer">Zu dieser Lizenz ist kein Schlüssel gespeichert.</p>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            {schluessel.map((s, i) => (
              <div key={s.id} style={{ display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 14, color: 'var(--tinte-2)' }}>
                    {i === 0 ? <b>Aktuell · </b> : null}
                    bis {TT_MM_JJJJ(s.bis)} · ausgestellt {zeitpunkt(s.ausgestellt_am)}
                    {s.versandt_an ? ` · versandt an ${s.versandt_an}` : ' · nicht per E-Mail versandt'}
                  </span>
                  <Kopieren text={s.schluessel} />
                </div>
                <pre className="schluessel">{s.schluessel}</pre>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="raster">
        <div className="karte">
          <h2>Bearbeiten</h2>
          <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 12 }}>Tarif und KV-Bezirk wirken im Programm der Praxis beim nächsten Abgleich (beim Öffnen, spätestens nach sechs Stunden).</p>
          <form action={lizenzBearbeiten} className="formular">
            <input type="hidden" name="nr" value={l.nr} />
            <label className="feld">
              Kunde
              <select name="kunde" defaultValue={l.kunde_id ?? ''}>
                <option value="">— ohne —</option>
                {kunden.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.praxis}
                  </option>
                ))}
              </select>
            </label>
            <label className="feld">
              KV-Bezirk
              <select name="region" defaultValue={l.region}>
                {VERFUEGBARE_REGIONEN.some((r) => r.id === l.region) ? null : <option value={l.region}>{l.region}</option>}
                {VERFUEGBARE_REGIONEN.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="feld">
              Preis je Monat (€, netto)
              <input type="text" name="preis" inputMode="decimal" defaultValue={(l.preis_monat_cent / 100).toString().replace('.', ',')} required />
            </label>
            <label className="feld">
              Notiz
              <textarea name="notiz" defaultValue={l.notiz} maxLength={2000} />
            </label>
            <div className="knoepfe">
              <button type="submit" className="knopf klein">
                Speichern
              </button>
            </div>
          </form>
        </div>

        <div className="karte">
          <h2>{l.gesperrt ? 'Sperre aufheben' : 'Sperren'}</h2>
          <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 12 }}>
            Für Erstattung, Rückbuchung oder weitergegebene Zugangsdaten. Das Programm der Praxis sperrt beim nächsten Abgleich (beim Öffnen, spätestens nach sechs Stunden); nur ein
            Rechner, der nie mehr ins Internet geht, bleibt bis zum Datum nutzbar{tageZwischen(heute, l.bis) > 0 ? ` (${abstand(heute, l.bis)})` : ''}.
          </p>
          <form action={lizenzSperren} className="formular">
            <input type="hidden" name="nr" value={l.nr} />
            <input type="hidden" name="sperren" value={l.gesperrt ? '0' : '1'} />
            {l.gesperrt ? null : (
              <label className="feld">
                Grund
                <input type="text" name="grund" placeholder="z. B. Erstattung am …" required maxLength={300} />
              </label>
            )}
            <div className="knoepfe">
              {l.gesperrt ? (
                <button type="submit" className="knopf klein">
                  Sperre aufheben
                </button>
              ) : (
                <Bestaetigen frage={`Lizenz ${l.nr} wirklich sperren?`}>Lizenz sperren</Bestaetigen>
              )}
            </div>
          </form>
        </div>
      </div>

      {verlauf.length > 0 ? (
        <div className="karte">
          <h2>Verlauf</h2>
          <div className="tabelle">
            <table>
              <tbody>
                {verlauf.map((p) => (
                  <tr key={p.id}>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--tinte-3)' }}>{zeitpunkt(p.zeit)}</td>
                    <td>
                      {p.aktion}
                      {p.details ? <span className="neben">{p.details}</span> : null}
                    </td>
                    <td style={{ color: 'var(--tinte-3)' }}>{p.wer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </>
  )
}
