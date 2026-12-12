# VV-2026-007 — Mini Pilot 5 Import Readiness

**Datum:** 19 oktober 2026
**Project:** MijnComfortabel / Comfortabel 1.0
**Scope:** uitsluitend synthetische CSV-importreadiness; geen echte klantimport of publicatie
**Branch:** `feature/intelligent-invoercentrum-sprint-a`
**Referentiecommit:** `f757389c829e8ae8cb73844566f765be670a8149` — aanwezig als ancestor
**Geteste en lokaal vastgelegde codecommit:** `66ec9de21cf48d314bdddcee203dabb5dbba1998`

## Besluit in één oogopslag

| Onderdeel | Uitkomst |
|---|---|
| Synthetische CSV → concept/review | **GO** — aantoonbaar getest |
| Shadow-plan klant → gebruiker → woning → membership | **GO, uitsluitend synthetisch** — alleen aliassen, geen actieve IDs |
| Offerte/factuur/uitvoering semantiek | **GO, uitsluitend staging** |
| Bestaande actieve basis | **ONVERANDERD** — 11 actieve gebruikers, 11 actieve klanten, 11 actieve woningen |
| Eerste echte historische klant | **FIX / NO-GO** — expliciete promotieketen en afzonderlijke vrijgaven ontbreken |
| Productie/deployment/providerkoppelingen | **NO-GO** |

Er zijn geen echte persoonsgegevens, klantdossiers, adressen, Moneybird-data, PDOK-data, e-mails, documentbytes of externe providers gebruikt. Er is niet gedeployed, niets naar GitHub gepusht en geen capability-gate geopend.

## 1. Hergebruikte bestaande functionaliteit

De implementatie bouwt voort op bestaande infrastructuur en introduceert geen tweede import- of klantensysteem:

- CSV-contract en parser: `parsePartnerCsvToEnvelope()`.
- Contractvalidatie, bronversie, SHA-256-gebaseerde idempotentie, tenantgrenzen, queue, review en append-only partneraudit: `submitPartnerEnvelope()` en `drainPartnerIntake()`.
- Bestaande inactieve conceptlaag: `sourceImports`, `passportDrafts`, `evidenceRecords`, `observationProposals`.
- Bestaande FK-veilige synthetische reset: `resetSprint6PartnerData()`.
- Bestaande autoriteitsrichting voor een toekomstige actieve koppeling: `propertyMembers`; de legacy `customers.userId`/`properties.customerId`-route blijft uitsluitend compatibiliteitslogica.

De bestaande active customer-, user-, property- en membershiptabellen zijn door deze sprint niet gelezen voor identificatie en niet gemuteerd.

## 2. Aangebrachte, minimale wijzigingen

1. **Staging-only shadow-importplannen.** Tabel `syntheticImportPlans` bevat per vast fictief dossier uitsluitend:
   - een synthetische case-key;
   - niet-herleidbare aliassen voor toekomstige klant-, gebruiker-, woning- en membershiprollen;
   - planhash, bron-/werkstatus, betrouwbaarheid, reviewdispositie en `activeWriteAttempts`.

   De tabel heeft alleen foreign keys naar de al inactieve `passportDrafts` en `sourceImports` — **geen** foreign key, lookup of write naar `users`, `customers`, `properties` of `propertyMembers`.

2. **Semantisch onderscheid historische bronnen.** Het partnercontract en de stagingtabellen kennen nu afzonderlijk `invoice` naast `offer`, `acceptance`, `completion_report` en `inspection_report`. Een factuur krijgt status `invoiced`; dit is nadrukkelijk geen uitvoeringsbewijs. Alleen `completion`-bewijs plus menselijke review kan een `completed_claimed` naar `completed_verified` brengen.

3. **Atomiciteitsbewijs.** De nieuwe service `recordSyntheticImportPlan()` draait transactioneel. Een test-only foutinjectie direct na een staging-write bewijst dat geen gedeeltelijk importplan overblijft. Buiten de testomgeving wordt die injectie fail-closed geweigerd.

4. **Hardere isolatiecontrole.** De integratietest vergelijkt vóór/na zowel tellingen als een privacyzuinige technische metadata-snapshot van actieve gebruikers, klanten, woningen, memberships, uitnodigingen, e-maillogs, documenten, inspecties, onderhoudspunten, onderhoudsplanning en serviceverzoeken.

## 3. Vijf volledig fictieve dossiers: resultaat

| Dossier | Synthetische bron | Verwerking | Shadow-plan | Werkstatus | Actieve mutatie |
|---|---|---|---|---|---|
| 001 | Offerte | `accepted_for_review` | `ready_for_human_review` | `offered` | Nee (`0`) |
| 002 | Factuur | `accepted_for_review` | `ready_for_human_review` | `invoiced` | Nee (`0`) |
| 003 | Uitvoeringsrapport met ontbrekend werkadres | `review_required` | `review_required` | `completed_claimed` | Nee (`0`) |
| 004 | Exacte heraanbieding van dossier 001 | `duplicate` | `duplicate` | `unknown` | Nee (`0`) |
| 005 | Ongeldige betrouwbaarheidsscore | CSV-parser `BAD_REQUEST` vóór staging | `rejected` | `unknown` | Nee (`0`) |

**Aantallen tijdens de run:** 4 ontvangen submissions, 3 bronimports, 3 inactieve/review-concepten en 5 shadow-plannen. Na de gerichte reset waren alle synthetische plannen en conceptrecords weer verwijderd (`0` resterende importplannen); append-only auditbewijs bleef behouden.

Herhaalde planregistratie van dossier 001 gaf een replay van hetzelfde plan. Er ontstond geen tweede concept, bronrecord of plan. De gecontroleerde transactiefout vóór de normale registratie van dossier 005 liet eveneens geen gedeeltelijk plan achter.

## 4. Klant-, woning- en onderhoudskoppeling: wat is bewezen

### Bewezen

- Een toekomstig effect kan per dossier deterministisch en reviewbaar worden beschreven zonder een actief account of woning te benaderen.
- De bestaande inactieve conceptketen bewaart bronlijn, bronversie, bronhash, objectreferentie, werkregel, betrouwbaarheid en bewijsmetadata.
- Offerte, factuur en een gemelde uitvoering blijven gescheiden. Een factuur promoveert nooit automatisch naar uitgevoerd; een uitvoeringsclaim blijft `completed_claimed` totdat bewijs en menselijke review aanwezig zijn.
- Duplicaatbron, ontbrekend werkadres, ongeldige invoer, heraanbieding en testfout zijn controleerbaar en auditeerbaar.

### Bewust niet bewezen / niet gebouwd

Een echte koppeling `CSV → klantidentiteit → customer → gebruiker → woning → propertyMembers` is **niet** uitgevoerd. Dat zou actieve identity-, ownership- en toegangsrecords aanmaken of wijzigen en valt buiten deze vrijgave. De test gebruikt daarom alleen synthetische aliassen; die zijn geen actieve IDs, persoonsgegevens of klantrechten.

Ook is er geen projectie gemaakt van `partnerAssertions` naar actieve `maintenanceIssues`, inspecties, documenten of serviceverzoeken. Dit voorkomt dat een historische bronregel zonder formele objectverificatie, ownershipcontrole en menselijke vrijgave als feit in een actief woningdossier terechtkomt.

## 5. Beveiligings- en isolatiebewijs

- Alle releasegates blijven standaard gesloten: `customer_activation`, `email`, `public_data`, `document_storage`, `ai` en `partner_intake`.
- `activeWriteAttempts` is voor alle vijf plannen `0`.
- De run bevestigde technisch ongewijzigde actieve basis: **11 gebruikers, 11 klanten en 11 woningen**; de uitgebreide metadata-snapshot bleef vóór/na identiek.
- De reset verwijdert alleen de synthetische Sprint-6/MP5-data; audit-events blijven append-only.
- Er zijn geen active table writes, accountactivaties, uitnodigingen, e-mailzendingen, documentopslag, AI-verwerking, publieke broncalls, partner-HTTP-calls of productiehandelingen uitgevoerd.

## 6. Uitgevoerde validatie

| Controle | Resultaat |
|---|---|
| Gerichte partner- en importreadiness-integratie | **16/16 geslaagd** |
| TypeScript: `pnpm check` | **Geslaagd** |
| Volledige regressie: `pnpm test` | **35 bestanden / 296 tests geslaagd; 2 expliciete opt-in checks overgeslagen** |
| Productiebuild: `pnpm build` | **Geslaagd** |
| Drizzle schema-sync | **Geen openstaande schemawijziging** |
| Migrations 0032–0034 | Alleen nieuwe stagingtabel en enum-uitbreidingen; geen `DROP`, `DELETE`, `TRUNCATE`, `INSERT` of `UPDATE` |

Niet-blokkerende bestaande waarschuwingen: pnpm-config-deprecatie, Vite-chunk groter dan 500 KB en verouderde `baseline-browser-mapping`-data.

## 7. Blokkades vóór de eerste echte klant

1. **Kritiek — actieve promotieketen ontbreekt.** Er is geen transactionele, canonieke en door de releasegate beschermde resolver voor klantidentiteit → bestaande/nieuwe `user` → `customer` → woning → `propertyMembers`.
2. **Kritiek — ownership-/privacyherstel vereist.** De gesignaleerde `properties.myProperties`-route moet eerst pending-members correct projecteren; een `pending_applicant` mag geen volledige woninggegevens kunnen zien.
3. **Kritiek — één autoriteitsmodel vastleggen.** `propertyMembers` is de beoogde ownershiplaag. De legacy customer-relatie vereist een expliciete overgangs-, deduplicatie- en conflictpolicy vóór enige actieve import.
4. **Kritiek — gated onderhoudsprojectie ontbreekt.** Een bronassertion mag pas na objectverificatie, bevoegdheidscontrole, lineage/idempotency, menselijke review en afzonderlijke vrijgave naar `maintenanceIssues`/inspectie/document worden geprojecteerd.
5. **Kritiek — releasevoorwaarden blijven actief.** Managed KMS/secret lifecycle, WAF/distributed rate limiting, observability/alerting, malware/contentvalidatie, geautoriseerde object-download, lifecycle/back-up-verwijderbewijs, DPIA/juridische goedkeuringen, provider-DPA/regio/subprocessor/retentie-attestaties en formele releaseacceptatie zijn nog niet bewezen.
6. **Operationeel — echte CSV-contractgovernance ontbreekt.** Het definitieve kolomcontract, dataminimalisatie, rechtmatige grondslag, bewaartermijnen, fout-/conflictafhandeling, menselijke revieweigenaars en rollback/runbook moeten vóór gebruik met echte brongegevens formeel zijn goedgekeurd.

## 8. Vereiste afzonderlijke vrijgaven

Voor één echte klant zijn ten minste nodig:

1. expliciete Human CEO/CISO/CLO-goedkeuring voor de specifieke pilot en de actieve promotiecode;
2. herstel en onafhankelijke test van de pending-membership gegevensprojectie;
3. goedgekeurde canonieke identity-/deduplicatie- en conflictpolicy;
4. afzonderlijke gated release voor `customer_activation` en, alleen indien daadwerkelijk ingezet, `partner_intake`, e-mail, documentopslag en publieke brondata;
5. formele privacy/DPIA-, provider- en operationele attestaties;
6. een niet-destructieve preflight/dry-run op een geautoriseerde, gepseudonimiseerde bronextractie, gevolgd door een menselijke go/no-go per klant.

## 9. Advies

**Advies: FIX / NO-GO voor een eerste echte klantimport.**

De veilige synthetische importketen is aantoonbaar gereed als preflight- en reviewfundament. De stap naar echte klant-, woning- en onderhoudskoppeling vereist echter nog de zes hierboven genoemde technische en governancevoorwaarden. Geen gate openen, geen account koppelen en geen import uitvoeren voordat die punten afzonderlijk zijn gerealiseerd, getest en expliciet vrijgegeven.

**Welke beslissing kan Mati nu nemen?** Geen klantinhoudelijke beslissing. Mati blijft geblokkeerd; hooguit kan een interne toekomstige orchestrationlaag constateren: *“bron is synthetisch verwerkt, maar actieve promotie vereist menselijke review en expliciete vrijgave.”*
