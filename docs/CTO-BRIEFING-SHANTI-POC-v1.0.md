# CTO-briefing — MijnComfortabel PoC

**Voor:** CTO Shanti  
**Datum:** 5 september 2026  
**Status:** technische PoC in validatiefase  
**Bespreekdoel:** besluit over de resterende PoC, pilotdoelgroep, eigenaarschap en KPI

## 1. Executive summary

MijnComfortabel is niet meer alleen een concept. De kern van het platform werkt: een woningpaspoort, klantportaal, inspecties, onderhoudsdossier, documentopslag, brongebonden Mati-antwoorden, PDOK/BAG-adresvalidatie en een auditbare onderhoudsflywheel zijn operationeel getest.

De PoC heeft tegelijk aangetoond dat **betrouwbaarheid en datakwaliteit belangrijker zijn dan extra schermen**. Golden Case #001 bewees de best-case flow bij een goed voorbereide klant. Golden Case #002 bewees dat het systeem ook moet omgaan met incomplete context, een hoge inspectiescore bij beperkte dossierdekking en het risico dat interne observaties in klanttekst terechtkomen. Die Trust Layer-problemen zijn technisch aangescherpt en menselijk gecontroleerd.

De belangrijkste open blokkade is nu niet de softwarebasis, maar de **echte pilotvariatie**. Darryl van Duivenboorde aan de Mansarijnenstraat 78 in Amsterdam is een kandidaat voor Golden Case #003, maar had nog geen werkende portaaltoegang. De activatieflow is technisch verbeterd: bestaande accounts ontvangen voortaan een portaal-loginlink in plaats van een registratie-link die op een bestaand e-mailadres faalt. De echte mail, login en klantvalidatie moeten nog plaatsvinden.

> **Hoofdadvies:** rond de PoC af met minimaal één tot drie aanvullende, echte klantcases voordat Model C of bredere AI-automatisering klantzichtbaar of scorebepalend wordt.

## 2. Wat is aantoonbaar bewezen?

| Onderdeel | Bewijsstatus | CTO-interpretatie |
|---|---|---|
| Woningpaspoort | Werkend en adresgebonden | Goede basis voor één digitale identiteit per woning |
| 0-meting | Eenmalige flow werkt; na afronding schakelt de UI naar Inspecties | UX-regel is nu logisch en getest |
| PDOK/BAG | Adresbron en expliciete bevestiging zijn verwerkt | Adresidentiteit is betrouwbaar vast te leggen; technische kwaliteit volgt hier niet automatisch uit |
| Mati Trust Layer | Golden Case #001 en #002 plus menselijke hercontrole | Formuleringen over ontbrekende meldingen zijn nu brongebonden en terughoudend |
| Privacyprojectie | Interne observaties worden uit klantcontext verwijderd | Kritieke AVG- en vertrouwensmaatregel is aanwezig |
| Onderhoudsflywheel | Van in behandeling naar gepland, uitgevoerd en afgerond met datum, bewijs en audit | Sterke basis voor retentie en toekomstige service-omzet |
| Model C | Offline referentieberekening met broncontext en scorevergelijking | Nog geen productiescore; eerst meer echte cases nodig |
| E-mail en resetflow | Resend, resetprivacy en tokenrotatie zijn getest | Operationele basis voor pilotcommunicatie is bruikbaar |
| Technische kwaliteit | 175 tests groen, 1 opt-in providercheck overgeslagen, typecheck en build geslaagd | Codebasis is stabiel genoeg voor gecontroleerde vervolgpilot |

## 3. Wat is nog niet bewezen?

De PoC bewijst nog niet dat MijnComfortabel bij een representatieve groep klanten consequent wordt gebruikt. De huidige cases zijn inhoudelijk waardevol, maar niet voldoende om adoptie, retentie, betalingsbereidheid of de foutmarge van Model C statistisch te beoordelen.

Ook is de volledige vóór/na-meting van YEPI verify-before-ask nog niet reproduceerbaar afgerond. De huidige resultaten tonen positieve voorbeelden, maar zijn geen bewijs dat elke toekomstige woning, broncombinatie of klantvraag veilig wordt afgehandeld.

Darryl kan precies daarom waardevol zijn. Hij kan aantonen of de activatieflow, portaaltoegang en eerste gebruikservaring ook bij een minder voorbereide of anders georganiseerde klant werken. Zolang hij niet kan inloggen, is hij nog geen volwaardige Golden Case; hij is een **activatiecase met potentiële Golden Case-waarde**.

## 4. Aanbevolen vervolgstappen

### Stap 1 — Darryl activeren

Wanneer Darryl beschikbaar is, wordt één nieuwe portaaltoegangsmail verstuurd. Daarna wordt gecontroleerd of de mail aankomt, of de login werkt en of Mansarijnenstraat 78 correct aan zijn account zichtbaar is. Er wordt geen nieuw account aangemaakt als er al een bestaand account is.

### Stap 2 — Read-only nulmeting van Darryl

Na login worden woningtype, bouwjaar, dossiercompleetheid, adresprovenance, inspectiestatus, onderhoudspunten en klantgerichte Mati-context gecontroleerd. Er worden geen waarden ingevuld om de case “compleet” te maken. Ontbrekende gegevens blijven ONBEKEND.

### Stap 3 — Caseclassificatie

Darryl wordt Golden Case #003 wanneer hij aantoonbaar nieuwe variatie toevoegt in klantbetrokkenheid, woningtype, dossierkwaliteit, bronstatus, onderhoudscontext of activatiegedrag. Als hij vooral dezelfde patronen herhaalt of de data te dun blijft, wordt hij als aanvullende pilotcase geregistreerd.

### Stap 4 — Twee extra pilotcases toevoegen

Daarna zijn minimaal twee extra woningen wenselijk. De selectie moet niet alleen uit goed voorbereide klanten bestaan. Eén case mag rijk zijn, één case incompleet en één case moet bij voorkeur een ander woningtype, abonnement of onderhoudspatroon vertegenwoordigen.

### Stap 5 — CTO-gate uitvoeren

Na de aanvullende cases worden Trust Layer, datacompleetheid, bronkwaliteit, Mati-vragen, onderhoudsacties en herhaald klantgebruik in één readout beoordeeld. Pas daarna volgt een besluit over beperkte pilotzichtbaarheid van Model C.

## 5. Voorgestelde pilot-KPI’s

De primaire KPI moet niet het aantal aangemaakte accounts zijn. Een account zegt nog niets over waarde. De aanbevolen primaire KPI is:

> **Percentage pilotklanten dat binnen 30 dagen minimaal twee keer terugkeert naar het woningdossier en ten minste één concrete dossier-, inspectie- of onderhoudsactie uitvoert.**

| KPI | Waarom relevant | Voorlopige acceptatie-indicatie |
|---|---|---:|
| Werkende activatie | Meet of klanten werkelijk binnenkomen | 90% van de geselecteerde accounts |
| Eerste waarde-actie | Meet of de klant iets met het dossier doet | 70% binnen 14 dagen |
| Herhaald gebruik | Meet retentiepotentieel | 60% keert minimaal tweemaal terug binnen 30 dagen |
| Mati-veiligheid | Meet Trust Layer-risico | 0 kritieke ongefundeerde veiligheidsclaims |
| Datakwaliteit | Meet bruikbaarheid van het paspoort | 100% van gemeten velden heeft bronstatus of ONBEKEND-label |
| Onderhoudsdoorloop | Meet operationele waarde | Minimaal één echte lifecycle-case volledig traceerbaar |

De percentages zijn **pilot-doelwaarden**, geen gemeten uitkomsten. Ze moeten na overleg met Shanti worden bevestigd of aangepast.

## 6. Indicatie resterende PoC-duur

De technische kern is gereed genoeg voor een gecontroleerde vervolgfase. De resterende duur wordt vooral bepaald door klantbeschikbaarheid, niet door programmeerwerk.

| Scenario | Doorlooptijd vanaf Darryl-start | Inhoud | Resultaat |
|---|---:|---|---|
| Snel | 2–3 weken | Darryl plus twee aanvullende cases, beperkte hercontrole en CTO-review | Voorlopig pilotbesluit met voldoende richting |
| Normaal | 4–6 weken | Darryl plus vier tot zeven aanvullende cases, herhaalde Trust-/datametingen en gebruiks-KPI’s | Betrouwbare beslissing over beperkte pilotopschaling |
| Vertraagd | 8–12 weken | Moeizame activatie, ontbrekende klantdata, herhaalde fixes en extra cases | Sterker bewijs, maar latere commerciële beslissing |

Mijn realistische inschatting is **vier tot zes weken** voor een verantwoord PoC-eindbesluit, gerekend vanaf het moment dat Darryl daadwerkelijk toegang heeft en de volgende pilotklanten beschikbaar zijn. Een besluit binnen één week zou vooral een technisch besluit zijn, geen gevalideerd markt- of Trust Layer-besluit.

## 7. Indicatie van de slagingskans

De onderstaande kansen zijn geen statistische voorspellingen. Er zijn nog te weinig onafhankelijke cases om een betrouwbaar percentage uit historische data te berekenen. Het zijn bestuurlijke kansbandbreedtes op basis van de huidige technische staat, de twee uitgewerkte Golden Cases en de nog open klantafhankelijkheden.

| Beslissingslaag | Huidige indicatie | Waarom niet hoger of lager? |
|---|---:|---|
| Technische afronding van de resterende PoC | **80–90%** | De kernsoftware, tests, Trust Layer en onderhoudsflywheel werken. De belangrijkste onzekerheid is klanttoegang en beschikbaarheid. |
| Succesvolle pilotvalidatie met 5–10 woningen | **55–70%** | De basis is sterk, maar herhaald klantgebruik, variatie in klanttypen en KPI-resultaten zijn nog niet bewezen. |
| Verantwoord besluit voor beperkte Model C-pilotweergave | **50–65%** | Technisch haalbaar, maar afhankelijk van aanvullende cases, bronkwaliteit en menselijke safety-review. |
| Commerciële opschaling naar terugkerende omzet | **30–50%** | Er is een plausibele waardepropositie, maar betalingsbereidheid, retentie en acquisitiekosten zijn nog niet gemeten. |

De kans op een goede uitkomst stijgt vooral wanneer Darryl daadwerkelijk wordt geactiveerd, er minimaal twee extra niet-georganiseerde klanten worden toegevoegd, de primaire KPI vooraf wordt vastgelegd en iedere case dezelfde Trust- en datakwaliteitscontrole doorloopt. De kans daalt wanneer de PoC vooral wordt beoordeeld op demo-indruk, wanneer ontbrekende data wordt ingevuld om dossiers mooier te laten lijken of wanneer Model C te vroeg als algemene woningkwaliteitsscore wordt gepresenteerd.

Mijn samenvattende inschatting is daarom: **hoge kans dat we de technische PoC verantwoord kunnen afronden, middelmatige kans dat de pilot al direct sterke marktvalidatie oplevert, en nog onvoldoende bewijs voor een commerciële opschalingsclaim**. Dat is geen negatief oordeel; het is precies de reden om de volgende vier tot zes weken op echte klantvariatie en meetbaar herhaald gebruik te richten.

## 8. Wat nog niet doen

Model C moet voorlopig offline blijven. Het mag verschillen met de bestaande inspectiescore tonen, maar mag de bestaande score niet overschrijven en mag niet als algemene woningkwaliteit worden gepresenteerd.

Ook moet er nog geen brede automatische onderhoudsaanbeveling worden uitgerold zonder bronstatus, eigenaarschap, evidence en duidelijke menselijke verantwoordelijkheid. Mati mag signaleren, samenvatten en vervolgvragen stellen; Mati mag een bouwkundige veiligheid of onderhoudsafsluiting niet zelfstandig goedkeuren.

## 9. Besluiten voor Shanti

Het overleg hoeft slechts vier besluiten op te leveren:

| Beslispunt | Voorstel |
|---|---|
| Pilotdoelgroep | 5–10 woningen met bewust verschillende klantbetrokkenheid en dossierkwaliteit |
| Eigenaar eerstvolgende gate | Eén benoemde productowner/CTO-owner die de case-readouts en KPI’s bewaakt |
| Primaire KPI | Herhaald gebruik plus minimaal één concrete dossier-, inspectie- of onderhoudsactie binnen 30 dagen |
| Model C-status | Offline-only totdat aanvullende cases en menselijke safety-review positief zijn |

Na dit overleg moeten eigenaar, deadline en eerstvolgende case schriftelijk worden vastgelegd. Zonder eigenaar wordt de PoC een verzameling goede testen zonder besliskracht.

## 10. Mijn vervolgstappen als CTO-assistent

Ik wacht niet op nieuwe brede featurewensen voordat de activatie- en pilotgate is afgerond. De directe volgorde is: Darryl veilig toegang geven zodra hij beschikbaar is, zijn dossier read-only beoordelen, de case classificeren, aanvullende cases selecteren, de vaste KPI-set toepassen en daarna de CTO-readout actualiseren.

Pas na een positief besluit over die gate adviseer ik verdere implementatie van Model C in een beperkte pilotweergave, uitbreiding van public-data-bronnen of geautomatiseerde onderhoudsnotificaties.

## 11. Gewenste uitkomst van het CTO-overleg

Het gewenste resultaat is geen algemene goedkeuring van “het platform”. Het gewenste resultaat is een klein, controleerbaar besluit: **welke klanten testen we, wie bewaakt de gate, welke KPI bepaalt succes en wanneer nemen we het volgende besluit?**

Dat sluit aan op de platformvisie van Comfortabel: eerst een betrouwbare digitale identiteit van de woning en bewoner, vervolgens Mati als brongebonden AI-huisconciërge, en pas daarna verdere schaalvergroting en terugkerende automatisering.
