import type { Metadata } from 'next'
import { alsTag } from '@kern/produkt/lizenzstand'
import { VERFUEGBARE_REGIONEN } from '@kern/produkt/regionen'
import { TARIFE, preistext } from '@kern/produkt/tarife'
import { kundenAuswahl, naechsteNummer } from '@/lib/admin/daten'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { kontenAuswahl } from '@/lib/admin/konten'
import { zufallsPasswort } from '@/lib/admin/passwort'
import { emailEingerichtet, schluesselStand } from '@/lib/lizenzdienst'
import { lizenzAnlegen } from '../../../aktionen'
import { Meldung, Seitenkopf, eins, type Suche } from '../../../teile'
import { KontoFelder } from '../../../werkzeuge'

export const metadata: Metadata = { title: 'Lizenz ausstellen' }

export default async function LizenzNeu({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const suche = await searchParams
  const [kunden, nr, konten] = await Promise.all([kundenAuswahl(), naechsteNummer(new Date().getFullYear()), kontenAuswahl()])
  const vorgewaehlt = eins(suche.kunde)
  const inEinemJahr = alsTag(Date.now() + 365 * 86_400_000)
  const schluessel = schluesselStand()

  return (
    <>
      <Seitenkopf titel="Lizenz ausstellen" text="Für Lizenzen außerhalb von Paddle: Pilotpraxen, Rechnung, Ersatz. Der Schlüssel entsteht sofort; mit E-Mail und Startpasswort meldet sich die Praxis im Programm an." zurueck={{ href: '/admin/lizenzen', titel: 'Lizenzen' }} />
      <Meldung suche={suche} />
      {schluessel !== 'passt' ? (
        <p className="meldung hinweis">
          {schluessel === 'fehlt'
            ? 'LIZENZ_PRIVAT ist nicht gesetzt: Die Lizenz wird eingetragen, aber ohne Schlüssel. Den Schlüssel dann mit „npm run lizenz -- ausstellen" erzeugen.'
            : 'LIZENZ_PRIVAT passt zu keinem öffentlichen Schlüssel im Programm — so ausgestellte Schlüssel würde das Programm ablehnen.'}
        </p>
      ) : null}
      <div className="karte">
        {kunden.length === 0 ? (
          <p className="leer">
            Zuerst einen <a href="/admin/kunden/neu">Kunden anlegen</a>.
          </p>
        ) : (
          <form action={lizenzAnlegen} className="formular">
            <label className="feld">
              Bundesland (KV-Bezirk)
              <small>Zuerst wählen: Die Lizenz gilt nur dort. Das Programm prüft dann nur die Regeln dieses Bezirks und die bundeseinheitlichen des EBM.</small>
              <select name="region" defaultValue="" required>
                <option value="">Bitte wählen …</option>
                {VERFUEGBARE_REGIONEN.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.kurz})
                  </option>
                ))}
              </select>
            </label>
            <div className="reihe">
              <label className="feld">
                Kunde
                <select name="kunde" defaultValue={vorgewaehlt} required>
                  <option value="">Bitte wählen …</option>
                  {kunden.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.praxis}
                      {k.ort ? ` (${k.ort})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="feld">
                Lizenznummer
                <small>Leer lassen für die nächste freie ({nr}).</small>
                <input type="text" name="nr" placeholder={nr} pattern="[A-Z0-9\-]{4,40}" />
              </label>
            </div>
            <div className="reihe">
              <label className="feld">
                Tarif
                <select name="tarif" defaultValue="basis">
                  {TARIFE.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} — {preistext(t.preisMonat)} / Monat
                    </option>
                  ))}
                </select>
              </label>
              <label className="feld">
                Gültig bis
                <input type="date" name="bis" defaultValue={inEinemJahr} required />
              </label>
            </div>
            <div className="reihe">
              <label className="feld">
                Preis je Monat (€, netto)
                <small>Leer = Preis des Tarifs. 0 für kostenlose Pilotlizenzen — zählt dann nicht in den Umsatz.</small>
                <input type="text" name="preis" inputMode="decimal" placeholder="Preis des Tarifs" />
              </label>
              <label className="feld">
                Notiz
                <small>Etwa „Pilot bis Q2" oder Rechnungsnummer.</small>
                <input type="text" name="notiz" maxLength={2000} />
              </label>
            </div>
            <KontoFelder kunden={konten} startpasswort={zufallsPasswort()} versand={emailEingerichtet()} />
            <div className="knoepfe">
              <button type="submit" className="knopf haupt">
                Lizenz ausstellen
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  )
}
