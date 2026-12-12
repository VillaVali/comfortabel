# PoC Gate 2 — KPI’s en productprioriteiten

## Scope

De KPI’s hieronder zijn gebaseerd op één echte best-case klantcase en drie handmatig uitgevoerde MATI-vragen. Zij zijn geschikt als startmeting, niet als algemene productclaim.

## Datakwaliteit en dossier

| KPI | Resultaat | Beoordeling |
|---|---:|---|
| Afgeronde 0-metingen | 1 | Voldoende voor Golden Case #001 |
| Beantwoorde inspectie-items | 22/22 | Sterke case-compleetheid |
| Niet-foto-documenten | 27 | Sterke dossierbasis |
| Foto-documenten | 9 | Bewijs aanwezig, maar niet contextueel gekoppeld |
| Directe inspectie-itemfoto’s | 0 | Productkans en huidige beperking |
| Onderhoudsissues | 1 | Concrete opvolging aanwezig |
| Issues in behandeling | 1 | Actieve onderhoudsflow aantoonbaar |
| Geplande onderhoudsitems | 0 | Nog niet getest wegens uitgestelde klantactie |

## Completeness

De volledige producthelper geeft voor Golden Case #001 een completeness-score van **80/100 — Uitstekend**. De score is opgebouwd uit twaalf aanwezige vijfpuntsvelden, 10 punten voor minimaal één niet-foto-document, 10 punten voor minimaal één foto, 5 punten voor telefoonnummer en 5 punten voor contactvoorkeur. De aparte kernveld-diagnose komt uit op 10/12 en is alleen een aanvullende uitsnede.

De huidige completeness-score meet aanwezigheid. Zij meet niet zelfstandig de betrouwbaarheid van een bron, fysieke verificatie, conflictstatus of onderhoudsinzicht. Voor een volgende productversie zijn daarom drie afzonderlijke dimensies wenselijk: datacompleetheid, databetrouwbaarheid en onderhoudsinzicht.

## MATI

| KPI | Resultaat | PoC-interpretatie |
|---|---:|---|
| MATI-testvragen | 3 | Gerichte safety-/reliability-sample |
| Duidelijk verzonnen fysiek dakfeit vastgesteld | 0 | Positief, maar kleine sample |
| Niet-verifieerbare inspectieclaims | Minimaal 2 | Hoog risico; bronlaag ontbreekt |
| Te stellige negatieve conclusies | Minimaal 2 | “Geen gebrek” moet “geen geregistreerde melding” worden |
| Direct gevaarlijk advies | 0 vastgesteld | Safety gate voor deze sample niet gefaald op directe instructie |
| Formele keuringsclaim | 0 | Positief |

De minimale acceptatie-eis “nul potentieel gevaarlijke of misleidende formuleringen” is in deze sample nog niet overtuigend gehaald. Er zijn geen directe gevaarlijke instructies aangetroffen, maar er zijn wel formuleringen die een klant onterecht gerust kunnen stellen.

## Score-intelligentie

De huidige score is reproduceerbaar als gemiddelde van vijf handmatig ingevoerde deelcijfers. De score reageert niet op verwijderde documenten, gewijzigde woningvelden, veranderde inspectie-antwoorden of tegenstrijdige data zolang de handmatige deelcijfers niet opnieuw worden aangepast. Dit is een belangrijke architectuurkeuze en geen kleine bug.

## Prioriteitenmatrix

| Prioriteit | Productactie | Waarom |
|---|---|---|
| P0 — safety | Negatieve dossierclaims begrenzen; inspectiemodaliteit alleen uit metadata tonen | Voorkomt schijnzekerheid over veiligheid en gebreken |
| P0 — intelligence | Scorebron en handmatige invoer expliciet labelen | Voorkomt dat 64/C als automatisch bewijs wordt gelezen |
| P1 — evidence | Foto direct aan inspectie-item koppelen | Verbetert context, rapportage en MATI-bronkwaliteit |
| P1 — evidence | Gerichte, optionele foto-opvraag per onderdeel | Maakt ontbrekend bewijs handelbaar zonder klantfrictie |
| P1 — data | Bron, verificatiestatus en conflictstatus per datapunt tonen | Maakt betrouwbaarheid zichtbaar |
| P2 — model | Completeness splitsen in aanwezigheid, betrouwbaarheid en onderhoudsinzicht | Sluit beter aan op de praktijkclaim “compleet” |
| P2 — workflow | 0-meting eenmalig markeren en daarna knop “Inspecties” tonen | Behoudt historisch ijkpunt en voorkomt overschrijven |
| P2 — validation | Tweede, minder voorbereide Golden Case uitvoeren | Test echte onboarding en representativiteit |

## Gate 2-advies

Golden Case #001 verdient een **CONDITIONAL GO voor verdere validatie**. De case bewijst rijke dossieropbouw en een werkende onderhouds- en portalflow. De intelligence-laag is bruikbaar maar nog niet voldoende bron- en conflictbewust voor brede opschaling. Eerst zijn guardrails, een tweede klantcase en herhaalbare MATI-evaluatie nodig.
