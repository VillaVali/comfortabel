# Public Data Audit v1.0

## Doel en methode

Deze audit inventariseert uitsluitend wat aantoonbaar in de huidige MijnComfortabel-codebase aanwezig is. Een veldnaam of deeplink wordt niet als live koppeling beschouwd. De code is doorzocht op databronnen, externe requests, schema-velden, routes, onboarding, claimflow, rapportage en portalweergave.

## Bronclassificatie

| Bron | Aantoonbare status | Wat is aanwezig | Wanneer gebruikt | Opslag/source metadata | Oordeel |
|---|---|---|---|---|---|
| BAG | DATAFIELD READY + DEEPLINK | `bagId`, `bagObjectId`, `bagNumberDesignationId`, adresvelden, `normalizedAddressKey`; portal bevat BAG Viewer-link | Bij woningregistratie/handmatige administratie voor adres en identiteit; link vanuit portal | `addressSource` kan `bag` zijn, maar geen live BAG-fetch aangetroffen | Geen LIVE API aangetroffen |
| PDOK | NIET AANWEZIG ALS LIVE INTEGRATIE | Geen aantoonbare PDOK-client, endpoint of importer gevonden | Niet van toepassing | Niet van toepassing | Niet bouwen zonder PoC-bewijs |
| Kadaster | DATAFIELD READY + DEEPLINK | `kadastraleAanduiding`; portal bevat algemene Kadaster-perceel/woningrapport-link | Handmatig/admin of importbaar, maar geen live fetch aangetroffen | Geen bron- of timestamplaag voor automatische Kadaster-data | Geen LIVE API aangetroffen |
| WOZ | DATAFIELD READY + DEEPLINK | `wozValue`, `wozYear`; portal bevat WOZ-waardeloket-link | Handmatig/admin of importbaar; geen live fetch aangetroffen | Geen automatische bronregistratie/timestamp | Geen LIVE API aangetroffen |
| EP-Online/RVO energielabel | DATAFIELD READY + DEEPLINK | `energyLabel`; portal bevat EP-Online-link met adres/postcode | Handmatig of via externe link; geen server-side fetch aangetroffen | Geen automatische bronregistratie/timestamp | Geen LIVE API aangetroffen |
| Omgevingsloket | DATAFIELD READY + DEEPLINK | `bestemmingUrl`, `bestemmingCategory`; portal bevat Omgevingsloket-link | Handmatig/admin; geen live fetch aangetroffen | URL kan worden opgeslagen, maar geen bewezen automatische bronstatus | Geen LIVE API aangetroffen |
| CBS | DATAFIELD READY + DEEPLINK | `buurtCode`, `wijk`; portal bevat algemene CBS-buurtstatistiekenlink | Handmatig/importbaar; geen live fetch aangetroffen | Geen automatische bronregistratie/timestamp | Geen LIVE API aangetroffen |
| Monumentenregister | DATAFIELD READY + DEEPLINK | `isMonument`, `monumentType`; portal bevat algemene registerlink | Handmatig/admin; geen live fetch aangetroffen | Geen automatische bronregistratie/timestamp | Geen LIVE API aangetroffen |
| RVO subsidies | DEEPLINK | Rapportage en portal verwijzen naar ISDE/SEEH/RVO | Alleen externe informatieverwijzing | Geen subsidie-uitkomst opgeslagen | Geen data-integratie |
| Import/migratie | IMPORT / MIGRATION | Schema ondersteunt `addressSource=import/migration`; eerdere modellen en migraties bestaan | Historische of administratieve migratie | Source enum aanwezig; per record moet herkomst worden gecontroleerd | Niet gelijk aan live openbare bron |
| Mock/demo | NIET AANGETOOND VOOR PUBLIC DATA | Founding 100 heeft mock storage, maar dat is leadopslag en geen woningbron | Development/test | Niet van toepassing op public data | Niet verwarren met brondata |

## Bewijs van afwezigheid van live koppeling

In de onderzochte productcode zijn geen server-side requests gevonden naar BAG, PDOK, Kadaster, WOZ, EP-Online, CBS, RVO, Monumentenregister of Omgevingsloket. De aangetroffen `fetch`-aanroepen betreffen onder meer interne authenticatie, MATI/LLM, uploads, analytics, notificaties en Founding 100. De publieke woningbronnen in de portal zijn hyperlinks die de gebruiker naar externe websites brengen.

## Golden Case #001

Voor de woning van Golden Case #001 zijn de bronstatussen uitsluitend geaggregeerd gecontroleerd. De woning heeft `addressSource=customer` en `addressValidationStatus=unvalidated`. BAG-identifiers, WOZ-waarde/peiljaar, energielabel, kadastrale aanduiding, CBS-buurtcode en bestemming-URL zijn niet gevuld. Het monumentveld heeft wel een defaultwaarde, maar dat is geen bewijs dat het Monumentenregister is geraadpleegd.

Deze status is belangrijk voor MATI. Een antwoord dat bijvoorbeeld “volgens de BAG” of “officieel energielabel” zegt, is alleen verantwoord wanneer een bronrecord of expliciet geïmporteerd gegeven aanwezig is. Een portaldeeplink is geen bewijs dat de data is opgehaald of gecontroleerd.

## Public Data Coverage Map — huidige situatie

| Woninggegeven | Automatisch na alleen adres | Handmatig/admin | Deeplink | Bronopslag/verificatie |
|---|---:|---:|---:|---|
| Adres en normalized key | Ja, intern genormaliseerd; geen publieke lookup | Ja | Nee | Adresbron/statusvelden aanwezig |
| BAG-ID’s | Nee | Ja/import | Ja | Velden aanwezig, niet gevuld in Golden Case #001 |
| Bouwjaar | Nee | Ja/import | Via BAG Viewer | Geen automatische publieke bron |
| Oppervlakte | Nee | Ja/import | Via BAG Viewer | Geen automatische publieke bron |
| Energielabel | Nee | Ja/import | Via EP-Online | Geen automatische publieke bron |
| WOZ-waarde | Nee | Ja/import | Via WOZ-waardeloket | Geen automatische publieke bron |
| Kadaster | Nee | Ja/import | Ja | Veld aanwezig, geen live fetch |
| Bestemming | Nee | Ja/import | Ja | URL/category-velden aanwezig |
| CBS-buurtdata | Nee | Ja/import | Ja | Codevelden aanwezig |
| Monumentstatus | Nee | Ja/import | Ja | Velden/defaults aanwezig |
| Subsidies | Nee | Nee | Ja | Geen woning-specifieke berekening |

## Automatische datadekking

Voor het criterium “na alleen een geldig adres” is de aantoonbare publieke automatische dekking in de huidige codebase **0%**. Er is wel interne adresnormalisatie en een voorbereid bron-/statusmodel, maar geen bewezen automatische openbare databron die op basis van het adres woningvelden vult. Voor Golden Case #001 zijn de genoemde BAG-, WOZ-, energielabel-, Kadaster-, CBS- en bestemmingvelden niet automatisch gevuld.

Dit percentage moet niet worden verward met de portalwaarde: klanten kunnen via deeplinks informatie opzoeken en handmatig invoeren. Dat is semi-manueel gedrag, geen automatische datadekking.

## Prioriteit

**MUST CONNECT NOW:** geen nieuwe koppeling zonder aanvullende vraagvalidatie; de eerste directe winst is een bronmodel en een verify-before-ask-flow die bestaande ingevoerde of geïmporteerde gegevens correct labelt.

**NICE TO HAVE:** één gecontroleerde bronintegratie voor bouwjaar, oppervlakte en gebruiksfunctie, maar pas nadat bronkeuze, kosten, gebruiksvoorwaarden, rate limits, juridische grondslag en foutafhandeling zijn vastgesteld.

**LATER:** WOZ, Kadaster, EP-Online, Omgevingsloket, CBS en monumentenregister als afzonderlijke integraties. Deze kunnen waardevol zijn, maar zijn in deze audit niet aangetoond als noodzakelijke blockers voor Golden Case #002.

## Auditconclusie

MijnComfortabel heeft een duidelijke voorbereiding op publieke woningdata: relevante velden, bronenum, statusvelden, validatieconcepten en deeplinks bestaan. De huidige implementatie is echter geen live public-data-layer. Het is een combinatie van datafield-ready, handmatige/importmogelijkheden en externe verwijzingen. De eerstvolgende technische stap is daarom geen tweede BAG-koppeling bouwen, maar de bestaande bron- en verificatielaag zodanig zichtbaar maken dat MATI en YEPI geen automatische brondata suggereren die niet is opgehaald.
