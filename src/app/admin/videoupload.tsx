'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * Erklärvideo hochladen: Datei wählen, Vorschaubild aus dem Video nehmen (oder
 * ein eigenes Bild), hochladen mit Fortschritt. Drei Schritte gegen
 * /api/admin/erklaervideo — siehe dort.
 */

const MAX_MB = 300

type Stand = { art: 'ruhe' } | { art: 'laeuft'; text: string; anteil: number | null } | { art: 'fehler'; text: string }

function sende(url: string, rumpf: Blob, koepfe: Record<string, string>, fortschritt?: (anteil: number) => void): Promise<Record<string, unknown>> {
  return new Promise((gut, schlecht) => {
    const x = new XMLHttpRequest()
    x.open('POST', url)
    for (const [k, v] of Object.entries(koepfe)) x.setRequestHeader(k, v)
    if (fortschritt) x.upload.onprogress = (e) => e.lengthComputable && fortschritt(e.loaded / e.total)
    x.onload = () => {
      let antwort: Record<string, unknown> = {}
      try {
        antwort = JSON.parse(x.responseText)
      } catch {}
      if (x.status >= 200 && x.status < 300) gut(antwort)
      else schlecht(new Error(typeof antwort.fehler === 'string' ? antwort.fehler : `Der Server hat mit ${x.status} geantwortet.`))
    }
    x.onerror = () => schlecht(new Error('Die Verbindung ist abgebrochen. Bitte noch einmal versuchen.'))
    x.send(rumpf)
  })
}

export function Videoupload({ ersetzt }: { ersetzt: boolean }) {
  const [datei, setDatei] = useState<File | null>(null)
  const [adresse, setAdresse] = useState<string | null>(null)
  const [masse, setMasse] = useState<{ dauer: number; breite: number; hoehe: number } | null>(null)
  const [bild, setBild] = useState<Blob | null>(null)
  const [bildAdresse, setBildAdresse] = useState<string | null>(null)
  const [eigenesBild, setEigenesBild] = useState(false)
  const [spieltNicht, setSpieltNicht] = useState(false)
  const [stand, setStand] = useState<Stand>({ art: 'ruhe' })
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => () => void (adresse && URL.revokeObjectURL(adresse)), [adresse])
  useEffect(() => () => void (bildAdresse && URL.revokeObjectURL(bildAdresse)), [bildAdresse])

  const nimmBild = (b: Blob | null, eigen: boolean) => {
    setBild(b)
    setEigenesBild(eigen)
    setBildAdresse(b ? URL.createObjectURL(b) : null)
  }

  /** Das gerade gezeigte Bild des Videos als JPEG (höchstens 1920 Pixel breit). */
  const schneideBild = () =>
    new Promise<Blob | null>((fertig) => {
      const v = video.current
      if (!v || !v.videoWidth) return fertig(null)
      const faktor = Math.min(1, 1920 / v.videoWidth)
      const c = document.createElement('canvas')
      c.width = Math.round(v.videoWidth * faktor)
      c.height = Math.round(v.videoHeight * faktor)
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
      c.toBlob((b) => fertig(b), 'image/jpeg', 0.85)
    })

  const waehle = (f: File | null) => {
    setStand({ art: 'ruhe' })
    setMasse(null)
    setSpieltNicht(false)
    nimmBild(null, false)
    if (!f) return (setDatei(null), setAdresse(null))
    if (!/\.mp4$/i.test(f.name) && f.type !== 'video/mp4') return setStand({ art: 'fehler', text: 'Bitte eine MP4-Datei wählen.' })
    if (f.size > MAX_MB * 1024 * 1024) return setStand({ art: 'fehler', text: `Das Video ist zu groß (höchstens ${MAX_MB} MB).` })
    setDatei(f)
    setAdresse(URL.createObjectURL(f))
  }

  const hochladen = async () => {
    if (!datei) return
    try {
      setStand({ art: 'laeuft', text: 'Video wird hochgeladen …', anteil: 0 })
      const koepfe: Record<string, string> = { 'Content-Type': 'video/mp4', 'X-Dateiname': encodeURIComponent(datei.name) }
      if (masse) Object.assign(koepfe, { 'X-Dauer': String(masse.dauer), 'X-Breite': String(masse.breite), 'X-Hoehe': String(masse.hoehe) })
      const { id } = await sende('/api/admin/erklaervideo', datei, koepfe, (anteil) => setStand({ art: 'laeuft', text: 'Video wird hochgeladen …', anteil }))
      if (bild) {
        setStand({ art: 'laeuft', text: 'Vorschaubild wird gespeichert …', anteil: null })
        await sende(`/api/admin/erklaervideo/${id}/bild`, bild, { 'Content-Type': bild.type || 'image/jpeg' })
      }
      setStand({ art: 'laeuft', text: 'Wird auf der Website freigeschaltet …', anteil: null })
      await sende(`/api/admin/erklaervideo/${id}/freigeben`, new Blob([]), {})
      window.location.assign(`/admin/erklaervideo?ok=${encodeURIComponent('Das Video ist hochgeladen und auf der Startseite zu sehen.')}`)
    } catch (fehler) {
      setStand({ art: 'fehler', text: fehler instanceof Error ? fehler.message : 'Das hat nicht geklappt.' })
    }
  }

  const laeuft = stand.art === 'laeuft'

  return (
    <div className="videoupload">
      <label className="feld">
        <span>MP4-Datei (H.264, höchstens {MAX_MB} MB)</span>
        <input type="file" accept="video/mp4,.mp4" disabled={laeuft} onChange={(e) => waehle(e.target.files?.[0] ?? null)} />
      </label>

      {adresse ? (
        <div className="videowahl">
          <div>
            <video
              ref={video}
              src={adresse}
              controls
              playsInline
              muted
              preload="auto"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget
                setMasse({ dauer: v.duration, breite: v.videoWidth, hoehe: v.videoHeight })
                if (!v.videoWidth) setSpieltNicht(true)
                // Erstes Vorschaubild: kurz nach dem Anfang, damit kein schwarzes Bild entsteht.
                v.currentTime = Math.min(1.5, (v.duration || 0) / 4)
              }}
              onSeeked={async () => {
                if (!bild && !eigenesBild) nimmBild(await schneideBild(), false)
              }}
              onError={() => setSpieltNicht(true)}
            />
            <p className="klein">
              {masse ? `${Math.round(masse.dauer)} Sekunden · ${masse.breite} × ${masse.hoehe} · ` : ''}
              {(datei!.size / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB
            </p>
            {spieltNicht ? (
              <p className="meldung hinweis">Dieser Browser kann das Video nicht abspielen — vermutlich ist es nicht in H.264 gespeichert. Dann spielt es auch auf vielen Rechnern der Besucher nicht. Bitte als MP4 mit H.264 exportieren.</p>
            ) : null}
          </div>
          <div>
            <b>Vorschaubild</b>
            <p className="klein">Das sehen Besucher, bevor sie auf Abspielen tippen. Zum Ändern das Video an die passende Stelle spulen und „Dieses Bild nehmen“ wählen — oder ein eigenes Bild hochladen.</p>
            {bildAdresse ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={bildAdresse} alt="Vorschaubild" className="vorschaubild" />
            ) : (
              <p className="leer">Noch kein Vorschaubild.</p>
            )}
            <div className="knoepfe-zeile">
              <button type="button" className="knopf klein" disabled={laeuft || spieltNicht} onClick={async () => nimmBild(await schneideBild(), false)}>
                Dieses Bild nehmen
              </button>
              <label className="knopf klein">
                Eigenes Bild …
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={laeuft} onChange={(e) => e.target.files?.[0] && nimmBild(e.target.files[0], true)} />
              </label>
            </div>
          </div>
        </div>
      ) : null}

      {stand.art === 'fehler' ? (
        <p className="meldung fehler" role="alert">
          {stand.text}
        </p>
      ) : null}
      {stand.art === 'laeuft' ? (
        <div className="fortschritt" role="status">
          <span>
            {stand.text}
            {stand.anteil !== null ? ` ${Math.round(stand.anteil * 100)} %` : ''}
          </span>
          <progress max={1} value={stand.anteil ?? undefined} />
        </div>
      ) : null}

      <button type="button" className="knopf haupt" disabled={!datei || laeuft} onClick={hochladen}>
        {ersetzt ? 'Hochladen und bisheriges Video ersetzen' : 'Hochladen und auf der Website zeigen'}
      </button>
    </div>
  )
}
