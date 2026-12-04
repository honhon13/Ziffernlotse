/**
 * Signiert die macOS-App mit der „Developer ID" von Apple (Hardened Runtime,
 * Zeitstempel) — die Voraussetzung dafür, dass Apple sie notarisiert und
 * macOS sie ohne „Dennoch öffnen" startet.
 *
 *   node signieren-mac.cjs <Pfad zur .app>
 *
 * Erwartet in der Umgebung (setzt der Lauf „Ziffernlotse bauen"):
 *   MAC_SIGNATUR_IDENTITAET  z. B. „Developer ID Application: Name (TEAMID)"
 *   MAC_SCHLUESSELBUND       der Schlüsselbund, in dem das Zertifikat liegt
 *
 * @electron/osx-sign (kommt mit electron-builder) signiert von innen nach
 * außen — Frameworks, Hilfsprogramme, dann die App — und gibt jedem Teil die
 * Berechtigungen, die Electron unter der Hardened Runtime braucht.
 */
const { signAsync } = require('@electron/osx-sign')

const [app] = process.argv.slice(2)
const identity = process.env.MAC_SIGNATUR_IDENTITAET
const keychain = process.env.MAC_SCHLUESSELBUND
if (!app || !identity || !keychain) {
  console.error('Aufruf: MAC_SIGNATUR_IDENTITAET=… MAC_SCHLUESSELBUND=… node signieren-mac.cjs <App>')
  process.exit(2)
}

signAsync({
  app,
  identity,
  keychain,
  platform: 'darwin',
  optionsForFile: () => ({ hardenedRuntime: true }),
})
  .then(() => console.log(`Signiert mit „${identity}".`))
  .catch((fehler) => {
    console.error(fehler)
    process.exit(1)
  })
