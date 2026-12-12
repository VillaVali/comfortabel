# Verwerkingsregister — structurele klantinvoer v1.0

**Status:** CONCEPT TER TOETSING — geen formeel vastgesteld register  
**Versie:** `customer-intake-processing-register-2026-10-30-v1.0`  
**Verwerkingsverantwoordelijke (voorgenomen):** Villa Vali Projects B.V., KvK 99533162  
**Contact:** inschrijving@comfortabel.org; behandeling door Patrick Valpoort en Manon Sibie

| Verwerking | Doel | Betrokkenen en minimale gegevens | Beoogde grondslag | Ontvangers/toegang | Bewaarbasis | Status/open punt |
|---|---|---|---|---|---|---|
| Historische eigen klantinvoer | Dossiercontinuïteit | klantidentiteit, woningidentiteit, relevante onderhoudslijnen, bron/review/auditmetadata | nog formeel vast te stellen; `inactief` is geen grondslag | geautoriseerde interne rollen; platformtoegang UNKNOWN | voorstel 180 dagen tenzij zelfstandig dossier | bronbevoegdheid, grondslag en informatieplicht OPEN |
| Huidige eigen klantinvoer | Bestaand eigen dossier beheren | actuele klant-/woning-/servicegegevens, bronmetadata | nog formeel vast te stellen | geautoriseerde interne rollen | voorstel 180 dagen tenzij zelfstandig dossier | rollenmatrix en retentie-inrichting OPEN |
| Nieuwe aanvraag | aanvraag beoordelen en opvolgen | naam, e-mail, optioneel telefoon/postcode/vrije vraag, contact- en marketingkeuze, UTM/audit | artikel 6 lid 1 b AVG als precontractuele stap: CONCEPT, Manon/CLO-toets OPEN | interne aanvraagbehandeling; Resend alleen wanneer gate vrijgegeven | handmatig: 90 dagen zonder opvolging / 180 dagen na laatste actie | providerbewijs, e-mailrelease en privacypublicatie OPEN |
| Partnerklantinvoer | Afgescheiden contractueel doel | uitsluitend afgesproken velden, woningreferentie, bron/reviewmetadata | nog vast te leggen per overeenkomst | gescheiden tenant/rollen; geen automatische sharing | per schriftelijke overeenkomst | partner-/verwerkersovereenkomst en tenantbewijs OPEN |
| Activatie/toegang | Het juiste dossier ontsluiten na verificatie | identity-/bevoegdheidscontrole, membership/auditmetadata | nog formeel vast te stellen | alleen bevoegd medewerker en juiste dossier | nog vast te stellen | afzonderlijke capability en identiteitstoets OPEN |

## Technische partijen en status

- **Applicatie/runtime:** Manus WebDev — technisch zichtbaar; formele hostingentiteit, regio, subprocessors, logging, retentie en DPA: **UNKNOWN**.
- **Database-engine:** TiDB `8.0.11-TiDB-v8.5.3-serverless` via Drizzle/mysql2 — engine **VERIFIED**; commerciële provider/eigenaar, regio, back-ups, doorgiften en DPA: **UNKNOWN**.
- **E-mailcode-integratie:** Resend SDK — **CODE-ONLY**; DPA, regio, subprocessors, retentie en aflevering: **UNKNOWN**; e-mailgate gesloten.
- **MATI/AI, PDOK, Moneybird, documentopslag, partnerintake:** niet nodig voor deze beperkte release; capabilities blijven gesloten.

## Structurele open punten

De volgende feiten zijn niet opgelost door dit register of een handtekening: provider-DPA’s en regio’s, doorgiften/subprocessors, backup- en verwijderbewijs, concrete infrastructuurtoegang, partnerafspraken, een formele rol-/exportmatrix, DPIA/noodzaak en de technische scheiding van klantadministratie en toegangaccount. Voor ieder open punt is afzonderlijk bewijs of een afzonderlijke release vereist.
