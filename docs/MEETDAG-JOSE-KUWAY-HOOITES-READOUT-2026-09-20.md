# Meetdag-readout — Jose Kuway-Hooites

**Datum:** 20 september 2026  
**Status:** PARTIAL — technische activatie en basisbegrip zijn aanwezig; vindbaarheid, concrete waarde, Mati-vervolgvragen en vertrouwen zijn nog niet voldoende aangetoond.  
**Bron:** door Patrick aangeleverde gebruikersfeedback uit de PoC.  
**Persoonsgegevens:** deze readout bevat geen e-mailadres, telefoonnummer of andere contactgegevens.

## Samenvatting

Jose kon succesvol inloggen en zag de toegevoegde woning. De gebruiker begreep na het lezen van de uitleg dat het platform uit twee gekoppelde lagen bestaat: openbare/adresgebonden woninginformatie en persoonlijke gegevens die de bewoner zelf toevoegt. De belangrijkste frictie is echter dat Jose het **WoningPaspoort niet zelfstandig kon vinden** en daardoor niet wist waar de adresgebonden gegevens geopend konden worden. Ook werd een documentactie verwacht vanuit MijnHuisDossier, terwijl die actie via een andere route zichtbaar werd.

Jose kon Mati gebruiken, maar de dialoog stopte na maximaal drie vragen terwijl een vervolgvraag over de leeftijd van de ketel nog logisch onderdeel van dezelfde hulpvraag was. Dat is een concreet signaal dat de huidige quota-/sessielogica de taak kan onderbreken voordat de gebruiker een bruikbaar antwoord krijgt.

De gebruiker ziet mogelijke waarde in een overzicht van leeftijden van woning- en huishoudelijke apparaten, maar dit is een **nieuwe hypothese**, geen bewezen featurevraag voor de gehele markt. De commerciële waarde van alleen informatie of generiek AI-advies is voor deze gebruiker laag. Waarde kan mogelijk ontstaan voor mensen die niet zelf willen uitzoeken, onderhouden of regelen, maar dat moet met meerdere gebruikers en een concrete ontzorgingsactie worden getest.

## Wat Jose aantoonbaar heeft gedaan

| Onderdeel | Status | Evidence |
|---|---|---|
| Inloggen | PASS | Inloggen ging goed. |
| Eigen woning zichtbaar | PASS | De toegevoegde woning werd getoond. |
| Twee-lagenmodel begrijpen | PASS na lezen/uitleg | Jose begreep het onderscheid tussen openbare/adresgebonden informatie en zelf ingevoerde dossierinformatie. |
| WoningPaspoort zelfstandig vinden | FAIL voor vindbaarheid | Jose vroeg waar het WoningPaspoort geopend kan worden en zag primair MijnHuisDossier. |
| MijnHuisDossier betekenis | PARTIAL | Het onderscheid werd begrepen, maar de verwachte document-/aanvulactie werd niet op de plek verwacht waar Jose die zocht. |
| Mati openen en vraag stellen | PASS | Jose stelde een inhoudelijke vraag over de ketel. |
| Mati-vervolgvragen afronden | PARTIAL | Na antwoord op de vraag over het bouwjaar volgde een logische vervolgvraag; daarna stopte de flow door de limiet van maximaal drie vragen. |
| Gebruiksgemak | PARTIAL | De basis is eenvoudig genoeg, maar routes en labels zijn niet op het mentale model van de gebruiker afgestemd. |
| Concrete huidige waarde | LOW / niet bewezen | Jose ziet op dit moment geen voldoende nut om zelf terug te komen of maandelijks te betalen. |
| Potentiële waarde ontzorging | HYPOTHESE | Jose kan zich voorstellen dat mensen zonder technische kennis of netwerk gemak waarderen; dit is nog niet als koopgedrag bewezen. |
| Vertrouwen in AI | ONBEKEND / aandachtspunt | Jose geeft een voorkeur aan voor menselijk, ervaringsgericht advies en uit zorgen over AI. Er is geen safety-incident gemeld. |
| Privacy/veiligheid | PASS voor deze test | Geen privacy- of veiligheidsincident gemeld. |

## Letterlijke kernfeedback in samenvatting

- Het WoningPaspoort is niet duidelijk vindbaar; Jose zag vooral MijnHuisDossier.
- De uitleg over twee gekoppelde lagen maakte het concept wel begrijpelijk.
- Een vraag aan Mati over de ketel werkte, maar de vervolginteractie werd door de limiet afgebroken.
- Een overzicht van leeftijden van ketel, koelkast, oven en vergelijkbare assets zou kunnen helpen bij repareren versus vervangen.
- Jose verwacht niet vanzelf terug te komen en vindt maandelijkse betaling voor zelf bijhouden of zelf opzoeken niet aantrekkelijk.
- Ontzorging kan aantrekkelijker zijn voor mensen die weinig technische kennis, tijd of netwerk hebben.
- Jose heeft een voorkeur voor menselijk advies en uit zorgen over AI en de milieubelasting daarvan.

## FEIT, AFLEIDING en ONBEKEND

| Classificatie | Vastlegging |
|---|---|
| FEIT | Jose kon inloggen en zag de eigen woning. |
| FEIT | Jose begreep het verschil tussen adresgebonden WoningPaspoort en persoonsgebonden MijnHuisDossier na de aanwezige uitleg. |
| FEIT | Jose kon het WoningPaspoort niet zelfstandig vinden. |
| FEIT | Jose kon Mati gebruiken voor een ketelvraag. |
| FEIT | De huidige Mati-limiet onderbrak een logisch vervolg op dezelfde vraag. |
| FEIT | Jose benoemt een mogelijke behoefte aan leeftijdsinformatie voor woning- en huishoudelijke assets. |
| FEIT | Jose ziet voor zichzelf onvoldoende huidige reden om terug te keren of te betalen. |
| FEIT | Jose spreekt een voorkeur uit voor menselijk/ervaringsgericht advies en benoemt zorgen over AI. |
| AFLEIDING | De huidige navigatie en terminologie koppelen WoningPaspoort en MijnHuisDossier niet snel genoeg aan de verwachting van de gebruiker. |
| AFLEIDING | Een vast maximum aantal chatberichten is mogelijk een slechte proxy voor kostenbeheersing wanneer één taak meerdere noodzakelijke vervolgstappen bevat. |
| AFLEIDING | AI moet in de UX duidelijk als hulpmiddel worden gepositioneerd, met herleidbare dossierfeiten, onzekerheid en waar nodig menselijke opvolging. |
| ONBEKEND | Of een alternatieve navigatielabeling de vindbaarheid bij meerdere gebruikers voldoende verbetert. |
| ONBEKEND | Hoeveel vervolgstappen een Mati-taak gemiddeld nodig heeft en welk quotum economisch verantwoord is. |
| ONBEKEND | Of een asset-leeftijdsoverzicht daadwerkelijk terugkeer, ontzorging of betaling verhoogt. |
| ONBEKEND | Of Jose’s AI-zorgen representatief zijn voor de overige vier meetdaggebruikers. |
| ONBEKEND | Welke menselijke opvolging Jose daadwerkelijk zou gebruiken of vertrouwen. |

## Productbesluiten voor de PoC

1. **Vindbaarheid is P1 en bewezen noodzakelijk:** maak WoningPaspoort als zelfstandige, direct zichtbare ingang herkenbaar naast MijnHuisDossier. Dit is een kleine UX-correctie, geen nieuw datamodel.
2. **Mati-quotum niet blind verhogen:** onderzoek eerst de bestaande limietlogica en meet bij de resterende gebruikers of taken door een limiet worden afgebroken. Een mogelijke oplossing is taakgebaseerde vervolgruimte of een duidelijke “ga verder”-keuze, maar pas na controle van kosten- en veiligheidsgrenzen.
3. **Asset-leeftijden parkeren als hypothese:** niet bouwen vóórdat ten minste meerdere gebruikers dezelfde behoefte noemen of een concrete reparatie/vervangingsbeslissing ermee kunnen nemen.
4. **Vertrouwen expliciet ontwerpen:** Mati moet niet doen alsof AI menselijke ervaring vervangt. Antwoorden moeten feiten, afleidingen en onbekenden scheiden, de bron/actualiteit benoemen en bij onzekerheid een menselijke of vakinhoudelijke vervolgstap geven.
5. **Geen brede AI- of dashboarduitbreiding:** de volgende test moet de bestaande ontzorgingsflow en de twee kernlagen valideren, niet meer algemene informatie toevoegen.

## Beslisvraag voor Mati

**Welke beslissing kan Mati nu nemen?** Mati kan op basis van betrouwbare gegevens bepalen of een gebruiker een concreet woningonderdeel bespreekt waarvoor een beperkte vervolgvraag nodig is. Mati mag de vraag niet afkappen voordat de noodzakelijke context voor die taak is verzameld, maar moet binnen quota- en veiligheidsgrenzen blijven. Mati moet daarbij:

- feiten, afleidingen en onbekenden zichtbaar scheiden;
- aangeven wanneer informatie uit het dossier komt en wanneer een foto, document of menselijke controle nodig is;
- geen bouwkundige goedkeuring, prijs, besparing of vervangingsbesluit claimen zonder bewijs;
- bij een relevante onderhoudsbehoefte een concrete vervolgstap of serviceverzoek aanbieden;
- menselijke expertise als passende optie respecteren in plaats van AI als vervanging te presenteren.

## Gate-status

De case blijft **PARTIAL**, niet FAIL. De technische basis en het conceptuele onderscheid zijn aangetoond. De commerciële waarde is voor deze gebruiker niet bewezen. De eerstvolgende noodzakelijke acties zijn beperkte navigatieverbetering, onderzoek naar taakgerichte Mati-vervolgruimte en verdere meting van ontzorgingswaarde bij de resterende gebruikers.
