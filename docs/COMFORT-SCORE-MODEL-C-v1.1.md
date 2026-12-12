# Woning Score — Model C v1.1

**Status:** PoC-referentiemodel, niet productiesturend.  
**Doel:** Een inspectie-uitkomst, dossiercompleetheid en concrete opvolgsignalen zichtbaar scheiden, zonder keuringsclaim of schijnprecisie.

## Besluitkader

De huidige score is de afgeronde gemiddelde waarde van de aanwezige inspectiepijlers. Zij wordt bij finaliseren handmatig ingevoerd en wordt niet automatisch herleid uit checklistantwoorden, documenten, onderhoudsissues of paspoortvelden. Daardoor is zij bruikbaar als opgeslagen **inspectie-uitkomst**, maar nog niet als alomvattende woningkwaliteitsindicator. [1]

Model C vervangt die bestaande score in deze PoC **niet**. Het is een berekenbaar referentiekader voor een volgende fase, zodra meerdere inspecties met voldoende broninformatie beschikbaar zijn.

| Laag | Wat hij meet | Wat hij nadrukkelijk niet bewijst |
|---|---|---|
| **Inspectiescore** | Gewogen uitkomst van vijf vastgelegde inspectiepijlers | Algemene woningkwaliteit, veiligheid of afwezigheid van gebreken |
| **Dossierprofiel** | Volledigheid van bekende gegevens en bewijsstukken | De technische toestand van onbekende onderdelen |
| **Actiesignaal** | Aantal concreet geregistreerde urgente inspectiesignalen | Dat er géén risico bestaat wanneer geen signaal is opgeslagen |
| **Broncontext** | Of een gegeven uit inspectie, klantinvoer of een gevalideerde adresbron komt | Bouwkundige, energie- of veiligheidskwaliteit op basis van alleen een adresbron |

## Offline contract v1.2

De referentieberekening retourneert altijd `calculationMode: offline_reference`. Daarnaast worden de opgeslagen inspectiescore en het verschil met de Model C-uitkomst uitsluitend naast elkaar gezet; de bestaande score wordt nooit gewijzigd. De broncontext wordt apart vastgelegd als `bag_verified`, `customer_reported`, `inspection_record`, `mixed` of `unknown`. Een broncontext verandert de formule niet en mag geen technische woningclaim opleveren.

| Contractveld | Betekenis | Safetyregel |
|---|---|---|
| `calculationMode` | Bewijst dat de berekening offline blijft | Nooit gebruiken als productiescore zonder CTO-besluit |
| `evidenceProfile` | Dossieronderbouwing op basis van bekende volledigheid | ONBEKEND blijft zichtbaar; onbekend is geen negatief inspectieresultaat |
| `sourceContext` | Herkomstcontext van de casus | BAG-validatie is adresbron, geen bouwkundige goedkeuring |
| `scoreComparison` | Verschil met opgeslagen inspectiescore | Alleen informatief; geen automatische overschrijving |
| `actionSignal` | Geregistreerde urgente inspectiesignalen | Staat los van de score en kan een hoge score niet opheffen |

## Rekenregel

Model C gebruikt vijf pijlers, maar berekent pas een nieuwe referentiescore wanneer **alle vijf** pijlers geldig zijn. Het model weigert dus bewust een gedeeltelijk gemiddelde: ontbrekende pijlers worden als beperking getoond, niet stilzwijgend weggemiddeld.

| Pijler | Gewicht | Rationale binnen dit concept |
|---|---:|---|
| Installaties | 20% | Directe invloed op dagelijks gebruik en comfort |
| Bouwkundig | 20% | Basis voor functioneel wooncomfort |
| Veiligheid | 25% | Zwaardere weging, zonder automatisch keuringslabel |
| Vocht & ventilatie | 20% | Binnenklimaat en comfort |
| Energie | 15% | Relevante comfortfactor, maar geen vervanging voor de andere pijlers |

De formule is: **0,20 × Installaties + 0,20 × Bouwkundig + 0,25 × Veiligheid + 0,20 × Vocht & ventilatie + 0,15 × Energie**. De uitkomst wordt afgerond op een geheel getal en krijgt uitsluitend het label **Inspectieklasse A–E**.

> Een hoge score binnen een inspectie is geen verklaring dat de woning volledig, veilig, goed onderhouden of vrij van gebreken is.

## Guardrails

Een geregistreerd urgent inspectiesignaal leidt niet automatisch tot een wiskundige scorecap. Het wordt wel altijd als zelfstandig **actiesignaal** getoond. Daarmee kan een hoge score een concreet opvolgpunt niet wegpoetsen. Ontbrekende dossierinformatie verlaagt alleen de onderbouwing van de context; zij wordt niet als negatief inspectieresultaat gerekend.

De publieke scorekaart gebruikt voortaan de term **Inspectieklasse A–E**. Consumententaal zoals “uitstekend”, “verhoogd risico” en “achterstallig” is te breed wanneer de score uitsluitend een inspectie-uitkomst is.

## Offline toets op de Golden Cases

| Case | Huidige opgeslagen score | Model C referentie | Dossierprofiel | Actiesignaal | Interpretatie |
|---|---:|---:|---|---|---|
| #001 — Cor Bruijnweg 94 | 64 / C | 61 / C (−3) | Rijk dossier | 3 geregistreerde urgente inspectiesignalen | De gewogen referentiescore ligt lager door veiligheid en vocht/ventilatie. De urgente signalen blijven afzonderlijk zichtbaar; de klantscore blijft 64/C. Broncontext: klantopgave. |
| #002 — Top Naeffstraat 21 | 100 / A | 100 / A (0) | Beperkt dossier (40%) | Geen extra actiesignalen uit de ingevulde checklist | De inspectiescore blijft hoog, maar de beperkte dossierbasis verhindert iedere algemene kwaliteitsclaim. Broncontext: bevestigde BAG/PDOK-adresbron; dit zegt niets over technische woningkwaliteit. |

De uitkomsten tonen waarom Model C drie lagen moet tonen in plaats van één “woningkwaliteitsscore”. Case #002 is niet fout omdat de score 100 is; het risico ontstaat pas wanneer die score als volledige woningbeoordeling wordt gepresenteerd.

## Comfortpotentieel — alleen als onderbouwde bandbreedte

Comfortpotentieel is geen tweede woningkwaliteitsscore. Het mag alleen als een kwalitatieve of numerieke bandbreedte worden getoond wanneer er minimaal een concrete maatregel, een relevante bron, een geregistreerde uitgangssituatie en een controleerbare aannameset beschikbaar zijn. Zonder die vier onderdelen retourneert Model C `ONBEKEND` en vraagt Mati om gerichte aanvullende informatie.

Voor Golden Case #001 en #002 wordt in deze fase geen comfortpotentieelclaim afgegeven. De aanwezige gegevens zijn geschikt voor dossier- en actiesignalen, maar niet voor een betrouwbare voorspelling van comfortwinst, energiebesparing of terugverdientijd. Een geregistreerde onderhoudsactie mag niet automatisch worden vertaald naar een comfortverbetering.

## Gefaseerde invoering

De aanbevolen volgorde is eerst de neutrale presentatie en bron-/actiesignalen live houden, vervolgens ten minste een kleine set representatieve cases offline doorrekenen en pas daarna een versie van Model C als nieuwe productscore overwegen. De huidige opgeslagen inspectiescores en historische rapporten blijven in die periode ongewijzigd.

| Beslispunt | Huidige status | Voorwaarde om door te gaan |
|---|---|---|
| Neutrale scorecommunicatie | Gereed | Blijvend regressietesten |
| Model C referentieberekening | v1.2 gereed voor offline toets | Geen productie-integratie zonder meer cases en expliciet CTO-besluit |
| Automatische scoreherleiding uit checklist/evidence | Niet gestart | Bronclassificatie en inspectie-itemmapping per pijler |
| Productiescore vervangen | Niet besloten | Meerdere cases, review en expliciet CTO-besluit |

## Referenties

[1]: [Inspectie-finalisatie en huidige scoreformule](../server/routers.ts)
