import { describe, expect, it } from 'vitest'
import {
  LANR_REITER,
  MAX_AERZTE,
  arztAusKonto,
  eigeneLanr,
  arztbezeichnung,
  erzeugeAerztequelle,
  lanrleiste,
  leseAerzte,
  pruefeAerzte,
  pruefeLanr,
  pruefziffer,
  versorgungsumfang,
  type Arzt,
  type Aerztespeicher,
} from './arztnummer'
import { PROGRAMMREITER } from './programmoberflaeche'

/**
 * Die LANR: 9 Ziffern — Stellen 1–6 Arztnummer, Stelle 7 Prüfziffer, Stellen
 * 8–9 Fachgruppe. Prüfziffer nach § 4 Abs. 3 der Vereinbarung ANRV (KBV/GKV-SV,
 * 17.10.2018): Ziffern 1–6 abwechselnd mit 4 und 9 gewichtet, Summe modulo 10,
 * Prüfziffer = 10 − Rest (bei 10 → 0).
 */
describe('LANR: Prüfziffer', () => {
  it('rechnet nach der Regel der KBV', () => {
    // 1·4 + 2·9 + 3·4 + 4·9 + 5·4 + 6·9 = 144 → Rest 4 → 10 − 4 = 6
    expect(pruefziffer('123456')).toBe(6)
    // 9·4 + 9·9 + … = 351 → Rest 1 → 9: die Pseudo-LANR 999999900 der KBV ist gültig.
    expect(pruefziffer('999999')).toBe(9)
    // Rest 0 → Differenz 10 → Prüfziffer 0. 000000 hat die Summe 0.
    expect(pruefziffer('000000')).toBe(0)
    // 100000 → 4 → 6; 010000 → 9 → 1; 000005 → 45 → 5 → 5.
    expect(pruefziffer('100000')).toBe(6)
    expect(pruefziffer('010000')).toBe(1)
    expect(pruefziffer('000005')).toBe(5)
    // 250000: 2·4 + 5·9 = 53 → 3 → 7; 111111: 39 → 9 → 1.
    expect(pruefziffer('250000')).toBe(7)
    expect(pruefziffer('111111')).toBe(1)
  })

  it('wirft bei allem, was keine sechs Ziffern sind', () => {
    for (const falsch of ['', '12345', '1234567', '12345a']) expect(() => pruefziffer(falsch)).toThrow()
  })
})

describe('LANR: Eingabe prüfen', () => {
  it('nimmt eine gültige LANR an und zerlegt sie', () => {
    expect(pruefeLanr('123456601')).toEqual({ ok: true, lanr: '123456601', arztnummer: '123456', pruefziffer: '6', fachgruppe: '01' })
    expect(pruefeLanr('999999900')).toMatchObject({ ok: true, fachgruppe: '00' })
    // Leerzeichen aus dem Abtippen stören nicht.
    expect(pruefeLanr(' 123456 6 01 ')).toMatchObject({ ok: true, lanr: '123456601' })
  })

  it('sagt klar, was nicht stimmt', () => {
    expect(pruefeLanr('')).toEqual({ ok: false, meldung: 'Bitte die LANR eintragen (9 Ziffern).' })
    expect(pruefeLanr('12345660A')).toEqual({ ok: false, meldung: 'Die LANR besteht nur aus Ziffern — „A“ gehört nicht hinein.' })
    expect(pruefeLanr('12345660')).toEqual({ ok: false, meldung: 'Die LANR hat genau 9 Ziffern, eingetragen sind 8.' })
    expect(pruefeLanr('1234566010')).toEqual({ ok: false, meldung: 'Die LANR hat genau 9 Ziffern, eingetragen sind 10.' })
    const falsch = pruefeLanr('123456101')
    expect(falsch.ok).toBe(false)
    expect(!falsch.ok && falsch.meldung).toBe('Die Prüfziffer (7. Stelle) passt nicht: Zur Arztnummer 123456 gehört die 6, eingetragen ist die 1. Bitte die LANR mit dem Arztausweis vergleichen.')
    expect(pruefeLanr(42 as unknown as string).ok).toBe(false)
  })

  it('erkennt Tippfehler in der Arztnummer — mit der Grenze, die das Verfahren hat', () => {
    // Stellen mit Gewicht 9 (2, 4, 6): jede andere Ziffer fällt auf. Stellen mit
    // Gewicht 4 (1, 3, 5): alles außer einer Verschiebung um genau 5 (4 · 5 = 20).
    for (let stelle = 0; stelle < 6; stelle++)
      for (let z = 0; z <= 9; z++) {
        const alt = Number('123456'[stelle])
        if (z === alt) continue
        const sechs = '123456'.slice(0, stelle) + z + '123456'.slice(stelle + 1)
        const unerkannt = stelle % 2 === 0 && Math.abs(z - alt) === 5
        expect(pruefeLanr(`${sechs}601`).ok).toBe(unerkannt)
      }
  })
})

describe('Ärzte der Praxis: prüfen, speichern, laden', () => {
  const anna: Arzt = { name: 'Dr. Anna Beispiel', lanr: '123456601', umfang: 1 }
  const bert: Arzt = { name: 'Bert Muster', lanr: '250000703', umfang: 0.5 }

  it('nimmt genau einen Arzt an, säubert Namen und LANR', () => {
    expect(pruefeAerzte([{ name: '  Bert   Muster ', lanr: '250000 7 03', umfang: 0.5 }])).toEqual({ ok: true, aerzte: [bert] })
    // Ohne Versorgungsauftrag: voll.
    expect(pruefeAerzte([{ name: 'Dr. Anna Beispiel', lanr: '123456601' }])).toEqual({ ok: true, aerzte: [anna] })
    expect(pruefeAerzte([])).toEqual({ ok: true, aerzte: [] })
  })

  it('lehnt ab und sagt, wo: ungültige LANR, fehlender Name, ein zweiter Arzt', () => {
    expect(pruefeAerzte([{ name: 'X', lanr: '123456101' }])).toMatchObject({ ok: false, stelle: 0, feld: 'lanr' })
    expect(pruefeAerzte([{ name: ' ', lanr: '123456601' }])).toEqual({ ok: false, stelle: 0, feld: 'name', meldung: 'Bitte den Namen eintragen.' })
    expect(MAX_AERZTE).toBe(1)
    expect(pruefeAerzte([anna, bert])).toMatchObject({ ok: false, meldung: expect.stringMatching(/eigenes Konto/) })
    expect(pruefeAerzte([{ ...anna, umfang: 0.3 }])).toMatchObject({ ok: false, stelle: 0, feld: 'umfang' })
    expect(pruefeAerzte('nein')).toMatchObject({ ok: false })
    expect(pruefeAerzte(Array.from({ length: MAX_AERZTE + 1 }, (_, i) => ({ name: `A${i}`, lanr: '123456601' })))).toMatchObject({ ok: false, meldung: expect.stringMatching(/genau einen Arzt/) })
  })

  it('übersteht den Weg über die Datei unverändert', () => {
    const geprueft = pruefeAerzte([bert])
    expect(geprueft.ok).toBe(true)
    const datei = JSON.parse(JSON.stringify({ fassung: 1, aerzte: geprueft.ok ? geprueft.aerzte : [] }))
    expect(leseAerzte(datei.aerzte)).toEqual([bert])
  })

  it('liest tolerant: Ungültiges und Doppeltes fällt weg, nie ein Fehler', () => {
    for (const unsinn of [null, undefined, 3, 'x', {}, [null, 7, 'a']]) expect(leseAerzte(unsinn)).toEqual([])
    expect(leseAerzte([{ name: 'Kaputt', lanr: '123456101' }, { lanr: '250000703' }, { ...bert, umfang: 2 }, bert])).toEqual([])
    // Eine alte Liste mit mehreren Ärzten (bis Dezember 2026): Es gilt nur der erste.
    expect(leseAerzte([anna, bert])).toEqual([anna])
  })

  it('übernimmt den Arzt aus dem Kundenkonto nur, wenn er vollständig und gültig ist', () => {
    expect(arztAusKonto({ name: 'Dr. Anna Beispiel', lanr: '123456601', umfang: 1 })).toEqual(anna)
    expect(arztAusKonto({ name: 'Bert Muster', lanr: '250000703', umfang: 0.5 })).toEqual(bert)
    for (const unsinn of [null, undefined, 'x', [], [anna], { name: '', lanr: '123456601' }, { name: 'X', lanr: '' }, { name: 'X', lanr: '123456101' }]) expect(arztAusKonto(unsinn)).toBeNull()
  })
})

describe('Die Ärzte gelten in allen Reitern', () => {
  const anna: Arzt = { name: 'Dr. Anna Beispiel', lanr: '123456601', umfang: 1 }
  const bert: Arzt = { name: 'Bert Muster', lanr: '250000703', umfang: 0.5 }

  /** Ein Speicher wie `einstellungen.json` — nur im Arbeitsspeicher. */
  function testspeicher(anfang: unknown = undefined): Aerztespeicher & { datei: () => unknown } {
    let datei: unknown = anfang
    return {
      lade: async () => datei,
      speichere: async (aerzte) => {
        datei = JSON.parse(JSON.stringify(aerzte))
        return { ok: true }
      },
      datei: () => datei,
    }
  }

  it('kennt die Reiter, die eine LANR zeigen — alle außer dem Regelwerk', () => {
    expect([...LANR_REITER].sort()).toEqual(PROGRAMMREITER.map((r) => r.id).filter((id) => id !== 'regelwerk').sort())
  })

  it('zeigt ohne LANR in jedem betroffenen Reiter den Hinweis mit Weg in die Einstellungen', () => {
    for (const reiter of LANR_REITER) {
      const leiste = lanrleiste([], reiter)
      expect(leiste.fehlt).toBe(true)
      expect(leiste.text).toBe('Für dieses Login ist noch keine LANR hinterlegt.')
      expect(leiste.link).toBe('Zu den Einstellungen')
    }
  })

  it('nennt LANR anderer Ärzte aus der Abrechnung und lässt für Auswertungen je Arzt nur die eigene', () => {
    expect(eigeneLanr([anna], ['250000703', '123456601'])).toEqual(['123456601'])
    expect(eigeneLanr([anna], ['250000703'])).toEqual([])
    // Noch kein Arzt im Login: alles bleibt sichtbar, die Leiste sagt, was fehlt.
    expect(eigeneLanr([], ['250000703', '123456601'])).toEqual(['250000703', '123456601'])
    const leiste = lanrleiste([anna], 'pruefzeiten', ['123456601', '999999900'])
    expect(leiste.fehlt).toBe(false)
    expect(leiste.unbekannt).toEqual(['999999900'])
    expect(arztbezeichnung([anna], '123456601', 'Name aus der Datei')).toBe('Dr. Anna Beispiel (LANR 123456601)')
    expect(arztbezeichnung([anna], '999999900', 'Name aus der Datei')).toBe('Name aus der Datei (LANR 999999900, anderer Arzt)')
    expect(arztbezeichnung([anna], '999999900')).toBe('LANR 999999900 (anderer Arzt)')
    expect(versorgungsumfang([anna, bert], '250000703')).toBe(0.5)
    expect(versorgungsumfang([anna], '999999900')).toBeNull()
  })

  it('speichert zentral, lädt wieder — und eine Änderung kommt sofort in allen Reitern an', async () => {
    const speicher = testspeicher()
    const quelle = erzeugeAerztequelle(speicher)
    await quelle.lade()
    // Jeder Reiter hört auf die Quelle; so zeichnet das Programm neu.
    const angezeigt = new Map<string, string>()
    const zeichne = () => {
      for (const reiter of LANR_REITER) angezeigt.set(reiter, lanrleiste(quelle.aerzte(), reiter).text)
    }
    quelle.abonniere(zeichne)
    zeichne()
    for (const reiter of LANR_REITER) expect(angezeigt.get(reiter)).toMatch(/noch keine LANR/)

    expect(await quelle.setze([anna])).toEqual({ ok: true })
    expect(speicher.datei()).toEqual([anna])
    for (const reiter of LANR_REITER) expect(angezeigt.get(reiter)).toContain('123456601')

    // Geändert: alle Reiter zeigen den neuen Wert, keiner den alten.
    expect(await quelle.setze([{ name: 'Dr. Anna Beispiel', lanr: '250000703', umfang: 1 }])).toEqual({ ok: true })
    for (const reiter of LANR_REITER) {
      expect(angezeigt.get(reiter)).toContain('250000703')
      expect(angezeigt.get(reiter)).not.toContain('123456601')
    }

    // Eine ungültige Eingabe ändert nichts, weder Datei noch Reiter.
    const abgelehnt = await quelle.setze([{ name: 'X', lanr: '250000103', umfang: 1 }])
    expect(abgelehnt.ok).toBe(false)
    expect(speicher.datei()).toEqual([{ name: 'Dr. Anna Beispiel', lanr: '250000703', umfang: 1 }])
    for (const reiter of LANR_REITER) expect(angezeigt.get(reiter)).toContain('250000703')

    // Von außen geändert (anderes Fenster, direkter Aufruf): ein Hinweis genügt.
    await speicher.speichere([])
    quelle.uebernimm(speicher.datei())
    for (const reiter of LANR_REITER) expect(angezeigt.get(reiter)).toMatch(/noch keine LANR/)

    // Ein Neustart lädt, was in der Datei steht.
    await speicher.speichere([anna])
    const neu = erzeugeAerztequelle(speicher)
    await neu.lade()
    expect(neu.aerzte()).toEqual([anna])
  })

  it('bleibt bei einem Speicherfehler beim alten Stand', async () => {
    const quelle = erzeugeAerztequelle({ lade: async () => [anna], speichere: async () => ({ ok: false, meldung: 'Datenordner nicht beschreibbar.' }) })
    await quelle.lade()
    let gezeichnet = 0
    quelle.abonniere(() => gezeichnet++)
    expect(await quelle.setze([])).toEqual({ ok: false, meldung: 'Datenordner nicht beschreibbar.' })
    expect(quelle.aerzte()).toEqual([anna])
    expect(gezeichnet).toBe(0)
  })
})
