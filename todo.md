
## Sprint 2A — Subscriptions & payment simulation — 19 november 2026
- [x] Additieve tabellen toegevoegd: `subscriptions`, `paymentTransactions`, `paymentWebhookEvents`, `subscriptionAuditEvents`.
- [x] Unieke idempotency-indexen voor provider-subscriptions, payments, webhooks en auditcorrelaties.
- [x] Lokale provideronafhankelijke mock-adapters voor Mollie en Moneybird gebouwd.
- [x] Gesimuleerd: eerste iDEAL-betaling, mislukte betaling, SEPA-verlenging, stornering, terugbetaling, dubbele/verkeerde webhookvolgorde en provideruitval.
- [x] Gescheiden woningautorisatie (`propertyMembers`) en commerciële entitlement getest; opzegging verwijdert geen woningdata of membership.
- [x] Gerichte tests: 9/9 groen; volledige suite: 431 groen, 12 overgeslagen; typecheck en productiebuild groen.
- [x] Nieuwe database-tabellen gecontroleerd: aanwezig en leeg; geen testrecords of providercalls.
- [x] **NO-GO geregistreerd voor Sprint 2B:** externe sandboxvrijgave ontbreekt nog — Mollie sandboxaccount/API-configuratie, Moneybird-administratie-/btw-ID's en webhookafspraken moeten later door de bevoegde verantwoordelijken worden aangeleverd.
- [x] **Echte provider-sandboxtest blijft gesloten:** geen releasebesluit, providerkoppeling of test uitgevoerd; heropening vereist een afzonderlijk Sprint 2B-besluit.
