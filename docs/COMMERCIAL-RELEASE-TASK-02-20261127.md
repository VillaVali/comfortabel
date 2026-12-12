# COMFORTABEL® TASK 02 — COMMERCIAL RELEASE 1.0
## Gerichte commerciële acceptatie — 27 november 2026

### Scope
Deze registratie vervolgt de gesloten productie-baseline van TASK 01 op commit `1a0ed5fc3f3e52b180d2ffca1ad00e3035d02dc1`. TASK 01 is niet heropend. Alleen rechtstreeks beïnvloede commerciële schermen, betaalroutes en releasebewijzen zijn beoordeeld.

### Evidence-matrix en besluit
| Product | Aanvraag/activatie | Betaling/facturatie | Levering/toegang | Besluit |
|---|---|---|---|---|
| WoningPaspoort gratis | Aanvraagformulier en invite-only registratie bestaan; echte klantactivatie is door `customer_activation`-gate geblokkeerd; echte Resend-bezorging is niet bewezen | Geen betaling vereist | Persoonlijk/adresgebonden dossier kan niet veilig commercieel worden vrijgegeven zolang activatie niet operationeel is bewezen | **NO-GO** |
| Comfortabel Digitaal €9,95/mnd | Moneybird-binding, prijs- en scopevalidatie, webhook-idempotentie en property-isolatie zijn synthetisch getest | Publieke checkout staat dicht; echte betaalconfiguratie, iDEAL/Wero, SEPA/incasso, opzegging en herroeping zijn niet productie-aantoonbaar | MATI/AI-gate en e-mailgate blijven dicht; beloofde digitale dienst is daarom niet volledig beschikbaar | **NO-GO** |
| Nulmeting €99 eenmalig | Bestaande aanvraagprocedure koppelt aan `propertyId` en server controleert standaardwerkgebied | Directe providerlink verwijderd; er is geen aantoonbare server-side capacity reservation, eenmalige betaalbinding, betaalwebhook, orderbevestiging of afspraakautomatisering | Een aanvraag kan worden ingediend; online verkoop vóór pre-checks is bewust niet vrijgegeven | **NO-GO voor verkoop; aanvraagroute blijft beschikbaar** |

### Uitgevoerde veilige wijzigingen
- Directe Moneybird-betaallinks voor Nulmeting verwijderd uit onboarding en woningdossier. Hiermee is de betaalroute niet langer omzeilbaar vóór werkgebied-, capaciteits- en WoningPaspoort-controle.
- Klanttekst maakt deze beperking transparant zonder interne gate-/statuscodes te tonen.
- Founders Club toont uitsluitend de door TASK 02 opgegeven jaarbedragen als voorbereide aanvraagpropositie; geen bindend aanbod, vooruitbetaling of automatische activatie.
- Geen echte e-mail, betaling, incasso, webhook, providerconfiguratie of productie-database-mutatie uitgevoerd.

### Testbewijs
- `pnpm check`: PASS.
- Gerichte commerciële/UI-tests: **9/9 PASS** (`customerExperienceUi`, `founding100Route`, `founding100EmailContent`).
- Bestaande synthetische Moneybird-, webhook-, idempotentie- en beperkte-release-tests blijven bewijs voor sandbox/testscope; zij vormen geen productieproviderbewijs.

### Capability- en providerstatus
- Registratie: publieke self-registration dicht; invite-only pad aanwezig maar klantactivatiegate dicht.
- E-mail/Resend: gate dicht; echte bezorging en accountspecifieke productievoorwaarden niet bewezen.
- AI/MATI: gate dicht; geen commerciële AI-belofte vrijgegeven.
- Moneybird: synthetische checkout-/webhooklogica aanwezig; live checkout, betaalstatus, facturatie, incasso en abonnementactivatie niet vrijgegeven.
- Webhooks: synthetisch gevalideerd; echte aflevering/configuratie niet bewezen.
- Founders Club: voorbereid, niet-bindend, op aanvraag.

### Concrete directieacties vóór een nieuwe commerciële releasebeslissing
1. Lever schriftelijke bevestiging van toepasselijke Manus WebDev/Forge- en Sensitive Data-voorwaarden voor productieklantgegevens.
2. Archiveer/bevestig de accountspecifieke Resend-DPA en productie-sender/deliverability.
3. Bevestig de werkelijke Moneybird-betaalconfiguratie en betrokken betaaldienstverlener voor €9,95 abonnement en €99 eenmalige order, inclusief iDEAL/Wero, SEPA/incasso, herroeping, opzegging en mislukte betaling.
4. Lever een productiegeschikte Nulmeting-capaciteitsbron en een server-side order-/payment-/appointment-flow die vóór betaling het werkgebied, de capaciteit en het juiste WoningPaspoort vastlegt.
5. Laat na deze bewijzen uitsluitend de relevante gates afzonderlijk herbeoordelen; open nooit gates als configuratiesubstituut.
