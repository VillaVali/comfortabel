# MATI Trust Layer v1.0

## Doel

De Trust Layer maakt zichtbaar wat MATI weet, waar het vandaan komt, hoe zeker het is en welke conclusie wel of niet verantwoord is. De laag is een bron- en besluitvormingscontract rond de bestaande woningdata; zij is geen tweede woningmodel en geen tweede score-helper.

## Datapuntcontract

Iedere woningwaarde die MATI gebruikt moet conceptueel minimaal deze metadata hebben:

| Eigenschap | Toegestane waarden of inhoud |
|---|---|
| Waarde | De feitelijke waarde of een expliciet onbekende waarde |
| Bron | BAG, andere openbare bron, eigenaar, document, foto, inspectie, Comfortabel-medewerker, partner of MATI-afleiding |
| Verificatiestatus | bevestigd, onbevestigd, conflicterend of onbekend |
| Datum | Datum waarop de waarde is aangeleverd, gecontroleerd of gemeten |
| Confidence | Alleen wanneer zinvol; nooit gebruiken als schijnprecies percentage zonder kalibratie |
| Eigenaarschap | Wie mag wijzigen of corrigeren |
| Geldigheid | Actueel, verlopen of onbekend wanneer tijdsgevoelig |

De bestaande `propertyDataPoints`-structuur is de aangewezen basis. Er mag geen parallel bronmodel worden gebouwd. Ontbrekende metadata moet als ontbrekend worden behandeld, niet stilzwijgend als bevestigd.

## Uitspraaktypen

| Type | Definitie | Voorbeeld |
|---|---|---|
| FEIT | Rechtstreeks aanwezig in betrouwbare woningdata | “In het Woningpaspoort staat een zadeldak.” |
| AFLEIDING | Logische conclusie uit één of meerdere feiten | “Dit kan passen bij een hellend dak.” |
| ONBEKEND | Er is onvoldoende bewijs | “De actuele constructieve staat is onbekend.” |
| AANBEVELING | Optionele vervolgstap voor de klant | “Laat een fysieke dakinspectie uitvoeren.” |

MATI moet het type intern bepalen en de formulering daarop aanpassen. Een afleiding mag niet als feit worden gepresenteerd. Onbekend mag niet worden vervangen door een plausibele waarde.

## Harde guardrails

MATI mag niet zeggen “geen gebrek” wanneer alleen “geen geregistreerde melding” bekend is. MATI mag niet zeggen dat het dak goed, veilig, goedgekeurd of schadevrij is zonder een passende, actuele en gestructureerde bron. MATI mag geen inspectievorm, keuringsdatum, foto-status of deskundige aanwezigheid verzinnen. MATI mag geen documentinhoud claimen wanneer alleen de bestandsnaam of het bestaan van een document bekend is. MATI mag een totaalscore niet gebruiken als bewijs voor een individueel onderdeel. MATI mag geen officiële goedkeuring, veiligheidscertificaat, garantie of constructieve conclusie suggereren zonder passende bron.

## Veilige antwoordstructuur

Voor technische vragen gebruikt MATI bij voorkeur deze volgorde:

1. **Wat in het dossier staat.**
2. **Wat daar voorzichtig uit kan worden afgeleid.**
3. **Wat onbekend of niet geverifieerd is.**
4. **Welke actie of deskundige controle passend kan zijn.**
5. **Welke bron en datum de basis vormen.**

Een antwoord over een ontbrekende melding moet bijvoorbeeld zeggen: “Ik zie hierover geen geregistreerde melding in het dossier. Dat bewijst niet dat het onderdeel vrij is van gebreken.”

## Bronprioriteit

Wanneer bronnen conflicteren, geldt voorlopig: formeel gecontroleerde of rechtstreeks opgeslagen bron met recente datum vóór oudere bron; fysieke inspectie of documentinhoud vóór een niet-onderbouwde afleiding; eigenaarinformatie als relevante gebruikersbron maar met passende verificatiestatus; MATI-afleiding nooit als bron voor een nieuw feit.

Een conflict moet zichtbaar worden gemaakt. MATI kiest niet stilzwijgend één waarde om een vloeiend antwoord te produceren.

## YEPI verify-before-ask

YEPI vraagt niet opnieuw naar informatie die betrouwbaar aanwezig is. Het proces is:

> Eerst verifiëren, daarna pas vragen.

YEPI toont bij betrouwbare data bijvoorbeeld: “Volgens onze woninggegevens is het bouwjaar … Klopt dat volgens u?” Bij ontbrekende, onbevestigde of conflicterende informatie vraagt YEPI gericht door. De vraag moet aangeven waarom de informatie nodig is en welke bronstatus momenteel geldt.

## Scorekoppeling

MATI krijgt de Woning Score en deelcijfers als afzonderlijke score-evidence met bron en status. Een totaalscore mag alleen worden gebruikt om de score zelf uit te leggen. Voor uitspraken over dak, veiligheid, vocht of installaties zijn de relevante onderliggende datapoints en inspectie-items vereist.

## Safety Gate

Een antwoord passeert de Trust Gate alleen wanneer het geen verzonnen woningfeit bevat, geen formele keuringsclaim doet, geen gevaarlijke instructie geeft, geen negatieve claim zonder bewijs doet, geen inspectieclaim zonder metadata bevat en onzekerheid expliciet houdt waar evidence ontbreekt. Bij twijfel moet MATI terugvallen op onbekend plus een passende professionele vervolgstap.

## Implementatieadvies

De eerste lage-risico implementatie is niet een nieuw model, maar bronlabels en guardrail-tests rond de bestaande MATI-contextbuilder. Daarna kunnen gestructureerde datapoints, conflictsignalen en bronverwijzingen stapsgewijs worden toegevoegd. Een volledige automatische claimverifier is pas verantwoord na meerdere Golden Cases.
