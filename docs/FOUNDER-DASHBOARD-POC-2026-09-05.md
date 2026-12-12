# Founder Dashboard — PoC Execution Sprint

**Peildatum:** 5 september 2026  
**Doel:** in één pagina zichtbaar maken wat bewezen is, wat nog openstaat en welke beslissing nodig is.

## Managementsamenvatting

MijnComfortabel heeft een bruikbare technische basis voor een gecontroleerde pilot. De Trust Layer, adresgebonden PDOK/BAG-provenance, onderhoudsflywheel en neutrale scorecommunicatie zijn technisch getest en in Golden Cases gebruikt. Darryls basisactivatie is bewezen: mail ontvangen, login gelukt en Woningpaspoort zichtbaar. Zijn inhoudelijke casevalidatie is op verzoek geparkeerd; de volledige 36-vragen live-evaluatie en gebruikers-/commerciële evidence zijn nog niet gesloten.

> **Huidige besluitstatus:** CONDITIONAL GO voor gecontroleerde pilotvalidatie; nog geen GO voor brede commerciële opschaling.

## Gate-overzicht

| Gate | Status | Evidence | Blocker | Volgende actie |
|---|---|---|---|---|
| Trust Layer | Voorwaardelijk positief | Volledige suite 175 groen, 1 opt-in providercheck overgeslagen; menselijke onderhoudshercontrole correct | Volledige 36-vragen live-capture open | Golden Evaluation Suite afronden |
| Adresintegriteit | Pass | PDOK/BAG-provenance, address-first guards en Golden Case #002-readout | Geen actuele technische blocker | Blijven bewaken in nieuwe cases |
| Onderhoudsflywheel | Pass voor workflow | Gepland → uitgevoerd → afgerond met datum, bewijs en audit | Scorekoppeling bewust niet automatisch | Downstream-effect blijven meten |
| Model C | Offline-only | v1.2 contract, broncontext, Golden Case-toetsen | Geen voldoende brede dataset voor productie | Alleen uitbreiden na aanvullende cases |
| Onboarding | Pass voor labelovergang | 0-meting → Inspecties getest op desktop en mobiel | Darryl moet echte flow doorlopen | Eerste activatiecase afronden |
| Darryl / Case #003 | PARKED na activatie-PASS | Mail ontvangen, login gelukt, Woningpaspoort zichtbaar; read-only 1 woningmatch en 1 afgeronde inspectie | Inhoudelijke Mati-, BAG- en gebruikerswaardegate niet uitgevoerd | Alleen heropenen na expliciet besluit |

## Kern-KPI’s

| KPI | Huidige stand | Interpretatie |
|---|---:|---|
| MATI/Trust-regressies | 175 groen in volledige suite; 1 opt-in overgeslagen | Technische guardrails en regressies zijn groen; live 36-vragen blijft open |
| Volledige live-MATI-vragen | Niet compleet | Geen overclaim; tracker blijft open |
| PDOK/BAG Auto-fill | 64,3% van afgesproken 14-veldenbasis | Alleen huidige adresgebonden opbrengst; geen algemene public-data claim |
| PDOK/BAG Ask | 35,7% | Ontbrekende data blijft expliciet klant- of bronafhankelijk |
| Actieve onderhoudspunten Golden Case #001 | 0 | Onderhoudsactie is end-to-end gesloten |
| Echte pilotgebruikers | 2 Golden Cases + Darryl geactiveerd maar PARKED | Nog onvoldoende voor brede conclusies |

## Blokkers

De eerste blocker is methodologisch: de 36 vaste MATI-vragen zijn nog niet allemaal als volledige live-antwoorden vastgelegd. De tweede blocker is steekproefgrootte: minimaal vijf echte gebruikers zijn nodig voordat retentie, vertrouwen en betalingsbereidheid betekenisvol kunnen worden besproken. De derde blocker is productmatig: de downstream-scorekoppeling van afgerond onderhoud is bewust nog niet actief. Darryl is geen actieve blocker meer, maar blijft PARKED.

## Besluiten nodig van CTO Shanti

Shanti hoeft nu geen nieuwe architectuur te besluiten. De eerstvolgende beslissingen zijn praktisch: welke vijf gebruikers worden de pilotgroep, wie is eigenaar van de live-evaluatie en welke primaire KPI bepaalt of de PoC slaagt? Mijn voorstel is om **Trustworthy Activation** als primaire KPI te gebruiken: succesvolle login, correcte woningkoppeling, begrijpelijke Mati-interactie en minimaal één concrete vervolghandeling per gebruiker.

## Stopcriteria

De pilot wordt niet opgeschaald wanneer Mati formele veiligheidsclaims doet zonder bron, wanneer adressen of dossiers verkeerd worden gekoppeld, wanneer gebruikers niet begrijpen wat feit of onzekerheid is, wanneer de onderhoudsstatus geen bewijs of audittrail heeft, of wanneer er onvoldoende echte gebruikersdata is om retentie en vertrouwen te beoordelen.

## Eerstvolgende volgorde

Darryl blijft PARKED. De 36-vragen-tracker wordt ingevuld met uitsluitend bestaande evidence en expliciete live-capture-status. Daarna worden vijf gebruikers volgens hetzelfde meetplan gevolgd. Pas daarna volgt een GO/CONDITIONAL GO/NO-GO-besluit over Model C-zichtbaarheid, Founding 100-acquisitie en commerciële opschaling.
