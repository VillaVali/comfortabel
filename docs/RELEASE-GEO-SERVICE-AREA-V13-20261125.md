# Releasevoorbereiding servicegebied v1.3

**Branch:** `chg/geo-service-area-v13-20261125`  
**Basiscommit:** `50274806ef4220a3409d613e899e9ca50bec40b1`  
**Status:** concept, geïsoleerd en niet gepubliceerd

## Bron

De klant- en juridische tekst is line-for-line overgenomen uit het read-only Google Drive-document:

- Titel: `Comfortabel - Algemene voorwaarden Zorgeloos Wonen - consumentenversie 1.3 - 2026-11-25 - CONCEPT`
- Document-ID: `1Uudwe6TJo_iOvsNAi4sgeS9o0z7ijxAxo0_ybADW6IU`
- Versiecode in de applicatie: `consumer-terms-2026-11-25-v1.3`
- Canonieke SHA-256 over de applicatietekst: `cc45f73155752c7087662a8d317137f0fc1619d5247829b5373f7ed70ce08a07`

Artikel 5 wordt dus niet geïnterpreteerd of herschreven. De tekst vermeldt het Nederlandse vasteland in alle twaalf provincies van Europees Nederland, sluit Caribisch Nederland en locaties zonder vaste wegverbinding uit, neemt reguliere reis- en voorrijkosten voor Basis/Plus/Premium binnen het gebied op, gebruikt geen afzonderlijke kilometergrens, verwijst voor afzonderlijke Nulmetingen naar vooraf overeengekomen tarieven en vereist voor buitengebied een afzonderlijke schriftelijke afspraak.

## Technische wijzigingen

- `shared/serviceArea.ts`: één gedeelde, fail-closed beslisser voor Europees Nederlands vasteland, Caribisch Nederland, bekende Waddeneiland-postcodefixtures, vaste wegverbinding en gecontroleerde schriftelijke uitzonderingen.
- `server/routers.ts`: `passport.requestZeroMeasurement` controleert het bestaande woningadres vóór opslag. De publieke klantinvoer kan geen schriftelijke uitzondering zelf bevestigen.
- `shared/platformTermsV13.ts`: exacte consumentenbron v1.3 van 25 november 2026.
- `shared/legalConfig.ts`: deze bron staat als concept/niet gepubliceerd geregistreerd; de historische v1.3-registratie is niet overschreven.
- `client/src/pages/Pricing.tsx`: exacte servicegebiedpassage zichtbaar bij de pakketprijzen.
- `server/serviceArea.test.ts`: synthetische dekking voor twaalf provincies, vaste wegverbinding, veereiland, Caribisch Nederland, schriftelijke uitzondering, tarieven en afwezigheid van een 25 km-regel.
- `server/legalConfig.test.ts`: juridische registryverwachting afgestemd op de aangeleverde bronstatus `Concept ter juridische eindcontrole`.

## Prijscontrole inclusief btw

- Nulmeting: €99 eenmalig.
- Digitaal: €9,95 per maand — niet functioneel gewijzigd.
- Basis: €49 per maand.
- Plus: €89 per maand.
- Premium: €129 per maand.

De bestaande Digitaal-configuratie en bestaande accountisolatietests zijn niet gewijzigd.

## Verificatie

- Gerichte tests: **57/57 PASS** in 3 testbestanden (`serviceArea`, `addressValidation`, `passport`).
- Volledige regressie: **460 PASS, 12 SKIP**; **61 testbestanden PASS, 3 SKIP**.
- TypeScript-check: **PASS** (`pnpm check`).
- Productiebuild: **PASS** (`pnpm build`). Alleen bestaande bundelgrootte-/browserdata-waarschuwingen.
- Geen productiequery of productie-DB-write uitgevoerd.
- Geen e-mail, betaling, provideractie, credentialwijziging, deployment of publicatie uitgevoerd.

## Open gates

De bron is juridisch als concept aangeleverd en blijft technisch niet gepubliceerd. Een juridische eindcontrole/goedkeuring en een afzonderlijk publicatiebesluit zijn nog nodig voordat deze tekst contractueel of als definitieve voorwaarden wordt gebruikt. Digitaal blijft buiten deze releasewijziging.
