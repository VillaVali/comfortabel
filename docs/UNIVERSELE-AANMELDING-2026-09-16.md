# Universele aanmelding — PoC, pilot en structurele instroom

## Oordeel

Ja: Comfortabel had al een serieus aanmeldformulier. De route `/founding-100` bevatte al server-side validatie, honeypot-spambeveiliging, database-leadopslag, expliciete toestemming, UTM- en referrer-attributie, bevestigingsmail, interne notificatie en auditlogging. Daarmee was de technische basis geschikt voor schaalbare instroom.

De beperking zat vooral in de positionering. Het formulier was zichtbaar als een Founding 100-pilotformulier en was vanaf de homepage niet de logische eerste stap. Daarnaast is `/registreren` een account-aanmaakflow en geen intake- of leadformulier. Die twee doelen moeten niet worden samengevoegd.

## Besluit

De bestaande Founding 100-flow is hergebruikt als technische basis voor één algemene route: `/aanmelden`. De oude routes blijven werken voor bestaande links en campagnes. De algemene route gebruikt dezelfde datadefinitie en servervalidatie; er is geen tweede leadtabel en geen parallel opslagmodel geïntroduceerd.

De homepage verwijst nu primair naar **Krijg grip op uw woning**. De aanmeldpagina gebruikt de kernbelofte:

> **Krijg grip op je woning.**
>
> Meld je aan en ontdek wat er over jouw woning bekend is, wat aandacht verdient en welke vervolgstap logisch is.

De formulierknop luidt **Start mijn aanmelding**. Deze copy maakt geen onbewezen belofte over besparing, automatische opvolging, korting of directe toegang tot een betaald pakket.

## Eén formulier, drie gebruiksfasen

| Fase | Gebruik van dezelfde flow | Wat verschilt |
|---|---|---|
| PoC | Handmatige testinstroom en eerste woningdata | Campagne- of testcontext via bericht/UTM |
| Pilot | Instroom van echte gebruikers en meetdagdeelnemers | Pilotcopy of campagne-UTM, zonder nieuw datamodel |
| Structureel | Doorlopende publieke aanmelding | Bron, campagne, opvolging en leadstatus; formuliercontract blijft gelijk |

De technische leadvelden blijven minimaal en doelgericht: naam, e-mail, telefoon, postcode, bericht, noodzakelijke privacy- en contacttoestemming, optionele marketingtoestemming en attributie. De postcode blijft optioneel omdat de eerste aanmelding ook zonder volledig adres kan plaatsvinden; woningkoppeling volgt pas wanneer dat proces expliciet en betrouwbaar wordt uitgevoerd.

## Operationele grens

De aanmelding is geen automatische woningactivatie en geen automatische verkoopbelofte. Na ontvangst volgt menselijke of geautomatiseerde vervolgregie volgens de actieve pilot- of bedrijfsprocedure. De bestaande privacy-, audit- en notificatiegrenzen blijven leidend.

## Technische validatie

De algemene route `/aanmelden` en `/aanmelden/bedankt` zijn visueel gecontroleerd op mobiel. Typecheck, de bestaande Founding 100-regressiesuite en productiebuild zijn geslaagd. Een volledige regressierun blijft onderdeel van de checkpointcontrole.

## Vervolgmeting

De volgende meetvraag is niet alleen of iemand het formulier invult, maar waarom. Registreer per instroombron of de gebruiker zich aanmeldt voor inzicht, een persoonlijke start, hulp bij een onderhoudspunt of een andere concrete vervolgstap. Dat maakt latere conversie- en retentieanalyse betekenisvoller dan alleen het aantal leads.
