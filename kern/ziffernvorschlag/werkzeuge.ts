import { ONLINE_EBM } from './auftrag'
import { region as bezirk, STANDARDPROFIL } from '../produkt/regionen'
import { verzeichnis } from './regional'
import { alsEuro } from './zeitprofil'
import { fundstelle, legende, sucheEbm, type Legende } from './ebmsuche'
import { EBM_STAND, ebmZeit } from './ebmzeiten'
import type { Quelle } from './strom'
import { leseVorschlaege } from './zeitprofil'

/**
 * Führt die Werkzeuge aus, die das Modell aufruft — auf diesem Server, im
 * hinterlegten EBM.
 *
 * Jedes Zeichen, das hier zurückgeht, bezahlt die Praxis als Eingabe der
 * nächsten Runde. Deshalb: Trefferlisten kurz, Wortlaut nur für die ersten
 * Treffer, und ein Wortlaut, der in dieser Antwort schon geliefert wurde,
 * kein zweites Mal.
 */

/** Für so viele Treffer einer Suche geht der Wortlaut gleich mit. */
const WORTLAUT_JE_SUCHE = 4
const TREFFER_JE_SUCHE = 10
/** Der Wortlaut einer Ziffer in einer Trefferliste — gekürzt; `ebm_ziffer` liefert ihn ganz. */
const ZEICHEN_IN_TREFFERN = 1400
const ZIFFERN_JE_AUFRUF = 5

const kurz = (region: string | undefined) => bezirk(region ?? '')?.kurz ?? region ?? ''

const kopf = (l: Legende) =>
  `GOP ${l.gop} — ${l.titel}${l.punkte !== null ? ` — ${l.punkte} Punkte` : ''}${l.regional ? ` — regionale ${l.gop.startsWith('89') ? 'Impfziffer' : 'DMP-Ziffer'} der ${kurz(l.region)}, nicht EBM${l.preisCent != null ? `, ${alsEuro(l.preisCent)}` : ''}` : ''} — ${fundstelle(l)}`

const texte = (wert: unknown, hoechstens: number): string[] =>
  Array.isArray(wert) ? wert.filter((w): w is string => typeof w === 'string' && w.trim() !== '').slice(0, hoechstens) : []

/** `region`: der KV-Bezirk der Lizenz — nur dessen Impfziffern sind zu finden. */
export function neueWerkzeugbank(region: string = STANDARDPROFIL.region): { fuehreAus: (name: string, eingabe: unknown) => string } {
  /** Ziffern, deren Wortlaut das Modell in dieser Antwort schon hat. */
  const geliefert = new Set<string>()

  const wortlaut = (l: Legende, zeichen?: number) => {
    // Eine regionale Ziffer hat keinen Wortlaut über ihre Bezeichnung hinaus.
    if (l.regional) return kopf(l)
    if (geliefert.has(l.gop)) return `${kopf(l)}\n(Wortlaut oben bereits geliefert.)`
    geliefert.add(l.gop)
    const text = zeichen && l.text.length > zeichen ? `${l.text.slice(0, zeichen).replace(/\s\S*$/, '')} […gekürzt — ganz über ebm_ziffer]` : l.text
    return `${kopf(l)}\n${text}`
  }

  return {
    fuehreAus(name, eingabe) {
      const e = (eingabe ?? {}) as Record<string, unknown>
      if (name === 'ebm_suche') {
        const treffer = sucheEbm(texte(e.begriffe, 6), TREFFER_JE_SUCHE, region)
        if (treffer.length === 0) return 'Keine Treffer. Andere Fachwörter des EBM versuchen.'
        return [
          ...treffer.slice(0, WORTLAUT_JE_SUCHE).map((l) => wortlaut(l, ZEICHEN_IN_TREFFERN)),
          ...(treffer.length > WORTLAUT_JE_SUCHE ? [`Weitere Treffer (Wortlaut über ebm_ziffer):\n${treffer.slice(WORTLAUT_JE_SUCHE).map(kopf).join('\n')}`] : []),
        ].join('\n\n')
      }
      if (name === 'ebm_ziffer') {
        const gops = texte(e.gops, ZIFFERN_JE_AUFRUF).map((g) => /\d{5}[A-Z]?/.exec(g.toUpperCase())?.[0] ?? '').filter(Boolean)
        if (gops.length === 0) return 'Keine Ziffer angegeben.'
        return gops
          .map((gop) => {
            const l = legende(gop, region)
            if (l) return wortlaut(l)
            const zeit = ebmZeit(gop, region)
            return zeit
              ? `GOP ${gop} — ${zeit.bezeichnung}: steht im EBM ${EBM_STAND}, gehört aber nicht zu den hinterlegten hausärztlichen Kapiteln. Nicht vorschlagen, ohne darauf hinzuweisen.`
              : `GOP ${gop}: steht nicht im EBM ${EBM_STAND}.`
          })
          .join('\n\n')
      }
      return 'Dieses Werkzeug gibt es nicht.'
    },
  }
}

/**
 * Die Fundstellen zu einer fertigen Antwort: je vorgeschlagener Ziffer, die
 * im hinterlegten EBM steht, Fassung und Seite. Damit lässt sich jeder
 * Vorschlag in der Gesamtfassung der KBV nachlesen.
 *
 * Der Link führt zum Online-EBM der KBV; der Zusatz hinter `#` macht die
 * Adressen unterscheidbar und stört den Aufruf nicht.
 */
export function fundstellenZu(antworttext: string, region: string = STANDARDPROFIL.region): Quelle[] {
  return leseVorschlaege(antworttext)
    .map((v) => legende(v.gop, region))
    .filter((l): l is Legende => l !== undefined)
    .flatMap((l) => {
      const titel = `${fundstelle(l)} — ${l.titel.slice(0, 80)}`
      if (!l.regional) return [{ url: `${ONLINE_EBM}#gop-${l.gop}`, titel }]
      // Ein Verzeichnis nur im Mitgliederbereich der KV hat keinen Link.
      const adresse = l.quelle?.adresse || verzeichnis(l.region).adresse
      return adresse ? [{ url: `${adresse}#gop-${l.gop}`, titel }] : []
    })
}
