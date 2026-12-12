# Eenvoudige uitleg voor overleg met CTO Shanti

**Datum:** 5 september 2026  
**Onderwerp:** Waar staan we met de PoC, wat moet nog gebeuren en wat is de slagingskans?

## Kort antwoord

De software werkt op technisch niveau goed genoeg om met echte klanten verder te testen. We zijn alleen nog niet klaar om te zeggen dat het concept commercieel bewezen is. Daarvoor hebben we meer verschillende klanten nodig die het portaal echt gebruiken.

De belangrijkste volgende stap is daarom niet meteen een nieuwe grote functie bouwen. De belangrijkste stap is controleren of meerdere echte klanten:

1. kunnen inloggen;
2. hun woningpaspoort begrijpen;
3. minimaal één actie uitvoeren;
4. later terugkomen;
5. Mati veilig en betrouwbaar vinden.

## Staat er bestuurlijke informatie op de website?

**Nee.** Ik heb de publieke website gecontroleerd op `https://comfortabel.manus.space/` en de abonnementenpagina op `https://comfortabel.manus.space/abonnementen`.

Daar staat alleen algemene publieksinformatie, zoals:

| Staat wel op de website | Staat niet op de website |
|---|---|
| Uitleg over MijnComfortabel | CTO-briefing |
| Woningpaspoort en onderhoudsbeheer | Interne roadmap |
| Abonnementen en prijzen | Golden Case-readouts |
| Algemene uitleg over de Woning Score | Model C-besluit |
| Algemene FAQ en contact-/loginroutes | Interne slagingskansen |

De interne documenten staan in de projectdocumentatie. Ze zijn niet automatisch zichtbaar voor websitebezoekers.

## Wat is al gelukt?

| Onderdeel | Betekenis in gewone taal |
|---|---|
| Woningpaspoort | De woning kan als digitaal dossier worden vastgelegd. |
| 0-meting | De eerste registratie werkt. Na afronding heet de vervolgtab Inspecties. |
| PDOK/BAG | Het officiële adres kan worden gecontroleerd en aan de woning worden gekoppeld. |
| Mati | Mati kan onderscheid maken tussen feit, afleiding en onbekend. |
| Privacy | Interne opmerkingen over een klant worden niet aan die klant getoond. |
| Onderhoud | Een melding kan door de stappen in behandeling, gepland, uitgevoerd en afgerond gaan. |
| Bewijs | Een foto, datum en uitvoerder kunnen aan een afgeronde onderhoudsactie worden gekoppeld. |
| Model C | Er is een nieuwe scoreberekening, maar die draait voorlopig alleen offline. |
| Techniek | De laatste volledige controle had 175 groene tests, met één opt-in externe providercheck overgeslagen. |

## Wat moet nog gebeuren?

Darryl van Duivenboorde aan de Mansarijnenstraat 78 in Amsterdam is een mogelijke derde case. Hij heeft al een account, maar kreeg nog geen bruikbare portaaltoegang. Dat probleem is technisch opgelost: bestaande accounts krijgen nu een loginlink in plaats van een registratie-link.

De echte mail is nog niet verstuurd omdat Darryl sliep. Zodra hij beschikbaar is, moeten we controleren of de mail aankomt, of hij kan inloggen en of zijn woningpaspoort goed zichtbaar is. Pas daarna beslissen we of hij Golden Case #003 wordt.

Daarna hebben we bij voorkeur nog twee tot zeven andere woningen nodig met verschillende soorten klanten en verschillende hoeveelheden beschikbare woningdata. Anders testen we vooral ons systeem met uitzonderlijk nette of bekende dossiers.

## Mijn aanbevolen volgorde

### Eerst: Darryl toegang geven

Verstuur één veilige portaal-loginmail zodra Darryl beschikbaar is. Controleer daarna de aflevering en zijn eerste login.

### Daarna: drie tot tien woningen testen

Gebruik dezelfde controle bij meerdere woningen. Vul ontbrekende gegevens niet automatisch in om een mooier resultaat te krijgen. Onbekende gegevens blijven onbekend.

### Daarna: succes meten

De belangrijkste pilotvraag is niet hoeveel accounts zijn aangemaakt. De belangrijkste vraag is hoeveel klanten het dossier echt gebruiken.

Mijn voorgestelde hoofd-KPI is:

> **Het percentage klanten dat binnen 30 dagen minimaal twee keer terugkomt en ten minste één concrete dossier-, inspectie- of onderhoudsactie uitvoert.**

### Pas daarna: Model C beoordelen

Model C blijft voorlopig een interne referentieberekening. De huidige Woning Score wordt niet vervangen. Model C wordt pas klantzichtbaar als meerdere echte cases aantonen dat de berekening begrijpelijk, brongebonden en veilig is.

## Hoe lang duurt de resterende PoC?

De resterende duur hangt vooral af van de beschikbaarheid van klanten.

| Scenario | Verwachte duur vanaf Darryls start | Wat betekent dit? |
|---|---:|---|
| Snel | 2–3 weken | Darryl en twee andere klanten werken snel mee. |
| Normaal | 4–6 weken | Darryl plus vier tot zeven aanvullende woningen worden gecontroleerd. |
| Vertraagd | 8–12 weken | Er zijn problemen met toegang, ontbrekende data of klantbeschikbaarheid. |

Mijn meest realistische inschatting is **vier tot zes weken** voor een verantwoord PoC-besluit. Eén week is genoeg voor een technische demo, maar niet voor een betrouwbare uitspraak over klantwaarde, retentie of commerciële haalbaarheid.

## Indicatie van de slagingskans

Dit zijn geen wetenschappelijke percentages. Het zijn werkinschattingen op basis van wat nu technisch is gebouwd en wat nog niet met genoeg echte klanten is bewezen.

| Vraag | Indicatieve kans | Uitleg |
|---|---:|---|
| Kunnen we de technische PoC afronden? | **80–90%** | De software, tests, Trust Layer en onderhoudsflywheel werken al. |
| Lukt een goede pilot met 5–10 woningen? | **55–70%** | Klantactivatie, herhaald gebruik en klantvariatie moeten nog worden bewezen. |
| Kunnen we Model C beperkt aan klanten tonen? | **50–65%** | Dat hangt af van extra cases en een menselijke safety-review. |
| Is commerciële opschaling al bewezen? | **30–50%** | Betalingsbereidheid, retentie en acquisitiekosten zijn nog niet gemeten. |

Mijn eerlijke conclusie is daarom:

> **De kans is groot dat we de technische PoC goed kunnen afronden. De kans op sterke pilotvalidatie is middelmatig. Voor commerciële opschaling hebben we nog onvoldoende bewijs.**

## Wat moet Shanti beslissen?

Het overleg met Shanti hoeft niet ingewikkeld te zijn. We hebben vier concrete besluiten nodig:

| Besluit | Aanbeveling |
|---|---|
| Welke klanten testen we? | 5–10 woningen met verschillende klanttypen en datakwaliteit |
| Wie bewaakt de volgende gate? | Eén duidelijke eigenaar, niet een gedeelde verantwoordelijkheid |
| Welke KPI bepaalt succes? | Herhaald gebruik plus minimaal één concrete actie binnen 30 dagen |
| Wat doen we met Model C? | Voorlopig offline houden tot de aanvullende cases zijn beoordeeld |

## Mijn advies in één zin

**Bouw nu niet breder; bewijs eerst dat verschillende echte klanten toegang krijgen, het dossier gebruiken en Mati veilig vertrouwen.**

## Waar staat de uitgebreide briefing?

De uitgebreide versie staat in:

`docs/CTO-BRIEFING-SHANTI-POC-v1.0.md`

De controle van de publieke website staat in:

`docs/PUBLIEKE-WEBSITE-CONTROLE-2026-09-05.md`
