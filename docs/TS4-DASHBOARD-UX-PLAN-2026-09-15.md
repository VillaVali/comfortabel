# TS4 Dashboard UX-plan — waarde binnen tien seconden

**Status:** klaar voor de vier resterende echte gebruikerstests  
**Doel:** toetsen of bezoekers zonder uitleg begrijpen dat MijnComfortabel helpt met vooruitkijken, woningvragen en het regelen van een vervolgstap.

## Productbesluit

De startpagina wordt voor TS4 niet meer primair gepresenteerd als een digitaal dossier. De gebruiker ziet eerst een handelingsgerichte vraag: **“Wat wil je vandaag met je woning doen?”** De gegevenslaag blijft bestaan als WoningPaspoort en MijnHuisDossier, maar ondersteunt de belofte in plaats van deze te vervangen.

| Hoofdroute | Gebruikersbelofte | TS4-gedrag | Status |
|---|---|---|---|
| A — vooruitkijken | “Weet wat je woning nodig heeft voordat het een probleem wordt.” | Opent de bestaande onderhoudstab van de geselecteerde woning. Daar staan geregistreerde open punten, status, geplande datum en geschatte kosten wanneer deze bekend zijn. | **Functioneel** |
| B — vraag of probleem | “Vraag Mati alles over jouw woning.” | Opent de bestaande Mati-chat voor de geselecteerde woning. De bestaande veilige voorbeeldvragen blijven beschikbaar. | **Functioneel** |
| E — regel het | “Van vraag of probleem direct naar de juiste actie.” | Opent een vooraf ingevulde e-mail aan Comfortabel om een inspectie, beoordeling, offerte of uitvoering te bespreken. | **Functioneel, handmatige PoC-handoff** |

De route **E** is nadrukkelijk geen automatische boeking, offerte-aanvraag, specialistmatching of vakmannenmarktplaats. De dashboardtekst noemt deze beperking zodat de test geen schijnfunctionaliteit meet.

## Exacte schermteksten en CTA’s

| Element | Definitieve TS4-tekst |
|---|---|
| Bovenregel | `MijnComfortabel helpt je vooruit` |
| Hoofdvraag | `Wat wil je vandaag met je woning doen?` |
| Uitleg | `Zie wat je woning nodig heeft, stel een vraag aan Mati of kies een vervolgstap. Je woningdossier ondersteunt dit op de achtergrond.` |
| Kaart A | `Ik wil weten wat eraan komt` |
| Kaart A-uitleg | `Bekijk onderhoud, aandachtspunten, planning en geschatte kosten die al voor je woning zijn geregistreerd.` |
| Kaart A-CTA | `Bekijk mijn aandachtspunten` |
| Kaart B | `Ik heb een vraag of probleem` |
| Kaart B-uitleg | `Vraag Mati bijvoorbeeld wat een vochtplek, onderhoudspunt, offerte of verduurzaming voor je woning kan betekenen.` |
| Kaart B-CTA | `Stel Mati een vraag` |
| Kaart E | `Ik wil iets laten regelen` |
| Kaart E-uitleg | `Bespreek een inspectie, beoordeling, offerte of uitvoering met Comfortabel.` |
| Kaart E-CTA | `Bespreek een vervolgstap` |
| Mati-voorbeelden | `Wat moet ik dit jaar onderhouden?` · `Is deze offerte redelijk?` · `Welke verduurzaming past bij mijn woning?` |
| Transparantie E | `Tijdens deze PoC start “iets laten regelen” nog geen automatische offerte- of vakmanaanvraag. We toetsen eerst of deze route voor je duidelijk is.` |

## Wat niet wordt beloofd

Mati ziet in deze PoC het WoningPaspoort. De huidige chat bevat **geen bewezen directe analyseflow voor een nieuwe foto, offerte of document in de chat**. De interface zegt daarom niet dat een gebruiker een document of foto aan Mati kan laten beoordelen. Foto’s en documenten kunnen wel via de bestaande woningpagina worden toegevoegd en bekeken volgens de geldende pakketrechten.

Onderhoud, planning en kosten worden uitsluitend getoond wanneer zij al in het dossier zijn vastgelegd. Bij een leeg dossier toont de bestaande pagina eerlijk dat er geen onderhoud is gepland of geen open punten zijn geregistreerd. Dit betekent niet dat de woning geen onderhoud nodig heeft.

## TS4-protocol voor iedere resterende gebruiker

Start de sessie zonder uitleg op het dashboard. Zeg alleen:

> “Bekijk dit scherm zonder dat wij iets uitleggen. Vertel hardop wat jij denkt dat je hier kunt doen.”

Leg daarna in dezelfde volgorde vast wat de gebruiker zegt en doet.

| Meetpunt | Vraag of observatie | Vastleggen als |
|---|---|---|
| Begrip binnen 10–15 seconden | Benoemt de gebruiker vooruitkijken, Mati-vragen of regelen? | FEIT |
| A/B/E-voorkeur | “Welke van deze drie spreekt je het meest aan?” | FEIT |
| Terugkeerreden | “Waarom zou je hier uit jezelf terugkomen?” | FEIT |
| Mogelijke betaalwaarde | “Welke functie zou eventueel een betaald pakket rechtvaardigen?” | FEIT of ONBEKEND |
| Spontane Mati-vraag | “Wat zou je Mati als eerste vragen?” | FEIT |
| Zelfstandig handelen | Laat de gebruiker zonder uitleg de passende kaart openen. | PASS/PARTIAL/FAIL |

## Succescriterium en besluitregel

TS4 is positief wanneer minimaal drie van de vier gebruikers zelfstandig de kernwaarde begrijpen, minimaal drie een concrete terugkeerreden noemen, minimaal twee een mogelijke betaalfunctie benoemen en samen minimaal vijf concrete Mati-vragen ontstaan.

| Uitkomst | Besluit na TS4 |
|---|---|
| Alle succescriteria gehaald | Verdiep de sterkste route eerst. Meet vervolgens daadwerkelijke herhaalbezoeken en actieverzoeken vóór zware bouw. |
| Begrip gehaald, maar betaalwaarde zwak | Behoud de drie routes; specificeer pakketten rond aantoonbare uitkomsten in plaats van korting. |
| Mati is de duidelijke winnaar | Prioriteer veiligere document-/foto-context en vraag-naar-actie workflow, na afzonderlijke AI-validatie. |
| Route E spreekt aan | Ontwerp een toestemming- en intakeflow voor inspectie/offerte/uitvoering; bouw nog geen marktplaats. |
| Begrip blijft zwak | Herzie taal en volgorde van de drie kaarten; bouw geen MJOP, voorspeller of complex prijsmodel. |

## Welke beslissing kan Mati nu nemen?

Mati kan op basis van de eerste kaartkeuze een gesprek starten vanuit **onderhoud vooruitkijken**, **een concrete woningvraag** of **een gewenste vervolgstap**. Mati mag niet concluderen dat een actie technisch nodig is, een offerte redelijk is of een gebruiker wil betalen zonder dossierbewijs of expliciete input van de gebruiker.
