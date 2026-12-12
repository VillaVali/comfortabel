# PDOK/BAG-kwantificering — huidige woningflow

**Datum:** 5 september 2026  
**Bron:** huidige PDOK Locatieserver v3.1-integratie in de onboarding  
**Status:** read-only meting; geen nieuwe publieke API-integratie toegevoegd

## 1. Hoofdantwoord

Wanneer alleen een geldige postcode en een huisnummer worden ingevoerd, vraagt MijnComfortabel de huidige PDOK Locatieserver v3.1 om maximaal vijf adreskandidaten. De huidige response normaliseert maximaal negen velden: bron-ID, weergavenaam, postcode, huisnummer, straat, plaats, gemeente, BAG-verblijfsobject-ID, BAG-nummeraanduiding-ID en centroid-coördinaat.

De woningflow slaat niet elk responseveld op. Bij expliciete keuze en bevestiging wordt de adresidentiteit opgeslagen in het WoningPaspoort. De huidige opslag bevat de straat, het huisnummer, de postcode, de plaats, de BAG-verblijfsobject-ID, de BAG-nummeraanduiding-ID en een genormaliseerde adres sleutel. De bronsleutel wordt als `addressSource = bag` opgeslagen en de bron kan de status `validated` krijgen.

> **Belangrijk:** PDOK/BAG levert in deze flow adres- en identificatiegegevens. Het levert niet automatisch bouwjaar, woningtype, woonoppervlakte, bewonersaantal, energielabel of technische onderhoudsgegevens.

## 2. Veldinventarisatie van de huidige response

| Veld | Bron | Automatisch opgehaald? | Opgeslagen in WoningPaspoort? | Bronmetadata | Verificatiestatus | Beschikbaar voor Mati? | Beschikbaar voor YEPI? |
|---|---|---:|---:|---|---|---:|---:|
| `sourceId` | PDOK `id` | Ja | Nee | Alleen responsebron | Kandidaatkeuze vereist | Nee | Nee |
| `displayName` | PDOK `weergavenaam` | Ja | Nee | Alleen responsebron | Kandidaatkeuze vereist | Nee | Nee |
| `postalCode` | PDOK `postcode` | Ja | Ja | `addressSource = bag` na opslag | Ja, na expliciete adresbevestiging | Ja, als adresfeit | Niet als aparte YEPI-bronlaag aangetoond |
| `houseNumber` | PDOK `huisnummer` | Ja | Ja | `addressSource = bag` na opslag | Ja, na expliciete adresbevestiging | Ja, als adresfeit | Niet als aparte YEPI-bronlaag aangetoond |
| `street` | PDOK `straatnaam` | Ja | Ja | `addressSource = bag` na opslag | Ja, na expliciete adresbevestiging | Ja, als adresfeit | Niet als aparte YEPI-bronlaag aangetoond |
| `city` | PDOK `woonplaatsnaam` | Ja | Ja | `addressSource = bag` na opslag | Ja, na expliciete adresbevestiging | Ja, als adresfeit | Niet als aparte YEPI-bronlaag aangetoond |
| `municipality` | PDOK `gemeentenaam` | Ja | Nee | Alleen responsebron | Kandidaatkeuze vereist | Nee | Nee |
| `bagObjectId` | PDOK `adresseerbaarobject_id` | Ja | Ja | BAG-ID + gevalideerde bronstatus | Ja, na expliciete adresbevestiging | Ja, als bronmetadata voor adrescontext | Niet als aparte YEPI-bronlaag aangetoond |
| `numberDesignationId` | PDOK `nummeraanduiding_id` | Ja | Ja | BAG-ID + gevalideerde bronstatus | Ja, na expliciete adresbevestiging | Niet rechtstreeks in de huidige Mati-context aangetoond | Nee |
| `centroid` | PDOK `centroide_ll` | Ja | Nee | Alleen responsebron | Kandidaatkeuze vereist | Nee | Nee |

De response bevat feitelijk negen inhoudelijke velden plus de bronwaarde `PDOK Locatieserver v3.1`. De `retrievedAt`-tijdstempel bestaat alleen in de response en is geen duurzaam woningveld.

## 3. Relevante basisset voor percentages

Om de percentages niet mooier te maken dan ze zijn, gebruik ik een beperkte basisset van veertien velden:

| Groep | Velden | Aantal |
|---|---|---:|
| Door huidige PDOK-adreslookup geleverd | De negen velden hierboven | 9 |
| Relevante basisvelden die niet door deze lookup worden geleverd | Bouwjaar, woningtype, woonoppervlakte, bewonersaantal, energielabel | 5 |
| Totaal relevante basisvelden | 9 + 5 | 14 |

Deze basisset is een meetafspraak voor deze sprint. Zij beweert niet dat dit het volledige woningpaspoort is. Technische kenmerken zoals dak, fundering, isolatie, verwarming en beglazing vallen buiten deze beperkte basisset. Zij zijn bewust niet opgenomen, omdat de huidige PDOK-call ze niet levert en omdat zij een afzonderlijke intake- of bronroute vereisen.

## 4. Percentages

### Auto-fill percentage

**Auto-fill = 9 / 14 = 64,3%.**

Dit betekent: nadat een geldig adres is ingevoerd en PDOK een passende kandidaat teruggeeft, zijn negen van de veertien afgesproken basisvelden automatisch beschikbaar in de adreslookup. Dit is geen claim dat 64,3% van een volledig WoningPaspoort automatisch klaar is.

### Verify percentage

De Verify-meting is een **procesmaat**, geen derde categorie naast Auto-fill en Ask. Alle negen PDOK-adresvelden moeten door de gebruiker expliciet worden bevestigd voordat de kandidaat als BAG-adres aan het WoningPaspoort wordt gekoppeld.

Daarom rapporteren we:

> **Verify = 9 van 9 PDOK-velden, oftewel 100% van de automatisch gevonden adreskandidaatvelden, vereist expliciete bronbevestiging voordat de bronstatus betrouwbaar wordt opgeslagen.**

Dit mag niet worden opgeteld bij Auto-fill als ware het een apart deel van dezelfde 100%-verdeling.

### Ask percentage

**Ask = 5 / 14 = 35,7%.**

Deze vijf basisvelden worden niet door de huidige PDOK-adreslookup geleverd en moeten via intake, document, foto, specialistische bron of een andere expliciete gegevensroute worden verzameld:

- bouwjaar;
- woningtype;
- woonoppervlakte;
- bewonersaantal;
- energielabel.

De technische woningkenmerken staan hier nog buiten. Zodra die als onderdeel van de meetbasis worden toegevoegd, zal het Ask-percentage stijgen. Dat is inhoudelijk juist: een groter woningpaspoort vraagt meer menselijke of brongebonden gegevens.

## 5. Databasecontrole op actuele actieve woningpaspoorten

Een privacyveilige geaggregeerde meting over negen actieve woningpaspoorten gaf de volgende stand:

| Databaseveld | Aanwezig | Percentage van 9 actieve paspoorten |
|---|---:|---:|
| Straat | 9 | 100% |
| Huisnummer | 9 | 100% |
| Postcode | 9 | 100% |
| Plaats | 9 | 100% |
| Genormaliseerde adres sleutel | 9 | 100% |
| BAG-bron | 1 | 11,1% |
| BAG-adres gevalideerd | 1 | 11,1% |
| BAG-verblijfsobject-ID | 1 | 11,1% |
| BAG-nummeraanduiding-ID | 1 | 11,1% |
| Bouwjaar | 7 | 77,8% |
| Woningtype | 9 | 100% |
| Woonoppervlakte | 5 | 55,6% |
| Bewonersaantal | 6 | 66,7% |
| Energielabel | 0 | 0% |

Deze databaseverdeling is niet hetzelfde als het theoretische Auto-fill-percentage van de adreslookup. De actieve woningpaspoorten zijn historisch op verschillende manieren aangemaakt en slechts één record heeft in deze meting expliciet BAG-bron en gevalideerde BAG-provenance.

## 6. Mati en YEPI

Mati gebruikt de BAG-broncontext alleen als het WoningPaspoort zowel `addressSource = bag` als `addressValidationStatus = validated` heeft. In dat geval kan Mati het adres als brongebonden adresfeit benoemen en de BAG-verblijfsobject-ID gebruiken als provenance-context. Mati mag daaruit geen technische staat of veiligheidsgoedkeuring afleiden.

Een afzonderlijke YEPI-datalaag die deze PDOK-velden rechtstreeks als beschikbare bronvelden exposeert, is in de huidige code niet aangetoond. Daarom rapporteren we voor YEPI geen positief beschikbaarheidspercentage. De veilige status is: **niet als aparte integratie bewezen**.

## 7. Conclusie voor de PoC

De huidige PDOK/BAG-koppeling is operationeel genoeg om de adres-first flow te ondersteunen. Zij levert een sterke automatische adresbasis, maar geen volledig woningpaspoort. Het belangrijkste vervolg is daarom niet een nieuwe openbare API aansluiten, maar meten hoeveel van de automatisch gevonden adresdata wordt bevestigd, opgeslagen en vervolgens correct door Mati wordt gebruikt.

De volgende meetgate is: dezelfde veldinventaris uitvoeren op Golden Case #002 vanaf een zo zuiver mogelijk adres-only startpunt, daarna de uitkomst vergelijken met Darryl zodra zijn portaaltoegang werkt. Daarmee kan worden onderscheiden tussen wat de publieke adreslaag levert en wat de klant vervolgens daadwerkelijk moet aanvullen.
