# Public Data Source Selection v1.0

## Selectie

Voor de eerste address-first verticale slice wordt **PDOK Locatieserver v3.1** geselecteerd als primaire bronroute voor adresidentificatie. De selectie is gebaseerd op officiële PDOK- en Kadasterdocumentatie die op 4 september 2026 is gecontroleerd.

## Waarom deze bron

PDOK Locatieserver is een open en gratis geocodeerservice die op BAG-gerelateerde gegevens kan zoeken, waaronder postcode, straat en huisnummer. De service biedt Suggest, Lookup en Free endpoints en levert adres- en identificatievelden die geschikt zijn om een adresselectie te normaliseren. De gegevens worden volgens de productdocumentatie zeer frequent bijgewerkt.

De route is geschikt voor **adresidentificatie en selectie**, niet automatisch voor alle woningkenmerken. Daarom vullen we in deze slice uitsluitend een bevestigde adresidentiteit, bronstatus en bronverwijzing in. We nemen geen WOZ-waarde, energielabel, eigendom, bouwkundige staat of comfortclaim over zonder een afzonderlijke bron en expliciete mapping.

## Alternatieven en beslissing

| Bron | Status | Beslissing |
|---|---|---|
| PDOK Locatieserver v3.1 | Open, gratis, adreszoeking, geen door ons aangeleverde API-key nodig | **SELECTED NOW** |
| Kadaster BAG API Individuele Bevragingen | Officiële, actuele JSON-API; gratis maar API-key vereist en geen aparte testomgeving | LATER / na key-aanvraag |
| PDOK BAG OGC API | Open BAG-dataset, geschikt voor dataset-/objectbevraging | LATER; te breed voor eerste adresflow |
| BRK/WOZ/EP-Online | Niet automatisch beschikbaar in huidige app; afzonderlijke toegang/voorwaarden nodig | NIET IN DEZE SLICE |

## Minimale verticale slice

1. Klant voert postcode en huisnummer in.
2. Server valideert syntaxis en vraagt alleen de PDOK Free API op.
3. Server normaliseert uitsluitend een kandidaat-adres met bron-ID, postcode, huisnummer, straat, woonplaats, gemeente en eventuele BAG-identificatievelden.
4. Bij nul resultaten wordt een veilige foutmelding gegeven.
5. Bij meerdere resultaten wordt geen automatische keuze gemaakt; de klant selecteert expliciet.
6. Na bevestiging worden bron en timestamp opgeslagen als provenance metadata.
7. Bestaande klantdata wordt niet stilzwijgend overschreven. Conflicten gaan naar een expliciete review-/wijzigingsstap.

## Security en operationele regels

De server stuurt geen persoonsgegevens, woningdossierdetails of secrets naar PDOK buiten de ingevoerde adreszoekterm. De zoekterm wordt beperkt in lengte, foutmeldingen lekken geen upstream-response of credentials, en upstream-timeouts krijgen een veilige herstelmelding. Rate limiting en caching worden klein en proportioneel gehouden; geen bulkbevraging.

## Acceptatiecriteria

- Exacte match leidt tot één expliciete kandidaat of een keuze bij meerdere resultaten.
- Nulresultaat, upstream-timeout en upstream-error zijn afzonderlijk zichtbaar.
- Geen automatische overschrijving van bestaande Category A/B- of gevalideerde data.
- Provenance bevat bron, opgehaald op en bronobject-ID.
- De feature doet geen uitspraak over kwaliteit, veiligheid, WOZ, energie of onderhoud.
- Existing tests, TypeScript en production build blijven groen.
