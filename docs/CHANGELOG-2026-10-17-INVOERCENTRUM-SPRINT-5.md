# Changelog — Intelligent Invoercentrum Sprint 5

**Datum:** 17 oktober 2026  
**Scope:** afgeschermde schaal- en herstelvalidatie met 5.000 servergegenereerde bronnen  
**Status:** technisch PASS in de ontwikkelomgeving; niet gepubliceerd naar productie

## Opgeleverd

Sprint 5 voegt een duurzame, databasegestuurde queue toe naast de bestaande conceptlaag van het Invoercentrum. De queue staat volledig los van actieve WoningPaspoorten, gebruikers, klanten, documenten, e-mail en abonnementen.

- `syntheticQueueJobs`: immutable jobmanifest, tenant-scope, checkpoint, runtimemetrics en herstelstatus.
- `syntheticQueueItems`: één queue-envelope per bron met bronversie, payloadhash, idempotencykey, lease, retry en terminale status.
- `syntheticQueueAttempts`: append-only claim-, retry-, terminale en leaseherstel-events.
- `syntheticQueueDeadLetters`: permanente synthetische fouten na maximaal drie pogingen; nooit automatisch naar actieve data.
- Lease- en due-indexen voor hervatten, checkpointing, dead-letterreview en cursorweergave.
- Adminrouter en compacte mobiele beheerkaart voor status, start/hervat/reset, retries, DLQ en transparante ontwikkelkostenindicatie.

## Schaaltest: feitelijke uitkomst

De server genereerde exact **5.000** deterministische, uitsluitend synthetische bronenveloppen. De verdeling was:

| Uitkomst | Aantal |
|---|---:|
| Verwerkt in queue | 3.600 |
| Duplicaat | 500 |
| Review vereist | 500 |
| Afgewezen | 300 |
| Dead letter | 100 |
| Technische eindfouten | 100 |
| Totaal terminal | 5.000 |

De test verifieerde onderbreking en hervatten vanaf database-checkpoints, een verlopen lease, retry/backoff, idempotente herstart en FK-veilige reset. De 100 permanente foutfixtures kwamen na maximaal drie pogingen terecht in de dead-letter-bak. De queue-run zelf duurde in de gedeelde ontwikkelomgeving circa 9,5 seconden; dit is **geen productiecapaciteits- of SLA-claim**.

## Belangrijke technische keuze

Sprint 4 blijft de volledige bron-naar-conceptketen testen. Sprint 5 test op 5.000 records de duurzame intakequeue zelf. Daarom schrijft Sprint 5 geen 3.600 duplicaten van dezelfde downstream-demo-objecten naar de gedeelde ontwikkelomgeving; de queue verwerkt wél alle 5.000 echte queue-enveloppen, claims, retries, auditregels, dead letters en resets. Dit voorkomt een misleidende test waarbij netwerk-roundtrips zwaarder wegen dan de queuearchitectuur.

## Beveiliging en datagrenzen

- Alleen de server kan het vaste synthetische manifest genereren.
- Het batch- en tenantlabel zijn hardcoded voor deze verificatie; willekeurige batchsleutels worden geweigerd.
- Anoniem, klant en medewerker krijgen geen toegang. Manager mag alleen de status lezen. Alleen admin mag starten, hervatten of resetten.
- Iedere terminale uitkomst, retry, leaseherstel, start, hervat en reset krijgt een append-only auditregel met allowlisted metadata.
- Er zijn geen echte Moneybird-calls, klantrecords, adressen, foto’s, PDF’s, video’s, e-mails, uitnodigingen of productiewijzigingen gebruikt.
- Negatieve controles bevestigen dat actieve tabellen ongewijzigd blijven.

## Kostenrapportage

De UI rapporteert een expliciet gelabelde **ontwikkelomgeving-indicatie** op basis van een transparante runtime-aanname van €0,30 per runtime-uur. Gemeten externe providerkosten zijn €0,00, omdat geen externe provider is aangeroepen. Dit is geen commerciële prijs of productieprognose.

## Validatie

- Gerichte Sprint 5-matrix: **11/11** tests geslaagd.
- Volledige suite: **254** tests geslaagd, **1** bestaande opt-in Resend-providercheck overgeslagen.
- TypeScript: geslaagd.
- Productiebuild: geslaagd.
- Bekende bestaande waarschuwing: een frontend-chunk boven 500 kB na minificatie.

## Bewust buiten scope

Geen productie-queue, geen echte data-import, geen automatische publicatie naar actieve WoningPaspoorten, geen extern workercluster, geen autoscaling en geen SLA. Een eventuele volgende schaalgate vereist een expliciete productiearchitectuurreview, observability, back-up/retentieontwerp, DPIA en een afzonderlijke vrijgave.
