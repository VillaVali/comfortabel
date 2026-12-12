# Moneybird-pilot — implementatiebewijs

**Project:** MijnComfortabel / Comfortabel
**Bronbasis:** checkpoint `6827fdc6b5cfeb1601935d85532bced18d6cf063`
**Scope:** uitsluitend geïsoleerde synthetische testomgeving
**Productie:** niet gewijzigd, niet gepubliceerd
**Echte Moneybird-acties:** niet uitgevoerd
**Echte betaling/incasso:** niet uitgevoerd

## Wat is gebouwd

1. **Server-side checkoutbinding**
   - Nieuwe tabel `paymentCheckoutRequests`.
   - De beschermde tRPC-procedure `subscriptions.createMoneybirdCheckoutRequest` legt vóór checkout `userId`, `customerId`, `propertyId`, provider en contact-ID vast.
   - De procedure vereist een actieve `propertyMembers`-membership, een actieve woning en een consistente customer/property/user-relatie.
   - De provider-subscription-ID mag bij deze stap nog ontbreken.

2. **Duurzame webhook-inbox**
   - `POST /api/webhooks/moneybird` is vóór de algemene JSON-parser gemonteerd, zodat de exacte ondertekende bytes beschikbaar blijven.
   - Geldige meldingen worden eerst idempotent opgeslagen in `paymentWebhookEvents`, inclusief payload-hash, payload en request-binding.
   - De nieuwe status `pending_link` houdt een geldige melding open wanneer de lokale subscriptionkoppeling nog ontbreekt.

3. **Automatische herverwerking**
   - `linkMoneybirdSubscription` maakt de lokale provider-subscription-ID beschikbaar en start automatisch `reprocessPendingMoneybirdWebhooks()`.
   - Herverwerking haalt de actuele factuur op via de gesimuleerde Moneybird-API en controleert administratie via de webhookroute, contact, product, subscription-ID, betaalstatus, valuta, exact €9,95 betaald en €0 openstaand.
   - Alleen exact één oorspronkelijke checkoutaanvraag mag koppelen. Bij nul of meerdere kandidaten blijft de melding `pending_link` en wordt geen woning geactiveerd.

4. **Atomische activatie en idempotentie**
   - De payment-insert, subscriptionactivatie, request-consumptie, auditregistratie en webhookstatus worden transactioneel verwerkt.
   - De eerste betaalmelding maakt exact één `paymentTransactions`-record en zet alleen de gebonden subscription actief.
   - Dubbele en gelijktijdige leveringen worden in-process geserialiseerd en database-idempotent afgehandeld.
   - Property-autorisatie blijft gebaseerd op de actieve `propertyMembers`-laag; betaling wijzigt geen membership.

## Bewijs uit de synthetische testdatabase

De pilotfixture gebruikte uitsluitend de eerder vastgestelde synthetische testkoppeling:

- `userId=390001`
- `customerId=180001`
- `propertyId=390001`
- tweede property onder hetzelfde contact: `propertyId=420001`
- Moneybird-administratie/contact/product-ID's zijn als tekst behandeld.

De testteardown verwijdert alle aangemaakte pilotrecords. De eindcontrole bevestigt dat de synthetische fixtures geen blijvende betaal- of webhookrecords achterlaten.

## Gerichte tests

Commando:

```bash
pnpm vitest run server/moneybird.test.ts --config vitest.config.ts
```

Resultaat: **7/7 tests geslaagd**.

Bewezen scenario's:

- exacte signaturecontrole en afwijzing van gewijzigde/verlopen meldingen;
- factuurcontrole op contact, product, subscription-ID, bedrag, betaalstatus en openstaand saldo;
- aanvraagbinding vóór lokaal subscription-ID;
- webhook eerst duurzaam opslaan als `pending_link`;
- automatische verwerking na linking zonder tweede webhook;
- één betaalrecord en één activatie voor property `390001`;
- property `420001` blijft `pending` en krijgt nul Premium-activaties;
- ontbrekende actieve membership wordt geweigerd;
- dubbele en gelijktijdige webhookleveringen zijn idempotent;
- twee mogelijke aanvragen voor hetzelfde contact blijven ambigu en activeren niets;
- onbetaalde factuur blijft genegeerd en activeert niets.

## Regressie en build

- Volledige suite: **438 geslaagd, 12 overgeslagen** (`57 passed`, `3 skipped` testbestanden).
- TypeScript: **PASS** (`pnpm check`).
- Productiebuild: **PASS** (`pnpm build`).
- Build-identiteit van de buildrun: commitbasis `6827fdc6b5cfeb1601935d85532bced18d6cf063`; serverbundle-hash door de buildtool vastgelegd in `build-info`.

## Gewijzigde bestanden

- `drizzle/schema.ts`
- `drizzle/migrations/0043_brave_loners.sql`
- `drizzle/migrations/meta/0043_snapshot.json`
- `drizzle/migrations/meta/_journal.json`
- `server/moneybird.ts`
- `server/moneybird.test.ts`
- `server/index.ts`
- `server/routers.ts`
- dit implementatierapport

## Beslissing

**Synthetische pilot: GO.** De lokale webhookvolgorde, duurzame inbox, automatische herverwerking, exacte factuurvalidatie, property-isolatie en idempotentie zijn aantoonbaar getest.

**Echte providerproef/commerciële livegang: NO-GO binnen deze opdracht.** Daarvoor zijn nog een afzonderlijke provider-/releasevrijgave, live configuratiecontrole en een expliciete toestemming voor een echte betaling vereist. Deze implementatie opent geen productie-capabilitygate en publiceert niets.

## Preview-hardening 30 november 2026

De afgeschermde preview gebruikt nu aanvullend een fail-closed pilotcontract:

- `subscriptions.moneybirdPilotAvailable` is uitsluitend een protected procedure en geeft alleen `true` bij de exacte server-side overeenkomst van `ctx.user.email` met `MONEYBIRD_PILOT_EMAIL` én een geldige pilotconfiguratie.
- `createMoneybirdCheckoutRequest` accepteert geen `providerCustomerId` uit de browser. De contact-ID komt uitsluitend uit `MONEYBIRD_PILOT_CONTACT_ID`.
- `MONEYBIRD_DIGITAL_CHECKOUT_URL` wordt alleen geaccepteerd als HTTPS-URL op `mnbrd.com` of `checkout.moneybird.com`, onder `/o/`, zonder querystring of hash. Algemene `/s/`-links worden geweigerd.
- Ontbrekende configuratie of een uitgeschakelde `MONEYBIRD_PILOT_ENABLED`-flag blokkeert de checkout en laat publieke verkoop gesloten.
- De bestaande membership/property-binding, webhooksignature, factuurcontrole, `pending_link`, idempotentie en admin-reconciliatie zijn behouden.

De gerichte suite is opnieuw uitgevoerd met uitsluitend synthetische providerdata: **9/9 PASS**. Daarvan zijn de nieuwe configuratiecases voor pilotflag, exact e-mailadres en checkout-URL inbegrepen. UI- en publieke verkoopcontracttests: **13/13 PASS**. `pnpm check`: **PASS**. `pnpm build`: **PASS**.

De volledige suite is uitgevoerd met de bestaande `COMFORTABEL_FREE_ACTIVATION_RELEASE`-flag uitgeschakeld: **486 PASS, 4 FAIL, 15 SKIP**. De vier failures zitten uitsluitend in het bestaande `server/limitedRelease.test.ts`; die testfixture gebruikt beperkte-releasevensters die op **27 november 2026** verlopen zijn. De Moneybird-suite, e-mailgate-suite en alle andere suites slagen. Daarom is voor deze wijziging geen preview-checkpoint opgeslagen totdat de bestaande verlopen limited-release-fixture afzonderlijk is bijgewerkt of formeel als bekende blokkade is vrijgegeven.
