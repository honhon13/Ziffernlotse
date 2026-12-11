import type { Metadata } from 'next'
import { alsTag, tageZwischen } from '@kern/produkt/lizenzstand'
import { ladeDownloads, ladeKosten, ladeKunden, ladeLizenzen, ladeProtokoll, ladeZahlungen } from '@/lib/admin/daten'
import { BALD_TAGE, TT_MM_JJJJ, abstand, euro, lizenzStatus, umsatzJeMonat, umsatzlage, verlaengerungen, zeitpunkt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { LizenzMarke, Meldung, Saeulen, Seitenkopf, TarifMarke, Zahl, type Suche } from '../teile'

export const metadata: Metadata = { title: 'Übersicht' }

const MONAT = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('de-DE', { month: 'short', timeZone: 'UTC' })

export default async function Uebersicht({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const suche = await searchParams
  const heute = alsTag(Date.now())
  const [lizenzen, zahlungen, kunden, downloads, kosten, protokoll] = await Promise.all([ladeLizenzen(), ladeZahlungen(), ladeKunden(), ladeDownloads(60), ladeKosten(), ladeProtokoll(8)])

  const lage = umsatzlage(kunden, lizenzen, heute)
  const kostenMonat = kosten.filter((k) => k.aktiv).reduce((s, k) => s + k.betrag_monat_cent, 0)
  const ergebnis = lage.mrr - lage.gebuehrMonat - kostenMonat
  const bald = lizenzen.filter((l) => ['laeuftAus', 'kulanz', 'gekuendigt'].includes(lizenzStatus(l, heute)) && tageZwischen(heute, l.bis) <= BALD_TAGE)
  const erneuerung = verlaengerungen(lizenzen, heute, 90, kunden)
  const monate = umsatzJeMonat(zahlungen, heute, 12)
  const neu30 = downloads.filter((d) => d.art === 'einrichtung' && tageZwischen(d.tag, heute) < 30).reduce((s, d) => s + d.anzahl, 0)
  const tester = kunden.filter((k) => k.aktiv && (k.status === 'test' || k.status === 'interessent')).length
  const neueKunden30 = lizenzen.filter((l) => tageZwischen(alsTag(l.angelegt), heute) < 30).length

  return (
    <>
      <Seitenkopf titel="Übersicht" text={`Stand ${TT_MM_JJJJ(heute)} — alle Beträge netto.`}>
        <a className="knopf klein" href="/admin/kunden/neu">
          Kunde anlegen
        </a>
        <a className="knopf haupt klein" href="/admin/lizenzen/neu">
          Lizenz ausstellen
        </a>
      </Seitenkopf>
      <Meldung suche={suche} />
      {lage.ohneGebuehr ? (
        <p className="meldung hinweis">
          {lage.ohneGebuehr === 1 ? 'Ein Kunde hat' : `${lage.ohneGebuehr} Kunden haben`} Status „Kunde“, aber keine monatliche Gebühr und {lage.ohneGebuehr === 1 ? 'fehlt' : 'fehlen'} darum in der MRR. <a href="/admin/kunden?status=kunde">Gebühr nachtragen</a>
        </p>
      ) : null}

      <div className="zahlen">
        <Zahl betont titel="Wiederkehrend je Monat (MRR)" wert={euro(lage.mrr)} unter={`${euro(lage.arr)} im Jahr (ARR)`} />
        <Zahl titel="Zahlende Kunden" wert={lage.zahlend} unter={`${lage.jeGebuehr.map((g) => `${g.anzahl} ${g.name}`).join(' · ')} · ${lage.laufend} laufende Lizenzen`} />
        <Zahl titel="Laufen in 30 Tagen aus" wert={bald.length} unter={erneuerung.lizenzen.length ? `${euro(erneuerung.betrag)} Verlängerungen in 90 Tagen` : 'keine Verlängerung in 90 Tagen'} />
        <Zahl titel="Downloads (30 Tage)" wert={neu30} unter={`${tester} Interessenten und Tester · ${neueKunden30} neue Lizenzen`} />
      </div>

      <div className="raster">
        <div className="karte">
          <div className="kopf2">
            <h2>
              Umsatz je Monat <small>netto, letzte 12 Monate</small>
            </h2>
            <a href="/admin/umsatz">Details</a>
          </div>
          <Saeulen beschriftung="Netto-Umsatz je Monat" werte={monate.map((m) => ({ name: MONAT(m.monat), titel: m.monat, wert: m.netto }))} format={(n) => euro(n)} />
        </div>
        <div className="karte">
          <div className="kopf2">
            <h2>Ergebnis je Monat</h2>
            <a href="/admin/umsatz">Kosten pflegen</a>
          </div>
          <dl className="angaben">
            <dt>MRR</dt>
            <dd>{euro(lage.mrr)}</dd>
            <dt>Gebühren Paddle (geschätzt)</dt>
            <dd>− {euro(lage.gebuehrMonat)}</dd>
            <dt>Laufende Kosten</dt>
            <dd>− {euro(kostenMonat)}</dd>
            <dt>
              <b>Bleibt</b>
            </dt>
            <dd>
              <b style={{ color: ergebnis < 0 ? 'var(--rot)' : 'var(--gruen)' }}>{euro(ergebnis)}</b>
            </dd>
            {lage.mrrGekuendigt > 0 ? (
              <>
                <dt>Davon gekündigt</dt>
                <dd>{euro(lage.mrrGekuendigt)} fallen zum Laufzeitende weg</dd>
              </>
            ) : null}
          </dl>
        </div>
      </div>

      <div className="karte">
        <div className="kopf2">
          <h2>
            Bald fällig <small>nächste {BALD_TAGE} Tage und Kulanzfrist</small>
          </h2>
          <a href="/admin/lizenzen?stand=bald">Alle</a>
        </div>
        {bald.length === 0 ? (
          <p className="leer">Keine Lizenz läuft in den nächsten {BALD_TAGE} Tagen aus.</p>
        ) : (
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Praxis</th>
                  <th>Lizenz</th>
                  <th>Tarif</th>
                  <th>Gültig bis</th>
                  <th>Stand</th>
                </tr>
              </thead>
              <tbody>
                {bald.map((l) => (
                  <tr key={l.nr}>
                    <td>{l.kunde_id ? <a href={`/admin/kunden/${l.kunde_id}`}>{l.praxis}</a> : '—'}</td>
                    <td>
                      <a href={`/admin/lizenzen/${encodeURIComponent(l.nr)}`} className="mono">
                        {l.nr}
                      </a>
                    </td>
                    <td>
                      <TarifMarke tarif={l.tarif} />
                    </td>
                    <td>
                      {TT_MM_JJJJ(l.bis)}
                      <span className="neben">{abstand(heute, l.bis)}</span>
                    </td>
                    <td>
                      <LizenzMarke status={lizenzStatus(l, heute)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="karte">
        <div className="kopf2">
          <h2>Zuletzt</h2>
          <a href="/admin/protokoll">Protokoll</a>
        </div>
        {protokoll.length === 0 ? (
          <p className="leer">Noch nichts geschehen.</p>
        ) : (
          <div className="tabelle">
            <table>
              <tbody>
                {protokoll.map((p) => (
                  <tr key={p.id}>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--tinte-3)' }}>{zeitpunkt(p.zeit)}</td>
                    <td>
                      <b>{p.aktion}</b> {p.ziel ? <span className="mono">{p.ziel}</span> : null}
                      {p.details ? <span className="neben">{p.details}</span> : null}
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
