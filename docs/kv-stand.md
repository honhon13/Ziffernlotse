# Stand je KV-Bezirk (Dezember 2026)

Alle 17 KVen sind wählbar. Überall gelten die bundeseinheitlichen Regeln des EBM. Was eine KV darüber hinaus regelt, steht in `kern/ziffernvorschlag/regional.<bezirk>.ts` und gilt nur dort. Die Impfziffern sind von Hand aus den Listen der KVen übertragen, COVID-19 ist ausgenommen. Sie erscheinen in Ziffernsuche, Zifferneingabe und KI-Auftrag. Prüfregeln zu Impfungen und DMP gibt es bisher nur für Westfalen-Lippe.

| KV | Impfziffern | Beträge | Quelle, Stand | Was noch fehlt |
|---|---|---|---|---|
| Westfalen-Lippe (KVWL) | ja | ja | SNR-Verzeichnis 12.10.2026; DMP-Verträge | — (Referenz: Impf- und DMP-Regeln, Kontaktkennzeichen 91215, „B“ an 03220/03221) |
| Nordrhein (KVNO) | ja | ja | Anlage 2 Impfvereinbarung 01.07.2026; Übersicht Einzelleistungen 26.10.2026 | DMP (90324/90325, 90334/90335); Impfregeln; kein Kontaktkennzeichen gefunden |
| Niedersachsen (KVN) | ja | ja | KV-interne GOP 3/2026, 21.10.2026 | DMP (Kennzeichnung 99097/99098); Impfregeln; quartalsweise nachziehen |
| Hessen | ja | ja | Hessen-GOP 3/2026, 30.09.2026 | DMP (92131/92132, 92151/92152); Impfregeln; quartalsweise nachziehen |
| Baden-Württemberg (KVBW) | ja | ja, pauschal | Anlage 1 Schutzimpfungsvereinbarung 01.10.2026; Beträge aus KVBW-Meldung 26.06.2026 | Vergütungsanlage 6 nicht öffentlich (Beträge gegenlesen); BW-eigene öffentliche Empfehlungen (Hepatitis B, Influenza) und MenB-Indikation unlesbar |
| Bayern (KVB) | nein | — | Liste „Abrechnungsnummern Schutzimpfungen“ nur im Mitgliederbereich | Impfliste (PDF hochladen); Kontaktkennzeichen 99215 ist drin |
| Berlin | ja | nein | Impfvereinbarung AOK Nordost, Anlage 1, 01.09.2026 | Beträge: je Kassenart eigene Vereinbarung, in Punkten |
| Brandenburg (KVBB) | nein | — | Impfvereinbarung nur im Mitgliederbereich | Impfliste |
| Bremen (KVHB) | ja | ja | Rahmenvereinbarung Anlage 1, 01.09.2026; Pseudo-Nrn.-GO 01.10.2026 | Chikungunya/Dengue nicht gelistet; Pseudo-Nr. 99000 „Behandlungstage ohne Leistungen“ als Kontaktbeleg prüfen |
| Hamburg (KVH) | ja | nein | Dokumentations- und Abrechnungsnummern 01.07.2026 | Beträge (stehen in den Nachträgen je Kassenart) |
| Mecklenburg-Vorpommern (KVMV) | nein | — | Seite der KVMV nicht abrufbar | Impfliste |
| Rheinland-Pfalz (KV RLP) | nein | — | Liste „Impfleistungen, gültig 2026“ nur als Download, automatisch nicht abrufbar | Impfliste (PDF hochladen); „Spezielle Abrechnungsnummern“ |
| Saarland | nein | — | Seite der KV Saarland nicht abrufbar | Impfliste |
| Sachsen (KVS) | ja | nein | Gesamtübersicht Schutzimpfungen 20.07.2026 | Beträge; Reiseimpfungen einzelner Kassen (998…) |
| Sachsen-Anhalt (KVSA) | ja | ja | Arbeitshilfe Dokumentationsziffern 01.05.2026 | MenB-Beträge gegenlesen |
| Schleswig-Holstein (KVSH) | ja | ja | Anlage 1 Impfvereinbarung, gültig ab 01.10.2026 | — |
| Thüringen (KVT) | ja | ja (2026) | Anlage 2, 12. Nachtrag 27.04.2026 | Beträge 2027 zum 01.01.2027 nachziehen |

Für alle außer der KVWL gilt außerdem:

- Keine DMP-Ziffern und keine DMP-Regeln. Die Nummern und Verträge sind je KV verschieden.
- Keine Prüfregeln zu Impfziffern (unbekannte Ziffer, Alter, doppelt, Serie offen). Die Regeln sind in `REGIONSREGELN` der KVWL zugeordnet. Für einen weiteren Bezirk müssen sie mehreren Bezirken gehören können, und ihre Fundstellen müssen die KV nennen.
- Kein Kontaktkennzeichen wie die 91215 (außer Bayern 99215). In den öffentlichen Listen wurde keines gefunden.
- Regionale Sonderverträge (HZV, Strukturverträge) und regionale Zuschläge sind nicht im Regelwerk.
