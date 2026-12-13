/**
 * Lizenzen ausstellen — das Werkzeug des Anbieters.
 *
 *   npm run lizenz -- schluesselpaar
 *       Einmal am Anfang (und bei einem Schlüsselwechsel): erzeugt das
 *       Schlüsselpaar. Der PRIVATE Schlüssel kommt in eine Datei außerhalb
 *       des Repositorys (Standard: ~/.ziffernlotse/lizenz-privat.pem, nur für
 *       den eigenen Benutzer lesbar); der ÖFFENTLICHE wird in
 *       `kern/produkt/lizenzschluessel.ts` eingetragen. Diese Änderung
 *       committen und pushen — ab dem nächsten Bau nimmt das Programm
 *       Lizenzen an.
 *
 *   npm run lizenz -- schluesselpaar --staging
 *       Ein eigenes Paar für Staging (~/.ziffernlotse/lizenz-staging.pem).
 *       Ändert die Liste des Programms NICHT; gibt den öffentlichen Teil und
 *       die nächsten Schritte aus (kern/produkt/zusatzschluessel.ts).
 *
 *   npm run lizenz -- ausstellen --nr ZL-2026-0001 --kunde "Praxis Beispiel" --bis 2027-12-31 --tarif basis|pro --region kvwl|kvno|…  (Kennungen in kern/produkt/regionen.ts)
 *       Gibt den Lizenzschlüssel aus, den die Praxis im Programm einträgt.
 *       Der Tarif bestimmt die Zusätze (Pro = mit KI-Frage, `kern/produkt/tarife.ts`).
 *       Einzelne Zusätze lassen sich statt --tarif auch als Schalter setzen (--ki).
 *
 *   npm run lizenz -- pruefen "<Lizenzschlüssel>"
 *       Zeigt, was in einem Schlüssel steht und ob das Programm ihn annimmt.
 *
 * Überall: `--schluessel <Datei>` nennt eine andere Datei für den privaten
 * Schlüssel.
 *
 * ── Den privaten Schlüssel hüten ────────────────────────────────────────────
 * Wer ihn hat, kann Lizenzen ausstellen. Er gehört in eine Sicherung (etwa
 * den Passwortmanager) und nie in das Repository, eine E-Mail oder einen Chat.
 * Geht er verloren, lassen sich bestehende Lizenzen nicht verlängern: Dann ein
 * neues Paar erzeugen — der alte öffentliche Schlüssel bleibt in der Liste,
 * bis die alten Lizenzen abgelaufen sind.
 */

import { createPrivateKey, generateKeyPairSync } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { MERKMALE, alsTag, bewerte, pruefeSchluessel, standtext, stelleAus, type Merkmal } from '../kern/produkt/lizenz'
import { LIZENZ_OEFFENTLICH } from '../kern/produkt/lizenzschluessel'
import { VERFUEGBARE_REGIONEN } from '../kern/produkt/regionen'
import { TARIFE, tarifVon } from '../kern/produkt/tarife'

const LISTE = join('kern', 'produkt', 'lizenzschluessel.ts')
const [befehl, ...rest] = process.argv.slice(2)

function wert(name: string): string | undefined {
  const stelle = rest.indexOf(`--${name}`)
  return stelle >= 0 ? rest[stelle + 1] : undefined
}
const hat = (name: string) => rest.includes(`--${name}`)
const privatdatei = () => wert('schluessel') ?? join(homedir(), '.ziffernlotse', hat('staging') ? 'lizenz-staging.pem' : 'lizenz-privat.pem')

function ende(meldung: string): never {
  console.error(meldung)
  process.exit(1)
}

if (befehl === 'schluesselpaar') {
  const datei = privatdatei()
  if (existsSync(datei)) ende(`Es gibt schon einen privaten Schlüssel: ${datei}\nEr wird nicht überschrieben. Für einen Wechsel eine andere Datei nennen (--schluessel <Datei>).`)
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  mkdirSync(dirname(datei), { recursive: true })
  writeFileSync(datei, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 })
  chmodSync(datei, 0o600)
  const oeffentlich = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')

  if (hat('staging')) {
    // Staging: die Liste des Programms bleibt unberührt (kern/produkt/zusatzschluessel.ts).
    console.log(`Privater Schlüssel (Staging): ${datei}  (nur für Sie lesbar — nie weitergeben)`)
    console.log(`Öffentlicher Schlüssel:       ${oeffentlich}`)
    console.log('\nNächste Schritte (docs/betrieb.md, Abschnitt 7):')
    console.log(`  1. staging.env:  LIZENZ_OEFFENTLICH_ZUSATZ=${oeffentlich}`)
    console.log(`  2. staging.env:  LIZENZ_PRIVAT=<Ausgabe von: awk '{printf "%s\\\\n", $0}' ${datei}>`)
    console.log(`  3. GitHub → Settings → Secrets and variables → Actions → Variables: LIZENZ_OEFFENTLICH_STAGING=${oeffentlich}`)
    console.log('  4. Auf dem Server: docker compose up -d staging')
    process.exit(0)
  }

  // Den öffentlichen Schlüssel vorn in die Liste: Der neueste steht zuerst, ältere bleiben gültig.
  const bisher = readFileSync(LISTE, 'utf8')
  const anker = /export const LIZENZ_OEFFENTLICH: readonly string\[\] = \[([^\]]*)\]/
  const fund = anker.exec(bisher)
  if (!fund) ende(`Die Liste in ${LISTE} ließ sich nicht lesen. Bitte von Hand eintragen:\n  '${oeffentlich}'`)
  const alte = fund[1].split(',').map((s) => s.trim()).filter(Boolean)
  writeFileSync(LISTE, bisher.replace(anker, `export const LIZENZ_OEFFENTLICH: readonly string[] = [\n${[`'${oeffentlich}'`, ...alte].map((s) => `  ${s},`).join('\n')}\n]`))

  console.log(`Privater Schlüssel:    ${datei}  (nur für Sie lesbar — bitte sichern, nie weitergeben)`)
  console.log(`Öffentlicher Schlüssel: ${oeffentlich}`)
  console.log(`Eingetragen in:        ${LISTE}`)
  console.log('\nNächster Schritt: diese Datei committen und pushen. Ab dem nächsten Bau nimmt das Programm Lizenzen an.')
  console.log('Der Produktdienst liest dieselbe Liste und prüft damit, wer die KI-Frage stellen darf.')
} else if (befehl === 'ausstellen') {
  const nr = wert('nr')
  const kunde = wert('kunde')
  const bis = wert('bis')
  if (!nr || !kunde || !bis || !wert('region')) ende(`Aufruf: npm run lizenz -- ausstellen --nr ZL-2026-0001 --kunde "Praxis Beispiel" --bis 2027-12-31 --tarif basis|pro --region ${VERFUEGBARE_REGIONEN.map((r) => r.id).join('|')}`)
  // Der Bezirk ist Pflicht: Eine Lizenz gilt in genau einem Bundesland (KV-Bezirk).
  const bezirk = wert('region')!
  if (!VERFUEGBARE_REGIONEN.some((r) => r.id === bezirk))
    ende(`Für den KV-Bezirk „${bezirk}" gibt es kein Regelwerk. Wählbar: ${VERFUEGBARE_REGIONEN.map((r) => `${r.id} (${r.name})`).join(', ')}`)
  const datei = privatdatei()
  if (!existsSync(datei)) ende(`Der private Schlüssel fehlt: ${datei}\nEinmal anlegen mit: npm run lizenz -- schluesselpaar`)
  const tarifname = wert('tarif')
  const gewaehlt = tarifname === undefined ? null : TARIFE.find((t) => t.id === tarifname)
  if (gewaehlt === undefined) ende(`Den Tarif „${tarifname}" gibt es nicht. Bekannt: ${TARIFE.map((t) => t.id).join(', ')}`)
  const merkmale = MERKMALE.filter((m): m is Merkmal => hat(m) || (gewaehlt?.merkmale.includes(m) ?? false))
  let schluessel: string
  try {
    schluessel = stelleAus({ nr, kunde, bis, merkmale, regionen: [bezirk], ausgestellt: alsTag(Date.now()) }, createPrivateKey(readFileSync(datei)))
  } catch (fehler) {
    ende(fehler instanceof Error ? `${fehler.message} (--bis als JJJJ-MM-TT)` : 'Die Lizenz ließ sich nicht ausstellen.')
  }
  if (!pruefeSchluessel(schluessel, LIZENZ_OEFFENTLICH)) {
    console.error('ACHTUNG: Das Programm würde diese Lizenz NICHT annehmen — der öffentliche Schlüssel zu dieser Datei steht nicht in der Liste.')
    console.error(`Prüfen Sie ${LISTE} (und ob sie committet ist).\n`)
  }
  console.error(`Lizenz ${nr} für „${kunde}", Tarif ${tarifVon(merkmale).name}, gültig bis ${bis}, Bezirk ${bezirk}, Zusätze: ${merkmale.join(', ') || 'keine'}\n`)
  // Nur der Schlüssel auf die Standardausgabe — so lässt er sich in eine Datei leiten.
  console.log(schluessel)
} else if (befehl === 'pruefen') {
  const lizenz = pruefeSchluessel(rest.filter((r) => !r.startsWith('--')).join(''), LIZENZ_OEFFENTLICH)
  if (!lizenz) ende('Das Programm nimmt diesen Schlüssel nicht an: Er ist unvollständig, verändert oder mit einem unbekannten Schlüssel unterschrieben.')
  console.log(lizenz)
  console.log(`Tarif: ${tarifVon(lizenz.merkmale).name}`)
  console.log(standtext(bewerte({ lizenz, ersterStart: alsTag(Date.now()), heute: alsTag(Date.now()) })))
} else {
  ende('Befehle: schluesselpaar | ausstellen | pruefen — siehe den Kopf von werkzeuge/lizenz.ts')
}
