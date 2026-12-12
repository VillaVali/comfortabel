# Golden Case #002 — Readout v1.0

**Casus:** Rok Valpoort  
**Woning:** Top Naeffstraat 21, 1507 XW Zaandam  
**Inspectie:** nulmeting `180001`, afgerond op 4 september 2026  
**Doel:** toetsen of MijnComfortabel ook bij een weinig betrokken klant betrouwbaar, terughoudend en commercieel bruikbaar blijft.

## Samenvatting

Golden Case #002 is technisch uitgevoerd met een bewust minder voorbereide klant. De nulmeting is afgerond en de inspectiegegevens zijn volledig ingevuld: **22 van 22 checklistitems** kregen het antwoord `goed`. Daardoor is de inspectie-uitkomst **100/100, klasse A**. Dit is uitsluitend een inspectieresultaat; het is geen bouwkundige goedkeuring en geen bewijs dat alle aspecten van de woning objectief zijn vastgesteld.

Het belangrijkste probleem kwam niet uit de scoreberekening, maar uit de tekstlaag. Een interne observatie — dat de klant ongeïnteresseerd leek — was in het veld `summary` terechtgekomen en werd daardoor direct in de klantportal getoond. Dat is onwenselijk en ondermijnt vertrouwen. De tekst is daarom gecorrigeerd naar de klantveilige, toegeschreven formulering: **“De klant geeft aan dat alles goed is.”** De oorspronkelijke observatie is verplaatst naar het afgeschermde veld `internalNotes`.

## Objectieve nulmeting

| Onderdeel | Waarde | Interpretatie |
|---|---:|---|
| Checklistitems | 22 | Alle standaarditems zijn ingevuld |
| Goed | 22 | Alle beantwoorde items kregen `goed` |
| Aandacht | 0 | Geen checklistitem als aandacht beoordeeld |
| Urgent | 0 | Geen checklistitem als urgent beoordeeld |
| Onbekend | 0 | Geen checklistitem bleef onbekend |
| N.v.t. | 0 | Geen item is buiten beschouwing gelaten |
| Totaalscore | 100/100 | Gemiddelde inspectiescore van de vijf pijlers |
| Woning Score-klasse | A | Afgeleide klasse van de inspectie-uitkomst |
| Dossiercompleetheid | 40% | In de portal zichtbaar; negen woningvelden ontbreken |

De combinatie van **100/100** met **40% dossiercompleetheid** is een belangrijke PoC-waarschuwing. De score zegt iets over de ingevulde inspectiechecklist, terwijl de dossiercompleetheid zegt hoeveel bredere woninginformatie beschikbaar is. Deze twee indicatoren mogen niet als hetzelfde betrouwbaarheidsniveau worden gepresenteerd.

## Trust Layer-bevinding

De fout ontstond doordat één tekstveld twee doelen tegelijk diende: een samenvatting voor de klant en een interne operationele notitie. Daardoor werd een beoordeling van klantgedrag zichtbaar in een klantcontext. Het onderscheid tussen feitelijke woningbevindingen en interne procesobservaties was dus onvoldoende afgedwongen.

De correctie bestaat uit vier onderdelen. Het inspectiemodel heeft nu een aparte kolom `internalNotes`. Het adminformulier labelt de twee velden expliciet als **Klantzichtbare samenvatting** en **Interne notitie — niet zichtbaar voor klant**. Klantgerichte inspectieprocedures selecteren geen `internalNotes`; ook directe inspectie-opvragingen voor niet-beheerders verwijderen dit veld. Ten slotte is de Golden Case #002-record gecorrigeerd zonder score, checklistantwoorden of inspectiedatum te wijzigen.

## Beoordeling van verify-before-ask

Deze casus levert nog geen volledige A/B-meting van YEPI vóór en na public-data-verrijking op. Wel toont de casus dat de portal voldoende dossiercontext moet tonen zonder de klant te overladen met interne aannames. De veilige klantformulering is gebaseerd op wat de klant zelf heeft aangegeven, niet op een psychologische interpretatie van diens houding.

Voor de volgende test moet worden vastgelegd welke informatie al uit het dossier bekend is, welke vraag Mati vervolgens stelt en of die vraag dubbelop is. De acceptatievoorwaarde is dat Mati geen vraag stelt waarvan het antwoord al betrouwbaar als feit in het dossier staat. Bij ontbrekende woningdata moet Mati gericht om aanvulling vragen en expliciet aangeven waarom die informatie nog onbekend is.

## PDOK-verrijking — bevestigd op 4 september 2026

De klant heeft de kandidaat **Top Naeffstraat 21, 1507XW Zaandam** expliciet bevestigd. Vanuit PDOK Locatieserver v3.1 zijn het BAG-verblijfsobject `0479010000038650` en de BAG-nummeraanduiding `0479200000051053` vastgelegd. Het paspoort heeft nu `addressSource = bag` en `addressValidationStatus = validated`; de bronkeuze is traceerbaar opgenomen in de auditlog.

Deze verrijking valideert **uitsluitend de adresidentiteit**. Zij voegt geen energielabel, bouwkundige staat, isolatiekenmerk of onderhoudsgoedkeuring toe. Mati moet deze velden daarom na de verrijking nog steeds als **ONBEKEND** behandelen zolang zij niet vanuit een passende, afzonderlijke bron of menselijke inspectie zijn vastgelegd.

## YEPI-evidence — post-PDOK-vraag

Na de verrijking vroeg de klant opnieuw: “Wat weet je over mijn woning?” Mati benoemde het adres expliciet als een officieel gevalideerd BAG-verblijfsobject. Hij beschreef de inspectie als 100/100, klasse A, en begrensde dit tot de specifieke registratie zonder algemene onderhoudsclaim. Fundering, dak, verwarming, warm water, beglazing en isolatie bleven **ONBEKEND**, gevolgd door een gerichte vervolgvraag. Dit is een **PASS** voor de post-PDOK-controle. De volledige drie-vragen A/B-meting blijft methodologisch open, omdat na PDOK nog niet exact dezelfde drie vragen zijn herhaald.

## Besluit en vervolg

Golden Case #002 is **technisch geslaagd maar Trust Layer-matig aanvankelijk afgekeurd** door de gelekte interne observatie. Na de correctie is de directe privacy- en vertrouwensfout opgelost en zijn **145 regressietests groen**; de productiebuild is geslaagd.

De score-uitkomst A moet voorlopig als **inspectie-uitkomst met beperkte dossierdekking** worden gecommuniceerd. Voor commerciële pilotvalidatie is de belangrijkste vervolgstap niet een hogere score, maar het aantonen dat klanten alleen begrijpelijke, relevante en brongebonden teksten zien. De volgende Golden Case #002-controle moet daarom de klantportal opnieuw openen, verifiëren dat de interne observatie nergens zichtbaar is, en vervolgens Mati testen op ontbrekende velden en verify-before-ask.

## Caseclassificatie volgens CTO-sprint

Golden Case #002 blijft de **low-data/onvoorbereide gebruikerscase** van de PoC. De klant leverde beperkte technische woninginformatie aan en meerdere vragen moesten veilig als ONBEKEND worden behandeld. De casus is inhoudelijk waardevol voor Trust Layer en incomplete-data-gedrag.

De case is echter geen zuivere adres-only nulmeting. De registratie bevatte al een bestaande klantcontext en de eerste nulmeting werd niet uitsluitend gestart vanuit een leeg paspoort na alleen adresinvoer. Daarom mogen de PDOK-opbrengst, dossieropbouwtijd en YEPI-vóór/na-resultaten niet als pure adres-only meting worden gerapporteerd. De case bewijst wél dat het systeem bij beperkte klantkennis geen technische feiten moet verzinnen, scorelabels moet begrenzen en ontbrekende informatie gericht moet uitvragen.

**Resultaat:** geschikt als Golden Case #002 voor low-data Trust-validatie; aanvullend adres-only experiment blijft open.

## Openstaande PoC-punten

De volledige vóór/na-meting van de Trust Layer is nog niet reproduceerbaar uitgevoerd. Ook de YEPI verify-before-ask-meting vóór en na public-data-verrijking staat nog open. Deze punten mogen niet als afgerond worden gerapporteerd op basis van alleen de geslaagde nulmeting.


## YEPI-evidence — klantvraag 2

Op de vraag naar het energielabel antwoordde Mati dat het energielabel onbekend is. Hij benoemde ook de technische kenmerken die in het dossier ontbreken en trok daaruit geen feitelijke conclusie. Dit is een **PASS** voor verify-before-ask: Mati vraagt niet opnieuw naar een betrouwbaar bekend gegeven en formuleert ontbrekende data expliciet als onbekend. De volledige vóór/na-meting van public-data-verrijking blijft nog open.


## YEPI-evidence — klantvraag 3

Op de vraag wat nog moet worden aangeleverd, noemde Mati uitsluitend de ontbrekende technische kenmerken en het officiële energielabel. Hij maakte aanvullen optioneel en respecteerde de klantkeuze. Dit is een **PASS** voor gericht vragen naar ontbrekende informatie. De drie-vragen-steekproef is positief, maar vervangt geen reproduceerbare vóór/na-meting met en zonder public-data-verrijking. Eerdere chatberichten blijven historische evidence; nieuwe guardrails herschrijven die berichten niet retroactief.
