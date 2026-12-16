/**
 * Bausteine für das Erklärvideo der Website — ohne Datenbank, darum testbar.
 * Gespeichert wird in `lib/admin/medien.ts`, ausgeliefert unter `/api/medien/…` (src/pages/api/medien).
 */

/** So groß ist ein Stück in der Datenbank (Tabelle `medien_teile`). */
export const TEILGROESSE = 1024 * 1024

/** Höchstens so groß darf ein Video sein. Ein Erklärvideo von einer Minute hat meist 5–40 MB. */
export const VIDEO_MAX = 300 * 1024 * 1024

/** Höchstens so groß darf ein Vorschaubild sein. */
export const BILD_MAX = 5 * 1024 * 1024

/**
 * Ist das der Anfang einer MP4-Datei? MP4 (ISO-BMFF) beginnt mit einer Box
 * `ftyp` an Stelle 4. QuickTime (.mov) beginnt genauso, spielt aber nicht in
 * jedem Browser — darum nur MP4-Marken.
 */
export function istMp4(anfang: Uint8Array): boolean {
  if (anfang.length < 12) return false
  const text = (von: number, bis: number) => String.fromCharCode(...anfang.subarray(von, bis))
  if (text(4, 8) !== 'ftyp') return false
  return text(8, 12) !== 'qt  '
}

/** Die Art eines Bildes nach seinen ersten Bytes — JPEG, PNG oder WebP, sonst `null`. */
export function bildtyp(anfang: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (anfang.length >= 3 && anfang[0] === 0xff && anfang[1] === 0xd8 && anfang[2] === 0xff) return 'image/jpeg'
  if (anfang.length >= 8 && anfang[0] === 0x89 && anfang[1] === 0x50 && anfang[2] === 0x4e && anfang[3] === 0x47) return 'image/png'
  if (anfang.length >= 12 && String.fromCharCode(...anfang.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...anfang.subarray(8, 12)) === 'WEBP') return 'image/webp'
  return null
}

export type Bereich = { von: number; bis: number } | 'ungueltig' | null

/**
 * Liest einen Range-Kopf (`bytes=0-1`, `bytes=100-`, `bytes=-500`) für eine
 * Datei der Größe `groesse`. `null`: kein (verwertbarer) Kopf → ganze Datei.
 * `'ungueltig'`: außerhalb der Datei → 416. `bis` ist einschließlich.
 * Mehrere Bereiche auf einmal beantworten wir mit der ganzen Datei (`null`).
 */
export function leseBereich(kopf: string | null, groesse: number): Bereich {
  if (!kopf) return null
  const t = /^bytes=(\d*)-(\d*)$/.exec(kopf.trim())
  if (!t) return null
  const [, a, b] = t
  if (a === '' && b === '') return null
  if (groesse <= 0) return 'ungueltig'
  if (a === '') {
    const n = Number(b)
    if (n === 0) return 'ungueltig'
    return { von: Math.max(0, groesse - n), bis: groesse - 1 }
  }
  const von = Number(a)
  if (von >= groesse) return 'ungueltig'
  const bis = b === '' ? groesse - 1 : Math.min(Number(b), groesse - 1)
  if (bis < von) return 'ungueltig'
  return { von, bis }
}

/** Die Adresse des Videos und seines Vorschaubilds auf der Website. Die Nummer wechselt mit jedem Upload — darum dürfen Browser beides lange merken. */
export const videoAdresse = (id: number) => `/api/medien/erklaervideo-${id}.mp4`
export const bildAdresse = (id: number) => `/api/medien/erklaervideo-${id}.jpg`

/** `erklaervideo-12.mp4` → `{ id: 12, teil: 'video' }`. */
export function leseMedienpfad(datei: string): { id: number; teil: 'video' | 'bild' } | null {
  const t = /^erklaervideo-(\d{1,9})\.(mp4|jpg)$/.exec(datei)
  if (!t) return null
  return { id: Number(t[1]), teil: t[2] === 'mp4' ? 'video' : 'bild' }
}

/** „0:45“ */
export function dauertext(sekunden: number | null | undefined): string {
  if (!sekunden || !Number.isFinite(sekunden)) return ''
  const s = Math.round(sekunden)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** „12,4 MB“ */
export const mb = (bytes: number) => `${(bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`
