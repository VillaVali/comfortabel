# Serviceverzoek-PoC — meetprotocol

**Datum:** 15 september 2026  
**Status:** minimale pilotflow, technisch geïmplementeerd; echte gebruikersvalidatie open

## Doel

Deze proef toetst Nicole’s expliciete waardecriterium: **neemt Comfortabel een concrete vervolgstap uit handen?** De gebruiker start vanuit een bestaand, woninggebonden onderhoudspunt en vraagt expliciet om menselijke hulp.

De proef test dus geen algemene tevredenheid over het dashboard, geen marktgrootte en geen prijsniveau. Zij test één gedragsketen: een gebruiker ziet een reëel onderhoudspunt, begrijpt de vervolgstap, vraagt hulp en verwacht daarna handmatige opvolging.

## Gebruikersflow

De gebruiker opent het tabblad **Onderhoud** bij de juiste woning. Bij een niet-afgerond onderhoudspunt staat de knop **Laat Comfortabel mij hiermee helpen**. Na openen van het formulier kiest de gebruiker een contactvoorkeur en kan optioneel maximaal 500 tekens toelichting geven. Na expliciete bevestiging verschijnt uitsluitend de boodschap dat het verzoek is ontvangen en dat Comfortabel de vervolgstap handmatig doorneemt.

Er wordt niets automatisch ingepland. De flow belooft geen offerte, besparing, vakmanbeschikbaarheid, responstijd of resultaat. Het verzoek is gekoppeld aan de geselecteerde woning en het geselecteerde onderhoudspunt.

## Technische en privacygrenzen

De server controleert sessie, woningtoegang en de relatie tussen onderhoudspunt en woning. Afgeronde onderhoudspunten accepteren geen hulpverzoek. Een actief verzoek voor dezelfde gebruiker, woning en melding wordt niet dubbel aangemaakt. De database bewaart alleen noodzakelijke metadata: woning, onderhoudspunt, aanvrager, contactvoorkeur, optionele toelichting, status en timestamps.

De auditlog registreert de creatie zonder de volledige toelichting of persoonsgegevens te dupliceren. Een interne notificatie bevat alleen de onderhoudspuntreferentie, het verzoek-ID en de gekozen contactvoorkeur. De afhandeling na ontvangst blijft handmatig.

## Meetvragen

Vraag na de actie, zonder de gebruiker naar een gewenste uitkomst te sturen:

| Vraag | Vastlegging |
|---|---|
| Wat dacht je dat deze knop zou doen? | Letterlijk antwoord; FEIT |
| Was duidelijk dat er niets automatisch werd ingepland? | Ja/nee + toelichting |
| Zou je Comfortabel deze vervolgstap laten oppakken? | Ja/nee/twijfel |
| Heeft dit je daadwerkelijk werk uit handen genomen? | Ja/nee/nog niet |
| Zou je hiervoor terugkomen? | Ja/nee/alleen onder voorwaarde |
| Welke opvolging verwacht je nu? | Letterlijk antwoord; geen belofte toevoegen |

## Positieve aanwijzing

Er is een positieve aanwijzing wanneer de gebruiker de betekenis van de knop zelfstandig begrijpt, het verzoek bewust bevestigt en achteraf benoemt dat Comfortabel een concrete vervolgstap uit handen neemt. Eén klik zonder begrip is geen bewijs van waarde.

## Stopregels

Stop de test bij een verkeerde woning, een niet-bestaand of afgerond onderhoudspunt, een dubbele indiening die niet netjes wordt afgehandeld, een privacyfout, een automatische boekingssuggestie of een belofte over kostenbesparing, offerte of uitvoeringsdatum die niet is onderbouwd.

## Welke beslissing kan Mati nu nemen?

Mati kan bij een betrouwbaar, bestaand onderhoudspunt de optie tonen om menselijke hulp aan te vragen. Mati mag niet zelfstandig een serviceverzoek versturen, een onderhoudsactie boeken, financiële voordelen berekenen of een resultaat beloven. De gebruiker moet altijd expliciet bevestigen.
