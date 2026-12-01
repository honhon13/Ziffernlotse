import type { Metadata } from 'next'
import { alsTag } from '@kern/produkt/lizenzstand'
import { KUNDENSTATUS, ladeKunden } from '@/lib/admin/daten'
import { TT_MM_JJJJ, abstand } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { KundenMarke, Meldung, Seitenkopf, eins, type Suche } from '../../teile'

export const metadata: Metadata = { title: 'Kunden' }

export default async function Kunden({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const suche = await searchParams
  const q = eins(suche.q).slice(0, 100)
  const status = eins(suche.status)
  const alle = await ladeKunden(q)
  const liste = status ? alle.filter((k) => k.status === status) : alle
  const heute = alsTag(Date.now())
  const link = (s: string) => `/admin/kunden?${new URLSearchParams({ ...(q ? { q } : {}), ...(s ? { status: s } : {}) })}`

  return (
    <>
      <Seitenkopf titel="Kunden" text="Praxen mit Lizenz, Interessenten und Tester.">
        <a className="knopf klein" href="/admin/export/kunden">
          CSV
        </a>
        <a className="knopf haupt klein" href="/admin/kunden/neu">
          Kunde anlegen
        </a>
      </Seitenkopf>
      <Meldung suche={suche} />

      <div className="filter">
        <a href={link('')} aria-current={!status}>
          Alle<b>{alle.length}</b>
        </a>
        {Object.entries(KUNDENSTATUS).map(([id, name]) => (
          <a key={id} href={link(id)} aria-current={status === id}>
            {name}
            <b>{alle.filter((k) => k.status === id).length}</b>
          </a>
        ))}
        <form>
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <input type="search" name="q" defaultValue={q} placeholder="Praxis, E-Mail, Ort …" aria-label="Suchen" />
          <button className="knopf klein" type="submit">
            Suchen
          </button>
        </form>
      </div>

      <div className="karte">
        {liste.length === 0 ? (
          <p className="leer">{q || status ? 'Keine Treffer.' : 'Noch keine Kunden. Käufe über Paddle erscheinen hier von selbst.'}</p>
        ) : (
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Praxis</th>
                  <th>Kontakt</th>
                  <th>Status</th>
                  <th className="zahl-r">Lizenzen</th>
                  <th>Lizenz bis</th>
                  <th>Seit</th>
                </tr>
              </thead>
              <tbody>
                {liste.map((k) => (
                  <tr key={k.id}>
                    <td>
                      <a href={`/admin/kunden/${k.id}`}>{k.praxis}</a>
                      {k.ort ? <span className="neben">{k.ort}</span> : null}
                    </td>
                    <td>
                      {k.ansprechpartner || '—'}
                      {k.email ? <span className="neben">{k.email}</span> : null}
                    </td>
                    <td>
                      <KundenMarke status={k.status} />
                    </td>
                    <td className="zahl-r">{k.lizenzen}</td>
                    <td>
                      {k.laufend_bis ? (
                        <>
                          {TT_MM_JJJJ(k.laufend_bis)}
                          <span className="neben">{abstand(heute, k.laufend_bis)}</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>{TT_MM_JJJJ(alsTag(k.angelegt))}</td>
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
