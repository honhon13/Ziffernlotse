import type { Metadata } from 'next'
import { juengsteFassung, ladeFassung, ladeFassungen, veroeffentlichteFassung } from '@/lib/admin/rechtstexte'
import { zeitpunkt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { RECHTSTEXTE, RECHTSTEXT_ARTEN, istRechtstextArt, offeneStellen, type RechtstextArt } from '@/lib/rechtstext'
import { anbieter } from '@/lib/anbieter'
import { VORLAGEN, VORLAGE_STAND, impressumVorlage } from '@/lib/rechtstext-vorlagen'
import { rechtstextErneutVeroeffentlichen, rechtstextZuruecknehmen } from '../../aktionen'
import { Rechtstexteditor } from '../../rechtstexteditor'
import { Meldung, Seitenkopf, eins, type Suche } from '../../teile'
import { Bestaetigen } from '../../werkzeuge'

export const metadata: Metadata = { title: 'Rechtstexte' }

export default async function Rechtstexte({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const suche = await searchParams
  const art: RechtstextArt = istRechtstextArt(eins(suche.art)) ? (eins(suche.art) as RechtstextArt) : 'agb'
  const t = RECHTSTEXTE[art]
  const gewuenscht = Number(eins(suche.fassung)) || 0

  const [online, juengste, fassungen, gewaehlt] = await Promise.all([
    veroeffentlichteFassung(art),
    juengsteFassung(art),
    ladeFassungen(art),
    gewuenscht ? ladeFassung(art, gewuenscht) : Promise.resolve(null),
  ])
  const imEditor = gewaehlt ?? juengste
  // Impressum: was in der Einrichtung des Dienstes steht, gleich einsetzen.
  const vorlage = art === 'impressum' ? impressumVorlage(anbieter()) : VORLAGEN[art]
  const anfang = imEditor?.inhalt ?? vorlage
  const offen = offeneStellen(anfang)

  return (
    <>
      <Seitenkopf titel="Rechtstexte" text="AGB, Datenschutzerklärung und Impressum auf der Website. Jede Speicherung ist eine eigene Fassung; auf die Website kommt nur, was Sie veröffentlichen.">
        <a className="knopf klein" href={t.pfad} target="_blank" rel="noopener">
          {t.kurz} auf der Website ansehen ↗
        </a>
      </Seitenkopf>
      <Meldung suche={suche} />

      <div className="filter" role="tablist" aria-label="Text">
        {RECHTSTEXT_ARTEN.map((a) => (
          <a key={a} role="tab" href={`/admin/rechtstexte?art=${a}`} aria-current={a === art ? 'true' : undefined} aria-selected={a === art}>
            {RECHTSTEXTE[a].titel}
          </a>
        ))}
      </div>

      <div className="karte rechtsstand">
        <div>
          <span className={`stand ${online ? 'gut' : 'neutral'}`}>{online ? 'Online' : 'Eingebauter Text'}</span>{' '}
          {online ? (
            <>
              Die Website zeigt <b>Fassung {online.id}</b> vom {zeitpunkt(online.angelegt)}.
            </>
          ) : (
            <>Noch keine Fassung veröffentlicht — die Website zeigt den im Programmcode eingebauten Entwurf.</>
          )}
        </div>
        {imEditor ? (
          <div>
            Im Editor: <b>Fassung {imEditor.id}</b> vom {zeitpunkt(imEditor.angelegt)}
            {imEditor.veroeffentlicht ? '' : ' (Entwurf)'}
            {juengste && imEditor.id !== juengste.id ? (
              <>
                {' · '}
                <a href={`/admin/rechtstexte?art=${art}`}>neueste Fassung {juengste.id} öffnen</a>
              </>
            ) : null}
          </div>
        ) : (
          <div>
            {art === 'impressum' ? 'Im Editor: eine Vorlage nach § 5 DDG mit den Anbieterangaben aus der Einrichtung des Dienstes.' : `Im Editor: die Vorlage aus dem Entwurf für die anwaltliche Prüfung (${VORLAGE_STAND}).`} Gelb markiert ist, was noch einzusetzen oder zu entscheiden ist.
          </div>
        )}
        {offen ? <p className="meldung hinweis" style={{ margin: '4px 0 0' }}>Der Text im Editor enthält {offen === 1 ? 'eine gelb markierte offene Stelle' : `${offen} gelb markierte offene Stellen`}. Sie erscheinen auf der Website ebenfalls gelb.</p> : null}
      </div>

      <div className="karte">
        <Rechtstexteditor key={`${art}-${imEditor?.id ?? 'vorlage'}`} art={art} titel={t.titel} anfang={anfang} vorlage={vorlage} />
      </div>

      <div className="karte">
        <div className="kopf2">
          <h2>
            Fassungen <small>{t.titel}</small>
          </h2>
          {online ? (
            <form action={rechtstextZuruecknehmen}>
              <input type="hidden" name="art" value={art} />
              <Bestaetigen frage={`Veröffentlichung zurücknehmen? Die Website zeigt dann wieder den eingebauten Entwurf der ${t.kurz}. Die Fassungen bleiben erhalten.`}>Veröffentlichung zurücknehmen</Bestaetigen>
            </form>
          ) : null}
        </div>
        {fassungen.length === 0 ? (
          <p className="leer">Noch keine Fassung gespeichert.</p>
        ) : (
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th>Fassung</th>
                  <th>Gespeichert</th>
                  <th>Von</th>
                  <th className="zahl-r">Umfang</th>
                  <th>Stand</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {fassungen.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <a href={`/admin/rechtstexte?art=${art}&fassung=${f.id}`}>Fassung {f.id}</a>
                    </td>
                    <td>{zeitpunkt(f.angelegt)}</td>
                    <td>{f.von || '—'}</td>
                    <td className="zahl-r">{f.laenge.toLocaleString('de-DE')} Zeichen</td>
                    <td>
                      {online?.id === f.id ? <span className="stand gut">Online</span> : f.veroeffentlicht ? <span className="stand neutral">war online</span> : <span className="stand blau">Entwurf</span>}
                      {imEditor?.id === f.id ? <span className="neben">im Editor</span> : null}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {online?.id !== f.id ? (
                        <form action={rechtstextErneutVeroeffentlichen} style={{ display: 'inline' }}>
                          <input type="hidden" name="art" value={art} />
                          <input type="hidden" name="id" value={f.id} />
                          <Bestaetigen className="knopf klein" frage={`Fassung ${f.id} auf der Website veröffentlichen?`}>
                            Veröffentlichen
                          </Bestaetigen>
                        </form>
                      ) : null}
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
