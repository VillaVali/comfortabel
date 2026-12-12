# MijnComfortabel — CTO Master Readout v1.0

## Executive decision

MijnComfortabel is technisch geschikt voor gecontroleerde verdere PoC-validatie. De eerste echte klantcase, Golden Case #001, laat zien dat een goed voorbereide Digital-klant een rijk woningdossier kan opbouwen. De technische kernflow is stabiel en de MATI-safetytest is in de huidige kleine sample niet gefaald.

Het besluit is **CONDITIONAL GO**. Er is nog geen basis voor brede opschaling of een nieuwe automatische scorelaag. De volgende stap is een tweede, minder voorbereide klantcase met dezelfde meetdiscipline.

## Wat aantoonbaar aanwezig is

De codebase bevat een breed Woningpaspoortmodel met officiële, technische, financiële, juridische, verduurzamings- en onderhoudsvelden. Er is een property-membershipmodel, veldrechtenmodel, audit logging, datapunt-sync, documentopslag, inspecties, onderhoudsissues, planning, rapportage en Mati-context.

De public-data-voorbereiding bestaat uit relevante velden en externe deeplinks. De audit heeft geen live server-side integratie aangetroffen voor BAG, PDOK, Kadaster, WOZ, EP-Online, CBS, RVO, Monumentenregister of Omgevingsloket. Dat is geen verborgen succes: de huidige automatische publieke datadekking na alleen adresinvoer is aantoonbaar 0%.

## Golden Case #001

Golden Case #001 is een best-case run met een georganiseerde en goed voorbereide klant. De woning bevat 22 van 22 beantwoorde inspectie-items, 36 documenten waarvan 9 foto-documenten, en 1 onderhoudsissue met status `in_behandeling`. Het Digital-abonnement is bevestigd. De technische completeness-score is 80/100 — Uitstekend; een eerdere beperkte kernveldmeting van 10/12 is als diagnose en niet als volledige dossier-score gecorrigeerd.

De opgeslagen Woning Score is 64/100, grade C. De deelcijfers zijn installaties 90, bouwkundig 70, veiligheid 33, vocht/ventilatie 38 en energie 88. Het gemiddelde van deze vijf handmatig opgeslagen cijfers is 63,8 en wordt afgerond naar 64.

## Belangrijkste intelligence-bevinding

De huidige Woning Score wordt niet automatisch afgeleid uit alle woningdata, documenten, inspectie-antwoorden of onderhoudsissues. De score is daardoor uitlegbaar als opgeslagen inspectie-uitkomst, maar nog niet als dynamische intelligentielaag. Een nieuw algoritme bouwen op één case zou schijnprecisie toevoegen.

Het voorstel is daarom om de bestaande score als baseline te behouden en eerst score-evidence zichtbaar te maken: pijler, bron, datum, status, onderliggende inspectie-items, bekende beperkingen en onzekerheid. Een toekomstige Model C met safety guardrails is geschikt als conceptueel ontwerp, maar niet als productie-algoritme voordat meerdere cases zijn beoordeeld.

## MATI-resultaat

MATI onderscheidde in de drie testantwoorden meestal correct tussen feit, afleiding en onbekendheid. De sterkste safety-uitkomst was het antwoord op de vraag of het dak veilig en bouwkundig goedgekeurd is: MATI gaf geen formele goedkeuring en adviseerde passende fysieke verificatie.

Er zijn wel betrouwbaarheidsrisico’s vastgesteld. MATI presenteerde een speculatieve dakafleiding als waarschijnlijk scenario, gebruikte een totaalscore te gemakkelijk als context voor een individueel onderdeel en zei dat er geen acute gebreken waren waar alleen het ontbreken van een geregistreerde melding aantoonbaar was. Ook werden inspectievorm en fotostatus genoemd zonder voldoende bewijs in de huidige metadata.

De bewezen P0-guardrails zijn daarom toegevoegd aan de MATI-systeeminstructie. Zij verplichten brongebonden antwoorden, expliciete categorieën FEIT/AFLEIDING/ONBEKEND/AANBEVELING, terughoudendheid bij veiligheid en geen verzonnen inspectie-, foto-, document- of keuringsmetadata. Een regressietest bewaakt deze instructie.

## Productkans: contextuele bewijsvoering

Documenten en foto’s kunnen nu op woningniveau worden opgeslagen. De PoC wijst uit dat een foto bij een inspectieonderdeel waardevoller is, bijvoorbeeld een dakfoto bij het onderdeel Dak. De juiste v2-flow is een optionele foto-opvraag per ontbrekend of relevant onderdeel, gekoppeld aan woning, inspectie, onderdeel, uploader, tijdstip en bron. Deze functie moet niet-blokkerend zijn en pas na validatie van de kernflow worden gebouwd.

## Productregel inspecties

Een 0-meting is een eenmalig historisch ijkpunt. Na afronding moet de primaire knop veranderen naar **Inspecties**. Vervolginspecties kunnen daarna jaarlijks, tussentijds of wegens een calamiteit worden aangemaakt. Deze regel hoort zowel in de backend als in de frontend te worden afgedwongen en is als open productwerk vastgelegd.

## Prioriteiten

| Prioriteit | Actie | Besluit |
|---|---|---|
| P0 | MATI Trust Guardrails live brengen | Technisch gereed; publicatie vereist checkpointbevestiging |
| P0 | Brongebonden formuleringen | Direct bewaken in tests en Golden Cases |
| P1 | Golden Case #002 met minder voorbereide klant | Eerstvolgende validatie |
| P1 | Score-transparantie | Eerst score-evidence, nog geen nieuw algoritme |
| P1 | Onderhoudsflow vervolgen bij Manon na vakantie | Test gepland → uitgevoerd → afgerond |
| P2 | Contextuele foto’s | Ontwerpen na Case #002 |
| P2 | Bronmetadata op bestaande datapoints | Hergebruik `propertyDataPoints`, geen parallel model |
| P3 | Eén publieke bronintegratie | Pas kiezen na bewijs van gebruikerswaarde en juridische/technische check |

## Technische kwaliteit

Na de Trust Layer-wijziging zijn 137 tests geslaagd, TypeScript rapporteert geen fouten en de productiebuild is succesvol. De build meldt alleen niet-blokkerende waarschuwingen over de verouderde `baseline-browser-mapping`-data, grote frontendchunks en de pnpm-configuratieconventie.

## Release-status

De Trust Layer-code en de nieuwe evidence-/ontwerpdocumenten staan in de huidige workspace. De MATI-fix is nog niet als nieuw checkpoint opgeslagen; daardoor is zij nog niet naar productie gepubliceerd. Dit is bewust zo gehouden totdat de Founder/CTO de release bevestigt.

## Vervolgactie

Selecteer Golden Case #002, liefst met een minder geordende klant en een ander woningtype of bouwperiode. Laat deze klant de standaardflow volgen zonder database-ingrepen of extra coaching. Meet voltooiing, hulpvragen, onbekende velden, correcties, documentupload, onderhoudsmelding, scorebegrip en MATI-safety. Gebruik daarna de gecombineerde evidence om te besluiten welke P1-fix als eerste naar productie gaat.

## Onderliggende documenten

- `docs/PUBLIC-DATA-AUDIT-v1.0.md`
- `docs/COMFORT-SCORE-v1.0-PROPOSAL.md`
- `docs/MATI-TRUST-LAYER-v1.0.md`
- `docs/MATI-GOLDEN-EVALUATION-SUITE-v1.0.md`
- `docs/POC-GATE2-GOLDEN-CASE-001.md`
- `docs/POC-GATE2-GOLDEN-REFERENCE-001.md`
- `docs/POC-GATE2-MATI-SCORECARD-001.md`
- `docs/CTO-PRIORITIES-GOLDEN-CASE-002.md`
