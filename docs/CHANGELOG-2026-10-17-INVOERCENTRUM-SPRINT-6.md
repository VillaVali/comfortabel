# Changelog — Invoercentrum Sprint 6: partnerinvoer

**Datum:** 17 oktober 2026  
**Status:** technisch gevalideerd in afgeschermde ontwikkelomgeving; niet naar productie gepubliceerd

## Opgeleverd

- Versieerbaar contract `comfortabel.partner-intake/v1` voor CSV, JSON en REST-adapter;
- drie uitsluitend synthetische partnerprofielen met gescheiden tenant, kanaal, scope, requestlimiet en rijquotum;
- strict allowlist-contract met weigering van onbekende en verboden persoons-, eigenaars-, klant-, abonnement- en actieve-woningvelden;
- tenantgescheiden conceptketen voor ontvangst, bronversie, objectreferentie, assertions, bewijsmetadata, review en receipt;
- immutable bronversie-/payloadhashvergelijking, transport-idempotentie, contentconflict naar review en veilige concurrente replay;
- menselijke review voor acceptatie, afwijzing en verzoek om aanvullend bewijs; completion claim wordt nooit automatisch verified;
- beheerderskaart in het bestaande Invoercentrum met partnerstatus, queues, review, credential-intrekking en reset;
- partnerdashboard redigeert secrets en leest assertions/exceptions uitsluitend via een Sprint 6-submissionjoin.

## Securityherstel na onafhankelijke review

- hardcoded testsecrets verwijderd; een synthetische credential krijgt alleen bij provisioning een cryptografisch runtime-secret of een expliciet per-omgeving ingelezen testsecret;
- authenticatie filtert op credential-, organisatie- én batchgelijkheid; database dwingt credential/submission → organisatie + tenant + testbatch ook via samengestelde foreign keys af;
- partneraudit-FK’s gebruiken nu `ON DELETE SET NULL`; reset bewaart een reference-loze reset-audit en verwijdert children vóór parents;
- idempotency, credentialquota, submission en verplichte audit worden in één transactie gereserveerd; een verloren unieke-race keert terug als normale receipt-replay;
- partnerrouter is vóór de globale JSON-parser geplaatst en heeft een per-IP/key-ID pre-authenticatielimiet vóór parsing en scrypt-verificatie;
- partnerroute accepteert maximaal de contractueel begrensde payloadgrootte.

## Validatie

- 14/14 gerichte Sprint 6-integratiescenario’s geslaagd;
- daadwerkelijke lokale REST-smoketest met per-run runtime-secret: `401` ongeauthenticeerd, `202` nieuwe ontvangst, `200` receipt en `200` replay;
- geauthenticeerde previewcontrole: drie zichtbare synthetische partners geïnitialiseerd, één servergedefinieerde bron als inactief reviewconcept verwerkt en menselijke review zichtbaar; de tijdelijke batch is vervolgens server-side gereset en aantoonbaar leeg;
- actieve tabellen (`users`, `customers`, `properties`, `propertyMembers`, `invitations`, `emailLogs`, `documents`) bleven ongewijzigd;
- Sprint 5 is opnieuw gemeten op 5.000 synthetische records; zie het afzonderlijke prestatierapport.

## Database

- `0026_thankful_thor.sql`: partnercontracttabellen en indices;
- `0027_mysterious_naoko.sql`: retained auditrelaties resetveilig met `ON DELETE SET NULL`;
- `0028_famous_rage.sql`: samengestelde tenant-/batchinvarianten voor credentials en submissions.

## Niet gedaan / releasegrens

- Geen echte partneraccount, echte partner-API-key, klantdossier, woningpaspoort, uitnodiging, e-mail, documentbyte of productie-import gebruikt;
- geen partnerbestanden of externe objectopslag via dit Sprint 6-contract verwerkt;
- geen productiedeployment of domeinpublicatie uitgevoerd;
- operationele productievereisten — KMS/secret lifecycle, reverse-proxy WAF/rate limiting, IP allowlist, observability/alerting, echte partner-DPA en retentiebeleid — blijven expliciete volgende gates.
