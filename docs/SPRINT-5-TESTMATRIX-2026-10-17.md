# Sprint 5 — testmatrix: duurzame 5.000-record queue

**Omgeving:** afgeschermde ontwikkelomgeving  
**Dataset:** uitsluitend servergegenereerde synthetische fixtures  
**Uitkomst:** PASS — 11 gerichte tests geslaagd

| ID | Controle | Resultaat |
|---|---|---|
| Q01 | Vast servermanifest bevat precies 5.000 synthetische records en geen persoonsgegevens, accounts of abonnementen | PASS |
| Q02 | Vijf gelijktijdige enqueue-aanvragen leveren exact één immutable queuejob en 5.000 queue-items op | PASS |
| Q03 | Verlopen lease wordt hersteld; run is onderbreekbaar en hervatbaar zonder actieve side-effects | PASS |
| Q04 | 5.000 queue-items eindigen met 3.600 verwerkt, 500 duplicaat, 500 review, 300 afgewezen en 100 DLQ | PASS |
| Q05 | Geen resterende leases; iedere terminale queue-uitkomst heeft een auditregel; Sprint 5 herschrijft geen Sprint 4-conceptdemo | PASS |
| Q06 | Herhaalde drain op afgeronde job is idempotent en wijzigt metrics niet | PASS |
| Q07 | Reset verwijdert uitsluitend de Sprint 5-job, items, pogingen en DLQ in FK-veilige volgorde; actieve tabellen blijven gelijk | PASS |
| Q08 | Anonieme caller krijgt geen Sprint 5-statusinformatie | PASS |
| Q09 | Klantaccount kan geen Sprint 5-run starten | PASS |
| Q10 | Manager kan alleen de afgeschermde synthetische status lezen, niet starten of resetten | PASS |
| Q11 | Admin-only proceduregrens op start/hervat/reset én bestaande algemene synthetische reset | PASS |

## Functionele metingen

| Metric | Resultaat |
|---|---:|
| Queue-items aangeboden | 5.000 |
| Terminale queue-items | 5.000 |
| Dead-letter-records | 100 |
| Maximumpogingen per permanente fout | 3 |
| Configuratiebounded workers | 4 |
| Gemeten externe providerkosten | €0,00 |
| Gemeten actieve-klantside-effects | 0 |
| Indicatieve duur queue-drain (gedeelde devomgeving) | circa 9,5 seconden |

## Interpretatie

Deze matrix valideert de databasequeue en haar herstelgedrag, geen productiecapaciteit of SLA. Sprint 4 is de afzonderlijke bewezen bron-naar-conceptketen. Sprint 5 herhaalt die downstream-demo niet duizenden keren in de gedeelde ontwikkelomgeving; hij valideert op ware recordomvang de queue, claims, retries, DLQ, audit en reset.
