# Comfortabel Digital — de kern

## Samenvatting

Comfortabel Digital is de digitale infrastructuur rond de woning. De kern bestaat uit **twee gekoppelde, maar duidelijk gescheiden dossiers**: het adresgebonden **WoningPaspoort** en het persoonsgebonden **MijnHuisDossier**. Op basis van deze twee bronnen geeft **MATI** — de AI-huisconciërge — bewoners en eigenaren begrijpelijke informatie, analyses en vervolgstappen.

De schaalambitie is groot: uiteindelijk moeten ongeveer **8.500.000 woningen** digitaal kunnen worden geactiveerd. Dat kan niet door iedere woning handmatig volledig te laten invoeren. Daarom is een tweede AI-laag nodig: **YEPI**. YEPI ondersteunt Intake Coaches bij het accuraat opbouwen van woningpaspoorten en helpt gebruikers later zelfstandig om hun dossier via een app aan te vullen.

> **In één zin:** Comfortabel Digital bouwt de digitale infrastructuur van de woning, vult die schaalbaar met betrouwbare data en gebruikt AI om bewoners en professionals betere beslissingen te laten nemen.

## 1. De twee infrastructuren

### 1.1 Het adresgebonden WoningPaspoort

Het **WoningPaspoort** hoort primair bij de woning als fysiek en juridisch object. De identiteit wordt bepaald door het adres en de bijbehorende openbare of officieel bevestigde broninformatie. Denk aan adresgegevens, BAG-identiteit, bouwjaar, oppervlakte en andere gegevens die aan de woning zijn gekoppeld.

Het WoningPaspoort blijft bestaan wanneer de eigenaar of bewoner verandert. Het is daarmee de digitale woninghistorie: een langdurige, adresgebonden basislaag waarop inspecties, documenten, onderhoud, foto-evidence en relevante gebeurtenissen kunnen worden aangesloten.

De bronstatus is altijd belangrijk. Een gegeven kan bijvoorbeeld automatisch uit een openbare bron komen, door een gebruiker zijn aangeleverd, door een professional zijn geregistreerd of nog onbekend zijn. Het WoningPaspoort mag geen technische zekerheid suggereren wanneer de bron daarvoor onvoldoende is.

### 1.2 Het persoonsgebonden MijnHuisDossier

Het **MijnHuisDossier** bevat wat de eigenaar, bewoner of gebruiker over de woning weet, ervaart, toevoegt en besluit. Het gaat bijvoorbeeld om persoonlijke documenten, gebruiksinformatie, wensen, vragen, meldingen, foto’s, ervaringen en geplande acties.

Het MijnHuisDossier is dus niet hetzelfde als de objectieve identiteit van de woning. Het is de persoonlijke laag rondom het wonen. Een gebruiker kan informatie aanvullen, maar een persoonlijke notitie wordt niet automatisch een officieel woningfeit. Ook hier blijven herkomst, datum, status en eventuele verificatie zichtbaar.

### 1.3 De relatie tussen beide lagen

De twee infrastructuren zijn gekoppeld aan dezelfde woning, maar hebben een verschillende betekenis. Het WoningPaspoort beschrijft **welke woning** het betreft en welke brongebonden informatie daarover beschikbaar is. Het MijnHuisDossier beschrijft **wat de gebruiker met die woning beleeft, weet, bezit, plant en vraagt**.

| Onderdeel | WoningPaspoort | MijnHuisDossier |
|---|---|---|
| Identiteit | Adresgebonden woning | Persoonsgebonden gebruiker/eigenaar |
| Continuïteit | Blijft bij de woning | Verandert met gebruiker, rol en relatie |
| Voorbeelden | BAG-adres, bouwjaar, oppervlakte, inspecties, onderhoudshistorie | Documenten, vragen, foto’s, wensen, meldingen, plannen |
| Bron | Openbare bron, professional, bevestigde registratie | Gebruiker, professional, document of gekoppelde bron |
| Status | Feit, bronstatus, verificatie, onbekend | Ingebracht, beoordeeld, gepland, uitgevoerd, onbekend |
| Doel | Digitale identiteit en historie van de woning | Persoonlijke context en handelingsdossier |

## 2. MATI: de AI-laag voor informatie en advies

**MATI** gebruikt de relevante informatie uit het WoningPaspoort en het MijnHuisDossier om bewoners en eigenaren te helpen. MATI kan bekende feiten samenvatten, ontbrekende gegevens benoemen, documenten en foto’s helpen interpreteren, onderhoudsinformatie structureren en mogelijke vervolgstappen voorstellen.

MATI is geen bouwkundige goedkeurder en geeft geen automatische veiligheidsverklaring. De bot moet steeds onderscheid maken tussen **FEIT**, **AFLEIDING** en **ONBEKEND**. Een geregistreerde afwezigheid van een onderhoudsmelding betekent bijvoorbeeld niet dat er in werkelijkheid geen gebrek bestaat.

De rol van MATI is daarom praktisch en betrouwbaar:

> MATI helpt de gebruiker begrijpen wat er in beide dossiers staat, wat daar redelijk uit volgt, wat nog onbekend is en welke volgende actie logisch kan zijn.

Iedere nieuwe module moet eindigen met de vraag: **welke beslissing kan MATI nu verantwoord nemen?** Als de bronbasis onvoldoende is, is de juiste beslissing soms dat MATI nog geen inhoudelijk oordeel kan geven en eerst gerichte informatie moet opvragen.

## 3. YEPI: de AI-laag voor schaalbare activatie

Om miljoenen woningen te activeren is alleen een gebruikersapp niet genoeg. De invoer moet accuraat, snel en schaalbaar worden georganiseerd. Daarvoor is **YEPI** bedoeld.

YEPI ondersteunt in eerste instantie een **Intake Coach**. De Intake Coach voert een telefonische of digitale intake uit en YEPI helpt om antwoorden consequent te structureren, ontbrekende gegevens te herkennen, vervolgvragen te formuleren en fouten of tegenstrijdigheden te signaleren.

In een volgende fase kan YEPI gebruikers rechtstreeks in een app begeleiden. De gebruiker hoeft dan niet zelf te begrijpen welke technische vragen belangrijk zijn. YEPI stelt gerichte vragen, gebruikt waar mogelijk adresgebonden openbare data, vraagt alleen noodzakelijke aanvullingen en helpt foto’s of documenten op de juiste plaats in het dossier te zetten.

YEPI is daarmee primair een **activatie- en datakwaliteitsbot**. MATI is primair een **informatie- en adviesbot**.

| AI-laag | Hoofdtaak | Belangrijkste gebruiker | Resultaat |
|---|---|---|---|
| YEPI | Intake, aanvulling, controle en structurering | Intake Coach en bewoner | Een bruikbaar en bronbewust woningdossier |
| MATI | Uitleg, analyse, advies en vervolgbeslissing | Bewoner, eigenaar en professional | Begrip, actie en betere woonbeslissingen |

## 4. De schaal naar 8.500.000 woningen

De ambitie om ongeveer **8.500.000 woningpaspoorten** te activeren is een strategische schaalambitie, geen claim dat dit al gerealiseerd is. De belangrijkste consequentie is dat Comfortabel niet mag werken alsof iedere woning een los maatwerkproject is.

De schaalstrategie bestaat uit vier principes. Ten eerste wordt de woning één keer adresgebonden geïdentificeerd en daarna steeds verder verrijkt. Ten tweede worden openbare bronnen gebruikt waar dat verantwoord kan, zodat dubbele invoer wordt beperkt. Ten derde helpt YEPI bij intake en datakwaliteit, zodat menselijke capaciteit wordt ingezet waar oordeel of contact echt nodig is. Ten vierde gebruikt MATI de opgebouwde dossierstructuur om informatie en vervolgstappen per gebruiker relevant te maken.

De gewenste keten is:

```text
Adres en openbare brondata
          ↓
   WoningPaspoort
          ↓
Gebruiker / eigenaar vult aan
          ↓
   MijnHuisDossier
          ↓
 YEPI controleert en structureert
          ↓
 MATI informeert, analyseert en adviseert
          ↓
 Betere actie, onderhoud en digitale woninghistorie
```

## 5. Wat Comfortabel Digital in essentie is

Comfortabel Digital is dus niet alleen een onderhoudsbedrijf met een app. Het is een **AI-gedreven digitale vastgoed- en wooninfrastructuur** waarin de identiteit van de woning, de persoonlijke context van de gebruiker en intelligente begeleiding samenkomen.

De onderhoudsdienstverlening is een belangrijke toepassing, maar niet het volledige product. De structurele waarde zit in het steeds betere dossier: betrouwbare woningdata, persoonlijke context, duidelijke bronstatus, onderhoudshistorie en een AI-laag die daar verantwoord mee werkt.

Het verdienpotentieel ontstaat wanneer deze infrastructuur terugkerende waarde levert aan meerdere partijen, bijvoorbeeld bewoners, eigenaren, vastgoedorganisaties, serviceproviders en professionele woningbeheerders. Welke segmenten en prijsmodellen het sterkst zijn, moet in de pilot met echte gebruikers en organisaties worden gevalideerd.

## 6. Grenzen en betrouwbaarheid

De kernarchitectuur werkt alleen wanneer de datagrenzen helder blijven. Openbare adresdata is niet hetzelfde als een bouwkundige keuring. Een gebruikersnotitie is niet automatisch een geverifieerd feit. Een AI-afleiding is geen meting. Een score is een inspectie-uitkomst en geen algemene veiligheidsgoedkeuring.

Daarom moet ieder relevant antwoord herleidbaar zijn naar de gebruikte bron en status. Persoonsgebonden informatie mag niet zonder grondslag in klantzichtbare samenvattingen terechtkomen. Interne observaties blijven intern. De gebruiker moet kunnen zien wat bekend is, wat wordt afgeleid en wat nog onbekend is.

## 7. Relatie met de huidige PoC

De huidige PoC toetst precies deze kern. De technische basis voor WoningPaspoort, MijnHuisDossier, MATI, public-data-verrijking, onderhoud en inspecties is gebouwd en getest. Model C blijft voorlopig een offline referentiemodel. Darryl en Golden Case #003 staan bewust geparkeerd; de volgende stap is de meetdag met vijf echte gebruikers.

Tijdens die meetdag wordt niet vooraf aangenomen dat de kern werkt. We meten onder andere of gebruikers kunnen activeren, hun juiste woning herkennen, het dossier begrijpen, MATI vertrouwen, een concrete actie uitvoeren en terugkeerintentie tonen. Alleen gemeten resultaten worden als PoC-evidence toegevoegd.

## Besluitzin

> **Comfortabel Digital bestaat uit twee gekoppelde infrastructuren: het adresgebonden WoningPaspoort en het persoonsgebonden MijnHuisDossier. YEPI helpt deze infrastructuur schaalbaar en accuraat te vullen; MATI gebruikt beide dossiers om bewoners en eigenaren betrouwbare informatie, analyses en adviezen te geven. Dat is de kern van Comfortabel Digital.**

## Status van dit document

Dit document beschrijft de productkern en de beoogde schaalrichting. Het is geen claim dat 8.500.000 woningen al zijn geactiveerd, dat commerciële product-market fit bewezen is of dat alle toekomstige AI-functionaliteit al beschikbaar is. De vijf-gebruikers-PoC is de eerstvolgende validatiestap.
