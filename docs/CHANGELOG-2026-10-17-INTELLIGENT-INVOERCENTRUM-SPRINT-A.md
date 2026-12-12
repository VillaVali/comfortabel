# Changelog — Intelligent Invoercentrum Sprint A

**Datum:** 17 oktober 2026  
**Branch:** `feature/intelligent-invoercentrum-sprint-a`  
**Scope:** bestaande MijnComfortabel-applicatie; geïsoleerde ontwikkelomgeving; uitsluitend synthetische preview-data.

## Gebouwd

### Afgeschermde conceptlaag

Nieuwe tabellen die technisch losstaan van actieve klantdata:

- `passportDrafts`
- `evidenceRecords`
- `observationProposals`

De conceptlaag heeft standaard:

- `privacyStatus = inactief`;
- `customerLinkStatus = none`;
- geen actieve `properties`, `customers`, `users` of `propertyMembers`;
- geen abonnement, uitnodiging, klantmail of publicatie;
- append-only audit bij preview en review; bij kritieke auditfout wordt de mutatie afgebroken.

### Uniforme contractlaag

Toegevoegd in `shared/invoercentrum.ts`:

- evidence- en draft-statussen;
- Moneybird-idempotentiesleutel `(sourceAccount, offerId, sourceVersion)`;
- volledige adresnormalisatie met postcode, huisnummer, toevoeging en huisletter;
- validatie van fictieve geaccepteerde offerte;
- CSV-parser en per-regel partnerresultaat;
- MIME- en bestandsgroottecontrole voor foto/documentmetadata.

### Admininterface

Nieuwe adminroute en menu-item:

- `/admin/invoercentrum`

De interface bevat:

- fictieve Moneybird-offerte-preview;
- objectmatch-status en technische conceptobservaties;
- bewijsstatus, verificatiestatus en workstatus apart zichtbaar;
- partner-CSV-preview met `accepted_for_review`, `duplicate`, `conflict` en `rejected`;
- foto/document-evidence-draft op metadata/quarantaineniveau;
- menselijke reviewknoppen: accepteren, meer bewijs vragen en afwijzen;
- expliciete indicator dat het actieve WoningPaspoort niet wordt gewijzigd.

## Niet gebouwd / bewust geblokkeerd

- geen echte Moneybird-connector of productie-read;
- geen productie-import;
- geen klantactivatie, uitnodiging, e-mail, abonnement of publieke publicatie;
- geen echte klantdossiers, beelden, audio of persoonsgegevens verwerkt;
- geen video-upload in Sprint A;
- geen `multer.memoryStorage()`-video-workaround;
- geen transcriptieclaim zonder werkende tijdcodepipeline;
- geen automatische publicatie naar `properties` of `propertyDataPoints`.

## Acceptatievalidatie Sprint A

| Testgebied | Resultaat |
|---|---|
| Geaccepteerde fictieve offerte kan als intern concept worden voorgesteld | PASS via contracttest en serverroute |
| Niet-geaccepteerde offerte wordt geweigerd | PASS |
| Scope blijft `accepted`, nooit automatisch `completed_verified` | PASS |
| Ontbrekend werkadres blijft ongekoppeld concept | PASS in adrescontract; serverroute houdt match `unmatched` |
| Idempotentiesleutel voorkomt dubbele Moneybird-bron | PASS in serverroute |
| Volledig adres bevat toevoeging/huisletter in matchkey | PASS in contracttest |
| Partner duplicate/malformed/conflict per rij | PASS via 7 nieuwe tests |
| Ongeldige foto/document-MIME of >20 MB | PASS via servervalidatie en contracttest |
| Geen side-effects bij preview/review | PASS: concepttabellen en expliciete response; geen actieve tabellenmutatie |
| Review is menselijk en blijft concept | PASS; geen publicatieprocedure aanwezig |
| Video 3–5 min, resumable, transcriptie met tijdcodes | NIET IN SPRINT A; Sprint B |

## Tests

- volledige suite: **194 geslaagd**;
- opt-in providercheck: **1 overgeslagen** (`resend.credentials.test.ts`);
- typecheck: **geslaagd**;
- productiebuild: **geslaagd**;
- bestaande chunk-size en pnpm-configuratie-waarschuwingen blijven aanwezig.

## Volgende technische stap

Sprint B ontwerpen en eerst de private resumable/chunked video-opslag, jobstatus en synthetische MP4-test vastleggen. Geen echte video, audio, klantdata of productie-import activeren zonder afzonderlijke vrijgave van doel, privacy, opslag, retentie en verwerking.
