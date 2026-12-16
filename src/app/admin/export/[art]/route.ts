import { alsTag } from '@kern/produkt/lizenzstand'
import { KUNDENSTATUS, ladeKunden, ladeLizenzen, ladeZahlungen } from '@/lib/admin/daten'
import { STATUSTEXT, csvZeile, lizenzStatus, zahlt } from '@/lib/admin/kennzahlen'
import { angemeldet, protokolliere } from '@/lib/admin/zugang'

/** CSV für Excel und Steuerberatung: /admin/export/kunden | lizenzen | zahlungen */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const betrag = (cent: number | null) => (cent === null ? '' : (cent / 100).toFixed(2).replace('.', ','))

export async function GET(_anfrage: Request, { params }: { params: Promise<{ art: string }> }): Promise<Response> {
  const admin = await angemeldet()
  if (!admin) return new Response('Nicht angemeldet.', { status: 401 })
  const { art } = await params
  const heute = alsTag(Date.now())
  let zeilen: string[]
  if (art === 'kunden') {
    zeilen = [
      csvZeile(['Nr', 'Praxis', 'Ansprechpartner', 'E-Mail', 'Telefon', 'Ort', 'KV-Bezirk', 'Status', 'Aktiv', 'Gebühr je Monat', 'Zahlt', 'Lizenzen', 'Lizenz bis', 'Angelegt', 'Notiz']),
      ...(await ladeKunden()).map((k) =>
        csvZeile([k.id, k.praxis, k.ansprechpartner, k.email, k.telefon, k.ort, k.region, KUNDENSTATUS[k.status] ?? k.status, k.aktiv ? 'ja' : 'nein', k.gebuehr_monat_cent ? betrag(k.gebuehr_monat_cent) : '', zahlt(k) ? 'ja' : 'nein', k.lizenzen, k.laufend_bis, alsTag(k.angelegt), k.notiz])
      ),
    ]
  } else if (art === 'lizenzen') {
    zeilen = [
      csvZeile(['Lizenz', 'Praxis', 'Tarif', 'Ausgestellt', 'Gültig bis', 'Stand', 'Quelle', 'Abo', 'Preis je Monat', 'Gesperrt', 'Sperrgrund']),
      ...(await ladeLizenzen()).map((l) =>
        csvZeile([l.nr, l.praxis, l.tarif, l.ausgestellt, l.bis, STATUSTEXT[lizenzStatus(l, heute)], l.quelle, l.abo, betrag(l.preis_monat_cent), l.gesperrt ? 'ja' : 'nein', l.sperrgrund])
      ),
    ]
  } else if (art === 'zahlungen') {
    zeilen = [
      csvZeile(['Datum', 'Transaktion', 'Lizenz', 'Praxis', 'Tarif', 'Netto', 'USt', 'Gebühr', 'Währung', 'Bezahlt bis', 'Erstattet']),
      ...(await ladeZahlungen(100_000)).map((z) =>
        csvZeile([alsTag(z.bezahlt_am), z.transaktion, z.lizenz_nr, z.praxis, z.tarif, betrag(z.netto_cent), betrag(z.steuer_cent), betrag(z.gebuehr_cent), z.waehrung, z.zeitraum_bis, z.erstattet ? 'ja' : 'nein'])
      ),
    ]
  } else {
    return new Response('Unbekannt.', { status: 404 })
  }
  await protokolliere(admin.email, 'Export', '', art)
  // BOM, damit Excel Umlaute richtig liest.
  return new Response(`﻿${zeilen.join('\r\n')}\r\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="ziffernlotse-${art}-${heute}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
