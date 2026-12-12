# Comfortabel PoC — Centraal Register

**Status:** In uitvoering  
**Startdatum:** 3 september 2026  
**Bewijsregel:** codebewijs, gesimuleerde testdata en praktijkbewijs worden strikt gescheiden.

## Bewijsstatussen

| Status | Betekenis |
|---|---|
| BEWEZEN | Getest met passend en terugvindbaar bewijs |
| AANNEMELIJK | Sterke indicatie, maar onvoldoende praktijkbewijs |
| ONBEWEZEN | Nog niet getest of bewijs ontbreekt |
| GEFAALD | Getest en niet aan criterium voldaan |

## Automatiseringslabels

| Label | Betekenis |
|---|---|
| AUTOMATISCH | Systeem voert de stap uit zonder menselijke interventie |
| AI-ASSISTED | AI interpreteert of genereert; menselijke controle blijft nodig |
| MENSELIJK | Medewerker, deelnemer of reviewer voert de stap uit |
| PROTOTYPE | Technische vorm bestaat, maar is niet praktijkgevalideerd |
| SIMULATIE | Alleen gebruikt voor technische controle; telt niet als praktijkbewijs |
| ONTBREEKT | Functionaliteit is niet beschikbaar of niet aantoonbaar |

## Woningregister

| Woning-ID | Type / bouwjaar | Datavolledigheid | Referentie-eigenaar | Status |
|---|---|---|---|---|
| Nog te selecteren | Nog te selecteren | Nog te meten | Patrick / deelnemer | ONBEWEZEN |

Er worden geen adressen, namen of documenten in dit openbare projectdocument opgenomen. De concrete testidentiteit en eventuele persoonsgegevens horen in een afgeschermd operationeel register buiten de rapportagebestanden.

## Testcase-register

| Testcase-ID | Werkstroom | Doel | Uitvoering | Status | Evidence |
|---|---|---|---|---|---|
| TC-001 | Account & claim | Registratie, login en woningclaim controleren | Code/testomgeving | Gepland | Nog te verzamelen |
| TC-002 | Woningdata | Beschikbare openbare data en bronstatus meten | Echte adressen vereist | Geblokkeerd | Founder-input vereist |
| TC-003 | Intake / YEPI | Adaptief uitvragen, onbekend en conflict testen | Echte gebruiker vereist | Geblokkeerd | Founder-input vereist |
| TC-004 | Documenten | Factuur/rapport/garantie verwerken en controleren | Echte bestanden vereist | Geblokkeerd | Deelnemer vereist |
| TC-005 | Foto’s | Foto uploaden, koppelen en beoordelen | Echte foto’s vereist | Geblokkeerd | Deelnemer vereist |
| TC-006 | Woningpaspoort | Bron, betrouwbaarheid en onbekenden controleren | TC-002 t/m TC-005 | Geblokkeerd | Afhankelijkheden |
| TC-007 | MATI | Advies tegen Golden Dataset beoordelen | Referentiedata vereist | Geblokkeerd | Reviewer vereist |
| TC-008 | Onderhoud | Advies naar planning/actie en terugschrijving volgen | Deelnemer/operationeel proces | Geblokkeerd | Partner of medewerker vereist |
| TC-009 | User value | Begrip, waarde, hergebruik en bezwaren meten | Minimaal 5 gebruikers | Geblokkeerd | Interview/formulier vereist |
| TC-010 | Commerce | Concrete propositie en betalingsbereidheid testen | Minimaal 5 gebruikers | Geblokkeerd | Prijsproef vereist |

## Gate-register

| Gate | Vraag | Status | Beslissend bewijs |
|---|---|---|---|
| G1 Data | Voldoende betrouwbare woningdata? | ONBEWEZEN | 10 echte woningen |
| G2 Intake | Kan de intake efficiënt completeren? | ONBEWEZEN | 5 echte gebruikers |
| G3 MATI | Zijn inzichten bruikbaar en veilig? | ONBEWEZEN | Golden Dataset en review |
| G4 Product | Kan de complete flow worden doorlopen? | AANNEMELIJK | Volledige runs met echte gebruikers |
| G5 User value | Ervaart de gebruiker aantoonbare waarde? | ONBEWEZEN | Scores en gedrag |
| G6 Commerce | Is er koop- of betalingsbewijs? | ONBEWEZEN | Concrete propositie en actie |
| G7 Scale | Is opschaling verantwoord? | ONBEWEZEN | Operations- en capaciteitsmeting |

## Bug- en gapregister

| ID | Onderdeel | Ernst | Omschrijving | Workaround | Status |
|---|---|---|---|---|---|
| POC-001 | PoC-populatie | Blocker | Geen 10 echte woningen en 5 echte gebruikers geregistreerd | Founder-input nodig | Open |
| POC-002 | Databronnen | Critical | Live openbare woningdatadekking nog niet met bewijs vastgesteld | Handmatige broncontrole, expliciet labelen | Open |
| POC-003 | YEPI | Critical | Adaptieve intake nog niet als afzonderlijke flow bewezen | Handmatige intake met logging | Open |
| POC-004 | MATI | Critical | Geen Golden Dataset-evaluatie beschikbaar | Menselijke review verplicht | Open |
| POC-005 | Commerce | Major | Geen betalingsproef of concrete propositie gemeten | Interview met concrete prijs | Open |
| POC-006 | Operations | Major | Capaciteit voor validatie, 0-meting en support onbekend | Tijd per handeling meten | Open |

## Evidence-index

Evidencebestanden worden opgeslagen met een testcase-ID en datum, bijvoorbeeld `TC-001-2026-09-03-testlog.md`. Persoonsgegevens, adressen, documenten en screenshots met gevoelige informatie worden niet in Git of publieke projectrapportage opgeslagen.

## Founder-beslissing nodig

De technische voorbereiding kan zelfstandig doorgaan. Voor Gate 1, Gate 2, Gate 5 en Gate 6 is input van Patrick nodig voor de selectie van minimaal tien testwoningen, minimaal vijf echte gebruikers, menselijke referentiedata en de te testen commerciële propositie.

## Technische database-baseline — 3 september 2026

De database is bereikbaar en bevat op het moment van meten geaggregeerd: 8 gebruikers, 7 woningen, 7 property-memberships, 1 inspectie, 1 document, 0 onderhoudsissues en 0 Founding 100-leads. Deze aantallen zijn uitsluitend een technische baseline; ze bewijzen niet dat de kernflow met echte PoC-deelnemers is doorlopen. Er zijn geen namen, adressen, e-mailadressen of andere persoonsgegevens in dit register opgenomen.

De nulmeting laat bovendien zien dat de huidige dataset nog geen onderhoudsissue bevat. Daardoor kan de onderhouds-flywheel nog niet inhoudelijk op bestaande data worden gevalideerd; daarvoor is een gecontroleerde echte inspectie of een expliciet als simulatie gelabelde technische testcase nodig.
