# Moneybird-registratiecompatibiliteit — 1 december 2026

## Scope en bewijs

Baseline/terugval: `fc1ae472494a553194c3aaf84390ac9ca22d4927`.
De officiële documentatie vereist HTTP 200 bij callbackregistratie en beschrijft HMAC-SHA256 op de originele bodybytes. Het webhooksecret wordt alleen bij creatie teruggegeven. De exacte callbacktestpayload, het content-type en de bootstrapvolgorde van die signature zijn niet afzonderlijk gedocumenteerd. De oorzaak van de eerdere afwijzing is daarom niet vastgesteld met een echt requestspoor.

Bronnen:
- https://developer.moneybird.com/webhooks/getting-started
- https://developer.moneybird.com/api/webhooks
- https://developer.moneybird.com/webhooks/payload
- https://developer.moneybird.com/webhooks/verifying-signatures

## Wijziging

`server/moneybird.ts`: begrensde, uitsluitend health-gerichte probeherkenning accepteert nu ook probes met administratie-/webhookmetadata en een onbekende bootstrap-signature. Exacte tekstmarkers `test` en `ping` worden eveneens bevestigd. Dit zijn conservatieve compatibiliteitsvarianten, geen bewezen letterlijke Moneybird-testfixtures. Het bestaande maximum van 4096 bytes voor deze tak blijft behouden. Eventidentiteit, factuur-, contact- en betaalvelden, inclusief geneste velden, blijven uitgesloten. Algemene raw-bodylimiet: 256 KiB, decompressie uitgeschakeld.

Er wordt voor probes geen handtekeningvertrouwen toegekend, geen secret uit de payload overgenomen en geen database/provider aangeroepen. Reguliere financiële events houden de bestaande signature-, administratie-, pilotcontact-, factuur-, machtigings- en idempotentiecontroles. Publieke verkoop, configuratie, database en schema veranderen niet.

## Tests

Nieuwe `server/moneybird.registration.test.ts`: 14 HTTP-tests op loopback, met fail-closed database- en providermocks. Dekking: vier content-types, lege body, test/ping, metadata, onbekende signature, chunked framing, geneste financiële velden, gewijzigde signed bytes, niet-pilotcontacten, ongeldige JSON en limieten.

Uitgevoerd:
```sh
env -u DATABASE_URL -u DRIZZLE_DATABASE_URL -u MONEYBIRD_API_TOKEN -u MONEYBIRD_LINK_SETUP_TOKEN NODE_ENV=test TEST_ISOLATED=true pnpm exec vitest run server/moneybird.registration.test.ts server/moneybird.test.ts
pnpm check
pnpm build
```

Resultaat: 2 testbestanden PASS; 18 individuele tests PASS, 13 DB-afhankelijke tests SKIP omdat bewust geen testdatabase is ingericht. Typecheck PASS, build PASS. De skips worden niet als geslaagde integratieproef geteld. Geen productiedatabaseverbinding of provideractie vanuit tests.

API: alleen bestaande `GET/POST /api/webhooks/moneybird`; geen nieuwe endpoint. Database: geen wijzigingen/migraties. UX/mobiel: niet gewijzigd.

## Beslissing Mati

Mati mag op basis van een probe geen betaald abonnement activeren of betaling aannemen. Alleen de bestaande volledig geverifieerde financiële flow mag dat.

## Productieverificatie

Na checkpoint en publicatie eerst `/api/build-info` controleren op de nieuwe commit. Daarna maximaal één nieuwe registratiepoging met uitsluitend `sales_invoice_state_changed_to_paid`, vooraf en achteraf controleren op dubbele webhook. Nog niet uitgevoerd op het moment van deze documentatie. Geen betaling, factuur- of klantmutatie toegestaan.
