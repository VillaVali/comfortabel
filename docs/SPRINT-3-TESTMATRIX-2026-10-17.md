# Sprint 3 — Testmatrix synthetische video-nulmeting

**Scope:** uitsluitend `sprint3-video-verify-2026-10-17`, fake private storage in de integratietest en server-gecontroleerde fixtures. Geen echte media, klantrecords of productieservices.

| ID | Scenario | Resultaat |
|---|---|---|
| V01 | Alleen vaste serverfixture start een sessie | PASS — onbekende fixture-ID wordt server-side geweigerd |
| V02 | Finaliseren vóór complete upload | PASS — `CONFLICT`, manifest blijft hervatbaar |
| V03 | Eerste chunk en exacte retry | PASS — retry is idempotent, geen tweede objectreferentie |
| V04 | Afwijkende bytes op een chunk | PASS — vóór private opslag geweigerd |
| V05 | Ontbrekende chunks hervatten | PASS — alleen complete, gatloze manifestreeks wordt `ready_for_finalize` |
| V06 | Finale video-integriteit en verwerking | PASS — SHA-256 evidenceversie; expliciet `transcription_unavailable` |
| V07 | Tijdstip buiten bekende fixtureduur | PASS — tijdlijnvoorstel wordt geweigerd |
| V08 | Handmatig tijdlijnvoorstel en review | PASS — `not_confirmed`, menselijke review met audit, geen publicatie |
| V09 | Dashboard-redactie | PASS — storage keys en private metadata ontbreken in dashboarddata |
| V10 | Batchreset en actieve tabellen | PASS — alleen Sprint 3-conceptrecords worden verwijderd; actieve tabellen blijven gelijk |

## Aanvullende beveiligingschecks

- REST-call zonder sessie naar `POST /api/invoercentrum/video/sessions`: **401 Niet ingelogd**.
- tRPC-role boundary: **PASS** voor unauthenticated/user/employee weigering en manager toegang tot uitsluitend de vaste synthetische batch.
- Clientroute: bestaande `/admin/invoercentrum`-route en beheer-navigatie bleven regressievrij.

## Geen productclaims

Deze matrix bewijst alleen de synthetische testketen. Zij bewijst niet dat een echte video speelbaar, malwarevrij, getranscribeerd, juridisch toegestaan, bouwkundig beoordeeld of geschikt voor automatische onderhoudsbesluiten is.
