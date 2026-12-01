import type { Metadata } from 'next'
import { ladeProtokoll } from '@/lib/admin/daten'
import { zeitpunkt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { Meldung, Seitenkopf, eins, type Suche } from '../../teile'

export const metadata: Metadata = { title: 'Protokoll' }

const WER = [
  { id: '', titel: 'Alles' },
  { id: 'paddle', titel: 'Paddle' },
  { id: 'admin', titel: 'Adminbereich' },
  { id: 'system', titel: 'Anmeldeversuche' },
]

export default async function Protokoll({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const suche = await searchParams
  const wer = eins(suche.wer)
  const alle = await ladeProtokoll(500)
  const liste = alle.filter((p) => !wer || (wer === 'admin' ? p.wer.includes('@') : p.wer === wer))

  return (
    <>
      <Seitenkopf titel="Protokoll" text="Wer wann was getan hat: Käufe von Paddle, Änderungen hier, Anmeldungen. Die letzten 500 Einträge." />
      <Meldung suche={suche} />
      <div className="filter">
        {WER.map((w) => (
          <a key={w.id} href={w.id ? `/admin/protokoll?wer=${w.id}` : '/admin/protokoll'} aria-current={w.id === wer}>
            {w.titel}
          </a>
        ))}
      </div>
      <div className="karte">
        {liste.length === 0 ? (
          <p className="leer">Keine Einträge.</p>
        ) : (
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Zeit</th>
                  <th>Was</th>
                  <th>Betrifft</th>
                  <th>Wer</th>
                </tr>
              </thead>
              <tbody>
                {liste.map((p) => (
                  <tr key={p.id}>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--tinte-3)' }}>{zeitpunkt(p.zeit)}</td>
                    <td>
                      <b>{p.aktion}</b>
                      {p.details ? <span className="neben">{p.details}</span> : null}
                    </td>
                    <td>
                      {p.ziel.startsWith('ZL-') ? (
                        <a className="mono" href={`/admin/lizenzen/${encodeURIComponent(p.ziel)}`}>
                          {p.ziel}
                        </a>
                      ) : p.ziel.startsWith('kunde:') ? (
                        <a href={`/admin/kunden/${p.ziel.slice(6)}`}>Kunde {p.ziel.slice(6)}</a>
                      ) : (
                        p.ziel || '—'
                      )}
                    </td>
                    <td style={{ color: 'var(--tinte-3)' }}>{p.wer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
