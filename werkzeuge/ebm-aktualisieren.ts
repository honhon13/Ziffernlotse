/**
 * Ersetzt den hinterlegten EBM durch die aktuelle Fassung der KBV — wenn es
 * eine neuere gibt.
 *
 * ── Ablauf ──────────────────────────────────────────────────────────────────
 *   1. Die Seite der KBV lesen: Welche Gesamtfassung ist die aktuelle?
 *   2. Ist ihr Quartal älter als das hinterlegte: nichts tun.
 *   3. Das PDF laden und mit `pdftotext -layout` in Text wandeln.
 *   4. Stimmen Stand UND Erstellungsdatum mit dem Hinterlegten überein:
 *      nichts tun. (Die KBV gibt ein Quartal gelegentlich berichtigt neu
 *      heraus — dann ändert sich nur das Datum.)
 *   5. Die drei Datendateien neu erzeugen (`ebm-pruefzeiten.ts`,
 *      `ebm-legenden.ts`). Beide brechen ab, wenn sie eine Zeile nicht
 *      verstehen.
 *   6. Gegenprobe: Weicht die Zahl der Ziffern um mehr als ein Zehntel vom
 *      Bisherigen ab, wird abgebrochen — dann hat sich das Layout geändert,
 *      nicht der EBM.
 *   7. Ist es ein NEUES Quartal: festhalten, was in der bisherigen Fassung
 *      anders war (`ebm-vorfassung.ts`) — damit prüft das Programm das alte
 *      Quartal weiter nach dem EBM, der damals galt. Und die Ziffern nennen,
 *      die entfallen sind: Jede davon gehört am Wortlaut oder an einem
 *      Beschluss des Bewertungsausschusses belegt (docs/betrieb.md, Abschnitt 6).
 *
 * Aufgerufen wird das Skript vom Workflow `.github/workflows/ebm-aktualisieren.yml`
 * (wöchentlich und auf Knopfdruck aus den Einstellungen). Der prüft danach mit
 * den Tests und schreibt erst dann ins Repository. Von Hand:
 *
 *   npx tsx werkzeuge/ebm-aktualisieren.ts            (braucht pdftotext)
 *
 * Zum Ausprobieren ohne Netz: `EBM_SEITE_DATEI` (gespeicherte KBV-Seite) und
 * `EBM_PDF_DATEI` (schon geladenes PDF).
 *
 * Ändert nichts außer den erzeugten Dateien. Schlägt etwas fehl, bleiben
 * sie, wie sie waren.
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { KBV_EBM_SEITE, istNeuer, leseKbvFassung } from '../kern/ziffernvorschlag/ebmstand'

const DATEIEN = ['ebmzeiten.daten.ts', 'ebmlegenden.daten.ts', 'ebmpreise.daten.ts'].map((d) => join('kern/ziffernvorschlag', d))
/** Werden mit erzeugt, aber nicht gegengezählt: die Regeltabelle und die Unterschiede zu früheren Fassungen. */
const REGELDATEI = 'kern/kvabrechnung/ebmregeln.daten.ts'
const VORFASSUNGSDATEI = 'kern/ziffernvorschlag/ebmvorfassung.daten.ts'
const KENNUNG = { 'User-Agent': 'Ziffernlotse-EBM-Abgleich (liest die Gesamtfassung einmal je Woche)' }

const melde = (schluessel: string, wert: string) => {
  // Für den Workflow: Er liest hier ab, ob es etwas zu übernehmen gibt.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${schluessel}=${wert}\n`)
}
const fertig = (text: string) => {
  console.log(text)
  melde('geaendert', 'false')
  process.exit(0)
}
const abbruch = (text: string): never => {
  console.error(`ABBRUCH: ${text}`)
  process.exit(1)
}

/**
 * Holt eine Adresse der KBV. Ein Verbindungsfehler (Zeitüberschreitung, abgebrochene
 * Verbindung) wird bis zu viermal mit wachsender Pause wiederholt: Am 28.12.2026 kam
 * vom GitHub-Rechner einmal keine Verbindung zustande, tags zuvor viermal problemlos.
 * Eine Antwort der KBV, auch eine mit Fehlerstatus, wird nicht wiederholt.
 */
async function hole(adresse: string): Promise<Response> {
  const pausen = [5, 20, 60, 120]
  for (let versuch = 0; ; versuch++) {
    try {
      return await fetch(adresse, { headers: KENNUNG })
    } catch (fehler) {
      const grund = fehler instanceof Error ? ((fehler.cause as Error | undefined)?.message ?? fehler.message) : String(fehler)
      if (versuch >= pausen.length) return abbruch(`Die KBV ist nicht erreichbar (${versuch + 1} Versuche): ${grund}. Der Lauf kann ohne Änderung neu gestartet werden.`)
      console.log(`Keine Verbindung zur KBV (${grund}). Nächster Versuch in ${pausen[versuch]} s.`)
      await new Promise((weiter) => setTimeout(weiter, pausen[versuch] * 1000))
    }
  }
}

const hinterlegt = (datei: string) => readFileSync(datei, 'utf8')
const lies = (text: string, name: string) => new RegExp(`export const ${name} = "([^"]+)"`).exec(text)?.[1] ?? ''
const zeilenzahl = (text: string) => text.split('\n').filter((z) => z.startsWith('  [')).length

async function hauptprogramm() {
  const bisher = DATEIEN.map(hinterlegt)
  const weitere = [REGELDATEI, VORFASSUNGSDATEI].map((datei) => ({ datei, inhalt: hinterlegt(datei) }))
  const standBisher = lies(bisher[0], 'EBM_STAND')
  const erstelltBisher = lies(bisher[0], 'EBM_ERSTELLT')
  console.log(`Hinterlegt: EBM ${standBisher}, erstellt am ${erstelltBisher || 'unbekannt'}.`)

  // 1. Was bietet die KBV an?
  const seite = process.env.EBM_SEITE_DATEI
    ? readFileSync(process.env.EBM_SEITE_DATEI, 'utf8')
    : await hole(KBV_EBM_SEITE).then((a) => (a.ok ? a.text() : abbruch(`Die KBV-Seite antwortet mit ${a.status}.`)))
  const fassung = leseKbvFassung(seite) ?? abbruch('Auf der KBV-Seite steht kein Link auf die aktuelle Gesamtfassung — die Seite hat sich geändert.')
  console.log(`Bei der KBV: EBM ${fassung.stand} (${fassung.pdf}).`)

  // 2. Nie zurück auf eine ältere Fassung.
  if (istNeuer(standBisher, fassung.stand)) fertig('Die hinterlegte Fassung ist neuer als die der KBV-Seite. Nichts zu tun.')

  // 3. Laden und in Text wandeln.
  const ordner = mkdtempSync(join(tmpdir(), 'ebm-'))
  const pdf = join(ordner, 'ebm.pdf')
  const text = join(ordner, 'ebm.txt')
  if (process.env.EBM_PDF_DATEI) copyFileSync(process.env.EBM_PDF_DATEI, pdf)
  else {
    const antwort = await hole(fassung.pdf)
    if (!antwort.ok) abbruch(`Das PDF antwortet mit ${antwort.status}.`)
    const inhalt = Buffer.from(await antwort.arrayBuffer())
    if (inhalt.subarray(0, 5).toString() !== '%PDF-') abbruch('Was unter der Adresse liegt, ist kein PDF.')
    writeFileSync(pdf, inhalt)
    console.log(`Geladen: ${(inhalt.length / 1024 / 1024).toFixed(1)} MB.`)
  }
  try {
    execFileSync('pdftotext', ['-layout', pdf, text], { stdio: 'inherit' })
  } catch {
    abbruch('pdftotext ist nicht installiert oder scheitert (Paket poppler-utils).')
  }

  // 4. Ist es überhaupt etwas Neues?
  const fuss = /Stand (\d\/\d{4}), erstellt am (\d{2}\.\d{2}\.\d{4})/.exec(readFileSync(text, 'utf8')) ?? abbruch('Das PDF trägt keine Fußzeile „Stand …, erstellt am …".')
  const [, stand, erstellt] = fuss
  if (stand !== fassung.stand) abbruch(`Die Seite nennt ${fassung.stand}, im PDF steht ${stand}.`)
  // `EBM_ERZWINGEN=1`: dieselbe Fassung noch einmal durchrechnen — nötig, wenn sich die
  // Skripte geändert haben (z. B. eine neue erzeugte Datei) und nicht der EBM.
  if (stand === standBisher && erstellt === erstelltBisher && process.env.EBM_ERZWINGEN !== '1') fertig(`Der EBM ${stand} vom ${erstellt} ist schon hinterlegt. Nichts zu tun.`)

  // 5. Neu erzeugen — und bei jedem Fehler das Bisherige zurücklegen.
  try {
    execFileSync('npx', ['tsx', 'werkzeuge/ebm-pruefzeiten.ts', text, stand], { stdio: 'inherit' })
    execFileSync('npx', ['tsx', 'werkzeuge/ebm-legenden.ts', text], { stdio: 'inherit' })

    // 6. Gegenprobe gegen das Bisherige.
    DATEIEN.forEach((datei, i) => {
      const vorher = zeilenzahl(bisher[i])
      const nachher = zeilenzahl(hinterlegt(datei))
      if (Math.abs(nachher - vorher) > vorher * 0.1) {
        throw new Error(`${datei}: ${nachher} statt bisher ${vorher} Zeilen — das ist kein gewöhnlicher Quartalswechsel.`)
      }
      console.log(`${datei}: ${vorher} → ${nachher} Zeilen.`)
    })

    // 7. Ein neues Quartal: die Unterschiede zur bisherigen Fassung festhalten.
    if (stand !== standBisher) {
      const alt = [join(ordner, 'alt-zeiten.ts'), join(ordner, 'alt-preise.ts'), join(ordner, 'alt-regeln.ts')]
      writeFileSync(alt[0], bisher[0])
      writeFileSync(alt[1], bisher[2])
      writeFileSync(alt[2], weitere[0].inhalt)
      execFileSync('npx', ['tsx', 'werkzeuge/ebm-vorfassung.ts', ...alt], { stdio: 'inherit' })
      const ziffern = (inhalt: string) => new Set([...inhalt.matchAll(/^  \["(\d{5}[A-Z]?)"/gm)].map((t) => t[1]))
      const neu = ziffern(hinterlegt(DATEIEN[0]))
      const entfallen = [...ziffern(bisher[0])].filter((gop) => !neu.has(gop))
      if (entfallen.length > 0) {
        const text = `Im EBM ${stand} stehen ${entfallen.length} Ziffern des EBM ${standBisher} nicht mehr: ${entfallen.join(', ')}. Bitte gegen die Beschlüsse des Bewertungsausschusses prüfen (docs/betrieb.md, Abschnitt 6) — ein geändertes Layout des PDF sähe genauso aus.`
        console.log(text)
        if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Entfallene Ziffern\n${text}\n`)
      }
    }
  } catch (fehler) {
    DATEIEN.forEach((datei, i) => writeFileSync(datei, bisher[i]))
    for (const w of weitere) writeFileSync(w.datei, w.inhalt)
    abbruch(`${fehler instanceof Error ? fehler.message : 'Das Erzeugen ist gescheitert.'} Die hinterlegte Fassung bleibt.`)
  }

  console.log(`Ersetzt: EBM ${standBisher} (${erstelltBisher || '—'}) → ${stand} (${erstellt}).`)
  melde('geaendert', 'true')
  melde('stand', stand)
  melde('erstellt', erstellt)
  melde('bisher', standBisher)
}

void hauptprogramm()
