# COMFORTABEL® — TASK 03 Commercial Unlock

Datum: 27 november 2026  
Baseline: checkpoint `61e52e2c`  
Besluit: lokale blokkades beperkt verwerkt; commerciële gates blijven dicht waar productie-evidence ontbreekt.

## Uitgevoerde lokale wijziging

De bestaande subscriptions-router had geen klantgerichte opzegactie. Daarom is uitsluitend binnen de bestaande architectuur toegevoegd:

- `subscriptions.listMine`: toont uitsluitend abonnementen van de ingelogde klant via `customers.userId`.
- `subscriptions.requestCancellation`: controleert eigenaarschap en status, legt het opzegverzoek idempotent vast met een stabiele correlatiesleutel en schrijft auditbewijs.
- Klantprofiel: mobiele opzegactie met expliciete tekst dat providerafhandeling nog afzonderlijk moet worden bevestigd.
- De route wijzigt geen entitlement, subscriptionstatus, factuur of incasso. Een verzoek is dus geen fictieve provideropzegging.

## Testbewijs

- `pnpm check`: PASS.
- Gerichte tests: **22/22 PASS** in 4 testbestanden.
- Getest: opzegstatusbeleid, correlatie/idempotentie, provideractievereiste, bestaande commerciële UI-gates, publieke websitecontracten en security-closure-contracten.
- Geen echte klantmail, betaling, incasso, webhook, provideropzegging of productie-mutatie uitgevoerd.

## Productbesluiten

| Product | Besluit | Onderbouwing |
|---|---|---|
| WoningPaspoort | **NO-GO commerciële activatie** | Invite-only flow en isolatie bestaan lokaal; productie-e-mail, echte activatie en noodzakelijke vrijgavebevestiging ontbreken. Gates `email` en `customer_activation` blijven dicht. |
| Comfortabel Digitaal €9,95/mnd | **NO-GO** | Checkout/Moneybird/webhooklogica is synthetisch bewezen. Productieconfiguratie, betaalbron/iDEAL-Wero, SEPA/incasso, echte testbetaling, providerabonnementactivatie en provider-side cancellation ontbreken. AI/e-mail blijven niet vrijgegeven. |
| Nulmeting €99 | **NO-GO online verkoop; aanvraag blijft beschikbaar** | Werkgebied en property-binding bestaan. Er ontbreekt een productiegeschikte capaciteitssbron/reservering, order-ID, betaalbinding, betaalwebhook, bevestiging en afspraakautomatisering. Geen directe betaalroute geopend. |
| Basis / Plus / Premium | **Aanvraag-only behouden** | Geen checkout, automatische incasso of activatie toegevoegd. |
| Founders Club | **Voorbereid, niet-bindend** | Geen vooruitbetaling of automatische activatie toegevoegd. |

## Exacte externe/directieactie vóór nieuwe beoordeling

1. Bevestig schriftelijk de productievoorwaarden voor klantdata, hosting/opslag en de accountspecifieke Resend-DPA/deliverability.
2. Lever de echte Moneybird-productiegegevens aan via beheerde secrets: administratie-ID, product-ID, checkout-URL, webhook-secret en bevestigde betaalprovider.
3. Bevestig voor Digitaal en Nulmeting de betaalmethoden, SEPA/incasso-mandaat, mislukte betaling, refund/chargeback, herroeping en provider-side cancellation-endpoint.
4. Voer één gecontroleerde echte testbetaling uit met een bevoegde tester en leg checkout, factuur, webhook, activatie, renewal, cancellation en refund vast.
5. Lever vóór Nulmeting een operationele capaciteitsbron met reserveringssemantiek en een afspraakproces dat vóór betaling atomair aan het juiste `propertyId`/order bindt.
6. Laat daarna uitsluitend de relevante capability-gates afzonderlijk herbeoordelen. Een env-var of lokale mock is geen vrijgavebewijs.

## Releasegrens

TASK 03 wordt niet als commerciële unlock gesloten. De lokale opzegprocedure is voorbereid maar voert bewust geen provideropzegging uit. De bestaande betaal-, e-mail-, activatie-, AI- en Nulmeting-gates blijven fail-closed.

## Wijzigde bestanden

- `server/routers.ts`
- `server/subscriptionCancellation.ts`
- `server/subscriptionCancellation.test.ts`
- `client/src/pages/client/Profile.tsx`
- dit document en `docs/MASTERREGISTER.md`
