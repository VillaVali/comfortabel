# CTO-beslisvoorstel voor Shanti

**Project:** Comfortabel / MijnComfortabel  
**Datum:** 5 september 2026  
**Status:** voorstel ter bespreking  
**Opsteller:** Patrick / CTO-team Comfortabel

## Samenvatting

MijnComfortabel heeft inmiddels een werkende technische basis met authenticatie, woningpaspoort, onderhoudsbeheer, documentopslag, contextuele inspectiefoto’s, PDOK/BAG-adresverrijking, Mati en een auditbare onderhoudsflywheel. De twee Golden Cases hebben vooral één conclusie opgeleverd: **vertrouwen en datakwaliteit zijn nu de beperkende productfactoren, niet het aantal functies**.

Mijn advies aan CTO Shanti is daarom om de komende fase niet te gebruiken voor brede feature-expansie. De prioriteit moet liggen bij een gecontroleerde pilot met meer echte, uiteenlopende woningen. Tegelijk blijven Model C en nieuwe AI-functies offline of ondersteunend totdat de bronkwaliteit en foutmarges voldoende zijn bewezen.

> **Aanbevolen hoofdkeuze:** eerst bewijsbare betrouwbaarheid opschalen, daarna pas score- en omzetoptimalisatie opschalen.

## Waar staan we nu?

| Domein | Actuele status | Betekenis voor de volgende fase |
|---|---|---|
| Trust Layer / Mati | Golden Case #001 en #002 gecontroleerd; menselijke onderhoudshercontrole geslaagd | Basisvertrouwen is aantoonbaar verbeterd, maar nog niet statistisch bewezen over meerdere klanttypen |
| Woningpaspoort | Adres-first flow, PDOK/BAG-provenance en privacyprojectie aanwezig | Goede basis voor één brongebonden woningidentiteit |
| Onderhoud | Lifecycle van in behandeling naar gepland, uitgevoerd en afgerond met datum, evidence en audit | Sterke productkern voor retentie en terugkerende dienstverlening |
| Woning Score | Bestaande inspectiescore behouden en neutraal gepresenteerd | Historische vergelijkbaarheid blijft intact |
| Model C | v1.2 offline referentielaag met broncontext en scorevergelijking | Nog niet geschikt als klant- of productiescore |
| Onboarding | Eenmalige 0-meting schakelt na afronding naar Inspecties | De kernflow is begrijpelijker en minder verwarrend |
| Public Data Layer | PDOK/BAG verticaal gevalideerd | Volgende logische stap is gecontroleerde uitbreiding, niet blind veel bronnen aansluiten |
| Operations | Resend, auditlogs en toegangscontroles werken | Operationele basis is bruikbaar voor een beperkte pilot |

## Strategische prioriteiten

De prioritering hieronder gebruikt vier criteria: aantoonbare klantwaarde, automatiseringspotentieel, schaalbaarheid naar minimaal 100.000 gebruikers en bijdrage aan terugkerende omzet.

| Rang | Prioriteit | Waarom nu | Besluitadvies |
|---:|---|---|---|
| 1 | Golden Case-pilot uitbreiden naar 5–10 extra woningen | Bewijst of de Trust Layer buiten voorbereide klanten werkt | Direct starten; cases bewust variëren in volledigheid, woningtype en klantbetrokkenheid |
| 2 | Datakwaliteits- en bronstatuslaag productiseren | Voorkomt dubbele invoer en maakt AI-antwoorden controleerbaar | Als platformlaag bouwen, niet als losse schermfunctie |
| 3 | Onderhoudsflywheel koppelen aan terugkerende waarde | Onderhoud is concreet, meetbaar en geschikt voor retentie | Eerst status/evidence/audit stabiel maken; daarna herinneringen en planning automatiseren |
| 4 | Model C verder offline valideren | Kan later een betere risicolaag worden, maar is nu nog onvoldoende bewezen | Geen productiescore; alleen benchmarken op nieuwe cases |
| 5 | Intake Coach / telefonische intake operationaliseren | Past bij schaalbaarheid en minimale menselijke handelingen | Ontwerpen als gestructureerde broninvoer met AI-controle, niet als vrij tekstveld |
| 6 | Abonnement- en activatieoptimalisatie | Nodig voor omzet, maar pas zinvol zodra klantwaarde aantoonbaar is | Meten via pilotgedrag; geen agressieve upsell vóór retentiebewijs |

## Drie mogelijke routes

### Route A — Trust & Data First, aanbevolen

Comfortabel investeert eerst in tien uiteenlopende Golden Cases, bronstatus, datacompleetheid, intakekwaliteit en onderhoudsretentie. Model C blijft offline. Deze route heeft de laagste reputatie- en compliance-risico’s en levert de beste basis voor AI-automatisering.

Het nadeel is dat zichtbare nieuwe features langzamer verschijnen. Dat is acceptabel, omdat een groter featurepakket met onbetrouwbare antwoorden de operationele kosten en het vertrouwen juist kan verslechteren.

### Route B — AI- en score-expansie

Model C wordt sneller zichtbaar gemaakt en Mati krijgt meer voorspellende functies. Deze route kan commercieel aantrekkelijk lijken, maar is prematuur. Zonder voldoende cases bestaat het risico dat een nette score of plausibele tekst wordt geïnterpreteerd als bouwkundige zekerheid.

Deze route is alleen verantwoord als interne, duidelijk gelabelde pilotweergave. Niet als publieke score of automatische onderhoudsbeslissing.

### Route C — Monetisatie eerst

De focus verschuift naar abonnementen, Founding 100, betaalde rapporten en activatieflows. Dit kan omzet versnellen, maar maakt het moeilijker om te leren of klanten blijven vanwege echte waarde of vanwege een eenmalige belofte.

Deze route kan parallel beperkt worden getest, maar mag de Trust Layer niet verdringen. De beste commerciële validatie is een betaalde of verlengde pilot waarin klanten aantoonbaar dossier- en onderhoudswaarde gebruiken.

## Aanbevolen 30/60/90-dagenrichting

| Periode | Hoofddoel | Concrete output | Stopcriterium |
|---|---|---|---|
| Dag 0–30 | Bewijs uitbreiden | 5–10 extra woningen, vaste Golden Case-template, Trust- en datakwaliteitsmeting | Geen productie-uitbreiding als kritieke veiligheidsfouten of privacylekken optreden |
| Dag 31–60 | Automatisering van de kern | Intake Coach-ontwerp, bronstatus per veld, onderhoudsherinnering als gecontroleerde workflow | Geen automatische adviezen bij ontbrekende of tegenstrijdige brondata |
| Dag 61–90 | Retentie en omzet valideren | Pilotmeting van dossiergebruik, onderhoudsacties, Mati-gebruik en abonnementsintentie | Geen opschaling zonder bewijs van herhaald gebruik en begrijpelijke klantwaarde |

## Beslissingen die Shanti moet nemen

| Beslispunt | Mijn advies | Waarom |
|---|---|---|
| Wanneer mag Model C klantzichtbaar worden? | Pas na minimaal 5–10 aanvullende cases en menselijke safety-review | Voorkomt schijnprecisie en scoreverwarring |
| Wat is de primaire pilot-KPI? | Herhaald gebruik van dossier en onderhoudsacties, niet alleen registratie | Registratie bewijst geen productwaarde |
| Welke data is canoniek? | Adresbron via BAG/PDOK; overige gegevens met bron- en onzekerheidsstatus | Eén bron van waarheid voorkomt dubbele invoer |
| Wie mag een onderhoudspunt afronden? | Geautoriseerde menselijke registratie met evidence; Mati mag signaleren, niet zelfstandig goedkeuren | Veiligheid en aansprakelijkheid blijven beheersbaar |
| Wat is de eerste schaalbare intake? | Telefonische intake plus gerichte foto-opvraag | Dit verlaagt fysieke opnamekosten en past bij AI-controle |
| Wanneer monetiseren? | Zodra minimaal één retentie- en onderhoudsloop aantoonbaar is | Verkoop moet op herhaalbare waarde rusten |

## Belangrijkste risico’s

Het grootste risico is **overclaiming**: een hoge inspectiescore, BAG-adresbron of AI-formulering kan door een klant worden gelezen als algemene technische goedkeuring. De bestaande guardrails beperken dit risico, maar extra cases zijn nodig om regressies in echte omstandigheden te vinden.

Het tweede risico is **scope-expansie**. Het ecosysteem bevat veel logische modules, maar iedere module verhoogt datacomplexiteit en onderhoudslast. Nieuwe functies moeten daarom eindigen met de vraag: “Welke beslissing kan Mati nu betrouwbaar nemen?” Als het antwoord alleen een mooi dashboard is, is de prioriteit waarschijnlijk te laag.

Het derde risico is **te vroege automatisering**. Automatisering zonder bronstatus verlaagt op korte termijn menselijke handelingen, maar verhoogt op lange termijn herstelwerk en support. Eerst moet de bron- en onzekerheidslaag uniform zijn; daarna kunnen workflows worden geautomatiseerd.

## Besluitvoorstel

Ik adviseer Shanti om Route A goed te keuren met beperkte parallelle experimenten uit Route C. Concreet betekent dit: de komende sprint wordt geen Model C-productie-release en geen brede AI-feature-expansie. De sprint richt zich op aanvullende Golden Cases, intakekwaliteit, public-data bronstatus en meetbare onderhoudsretentie.

De volgende formele gate is een CTO-review na de eerste vijf aanvullende cases. Daarin worden Trust-fouten, datacompleetheid, Mati-herformuleringen, onderhoudsacties en herhaald klantgebruik naast elkaar beoordeeld. Pas wanneer die gate positief is, volgt een besluit over beperkte pilotzichtbaarheid van Model C.

## Gewenste uitkomst van het overleg

Het overleg met Shanti hoeft niet alle toekomstige modules te beslissen. Het moet drie zaken vastleggen: **de eerstvolgende pilotdoelgroep**, **de eigenaar per gate** en **de meetlat waarmee Comfortabel voorkomt dat software sneller groeit dan de betrouwbaarheid**.

