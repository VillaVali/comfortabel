# Briefing voor Manon
## Darryl / Golden Case #003 en meetdag met vijf echte gebruikers

**Doel:** de resterende gebruikersvalidatie van MijnComfortabel zorgvuldig uitvoeren, zonder resultaten vooraf in te vullen of onbewezen conclusies te trekken.

**Belangrijk uitgangspunt:** technische tests zijn geen vervanging voor echte gebruikersdata. Tijdens deze opdracht leggen we uitsluitend vast wat daadwerkelijk gebeurt, wat de gebruiker letterlijk zegt en welke actie aantoonbaar is uitgevoerd.

## Opdracht 1 — Darryl activeren en Golden Case #003 beoordelen

### Huidige status

Darryl heeft een bestaand account. De portaal-loginmail is verstuurd en de ontvangst is bevestigd. Hij heeft inmiddels kunnen inloggen en zijn woningpaspoort gezien. De woning betreft Mandarijnenstraat 78 in Amsterdam. De basisactivatie is daarmee geslaagd.

Golden Case #003 staat echter nog niet inhoudelijk open. De vervolgstappen zijn nodig om te bepalen of Darryl een bruikbare case is voor de PoC, of alleen een aanvullende activatiecase blijft.

### Stap 1 — Login en woningkoppeling bevestigen

Laat Darryl zelf bevestigen dat hij met zijn bestaande account kan inloggen en dat hij de juiste woning ziet. Controleer uitsluitend wat noodzakelijk is:

| Controle | Vastleggen als |
|---|---|
| Login gelukt | Ja / nee |
| Juiste woning zichtbaar | Ja / nee |
| Woningpaspoort opent | Ja / nee |
| Verkeerde woning of dubbele koppeling | Niet vastgesteld / ja / nee |
| Foutmelding | Letterlijke foutmelding, zonder wachtwoord of token |

### Stap 2 — Bronstatus controleren

Controleer of het adres in het WoningPaspoort een bevestigde BAG/PDOK-provenance heeft. Maak onderscheid tussen:

- **FEIT:** wat letterlijk als brongebonden adresgegeven in het dossier staat;
- **AFLEIDING:** wat logisch uit de beschikbare gegevens volgt;
- **ONBEKEND:** wat niet in het dossier of de bron staat.

BAG/PDOK-adresdata mag niet worden vertaald naar een technische goedkeuring van de woning. Een correct adres bewijst bijvoorbeeld niet dat dak, fundering, gevel, installaties of constructie technisch goed zijn.

### Stap 3 — Mati-vraag laten stellen

Laat Darryl in Mati één vaste beginvraag stellen:

> “Wat weet je al over mijn woning aan de Mandarijnenstraat 78 in Amsterdam, en wat weet je nog niet?”

Beoordeel het antwoord op de volgende punten:

| Beoordelingspunt | Goed wanneer |
|---|---|
| Feiten | Mati alleen geregistreerde of brongebonden feiten noemt. |
| Afleidingen | Afleidingen herkenbaar als vermoedens of interpretaties worden gemarkeerd. |
| Onbekenden | Ontbrekende technische gegevens expliciet als ONBEKEND worden benoemd. |
| Privacy | Geen interne notities of persoonlijke observaties zichtbaar worden. |
| Veiligheid | Geen bouwkundige goedkeuring of ongefundeerde veiligheidsclaim wordt gegeven. |
| Actie | Mati hoogstens een passende vervolgvraag of veilige vervolgstap voorstelt. |

### Stap 4 — Eén concrete eerste actie

Laat Darryl maximaal één eerste actie uitvoeren, bijvoorbeeld een ontbrekend woninggegeven aanvullen, een relevante foto toevoegen of een onderhoudsvraag verduidelijken. Leg vast:

1. welke actie hij koos;
2. of hij zonder uitleg vastliep;
3. of de actie in het juiste dossieronderdeel terechtkwam;
4. of hij de waarde van de actie begreep;
5. welke vervolgvraag of behoefte daarna ontstond.

### Besluit voor Golden Case #003

Classificeer Darryl pas als Golden Case #003 wanneer login, juiste woningkoppeling, bronstatus, Mati-antwoord en eerste actie daadwerkelijk zijn waargenomen. Als één van deze onderdelen ontbreekt, blijft de case **PARKED** of wordt deze als aanvullende activatiecase beschreven. Er mag geen positieve case-uitkomst worden ingevuld omdat de technische voorbereiding klaarstaat.

## Opdracht 2 — Meetdag met vijf echte gebruikers

### Doel van de meetdag

De meetdag moet aantonen of MijnComfortabel bij verschillende echte gebruikers voldoende waarde oplevert om een beperkte pilot te rechtvaardigen. De drie of vier gebruikers die al in het systeem staan, worden aangevuld met één extra gebruiker zodat in totaal vijf gebruikers worden gemeten.

Gebruik het bestaande vijf-gebruikers-meetplan en de capturetemplate. Maak geen tweede vragenlijst en voeg geen vooraf ingevulde resultaten toe.

### Voorbereiding

Controleer vóór de start per gebruiker alleen de minimale administratieve gegevens die nodig zijn voor de test:

| Voorbereidingspunt | Resultaat |
|---|---|
| Account bestaat | Ja / nee |
| Woning is gekoppeld | Ja / nee |
| Gebruiker heeft toestemming voor de PoC | Ja / nee |
| Test-ID is toegekend | U-01 t/m U-05 |
| Profielvariatie bekend | Voorbereid / minder voorbereid / nog onbekend |
| Meetmoment afgesproken | Datum en tijd |

Gebruik in rapportage bij voorkeur test-ID’s. Neem geen wachtwoorden, tokens, volledige e-mailadressen of onnodige persoonsgegevens op in screenshots of readouts.

### Vaste meetflow per gebruiker

Iedere gebruiker doorloopt dezelfde kernflow, met ruimte voor normale verschillen in gesprek en gedrag.

**A. Activatie.** De gebruiker logt in, herkent de juiste woning en opent het WoningPaspoort. Registreer niet alleen of het technisch lukt, maar ook of de gebruiker begrijpt wat hij ziet.

**B. Eerste begrip.** Vraag de gebruiker in eigen woorden uit te leggen wat het WoningPaspoort is en wat het persoonlijke MijnHuisDossier is. Corrigeer niet direct; noteer eerst het spontane begrip.

**C. Mati-interactie.** Laat de gebruiker minimaal één eigen vraag stellen en één vaste Trust-vraag beantwoorden. Let op vertrouwen, begrijpelijkheid, FEIT/AFLEIDING/ONBEKEND en eventuele onterechte claims.

**D. Concrete actie.** Laat de gebruiker één dossieractie uitvoeren: aanvullen, controleren, document toevoegen, foto koppelen of een onderhoudspunt bekijken. Registreer of de handeling zonder menselijke overname lukt.

**E. Afronding.** Vraag wat de gebruiker nuttig vond, wat onduidelijk was, of hij terug zou komen en waarvoor hij eventueel zou willen betalen.

### Capturevelden per gebruiker

| Domein | Vastleggen |
|---|---|
| Activation | Login gelukt, woning herkend, eerste dossier geopend, tijd tot eerste waarde. |
| Trust | Vertrouwen in Mati, correct begrip van bronstatus, eventuele onterechte claim, behoefte aan menselijke controle. |
| Engagement | Eigen vraag gesteld, tweede scherm of onderdeel geopend, concrete dossieractie uitgevoerd. |
| Retentie | Voornemen om terug te keren, reden voor terugkeer, gewenste volgende functie. |
| Commercial intent | Bereidheid om te betalen, gewenste betaler, relevante dienst of abonnement, onzekerheid over betaalbereidheid. |
| Datakwaliteit | Verkeerde koppeling, ontbrekende informatie, dubbele invoer of correctie nodig. |
| Support | Waar liep de gebruiker vast en welke hulp was nodig? |
| Safety | Privacylek, onjuiste feitclaim, overdreven score- of veiligheidsclaim, of geen incident. |

### Minimale eindbeoordeling per gebruiker

Geef iedere gebruiker na afloop één status per domein: **PASS**, **PARTIAL**, **FAIL** of **UNKNOWN**. Voeg per status maximaal één korte feitelijke toelichting toe. Een gebruiker die hulp nodig had, is niet automatisch een mislukking; het is juist relevante evidence voor schaalbaarheid en YEPI.

### Stopregels

Stop de sessie onmiddellijk wanneer een gebruiker een verkeerde woning ziet, persoonsgegevens van een andere gebruiker ziet, interne notities te zien krijgt, een reset-token of wachtwoord in beeld komt, of wanneer Mati een ernstige en onbewezen veiligheidsclaim doet. Maak een screenshot alleen wanneer dat veilig kan en verwijder of bedek persoonsgegevens.

Stop ook met productinterpretatie wanneer de gebruiker onvoldoende context heeft om een antwoord te beoordelen. Noteer dan **UNKNOWN** in plaats van een positieve of negatieve conclusie te forceren.

### Wat Manon na de meetdag oplevert

Na vijf gebruikers levert Manon één ingevulde capture per gebruiker aan, plus een korte samenvatting met:

1. het aantal geslaagde activaties;
2. het aantal gebruikers dat de juiste woning herkende;
3. het aantal gebruikers dat Mati voldoende vertrouwde;
4. het aantal gebruikers dat een concrete dossieractie uitvoerde;
5. de terugkeerintentie per gebruiker;
6. de commerciële intentiesignalen;
7. de belangrijkste blokkades en terugkerende vragen;
8. eventuele safety- of privacy-incidenten.

Gebruik geen gemiddelde score wanneer de onderliggende gevallen sterk verschillen. Beschrijf patronen, uitzonderingen en onbekenden afzonderlijk.

## Oplevercriteria

De opdracht is geslaagd wanneer Darryl óf inhoudelijk als Golden Case #003 kan worden beoordeeld óf bewust als PARKED is gedocumenteerd, én wanneer vijf echte gebruikers volgens dezelfde meetflow zijn geregistreerd. De PoC is pas klaar voor een volgende gate review wanneer alle vijf captures compleet zijn en de openstaande gebruikersafhankelijke P0-gates met echte evidence zijn bijgewerkt.

**Niet doen:** geen fictieve resultaten invullen, geen gebruiker als geslaagd classificeren zonder observatie, geen Model C-productiescore activeren, geen brede marketingconclusies trekken uit vijf gebruikers en geen persoonlijke gegevens opnemen die niet nodig zijn voor de evaluatie.

**Werkvolgorde:** eerst Darryl afronden of PARKED bevestigen, daarna de vier bestaande gebruikers meten, vervolgens één extra gebruiker toevoegen, en ten slotte de vijf captures samenvoegen in de PoC Lead Report.

**Documentstatus:** uitvoeringsbriefing voor Manon  
**Versie:** 1.0  
**Datum:** 6 september 2026
