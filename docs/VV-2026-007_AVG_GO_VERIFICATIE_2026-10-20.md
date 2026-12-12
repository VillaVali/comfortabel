# VV-2026-007 — verificatie AVG-vrijgave Mini Pilot 5

**Datum technische verificatie:** 20 oktober 2026
**Classificatie:** voorwaardelijke AVG-GO ontvangen; **geen** technische release-, import- of capabilityvrijgave.

## Vastgesteld

- Twee door Patrick aangeleverde, private PDF's zijn lokaal gelezen; zij zijn **niet** aan de bronrepository toegevoegd.
- Het ondertekende document is een 2-pagina's DocuSign-PDF (Producer: `Docusign DMv10`), gedateerd 20 oktober 2026.
- De tekstinhoud van het ongetekende besluit en het getekende exemplaar heeft dezelfde SHA-256: `3a93d04e72e8107c63869b4593aaad25df68e75d55eb568aa7c50775cd624af5`.
- De PDF bevat één detached DocuSign SHA-256-handtekening. Lokale `pdfsig`-controle: **Signature Validation: Signature is Valid**.
- Besluitinhoud: **GO onder bindende uitvoeringsvoorwaarden** voor precies één historisch klantdossier. Maximaal vier vervolggevallen vereisen telkens een afzonderlijke operationele goedkeuring.
- Scope is intern en inactief: noodzakelijke klant-/contact-/woning- en onderhoudsfeiten. Uitgesloten: bank/betalingsdata, volledige facturen, vertrouwelijke/vrije notities, bijzondere persoonsgegevens, personenfoto's, accountactivatie, berichten, partnerdeling, commerciële opvolging, externe AI en geautomatiseerde besluiten.

## Nog vereist vóór de eerste verwerking

Dit besluit opent geen softwarepoort. Per geselecteerd dossier moeten nog aantoonbaar worden vastgelegd:

1. rechtmatige verkrijging en actuele bewaarbasis van de brongegevens;
2. belangenafweging en verenigbaarheidstoets (negatieve uitkomst = geen import);
3. bijgewerkt verwerkingsregister en privacyinformatie; klant vóór verwerking informeren;
4. technische release met alleen geautoriseerde admins, gesloten externe gates, auditlogging en gecontroleerde deactivatie;
5. DPIA-screening met motivatie vóór de import;
6. maximale pilottermijn van 30 kalenderdagen; daarna dossier uiterlijk binnen 30 dagen verwijderen/anonymiseren tenzij een gedocumenteerde wettelijke bewaarplicht geldt.

Daarnaast blijven vereist: CISO-akkoord en publicatiecontrole voor kandidaat `8fcff93d…`, gevolgd door een afzonderlijk Patrick+CISO-besluit om alleen `historical_import` te openen. `customer_activation`, `email`, `document_storage`, `ai`, `public_data` en `partner_intake` blijven gesloten.

## Onbekend / niet zelf geattesteerd

De lokale controle kon de PDF-handtekening intact valideren, maar de certificaatketen is lokaal niet volledig geverifieerd (`Certificate Validation: Unknown`). De juridische autoriteit van de ondertekenaar, de DocuSign-envelopehistorie en eventuele externe attestaties moeten daarom zo nodig via Manon/DocuSign worden bevestigd. Geen klantgegevens zijn geopend of verwerkt.
