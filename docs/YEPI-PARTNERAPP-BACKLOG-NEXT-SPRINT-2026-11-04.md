# YEPI Partnerapp — backlog voor volgende sprint

**Bron:** `Comfortabel_Onderhoudspunten_Commercieel_Operationeel_CONCEPT_v1.1_YEPI_Partnerapp_2026-11-04.md`  
**Status:** intern ontwerp; niet juridisch goedgekeurd, niet gepubliceerd, niet geïmplementeerd. Geen bestaande contracten, prijzen of gates wijzigen op basis van dit document.

## Leidende productkeuzes

- YEPI is de mobiele veldassistent voor partner/inspecteur; MATI blijft de begeleider van de woningeigenaar.
- YEPI verzamelt en structureert waarnemingen, maar keurt niet zelfstandig goed, koppelt geen onbekend object automatisch en geeft geen specialistische veiligheidsvrijgave.
- De menselijke inspecteur staat in voor de eigen waarneming; een Comfortabel-reviewer beslist over volledigheid en publicatie.
- Eerst een beveiligde mobiele webapp/PWA binnen MijnComfortabel; geen aparte native Android/iOS-app in de eerste fase.
- Geen tweede WoningPaspoort of parallel klantbestand.
- De bestaande UX-statusregel blijft leidend: `geen 0-meting → 0-meting starten`; `concept → Review vereist`; `goedgekeurd en definitief opgeslagen → Inspecties`.

## Voorgestelde pilot, nog te besluiten

- Eén klein postcodecluster in de Zaanstreek.
- Maximaal 15–20 vrijwillige pilotleden.
- 90 dagen voor proces- en kostenevaluatie.
- Eerst handmatig valideren; nog geen automatische incasso, betaalde nieuwe contracten of echte persoonsgegevensuitwisseling zonder aparte vrijgave.
- Eerst 2–3 partners selecteren en ieder een volledig fictieve nulmeting laten uitvoeren op smartphone.
- Daarna pas beslissen of PWA voldoende is en welke beperkte softwarebouw nodig is.

## Functies voor een latere MVP

1. Partnerorganisatie, individuele partnergebruiker, rollen en bevoegdheden.
2. Toegewezen opdrachten met server-side objectautorisatie en tijd-/scopebeperking.
3. Mobiele YEPI-checklist voor een circa 45 minuten durende, niet-destructieve basis-0-meting.
4. Foto- en bronkoppeling, feit/vermoeden/onbekend, verificatiestatus en veiligheidsescalatie.
5. Concept → review → correctie/aanvulling → definitieve vastlegging → eigenaarinzage.
6. Werkbon, puntenreservering/-afboeking, klantbevestiging en geschilstatus; idempotent tegen dubbele reservering.
7. Partnervergoeding en factuurstatus, pas na aantoonbare uitvoering en geaccepteerd rapport.
8. Private mediaopslag, auditlogs, intrekbare sessies, geen gedeelde accounts; offline pas na aparte securitytest.

## Commerciële hypotheses — niet als besluit behandelen

- Consumentenpakketten: €49 / €89 / €129 per maand inclusief btw; Basis/Plus/Premium met 100/200/400 punten.
- 100 punten = één standaardserviceblok van maximaal 75 minuten op locatie; geen geldwaarde, overdracht of vrije verkoop suggereren.
- Basis-0-meting: €99 inclusief btw als afzonderlijke dienst; partnervergoeding indicatief €45–€55 excl. btw.
- 100-punts partnerbeurt: voorlopig rekenmodel €120 excl. btw; eerst drie echte offertes en zes tot tien proefbeurten meten.
- Partnerlicentie voor eigen B2B-klanten is een afzonderlijke latere geldstroom; ingehuurde uitvoerders krijgen geen verplichte softwarelicentie.

## Besluiten die vóór bouw/verkoop nodig zijn

- Definitieve duur en inhoud van een serviceblok.
- MVP-catalogus van vijf diensten en veiligheidsgrenzen.
- Partnervergoeding, postcodegebied en reistijdmodel.
- Contractduur, punten na jaar 1, bedenktijd, opzegging en btw-behandeling.
- Centraal contractmodel voor de eerste pilot.
- Partnerrollen, reviewer, training en bevoegdheidscriteria.
- Of de €99-nulmeting verplicht of alleen aanbevolen is.
- Privacyrol per partner en benodigde verwerkers-/geheimhoudingsovereenkomsten.

## KPI’s voor een eventuele pilot

- Gemiddelde partnerkost per 100-puntsbeurt ≤ €120 excl. btw.
- Minimaal 85% binnen 75 minuten op locatie.
- Minimaal 95% complete rapporten op tijd.
- 100% geen onbevestigde veiligheidsvrijgave.
- Klantwaardering gemiddeld ≥ 8/10.
- 100% correcte puntenadministratie en geen dubbele afboekingen.
- Minimaal drie actieve, gekwalificeerde uitvoerders in de pilotzone.

**Volgende sprintregel:** eerst directiebesluiten, juridische/accountantstoets en fictieve partnerproef; daarna pas een afzonderlijke, beperkte bouwopdracht. Geen automatische productiepublicatie of gate-opening.
