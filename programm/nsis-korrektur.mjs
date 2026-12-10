// Behebt einen Fehler in der Einrichtungsvorlage von electron-builder 25.1.8, bevor die
// Windows-Einrichtung gebaut wird (Skript „paket:win").
//
// ── Der Fehler ──────────────────────────────────────────────────────────────
// Bei einer ERSTEN Installation je Benutzer fragt die Einrichtung Windows nach dem
// Ordner für Programme (SHGetKnownFolderPath). Die Vorlage liest dann von der kurzen
// Antwort pauschal die größte Länge einer NSIS-Zeichenkette (mehrere tausend Zeichen) — also weit über ihr Ende hinaus. Liegt dahinter kein
// lesbarer Speicher, stürzt die Einrichtung ab (Code -1073741819 = 0xC0000005,
// Zugriffsverletzung in System.dll), bevor irgendetwas installiert ist. Ob das
// geschieht, hängt vom Rechner ab: Im Bau trat es am 10.12.2026 mit einem neuen
// Windows-Abbild von GitHub auf, es kann aber genauso eine Praxis treffen. Ein Update
// ist nicht betroffen — dort steht der Ordner in der Registry.
//
// ── Die Korrektur ───────────────────────────────────────────────────────────
// Dieselbe wie in electron-builder 26 (templates/nsis/multiUser.nsh): Die Antwort wird
// mit lstrcpynW kopiert, das am Ende der Zeichenkette aufhört. Ein Wechsel auf
// electron-builder 26 erledigt das von selbst — dann meldet dieses Skript, dass es
// nichts mehr zu tun gibt, und kann entfallen.
//
// Findet das Skript weder die fehlerhafte noch die korrigierte Stelle, bricht es ab:
// Lieber kein Bau als eine Einrichtung, von der niemand weiß, ob sie abstürzt.
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const vorlage = join(dirname(fileURLToPath(import.meta.url)), 'node_modules', 'app-builder-lib', 'templates', 'nsis', 'multiUser.nsh')

const FEHLERHAFT = [
  '      System::Store S',
  '      # Win7 has a per-user programfiles known folder and this can be a non-default location',
  `      System::Call 'SHELL32::SHGetKnownFolderPath(g "\${FOLDERID_UserProgramFiles}", i \${KF_FLAG_CREATE}, p 0, *p .r2)i.r1'`,
  '      ${If} $1 == 0',
  `        System::Call '*$2(&w\${NSIS_MAX_STRLEN} .s)'`,
  '        StrCpy $0 $1',
  `        System::Call 'OLE32::CoTaskMemFree(p r2)'`,
  '      ${endif}',
  '      System::Store L',
]

const KORRIGIERT = [
  '      Push $1',
  '      Push $2',
  '      # UserProgramFiles is the per-user install root and can be a non-default location',
  '      StrCpy $2 0',
  `      System::Call 'SHELL32::SHGetKnownFolderPath(g "\${FOLDERID_UserProgramFiles}", i \${KF_FLAG_CREATE}, p 0, *p .r2)i.r1'`,
  '      ${If} $1 == 0',
  `        System::Call 'KERNEL32::lstrcpynW(w .r0, p r2, i \${NSIS_MAX_STRLEN})p'`,
  '      ${endif}',
  '      # SHGetKnownFolderPath may return allocated memory even on failure',
  '      ${If} $2 != 0',
  `        System::Call 'OLE32::CoTaskMemFree(p r2)'`,
  '      ${endif}',
  '      Pop $2',
  '      Pop $1',
]

/** Setzt den korrigierten Block ein; die Zeilenenden bleiben, wie sie sind. `null`: Stelle nicht gefunden. */
export function korrigiere(text) {
  const ende = text.includes('\r\n') ? '\r\n' : '\n'
  const zeilen = text.split(ende)
  const stelle = (block) => zeilen.findIndex((_, i) => block.every((z, j) => zeilen[i + j] === z))
  if (stelle(KORRIGIERT) >= 0) return { text, geaendert: false }
  const i = stelle(FEHLERHAFT)
  if (i < 0) return null
  zeilen.splice(i, FEHLERHAFT.length, ...KORRIGIERT)
  return { text: zeilen.join(ende), geaendert: true }
}

// Als Skript gestartet (nicht vom Test eingebunden). Nach dem Dateinamen entschieden: Ein Vergleich ganzer
// Pfade scheitert unter Windows schon an der Schreibweise des Laufwerksbuchstabens.
if (basename(process.argv[1] ?? '') === 'nsis-korrektur.mjs') {
  const ergebnis = korrigiere(readFileSync(vorlage, 'utf8'))
  if (!ergebnis) {
    console.error(`nsis-korrektur: Die Stelle in ${vorlage} sieht anders aus als erwartet (andere Fassung von electron-builder?). Bitte prüfen, ob die Korrektur noch nötig ist.`)
    process.exit(1)
  }
  if (ergebnis.geaendert) writeFileSync(vorlage, ergebnis.text)
  console.log(ergebnis.geaendert ? 'nsis-korrektur: Einrichtungsvorlage korrigiert (Ordnerabfrage bei der ersten Installation).' : 'nsis-korrektur: Die Vorlage ist schon korrigiert — nichts zu tun.')
}
