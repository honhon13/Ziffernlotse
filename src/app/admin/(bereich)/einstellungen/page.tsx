import type { Metadata } from 'next'
import { ladeEigeneReiter } from '@/lib/admin/daten'
import { zeitpunkt } from '@/lib/admin/kennzahlen'
import { MINDESTLAENGE } from '@/lib/admin/passwort'
import { adminUebersicht, brauchtAdmin, passwortGeaendertAm, sitzungen } from '@/lib/admin/zugang'
import { emailEingerichtet, schluesselStand } from '@/lib/lizenzdienst'
import { ladeKasse } from '@/lib/paddle'
import { andereSitzungenBeenden, passwortAendern, paddleAbgleichen, reiterAnlegen, reiterLoeschen } from '../../aktionen'
import { Meldung, Seitenkopf, type Suche } from '../../teile'

export const metadata: Metadata = { title: 'Einstellungen' }

const gesetzt = (name: string) => !!process.env[name]?.trim()

export default async function Einstellungen({ searchParams }: { searchParams: Suche }) {
  const admin = await brauchtAdmin()
  const [geaendert, offen, reiter, admins] = await Promise.all([passwortGeaendertAm(admin.email), sitzungen(admin), ladeEigeneReiter(), adminUebersicht()])
  const kasse = ladeKasse()
  const dienste: { name: string; ok: boolean; text: string }[] = [
    { name: 'Datenbank', ok: true, text: gesetzt('DATABASE_URL') || gesetzt('POSTGRES_URL') ? 'Postgres verbunden' : 'eingebaute Entwicklungsdatenbank (.daten/)' },
    { name: 'Paddle-Kasse', ok: !!kasse, text: kasse ? (kasse.sandbox ? 'eingerichtet (Sandbox)' : 'eingerichtet') : 'PADDLE_CLIENT_TOKEN / PADDLE_PREIS_* fehlen' },
    { name: 'Paddle-API', ok: gesetzt('PADDLE_API_KEY'), text: gesetzt('PADDLE_API_KEY') ? 'gesetzt' : 'PADDLE_API_KEY fehlt' },
    { name: 'Webhook', ok: gesetzt('PADDLE_WEBHOOK_SECRET'), text: gesetzt('PADDLE_WEBHOOK_SECRET') ? 'gesetzt' : 'PADDLE_WEBHOOK_SECRET fehlt' },
    { name: 'Lizenzschlüssel', ok: schluesselStand() === 'passt', text: { passt: 'LIZENZ_PRIVAT passt zum Programm', fehlt: 'LIZENZ_PRIVAT fehlt', 'passt-nicht': 'LIZENZ_PRIVAT passt nicht zum Programm' }[schluesselStand()] },
    { name: 'E-Mail-Versand', ok: emailEingerichtet(), text: emailEingerichtet() ? `Mailserver ${process.env.SMTP_HOST?.trim()} eingerichtet` : 'SMTP_HOST / SMTP_BENUTZER / SMTP_PASSWORT / LIZENZ_ABSENDER fehlen' },
    { name: 'KI-Frage', ok: gesetzt('ANTHROPIC_API_KEY'), text: gesetzt('ANTHROPIC_API_KEY') ? 'ANTHROPIC_API_KEY gesetzt' : 'ANTHROPIC_API_KEY fehlt' },
    { name: 'Downloads', ok: gesetzt('PROGRAMM_GITHUB_TOKEN'), text: gesetzt('PROGRAMM_GITHUB_TOKEN') ? 'PROGRAMM_GITHUB_TOKEN gesetzt' : 'PROGRAMM_GITHUB_TOKEN fehlt' },
  ]

  return (
    <>
      <Seitenkopf titel="Einstellungen" text={`Angemeldet als ${admin.email}.`} />
      <Meldung suche={await searchParams} />
      {!geaendert ? <p className="meldung hinweis">Es gilt noch das Startpasswort. Bitte jetzt ein eigenes vergeben.</p> : null}

      <div className="raster">
        <div className="karte">
          <h2>
            Passwort ändern <small>{geaendert ? `zuletzt ${zeitpunkt(geaendert)}` : 'Startpasswort'}</small>
          </h2>
          <form action={passwortAendern} className="formular">
            <input type="email" name="email" value={admin.email} autoComplete="username" readOnly hidden />
            <label className="feld">
              Bisheriges Passwort
              <input type="password" name="alt" autoComplete="current-password" required />
            </label>
            <label className="feld">
              Neues Passwort
              <small>Mindestens {MINDESTLAENGE} Zeichen. Ein Passwortmanager hilft.</small>
              <input type="password" name="neu" autoComplete="new-password" minLength={MINDESTLAENGE} required />
            </label>
            <label className="feld">
              Neues Passwort wiederholen
              <input type="password" name="wiederholt" autoComplete="new-password" minLength={MINDESTLAENGE} required />
            </label>
            <div className="knoepfe">
              <button type="submit" className="knopf haupt klein">
                Passwort ändern
              </button>
            </div>
          </form>
        </div>

        <div className="karte">
          <h2>
            Angemeldete Geräte <small>{offen.length}</small>
          </h2>
          <div className="tabelle">
            <table>
              <tbody>
                {offen.map((s) => (
                  <tr key={s.token_hash}>
                    <td>
                      {s.token_hash === admin.sitzung ? <b>Dieses Gerät · </b> : null}
                      <span style={{ fontSize: 13 }}>{s.geraet.slice(0, 90) || 'unbekannt'}</span>
                      <span className="neben">
                        angemeldet {zeitpunkt(s.angelegt)} · zuletzt {zeitpunkt(s.zuletzt)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {offen.length > 1 ? (
            <form action={andereSitzungenBeenden} style={{ marginTop: 12 }}>
              <button type="submit" className="knopf klein gefahr">
                Alle anderen Geräte abmelden
              </button>
            </form>
          ) : null}
        </div>
      </div>

      <div className="karte" style={{ marginBottom: 20 }}>
        <h2>
          Admins <small>{admins.length}</small>
        </h2>
        <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 12 }}>
          Wer sich anmelden darf, steht in <code>ADMIN_EMAIL</code> auf dem Server (mehrere Adressen durch Komma getrennt). Jeder meldet sich beim ersten Mal mit dem Startpasswort an und vergibt dann ein eigenes — bis dahin kann sich jeder, der das Startpasswort kennt, als er anmelden.
        </p>
        <div className="tabelle">
          <table>
            <tbody>
              {admins.map((a) => (
                <tr key={a.email}>
                  <td>
                    {a.email === admin.email ? <b>{a.email} · Sie</b> : a.email}
                    <span className="neben">
                      {a.stand === 'eigenes' ? `eigenes Passwort seit ${a.geaendert ? zeitpunkt(a.geaendert) : '—'}` : a.stand === 'start' ? 'Startpasswort — noch kein eigenes vergeben' : 'noch nie angemeldet — es gilt das Startpasswort'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="raster">
        <div className="karte">
          <h2>Eigene Reiter</h2>
          <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 12 }}>Links in der Seitenleiste, etwa zu Paddle, Vercel, Resend oder der Claude Console.</p>
          {reiter.length ? (
            <div className="tabelle" style={{ marginBottom: 14 }}>
              <table>
                <tbody>
                  {reiter.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <b>{r.titel}</b>
                        <span className="neben">{r.adresse}</span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <form action={reiterLoeschen}>
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="knopf link">
                            entfernen
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <form action={reiterAnlegen} className="formular">
            <div className="reihe">
              <label className="feld">
                Titel
                <input type="text" name="titel" placeholder="Paddle" required maxLength={40} />
              </label>
              <label className="feld">
                Adresse
                <input type="url" name="adresse" placeholder="https://vendors.paddle.com" required pattern="https://.*" />
              </label>
            </div>
            <div className="knoepfe">
              <button type="submit" className="knopf klein">
                Reiter hinzufügen
              </button>
            </div>
          </form>
        </div>

        <div className="karte">
          <h2>Einrichtung</h2>
          <div className="tabelle">
            <table>
              <tbody>
                {dienste.map((d) => (
                  <tr key={d.name}>
                    <td>{d.name}</td>
                    <td>
                      <span className={`stand ${d.ok ? 'gut' : 'warn'}`}>{d.ok ? 'OK' : 'Offen'}</span>
                    </td>
                    <td style={{ color: 'var(--tinte-2)', fontSize: 14 }}>{d.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2 style={{ marginTop: 18 }}>Abgleich mit Paddle</h2>
          <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 12 }}>
            Liest alle bezahlten Käufe und Abos bei Paddle und trägt fehlende ein — etwa Käufe aus der Zeit vor der Datenbank. Vorhandenes bleibt.
          </p>
          <form action={paddleAbgleichen}>
            <button type="submit" className="knopf klein" disabled={!kasse || !gesetzt('PADDLE_API_KEY')}>
              Jetzt abgleichen
            </button>
          </form>
        </div>
      </div>
    </>
  )
}
