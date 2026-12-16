/**
 * Die Tabellen des Adminbereichs. Jeder Befehl ist wiederholbar
 * (`IF NOT EXISTS`) — der erste Zugriff nach dem Start legt an, was fehlt.
 * Neue Spalten: `ALTER TABLE … ADD COLUMN IF NOT EXISTS …` unten anhängen.
 *
 * Tage stehen als Text `JJJJ-MM-TT` (wie im Lizenzschlüssel), Beträge in Cent.
 */
import { ALTE_TARIFE } from '@kern/produkt/tarife'

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS kunden (
  id            serial PRIMARY KEY,
  praxis        text NOT NULL,
  ansprechpartner text NOT NULL DEFAULT '',
  email         text NOT NULL DEFAULT '',
  telefon       text NOT NULL DEFAULT '',
  ort           text NOT NULL DEFAULT '',
  region        text NOT NULL DEFAULT 'kvwl',
  status        text NOT NULL DEFAULT 'kunde',
  notiz         text NOT NULL DEFAULT '',
  paddle_kunde  text UNIQUE,
  paddle_firma  text,
  angelegt      timestamptz NOT NULL DEFAULT now(),
  geaendert     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS abos (
  id              text PRIMARY KEY,
  status          text NOT NULL,
  kuendigung_zum  text,
  naechste_zahlung text,
  aktualisiert    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lizenzen (
  nr            text PRIMARY KEY,
  kunde_id      integer REFERENCES kunden(id) ON DELETE SET NULL,
  tarif         text NOT NULL,
  bis           text NOT NULL,
  ausgestellt   text NOT NULL,
  region        text NOT NULL DEFAULT 'kvwl',
  quelle        text NOT NULL DEFAULT 'manuell',
  abo           text,
  preis_monat_cent integer NOT NULL DEFAULT 0,
  gesperrt      boolean NOT NULL DEFAULT false,
  sperrgrund    text NOT NULL DEFAULT '',
  notiz         text NOT NULL DEFAULT '',
  angelegt      timestamptz NOT NULL DEFAULT now(),
  geaendert     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lizenzen_kunde ON lizenzen (kunde_id);
CREATE INDEX IF NOT EXISTS lizenzen_bis ON lizenzen (bis);

CREATE TABLE IF NOT EXISTS schluessel (
  id            serial PRIMARY KEY,
  lizenz_nr     text NOT NULL REFERENCES lizenzen(nr) ON DELETE CASCADE,
  schluessel    text NOT NULL UNIQUE,
  tarif         text NOT NULL,
  bis           text NOT NULL,
  quelle        text NOT NULL,
  transaktion   text,
  versandt_an   text,
  versandt_am   timestamptz,
  ausgestellt_am timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS schluessel_lizenz ON schluessel (lizenz_nr);

CREATE TABLE IF NOT EXISTS zahlungen (
  transaktion   text PRIMARY KEY,
  lizenz_nr     text REFERENCES lizenzen(nr) ON DELETE SET NULL,
  kunde_id      integer REFERENCES kunden(id) ON DELETE SET NULL,
  tarif         text NOT NULL,
  netto_cent    integer NOT NULL DEFAULT 0,
  steuer_cent   integer NOT NULL DEFAULT 0,
  gebuehr_cent  integer,
  waehrung      text NOT NULL DEFAULT 'EUR',
  bezahlt_am    timestamptz NOT NULL,
  zeitraum_bis  text,
  erstattet     boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS zahlungen_bezahlt ON zahlungen (bezahlt_am);

CREATE TABLE IF NOT EXISTS downloads (
  tag           text NOT NULL,
  plattform     text NOT NULL,
  art           text NOT NULL,
  land          text NOT NULL DEFAULT '',
  anzahl        integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tag, plattform, art, land)
);

CREATE TABLE IF NOT EXISTS kosten (
  id            serial PRIMARY KEY,
  bezeichnung   text NOT NULL,
  betrag_monat_cent integer NOT NULL,
  kategorie     text NOT NULL DEFAULT 'Betrieb',
  aktiv         boolean NOT NULL DEFAULT true,
  angelegt      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS protokoll (
  id            serial PRIMARY KEY,
  zeit          timestamptz NOT NULL DEFAULT now(),
  wer           text NOT NULL,
  aktion        text NOT NULL,
  ziel          text NOT NULL DEFAULT '',
  details       text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS protokoll_zeit ON protokoll (zeit DESC);

CREATE TABLE IF NOT EXISTS admin_benutzer (
  email         text PRIMARY KEY,
  passwort      text NOT NULL,
  geaendert     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_sitzungen (
  token_hash    text PRIMARY KEY,
  email         text NOT NULL,
  angelegt      timestamptz NOT NULL DEFAULT now(),
  zuletzt       timestamptz NOT NULL DEFAULT now(),
  ablauf        timestamptz NOT NULL,
  geraet        text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS admin_versuche (
  id            serial PRIMARY KEY,
  zeit          timestamptz NOT NULL DEFAULT now(),
  merkmal       text NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_versuche_merkmal ON admin_versuche (merkmal, zeit);

CREATE TABLE IF NOT EXISTS admin_reiter (
  id            serial PRIMARY KEY,
  titel         text NOT NULL,
  adresse       text NOT NULL,
  reihenfolge   integer NOT NULL DEFAULT 0
);

-- Anmeldung zur Testversion auf der Website (2026-12-01)
ALTER TABLE kunden ADD COLUMN IF NOT EXISTS test_seit timestamptz;
ALTER TABLE kunden ADD COLUMN IF NOT EXISTS test_plattform text;
ALTER TABLE kunden ADD COLUMN IF NOT EXISTS test_downloads integer NOT NULL DEFAULT 0;
ALTER TABLE kunden ADD COLUMN IF NOT EXISTS kontakt_erlaubt boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS kunden_email ON kunden (lower(email));

-- Fehlermeldungen und Wünsche aus dem Programm (Käfer unten rechts, 2026-12-02)
CREATE TABLE IF NOT EXISTS meldungen (
  id            serial PRIMARY KEY,
  angelegt      timestamptz NOT NULL DEFAULT now(),
  art           text NOT NULL,
  status        text NOT NULL DEFAULT 'neu',
  text          text NOT NULL,
  bild          text,
  hatte_bild    boolean NOT NULL DEFAULT false,
  kontakt       text NOT NULL DEFAULT '',
  lizenz_nr     text,
  praxis        text NOT NULL DEFAULT '',
  umgebung      text NOT NULL DEFAULT '{}',
  notiz         text NOT NULL DEFAULT '',
  geaendert     timestamptz NOT NULL DEFAULT now(),
  abgeschlossen timestamptz
);
CREATE INDEX IF NOT EXISTS meldungen_status ON meldungen (status, angelegt DESC);

-- Rechtstexte (AGB, Datenschutz), im Adminbereich bearbeitet (2026-12-08).
-- Jede Speicherung ist eine neue Fassung; die Website zeigt die jüngste veröffentlichte.
CREATE TABLE IF NOT EXISTS rechtstexte (
  id            serial PRIMARY KEY,
  art           text NOT NULL,
  inhalt        text NOT NULL,
  veroeffentlicht boolean NOT NULL DEFAULT false,
  von           text NOT NULL DEFAULT '',
  angelegt      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rechtstexte_art ON rechtstexte (art, id DESC);

-- Kunden deaktivieren und monatliche Gebühr je Kunde (2026-12-11).
-- Die MRR rechnet nur noch aus Kunden mit Status „kunde", aktiv und mit Gebühr.
-- Bestehende zahlende Kunden bekommen einmalig die Gebühr ihres Tarifs.
ALTER TABLE kunden ADD COLUMN IF NOT EXISTS aktiv boolean NOT NULL DEFAULT true;
ALTER TABLE kunden ADD COLUMN IF NOT EXISTS gebuehr_monat_cent integer;
UPDATE kunden k SET gebuehr_monat_cent = (
    SELECT CASE WHEN l.tarif = 'pro' THEN ${ALTE_TARIFE.pro.preisMonat * 100} ELSE ${ALTE_TARIFE.basis.preisMonat * 100} END
    FROM lizenzen l WHERE l.kunde_id = k.id AND l.preis_monat_cent > 0 ORDER BY l.bis DESC LIMIT 1)
  WHERE k.status = 'kunde' AND k.gebuehr_monat_cent IS NULL
    AND EXISTS (SELECT 1 FROM lizenzen l WHERE l.kunde_id = k.id AND l.preis_monat_cent > 0);

-- Kundenkonto für die Anmeldung im Programm (2026-12-11).
-- Ein Konto je Kunde; E-Mail und Startpasswort vergibt der Admin bei der Lizenzvergabe.
-- Passwort nur als scrypt-Hash. muss_aendern: Startpasswort, bei der ersten Anmeldung zu ändern.
-- Geräte: je angemeldetem Rechner ein Zufallswert, in der Datenbank nur sein SHA-256.
CREATE TABLE IF NOT EXISTS konten (
  id            serial PRIMARY KEY,
  kunde_id      integer NOT NULL UNIQUE REFERENCES kunden(id) ON DELETE CASCADE,
  email         text NOT NULL,
  passwort      text NOT NULL,
  muss_aendern  boolean NOT NULL DEFAULT true,
  ruecksetz_hash text,
  ruecksetz_ablauf timestamptz,
  letzte_anmeldung timestamptz,
  angelegt      timestamptz NOT NULL DEFAULT now(),
  geaendert     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS konten_email ON konten (lower(email));
-- Wiederherstellungshilfe für die Verschlüsselung im Programm: ein Zufallswert je Konto. Das Programm
-- verschlüsselt die Daten der Praxis mit einem eigenen Schlüssel, der den Rechner nie verlässt; diesen
-- Schlüssel legt es zweimal verpackt ab — mit dem Passwort und mit diesem Wert. So bleiben die Daten nach
-- „Passwort vergessen“ lesbar. Der Wert allein öffnet nichts: Die Daten liegen nur auf dem Rechner der Praxis.
ALTER TABLE konten ADD COLUMN IF NOT EXISTS datenhilfe text;
-- Ein Arzt je Login (2026-12-16): Jedes Konto gehört genau einer Ärztin oder einem Arzt mit eigener Lizenz
-- und eigener Gebühr. Name, LANR und Versorgungsauftrag (1, 0.75, 0.5) stehen hier und gehen bei jeder
-- Anmeldung ins Programm; dort sind sie nur noch zu sehen, nicht zu ändern. Eine LANR gehört höchstens einem Konto.
ALTER TABLE konten ADD COLUMN IF NOT EXISTS arzt_name text NOT NULL DEFAULT '';
ALTER TABLE konten ADD COLUMN IF NOT EXISTS arzt_lanr text NOT NULL DEFAULT '';
ALTER TABLE konten ADD COLUMN IF NOT EXISTS arzt_umfang real NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS konten_lanr ON konten (arzt_lanr) WHERE arzt_lanr <> '';

CREATE TABLE IF NOT EXISTS konto_geraete (
  token_hash    text PRIMARY KEY,
  konto_id      integer NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  geraet        text NOT NULL DEFAULT '',
  angelegt      timestamptz NOT NULL DEFAULT now(),
  zuletzt       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS konto_geraete_konto ON konto_geraete (konto_id);

-- Erklärvideo der Website (2026-12-14). Das Video liegt in der Datenbank — in Stücken zu 1 MiB,
-- damit der Dienst Range-Anfragen (iPhone, Vorspulen) stückweise beantworten kann, Ausrollen und
-- Neustarts übersteht und mit sichern.sh gesichert wird. Es gilt das jüngste mit status 'aktiv';
-- ein neues Video ersetzt das alte (das alte wird gelöscht). status 'hochladen': noch unvollständig.
CREATE TABLE IF NOT EXISTS medien (
  id            serial PRIMARY KEY,
  art           text NOT NULL,
  status        text NOT NULL DEFAULT 'hochladen',
  dateiname     text NOT NULL DEFAULT '',
  typ           text NOT NULL DEFAULT 'video/mp4',
  groesse       bigint NOT NULL DEFAULT 0,
  dauer         real,
  breite        integer,
  hoehe         integer,
  bild          bytea,
  bild_typ      text,
  von           text NOT NULL DEFAULT '',
  angelegt      timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS medien_teile (
  medium_id     integer NOT NULL REFERENCES medien(id) ON DELETE CASCADE,
  nr            integer NOT NULL,
  daten         bytea NOT NULL,
  PRIMARY KEY (medium_id, nr)
);
-- Videos sind schon gepackt: nicht noch einmal komprimieren, dann liest substring/Teilzugriff direkt.
ALTER TABLE medien_teile ALTER COLUMN daten SET STORAGE EXTERNAL;
`
