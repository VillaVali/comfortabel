# Sprint 7A — testmatrix: gecontroleerde praktijkonboarding

**Scope:** uitsluitend de vaste fictieve dossiers `001`–`005`.  
**Uitvoering:** afgeschermde ontwikkelomgeving, zonder externe providers of actieve data.

| ID | Controle | Verwacht resultaat | Resultaat |
|---|---|---|---|
| O01 | Initialisatie | Exact vijf dossiers `001`–`005`; herhaalde seed dupliceert niet | PASS |
| O02 | Object/bewijs/blokkade | Dossiers 002 (ontbrekend), 003 (conflict) en 004 (afgewezen bron) stoppen vóór review | PASS |
| O03 | Scheiding review/vrijgave | Reviewer kan niet zelf autoriseren; tweede actor autoriseert dossier 001; readiness blijft simulatie | PASS |
| O04 | Afwijzing en bypass | Afgewezen 005 kan geen readiness krijgen; geen activatiepad beschikbaar | PASS |
| O05 | Reset | Alleen S7A-tabellen worden gereset; autorisaties verdwijnen; actieve tabellen blijven gelijk | PASS |
| O06 | Statische importgrens | Sprint 7A-service importeert geen klant-, woning-, uitnodigings-, mail- of providerpad | PASS |
| A01 | Anoniem | Dashboard direct geblokkeerd met `UNAUTHORIZED` | PASS |
| A02 | Klant/medewerker | Seed en mutaties geblokkeerd met `FORBIDDEN` | PASS |
| A03 | Manager | Alleen geredigeerde dashboardread; seed/vrijgave geblokkeerd | PASS |
| A04 | Admin | Alleen admin kan de synthetische state-machine muteren | PASS |
| V01 | Video transcriptie | Huidige videoresultaat blijft expliciet `transcription_unavailable` | PASS (geen transcriptieclaim) |

## Side-effectcontrole

Voor en na de databaseketentest zijn aantallen in `users`, `customers`, `properties`, `propertyMembers`, `invitations`, `emailLogs`, `documents`, `sourceImports`, `passportDrafts` en `evidenceRecords` vergeleken. Alle aantallen bleven gelijk.

## Finale kwaliteitscontrole

De volledige suite eindigde op **274 geslaagde tests** en **1 overgeslagen opt-in Resend-providercheck**. TypeScript en productiebuild zijn geslaagd. De productiebuild meldt alleen de bestaande chunk-size warning; er is geen productiepublicatie uitgevoerd.

## Open technische productieblokkades

1. Beleid en juridische autorisatie voor eerste echte historische dossiers, inclusief DPIA/verwerkersovereenkomst en dataminimalisatie.
2. Een aparte, expliciet goedgekeurde release-module met twee-persoons-autorisatie, die niet onderdeel is van Sprint 7A.
3. Beheerde secrets/KMS, WAF/IP-allowlist, distributed rate limiting, observability en alerting.
4. Actuele echte broncontracten en onafhankelijke bewijsvalidatie; geen Moneybird- of documentconnector is in Sprint 7A geactiveerd.
5. Een echte transcriptieprovider voor Nederlandse spraak, met AVG-, bewaartermijn-, kosten- en kwaliteitsgate.
