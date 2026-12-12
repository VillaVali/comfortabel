# Structureel klantinvoerbesluit Comfortabel v1.0

**Status:** TER ONDERTEKENING — niet vastgesteld, niet vrijgegeven voor echte invoer  
**Besluitversie:** `customer-intake-decision-2026-10-30-v1.0`  
**Beoogde exploitant:** Villa Vali Projects B.V., KvK 99533162  
**Vestigingsadres:** Cor Bruijnweg 94, 1521 MC Wormerveer  
**Privacy- en aanvraagcontact:** inschrijving@comfortabel.org  
**Operationele behandeling:** Patrick Valpoort en Manon Sibie

## Besluittekst

Villa Vali Projects B.V. stelt, na formele ondertekening, één herbruikbaar kader vast voor de gecontroleerde interne invoer van historische eigen klanten, huidige eigen klanten, nieuwe aanvragen en partnerklanten. Het kader vervangt de eerdere **per-klant-pilotbeoordeling** uitsluitend voor dossiers die aantoonbaar binnen een formeel goedgekeurde broncategorie vallen. Het is geen blanket-approval voor andere rechtspersonen, onbekende bronnen, afwijkende gegevens of partnerdata buiten een schriftelijke afspraak.

Bij invoer worden alleen doelgebonden, noodzakelijke gegevens verwerkt. Per dossier worden broncategorie, bronreferentie, uitvoerder, datum, doel, duplicaatcontrole, reviewuitkomst, afwijking en retentieklasse vastgelegd. Gegevens van derden zonder noodzaak, bijzondere persoonsgegevens zonder aparte beoordeling en wachtwoorden, tokens of geheimen worden niet ingevoerd.

Een invoer verschaft nooit zelf klanttoegang, een bruikbaar wachtwoord, een uitnodiging, e-mail, abonnement, betaling, marketingtoestemming, MATI-indexering of partnerdeling. Activatie is een afzonderlijke, geautoriseerde handeling na identiteit- en dossierbevoegdheidscontrole. Portaaltoegang activeert evenmin automatisch een betaald pakket, marketing of MATI.

## Broncategorieën

| Categorie | Doel | Voorwaarde vóór verwerking | Retentierichting |
|---|---|---|---|
| Historische eigen klant | Continuïteit van aantoonbaar eigen dienstverlening | bron- en doelreview | 180 dagen, tenzij afzonderlijk dossier |
| Huidige eigen klant | Bijhouden bestaand eigen dossier | bron- en doelreview | 180 dagen, tenzij afzonderlijk dossier |
| Nieuwe klant/aanvraag | Beoordeling en opvolging aanvraag | aanvraagreview | 90 dagen |
| Partnerklant | Afgescheiden, contractueel partnerdoel | schriftelijke partner-/verwerkersafspraak en tenantgrens | contractueel vast te stellen |

## Huidige technische begrenzing

De huidige gesloten historische-importcode kan een **inactieve user-identity-rij zonder wachtwoord of sessie** aanmaken naast customer-, woning- en membershipgegevens. Dit vormt geen bruikbare login en verstuurt geen bericht, maar is ook nog niet de verlangde volledig afzonderlijke toegangaccountlaag. De structurele scheiding tussen klantadministratie, dossier, toegangaccount en activatie is daarom een vereiste voor de volgende, afzonderlijk geautoriseerde productie-release.

De status `inactief` is geen zelfstandige AVG-grondslag. De grondslag, bronbevoegdheid en informatieplicht moeten per categorie zijn vastgesteld voordat echte persoonsgegevens worden verwerkt.

## Wat dit besluit niet doet

Dit besluit opent geen capability, activeert geen klant, autoriseert geen partneruitwisseling en publiceert niets. De bestaande gates voor `historical_import`, `customer_activation`, `email`, `ai`, `partner_intake`, `document_storage` en `public_data` blijven gesloten tot een afzonderlijke release met bewijs en bevoegd besluit.

## Ondertekening

| Rol | Besluit of taak | Naam | Datum | Handtekening / bewijs |
|---|---|---|---|---|
| Formeel beslissingsbevoegde namens Villa Vali Projects B.V. | Vaststellen dit beleid en de categorieën | Patrick Valpoort, onder voorbehoud van formeel tekenbevoegdheidsbewijs |  |  |
| Operationeel taakaanvaarder | Aanvragen/privacyverzoeken en toegewezen dossierbehandeling binnen dit beleid | Manon Sibie |  |  |
| Juridisch advies / toets | Rechtsgrond, informatieplicht, retentie, DPIA-noodzaak en partnerrol beoordelen; geen vervanging van bestuurdersbesluit | Manon/CLO/DPO volgens vastgelegde bevoegdheid |  |  |
| Security/releasebesluit | Afzonderlijke testdatabase, capability-release en productiecontrole | CISO / bevoegde releaseverantwoordelijke |  |  |

**Belangrijk:** agentoutput, tests en deze concepttekst zijn geen menselijke ondertekening, juridisch advies of formeel releasebesluit.
