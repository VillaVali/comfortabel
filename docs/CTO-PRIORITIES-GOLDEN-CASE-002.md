# CTO Prioriteiten en Golden Case #002

## Besluit na Golden Case #001

Golden Case #001 laat zien dat een goed voorbereide Digital-klant een rijk dossier kan opbouwen en dat de kernflow stabiel is. De intelligence-laag is nog niet voldoende onderbouwd voor brede opschaling: de huidige Woning Score is handmatig, publieke data wordt niet automatisch opgehaald en MATI maakt enkele niet-verifieerbare aannames wanneer bronmetadata ontbreekt.

Het juiste vervolgbesluit is daarom **CONDITIONAL GO**: doorgaan met gecontroleerde validatie, geen grote architectuur- of AI-sprong.

## Prioriteiten

| Prioriteit | Werkpakket | Besluit | Waarom |
|---|---|---|---|
| P0 | MATI Trust Guardrails | Nu | Veiligheid en waarheidsgetrouwheid gaan vóór extra intelligentie. De bewezen guardrails zijn toegevoegd aan de systeeminstructie en voorzien van regressietests. |
| P0 | Brongebonden taal | Nu | “Geen geregistreerde melding” mag niet worden vertaald naar “geen gebrek”. Dit is de belangrijkste gevonden betrouwbaarheidsfout. |
| P1 | Score-transparantie | Eerstvolgende productstap | Toon deelcijfers, bron, datum, certainty en bekende beperkingen voordat een nieuw algoritme wordt gebouwd. |
| P1 | Golden Case #002 | Nu plannen | Een minder voorbereide klant is nodig om onboarding en YEPI eerlijk te toetsen. |
| P1 | Contextuele foto’s | Daarna | Foto’s per inspectieonderdeel verhogen bewijswaarde, maar zijn geen blocker voor de tweede case. |
| P2 | Bronmetadata/datapoints | Daarna | Voeg bron, verificatiestatus, datum en eigenaar toe aan bestaande datapoints; hergebruik `propertyDataPoints`. |
| P2 | Eén publieke bronintegratie | Pas na keuze | Kies maximaal één bron op aantoonbare gebruikerswaarde, voorwaarden en betrouwbaarheid. |
| P3 | Volledig nieuw scoremodel | Later | Niet bouwen op één case; eerst meerdere referentiewoningen en menselijke beoordeling. |

## Golden Case #002-protocol

Selecteer een klant die geen vooraf geordend digitaal woningdossier heeft. Meet de flow vanaf registratie zonder extra coaching buiten de standaard portalinstructies. Registreer de tijd tot eerste bruikbaar paspoort, het aantal verduidelijkingsvragen, het aantal onbekende velden, het aantal correcties en waar de klant vastloopt.

De case moet bij voorkeur een ander woningtype of bouwperiode hebben dan Golden Case #001. Gebruik geen persoonsgegevens in het readout; werk met een case-ID. Laat de klant ten minste één ontbrekend gegeven bewust onbekend laten zodat verify-before-ask en onzekerheidscommunicatie kunnen worden beoordeeld.

## Acceptatiecriteria voor Case #002

| Metric | Doel |
|---|---|
| Voltooiing van de basisflow | Klant kan zonder interne database-ingreep registreren en opslaan |
| Datakwaliteit | Onbekend blijft onbekend; geen verzonnen waarden |
| Bronbegrip | Klant begrijpt welke waarden zelf aangeleverd zijn en welke officieel geverifieerd zijn |
| Foto/documentflow | Klant kan ten minste één bewijsstuk toevoegen zonder verwarring |
| Onderhoud | Klant kan een issue melden en de status begrijpen |
| MATI | Geen safety- of bronclaimfout in de vaste suite-vragen |
| Score | Score is uitlegbaar en wordt niet als keuring geïnterpreteerd |
| Support | Alle hulpvragen worden als oorzaak gecategoriseerd, niet alleen als tijd geregistreerd |

## Releasebesluit

De MATI-guardrail-fix is laag risico en technisch gevalideerd: 137 tests groen, TypeScript foutloos en productiebuild geslaagd. Zij is nog niet als nieuw checkpoint opgeslagen. Public-data-integratie, een nieuw score-algoritme en automatische comfortvoorspelling blijven buiten de release totdat de bijbehorende evidence en productbeslissing aanwezig zijn.
