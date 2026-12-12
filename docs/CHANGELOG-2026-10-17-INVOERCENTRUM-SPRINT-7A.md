# Changelog — Intelligent Invoercentrum Sprint 7A

**Datum:** 17 oktober 2026  
**Status:** uitgevoerd in afgeschermde ontwikkelomgeving; geen productiepublicatie  
**Doel:** gecontroleerde technische voorbereiding van vijf historische onboardingdossiers, uitsluitend als fictieve stagingtest.

## Opgeleverd

Sprint 7A voegt exact vijf servergedefinieerde, pseudonieme dossiers toe: `001` t/m `005`. De dossiers bestaan uitsluitend in de nieuwe tabellen `syntheticOnboardingCases` en `syntheticOnboardingAuthorizations`, onder de vaste testbatch `sprint7a-historical-onboarding-verify-2026-10-17`.

De laag heeft geen relatie met `users`, `customers`, `properties`, `propertyMembers`, `invitations`, `documents`, e-mailtabellen, actieve WoningPaspoorten of externe providers. Er worden geen adressen, namen, e-mailadressen, telefoonnummer, Moneybird-identificaties, ruwe payloads, uploads of secrets opgeslagen.

Iedere dossierstatus bestaat uit afzonderlijke velden voor bron, objectcontrole, bewijscompleetheid, inactief concept, conceptreview, vrijgave-autorisatie en release-readiness. Een concept kan alleen worden gereviewd wanneer bron/object/bewijs volledig zijn. Een autorisatie kan alleen na goedgekeurde review door een andere technische adminactor. Een readinesscheck blijft een simulatie: zij maakt geen account, klant, woning, uitnodiging, e-mail of publicatie aan.

## Harde grenzen

- Alleen de vaste serverfixtures `001`–`005` worden geaccepteerd.
- Manager kan uitsluitend het geredigeerde dashboard lezen; alleen admin kan initialiseren, reviewen, autoriseren, readiness simuleren of resetten.
- Vrije reviewnotities en vrijgavetekst zijn verwijderd; uitsluitend vaste synthetische redenen worden bewaard.
- De vrijgaveactie retourneert `ready_for_separate_release`, nooit `published` of een actieve activatie.
- De reset raakt uitsluitend Sprint 7A-stagingrecords; de reset-audit wordt append-only in de bestaande auditlog bewaard.

## Database

Nieuwe, additieve migratie: `drizzle/migrations/0029_warm_loners.sql`.

| Tabel | Functie |
|---|---|
| `syntheticOnboardingCases` | Pseudonieme vijf-dossier-state-machine met hashes en releaseblokkades |
| `syntheticOnboardingAuthorizations` | Afzonderlijke, unieke technische autorisatie per dossier |

## Transcriptiestatus video-nulmeting

De video-nulmeting verwerkt nog geen Nederlandse spraak. De enige huidige, expliciete uitkomst is `transcription_unavailable`; er is geen transcriptieprovider of AI-spraakverwerking gekoppeld. Handmatige, tijdgebonden review blijft de enige vervolgroute.

## Niet gedaan

Geen echte Moneybird-dossiers, klantinformatie, providerverbinding, uitnodiging, accountactivatie, productieimport, live publicatie of WoningPaspoort-mutatie is uitgevoerd.

## Aantoonbare validatie

- Geauthenticeerde beheerdercontrole in de afgeschermde preview: de kaart toont vijf dossiers, waarvan 001 en 005 op een reviewblokkade staan, 002 op ontbrekend object/bewijs, 003 op objectconflict en 004 op afgewezen bron. De kaart toont bovendien expliciet `Publicatie: uit`.
- Gerichte keten- en rolgrensvalidatie: 10 tests geslaagd.
- Volledige regressiesuite: 274 tests geslaagd; 1 bestaande opt-in Resend-providercheck is bewust overgeslagen.
- TypeScript-check en productiebuild zijn geslaagd. Alleen de bestaande Vite chunk-size warning en de ontwikkelwaarschuwing van `baseline-browser-mapping` bleven aanwezig.
