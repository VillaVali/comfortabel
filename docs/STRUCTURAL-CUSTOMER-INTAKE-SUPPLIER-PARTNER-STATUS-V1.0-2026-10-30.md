# Leveranciers- en partnerstatus — structurele klantinvoer v1.0

**Status:** bewijsstatus, geen contractregister  
**Versie:** `customer-intake-supplier-partner-status-2026-10-30-v1.0`

## Feitelijk zichtbaar

| Partij/categorie | Aantoonbare technische rol | Contract/DPA/regio/retentie | Gebruik in beperkte release |
|---|---|---|---|
| Manus WebDev | applicatie/runtime | **UNKNOWN**: formele entiteit, regio, subprocessors, logging, retentie, DPA | runtime blijft bestaan; geen productiepublicatie door dit pakket |
| TiDB-serverless engine | projectdatabase-engine via Drizzle/mysql2 | **UNKNOWN**: juridische provider/eigenaar, regio, back-ups, doorgiften, DPA | geen echte klantwrite zonder bewijs |
| Resend | server-side e-mailcode-integratie | **UNKNOWN**: DPA, regio, subprocessors, retentie, aflevering | e-mailgate blijft gesloten |
| Partnerorganisaties | synthetische partnerinfrastructuur bestaat | **GEEN toepasselijke overeenkomst aangetroffen** | partnergate blijft gesloten |

## Bewijsinventaris

In de gecontroleerde projectbestanden zijn geen ondertekende DPA’s, verwerkersovereenkomsten, partnerovereenkomsten of officiële providerattestaties aangetroffen. Deze afwezigheid betekent niet dat zij nergens bestaan; zij zijn alleen niet als verifieerbaar bewijs beschikbaar voor dit pakket.

## Vereist vóór gebruik

Voor ieder echte partner- of leverancierspad zijn minimaal nodig: geïdentificeerde contractspartijen, doel/scope, rollen verwerkingsverantwoordelijke/verwerker, instructies, beveiligingsmaatregelen, subprocessors/doorgiften, regio, retentie/verwijdering, audit/incidentcontact, beëindiging en export-/teruggaveafspraken. Partnerdata mag pas worden ingevoerd na een schriftelijk relevante afspraak en technisch tenant-/rolbewijs.

**Besluit:** geen leverancier- of partnerovereenkomst wordt door dit pakket als vervuld of ondertekend gepresenteerd.
