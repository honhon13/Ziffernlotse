import type { Metadata } from 'next'
import { ladeMeldungen, zaehleMeldungen } from '@/lib/admin/daten'
import { zeitpunkt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { BILD_AUFBEWAHRUNG_TAGE, MELDUNGSARTEN, MELDUNGSSTATUS, leseUmgebung } from '@/lib/meldung'
import { ArtMarke, Meldung, MeldungsMarke, Seitenkopf, Zahl, eins, type Suche } from '../../teile'

export const metadata: Metadata = { title: 'Fehler und Wünsche' }

const STATUSFILTER = [
  { id: 'offen', titel: 'Offen' },
  { id: 'neu', titel: MELDUNGSSTATUS.neu },
  { id: 'arbeit', titel: MELDUNGSSTATUS.arbeit },
  { id: 'erledigt', titel: MELDUNGSSTATUS.erledigt },
  { id: 'abgelehnt', titel: MELDUNGSSTATUS.abgelehnt },
  { id: 'alle', titel: 'Alle' },
]
const ARTFILTER = [
  { id: '', titel: 'Fehler und Wünsche' },
  { id: 'fehler', titel: 'Nur Fehler' },
  { id: 'wunsch', titel: 'Nur Wünsche' },
]

export default async function Meldungen({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const suche = await searchParams
  const status = STATUSFILTER.find((s) => s.id === eins(suche.status))?.id ?? 'offen'
  const art = ARTFILTER.find((a) => a.id === eins(suche.art))?.id ?? ''
  const [liste, zahlen] = await Promise.all([ladeMeldungen(status === 'alle' ? '' : status, art), zaehleMeldungen()])
  const anzahl = (filter: (z: (typeof zahlen)[number]) => boolean) => zahlen.filter(filter).reduce((s, z) => s + z.anzahl, 0)
  const offen = (z: (typeof zahlen)[number]) => z.status === 'neu' || z.status === 'arbeit'
  const adresse = (s: string, a: string) => `/admin/meldungen?status=${s}${a ? `&art=${a}` : ''}`

  return (
    <>
      <Seitenkopf titel="Fehler und Wünsche" text="Was Praxen über den Käfer unten rechts im Programm melden: Fehler mit Bildschirmfoto und Wünsche." />
      <Meldung suche={suche} />

      <div className="zahlen">
        <Zahl betont titel="Neu" wert={anzahl((z) => z.status === 'neu')} unter="noch nicht angesehen" />
        <Zahl titel="In Arbeit" wert={anzahl((z) => z.status === 'arbeit')} />
        <Zahl titel="Offene Fehler" wert={anzahl((z) => offen(z) && z.art === 'fehler')} />
        <Zahl titel="Offene Wünsche" wert={anzahl((z) => offen(z) && z.art === 'wunsch')} unter={`${anzahl((z) => z.status === 'erledigt')} erledigt insgesamt`} />
      </div>

      <div className="filter">
        {STATUSFILTER.map((s) => (
          <a key={s.id} href={adresse(s.id, art)} aria-current={s.id === status}>
            {s.titel}
          </a>
        ))}
      </div>
      <div className="filter">
        {ARTFILTER.map((a) => (
          <a key={a.id || 'alle'} href={adresse(status, a.id)} aria-current={a.id === art}>
            {a.titel}
          </a>
        ))}
      </div>

      {liste.length === 0 ? (
        <div className="karte">
          <p className="leer">
            {status === 'offen' ? 'Nichts offen. ' : 'Keine Meldungen mit diesem Filter. '}
            Meldungen kommen aus dem Programm: Käfer unten rechts → Fehler melden oder Wunsch äußern.
          </p>
        </div>
      ) : (
        <ul className="meldungsliste">
          {liste.map((m) => {
            const [erste, ...rest] = m.text.split('\n')
            const umgebung = leseUmgebung(m.umgebung)
            return (
              <li key={m.id}>
                <a href={`/admin/meldungen/${m.id}`} className={`meldungskarte${m.status === 'neu' ? ' neu' : ''}`}>
                  <span className="marken">
                    <ArtMarke art={m.art} />
                    <MeldungsMarke status={m.status} />
                    {m.hat_bild ? <span className="stand neutral">mit Bild</span> : null}
                    <span className="nr">#{m.id}</span>
                  </span>
                  <b>{erste.slice(0, 140)}</b>
                  {rest.join(' ').trim() ? <span className="auszug">{rest.join(' ').slice(0, 220)}</span> : null}
                  <span className="neben">
                    {zeitpunkt(m.angelegt)}
                    {m.praxis ? ` · ${m.praxis}` : m.lizenz_nr ? ` · ${m.lizenz_nr}` : ' · ohne Lizenz'}
                    {umgebung.version ? ` · Version ${umgebung.version}` : ''}
                    {umgebung.plattform ? ` · ${umgebung.plattform}` : ''}
                  </span>
                </a>
              </li>
            )
          })}
        </ul>
      )}

      <p style={{ color: 'var(--tinte-3)', fontSize: 13.5, marginTop: 16 }}>
        Bilder von erledigten und abgelehnten Meldungen werden {BILD_AUFBEWAHRUNG_TAGE} Tage nach dem Abschluss gelöscht (so steht es in der Datenschutzerklärung); Text und
        Angaben bleiben. {MELDUNGSARTEN.fehler} und {MELDUNGSARTEN.wunsch} wählt die Praxis beim Melden.
      </p>
    </>
  )
}

