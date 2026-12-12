# MijnComfortabel — PoC-status en resterende feedback

**Peildatum:** 8 oktober 2026  
**Doel van deze fase:** aantonen dat de keten werkt van woning/adres → openbare data → begrijpelijke Mati-informatie → concrete onderhouds- of ontzorgingsactie.

## 1. Kort antwoord: hoeveel feedback nog?

### Mijn advies

De geplande vijf gebruikerscases zijn nu **bereikt** met Zoë als vijfde case. Dat sluit de aantalsgate, maar niet automatisch de commerciële gate: de serviceverzoek-flow, de formele Darryl-beslissing en de Founder/CTO-KPI-beslissing staan nog open.

Concreet:

- **5 gebruikersfeedbacksignalen beschikbaar:** Nicole, Darryl, Jose, Tamara en Zoë;
- **De aantalsgate is bereikt**; geen zesde gebruiker nodig voor deze fase, tenzij Founder/CTO extra segmentvalidatie wil;
- **Tamara is positief, maar nog niet volledig gemeten**: actie, terugkeer, ontzorging en betaalbereidheid ontbreken;
- **Zoë geeft het sterkste service-intentiesignaal tot nu toe**: betrouwbare Mati-informatie kan leiden tot vertrouwen in een vakman en een vast aanspreekpunt via Comfortabel;
- **Darryl blijft PARTIAL/PARKED** totdat de vaste Mati-vraag, broncontrole en herbeoordeling zijn afgerond;
- **Nicole en Jose hebben waarde-frictie blootgelegd** en zijn inhoudelijk zeer bruikbaar, maar hun commerciële conclusies zijn persoonsgebonden;
- Voor een zuivere gate zijn nu vooral **één echte serviceverzoekmeting, formele casebesluiten en de KPI-keuze** nodig.

### Praktische resterende meetlast

| Onderdeel | Resterend |
|---|---:|
| Nieuwe volledige gebruikerscase | 0 — vijf cases bereikt |
| Tamara: vaste follow-up | 1 korte follow-up |
| Darryl: Golden Case #003 afronden | 1 herhaaltest, indien beschikbaar |
| Service-/ontzorgingsflow met echte gebruiker | 1 concrete test |
| Mati-trust en bron/onbekendheid | meenemen in de resterende test, niet als aparte brede studie |

**Conclusie:** we zijn niet meer aan het ontdekken of het technische fundament werkt. We zitten in de **laatste validatieronde van waarde, vertrouwen en ontzorging**.

## 2. Waar staan we nu?

### A. Technisch fundament — grotendeels bewezen

- Login, woningkoppeling en woningweergave werken.
- Het adresgebonden **WoningPaspoort** en persoonsgebonden **MijnHuisDossier** zijn als twee lagen ingericht.
- Openbare data en deeplinks, waaronder WOZ, zijn beschikbaar.
- Mati gebruikt woningcontext en benoemt FEIT, AFLEIDING en ONBEKEND.
- De expliciete WoningPaspoort-vindbaarheid is verbeterd naar aanleiding van Jose.
- Fotoanalyse, onderhoudsdata en het beperkte serviceverzoek bestaan als begrensde PoC-functies.
- De laatste bekende technische validatie: **187 tests geslaagd, typecheck geslaagd, productiebuild geslaagd**.

### B. Gebruikersbewijs

| Case | Huidige status | Belangrijkste bewijs | Wat ontbreekt? |
|---|---|---|---|
| Nicole | PARTIAL | Begrijpt concept na uitleg; wil proactieve onderhouds- of besparingswaarde; generieke AI alleen onvoldoende. | Concrete ontzorgingsactie en betaalgrens. |
| Darryl | PARTIAL/PARKED | Login en woning zichtbaar; productwaarde en vervolgstap onvoldoende duidelijk. | Vaste Mati-vraag, BAG/PDOK-controle en formele herbeoordeling. |
| Jose | PARTIAL | Twee lagen begrepen; WoningPaspoort eerst slecht vindbaar; Mati-vervolgvraag werd door quota afgebroken. | Effect van navigatiefix en concrete ontzorgingswaarde. |
| Tamara | PARTIAL/POSITIVE | Platform werkt snel; WOZ-link is handig; Mati wordt als snel en eerlijk ervaren. | Actie, terugkeer, ontzorging, betaling en vaste KPI’s. |
| Zoë | POSITIVE/CONDITIONAL | Vindt Mati sterk bij feitelijke informatie; waardeert PWA; overweegt professionele schimmelopvolging via een betrouwbaar Comfortabel-aanspreekpunt. | Werkelijk serviceverzoek, offerte/uitvoering en betaalgedrag. |

### C. Wat Tamara en Zoë specifiek toevoegen

Tamara geeft het sterkste positieve signaal tot nu toe voor:

1. **snelheid en basisgebruik**;
2. **praktische waarde van openbare woningdata**;
3. **vertrouwen door eerlijk benoemen wat onbekend blijft**.

Belangrijk: dit is nog geen bewijs dat Tamara terugkomt, een abonnement neemt of Comfortabel een taak laat uitvoeren. Dat moeten we nog rechtstreeks vragen.

Zoë voegt daar een concreet ontzorgingssignaal aan toe: zij wil eerst zelf handelen, maar staat daarna open voor een betrouwbare vakman via Comfortabel en noemt een vast, vertrouwelijk aanspreekpunt als waardevol. Dit is sterkere service-intentie dan algemene waardering, maar nog geen uitgevoerde servicevraag.

## 3. Wat moet nog gebeuren?

### Prioriteit 1 — Vijf cases afronden en normaliseren

**Doel:** de vijf-gebruikersmeting administratief en inhoudelijk afronden zonder nieuwe brede features te bouwen. De aantalsgate is bereikt; ontbrekende antwoorden blijven ONBEKEND.

Bij korte follow-up of herhaaltest leggen we vast:

1. Wat zag je als eerste?
2. Wat denk je dat het WoningPaspoort bevat?
3. Wat denk je dat MijnHuisDossier bevat?
4. Wat weet Mati volgens jou zeker en wat niet?
5. Welke actie zou je nu uitvoeren?
6. Zou je dit opnieuw gebruiken? Waarom?
7. Welke taak zou Comfortabel voor je moeten overnemen?
8. Zou je daarvoor betalen? Onder welke voorwaarde?
9. Wat maakt je onzeker over Mati of AI?

### Prioriteit 2 — Tamara kort vervolgen

Stuur geen lange enquête. Gebruik deze vier vragen:

- “Wat zou je na het bekijken van je WOZ of Mati-antwoord als volgende stap doen?”
- “Zou je MijnComfortabel uit jezelf opnieuw openen? Wanneer wel?”
- “Welke woningtaak zou je liever door Comfortabel laten regelen dan zelf uitzoeken?”
- “Zou je voor die concrete hulp betalen, of alleen voor informatie niet?”

### Prioriteit 3 — Eén echte ontzorging testen

De PoC is pas commercieel interessant als een gebruiker niet alleen informatie krijgt, maar een concrete vervolgstap laat uitvoeren of aanvragen. Test daarom één bestaande onderhoudsactie:

- gebruiker kiest een bestaand onderhoudspunt;
- gebruiker vraagt expliciet hulp;
- Comfortabel volgt handmatig op;
- registreer of de gebruiker dit duidelijk, nuttig en betrouwbaar vindt;
- geen automatische boeking, prijsbelofte of vakmanclaim.

### Prioriteit 4 — Darryl afronden of parkeren

Darryl niet blijven meetellen als volledig bewijs zolang de vaste gate ontbreekt. Kies één van twee besluiten:

- **afronden:** herhaaltest uitvoeren met Mati-vraag en broncontrole;
- **parkeren:** formeel documenteren dat de case niet beschikbaar is; Zoë blijft dan de vijfde case voor de aantalsgate.

### Prioriteit 5 — Gate-besluit nemen

Na de laatste case nemen Founder/CTO drie besluiten:

1. **Pilotdoelgroep:** wie heeft aantoonbaar behoefte aan grip, tijdwinst of ontzorging?
2. **Volgende gate-eigenaar:** wie verzamelt en beoordeelt de resterende evidence?
3. **Pilot-KPI:** welke meetbare uitkomst bepaalt GO/NO-GO?

## 4. Voorlopige KPI-gate

Mijn voorstel voor de pilotgate:

| KPI | Voorlopige norm |
|---|---|
| Technische activatie | minimaal 4 van 5 gebruikers kunnen zelfstandig inloggen en hun woning vinden |
| Begrip twee lagen | minimaal 4 van 5 kunnen WoningPaspoort en MijnHuisDossier na korte uitleg correct onderscheiden |
| Mati-vertrouwen | geen safety-incidenten; minimaal 4 van 5 herkennen dat Mati onzekerheid eerlijk benoemt |
| Concrete vervolgstap | minimaal 3 van 5 voeren of starten een relevante woningactie uit |
| Ontzorgingswaarde | minimaal 3 van 5 noemen een concrete taak die Comfortabel mag overnemen |
| Betaalbewijs | nog geen harde betaalconversie-eis; eerst kwalitatief bewijs van betaalbare ontzorging verzamelen |

Deze normen zijn een **voorstel**, geen gemeten uitkomst. Ze moeten vóór het gate-besluit door Founder/CTO worden bevestigd.

## 5. Wat we nu juist niet moeten doen

- Geen nieuw asset-leeftijdendashboard bouwen op basis van één Jose-signaal.
- Mati’s gratis quota niet blind verhogen.
- Geen brede redesign uitvoeren.
- Geen betaalclaims, korting of automatische boeking toevoegen.
- Geen positieve marktconclusie trekken uit Tamara’s feedback alleen.
- Niet meer techniek bouwen voordat de resterende gebruikersactie en ontzorgingswaarde zijn gemeten.

## 6. Fase-oordeel

**Huidige fase:** PoC — vijf gebruikerscases verzameld; technische basis bewezen; service- en commerciële gate nog open.  
**Status:** **GO naar pilot-gate review na één echte serviceverzoekmeting; nog geen GO naar brede pilotopschaling.**

De kernhypothese is nu scherper:

> Comfortabel wordt niet betaald voor alleen woninginformatie of een algemene AI-chat. De kans op waarde ontstaat wanneer betrouwbare woningdata en Mati leiden tot een concrete, begrijpelijke vervolgstap die de gebruiker tijd, onzekerheid of uitvoeringswerk bespaart.

## Beslisvraag voor Mati

**Welke beslissing kan Mati nu nemen?** Mati kan relevante openbare of dossierinformatie tonen, expliciet aangeven wat onbekend is en een passende vervolgstap voorstellen. Mati mag nog niet zelfstandig besluiten dat een gebruiker wil betalen, dat onderhoud noodzakelijk is of dat een service automatisch geboekt moet worden. De volgende productgate is daarom niet “meer AI”, maar aantonen dat Mati betrouwbaar naar een concrete ontzorgingsactie leidt.
