# Golden Case #003 — Darryl
## Gebruikersreadout 11 september 2026

**Testtijd:** 20:33 uur  
**Woning:** Mandarijnenstraat 78, Amsterdam  
**Status:** **PARTIAL / PARKED**  
**Interpretatie:** de test is inhoudelijk waardevol en niet mislukt, maar de case is nog niet volledig afgerond als Golden Case #003.

## Samenvatting

Darryl kon inloggen, zag zijn eigen woning en herkende het WoningPaspoort. Daarmee zijn de basisactivatie en woningherkenning positief waargenomen. De test liet tegelijk zien dat de productwaarde nog niet vanzelfsprekend is: Mati is moeilijk vindbaar, MijnHuisDossier was niet herkenbaar, zelf aanvullen was niet duidelijk en er ontstond geen concrete aanleiding om terug te keren of te betalen.

De test heeft daarnaast een technische P0-indicatie opgeleverd: op het scherm verscheen **“Unexpected token '<', '<!DOCTYPE …' is not valid JSON”**. Dit wijst erop dat een frontend-onderdeel JSON verwachtte, maar een HTML-response ontving. De exacte route, statuscode en serveroorzaak moeten nog worden gereproduceerd en vastgesteld.

## Testresultaten

| Onderdeel | Status | Feitelijke bevinding |
|---|---|---|
| Inloggen | PASS | Inloggen ging goed. |
| Juiste woning | PASS | De eigen woning was zichtbaar. |
| WoningPaspoort | PASS | Darryl herkende het als een portaal met woninggegevens, zoals oppervlakte en energielabel. |
| MijnHuisDossier | UNKNOWN | Het onderdeel was niet zichtbaar of niet herkenbaar. |
| Mati vinden | PARTIAL | Mati was moeilijk vindbaar; het roboticoon verscheen volgens de test alleen na klikken op de woning. |
| Mati-vraag en antwoord | UNKNOWN | Er is geen inhoudelijk Mati-antwoord vastgelegd. |
| Document upload | PARTIAL | Een bestand van 18,7 MB gaf een foutmelding ondanks een vermelde limiet van maximaal 20 MB; een bestand van 1,4 MB lukte wel. |
| Dossier aanvullen | FAIL | Darryl kon niet vinden hoe hij zelf gegevens aan zijn dossier kon toevoegen. |
| Gebruiksgemak | FAIL | Het platform maakte onvoldoende duidelijk wat de gebruiker moest doen of wat het nut was. |
| Ervaren waarde | FAIL | Darryl ervoer op dit moment geen concreet nut. |
| Terugkeerintentie | FAIL | Zonder actie of duidelijke aanleiding zou hij niet vanzelf terugkomen. |
| Betaalbereidheid | FAIL | Hij zou op dit moment niet betalen omdat toegevoegde waarde ontbrak. |
| Privacy/veiligheid | PASS | Tijdens de test zijn geen privacy- of veiligheidsincidenten gemeld. |

## Strikte interpretatie

Deze uitkomst is geen algemene afkeuring van het platform. De test bewijst dat de technische basis voor login, woningherkenning en basisweergave werkt. De test bewijst ook dat de huidige eerste gebruikerservaring onvoldoende richting en waarde communiceert voor deze gebruiker.

De volgende onderdelen blijven **ONBEKEND** en mogen niet als geslaagd of mislukt worden gepresenteerd:

| Open punt | Waarom nog onbekend |
|---|---|
| Mati-kwaliteit | Geen vaste Mati-vraag en geen inhoudelijk antwoord vastgelegd. |
| BAG/PDOK-provenance | De adresbron is in deze gebruikerstest niet gecontroleerd. |
| MijnHuisDossier | Niet vastgesteld of de laag ontbreekt, verborgen is of niet werd herkend. |
| Uploadlimiet | Het verschil tussen 18,7 MB en 20 MB moet technisch worden gereproduceerd. |
| Herhaalbaarheid | Eén gebruiker is onvoldoende voor een algemene productconclusie. |

## P0/P1-vervolgacties

**P0 — technische responsefout.** Reproduceer de fout met browserconsole en networklog. Leg endpoint, HTTP-status, content-type en responseprefix vast zonder persoonsgegevens of tokens te loggen. Herstel daarna de fout zodat de client bij een niet-JSON-response een neutrale foutmelding toont en geen HTML probeert te parsen.

**P0 — eerste gebruikerswaarde.** Maak de primaire vervolgstap zichtbaar in het klantportaal. De gebruiker moet direct kunnen begrijpen wat hij met het WoningPaspoort, MijnHuisDossier en Mati kan doen. Dit moet eerst met enkele echte gebruikers worden hertest voordat de oplossing als bewezen wordt gemarkeerd.

**P1 — Mati-vindbaarheid.** Onderzoek een vaste, herkenbare toegang tot Mati op woning- en relevante dossierpagina’s. Een roboticoon dat alleen na een specifieke klik zichtbaar wordt, is voor een nieuwe gebruiker onvoldoende voorspelbaar.

**P1 — MijnHuisDossier en aanvullen.** Maak de persoonlijke dossierlaag zichtbaar en voeg een duidelijke actie toe waarmee de gebruiker gegevens kan aanvullen. De woninglaag en persoonlijke laag moeten in gewone taal worden uitgelegd.

**P1 — uploadfeedback.** Controleer de werkelijke serverlimiet, de frontend-validatie en de foutmelding. De vermelde limiet en de feitelijke acceptatie moeten overeenkomen. Een bestand dat wordt geweigerd moet een begrijpelijke reden geven.

**Open gate — BAG/PDOK en Mati.** De case wordt pas verder geopend wanneer de adresprovenance read-only is gecontroleerd en de vaste Mati-vraag met het werkelijke antwoord is vastgelegd.

## Besluit

Golden Case #003 is voorlopig **PARTIAL/PARKED**. De basisactivatie is geslaagd, maar de inhoudelijke casevalidatie is nog niet compleet. De test is geslaagd als PoC-instrument omdat hij concreet zichtbaar maakt waar de eerste gebruikerswaarde, navigatie, Mati-vindbaarheid, dossieraanvulling en foutafhandeling tekortschieten.

De juiste vervolgstap is niet een grote redesign. Eerst worden de HTML-in-JSON-fout, de zichtbaarheid van de kernbegrippen en de eerste actie hersteld. Daarna wordt dezelfde meetflow opnieuw uitgevoerd met Darryl of een volgende echte gebruiker. Alleen herhaalbare observaties mogen de P0-status en de voorlopige CONDITIONAL GO-status veranderen.

**Bron:** door Patrick aangeleverd gebruikerstestrapport en screenshot van 11 september 2026.  
**Status van bewijs:** echte gebruikersobservatie; nog geen volledige 36-vragen-MATI-capture en geen BAG/PDOK-verificatie.
