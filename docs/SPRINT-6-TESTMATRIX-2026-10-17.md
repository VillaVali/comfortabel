# Sprint 6 — testmatrix partnerinvoer

**Datum:** 17 oktober 2026  
**Omgeving:** afgeschermde ontwikkelomgeving  
**Testdata:** uitsluitend drie servergedefinieerde synthetische partnerprofielen en synthetische bron-/bewijsmetadata  
**Resultaat:** 14/14 gerichte integratietests geslaagd; geen actieve klant-, woning- of productiedata gebruikt.

| ID | Scenario | Verificatie | Resultaat |
|---|---|---|---|
| P01 | Partnercredentials | Drie technische, tenantgescheiden partners zonder gebruiker, membership of secret in dashboardoutput; runtime-secret nooit in source | PASS |
| P02 | JSON-kanaal | Geldig contract maakt alleen een inactief concept en conceptafgeleiden | PASS |
| P03 | Tenantbreuk | Mismatch tussen payload en credential geeft `403`; alleen geredigeerde security-audit | PASS |
| P04 | Transport-idempotentie | Zelfde `Idempotency-Key` + inhoud hergebruikt receipt; nieuwe bronversie maakt nieuwe lineage | PASS |
| P05 | Bronconflict | Zelfde brondocumentversie met andere canonieke hash wordt `review_required`, geen overschrijving | PASS |
| P06 | CSV-adapter | Exacte CSV v1-header normaliseert naar dezelfde contracthandler | PASS |
| P07 | Scope-kontrole | CSV-only credential kan geen JSON-kanaal gebruiken | PASS |
| P08 | Werkadres ontbreekt | `MISSING_WORK_ADDRESS`, review-required en geen propertylink | PASS |
| P09 | Completion claim | Blijft `completed_claimed`; pas na completion-bewijs en menselijke review `completed_verified` | PASS |
| P10 | Quota | 4 synthetische API-requests binnen de testlimiet; 5e request is `429` met redacted quota-audit | PASS |
| P11 | Credential-intrekking | Ingetrokken API-key wordt direct `401` | PASS |
| P12 | Verboden velden | Onbekend/verboden veld geeft `400`; actieve-datatellingen blijven gelijk | PASS |
| P13 | Concurrente idempotentie | Twee gelijke gelijktijdige requests krijgen één durable receipt en maken geen dubbel concept | PASS |
| P14 | Reset | Sprint 6-data wordt FK-veilig verwijderd; retained reset-audit blijft referentie-loos, actieve-datatellingen blijven gelijk | PASS |

## HTTP-smoketest

De werkelijke lokale REST-adapter is getest met een per-run cryptografisch runtime-secret en een servergegenereerde synthetische payload:

| Controle | Uitkomst |
|---|---:|
| Request zonder credential | `401` |
| Geldige synthetische API-aanlevering | `202` |
| Receipt lezen met hetzelfde tenant-principal | `200` |
| Exacte transportreplay | `200`, `replayed: true` |
| `activePropertyChanged` | `false` |
| Cleanup na smoketest | uitgevoerd |

## Negatieve side-effectcontrole

Voor en na de matrix zijn de aantallen in de actieve tabellen gecontroleerd. De volgende tabellen bleven onveranderd: `users`, `customers`, `properties`, `propertyMembers`, `invitations`, `emailLogs` en `documents`.

## Beperking

Dit bewijst de technische synthetische contractketen; het is geen productiecertificering voor echte partners. Er zijn geen echte partneraccounts, API-keys, bestanden, klantdossiers of productiedomeinen gebruikt.
