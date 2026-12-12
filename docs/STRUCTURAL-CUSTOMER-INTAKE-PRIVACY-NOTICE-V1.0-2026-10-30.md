# Concept privacytekst — structurele klantinvoer Comfortabel v1.0

**Status:** TER JURIDISCHE TOETSING — niet gepubliceerd en niet definitief  
**Versie:** `customer-intake-privacy-notice-2026-10-30-v1.0`  
**Verwerkingsverantwoordelijke (beoogd):** Villa Vali Projects B.V., KvK 99533162, Cor Bruijnweg 94, 1521 MC Wormerveer  
**Contact:** inschrijving@comfortabel.org; aanvragen en privacyverzoeken worden behandeld door Patrick Valpoort en Manon Sibie.

## Waarom gegevens worden verwerkt

Comfortabel kan, na de vereiste formele besluitvorming, gegevens verwerken om een bestaand of nieuw woning-/onderhoudsdossier zorgvuldig te registreren, een aanvraag te beoordelen en de continuïteit van eigen dienstverlening te ondersteunen. Bij partnerklanten gebeurt dat uitsluitend binnen een afzonderlijk schriftelijk afgesproken doel en toegangsscheiding.

Een interne invoer maakt geen account aan, geeft geen portaaltoegang, activeert geen abonnement, betaling, marketing of MATI en deelt geen dossier met partners zonder passende bevoegdheid.

## Welke gegevens en bronnen

Afhankelijk van de goedgekeurde broncategorie kunnen naam/contactgegevens, woningidentiteit, relevante onderhouds- of servicehistorie, bronreferentie, reviewuitkomst, duplicaatcontrole, uitvoerder en auditmetadata worden verwerkt. Comfortabel sluit onnodige gegevens van derden, bijzondere persoonsgegevens zonder afzonderlijke noodzaak en wachtwoorden/tokens/geheimen uit.

De broncategorieën zijn: historische eigen klant, huidige eigen klant, nieuwe aanvraag en partnerklant. Historische gegevens van een andere rechtspersoon worden niet automatisch als eigen klantadministratie aangemerkt.

## Rechtsgrond en informatieplicht

De definitieve rechtsgrond is per broncategorie nog niet formeel vastgesteld. Een technische status `inactief` is geen rechtsgrond. Voor de openbare aanvraagroute is artikel 6 lid 1 onder b AVG als **conceptgrondslag** beschreven voor een door de betrokkene gevraagde precontractuele beoordeling; dat vereist nog Manon/CLO/DPO-toets.

Voor historische/huidige klantdossiers, partnerdossiers, activatie en eventuele verdere dienstverlening zijn grondslag, doelbinding, bronbevoegdheid, informatieplicht, DPIA-noodzaak en eventuele contractuele basis nog afzonderlijk te bevestigen. Marketing is nooit nodig voor klantinvoer en vereist een afzonderlijke vrijwillige keuze.

## Toegang en delen

De applicatie gebruikt membership als leidende toegangslijn. Pending, revoked en onbevoegde memberships horen geen dossier te zien. Toegang voor de klant is een aparte toekomstige handeling met identiteit- en bevoegdheidscontrole. Er is geen automatische partnerdeling.

Technisch zichtbaar zijn Manus WebDev als runtime, de TiDB-serverless engine via Drizzle/mysql2 als database-engine en Resend-code voor e-mail. Formele provideridentiteit/eigenaar, regio, DPA, subprocessors, doorgiften, retentie, back-ups en verwijdering zijn niet officieel geattesteerd en blijven **UNKNOWN**. E-mail-, AI-, documentopslag-, partner-, publieke-data-, activatie- en historische-importgates staan gesloten.

## Bewaren en rechten

Het structurele retentieschema is een voorstel: 90 dagen voor niet-opgevolgde aanvragen, 180 dagen voor opvolging/eigen klantbronnen tenzij een zelfstandig dossier of wettelijke plicht geldt, en contractuele termijn voor partnerdata. De openbare aanvraagroute heeft een handmatige retentieprocedure; voor echte structurele klantinvoer bestaat nog geen uitgerolde lifecycle-/verwijderinrichting.

Betrokkenen kunnen verzoeken om inzage, correctie, verwijdering, beperking, bezwaar en waar toepasselijk overdraagbaarheid via inschrijving@comfortabel.org. Verificatieprocedure, responstermijnen, providerverwijdering en back-upafhandeling moeten nog formeel worden vastgesteld.

## Open punten vóór publicatie of gebruik

Deze concepttekst mag pas worden gepubliceerd of gebruikt voor echte invoer na een formeel besluit over grondslagen en informatieplicht, provider-/DPA-/regio-/retentiebewijs, een vastgesteld retentie- en verwijderproces, de relevante capability-release en een ondertekend structureel klantinvoerbesluit.
