# Besluit — Mati-quota en noodzakelijke vervolgvraag

**Datum:** 20 september 2026  
**Aanleiding:** feedback van Jose Kuway-Hooites tijdens de PoC.  
**Status:** onderzocht; implementatie van een taakgericht quota vereist Founder/CTO-gate.

## Vastgestelde werking

De huidige Free-logica telt iedere POST naar de Mati-chat als één vraag per gebruiker, woning en kalendermaand. Dezelfde teller geldt voor de tekstchat en de fotoanalyse. De server controleert de teller vóór de AI-aanroep en blokkeert vanaf drie gebruikte vragen. De client blokkeert daarna eveneens nieuwe invoer. Er bestaat op dit moment geen taak-ID, sessie-ID of onderscheid tussen een nieuwe vraag en een logisch vervolg binnen dezelfde taak.

De huidige werking is technisch consistent met het bestaande Free-pakket, maar sluit niet aan op iedere gebruikerssituatie. Een gebruiker kan een woningvraag correct starten en vervolgens nog noodzakelijke context moeten geven, terwijl de resterende maandruimte inmiddels op is.

## FEIT, AFLEIDING en ONBEKEND

| Classificatie | Vastlegging |
|---|---|
| FEIT | De Free-limiet is drie vragen per maand per gebruiker, woning en kalendermaand. |
| FEIT | Tekstvragen en fotoanalyses gebruiken dezelfde maandteller. |
| FEIT | De server heeft geen taak- of vervolgvraagconcept. |
| FEIT | De client blokkeert nieuwe invoer zodra de teller de limiet bereikt. |
| AFLEIDING | De huidige teller is een kosten- en pakketlimiet, geen goede maat voor afgeronde gebruikerstaken. |
| AFLEIDING | Een korte noodzakelijke vervolgvraag kan dezelfde gebruikersintentie onnodig onderbreken. |
| ONBEKEND | Hoeveel berichten een gemiddelde Mati-taak werkelijk nodig heeft. |
| ONBEKEND | Of extra vervolgruimte leidt tot meer ontzorging, retentie of betaalbereidheid. |
| ONBEKEND | Welke extra AI-kosten en misbruikrisico’s ontstaan bij een ruimer taakmodel. |

## Niet doen

Het gratis quota niet blind verhogen naar vijf, tien of onbeperkt. Jose’s feedback bewijst een UX-frictie, maar nog niet welke commerciële grens of welk kostenmodel juist is. Ook geen heuristische detectie bouwen die automatisch bepaalt of een bericht “wel een vervolg” is; dat is onvoorspelbaar, lastig uit te leggen en kan de quota- en kostenbeheersing omzeilen.

## Opties voor Founder/CTO-besluit

| Optie | Werking | Kans | Risico |
|---|---|---|---|
| A. Vaste taakbundel | Eén startvraag opent tijdelijk een kleine, begrensde bundel vervolgstappen. | Duidelijke UX en voorspelbare kosten. | Vereist taakstatus en expiratiebeleid. |
| B. Vervolgvraag als aparte, zichtbare keuze | Mati toont na een antwoord “Vraag door over dit onderwerp”; één vervolgactie krijgt een apart begrensd budget. | Goed uitlegbaar en meetbaar. | Meer productlogica; kan misbruikt worden. |
| C. Free blijft strikt drie | Geen technische verandering; gebruiker moet de vraag completer formuleren of upgraden. | Laagste kosten en onderhoud. | Slechtere taakafronding en lagere ervaren waarde. |

## Voorlopig CTO-advies

Kies voor de resterende PoC nog geen optie. Meet eerst bij de resterende gebruikers:

1. bij hoeveel cases een logische vervolgvraag door de limiet wordt afgebroken;
2. of die vervolgvraag leidt tot een concretere vervolgstap of ontzorgingsverzoek;
3. of gebruikers een korte taakbundel begrijpen en vertrouwen;
4. of de benodigde extra AI-inzet commercieel past bij het pakket.

Als de gate positief is, heeft **optie B** de voorkeur voor de eerste gecontroleerde implementatie: expliciet, begrensd, meetbaar en zonder verborgen heuristiek. De server moet dan per taak een beperkte vervolgstatus vastleggen, met expiratie, auditmetadata en een harde bovengrens. Fotoanalyse blijft onder dezelfde safety- en opslagregels vallen en mag niet automatisch extra opslag of onderhoudsbesluiten activeren.

## Beslisvraag voor Mati

**Welke beslissing kan Mati nu nemen?** Mati kan vaststellen dat een gebruiker een vervolgvraag stelt binnen hetzelfde zichtbare onderwerp, maar mag daar in de huidige versie nog geen extra quota of uitzonderingsrecht aan verbinden. Mati moet de resterende ruimte eerlijk tonen, de gebruiker niet laten denken dat een taak onbeperkt door kan gaan en bij ontbrekende context een gerichte vraag stellen. Een taakgericht vervolgmodel is pas toegestaan na expliciet Founder/CTO-besluit.
