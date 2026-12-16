import type { Metadata } from 'next'
import { LIZENZ_OEFFENTLICH } from '@kern/produkt/lizenzschluessel'
import { ladeSchluessel } from '@/lib/admin/daten'
import { oeffentlicheSchluessel } from '@/lib/oeffentlich'
import { TT_MM_JJJJ, zeitpunkt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { schluesselStand } from '@/lib/lizenzdienst'
import { Meldung, Seitenkopf, TarifMarke, type Suche } from '../../teile'
import { Kopieren, Pruefer } from '../../werkzeuge'

export const metadata: Metadata = { title: 'Schlüssel' }

const STAND = {
  passt: { klasse: 'gut', text: 'LIZENZ_PRIVAT ist gesetzt und passt zum Programm. Käufe und Verlängerungen bekommen ihren Schlüssel von selbst.' },
  'passt-nicht': { klasse: 'schlecht', text: 'LIZENZ_PRIVAT passt zu keinem öffentlichen Schlüssel im Programm. Ausgestellte Schlüssel würden abgelehnt.' },
  fehlt: {
    klasse: 'warn',
    text: 'LIZENZ_PRIVAT ist in dieser Umgebung nicht gesetzt (Production und Preview haben bei Vercel getrennte Variablen; nach dem Setzen neu ausrollen). Ohne ihn stellt weder der Verkauf noch dieser Bereich Schlüssel aus.',
  },
  unlesbar: {
    klasse: 'schlecht',
    text: 'LIZENZ_PRIVAT ist gesetzt, aber kein lesbarer privater Schlüssel. Hinein gehört der ganze Inhalt der Datei lizenz-privat.pem (mit den Zeilen BEGIN und END) — nicht ein Lizenzschlüssel ZL1-… und nicht der öffentliche Schlüssel.',
  },
} as const

export default async function Schluessel({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const liste = await ladeSchluessel(300)
  const stand = STAND[schluesselStand()]
  const zusatz = oeffentlicheSchluessel().slice(LIZENZ_OEFFENTLICH.length)

  return (
    <>
      <Seitenkopf titel="Schlüssel" text="Jeder ausgestellte Lizenzschlüssel, das Schlüsselpaar und eine Prüfung für eingefügte Schlüssel.">
        <a className="knopf haupt klein" href="/admin/lizenzen/neu">
          Schlüssel ausstellen
        </a>
      </Seitenkopf>
      <Meldung suche={await searchParams} />

      <div className="raster">
        <div className="karte">
          <h2>Schlüsselpaar</h2>
          <p style={{ marginBottom: 12 }}>
            <span className={`stand ${stand.klasse}`}>{{ passt: 'Bereit', fehlt: 'Fehlt', unlesbar: 'Unlesbar', 'passt-nicht': 'Passt nicht' }[schluesselStand()]}</span>
          </p>
          <p style={{ color: 'var(--tinte-2)', fontSize: 15 }}>{stand.text}</p>
          <dl className="angaben" style={{ marginTop: 14 }}>
            <dt>Öffentliche Schlüssel im Programm</dt>
            <dd>
              {LIZENZ_OEFFENTLICH.length === 0
                ? 'keiner — das Programm nimmt keine Lizenz an'
                : LIZENZ_OEFFENTLICH.map((s, i) => (
                    <span key={s} className="mono" style={{ display: 'block' }}>
                      {s}
                      {i === 0 ? ' (aktuell)' : ''}
                    </span>
                  ))}
            </dd>
            {zusatz.length > 0 && (
              <>
                <dt>Zusätzlich anerkannt (Staging, LIZENZ_OEFFENTLICH_ZUSATZ)</dt>
                <dd>
                  {zusatz.map((s) => (
                    <span key={s} className="mono" style={{ display: 'block' }}>
                      {s}
                    </span>
                  ))}
                </dd>
              </>
            )}
          </dl>
          <p style={{ color: 'var(--tinte-3)', fontSize: 13.5, marginTop: 14 }}>
            Schlüsselwechsel: <span className="mono">npm run lizenz -- schluesselpaar --schluessel &lt;neue Datei&gt;</span>, dann LIZENZ_PRIVAT in prod.env auf dem Server ersetzen und den Dienst neu starten. Der private
            Schlüssel wird hier nie angezeigt.
          </p>
        </div>
        <div className="karte">
          <h2>Schlüssel prüfen</h2>
          <Pruefer />
        </div>
      </div>

      <div className="karte">
        <h2>
          Ausgestellte Schlüssel <small>neueste zuerst</small>
        </h2>
        {liste.length === 0 ? (
          <p className="leer">Noch keine Schlüssel gespeichert.</p>
        ) : (
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Ausgestellt</th>
                  <th>Lizenz</th>
                  <th>Praxis</th>
                  <th>Tarif</th>
                  <th>Gültig bis</th>
                  <th>Versand</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {liste.map((s) => (
                  <tr key={s.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {zeitpunkt(s.ausgestellt_am)}
                      <span className="neben">{s.quelle === 'paddle' ? 'Paddle' : 'von Hand'}</span>
                    </td>
                    <td>
                      <a className="mono" href={`/admin/lizenzen/${encodeURIComponent(s.lizenz_nr)}`}>
                        {s.lizenz_nr}
                      </a>
                    </td>
                    <td>{s.praxis ?? '—'}</td>
                    <td>
                      <TarifMarke tarif={s.tarif} />
                    </td>
                    <td>{TT_MM_JJJJ(s.bis)}</td>
                    <td>{s.versandt_an ? <span title={zeitpunkt(s.versandt_am)}>{s.versandt_an}</span> : '—'}</td>
                    <td>
                      <Kopieren text={s.schluessel} />
                    </td>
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
