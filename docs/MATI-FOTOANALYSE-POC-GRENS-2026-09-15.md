# Mati-fotoanalyse — PoC-grens en veiligheidskader

**Status:** geïmplementeerde PoC-flow, nog te valideren met echte pilotgebruikers.  
**Doel:** de klant kan een woningfoto en gerichte vraag delen met Mati, zodat de klant sneller begrijpt welke vervolgstap passend kan zijn.

## Wat deze versie doet

Mati accepteert uitsluitend JPG-, PNG- en WEBP-foto’s tot 10 MB. De klant geeft een korte contextvraag mee. De analyse wordt alleen uitgevoerd voor een gebruiker die toegang heeft tot de betreffende woning en waarvoor Mati volgens het pakket en de validatiestatus beschikbaar is.

De uitkomst volgt altijd dezelfde structuur: **FEIT**, **AFLEIDING**, **ONBEKEND** en **AANBEVOLEN VERVOLGSTAP**. De app voegt vast toe dat één foto geen inspectie of technisch oordeel vervangt. Een mogelijk direct veiligheidsrisico leidt uitsluitend tot een voorzichtige escalatieboodschap; niet tot een diagnose.

| Onderdeel | PoC-gedrag | Datagrens |
|---|---|---|
| Foto analyseren | De foto wordt tijdelijk naar de server en visionanalyse gestuurd om de vraag te beantwoorden. | Alleen de geautoriseerde gebruiker en de geselecteerde woning. |
| Foto bewaren | Alleen wanneer de gebruiker het vakje **‘Bewaar deze foto ook in mijn Woningpaspoort’** expliciet aanvinkt. | Dan wordt een S3-referentie als document bij de eigen woning bewaard. |
| Chatgeschiedenis | De vraag en het antwoord worden als chatbericht bewaard. | Geen foto-bytes in de database. |
| Auditlog | Registratie van gebruiker, woning, mime-type, bytegrootte, opslagkeuze en uitkomststatus. | Geen foto, prompt of volledige analysebody in de auditlog. |

## Wat deze versie nadrukkelijk niet doet

Mati stelt geen schade, oorzaak, ernst, veiligheid, bouwkundige kwaliteit of offerteprijs vast. Mati keurt geen werk goed en doet geen autonome onderhoudsboeking. De analyse is ook geen vervanging voor een fysieke inspectie, specialist of noodhulp.

De foto wordt niet automatisch aan een inspectieonderdeel gekoppeld, niet automatisch in het WoningPaspoort opgeslagen en niet gebruikt voor andere woningonderdelen zonder de expliciete opslagkeuze van de klant.

De MijnComfortabel-app heeft **geen** trainings- of hergebruikspipeline voor deze foto’s. Een analyseverzoek gebruikt de foto uitsluitend om het antwoord op de door de klant gestelde vraag te genereren. Bewaar- en retentiebeleid van de onderliggende AI-provider zijn een afzonderlijk leveranciers- en AVG-controlepunt; dit document doet daarover geen ongeverifieerde belofte.

## Testscenario voor de pilot

Laat één gebruiker zonder uitleg Mati openen, een foto kiezen en de vraag typen: **“Wat valt je op en wat is een logische volgende stap?”** Leg vast of de gebruiker begrijpt dat de foto tijdelijk wordt gebruikt, de opslagkeuze ziet, de FEIT/AFLEIDING/ONBEKEND-structuur begrijpt en of de vervolgstap praktisch voelt.

### Welke beslissing kan Mati nu nemen?

Mati kan een gebruiker helpen kiezen tussen **zelf extra bewijs verzamelen**, **een bestaande melding aanvullen**, **een passende vakdeskundige laten meekijken** of **directe veiligheidsactie overwegen bij mogelijk acuut gevaar**. Mati mag niet beslissen dat een gebrek bewezen is, dat uitvoering nodig is of dat een prijs redelijk is.
