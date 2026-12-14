import type { Metadata } from 'next'
import { alsTag, tageZwischen, testDauer, testEnde, TESTTAGE } from '@kern/produkt/lizenzstand'
import { ladeDownloads, ladeKunden, ladeLizenzen } from '@/lib/admin/daten'
import { TEST_AUFBEWAHRUNG_TAGE } from '@/lib/admin/erfassung'
import { TT_MM_JJJJ, abstand } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { Anteile, KundenMarke, Meldung, Saeulen, Seitenkopf, Zahl, eins, type Suche } from '../../teile'

export const metadata: Metadata = { title: 'Testversionen' }

const ZEITRAEUME = [
  { id: '30', titel: '30 Tage' },
  { id: '90', titel: '90 Tage' },
  { id: '365', titel: '12 Monate' },
]
const PLATTFORM: Record<string, string> = { windows: 'Windows', mac: 'Mac' }

export default async function Testversionen({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const suche = await searchParams
  const zeitraum = ZEITRAEUME.find((z) => z.id === eins(suche.zeit)) ?? ZEITRAEUME[0]
  const tage = Number(zeitraum.id)
  const heute = alsTag(Date.now())
  const [downloads, kunden, lizenzen] = await Promise.all([ladeDownloads(tage), ladeKunden(), ladeLizenzen()])
  // Testlizenz je Praxis: Ihr Datum ist das echte Testende (Standard TESTTAGE, im Admin je Praxis änderbar).
  const testlizenz = new Map(lizenzen.filter((l) => l.quelle === 'test' && l.kunde_id != null).map((l) => [l.kunde_id!, l]))
  const im = downloads.filter((d) => tageZwischen(d.tag, heute) < tage)
  const neu = im.filter((d) => d.art === 'einrichtung')
  const updates = im.filter((d) => d.art === 'aktualisierung')
  const summe = (liste: typeof im) => liste.reduce((s, d) => s + d.anzahl, 0)

  // Säulen: je Tag (30 Tage) oder je Woche/Monat.
  const schritt = tage <= 30 ? 1 : tage <= 90 ? 7 : 30
  const saeulen = Array.from({ length: Math.ceil(tage / schritt) }, (_, i) => {
    const bis = Math.ceil(tage / schritt) - 1 - i
    const von = bis * schritt
    const start = alsTag(Date.now() - (von + schritt - 1) * 86_400_000)
    const wert = neu.filter((d) => {
      const alter = tageZwischen(d.tag, heute)
      return alter >= von && alter < von + schritt
    })
    return { name: `${start.slice(8, 10)}.${start.slice(5, 7)}.`, titel: schritt === 1 ? TT_MM_JJJJ(start) : `ab ${TT_MM_JJJJ(start)}`, wert: summe(wert) }
  })

  const jePlattform = Object.entries(PLATTFORM).map(([id, name]) => ({ name, wert: summe(neu.filter((d) => d.plattform === id)) }))
  const laender = new Map<string, number>()
  for (const d of neu) laender.set(d.land || '??', (laender.get(d.land || '??') ?? 0) + d.anzahl)
  const jeLand = [...laender].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([land, wert]) => ({ name: land === '??' ? 'unbekannt' : land, wert }))

  const tester = kunden
    .filter((k) => k.status === 'test' || k.status === 'interessent')
    .sort((a, b) => new Date(b.test_seit ?? b.angelegt).getTime() - new Date(a.test_seit ?? a.angelegt).getTime())
  const gewonnen = kunden.filter((k) => k.status === 'kunde' && tageZwischen(alsTag(k.angelegt), heute) < tage).length

  return (
    <>
      <Seitenkopf titel="Testversionen" text={`Wer die Testversion (Standard ${TESTTAGE} Tage, je Praxis über ihre Testlizenz änderbar) geladen hat, und wie viele Downloads es gab.`}>
        <a className="knopf haupt klein" href="/admin/kunden/neu">
          Tester erfassen
        </a>
      </Seitenkopf>
      <Meldung suche={suche} />

      <div className="filter">
        {ZEITRAEUME.map((z) => (
          <a key={z.id} href={`/admin/testversionen?zeit=${z.id}`} aria-current={z.id === zeitraum.id}>
            {z.titel}
          </a>
        ))}
      </div>

      <div className="zahlen">
        <Zahl betont titel="Downloads der Testversion" wert={summe(neu)} unter={`in ${zeitraum.titel}`} />
        <Zahl titel="Updates geladen" wert={summe(updates)} unter="Programme, die sich selbst aktualisiert haben" />
        <Zahl titel="Erfasste Tester" wert={tester.length} unter="Status Interessent oder Testet" />
        <Zahl titel="Neue Kunden" wert={gewonnen} unter={summe(neu) ? `≈ ${Math.round((gewonnen / summe(neu)) * 100)} % der Downloads` : `in ${zeitraum.titel}`} />
      </div>

      <div className="karte">
        <h2>
          Downloads der Testversion <small>{schritt === 1 ? 'je Tag' : schritt === 7 ? 'je Woche' : 'je 30 Tage'}</small>
        </h2>
        <Saeulen beschriftung="Downloads der Testversion" werte={saeulen} />
      </div>

      <div className="raster">
        <div className="karte">
          <h2>Nach Plattform</h2>
          {summe(neu) ? <Anteile zeilen={jePlattform} format={(n) => String(n)} /> : <p className="leer">Noch keine Downloads in diesem Zeitraum.</p>}
        </div>
        <div className="karte">
          <h2>Nach Land</h2>
          {jeLand.length ? <Anteile zeilen={jeLand} format={(n) => String(n)} /> : <p className="leer">Noch keine Downloads in diesem Zeitraum.</p>}
        </div>
      </div>

      <div className="karte">
        <div className="kopf2">
          <h2>Praxen im Test</h2>
          <a href="/admin/kunden?status=test">Alle</a>
        </div>
        {tester.length === 0 ? (
          <p className="leer">Noch niemand. Wer die Testversion auf der Website lädt, erscheint hier mit Praxis und E-Mail-Adresse.</p>
        ) : (
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Praxis</th>
                  <th>Kontakt</th>
                  <th>Status</th>
                  <th>Geladen</th>
                  <th>Test endet</th>
                  <th>Kontakt</th>
                </tr>
              </thead>
              <tbody>
                {tester.map((k) => {
                  const beginn = new Date(k.test_seit ?? k.angelegt).getTime()
                  const lizenz = testlizenz.get(k.id)
                  const ende = lizenz?.bis ?? testEnde(alsTag(beginn))
                  return (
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
                      <td>
                        {TT_MM_JJJJ(alsTag(beginn))}
                        {k.test_plattform ? (
                          <span className="neben">
                            {k.test_plattform === 'mac' ? 'Mac' : 'Windows'}
                            {k.test_downloads > 1 ? ` · ${k.test_downloads}× geladen` : ''}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {k.status !== 'test' ? (
                          '—'
                        ) : lizenz ? (
                          <a href={`/admin/lizenzen/${encodeURIComponent(lizenz.nr)}`} title="Testzeit ändern">
                            {TT_MM_JJJJ(ende)} ({abstand(heute, ende)})
                          </a>
                        ) : (
                          `${TT_MM_JJJJ(ende)} (${abstand(heute, ende)})`
                        )}
                        {lizenz ? <span className="neben">{testDauer(alsTag(new Date(lizenz.angelegt)), lizenz.bis)} Tage</span> : null}
                      </td>
                      <td>{k.kontakt_erlaubt ? <span className="stand gut">erlaubt</span> : <span className="stand neutral">nein</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p style={{ color: 'var(--tinte-3)', fontSize: 13.5, marginTop: 16 }}>
        Wer auf der Website lädt, trägt Praxis und E-Mail-Adresse ein. Ohne Kauf werden Tester nach {TEST_AUFBEWAHRUNG_TAGE} Tagen gelöscht (so steht es in der
        Datenschutzerklärung). „Kontakt erlaubt" heißt: Die Praxis hat zugestimmt, im Test per E-Mail angesprochen zu werden — sonst nur auf ihre Fragen antworten.
      </p>
    </>
  )
}
