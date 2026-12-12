# VV-2026-007 — Mini Pilot 5 | CSV-validatie testrapport

**Datum:** 19 oktober 2026  
**Auditbaseline:** `e4036873bdda261508358f36e57fc3e3f33973d4`.  
**Functionele testcode:** de exact geteste Mini Pilot-regressietest is lokaal vastgelegd als `f757389c829e8ae8cb73844566f765be670a8149` op `feature/intelligent-invoercentrum-sprint-a`.  
**Scope:** uitsluitend de bestaande Sprint-6 synthetische partner-CSV → concept/review/audit-keten.  
**Classificatie:** interne technische validatie; **geen echte klantimport en geen productierelease**.

## Besluit

- **GO — synthetische CSV-validatie:** ja. De bestaande contractketen verwerkt vijf fictieve Mini Pilot-dossiers conform verwachting, met validatie, review, duplicatepreventie, replaybescherming, audit en isolatie van actieve tabellen.
- **FIX — binnen deze scope:** geen productfunctie nodig. Alleen één gerichte regressietest is toegevoegd aan de bestaande Sprint-6-partnerintegratiesuite. Tijdens testontwikkeling is de auditassertie baseline-relatief gemaakt omdat synthetische reset-audits bewust append-only worden bewaard; dit is een testisolatiecorrectie, geen importdefect.
- **NO-GO — echte Villa Vali-klanten / productie:** onverminderd van kracht. Geen gate is geopend en geen echte klant-, woning-, Moneybird-, PDOK-, e-mail-, document-, AI- of partnerverwerking is toegestaan of uitgevoerd.

## 1. Hergebruikte bestaande keten

De test gebruikt uitsluitend bestaande onderdelen:

- CSV-parser en contractvalidatie: `parsePartnerCsvToEnvelope()` in `server/invoercentrumPartner.ts`;
- synthetische partneridentiteit en scope `submit:csv` voor `S6-CSV-Delta`;
- conceptverwerking via `submitPartnerEnvelope()` en `drainPartnerIntake()`;
- geïsoleerde partnerconcepttabellen, `sourceImports`, `passportDrafts`, assertions/evidence en partneraudit;
- bestaande `resetSprint6PartnerData()` vóór en na de test;
- bestaande actieve-tabelbaseline: `users`, `customers`, `properties`, `propertyMembers`, `invitations`, `emailLogs`, `documents`.

Er is **geen tweede importsysteem**, database, klantregistratie- of paspoortmechanisme gebouwd.

## 2. Uitgevoerde tests

| Test | Uitkomst |
|---|---|
| Gerichte Mini Pilot-test: `MP5 validates five fully synthetic CSV dossiers…` | Groen, 1/1 |
| Bestaande volledige Sprint-6-partnerintegratiesuite | Groen, 15/15 |
| Volledige regressiesuite | 35 testbestanden groen, 295 tests groen; 1 bestaande opt-in Resend-credentialcheck overgeslagen |
| TypeScript | `pnpm check` groen |
| Productiebuild | `pnpm build` groen |
| Diffkwaliteit | `git diff --check` groen |

Bestaande niet-blokkerende waarschuwingen: pnpm-config-deprecatie, Vite-chunk groter dan 500 kB en verouderde `baseline-browser-mapping`-data.

## 3. Vijf volledig fictieve CSV-testdossiers

Alle labels, objectreferenties, adressen en bewijs-ID's hieronder zijn synthetisch. Er zijn geen namen, echte adressen, contactgegevens, klantreferenties of gegevens uit bedrijfsbronnen gebruikt.

| Dossier | Synthetisch brondocument | Testconditie | Verwachte uitkomst | Werkelijke uitkomst |
|---|---|---|---|---|
| 001 | `MP5-CSV-001` | Volledig CSV-record met fictief werkadres | `accepted_for_review` | `accepted_for_review`; inactief concept |
| 002 | `MP5-CSV-002` | Volledig CSV-record met tweede fictieve component | `accepted_for_review` | `accepted_for_review`; inactief concept |
| 003 | `MP5-CSV-003` | Werkadres volledig afwezig | `review_required` + `MISSING_WORK_ADDRESS` | Exact zo; geen woningkoppeling |
| 004 | Zelfde inhoud als 001, nieuwe idempotency-key | Bronduplicaat | `duplicate` + `SOURCE_DOCUMENT_DUPLICATE` | Exact zo; geen tweede conceptrecord |
| 005 | `MP5-CSV-005` met niet-numerieke betrouwbaarheidsscore | Contract-/kolommappingfout vóór verwerking | `BAD_REQUEST` | Exact zo; geen submission, concept of actieve mutatie |

### Herimport/replay

Dossiers 001–004 zijn daarna opnieuw aangeboden met **dezelfde** idempotency-key. Alle vier gaven hun bestaande receipt terug met `replayed: true`. De aantallen bleven gelijk; er zijn geen nieuwe submissions, imports of drafts ontstaan. Dossier 005 blijft terecht afwijzen tijdens parsing en creëert evenmin data.

## 4. Verwachte versus werkelijk verwerkte aantallen

| Metriek | Verwacht | Werkelijk | Resultaat |
|---|---:|---:|---|
| Aangeboden synthetische dossiers | 5 | 5 | PASS |
| Geldige submissions | 4 | 4 | PASS |
| Inactieve conceptimports | 3 | 3 | PASS |
| `passportDrafts` in synthetische conceptlaag | 3 | 3 | PASS |
| `accepted_for_review` | 2 | 2 | PASS |
| `review_required` | 1 | 1 | PASS |
| Bronduplicaten | 1 | 1 | PASS |
| Parser-afwijzingen | 1 | 1 | PASS |
| Herimportreplays | 4 | 4 | PASS |
| Nieuwe records na replay | 0 | 0 | PASS |
| Actieve klant-/woning-/accountmutaties | 0 | 0 | PASS |

## 5. Validatie, foutafhandeling, review en audit

### Volledig werkend binnen de synthetische scope

- Exacte CSV-header- en kolommappingcontrole;
- quoted CSV-velden en maximumgroottes;
- contractvalidatie inclusief betrouwbare score, allowed fields en verboden persoonsgegevensvelden;
- tenant-/partner-/channel-scopecontrole;
- idempotency-key en bronversie/content-deduplicatie;
- omzetting naar uitsluitend `sourceImports`, `passportDrafts`, assertions/evidence en reviewstatus;
- ontbrekend werkadres → `review_required` en `MISSING_WORK_ADDRESS`;
- parsefout → `BAD_REQUEST` vóór databaseverwerking;
- herimport → retained receipt met `replayed: true`;
- transactionele auditregels en FK-veilige reset met auditbehoud.

### Audituitkomst, baseline-relatief

De test telt alleen nieuwe Mini Pilot-audits ná de resetbaseline, omdat eerdere reset-events correct behouden blijven.

| Auditactie | Verwacht | Werkelijk |
|---|---:|---:|
| `partner.submission_enqueued` | 3 | 3 |
| `partner.submission_processed` | 3 | 3 |
| `partner.source_duplicate` | 1 | 1 |

## 6. Bewijs van isolatie en geen echte data

De test assert expliciet dat vóór en na verwerking de actieve tabellen exact gelijk blijven: `users`, `customers`, `properties`, `propertyMembers`, `invitations`, `emailLogs` en `documents`.

De drie aangemaakte drafts waren uitsluitend:

- `privacyStatus: inactief`;
- `customerLinkStatus: none`;
- `candidatePropertyId: null`;
- status `draft_inactive` of `review_nodig`;
- afkomstig van bron `mini_pilot_synthetic_csv`;
- na afloop verwijderd door `resetSprint6PartnerData()`.

De securitygates voor `email`, `ai`, `public_data`, `partner_intake`, `document_storage` en `customer_activation` zijn niet veranderd en blijven fail-closed. Deze directe test gebruikt alleen interne synthetische helpers; er is geen live API-route of provider aangeroepen.

## 7. Wat gedeeltelijk werkt of ontbreekt

| Onderdeel | Status | Toelichting |
|---|---|---|
| CSV-contract naar concept/review | Werkt synthetisch | Nu aangetoond met vijf fictieve dossiers en replay. |
| Excel/XLSX | Ontbreekt, bewust niet gebouwd | CSV is het besloten definitieve bronformaat. |
| Echte klantimport | Geblokkeerd | Geen release voor persoonsgegevens, klantactivatie of partnerinvoer. |
| Moneybird | Niet aanwezig als live adapter | Alleen `moneybird_simulated` testfixtures bestaan. |
| Klant→user→woningkoppeling | Gedeeltelijk | Bestaande claim/membership- en legacy-ketens zijn niet één bewezen echte-klantimportflow. |
| Historische onderhoudsimport | Ontbreekt | Modellen bestaan; externe mapping/import ontbreekt. |
| Live adresverrijking | Geblokkeerd | `public_data` blijft dicht; synthetische adressen zijn geen BAG-validatie. |

## 8. Minimale technische werkzaamheden vóór echte-klantimport

Niet uitvoeren binnen deze Mini Pilot. Voor een toekomstige, afzonderlijk geautoriseerde echte import zijn minimaal nodig:

1. Een formeel goedgekeurd gegevenscontract en CSV-mapping voor rechtmatig beschikbare Villa Vali-brongegevens;
2. één canonieke, transactionele keten voor klantidentiteit → gebruiker → woning/propertyMembers, met klantdeduplicatie en echte-DB regressietests;
3. een expliciete mapping/reviewroute voor historische onderhoudsregels;
4. geautoriseerde release van de noodzakelijke capabilities, met objectautorisatie, KMS/secret lifecycle, malware/contentcontrole, WAF/rate limiting, observability, DPA/retentie en DPIA/juridische goedkeuring;
5. een afzonderlijke gecontroleerde acceptatierun met slechts expliciet toegestane gegevens, rollbackbewijs en formele releasegoedkeuring.

## Eindconclusie

**GO voor de besloten synthetische CSV-validatie.** De bestaande infrastructuur verwerkt de vijf kunstmatige dossiers betrouwbaar en laat ze aantoonbaar binnen de private concept-/reviewlaag. **NO-GO voor echte klantimport of productie.** De Mini Pilot bewijst technische herbruikbaarheid, niet de bevoegdheid of gereedheid om echte Villa Vali-klantgegevens te verwerken.
