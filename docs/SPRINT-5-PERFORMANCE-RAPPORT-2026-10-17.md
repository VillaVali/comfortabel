# Sprint 5 — 5.000-record prestatierapport

**Datum:** 17 oktober 2026  
**Omgeving:** gedeelde ontwikkeldatabase, uitsluitend servergegenereerde Sprint 5-fixture  
**Scope:** technische queuevalidatie; geen productiecapaciteit, SLA of kostengarantie

## Opzet

- 5.000 vaste synthetische bronrecords;
- bounded dispatcher met configuratiegrens `4` en maximaal `4` waargenomen actieve dispatcher-slots;
- immutable manifest, lease-claim, retry/backoff en dead-letter na maximaal drie pogingen;
- alleen conceptlaag en testbatch; na iedere meting is die batch volledig gereset;
- geen externe LLM-, opslag-, partner- of productieprovider gebruikt.

## Gemeten run

| Maatstaf | Waarde |
|---|---:|
| Aangeboden / terminal | 5.000 / 5.000 |
| Verwerkt | 3.600 |
| Duplicaten | 500 |
| Review vereist | 500 |
| Afgewezen | 300 |
| Dead letters (opzettelijke persistente foutinjectie) | 100 |
| Totaal attempts | 10.600 |
| End-to-end runtime | 9.000 ms |
| Throughput | 33.333,33 terminale records/minuut |
| Itemduur p50 / p95 / p99 | 210 / 251 / 309 ms |
| Piekgeheugen van testproces | 68.261.112 bytes (ca. 65,1 MiB) |
| Geconfigureerde / waargenomen dispatchergrens | 4 / 4 |
| Gemeten externe providerkosten | € 0,00 |

## Transparante kostenindicatie

Voor de ontwikkelomgeving gebruikt de code uitsluitend een **rekenaanname** van € 0,30 runtime per uur. Dit is geen factuur, leveranciersprijs of productieprognose.

| Rekenwaarde | Uitkomst |
|---|---:|
| Indicatieve runallocatie | € 0,000750 |
| Indicatief per 100 terminale records | € 0,000015 |
| Indicatief per 1.000 terminale records | € 0,000150 |

## Interpretatie en grenzen

De meting toont dat de huidige duurzame queue een synthetische 5.000-recordset in deze ontwikkelomgeving volledig en herstelbaar kan afhandelen, inclusief verwachte uitzonderingen. De 100 dead letters zijn bewust onderdeel van de fixture en bewijzen retry/DLQ-gedrag; zij zijn geen onverwachte technische fout.

Niet bewezen zijn: productiecapaciteit, piekverkeer van echte partners, multi-instance locking, kosten van externe databronnen, objectopslag, LLM-verwerking, SLA of live multi-tenant performance. Die behoren tot een volgende, expliciet afgebakende productie-readiness gate.
