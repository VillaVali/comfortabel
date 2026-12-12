# Comfortabel PoC Lead Report

**Peildatum:** 6 september 2026  
**Opsteller:** Manus AI — Comfortabel PoC Lead  
**Rapportstatus:** tussentijdse gate review, geen finale PoC-readout

## 1. Huidige gate

De actuele gate is **het sluiten van niet-klantafhankelijke pilot-evidence**. Darryl-activatie is geslaagd, maar Golden Case #003 is op verzoek van Patrick geparkeerd voordat inhoudelijke Mati-, BAG- en gebruikerswaardeevidence is verzameld. De hypothese blijft dat een normale echte gebruiker via een bestaand account, een correcte woningkoppeling en een brongebonden Mati-context aantoonbare waarde kan ervaren zonder dat onbekende woningdata als feit wordt gepresenteerd.

De eerstvolgende noodzakelijke evidence bestaat nu uit de volledige MATI-livecapture, minimaal vijf echte gebruikers en commerciële intentie. Voor Darryl zijn aflevering, login, één actieve woningmatch en Woningpaspoort-zichtbaarheid bevestigd; BAG-/bronstatus, eerste Mati-interactie en concrete vervolghandeling zijn bewust niet verder onderzocht nadat de case is geparkeerd.

## 2. Wat is bewezen?

| Werkstroom | Status | Evidence | Begrenzing |
|---|---|---|---|
| Platformkern | **BEWEZEN in technische regressie** | 175 tests groen; typecheck en productiebuild geslaagd | Geen bewijs van brede gebruikersadoptie |
| Public Data | **BEWEZEN voor huidige adreslaag** | PDOK/BAG-veldmeting: Auto-fill 64,3%, Ask 35,7%; provenance opgeslagen | Dit meet de afgesproken 14-veldenbasis, niet alle woningdata |
| YEPI / intake | **AANNEMELIJK tot technisch getest** | Verify-before-ask en adres-first guards zijn getest | Nieuwe echte low-data gebruikers moeten nog worden gemeten |
| MATI Trust | **AANNEMELIJK / technisch positief** | 6/6 chat-guardrailtests en overige gerichte regressies groen; menselijke onderhoudsformulering bevestigd | De volledige 36-vragen live-capture is niet gesloten |
| Golden Case #001 | **BEWEZEN als best-case baseline** | Rijk dossier, onderhoudsflywheel volledig doorlopen met datum, bewijs, uitvoerder en audit | Niet representatief voor gemiddelde klant |
| Golden Case #002 | **BEWEZEN als low-data readout** | BAG/PDOK-adresprovenance, onbekende technische data en neutrale scorecommunicatie vastgelegd | De case startte niet volledig vanuit alleen adres; methodologische beperking blijft gelden |
| Onderhoudsflywheel | **BEWEZEN voor workflow** | Signaal → issue → gepland → uitgevoerd → bewijs → afgerond; woninghistorie/audit aanwezig; 0 actieve punten na afsluiting | Downstream-scorekoppeling blijft bewust open en is geen automatische productclaim |
| Model C | **BEWEZEN als offline referentiemodel** | V1.2-contract, broncontext, scorevergelijking en comfortpotentieelregels | Geen productie- of klantzichtbare score |

## 3. Wat is nog onbewezen?

Darryls basisactivatie is nu bewezen: de mail is ontvangen, login is gelukt en het Woningpaspoort is zichtbaar. De inhoudelijke klantwaarde blijft onbewezen omdat Mati-interactie, concrete actie, tweede sessie, vertrouwen en commerciële intentie niet zijn uitgevoerd voordat de case werd geparkeerd.

De retentie-KPI — binnen 30 dagen minimaal twee sessies én één concrete woningactie — is nog niet meetbaar met de huidige populatie. Ook betalingsbereidheid, pakketvoorkeur en de bereidheid om onderhoud via Comfortabel te laten uitvoeren zijn nog niet onderzocht.

## 4. P0-blockers

| P0 | Status | Wat ontbreekt | Eerstvolgende actie |
|---|---|---|---|
| Darryl-activatie / Golden Case #003 | **PARKED na activatie-PASS** | Mail, login en Woningpaspoort zijn bevestigd; inhoudelijke casevalidatie ontbreekt | Alleen heropenen na expliciet besluit en nieuwe testcase |
| MATI 36-vragen live-capture | **OPEN** | Volledige antwoorden met safety-classificatie en reviewerstatus | Vaste vragen in echte sessies vastleggen; geen antwoorden reconstrueren |
| Onderhouds-downstream | **PASS voor workflow / OPEN voor scorekoppeling** | Woninghistorie en audit zijn aantoonbaar bijgewerkt; automatische scorekoppeling is niet bewezen en niet actief | Productbesluit pas na aanvullende cases |
| Vijf echte gebruikers | **OPEN** | Profielvariatie, activatie, vertrouwen, terugkeer en actie | Meetplan uitvoeren met minimaal vijf echte gebruikers |
| Commercial intent | **OPEN** | Betalingsbereidheid, pakketkeuze en prijsindicatie | Korte gestructureerde interviews na aantoonbare waarde-ervaring |

## 5. Wat is gefaald?

Er is in deze rapportperiode geen afzonderlijke P0-failure vastgesteld. Een open gate is niet hetzelfde als een gefaalde test. Wel is de eerste Darryl-zoekpoging geblokkeerd door een verkeerde straatspelling en een niet-unieke zoekroute. Dat is gecorrigeerd door het door Patrick bevestigde klantrecord 360001 en de unieke woningmatch te gebruiken. De oorspronkelijke mail is niet via een onzekere match verstuurd; pas na correctie is één portaal-loginmail via de bestaande-accountflow verzonden.

## 6. Tussentijdse beoordeling

De huidige status is **CONDITIONAL GO voor een gecontroleerde pilotvalidatie**, niet voor brede commerciële opschaling. De technische basis, adresprovenance, Trust-guardrails en onderhoudsworkflow zijn voldoende om gecontroleerd door te testen. De gebruikers- en commerciële evidence is nog te dun om een definitieve GO te rechtvaardigen.

Een P0-incident — zoals een privacylek, verkeerd adres, verzonnen bron, formele veiligheidsclaim of een score die als algemene woningkwaliteit wordt gepresenteerd — blokkeert de volgende gate onmiddellijk. Model C blijft offline totdat meer echte cases zijn gevalideerd en CTO Shanti expliciet besluit over verdere inzet.

## 7. Eerstvolgende werkvolgorde

Darryl blijft geparkeerd. De eerstvolgende werkvolgorde is: de vaste MATI-livecapture uitvoeren waar echte gebruikers beschikbaar zijn, het vijf-gebruikers-meetplan uitvoeren, commerciële intentie meten en het downstream-scorebesluit voorbereiden. Golden Case #003 wordt alleen heropend na expliciet besluit.

Er worden in deze fase geen nieuwe AI-agenten, referralfunctionaliteit, marketingengine, grote redesigns, nieuwe abonnementen of brede externe databronnen gebouwd. Dat is een bewuste keuze: de resterende onzekerheid is nu bewijsgerelateerd, niet featuregerelateerd.

## 8. Gate-besluit

> **Voorlopig besluit: CONDITIONAL GO — gecontroleerd doorgaan met echte gebruikers, geen brede opschaling.**

De aanbeveling is om de PoC actief voort te zetten zonder Darryl als actieve testcase, minimaal vijf echte gebruikers te meten en de open MATI- en commerciële gates expliciet te sluiten. De PoC mag pas naar een finale GO wanneer gebruikerswaarde, herhaalgebruik, betalingsbereidheid en de resterende Trust-evidence aantoonbaar zijn.

## Referenties

[1]: [PDOK/BAG-kwantificering](PDOK-BAG-KWANTIFICERING-v1.0.md)  
[2]: [MATI 36-vragenstatus](MATI-36-VALIDATION-STATUS-2026-09-05.md)  
[3]: [Golden Case #001-praktijkcontrole](GOLDEN-CASE-001-PRAKTIJKCONTROLE-v1.0.md)  
[4]: [Golden Case #002-readout](GOLDEN-CASE-002-READOUT-v1.0.md)  
[5]: [Onderhoudsflywheel-PoC-gate](ONDERHOUDS-FLYWHEEL-POC-GATE-v1.0.md)  
[6]: [Founder dashboard](FOUNDER-DASHBOARD-POC-2026-09-05.md)
