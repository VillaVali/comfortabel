# COMFORTABEL PoC — Baseline & Execution Plan

**Opgesteld door:** Manus AI  
**Datum:** 3 september 2026  
**Status:** Baseline-analyse; uitvoering van de PoC moet nog starten

## 1. Doel en beoordelingskader

Deze Proof of Concept moet niet aantonen dat MijnComfortabel als demo kan worden getoond. De PoC moet aantoonbaar maken of een echte woning, vanaf een echt adres en met beperkte input van een echte gebruiker, kan worden omgezet in een bruikbaar Woningpaspoort met voldoende betrouwbare onderhoudsinzichten en een begrijpelijke vervolgstap.

De beoordeling gebruikt vier statussen: **BEWEZEN** betekent getest met passend bewijs; **AANNEMELIJK** betekent dat de architectuur of bestaande code een sterke indicatie geeft maar de end-to-end-bewijslast ontbreekt; **ONBEWEZEN** betekent dat het onderdeel niet aantoonbaar met echte PoC-data is getest; **GEFAALD** betekent dat een test is uitgevoerd maar niet aan het criterium voldeed.

## 2. Technische nulmeting

De huidige workspace bevat een React 19 + Tailwind 4 frontend, een Express 4 backend met tRPC 11, Drizzle ORM en een MySQL/TiDB-database. Authenticatie loopt via sessiecookies en beschermde procedures. De codebase ondersteunt nog zowel het legacy-model (`customers.userId` en `properties.customerId`) als het nieuwe adresgebonden model met `propertyMembers`.

Op het moment van deze baseline zijn de bestaande geautomatiseerde tests groen: **7 testbestanden en 132 tests geslaagd**. De TypeScript-check is eveneens geslaagd met **0 fouten**. Dit is bewijs van regressievrije code op unit- en integratietestniveau, maar geen bewijs dat de volledige PoC-keten met echte woningen en echte gebruikers werkt.

| Onderdeel | Huidige status | Beoordeling | Bewijs / beperking |
|---|---|---:|---|
| Accountregistratie en login | Aanwezig | AANNEMELIJK | Auth-routes en tests bestaan; echte PoC-gebruikerstest ontbreekt |
| Adres invoeren en woning claimen | Aanwezig | AANNEMELIJK | `createOrClaim`, adresnormalisatie en property-membership bestaan; volledige uitzonderingsmatrix moet nog worden uitgevoerd |
| Dubbele claim / toegangsrechten | Aanwezig | AANNEMELIJK | Nieuwe en legacy toegangslogica plus integratietests bestaan; echte multi-user test ontbreekt |
| Openbare woningdata | Datamodel aanwezig | ONBEWEZEN | BAG-velden bestaan (`bagId`, `bagObjectId`, validatiestatus), maar er is in de baseline geen bewezen live dataverbindingsketen vastgesteld |
| Intake / YEPI | Geen afzonderlijke bewezen YEPI-flow vastgesteld | ONBEWEZEN | Onboarding bestaat, maar adaptieve intake met overslaan, bevestigen, inconsistenties en “weet ik niet” moet afzonderlijk worden bewezen |
| Documentupload | Aanwezig | AANNEMELIJK | S3/storage-gebaseerde upload en clientroute bestaan; extractie uit documenten is niet bewezen |
| Foto’s | Basisvelden bestaan | ONBEWEZEN | Foto-URL/checklist-velden bestaan, maar echte foto-upload, analyse en koppeling moeten worden getest |
| Woningpaspoort | Datamodel en UI aanwezig | AANNEMELIJK | Veel woningvelden, datapunt-tabel, broncategorieën en compleetheidsscore bestaan; bron- en betrouwbaarheidsweergave per datapunt is nog niet end-to-end bewezen |
| Datakwaliteit | Compleetheid en validatiegate aanwezig | AANNEMELIJK | `calculateCompleteness`, validatiestatus en wijzigverzoeken bestaan; correctheid tegen menselijke referentie ontbreekt |
| MATI | AI-assistent met woningcontext | AANNEMELIJK | Streaming chat, woningcontext, quota en validatiegate bestaan; gestructureerde risicobeoordeling, bronvermelding en golden-dataset-evaluatie ontbreken |
| Onderhoudsrisico’s en planning | Datamodel en portal-UI aanwezig | AANNEMELIJK | `maintenanceIssues` en `maintenancePlanning` ondersteunen prioriteit, horizon en kosten; kwaliteit van door MATI gegenereerde adviezen is onbewezen |
| Documentextractie | Niet aangetoond | ONBEWEZEN | Geen bewijs van betrouwbare herkenning van merk, model, datum en uitvoerder uit een echte factuur |
| Onderhoudsactie / commerciële opvolging | Gedeeltelijk aanwezig | ONBEWEZEN | Er zijn onderhouds- en inspectie-entiteiten, maar de volledige lus van advies naar aanvraag, uitvoering en terugschrijven is niet bewezen |
| Partnerdata | Datapunt-architectuur voorbereid | ONBEWEZEN | `propertyDataPoints` ondersteunt bronnen, maar partnerdataset en bevestigingsflow zijn niet uitgevoerd |
| Consent en audit logging | Aanwezig in delen | AANNEMELIJK | `consents`, `auditLog` en Founding 100-leadregistratie bestaan; volledige PoC-eventdekking moet worden gecontroleerd |
| Commerciële betalingsbereidheid | Niet gemeten | ONBEWEZEN | Geen gebruikersscores, prijsproeven, betaalde conversies of concrete koopintentie beschikbaar |
| Schaalbaarheid operations | Niet gemeten | ONBEWEZEN | Handmatige validatie en 0-meting bestaan, maar capaciteit en doorlooptijden zijn nog niet gemeten |

## 3. Wat de huidige code wél en niet bewijst

De codebase bewijst op dit moment dat een relatief complete productbasis bestaat: accounts, address-bound woningpaspoorten, property-membership, validatiegates, documenten, inspecties, onderhoudspunten, planning, rapportage, audit logging, Founding 100-leads en een Mati-chatinterface zijn technisch vertegenwoordigd. De 132 groene tests bewijzen dat belangrijke serverlogica en rechtenmodellen onder gecontroleerde testcondities functioneren.

De codebase bewijst nog niet dat de kernpropositie in de praktijk werkt. Vooral de volgende claims zijn nog onbewezen: automatische verzameling van openbare woningdata, een adaptieve YEPI-intake, betrouwbare extractie uit documenten en foto’s, betrouwbare MATI-adviezen, gebruikerswaarde bij minimaal vijf echte gebruikers, bereidheid om te betalen en een schaalbare operationele onderhoudslus.

Een belangrijk risico is dat velden in het schema en UI-componenten ten onrechte als bewijs van werkende functionaliteit worden geïnterpreteerd. Een tabelkolom, prompt of scherm is geen bewijs dat de onderliggende dataketen betrouwbaar werkt.

## 4. End-to-end PoC-flow en huidige automatiseringsgraad

| Stap | Gewenste uitkomst | Huidige classificatie | Wat moet worden bewezen |
|---|---|---|---|
| Lead naar account | Gebruiker kan registreren en inloggen | AANNEMELIJK | Succesratio en foutgevallen met echte deelnemers |
| Adres naar woning | Eén fysiek adres leidt tot één juist paspoort | AANNEMELIJK | 10 adressen, duplicaat, bestaand account en concurrerende claim |
| Openbare data ophalen | BAG/andere bronnen vullen bekende velden | ONBEWEZEN | Live respons, dekking, bron en foutafhandeling |
| Intake | Alleen relevante ontbrekende informatie uitvragen | ONBEWEZEN | Vraag-aantal, duur, correcties en “weet ik niet” |
| Documenten/foto’s | Relevante feiten veilig herkennen en laten bevestigen | ONBEWEZEN | Minimaal echte factuur, rapport, garantie en foto-set |
| Woningpaspoort | Bronnen, onzekerheid en onbekenden zichtbaar | AANNEMELIJK | Per datapunt controleerbare bronstatus en menselijke review |
| Datakwaliteit | Tegenstrijdigheden zichtbaar en oplosbaar | AANNEMELIJK | Golden Dataset met menselijke referentie |
| MATI-analyse | Risico, prioriteit en advies met onzekerheid | AANNEMELIJK | Gestructureerde evaluatie op dezelfde dataset; geen schijnzekerheid |
| Actieplan | Advies wordt concrete planning of hulpvraag | ONBEWEZEN | Gebruiker voert minimaal één actie uit of vraagt hulp |
| Nieuwe data terug naar paspoort | Uitgevoerde actie verrijkt historie | ONBEWEZEN | Voor/na-registratie met bron en timestamp |
| Commerciële vervolgstap | Gebruiker kiest of betaalt concrete propositie | ONBEWEZEN | Meetbare intentie of betaling, niet alleen complimenten |

## 5. PoC-populatie en testopzet

De eerste technische PoC moet bestaan uit **minimaal tien verschillende woningen**. De selectie moet spreiding hebben in bouwjaar, woningtype, onderhoudsstaat en datavolledigheid. Bij voorkeur worden de woningen verdeeld over ten minste een appartement, tussenwoning, hoekwoning, vrijstaande woning, oudere woning, nieuwere woning, woning met veel documenten en woning met weinig bekende informatie.

Daarna moeten **minimaal vijf echte gebruikers** hun eigen woning doorlopen. Testaccounts of vooraf ingevulde demo-adressen tellen niet als gebruikersbewijs. Voor iedere woning wordt vooraf een menselijke referentie vastgelegd: bekende installaties, onderhoudshistorie, zichtbare gebreken, bekende risico’s en verwachte onderhoudspunten.

De PoC moet met een vaste testcase-template worden uitgevoerd, zodat resultaten vergelijkbaar blijven. Iedere testcase bevat minimaal: woning-ID, adres, woningtype, bouwjaar, beschikbare documenten, bekende referentiegegevens, uitgevoerde stappen, duur, vragen, correcties, AI-uitkomst, menselijke beoordeling, gebruikersscore en eventuele foutmelding.

## 6. KPI-baseline en meetplan

Er is nu nog geen inhoudelijke nulmeting voor echte woningen. Daarom worden onderstaande KPI’s als **nog niet gemeten** geregistreerd; ze mogen niet als nul of als succes worden geïnterpreteerd.

| Domein | KPI | Target voor PoC | Huidige baseline |
|---|---|---:|---:|
| Data | Automatische datadekking van relevante velden | Vaststellen per bron; geen vooraf geforceerd percentage | Niet gemeten |
| Data | Relevante velden ingevuld na intake | ≥ 80% of expliciet “onbekend” met reden | Niet gemeten |
| Data | Velden met controleerbare bron | ≥ 90% van ingevulde kritieke velden | Niet gemeten |
| Intake | Onnodige vragen | Zo laag mogelijk; handmatig beoordeeld | Niet gemeten |
| Intake | Correcties door gebruiker/reviewer | Registreren per woning | Niet gemeten |
| MATI | Correcte observaties en adviezen | Menselijke beoordeling per item | Niet gemeten |
| MATI | Onveilige adviezen | 0 toegestaan | Niet gemeten |
| MATI | Hallucinaties | 0 op kritieke feiten | Niet gemeten |
| Product | Complete kernflow | 5 van 5 gebruikers doorlopen kernflow | Niet gemeten |
| Gebruiker | Begrip van woningstaat | Gemiddeld ≥ 7/10 als werkhypothese | Niet gemeten |
| Gebruiker | Waargenomen waarde | Gemiddeld ≥ 7/10 als werkhypothese | Niet gemeten |
| Commercie | Concrete betalingsintentie | Ten minste bewijs bij meerdere deelnemers; exact target na prijsproef | Niet gemeten |

De targets zijn werkhypotheses voor de PoC, geen vooraf goedgekeurde go/no-go-beslissing. Vooral MATI-veiligheid is een harde grens: één potentieel gevaarlijk advies vraagt om blokkeren, prompt- of productaanpassing en herhaling van de test.

## 7. Kritieke risico’s en blockers

| ID | Ernst | Risico / gap | Impact | Eerste controle |
|---|---|---|---|---|
| POC-001 | Blocker | Geen bewezen end-to-end run met 10 echte woningen | De hoofdvraag kan niet worden beantwoord | Testpopulatie vastleggen en baseline-run uitvoeren |
| POC-002 | Critical | Geen bewezen live openbare woningdataverbinding | Automatische belofte kan demo-only zijn | Eén adres door volledige bronketen volgen en logs bewaren |
| POC-003 | Critical | YEPI is als aparte adaptieve intake niet aantoonbaar | Datacompleetheid kan handmatig lijken | Intake testcase met skip, conflict en onbekend uitvoeren |
| POC-004 | Critical | MATI-output is vrije chat en niet automatisch een gevalideerd rapport | Risico op niet-herleidbare of onveilige adviezen | Gestructureerde evaluatie met menselijke reviewer |
| POC-005 | Critical | Document- en foto-extractie niet bewezen | Belangrijke woningdata kan fout worden overgenomen | Echte documenten/foto’s met broncontrole testen |
| POC-006 | Major | Geen volledige onderhouds-flywheel bewezen | Commerciële kernlus is onbewezen | Eén advies naar actie en terugschrijving volgen |
| POC-007 | Major | Geen commerciële prijsproef of betaling | Waarde is niet commercieel gevalideerd | Concrete proposities en betaalvraag testen |
| POC-008 | Major | Handmatige validatie/0-meting-capaciteit onbekend | Opschaling kan operationeel vastlopen | Tijd per validatie en intake meten |
| POC-009 | Major | Bronstatus en betrouwbaarheid niet overal zichtbaar op datapuntniveau | Gebruiker kan onzekerheid verkeerd begrijpen | Datapunt-audit op 10 woningen |
| POC-010 | Improvement | `todo.md` bevat verouderde open items die inmiddels opgelost zijn | Prioritering en rapportage raken vervuild | Todo opschonen na inhoudelijke verificatie |

## 8. PoC-gates

| Gate | Vraag | Voorlopige status | Beslissend bewijs |
|---|---|---|---|
| Gate 1 — Data | Kunnen voldoende betrouwbare woningdata worden verzameld? | ONBEWEZEN | 10 woningen, dekking, bron en conflictmeting |
| Gate 2 — Intake | Kan YEPI het paspoort efficiënt completeren? | ONBEWEZEN | 5 gebruikers, tijd, vragen, correcties en volledigheid |
| Gate 3 — MATI | Levert MATI betrouwbare, veilige inzichten? | ONBEWEZEN | Golden Dataset, reviewer-score, 0 gevaarlijke adviezen |
| Gate 4 — Product | Kan de gebruiker de volledige kernflow doorlopen? | AANNEMELIJK | 5 volledige gebruikersruns met foutregistratie |
| Gate 5 — User value | Ervaart de gebruiker aantoonbare waarde? | ONBEWEZEN | Scores, gedrag, bezwaren en hergebruikintentie |
| Gate 6 — Commerce | Is er koop- of betalingsbewijs? | ONBEWEZEN | Concrete proposities, intentie en waar mogelijk betaling |
| Gate 7 — Scale | Is opschaling technisch en operationeel verantwoord? | ONBEWEZEN | Doorlooptijd, handmatige arbeid, foutlast en capaciteit |

## 9. Geprioriteerd execution plan

### Stap 0 — PoC-governance en bewijsstructuur (hoogste urgentie)

Maak één centraal PoC-register met testwoning-ID’s, testcase-ID’s, evidence-links, bugstatus, menselijke referenties en gate-statussen. Leg vast welke stappen automatisch, AI-assisted, menselijk, prototype of ontbrekend zijn. Dit voorkomt dat bestaande UI of schema’s later als bewijs worden gepresenteerd.

**Go/no-go voor stap 0:** het register, de testcase-template en de evidence-structuur zijn beschikbaar voordat inhoudelijke claims worden gedaan.

### Stap 1 — Technische smoke test van de kernflow

Voer eerst één gecontroleerde maar echte end-to-end flow uit: registratie, login, adresclaim, woningtoegang, documentupload, bestaande onderhoudsweergave, Mati-toegang na validatie en rapportage. Gebruik hierbij geen fictieve claim over automatisch opgehaalde data. Elke ontbrekende stap wordt als gap geregistreerd.

**Doel:** snel bepalen waar de keten feitelijk breekt, niet alvast polish bouwen.

### Stap 2 — Databronnen en woningidentiteit

Test meerdere echte adressen, inclusief een nieuw adres, bestaand paspoort, fout adres en al geclaimd adres. Controleer welke velden daadwerkelijk automatisch worden gevuld, met welke bron, welke status en welke foutafhandeling. Als BAG of andere bronnen niet live beschikbaar zijn, wordt dat als blocker gemarkeerd en niet als toekomstige automatisering meegerekend.

### Stap 3 — Intake/YEPI valideren

Bepaal eerst welke intake nu werkelijk bestaat. Test vervolgens of bekende velden worden overgeslagen, onbekende waarden toegestaan zijn, conflicten worden gesignaleerd en relevante vervolgvragen ontstaan. Als dit momenteel een statische onboarding of formulier is, rapporteren we dat eerlijk als prototype of handmatige workflow en bouwen we alleen de minimaal noodzakelijke verbetering.

### Stap 4 — Documenten, foto’s en broncontrole

Gebruik echte facturen, onderhoudsrapporten, garanties, installatiegegevens en foto’s. Test extractie alleen wanneer deze daadwerkelijk bestaat. Iedere herkende waarde wordt door een menselijke reviewer gecontroleerd voordat die als paspoortfeit wordt opgeslagen. Bij ontbrekende extractie is handmatige invoer toegestaan, maar die stap wordt expliciet als menselijk geregistreerd.

### Stap 5 — MATI-evaluatie en AI-governance

Maak een kleine golden dataset met menselijke referentie. Laat MATI per woning een overzicht, bekende feiten, onzekerheden, risico’s, prioriteiten, advies en ontbrekende informatie leveren. Beoordeel ieder item als correct, gedeeltelijk correct, onvoldoende onderbouwd, onjuist, gemist of potentieel gevaarlijk. Onzekerheid moet zichtbaar blijven; MATI mag geen veiligheid, wettelijke conformiteit of bouwkundige deugdelijkheid suggereren zonder bewijs.

### Stap 6 — Gebruikersruns en waarde

Laat minimaal vijf echte gebruikers hun eigen woning doorlopen. Meet niet alleen complimenten, maar tijd, uitval, correcties, vragen, begrip, concrete vervolgacties en bezwaren. Gebruik de vijf vaste waardevragen uit de PoC en voeg een concrete betaalvraag toe.

### Stap 7 — Onderhouds-flywheel en commerciële proef

Volg minimaal één onderhoudspunt van signalering naar begrijpelijke actie, aanvraag of planning en terug naar de woninghistorie. Test daarna één concrete commerciële propositie, bijvoorbeeld een betaalde 0-meting of onderhoudsservice. Intentie wordt apart geregistreerd van betaling; beide mogen niet door elkaar worden gehaald.

### Stap 8 — Gate review en besluit

Maak een CEO/investor readout met bewijslinks, KPI-scorecard, failed assumptions, technische en operationele schuld, top-risico’s, capaciteit en maximaal drie besluiten. De voorlopige aanbeveling vóór uitvoering is **CONDITIONAL GO**: de productbasis is sterk genoeg om de PoC te starten, maar geen enkele kernclaim over echte datadekking, YEPI, MATI-betrouwbaarheid, commerciële waarde of schaalbaarheid is al bewezen.

## 10. Wat nu niet doen

Bouw nu geen nieuwe polish, animaties, uitgebreide referralflows, marketingautomatisering of volledige datapunt-UI-refactor voordat de kernflow met echte woningen is gemeten. Verbeteringen zijn alleen urgent wanneer ze een PoC-gate blokkeren, een veiligheidsrisico oplossen, bewijsregistratie mogelijk maken of een fundamentele gebruikersbarrière wegnemen.

De bestaande openstaande todo-items voor e-maildrips, referralcodes, heartbeat-jobs, funnel-analytics en leaderboard zijn voor deze PoC niet de eerste prioriteit. Eerst moeten data, intake, MATI, user value en commerciële bewijsvoering worden vastgesteld.

## 11. Eerste Founder-beslissing

Patrick hoeft op dit moment slechts één beslissing te nemen: **goedkeuring om de PoC-testpopulatie van tien woningen en minimaal vijf echte gebruikers samen te stellen**. Daarna kan de uitvoering zelfstandig starten met stap 0 en stap 1. Een productwijziging is nu nog niet gerechtvaardigd; eerst moet de smoke test aantonen welke gap daadwerkelijk urgent is.

## 12. Conclusie van deze baseline

MijnComfortabel is geen lege demo. Er is een substantiële technische productbasis met toegangsbeheer, woningpaspoort, onderhoud, documenten, rapportage, validatie en Mati. Tegelijkertijd is de centrale hypothese van Comfortabel nog niet bewezen volgens de strengere PoC-definitie uit de opdracht. De juiste volgende stap is daarom geen brede featurebouw, maar gecontroleerde uitvoering met echte woningen, menselijke referenties en reproduceerbaar bewijs.

**Voorlopige classificatie: CONDITIONAL GO naar PoC-uitvoering; nog geen GO naar opschaling.**

> Een groene test suite bewijst dat de code onder testcondities werkt. Zij bewijst niet dat een echte woning betrouwbaar wordt begrepen, dat MATI veilig adviseert of dat een gebruiker wil betalen. Dat bewijs moet nu afzonderlijk worden verzameld.

## Bijlage A — Vereiste evidence per kernstap

| Evidence | Verplicht materiaal |
|---|---|
| Account en claim | Timestamp, testcase, schermopname/screenshot, resultaat en foutmelding |
| Woningdata | Inputadres, ruwe bronrespons of bronverwijzing, ingevulde velden en conflictstatus |
| Intake | Vraaglog, duur, antwoorden, skips, correcties en eindcompleetheid |
| Document/foto | Origineel bestand, extractie, menselijke correctie en opgeslagen datapunt |
| Woningpaspoort | Snapshot met bron, betrouwbaarheid, onbekenden en historie |
| MATI | Prompt/context, volledige output, reviewer-classificatie en veiligheidscheck |
| Gebruiker | Voor- en na-score, gedrag, bezwaren, taakduur en concrete actie |
| Commercie | Getoonde propositie, antwoord, betaalactie of reden van afwijzing |
| Operations | Handmatige minuten per woning, escalaties, herhaalwerk en capaciteit |

## Bijlage B — Terminologie

- **BEWEZEN:** getest met passend, terugvindbaar bewijs.
- **AANNEMELIJK:** sterke technische indicatie, maar nog onvoldoende praktijkbewijs.
- **ONBEWEZEN:** niet getest of bewijs ontbreekt.
- **GEFAALD:** getest en niet voldaan aan het criterium.
- **Menselijke handeling:** een medewerker of reviewer voert de stap uit; dit telt niet als automatisering.
- **AI-assisted:** AI helpt bij interpretatie, maar een broncontrole of menselijke beslissing blijft onderdeel van de flow.
- **Golden Dataset:** menselijke referentie waarmee MATI-uitkomsten systematisch worden beoordeeld.

---

*Dit document is de baseline. De volgende uitvoeringsstap is het aanmaken van het centrale PoC-register en de testcase-template; daarna volgt de eerste smoke test. Er zijn in deze analyse nog geen productcodewijzigingen doorgevoerd.*

autoriteit: Manus AI
