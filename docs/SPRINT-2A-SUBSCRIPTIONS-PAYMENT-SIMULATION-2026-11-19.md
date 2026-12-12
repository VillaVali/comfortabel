# Comfortabel — Sprint 2A
## Subscriptions & Payment Simulation

**Datum:** 19 november 2026  
**Baseline:** checkpoint `260d27f2` / commit `260d27f2fef01caf5cfe11d1bfc9d27b9554f2c3`  
**Omgeving:** geïsoleerde ontwikkelomgeving met bestaande projectdatabase  
**Productie:** niet gewijzigd en niet gepubliceerd  
**Externe providers:** niet aangeroepen  
**Testdata:** uitsluitend synthetisch

## 1. Resultaat

Sprint 2A is technisch afgerond binnen de afgesproken grenzen. De financiële subscriptionadministratie is additief toegevoegd. De lokale betaalroute gebruikt mock-adapters voor Mollie en Moneybird en activeert geen echte betaalprovider, webhook of incasso.

De bestaande `propertyMembers`-laag blijft de autoriteitsbron voor woningtoegang. Een betaalstatus kan uitsluitend commerciële entitlement wijzigen. Een betaalfout, opzegging, herroeping of terugbetaling verwijdert geen woning, dossier of membership.

## 2. Datamodel

De volgende tabellen zijn toegevoegd in migratie `0042_outgoing_malcolm_colcord.sql`:

| Tabel | Doel | Idempotency / bescherming |
|---|---|---|
| `subscriptions` | Plan, klant, optionele woningcontext, bedrag, btw, providerreferenties, perioden en status | unieke provider + provider-subscription-ID; klant- en woningindex |
| `paymentTransactions` | Eerste betaling, verlenging, refund, chargeback en foutstatus | unieke payment-idempotency key en provider + payment-ID |
| `paymentWebhookEvents` | Ontvangen en verwerkte provider-events | unieke provider + event-ID en provider + idempotency key |
| `subscriptionAuditEvents` | Append-only controleerbare commerciële statuswijzigingen | unieke correlatiesleutel |

Ondersteunde plannen zijn `free`, `digital`, `basis`, `plus` en `premium`. De canonieke bedragen uit `shared/const.ts` worden gebruikt: Free €0, Digital €9,95, Basis €49, Plus €89 en Premium €129 per maand.

Ondersteunde subscriptionstatussen zijn `pending`, `active`, `past_due`, `cancelled` en `expired`. Paymentstatussen zijn `pending`, `paid`, `failed`, `charged_back` en `refunded`.

## 3. Lokale mock-engine

`server/paymentSimulation.ts` bevat de provideronafhankelijke domeinengine en twee lokale adapters:

- `MockMollieAdapter` simuleert eerste betalingen, verlengingen, mandaten, provideruitval en webhook-events.
- `MockMoneybirdAdapter` maakt boekhoudkundige facturen idempotent op `subscriptionId + periodKey`.
- `SubscriptionEngine` verwerkt statusovergangen, transacties, facturen en audits.
- Een renewal-event vóór een succesvolle eerste betaling wordt genegeerd en activeert geen rechten.
- Dubbele webhooks leveren geen tweede betaling, factuur of entitlement op.
- Provideruitval geeft een fail-closed resultaat terug zonder paymentrecord.

De commerciële entitlement wordt pas actief bij een succesvol verwerkt betaald event. Voor MATI wordt de bestaande featureconfiguratie gebruikt (`aiHuismeesterUitgebreid`); er is geen nieuwe capabilitygate geopend.

## 4. Synthetische verificatie

Het nieuwe testbestand `server/paymentSimulation.test.ts` bevat negen gerichte tests:

| Scenario | Resultaat |
|---|---:|
| Canonieke vijf plannen en Free-activering | PASS |
| Eerste geslaagde iDEAL-simulatie en duplicate webhook | PASS |
| Mislukte eerste betaling zonder premiumrechten | PASS |
| Renewal vóór initial payment | PASS — genegeerd |
| SEPA-verlenging en één Moneybird-factuur bij dubbele webhook | PASS |
| Stornering / chargeback | PASS |
| Terugbetaling | PASS |
| Tijdelijke provideruitval | PASS — fail-closed |
| Opzegging, herroeping, membershipbehoud en administratieve correctie | PASS |

**Gerichte tests:** 9/9 geslaagd.  
**Volledige testsuite:** 431 geslaagd, 12 overgeslagen; 56 testfiles geslaagd, 3 overgeslagen.  
**TypeScript-check:** PASS.  
**Productiebuild:** PASS.  
**Databasecontrole:** de vier nieuwe tabellen bestaan en bevatten elk 0 records. Er zijn geen testrecords ingevoegd.

## 5. Gewijzigde bestanden

- `drizzle/schema.ts` — vier nieuwe additieve tabellen en types.
- `drizzle/migrations/0042_outgoing_malcolm_colcord.sql` — additieve SQL-migratie.
- `drizzle/migrations/meta/0042_snapshot.json` — Drizzle-schema-snapshot.
- `drizzle/migrations/meta/_journal.json` — migratiejournal bijgewerkt.
- `server/paymentSimulation.ts` — lokale subscriptionengine en mock-adapters.
- `server/paymentSimulation.test.ts` — negen synthetische unit-/integratietests.
- `todo.md` — Sprint 2A-status en resterende blokkades.
- Dit opleverrapport.

Er zijn geen echte klantrecords, API-sleutels, productiebetalingen of externe webhookcalls gebruikt.

## 6. Nodige externe instellingen voor een echte sandboxproef

Voor een volgende, afzonderlijk vrij te geven sprint zijn nog nodig:

| Integratie | Nodig van Patrick / verantwoordelijke | Status |
|---|---|---|
| Mollie | Sandboxaccount, bevoegde test-API-key via secretbeheer, webhook-URL, gewenste betaalflow en testscenario | ONTBREEKT |
| Moneybird | Juiste administratie, sandbox/testafspraak, ledger account, btw-tarief-ID's, factuursjabloon en contactstrategie | ONTBREEKT |
| Webhooks | HTTPS endpoint, provider-signatureverificatie, retrybeleid, observability en idempotency-goedkeuring | ONTBREEKT |
| Commercieel besluit | Facturatiemoment, btw-behandeling, opzeg-/refundmoment en entitlementbeleid bij `past_due` | ONTBREEKT |
| Releasebesluit | Tijdelijke scope voor uitsluitend sandboxbetaling en sandboxfactuur | ONTBREEKT |

Geen API-key in code of rapport opslaan. Externe provideraccounts mogen pas worden gekoppeld na afzonderlijke vrijgave.

## 7. Besluit

**Lokale subscription-engine en payment simulation: GO.**

**Echte Mollie/Moneybird-sandboxtest: NO-GO.** De codebasis is voorbereid, maar de noodzakelijke externe sandboxaccounts, configuratie, webhookbeveiliging en financiële besluiten zijn nog niet aantoonbaar beschikbaar. De eerstvolgende veilige stap is een aparte Sprint 2B waarin eerst de providercontracten en testcredentials worden bevestigd en daarna één synthetisch end-to-end sandboxpad wordt uitgevoerd.
