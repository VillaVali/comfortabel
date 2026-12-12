# PoC — 0-meting Manon Sibie

**Interne testcase:** TC-MANON-001  
**Intern woning-ID:** 180001  
**Persoonsgegevens:** niet verder opgenomen in dit document  
**Status:** startmeting vóór nieuwe invoer

## Startsituatie

De woning is technisch gekoppeld aan één actieve property-membership. De huidige database bevat één inspectie met 22 inspectie-items, maar nog geen documenten en geen geregistreerde onderhoudsissues voor deze woning.

| Meetpunt | Startwaarde |
|---|---:|
| Kernvelden waarop de huidige compleetheidsscore controleert | 2 van 12 gevuld |
| Documenten | 0 |
| Inspecties | 1 |
| Inspectie-items | 22 |
| Onderhoudsissues | 0 |
| Abonnementstype | digital |
| Woningstatus | gevalideerd |
| Adresvalidatiestatus | unvalidated |

## Eerste datakwaliteitsbevinding

De woningstatus is `gevalideerd`, terwijl de adresvalidatiestatus `unvalidated` is. Dit is niet automatisch een fout — de twee statussen kunnen verschillende betekenissen hebben — maar het is wel een **controlepunt voor de 0-meting**. Voor een betrouwbaar Woningpaspoort moet duidelijk zijn welke validatie precies is uitgevoerd en welke bron daarbij hoort.

**Classificatie:** Major datakwaliteitsgap, nog niet als productbug aangemerkt.  
**Actie:** eerst bron en betekenis van beide statussen vastleggen; niet stilzwijgend overschrijven tijdens de 0-meting.

## Invoerprotocol

Nieuwe gegevens worden per woningpaspoortblok ingevoerd. Per datapunt wordt vastgelegd: waarde, bron, datum, confidence/zekerheid, invoerder en of menselijke verificatie nodig is. Een onbekende waarde blijft expliciet onbekend; er worden geen aannames of fictieve waarden ingevuld.

De aanbevolen volgorde is: identiteit en officiële adresdata, waarde en juridische gegevens, technische kenmerken, verduurzaming, documenten en foto’s, daarna inspectie/onderhoud en paspoortvalidatie. De score wordt vóór en na ieder blok vastgelegd.

## Nog nodig van de 0-meting

Voor de inhoudelijke invoer zijn de woninggegevens en bronbestanden van Patrick of Manon nodig. Minimaal gewenst zijn bouwjaar, woningtype, woonoppervlak, energielabel, eigendomsvorm, fundering, dak, verwarming, beglazing, isolatie, WOZ/koopsom indien beschikbaar, relevante documenten, foto’s, bekende onderhoudspunten en de menselijke beoordeling van de bestaande 22 inspectie-items.

## Bewijsstatus

De startsituatie is **BEWEZEN als database-baseline**, maar de inhoudelijke kwaliteit van de bestaande waarden is nog **ONBEWEZEN** totdat deze tegen een bron of fysieke 0-meting is gecontroleerd. Er zijn geen productwijzigingen uitgevoerd naar aanleiding van deze bevinding.

## Portalblocker — bewerken na 0-meting

De eerste poging om het aantal bewoners via de portal op te slaan gaf een rode foutmelding. De netwerklog liet zien dat de admin-editor de volledige property-query terugstuurde naar `properties.update`, inclusief `null` voor lege velden. De Zod-input accepteert die velden als optioneel, maar niet als `null`, waardoor de gehele save werd afgewezen voordat `residents` kon worden opgeslagen.

Daarnaast ontbrak in de klantweergave een directe editor voor Category C-gegevens. De backend kende `residents` wel en classificeerde dit correct als Category C, maar de klantpagina had alleen leesweergave voor dit veld.

### Reparatie

Er is een minimale veilige correctie uitgevoerd. De admin-editor filtert nu `null`, `undefined` en lege placeholderwaarden uit de savepayload. Voor de klantportal is een expliciete `properties.updateMine`-procedure toegevoegd die uitsluitend `residents` accepteert, met actieve property-toegang, owner/partner/business-manager-rechten of de bestaande legacy owner-bridge. De procedure schrijft auditlogging en datapunt-sync weg. Officiële Category A/B-velden blijven beschermd via de bestaande correctieverzoekflow.

### Validatie

De regressietest voor de nieuwe procedure is geslaagd. De volledige testsuite bevat nu 134 geslaagde tests, TypeScript is foutloos en de productiebuild is geslaagd. De portal moet nog door Patrick opnieuw worden getest met Manons ingelogde account; die gebruikersactie is de resterende end-to-end bevestiging.

## Hervatting PoC — actuele baseline

De actuele geaggregeerde status van interne woning-ID 180001 is opnieuw gemeten nadat de portalbewerking beschikbaar is gemaakt. Van de 12 gemeten kernvelden zijn er nu 10 gevuld. Er zijn 1 inspectie, 22 inspectie-items, 0 documenten en 0 onderhoudsissues geregistreerd. Deze meting bevat bewust geen adres, veldwaarden of andere persoonsgegevens.

De volgende inhoudelijke PoC-gate is de bron- en dossierkwaliteit: documenten en foto’s toevoegen via de portal, daarna controleren of de koppeling aan de woning correct werkt en of de informatie zichtbaar terugkomt in de 0-meting en onderhoudsflow.

## Score- en inspectiecontrole

De actuele geaggregeerde controle bevestigt 1 inspectie met 22 inspectie-items; alle 22 items hebben een antwoordstatus anders dan `onbekend`. Er zijn nog steeds 0 gekoppelde documenten en 0 onderhoudsissues. De woningstatus is `gevalideerd`, terwijl de adresvalidatiestatus `unvalidated` is. Dat is een aandachtspunt voor de PoC: de betekenis en gewenste overgang tussen deze twee statussen moet vóór opschaling eenduidig worden gemaakt.

De inhoudelijke score en eventuele Woning Grade mogen pas als betrouwbare PoC-uitkomst worden aangemerkt nadat de inspectiestatus, scorevelden en menselijke referentiebeoordeling afzonderlijk zijn gecontroleerd. De huidige meting bewijst dat de checklistdata aanwezig is, maar nog niet dat de uitkomst inhoudelijk juist is.

## Verificatie compleetheid en abonnement

De geaggregeerde controle bevestigt dat de PoC-woning het abonnementstype `digital` heeft. In de huidige technische kernmeting zijn 10 van 12 meetvelden gevuld. Dat spreekt de praktijkclaim “het paspoort is compleet” niet automatisch tegen: “compleet” kan in de praktijk betekenen dat alle voor deze woning relevante informatie is ingevuld, terwijl de huidige producthelper een vaste subset van kernvelden meet. Dit verschil is een PoC-bevinding en moet vóór verdere commerciële validatie worden opgelost door de definitie van compleetheid expliciet te maken: technisch percentage, relevantie per woningtype of menselijke goedkeuring.

## Dossier- en onderhoudscontrole

De actuele geaggregeerde controle bevestigt 36 aan de woning gekoppelde documenten en 1 onderhoudsissue. Er zijn 0 foto’s rechtstreeks aan inspectie-items gekoppeld en 0 planningsitems geregistreerd. Foto’s kunnen eventueel als documenten zijn opgeslagen; dat onderscheid moet voor de PoC nog worden vastgesteld. De run is daarmee aantoonbaar rijk aan dossiermateriaal, terwijl de specifieke foto- en onderhoudsplanningsketen nog niet volledig bewezen is.
