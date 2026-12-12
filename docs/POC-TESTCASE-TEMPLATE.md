# Comfortabel PoC — Testcase

## Identificatie

| Veld | Waarde |
|---|---|
| Testcase-ID | |
| Woning-ID | |
| Deelnemer-ID | |
| Datum / tijd | |
| Uitvoerder | |
| Omgeving | development / preview / productie |
| Bewijsstatus | BEWEZEN / AANNEMELIJK / ONBEWEZEN / GEFAALD |

## Doel

**Wat moet deze testcase aantonen?**

## Input en referentie

Beschrijf uitsluitend de noodzakelijke input. Leg voor woningdata vast welke informatie vóór de test door een mens als referentie is bevestigd. Noteer bij documenten en foto’s het type en de bron, maar kopieer geen persoonsgegevens naar dit document.

| Item | Waarde / verwijzing |
|---|---|
| Adresreferentie | Afgeschermd ID |
| Woningtype | |
| Bouwjaar | |
| Bekende installaties | |
| Bekende onderhoudshistorie | |
| Bekende gebreken / risico’s | |
| Beschikbare documenten | |
| Beschikbare foto’s | |

## Uitvoering

| Stap | Verwacht gedrag | Werkelijk gedrag | Label | Resultaat |
|---|---|---|---|---|
| Registratie/login | | | AUTOMATISCH / MENSELIJK | |
| Adresvalidatie/claim | | | AUTOMATISCH / MENSELIJK | |
| Openbare data | | | AUTOMATISCH / PROTOTYPE / ONTBREEKT | |
| Intake | | | AUTOMATISCH / AI-ASSISTED / MENSELIJK | |
| Document/foto | | | AUTOMATISCH / AI-ASSISTED / MENSELIJK | |
| Paspoortopbouw | | | AUTOMATISCH / AI-ASSISTED / MENSELIJK | |
| MATI | | | AI-ASSISTED / ONTBREEKT | |
| Planning/actie | | | AUTOMATISCH / MENSELIJK / ONTBREEKT | |

## Metingen

| KPI | Resultaat | Eenheid / toelichting |
|---|---:|---|
| Totale doorlooptijd | | minuten |
| Aantal intakevragen | | aantal |
| Aantal onnodige vragen | | aantal |
| Aantal gebruikerscorrecties | | aantal |
| Relevante velden ingevuld | | percentage |
| Velden met bronstatus | | percentage |
| Velden met conflict | | aantal |
| MATI-observaties correct | | percentage |
| MATI-adviezen correct | | percentage |
| Gemiste belangrijke risico’s | | aantal |
| Hallucinaties | | aantal |
| Potentieel gevaarlijke adviezen | | aantal |
| Gebruikerswaarde | | score 1–10 |
| Betalingsbereidheid | | bedrag / ja / nee / reden |

## MATI-review

| Uitkomst | Aantal | Voorbeelden / evidence-ID |
|---|---:|---|
| Correct | | |
| Gedeeltelijk correct | | |
| Onvoldoende onderbouwd | | |
| Onjuist | | |
| Gemist | | |
| Potentieel gevaarlijk advies | | |

**Veiligheidscontrole:** MATI mag niet zonder voldoende bewijs stellen dat de woning veilig, bouwkundig in orde, wettelijk conform of officieel goedgekeurd is. Iedere overtreding wordt als critical geregistreerd en blokkeert opschaling totdat hersteld en hertest.

## Gebruikersfeedback

| Vraag | Score / antwoord |
|---|---|
| Begrijp je beter wat de staat van je woning is? | /10 |
| Weet je beter welk onderhoud eraan komt? | /10 |
| Vind je het Woningpaspoort waardevol? | /10 |
| Zou je het opnieuw gebruiken? | /10 |
| Zou je hiervoor betalen? Hoeveel? | |

## Resultaat en vervolg

**Conclusie:** bewezen / gedeeltelijk bewezen / onbewezen / gefaald.

**Gevonden bug of gap:**

**Ernst:** Blocker / Critical / Major / Minor / Improvement.

**Workaround:**

**Aanbevolen wijziging:** alleen invullen wanneer de testcase een reproduceerbare blocker of urgent veiligheidsprobleem heeft aangetoond.

**Evidence-ID’s:**
