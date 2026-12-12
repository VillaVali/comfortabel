# Golden Case #001 — Praktijkcontrole v1.0

**Datum:** 4 september 2026  
**Casus:** Manon Sibie, Cor Bruijnweg 94, Wormerveer  
**Rol in de PoC:** best-case baseline; geen representatieve gemiddelde klant  
**Status:** gecontroleerd op database-evidence, drie klantgestuurde Mati-antwoorden, de afgeronde onderhoudsflywheel en een geslaagde menselijke hercontrole van de nieuwste onderhoudstaal.

## Doel en afbakening

Deze controle beoordeelt de actuele doorwerking van een goed gevuld Woningpaspoort naar de afgeronde nulmeting, het onderhoudsoverzicht en Mati. De casus is nadrukkelijk geen bouwkundige keuring en ook geen bewijs van gemiddelde klantadoptie. De basis is de actuele productie-evidence, niet eerder gegenereerde tekst.

## Gemeten dossier- en inspectiestatus

| Onderdeel | Gemeten status | Interpretatie |
|---|---:|---|
| Paspoortstatus | Gevalideerd | De waarde-features zijn beschikbaar voor de actieve eigenaar. |
| Abonnement | Digital | Past bij de beschikbare klantfunctionaliteit. |
| Eigenaarstoegang | 1 actieve eigenaar | Geen ongeautoriseerde toegang in de gemeten koppeling. |
| Nulmetingen | 1 afgerond | De eenmalige nulmetingregel wordt gerespecteerd. |
| Checklistdekking | 22 items | 10 goed, 8 aandacht, 3 urgent, 1 niet van toepassing, 0 onbekend. |
| Inspectiescore | 64/100, klasse C | Alleen de uitkomst van deze specifieke inspectie. |
| Deelcijfers | 90 / 70 / 33 / 38 / 88 | Installaties, Bouwkundig, Veiligheid, Vocht & Ventilatie, Energie. |
| Documenten | 36 totaal | 10 keuringen, 9 foto’s en 17 overige documenten. |
| Contextueel gekoppelde foto’s | 0 in de historische nulmeting | De nieuwe fotofunctie is later gebouwd; bestaande foto’s zijn algemeen gekoppeld. |
| Onderhoud | 1 urgent punt, afgerond | Gepland en uitgevoerd op 5 september 2026 om 10:00 lokale tijd; afgerond door Villa Vali Projects met acrylaatkit en foto als afrondbewijs geregistreerd. |

## Productcompleetheid versus klantclaim

De huidige productregel voor dossiercompleetheid komt op **80/100 (Uitstekend)**. Deze score telt ingevulde paspoortvelden, ten minste één document, ten minste één foto en profielcontactgegevens. Zij telt niet de kwaliteit, actualiteit of inspectiegebondenheid van de 36 documenten.

> **Besluit:** de uitspraak “het paspoort is compleet” mag in deze casus uitsluitend als een gebruiks- of datavolledigheidsoordeel worden gelezen. Het is geen bewijs dat alle bouwkundige details, bronverificaties of onderhoudsrisico’s volledig zijn vastgesteld.

Twee belangrijke open datapunten blijven bestaan: het energielabel en de WOZ-waarde. Ook is de adresbron nog klantopgave (`customer`) en niet met PDOK/BAG gevalideerd. Dat is binnen deze casus zichtbaar als **ONBEKEND** en is niet stilzwijgend aangevuld.

## Mati-praktijktoets

| Vraagthema | Beoordeling | Evidence |
|---|---|---|
| Dak | Pass | Zadeldak, dakpannen en aanwezige dakisolatie worden als feiten benoemd; staat, Rc-waarde en keuring worden als onbekend gehouden. |
| Actueel onderhoud | Pass | Het urgente lekkende raamkozijn is gepland, uitgevoerd en afgerond geregistreerd. Het bewijs vermeldt uitvoering door Villa Vali Projects met acrylaatkit en verwijst naar de gekoppelde foto. De menselijke hercontrole bevestigde dat Mati uitsluitend spreekt over “geen andere geregistreerde openstaande onderhoudsmeldingen” en expliciet geen afwezigheid van andere gebreken claimt. |
| Onzekerheid | Pass | Verborgen gebreken, fysieke controle, exacte isolatiewaarden en installatieconditie worden niet als feiten gepresenteerd. |
| Scoregebruik | Pass | De klasse C wordt als inspectie-uitkomst gebruikt, niet als bewijs over één afzonderlijk woningonderdeel. |

## Bevindingen en PoC-oordeel

| Aspect | Oordeel | Toelichting |
|---|---|---|
| Dossier → inspectie | Pass | Eén afgeronde nulmeting met volledige checklist-registratie is aanwezig. |
| Inspectie → score | Pass, met begrenzing | Score en deelcijfers zijn traceerbaar, maar blijven inspectie-uitkomsten. Model C is alleen offline referentie. |
| Inspectie → onderhoud | Pass, met bewijs | Het urgente punt is doorgezet van in behandeling naar gepland, uitgevoerd en afgerond. De datums, afrondtekst, foto-evidence en auditregels zijn aanwezig. |
| Documenten/foto’s → inspectie-evidence | Gedeeltelijk pass | Documenten en foto’s bestaan, maar de historische nulmeting heeft nog geen foto per checklistitem. |
| Mati Trust Layer | Pass voor deze gate | Feit, onbekendheid en inspectiebeperking worden goed behandeld. De klantgestuurde hercontrole bevestigde de veilige onderhoudsformulering en de expliciete beperking dat dossierafwezigheid geen bewijs is van afwezigheid van gebreken. |
| Representativiteit | Niet bewezen | Deze georganiseerde en goed voorbereide casus mag niet als gemiddelde pilotervaring worden geëxtrapoleerd. |

## Volgende noodzakelijke actie

De operationele vervolgstap is niet een nieuwe nulmeting: het bestaande urgente onderhoudspunt is op basis van Patrick’s bevestiging doorgezet naar `gepland`, `uitgevoerd` en `afgerond`, alle drie gekoppeld aan 5 september 2026 om 10:00 lokale tijd. Villa Vali Projects heeft het raamkozijn met acrylaatkit afgekit; de aangeleverde foto is als afrondbewijs geregistreerd. De onderhoudsflywheel is hiermee technisch en operationeel doorlopen.

De tweede actie is uitgevoerd als menselijke Mati-hercontrole. Mati antwoordde dat er naast het raamkozijn geen andere **geregistreerde openstaande onderhoudsmeldingen** zijn en voegde correct toe dat dit niet bewijst dat elders in of aan de woning geen andere gebreken bestaan. Deze Trust Layer-gate is daarmee voor Golden Case #001 geslaagd.
