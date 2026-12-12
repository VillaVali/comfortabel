# Structureel klantinvoerbeleid Comfortabel

**Versie:** `customer-intake-policy-2026-10-30-v1`  
**Status:** beleidskandidaat voor vaststelling — synthetisch getest, niet automatisch vrijgegeven voor echte import  
**Exploitant:** Villa Vali Projects B.V., KvK 99533162  
**Adres:** Cor Bruijnweg 94, 1521 MC Wormerveer  
**Aanvragen/privacyverzoeken:** inschrijving@comfortabel.org  
**Behandeling:** Patrick Valpoort en Manon Sibie

## 1. Besluit en doel

Comfortabel gebruikt één herbruikbare invoerprocedure voor historische, huidige, nieuwe en partnergebonden klantdossiers. Een dossier kan intern worden geregistreerd zonder dat daardoor een **bruikbare** login, bruikbaar wachtwoord, uitnodiging, abonnement, betaling, marketing, MATI-indexering of partnerdeling ontstaat. De huidige gesloten historische-importketen gebruikt technisch nog een inactieve identity-row zonder wachtwoord of sessie; die geeft geen toegang, maar is nog niet de beoogde volledig gescheiden toegangaccountlaag.

Het doel is continuïteit en datakwaliteit: relevante broninformatie wordt gecontroleerd, minimaal vastgelegd, van herkomst voorzien en aan het juiste woningdossier gekoppeld. Onnodige gegevens van derden, bijzondere persoonsgegevens en geheimen worden uitgesloten.

De status `inactief` is uitsluitend een technische toegangsstatus. Zij is geen zelfstandige juridische grondslag.

## 2. Broncategorieën

| Categorie | Doel | Toegestane kerngegevens | Extra voorwaarde | Voorstel retentie |
|---|---|---|---|---|
| Historische eigen klant | Continuïteit van aantoonbaar eigen dienstverlening | identiteit, woning, relevante onderhoudshistorie, bron-/reviewmetadata | bronreview | 180 dagen, tenzij afzonderlijk dossier |
| Huidige eigen klant | Actueel eigen dossier bijhouden | identiteit, woning, relevante onderhouds-/servicegegevens, bronmetadata | bronreview | 180 dagen, tenzij afzonderlijk dossier |
| Nieuwe klant/aanvraag | Aanvraag ontvangen en beoordelen | aanvraagidentiteit, woonvraag, contactkeuzes, herkomst-/auditmetadata | aanvraagreview | 90 dagen |
| Partnerklant | Contractueel afgescheiden partnerdoel | uitsluitend contractueel afgesproken velden en bronmetadata | partnerafspraak, tenant- en toegangsafscheiding | contractueel vast te stellen |

Elke invoer registreert minimaal categorie, bron, uitvoerder, datum, doel, duplicatencontrole, reviewstatus en resultaat. Een afwijking krijgt gerichte beoordeling; er is geen nieuwe DocuSign-envelope per record binnen een reeds goedgekeurde categorie.

## 3. Technische scheiding

Bij invoer:

- wordt geen login of bruikbaar wachtwoord aangemaakt;
- wordt geen uitnodiging of welkomstmail verstuurd;
- wordt geen abonnement, betaling of marketing geactiveerd;
- wordt geen dossier naar MATI gestuurd of voor MATI geïndexeerd;
- wordt niets met partners gedeeld zonder passende bevoegdheid;
- blijft klanttoegang uitgeschakeld totdat een afzonderlijke activatiebeslissing is genomen.

Een bevoegde medewerker kan later, als afzonderlijke handeling, de identiteit en dossierbevoegdheid controleren en precies één dossier activeren. Portaaltoegang activeert niet automatisch abonnement, betaling, marketing of MATI. Vóór echte structurele invoer moet de technische scheiding tussen interne klantadministratie/dossier en toekomstig toegangaccount afzonderlijk zijn gerealiseerd of formeel opnieuw zijn beoordeeld.

## 4. Bron- en privacycontrole

De uitvoerder controleert vóór opslag:

1. of de broncategorie klopt;
2. of de bron tot de eigen administratie of geldige partnerafspraak behoort;
3. of het doel en de rechtsgrond passen;
4. of gegevens van derden, bijzondere persoonsgegevens en geheimen zijn verwijderd;
5. of woning en klant niet dubbel of conflicterend worden gekoppeld;
6. of onderhoudshistorie als feit, claim, offerte, factuur of onbekend wordt onderscheiden;
7. of de bewaartermijn en verantwoordelijke zijn vastgelegd.

Historische informatie van een andere rechtspersoon wordt niet automatisch als eigen klantadministratie behandeld. Eerst is gerichte bron-, contract- en rechtsgrondbeoordeling nodig.

## 5. Relatie met de eerdere pilotbeperking

Dit beleid vervangt de pilotwerkwijze waarin per klant opnieuw een bestuurlijke/juridische stap werd gevraagd, maar uitsluitend nadat de categorie als geheel formeel is vastgesteld en de benodigde technische capability-release is goedgekeurd. Het beleid opent niet automatisch de bestaande `historical_import`, `customer_activation`, `email`, `ai`, `partner_intake` of andere fail-closed gates.

De bestaande pilot- en securitybeperkingen blijven dus van kracht totdat de bevoegde releasebesluiten zijn vastgelegd. Een structureel categoriebeleid vervangt geen AVG-grondslag, DPIA, DPA, bronovereenkomst of CISO-goedkeuring.

## 6. Synthetisch bewijs

De actuele testomgeving bewijst met fictieve gegevens:

- vier broncategorieën en hun veiligheidsinvarianten;
- geen toegang, berichten, MATI, marketing of betaling bij invoer;
- membership als leidende toegangslaag;
- duplicaat-, conflict- en rollbackgedrag in de bestaande synthetische keten;
- pending/revoked/onbevoegde toegang blijft geblokkeerd;
- bestaande account- en woningbasis blijft ongemoeid.

Dit is geen bewijs van een echte klantimport, mailboxaflevering, providerretentie of productieautorisatie.

## 7. Vaststelling en ondertekening

| Besluit / taak | Bevoegde persoon | Status |
|---|---|---|
| Vaststelling bedrijfsbeleid namens Villa Vali Projects B.V. | Patrick Valpoort, bevoegd bestuurder/CEO — formele bevoegdheid te documenteren | Te ondertekenen |
| Aanvaarden operationele taak: aanvragen/privacyverzoeken en dossierbehandeling | Manon Sibie | Te bevestigen |
| Juridische toets rechtsgronden, categorieën, retentie en informatieplicht | Manon/CLO/DPO volgens formele bevoegdheidsverdeling | Te beoordelen |
| Security- en capability-release | CISO / bevoegde releaseverantwoordelijke | Te besluiten |
| Technische uitvoering | CTO/platformbeheerder | Alleen na release |

Agentadviezen en synthetische testresultaten zijn geen menselijke goedkeuring. Ondertekening van dit beleid opent geen productie-import.

## 8. Resterende releasebesluiten

1. Formele ondertekening van het beleid door de bevoegde vertegenwoordiger van Villa Vali Projects B.V.
2. Schriftelijke aanvaarding van Manons operationele taak en bevoegdheidsgrenzen.
3. Manon/CLO/DPO-besluit over rechtsgrond, broncategorieën, DPIA/noodzaak, informatieverstrekking en retentie.
4. CISO- en releasebesluit voor een aparte testdatabase en daarna gecontroleerde capability-release.
5. Pas daarna: afzonderlijke releasekandidaat, synthetische preflight en expliciete toestemming voor één echte klantimport.

**Huidige status: RELEASE CANDIDATE — geen echte import, migratie, deployment of gate-opening uitgevoerd.**
