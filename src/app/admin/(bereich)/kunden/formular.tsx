import { REGIONEN } from '@kern/produkt/regionen'
import { KUNDENSTATUS, type Kunde } from '@/lib/admin/daten'
import { GEBUEHREN, euro } from '@/lib/admin/kennzahlen'
import { kundeSpeichern } from '../../aktionen'

export function KundeFormular({ kunde }: { kunde?: Kunde }) {
  return (
    <form action={kundeSpeichern} className="formular">
      {kunde ? <input type="hidden" name="id" value={kunde.id} /> : null}
      <div className="reihe">
        <label className="feld">
          Praxis
          <input type="text" name="praxis" defaultValue={kunde?.praxis} required maxLength={120} />
        </label>
        <label className="feld">
          Ansprechpartner
          <input type="text" name="ansprechpartner" defaultValue={kunde?.ansprechpartner} maxLength={120} />
        </label>
      </div>
      <div className="reihe drei">
        <label className="feld">
          E-Mail
          <input type="email" name="email" defaultValue={kunde?.email} maxLength={200} />
        </label>
        <label className="feld">
          Telefon
          <input type="text" name="telefon" defaultValue={kunde?.telefon} maxLength={60} />
        </label>
        <label className="feld">
          Ort
          <input type="text" name="ort" defaultValue={kunde?.ort} maxLength={120} />
        </label>
      </div>
      <div className="reihe drei" style={{ alignItems: 'start' }}>
        <label className="feld">
          Status
          <select name="status" defaultValue={kunde?.status ?? 'interessent'}>
            {Object.entries(KUNDENSTATUS).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <small>Nur „Kunde“ zahlt und zählt in die MRR.</small>
        </label>
        <label className="feld">
          Monatliche Gebühr
          <select name="gebuehr" defaultValue={kunde?.gebuehr_monat_cent ? String(kunde.gebuehr_monat_cent) : ''}>
            <option value="">Keine</option>
            {GEBUEHREN.filter((g) => !g.alt || g.cent === kunde?.gebuehr_monat_cent).map((g) => (
              <option key={g.cent} value={g.cent}>
                {g.name} · {euro(g.cent)} im Monat
              </option>
            ))}
          </select>
          <small>{kunde?.paddle_kunde ? 'Setzt Paddle bei jeder Zahlung selbst.' : 'Pflicht bei Status „Kunde“.'}</small>
        </label>
        <label className="feld">
          KV-Bezirk
          <select name="region" defaultValue={kunde?.region ?? 'kvwl'}>
            {REGIONEN.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="feld" style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 500 }}>
        <input type="checkbox" name="kontakt" value="ja" defaultChecked={kunde?.kontakt_erlaubt} style={{ width: 18, height: 18 }} />
        Darf per E-Mail angesprochen werden (Einwilligung; bei Widerruf Haken entfernen)
      </label>
      <label className="feld">
        Notiz
        <small>Gespräche, Wünsche, Testbeginn — nur intern.</small>
        <textarea name="notiz" defaultValue={kunde?.notiz} maxLength={4000} />
      </label>
      <div className="knoepfe">
        <button type="submit" className="knopf haupt">
          {kunde ? 'Speichern' : 'Kunde anlegen'}
        </button>
      </div>
    </form>
  )
}
