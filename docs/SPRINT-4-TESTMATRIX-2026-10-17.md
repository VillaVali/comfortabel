# Sprint 4 — Testmatrix: 100 synthetische bronnen

**Batch:** `sprint4-batch-verify-2026-10-17`  
**Datagrens:** uitsluitend servergegenereerde fictieve records. Geen klant-, adres- of providerdata.

| ID | Scenario | Verwachte uitkomst | Uitgevoerd |
|---|---|---|---|
| B01 | Deterministisch manifest | Precies 100 ordinals, vaste verdeling, geen PII-/activatievelden | PASS |
| B02 | Start + onderbreking | Stop na 50 terminale regels; checkpoint = 50 | PASS |
| B03 | Geen half record bij interrupt | 50 verwerkt, 50 pending, geen technische eindfout | PASS |
| B04 | Hervatten | Alleen resterende 50 regels worden verwerkt | PASS |
| B05 | Eindmetrics | 65 verwerkt, 10 duplicaten, 13 review, 12 afgewezen, 0 technische eindfout | PASS |
| B06 | Duplicaat + versiehistorie | 10 exacte replays zonder children; 5 v2-versies behouden | PASS |
| B07 | Conflicten en incomplete bron | 8 conflicts, 5 ontbrekende adressen, 12 ongeldige bronnen in uitzonderingsbak | PASS |
| B08 | Geen onjuiste koppeling | Reviewrecords krijgen geen actief paspoortconcept of klantkoppeling | PASS |
| B09 | Menselijke uitzonderingsreview | Oplossen/afwijzen is auditbaar, zonder publicatie | PASS |
| B10 | Herhaalbare batchrun | Completed batch maakt geen aanvullende ketenrecords | PASS |
| B11 | Audittrail | 100 terminale records + lifecycle-events zijn append-only vastgelegd | PASS |
| B12 | Resetvolgorde | Exceptions → records → batch → bestaande conceptketen; actieve tabellen onveranderd | PASS |
| B13 | Niet ingelogd | Weigering vóór databaselezen | PASS |
| B14 | Klant/medewerker | Geen toegang tot Sprint 4 lezen of schrijven | PASS |
| B15 | Manager / admin | Manager leest; alleen admin start, hervat, reset en reviewt | PASS |
| B16 | Canonieke payloadhash | Sleutelvolgorde leidt niet tot vals conflict | PASS via bronhash-implementatie en regressiecompile |

## Actieve data — negatieve controle

Voor en na de batch zijn de aantallen in `users`, `customers`, `properties`, `propertyMembers`, `invitations`, `emailLogs` en `documents` identiek gecontroleerd. Geen actieve WoningPaspoorten, abonnementen, uitnodigingen, e-mails of provideracties zijn aangemaakt.

## Volgende aparte gate

Een 5.000-record-loadtest blijft buiten Sprint 4. Die test moet cursorpaginatie, database-indexen, workerconcurrency en foutinjectie onder verwachte productielast afzonderlijk bewijzen; hij mag niet op deze PoC-batch worden gesimuleerd of als productieclaim worden gebruikt.
