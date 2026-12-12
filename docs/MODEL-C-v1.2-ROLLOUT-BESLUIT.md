# Model C v1.2 — Gefaseerd rolloutbesluit

**Status:** offline referentiemodel; niet productiesturend  
**Datum:** 5 september 2026  
**Auteur:** Manus AI  
**Scope:** Golden Case #001 en #002

## Besluit

Model C v1.2 wordt **niet** als vervanging van de bestaande Woning Score™ of als klantzichtbare productiescore uitgerold. De berekening blijft voorlopig een offline referentielaag voor analyse, kwaliteitscontrole en voorbereiding van een later CTO-besluit.

Deze keuze is technisch en commercieel verstandig. De bestaande inspectiescore is al onderdeel van rapportage en klantcommunicatie. Een directe vervanging zou historische vergelijkbaarheid, uitlegbaarheid en vertrouwen onnodig aantasten. Model C levert nu wel waarde door scoreverschillen, broncontext, dossieronderbouwing en geregistreerde actiesignalen naast elkaar zichtbaar te maken.

## Wat v1.2 toevoegt

| Onderdeel | Implementatie | Begrenzing |
|---|---|---|
| Offline modus | `calculationMode: offline_reference` | Nooit automatisch productiebeslissend |
| Vijf pijlers | Gewogen berekening met 20/20/25/20/15% | Alleen wanneer alle vijf scores geldig zijn |
| Dossierprofiel | Beperkt, deels onderbouwd, rijk of onbekend | Compleetheid is geen technische kwaliteit |
| Broncontext | BAG-gevalideerd, klantopgave, inspectierecord, gemengd of onbekend | Broncontext is geen bouwkundige goedkeuring |
| Scorevergelijking | Model C versus opgeslagen inspectiescore | Alleen informatief; geen overschrijving |
| Actiesignaal | Geregistreerde urgente inspectiesignalen | Een hoge score heft een actie niet op |
| Safety-taal | Expliciete beperkingen en ONBEKEND-regels | Geen claims over veiligheid, onderhoud of afwezigheid van gebreken |

## Offline Golden Case-resultaten

| Case | Opgeslagen score | Model C | Verschil | Dossierprofiel | Broncontext | Actiesignaal |
|---|---:|---:|---:|---|---|---|
| #001 — Cor Bruijnweg 94 | 64 / C | 61 / C | −3 | Rijk dossier | Klantopgave | 3 urgente signalen |
| #002 — Top Naeffstraat 21 | 100 / A | 100 / A | 0 | Beperkt dossier, 40% | BAG/PDOK bevestigd | Geen extra signalen uit checklist |

De resultaten ondersteunen geen algemene ranking van woningen. Case #001 laat zien dat een lagere gewogen referentie-uitkomst en geregistreerde urgente signalen afzonderlijk moeten worden gecommuniceerd. Case #002 laat zien dat een hoge inspectie-uitkomst kan bestaan naast een beperkte dossierbasis.

## Safety-gates vóór verdere uitrol

Model C mag pas verder worden gebracht wanneer minimaal vijf tot tien aanvullende, niet-georganiseerde pilotwoningen zijn doorgerekend en de bronstatus per pijler reproduceerbaar kan worden vastgesteld. Iedere nieuwe score moet als inspectie-uitkomst worden gepresenteerd en mag geen veiligheids-, keurings- of onderhoudsgarantie impliceren.

Daarnaast is een menselijke review nodig op de uitkomsten bij incomplete dossiers, tegenstrijdige gegevens, ontbrekende pijlers, urgente onderhoudssignalen en een gevalideerde BAG-adresbron zonder technische data. Een ontbrekende waarde moet ONBEKEND blijven; het systeem mag die niet stilzwijgend als nul, gemiddeld of veilig interpreteren.

## Businesswaarde

De offline fase draagt bij aan **hogere klantwaarde**, omdat Comfortabel beter kan uitleggen waar een score vandaan komt. Zij draagt ook bij aan **hogere retentie** en **lagere operationele kosten**, doordat toekomstige advies- en onderhoudsflows dezelfde bron- en onzekerheidsstructuur kunnen gebruiken. De referentielaag vormt bovendien een gecontroleerde basis voor AI-adviezen zonder direct risico te nemen met de bestaande klantscore.

## Volgende CTO-gate

De volgende beslissing is niet “Model C live zetten”, maar beoordelen of de extra cases voldoende bewijs leveren voor een beperkte pilotweergave. De aanbevolen volgorde is:

1. aanvullende Golden Cases verzamelen;
2. dezelfde offline inputvelden en bronclassificaties gebruiken;
3. verschillen met de opgeslagen inspectiescores analyseren;
4. menselijke safety-review uitvoeren;
5. pas daarna een beperkte, duidelijk gelabelde interne of pilotweergave overwegen.

Tot die tijd blijven de bestaande inspectiescores, historische rapporten en klantcommunicatie ongewijzigd.
