import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { alsTag } from '@kern/produkt/lizenzstand'
import { ladeKunde, ladeProtokoll, lizenzenVon, zahlungenVon } from '@/lib/admin/daten'
import { TT_MM_JJJJ, abstand, euro, gebuehrFehlt, gebuehrText, lizenzStatus, zahlt, zeitpunkt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { kundeAktivSetzen, kundeLoeschen } from '../../../aktionen'
import { KundenMarke, LizenzMarke, Meldung, Seitenkopf, TarifMarke, type Suche } from '../../../teile'
import { Bestaetigen } from '../../../werkzeuge'
import { KundeFormular } from '../formular'

export const metadata: Metadata = { title: 'Kunde' }

export default async function KundeSeite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Suche }) {
  await brauchtAdmin()
  const id = Number((await params).id)
  const kunde = Number.isInteger(id) && id > 0 ? await ladeKunde(id) : null
  if (!kunde) notFound()
  const [lizenzen, zahlungen, verlauf] = await Promise.all([lizenzenVon(id), zahlungenVon(id), ladeProtokoll(20, `kunde:${id}`)])
  const heute = alsTag(Date.now())
  const umsatz = zahlungen.filter((z) => !z.erstattet).reduce((s, z) => s + z.netto_cent, 0)

  return (
    <>
      <Seitenkopf
        titel={kunde.praxis}
        text={
          <>
            <KundenMarke status={kunde.status} aktiv={kunde.aktiv} /> · {zahlt(kunde) ? `zahlt ${gebuehrText(kunde.gebuehr_monat_cent)} im Monat` : 'zahlt nichts'} {kunde.ort ? `· ${kunde.ort}` : ''} · seit {TT_MM_JJJJ(alsTag(kunde.angelegt))}
            {kunde.paddle_kunde ? ' · über Paddle' : ''}
            {kunde.test_seit ? ` · Testversion geladen ${TT_MM_JJJJ(alsTag(kunde.test_seit))}${kunde.test_plattform ? ` (${kunde.test_plattform === 'mac' ? 'Mac' : 'Windows'})` : ''}` : ''}
          </>
        }
        zurueck={{ href: '/admin/kunden', titel: 'Kunden' }}
      >
        <a className="knopf haupt klein" href={`/admin/lizenzen/neu?kunde=${kunde.id}`}>
          Lizenz ausstellen
        </a>
      </Seitenkopf>
      <Meldung suche={await searchParams} />
      {gebuehrFehlt(kunde) ? <p className="meldung hinweis">Status „Kunde“, aber keine monatliche Gebühr gewählt — zählt darum nicht in der MRR. Unten unter Angaben Basis (50 €) oder Pro (80 €) wählen.</p> : null}

      <div className="karte">
        <div className="kopf2">
          <h2>
            Lizenzen <small>{euro(umsatz)} Umsatz bisher</small>
          </h2>
        </div>
        {lizenzen.length === 0 ? (
          <p className="leer">Noch keine Lizenz.</p>
        ) : (
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Lizenz</th>
                  <th>Tarif</th>
                  <th>Gültig bis</th>
                  <th>Stand</th>
                  <th className="zahl-r">je Monat</th>
                </tr>
              </thead>
              <tbody>
                {lizenzen.map((l) => (
                  <tr key={l.nr}>
                    <td>
                      <a className="mono" href={`/admin/lizenzen/${encodeURIComponent(l.nr)}`}>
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
                    <td className="zahl-r">{euro(l.preis_monat_cent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {zahlungen.length > 0 ? (
        <div className="karte">
          <h2>Zahlungen</h2>
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Transaktion</th>
                  <th>Tarif</th>
                  <th className="zahl-r">Netto</th>
                </tr>
              </thead>
              <tbody>
                {zahlungen.map((z) => (
                  <tr key={z.transaktion}>
                    <td>{TT_MM_JJJJ(alsTag(z.bezahlt_am))}</td>
                    <td className="mono">{z.transaktion}</td>
                    <td>
                      <TarifMarke tarif={z.tarif} />
                    </td>
                    <td className="zahl-r">
                      {euro(z.netto_cent)}
                      {z.erstattet ? <span className="neben">erstattet</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div className="karte">
        <h2>Angaben</h2>
        <KundeFormular kunde={kunde} />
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
                    <td>{p.aktion}</td>
                    <td style={{ color: 'var(--tinte-3)' }}>{p.wer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div className="karte">
        <h2>Verwalten</h2>
        <form action={kundeAktivSetzen} className="formular">
          <input type="hidden" name="id" value={kunde.id} />
          <input type="hidden" name="aktiv" value={kunde.aktiv ? '0' : '1'} />
          {kunde.aktiv ? (
            <>
              <p style={{ margin: 0 }}>Deaktivieren lässt sich jederzeit rückgängig machen. Der Kunde bleibt mit allen Angaben gespeichert, zählt aber nicht mehr in der MRR.</p>
              {kunde.lizenzen > 0 ? (
                <label className="feld" style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 500 }}>
                  <input type="checkbox" name="sperren" value="ja" style={{ width: 18, height: 18 }} />
                  Auch die Lizenzen sperren (die KI-Frage geht dann innerhalb einer Minute zu)
                </label>
              ) : null}
              {kunde.paddle_kunde ? <small style={{ color: 'var(--tinte-3)' }}>Das Paddle-Abo läuft davon unberührt weiter; kündigen geht nur bei Paddle. Zahlt der Kunde dort erneut, wird er wieder aktiv.</small> : null}
              <div className="knoepfe">
                <Bestaetigen frage={`„${kunde.praxis}“ deaktivieren?`} className="knopf klein">
                  Deaktivieren
                </Bestaetigen>
              </div>
            </>
          ) : (
            <>
              <p style={{ margin: 0 }}>Der Kunde ist deaktiviert und zählt nicht in der MRR. Beim Aktivieren werden Lizenzen, die beim Deaktivieren gesperrt wurden, wieder freigegeben.</p>
              <div className="knoepfe">
                <button type="submit" className="knopf haupt klein">
                  Wieder aktivieren
                </button>
              </div>
            </>
          )}
        </form>

        <details className="aufklapp" style={{ marginTop: 18 }}>
          <summary>Kunden löschen</summary>
          <form action={kundeLoeschen} className="formular">
            <input type="hidden" name="id" value={kunde.id} />
            <p style={{ margin: 0 }}>
              Löschen ist endgültig: Angaben, Notiz und Verlauf des Kunden sind weg.
              {kunde.lizenzen > 0 ? ` Seine ${kunde.lizenzen === 1 ? 'Lizenz und Zahlungen bleiben' : `${kunde.lizenzen} Lizenzen und Zahlungen bleiben`} für die Buchhaltung erhalten, aber ohne Zuordnung; Schlüssel gelten weiter, bis sie ablaufen oder gesperrt werden.` : ''}
              {kunde.paddle_kunde ? ' Achtung: Zahlt der Kunde erneut über Paddle, wird er neu angelegt — ein laufendes Abo zuerst bei Paddle kündigen.' : ''}
              {' '}Wer nur pausieren will, deaktiviert besser.
            </p>
            <label className="feld">
              Zur Bestätigung den Namen der Praxis eintippen: <b>{kunde.praxis}</b>
              <input type="text" name="bestaetigung" autoComplete="off" required />
            </label>
            <div className="knoepfe">
              <Bestaetigen frage={`„${kunde.praxis}“ endgültig löschen? Das lässt sich nicht rückgängig machen.`}>Endgültig löschen</Bestaetigen>
            </div>
          </form>
        </details>
      </div>
    </>
  )
}
