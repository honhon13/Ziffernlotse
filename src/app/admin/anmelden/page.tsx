import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { PRODUKTNAME } from '@kern/produkt/marke'
import { datenbankEingerichtet } from '@/lib/admin/db'
import { adminAdressen, angemeldet } from '@/lib/admin/zugang'
import { anmelden } from '../aktionen'
import { DatenbankFehlt, Meldung, type Suche } from '../teile'

export const metadata: Metadata = { title: 'Anmelden' }
export const dynamic = 'force-dynamic'

export default async function Anmelden({ searchParams }: { searchParams: Suche }) {
  const suche = await searchParams
  const db = datenbankEingerichtet()
  const offen = db && adminAdressen().length > 0
  if (offen && (await angemeldet())) redirect('/admin')

  return (
    <div className="anmeldung">
      <div className="karte">
        <a className="marke" href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt="" width={34} height={34} />
          {PRODUKTNAME}
        </a>
        <h1>Adminbereich</h1>
        <p className="unter">Lizenzen, Kunden und Umsatz verwalten.</p>
        <Meldung suche={suche} />
        {!db ? (
          <DatenbankFehlt />
        ) : !offen ? (
          <p className="meldung hinweis">
            Der Adminbereich ist noch zu: Die Variable <code>ADMIN_EMAIL</code> fehlt. Auf dem Server in <code>prod.env</code> (bzw. <code>staging.env</code>) eintragen und den Dienst neu starten: <code>docker compose up -d prod</code>.
          </p>
        ) : (
          <form action={anmelden} className="formular">
            <label className="feld">
              E-Mail-Adresse
              <input type="email" name="email" autoComplete="username" required autoFocus />
            </label>
            <label className="feld">
              Passwort
              <input type="password" name="passwort" autoComplete="current-password" required />
            </label>
            <button type="submit" className="knopf haupt">
              Anmelden
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
