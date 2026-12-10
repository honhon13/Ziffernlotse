import { describe, expect, it } from 'vitest'
import { korrigiere } from '../../programm/nsis-korrektur.mjs'

/** Die Korrektur der Einrichtungsvorlage von electron-builder 25.1.8 (programm/nsis-korrektur.mjs). */

// Ausschnitt aus templates/nsis/multiUser.nsh, Fassung 25.1.8.
const VORLAGE = [
  '    ${if} $perUserInstallationFolder != ""',
  '      StrCpy $INSTDIR $perUserInstallationFolder',
  '    ${else}',
  '      StrCpy $0 "$LocalAppData\\Programs"',
  '      System::Store S',
  '      # Win7 has a per-user programfiles known folder and this can be a non-default location',
  `      System::Call 'SHELL32::SHGetKnownFolderPath(g "\${FOLDERID_UserProgramFiles}", i \${KF_FLAG_CREATE}, p 0, *p .r2)i.r1'`,
  '      ${If} $1 == 0',
  `        System::Call '*$2(&w\${NSIS_MAX_STRLEN} .s)'`,
  '        StrCpy $0 $1',
  `        System::Call 'OLE32::CoTaskMemFree(p r2)'`,
  '      ${endif}',
  '      System::Store L',
  '      StrCpy $INSTDIR "$0\\${APP_FILENAME}"',
  '    ${endif}',
]

describe('nsis-korrektur', () => {
  for (const ende of ['\n', '\r\n']) {
    it(`ersetzt das Lesen über das Ende der Antwort hinaus (Zeilenende ${JSON.stringify(ende)})`, () => {
      const ergebnis = korrigiere(VORLAGE.join(ende))!
      expect(ergebnis.geaendert).toBe(true)
      expect(ergebnis.text).not.toContain('&w${NSIS_MAX_STRLEN} .s')
      expect(ergebnis.text).not.toContain('System::Store')
      expect(ergebnis.text).toContain("KERNEL32::lstrcpynW(w .r0, p r2, i ${NSIS_MAX_STRLEN})p")
      // Der Rest bleibt, wie er war — auch die Zeilenenden.
      const zeilen = ergebnis.text.split(ende)
      expect(zeilen.slice(0, 4)).toEqual(VORLAGE.slice(0, 4))
      expect(zeilen.slice(-2)).toEqual(VORLAGE.slice(-2))
      expect(ergebnis.text.includes('\r\n')).toBe(ende === '\r\n')
      // Ein zweiter Lauf ändert nichts mehr.
      expect(korrigiere(ergebnis.text)).toEqual({ text: ergebnis.text, geaendert: false })
    })
  }

  it('meldet eine unbekannte Vorlage, statt sie durchzuwinken', () => {
    expect(korrigiere('!macro setInstallModePerUser\n!macroend\n')).toBeNull()
  })
})
