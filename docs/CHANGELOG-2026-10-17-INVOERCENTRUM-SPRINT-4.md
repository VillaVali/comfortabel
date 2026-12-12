# Invoercentrum — Sprint 4: 100 synthetische bronrecords

**Datum:** 17 oktober 2026  
**Status:** Afgeschermde ontwikkelomgeving; niet gepubliceerd naar productie  
**Scope:** 100 recordregels, hervatbare batchverwerking, uitzonderingsbak en auditbare beheersturing

## Opgeleverd

Sprint 4 breidt het bestaande Invoercentrum uit; er is geen tweede WoningPaspoort, klantdossier of importplatform gebouwd.

- Drie additieve, afgeschermde tabellen: `syntheticImportBatches`, `syntheticImportRecords` en `syntheticImportExceptions`.
- Een vaste, servergegenereerde bronset van precies 100 synthetische regels.
- Durable checkpointing (`checkpointCursor`), interrupt en hervatten vanuit het eerstvolgende niet-terminale record.
- Per bronrecord een terminale uitkomst, een server-side SHA-256 payloadhash en append-only auditregel.
- Een afgeschermde uitzonderingsbak voor bronconflicten, ontbrekende werkadressen en onvolledige brondata.
- Canonieke JSON-serialisatie in de bestaande bronprocessor om valse conflicten door sleutelvolgorde te voorkomen.
- Manager kan de synthetische batch lezen; alleen admin kan starten, hervatten, resetten en uitzonderingen afhandelen.
- Compact beheerblok in het bestaande Invoercentrum: status, checkpoint, kernmetrics, start/hervat, gecontroleerde onderbreking en uitzonderingreview.
- Mobiele/compacte weergave van de uitzonderingsbak: eerst zes regels, daarna een expliciete actie om alle 25 regels te tonen.

## Vaste verdeling van de testbatch

| Terminale uitkomst | Aantal | Betekenis |
|---|---:|---|
| Verwerkt | 65 | Inactieve conceptketen; uitvoering blijft `NOT_CONFIRMED` |
| Exact duplicaat | 10 | Geen extra downstream-records |
| Review vereist | 13 | 8 synthetische bron/adresconflicten + 5 ongeverifieerde werkadressen |
| Afgewezen | 12 | Onvolledige of ongeldige bron |
| Technische eindfout | 0 | Retrybare recordregels worden binnen de test hersteld |

De vijf retrygevallen zijn verwerkt na een gecontroleerde tweede poging. Vijf bronlineages bewaren een afzonderlijke v2; geen eerdere versie wordt overschreven.

## Datagrens en veiligheid

- Alleen de vaste sleutel `sprint4-batch-verify-2026-10-17` is toegestaan.
- Geen echte klantgegevens, echte offertes, actieve woningen, gebruikersaccounts, abonnementen, uitnodigingen, e-mails, notificaties of providercalls.
- Geen automatische publicatie. Een bronacceptatie is geen uitvoeringsbevestiging.
- Batch, recorduitkomst en uitzonderingsreview worden alleen door de server bepaald.
- Kritieke auditregistratie zit in dezelfde database-transactie als de batchwijziging. Als die audit faalt, faalt de transactie en mag het checkpoint niet vooruit.
- De reset verwijdert eerst Sprint 4-uitzonderingen, daarna batchrecords en de batch, vóór de bestaande conceptketen wordt opgeruimd. Auditregels blijven behouden.

## Database

Nieuwe niet-destructieve migratie: `drizzle/migrations/0024_short_captain_midlands.sql`.

De migratie maakt uitsluitend nieuwe afgeschermde tabellen en foreign keys aan. Er zijn geen drops, geen wijzigingen aan actieve tabellen en geen productiedata-migraties.

## Visuele beheerderstest

Een geauthenticeerde beheerderstest op de actuele preview heeft de zichtbare batchactie uitgevoerd. De interface toonde de verwachte eindmetrics: **65 verwerkt**, **10 duplicaten**, **13 review**, **12 afgewezen** en **0 technische fouten**, met checkpoint **100/100**. De uitzonderingsbak was zichtbaar en de testbatch is daarna via de zichtbare resetactie teruggebracht naar nul records. Er zijn geen actieve WoningPaspoorten of klantdossiers gewijzigd.

## Nog niet inbegrepen

- Productiepublicatie of koppeling met echte bronnen/providers.
- Een echte 5.000-recordrun; de batchmetadata is hiervoor opgezet, maar zo’n loadtest vereist een afzonderlijke vrijgave.
- Automatische publicatie naar een actief WoningPaspoort.
