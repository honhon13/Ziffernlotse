import type { Metadata } from 'next'
import { alsTag } from '@kern/produkt/lizenzstand'
import { TARIFE, preisJahr, preistext } from '@kern/produkt/tarife'
import { ladeKosten, ladeLizenzen, ladeZahlungen } from '@/lib/admin/daten'
import { PADDLE_FEST_CENT, PADDLE_PROZENT, TT_MM_JJJJ, abstand, euro, laeuft, umsatzJeMonat, umsatzlage, verlaengerungen } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { kostenSpeichern, kostenUmschalten } from '../../aktionen'
import { Anteile, Meldung, Saeulen, Seitenkopf, TarifMarke, Zahl, type Suche } from '../../teile'
import { Bestaetigen } from '../../werkzeuge'

export const metadata: Metadata = { title: 'Umsatz und Kosten' }

const MONAT = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('de-DE', { month: 'short', year: '2-digit', timeZone: 'UTC' })

export default async function Umsatz({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const heute = alsTag(Date.now())
  const [lizenzen, zahlungen, kosten] = await Promise.all([ladeLizenzen(), ladeZahlungen(), ladeKosten()])
  const lage = umsatzlage(lizenzen, heute)
  const kostenMonat = kosten.filter((k) => k.aktiv).reduce((s, k) => s + k.betrag_monat_cent, 0)
  const ergebnis = lage.mrr - lage.gebuehrMonat - kostenMonat
  const monate = umsatzJeMonat(zahlungen, heute, 12)
  const jahr = heute.slice(0, 4)
  const diesesJahr = zahlungen.filter((z) => !z.erstattet && new Date(z.bezahlt_am).toISOString().startsWith(jahr)).reduce((s, z) => s + z.netto_cent, 0)
  const erstattet = zahlungen.filter((z) => z.erstattet).reduce((s, z) => s + z.netto_cent, 0)
  const v90 = verlaengerungen(lizenzen, heute, 90)
  const laufende = lizenzen.filter((l) => laeuft(l, heute))
  const jeTarif = TARIFE.map((t) => {
    const liste = laufende.filter((l) => l.tarif === t.id)
    return { t, anzahl: liste.length, mrr: liste.reduce((s, l) => s + l.preis_monat_cent, 0) }
  })

  return (
    <>
      <Seitenkopf titel="Umsatz und Kosten" text="Wiederkehrender Umsatz aus den laufenden Lizenzen, eingegangene Zahlungen und was davon bleibt. Alle Beträge netto.">
        <a className="knopf klein" href="/admin/export/zahlungen">
          Zahlungen als CSV
        </a>
      </Seitenkopf>
      <Meldung suche={await searchParams} />

      <div className="zahlen">
        <Zahl betont titel="MRR" wert={euro(lage.mrr)} unter={`ARR ${euro(lage.arr)}`} />
        <Zahl titel={`Eingenommen ${jahr}`} wert={euro(diesesJahr)} unter={erstattet ? `${euro(erstattet)} erstattet (nicht enthalten)` : 'ohne Erstattungen'} />
        <Zahl titel="Verlängerungen in 90 Tagen" wert={euro(v90.betrag)} unter={`${v90.lizenzen.length} Lizenzen, nicht gekündigt`} />
        <Zahl titel="Bleibt je Monat" wert={<span style={{ color: ergebnis < 0 ? '#b91c1c' : undefined }}>{euro(ergebnis)}</span>} unter="MRR − Paddle − laufende Kosten" />
      </div>

      <div className="karte">
        <h2>
          Eingegangene Zahlungen <small>netto je Monat</small>
        </h2>
        <Saeulen beschriftung="Netto-Zahlungen je Monat" werte={monate.map((m) => ({ name: MONAT(m.monat), titel: `${m.monat} · ${m.anzahl} Zahlungen`, wert: m.netto }))} format={(n) => euro(n)} />
        <p style={{ color: 'var(--tinte-3)', fontSize: 13.5, marginTop: 10 }}>Abgerechnet wird jährlich im Voraus — darum stehen die Beträge im Monat des Kaufs bzw. der Verlängerung, die MRR verteilt sie auf zwölf Monate.</p>
      </div>

      <div className="raster">
        <div className="karte">
          <h2>MRR nach Tarif</h2>
          <Anteile zeilen={jeTarif.map((j) => ({ name: `${j.t.name} (${j.anzahl})`, wert: j.mrr }))} />
          <div className="tabelle" style={{ marginTop: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>Tarif</th>
                  <th className="zahl-r">Preis</th>
                  <th className="zahl-r">Lizenzen</th>
                  <th className="zahl-r">MRR</th>
                </tr>
              </thead>
              <tbody>
                {jeTarif.map((j) => (
                  <tr key={j.t.id}>
                    <td>
                      <TarifMarke tarif={j.t.id} />
                    </td>
                    <td className="zahl-r">
                      {preistext(j.t.preisMonat)}/Monat
                      <span className="neben">{preistext(preisJahr(j.t))}/Jahr</span>
                    </td>
                    <td className="zahl-r">{j.anzahl}</td>
                    <td className="zahl-r">{euro(j.mrr)}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <b>Summe</b>
                  </td>
                  <td className="zahl-r">Ø {euro(lage.jeLizenz)}</td>
                  <td className="zahl-r">
                    <b>{lage.laufend}</b>
                  </td>
                  <td className="zahl-r">
                    <b>{euro(lage.mrr)}</b>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="karte">
          <h2>Was bleibt je Monat</h2>
          <dl className="angaben">
            <dt>MRR</dt>
            <dd>{euro(lage.mrr)}</dd>
            <dt>
              Paddle ({PADDLE_PROZENT} % + {euro(PADDLE_FEST_CENT, true)} je Zahlung)
            </dt>
            <dd>− {euro(lage.gebuehrMonat)}</dd>
            {kosten
              .filter((k) => k.aktiv)
              .map((k) => (
                <div key={k.id} style={{ display: 'contents' }}>
                  <dt>{k.bezeichnung}</dt>
                  <dd>− {euro(k.betrag_monat_cent)}</dd>
                </div>
              ))}
            <dt>
              <b>Bleibt</b>
            </dt>
            <dd>
              <b style={{ color: ergebnis < 0 ? 'var(--rot)' : 'var(--gruen)' }}>{euro(ergebnis)}</b> · {euro(ergebnis * 12)} im Jahr
            </dd>
            {lage.mrrGekuendigt ? (
              <>
                <dt>Gekündigt</dt>
                <dd>{euro(lage.mrrGekuendigt)} MRR fallen zum Laufzeitende weg</dd>
              </>
            ) : null}
          </dl>
          <p style={{ color: 'var(--tinte-3)', fontSize: 13.5, marginTop: 12 }}>Vor Steuern. Die Gebühr von Paddle ist geschätzt — die tatsächliche steht je Zahlung unten, sobald Paddle sie meldet.</p>
        </div>
      </div>

      <div className="karte">
        <h2>Laufende Kosten</h2>
        {kosten.length ? (
          <div className="tabelle" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>Posten</th>
                  <th>Art</th>
                  <th className="zahl-r">je Monat</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {kosten.map((k) => (
                  <tr key={k.id} style={{ opacity: k.aktiv ? 1 : 0.55 }}>
                    <td>{k.bezeichnung}</td>
                    <td>{k.kategorie}</td>
                    <td className="zahl-r">{euro(k.betrag_monat_cent)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <form action={kostenUmschalten} style={{ display: 'inline' }}>
                        <input type="hidden" name="id" value={k.id} />
                        <button type="submit" className="knopf link">
                          {k.aktiv ? 'pausieren' : 'aktivieren'}
                        </button>
                      </form>{' '}
                      ·{' '}
                      <form action={kostenUmschalten} style={{ display: 'inline' }}>
                        <input type="hidden" name="id" value={k.id} />
                        <input type="hidden" name="loeschen" value="1" />
                        <Bestaetigen frage={`„${k.bezeichnung}" löschen?`} className="knopf link">
                          löschen
                        </Bestaetigen>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="leer" style={{ marginBottom: 14 }}>
            Noch keine Kosten erfasst — etwa Vercel, Domain, Claude API, Neon, Resend, Zertifikate.
          </p>
        )}
        <form action={kostenSpeichern} className="formular">
          <div className="reihe drei">
            <label className="feld">
              Posten
              <input type="text" name="bezeichnung" placeholder="z. B. Vercel Pro" required maxLength={120} />
            </label>
            <label className="feld">
              Betrag (€)
              <input type="text" name="betrag" inputMode="decimal" placeholder="20" required />
            </label>
            <label className="feld">
              Abgerechnet
              <select name="rhythmus" defaultValue="monat">
                <option value="monat">monatlich</option>
                <option value="jahr">jährlich</option>
              </select>
            </label>
          </div>
          <div className="reihe">
            <label className="feld">
              Art
              <select name="kategorie" defaultValue="Betrieb">
                <option>Betrieb</option>
                <option>KI</option>
                <option>Software</option>
                <option>Recht und Steuer</option>
                <option>Werbung</option>
                <option>Sonstiges</option>
              </select>
            </label>
            <div className="knoepfe" style={{ alignSelf: 'end' }}>
              <button type="submit" className="knopf klein">
                Kosten hinzufügen
              </button>
            </div>
          </div>
        </form>
      </div>

      <div className="karte">
        <h2>
          Zahlungen <small>über Paddle, neueste zuerst</small>
        </h2>
        {zahlungen.length === 0 ? (
          <p className="leer">Noch keine Zahlungen. Sie kommen über den Webhook von Paddle oder über Einstellungen → Abgleich mit Paddle.</p>
        ) : (
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Praxis</th>
                  <th>Tarif</th>
                  <th>Bezahlt bis</th>
                  <th className="zahl-r">Netto</th>
                  <th className="zahl-r">USt.</th>
                  <th className="zahl-r">Gebühr</th>
                </tr>
              </thead>
              <tbody>
                {zahlungen.slice(0, 100).map((z) => (
                  <tr key={z.transaktion} style={{ opacity: z.erstattet ? 0.55 : 1 }}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {TT_MM_JJJJ(alsTag(z.bezahlt_am))}
                      <span className="neben mono">{z.transaktion}</span>
                    </td>
                    <td>{z.kunde_id ? <a href={`/admin/kunden/${z.kunde_id}`}>{z.praxis}</a> : '—'}</td>
                    <td>
                      <TarifMarke tarif={z.tarif} />
                    </td>
                    <td>
                      {TT_MM_JJJJ(z.zeitraum_bis)}
                      {z.zeitraum_bis ? <span className="neben">{abstand(heute, z.zeitraum_bis)}</span> : null}
                    </td>
                    <td className="zahl-r">
                      {euro(z.netto_cent, true)} {z.waehrung !== 'EUR' ? z.waehrung : ''}
                      {z.erstattet ? <span className="neben">erstattet</span> : null}
                    </td>
                    <td className="zahl-r">{euro(z.steuer_cent, true)}</td>
                    <td className="zahl-r">{z.gebuehr_cent === null ? '—' : euro(z.gebuehr_cent, true)}</td>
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
