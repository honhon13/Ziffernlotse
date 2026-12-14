import type { Metadata } from 'next'
import { aktivesVideo } from '@/lib/admin/medien'
import { zeitpunkt } from '@/lib/admin/kennzahlen'
import { brauchtAdmin } from '@/lib/admin/zugang'
import { bildAdresse, dauertext, mb, videoAdresse } from '@/lib/video'
import { erklaervideoEntfernen } from '../../aktionen'
import { Meldung, Seitenkopf, type Suche } from '../../teile'
import { Videoupload } from '../../videoupload'
import { Bestaetigen } from '../../werkzeuge'

export const metadata: Metadata = { title: 'Erklärvideo' }

export default async function Erklaervideo({ searchParams }: { searchParams: Suche }) {
  await brauchtAdmin()
  const v = await aktivesVideo()

  return (
    <>
      <Seitenkopf titel="Erklärvideo" text="Das kurze Video, das Interessenten auf der Startseite sehen. Ein neues Video ersetzt das bisherige. Solange keins hochgeladen ist, zeigt die Startseite den Abschnitt nicht.">
        {v ? (
          <a className="knopf klein" href="/#video" target="_blank" rel="noopener">
            Auf der Startseite ansehen ↗
          </a>
        ) : null}
      </Seitenkopf>
      <Meldung suche={await searchParams} />

      <div className="karte">
        <div className="kopf2">
          <h2>Auf der Website</h2>
          {v ? (
            <form action={erklaervideoEntfernen}>
              <Bestaetigen frage="Das Video von der Website nehmen und löschen? Die Startseite zeigt den Abschnitt dann nicht mehr.">Video entfernen</Bestaetigen>
            </form>
          ) : null}
        </div>
        {v ? (
          <div className="videowahl">
            <video src={videoAdresse(v.id)} poster={v.hatBild ? bildAdresse(v.id) : undefined} controls playsInline preload="metadata" />
            <dl className="angaben">
              <dt>Datei</dt>
              <dd>{v.dateiname || '—'}</dd>
              <dt>Länge und Größe</dt>
              <dd>
                {[dauertext(v.dauer) && `${dauertext(v.dauer)} Minuten`, v.breite && v.hoehe ? `${v.breite} × ${v.hoehe}` : '', mb(v.groesse)].filter(Boolean).join(' · ')}
              </dd>
              <dt>Vorschaubild</dt>
              <dd>{v.hatBild ? 'ja' : 'keins — Besucher sehen das erste Bild des Videos'}</dd>
              <dt>Hochgeladen</dt>
              <dd>
                {zeitpunkt(v.angelegt)}
                {v.von ? ` von ${v.von}` : ''}
              </dd>
            </dl>
          </div>
        ) : (
          <p className="leer">Noch kein Video hochgeladen — die Startseite zeigt den Abschnitt nicht.</p>
        )}
      </div>

      <div className="karte">
        <h2>{v ? 'Neues Video hochladen' : 'Video hochladen'}</h2>
        <p style={{ color: 'var(--tinte-2)', fontSize: 15, marginBottom: 14 }}>
          Am besten MP4 mit H.264 und AAC, 1920 × 1080 oder kleiner — so spielt es auf dem iPhone, auf Android und in jedem Browser. Das Video liegt auf unserem eigenen Server; Besucher laden nichts von YouTube oder anderen Diensten.
        </p>
        <Videoupload ersetzt={v !== null} />
      </div>
    </>
  )
}
