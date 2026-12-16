import type { Metadata } from 'next'
import { alsTag } from '@kern/produkt/lizenzstand'
import { KUNDENSTATUS, ladeKunden } from '@/lib/admin/daten'
import { TT_MM_JJJJ, abstand, euro, gebuehrFehlt, gebuehrText, zahlt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { KundenMarke, Meldung, Seitenkopf, eins, type Suche } from '../../teile'

export const metadata: Metadata = { title: 'Kunden' }

export default async function Kunden({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const suche = await searchParams
  const q = eins(suche.q).slice(0, 100)
  const status = eins(suche.status)
  const alle = await ladeKunden(q)
  // „deaktiviert“ ist ein eigener Filter; die Status-Filter zeigen nur aktive Kunden.
  const liste = status === 'deaktiviert' ? alle.filter((k) => !k.aktiv) : status ? alle.filter((k) => k.aktiv && k.status === status) : alle
  const zahlende = alle.filter(zahlt)
  const mrr = zahlende.reduce((s, k) => s + (k.gebuehr_monat_cent ?? 0), 0)
  const ohneGebuehr = alle.filter(gebuehrFehlt).length
  const heute = alsTag(Date.now())
  const link = (s: string) => `/admin/kunden?${new URLSearchParams({ ...(q ? { q } : {}), ...(s ? { status: s } : {}) })}`

  return (
    <>
      <Seitenkopf titel="Kunden" text={`Praxen mit Lizenz, Interessenten und Tester. ${zahlende.length} zahlende Kunden, zusammen ${euro(mrr)} im Monat (MRR).`}>
        <a className="knopf klein" href="/admin/export/kunden">
          CSV
        </a>
        <a className="knopf haupt klein" href="/admin/kunden/neu">
          Kunde anlegen
        </a>
      </Seitenkopf>
      <Meldung suche={suche} />
      {ohneGebuehr ? (
        <p className="meldung hinweis">
          {ohneGebuehr === 1 ? 'Ein Kunde hat' : `${ohneGebuehr} Kunden haben`} Status „Kunde“, aber keine monatliche Gebühr — {ohneGebuehr === 1 ? 'er zählt' : 'sie zählen'} nicht in der MRR. In der Spalte „Gebühr“ steht dann „fehlt“.
        </p>
      ) : null}

      <div className="filter">
        <a href={link('')} aria-current={!status}>
          Alle<b>{alle.length}</b>
        </a>
        {Object.entries(KUNDENSTATUS).map(([id, name]) => (
          <a key={id} href={link(id)} aria-current={status === id}>
            {name}
            <b>{alle.filter((k) => k.aktiv && k.status === id).length}</b>
          </a>
        ))}
        {alle.some((k) => !k.aktiv) ? (
          <a href={link('deaktiviert')} aria-current={status === 'deaktiviert'}>
            Deaktiviert<b>{alle.filter((k) => !k.aktiv).length}</b>
          </a>
        ) : null}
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
                  <th>Arzt (Login)</th>
                  <th>Kontakt</th>
                  <th>Status</th>
                  <th>Gebühr</th>
                  <th className="zahl-r">Lizenzen</th>
                  <th>Lizenz bis</th>
                  <th>Seit</th>
                </tr>
              </thead>
              <tbody>
                {liste.map((k) => (
                  <tr key={k.id} style={k.aktiv ? undefined : { opacity: 0.6 }}>
                    <td>
                      <a href={`/admin/kunden/${k.id}`}>{k.praxis}</a>
                      {k.ort ? <span className="neben">{k.ort}</span> : null}
                    </td>
                    <td>
                      {k.arzt_name || (k.arzt_name === null ? <span style={{ color: 'var(--tinte-3)' }}>kein Konto</span> : <span className="stand warn">fehlt</span>)}
                      {k.arzt_lanr ? <span className="neben mono">LANR {k.arzt_lanr}</span> : null}
                    </td>
                    <td>
                      {k.ansprechpartner || '—'}
                      {k.email ? <span className="neben">{k.email}</span> : null}
                    </td>
                    <td>
                      <KundenMarke status={k.status} aktiv={k.aktiv} />
                    </td>
                    <td>
                      {zahlt(k) ? (
                        gebuehrText(k.gebuehr_monat_cent)
                      ) : gebuehrFehlt(k) ? (
                        <span className="stand warn">fehlt</span>
                      ) : (
                        <span style={{ color: 'var(--tinte-3)' }}>zahlt nicht</span>
                      )}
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
