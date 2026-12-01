import type { Metadata } from 'next'
import { alsTag, tageZwischen } from '@kern/produkt/lizenzstand'
import { ladeLizenzen, type LizenzZeile } from '@/lib/admin/daten'
import { BALD_TAGE, TT_MM_JJJJ, abstand, euro, lizenzStatus } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { LizenzMarke, Meldung, Seitenkopf, TarifMarke, eins, type Suche } from '../../teile'

export const metadata: Metadata = { title: 'Lizenzen' }

const FILTER: { id: string; titel: string; passt: (l: LizenzZeile, heute: string) => boolean }[] = [
  { id: '', titel: 'Alle', passt: () => true },
  { id: 'laufend', titel: 'Laufend', passt: (l, h) => ['aktiv', 'laeuftAus', 'gekuendigt'].includes(lizenzStatus(l, h)) },
  { id: 'bald', titel: `Läuft in ${BALD_TAGE} Tagen aus`, passt: (l, h) => !l.gesperrt && tageZwischen(h, l.bis) <= BALD_TAGE && tageZwischen(h, l.bis) >= -14 },
  { id: 'gekuendigt', titel: 'Gekündigt', passt: (l, h) => lizenzStatus(l, h) === 'gekuendigt' },
  { id: 'abgelaufen', titel: 'Abgelaufen', passt: (l, h) => ['abgelaufen', 'kulanz'].includes(lizenzStatus(l, h)) },
  { id: 'gesperrt', titel: 'Gesperrt', passt: (l) => l.gesperrt },
  { id: 'pro', titel: 'Pro', passt: (l) => l.tarif === 'pro' },
  { id: 'basis', titel: 'Basis', passt: (l) => l.tarif === 'basis' },
]

export default async function Lizenzen({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const suche = await searchParams
  const stand = eins(suche.stand)
  const q = eins(suche.q).trim().toLowerCase().slice(0, 100)
  const heute = alsTag(Date.now())
  const alle = (await ladeLizenzen()).filter((l) => !q || l.nr.toLowerCase().includes(q) || (l.praxis ?? '').toLowerCase().includes(q))
  const filter = FILTER.find((f) => f.id === stand) ?? FILTER[0]
  const liste = alle.filter((l) => filter.passt(l, heute))

  return (
    <>
      <Seitenkopf titel="Lizenzen" text="Jede Lizenz mit Tarif, Laufzeit und Stand. Käufe über Paddle kommen von selbst hinzu.">
        <a className="knopf klein" href="/admin/export/lizenzen">
          CSV
        </a>
        <a className="knopf haupt klein" href="/admin/lizenzen/neu">
          Lizenz ausstellen
        </a>
      </Seitenkopf>
      <Meldung suche={suche} />

      <div className="filter">
        {FILTER.map((f) => (
          <a key={f.id} href={`/admin/lizenzen?${new URLSearchParams({ ...(f.id ? { stand: f.id } : {}), ...(q ? { q } : {}) })}`} aria-current={f.id === filter.id}>
            {f.titel}
            <b>{alle.filter((l) => f.passt(l, heute)).length}</b>
          </a>
        ))}
        <form>
          {stand ? <input type="hidden" name="stand" value={stand} /> : null}
          <input type="search" name="q" defaultValue={q} placeholder="Nummer oder Praxis" aria-label="Suchen" />
          <button className="knopf klein" type="submit">
            Suchen
          </button>
        </form>
      </div>

      <div className="karte">
        {liste.length === 0 ? (
          <p className="leer">Keine Lizenzen in dieser Auswahl.</p>
        ) : (
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Lizenz</th>
                  <th>Praxis</th>
                  <th>Tarif</th>
                  <th>Erworben</th>
                  <th>Gültig bis</th>
                  <th>Stand</th>
                  <th>Quelle</th>
                  <th className="zahl-r">je Monat</th>
                </tr>
              </thead>
              <tbody>
                {liste.map((l) => (
                  <tr key={l.nr}>
                    <td>
                      <a className="mono" href={`/admin/lizenzen/${encodeURIComponent(l.nr)}`}>
                        {l.nr}
                      </a>
                    </td>
                    <td>{l.kunde_id ? <a href={`/admin/kunden/${l.kunde_id}`}>{l.praxis}</a> : '—'}</td>
                    <td>
                      <TarifMarke tarif={l.tarif} />
                    </td>
                    <td>{TT_MM_JJJJ(alsTag(l.angelegt))}</td>
                    <td>
                      {TT_MM_JJJJ(l.bis)}
                      <span className="neben">{abstand(heute, l.bis)}</span>
                    </td>
                    <td>
                      <LizenzMarke status={lizenzStatus(l, heute)} />
                    </td>
                    <td>{l.quelle === 'paddle' ? 'Paddle' : 'von Hand'}</td>
                    <td className="zahl-r">{euro(l.preis_monat_cent)}</td>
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
