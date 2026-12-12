# Comfortabel — Sprint 1: stabilisatie & betaalarchitectuur

**Datum:** 19 november 2026  
**Scope:** lokale ontwikkelbranch, uitsluitend synthetische gegevens  
**Productie:** niet gewijzigd, niet gepubliceerd, capabilitygates niet geopend  
**Baseline productiecommit:** `1e4d064c80303ea6f0f8dda05d2b1e0640783bc2`

## A. Uitgevoerde stabilisatie

De partnerpolicy blijft ongewijzigd: `retentionMaxDays: 30`. De falende integratietests gebruikten twee vaste synthetische datums (`2026-11-16`) die inmiddels in het verleden lagen. Daardoor werd geldige synthetische invoer terecht door de server geweigerd.

Oplossing:

- `shared/invoercentrum.ts`: de algemene Sprint 6-fixture gebruikt een stabiele UTC-kalenderdatum zeven dagen vooruit.
- `server/invoercentrumPartner.ts`: de CSV-adapter gebruikt dezelfde helper.
- De datum is stabiel binnen dezelfde UTC-dag. Daardoor blijft dezelfde bronpayload identiek voor replay- en deduplicatietests.
- De productpolicy, autorisatie, retentiecontrole en actieve-tabellen zijn niet versoepeld.

## B. Testbewijs

| Controle | Resultaat |
|---|---|
| Partnerintegratieset | **16/16 PASS** |
| Volledige testsuite | **422 PASS, 12 SKIP** — 55 testfiles PASS, 3 SKIP |
| TypeScript-check | **PASS** (`pnpm run check`) |
| Productiebuild | **PASS** (`pnpm run build`), zonder deployment |
| Productiegegevens | Niet benaderd of gewijzigd |
| Productiepublicatie | Niet uitgevoerd |
| Echte betaalprovider | Niet aangeroepen |

De 16 partnerchecks dekken onder meer tenantisolatie, JSON/CSV-contract, replay/idempotency, conflicten, ontbrekend werkadres, quota, credential-revocation, FK-veilige reset en de vijf synthetische MP5-dossiers.

## C. Technisch subscription-datamodel

De bestaande `properties.subscriptionType`, `subscriptionActive`, `subscriptionStartDate` en `subscriptionEndDate` zijn bruikbaar als **weergave-/compatibiliteitslaag**, maar onvoldoende als financiële bronadministratie. Bouw daarom één nieuwe, versieerbare subscriptionlaag zonder betaalrechten rechtstreeks aan een woningclaim te koppelen.

### 1. `subscriptions`

- `id` — interne primaire sleutel;
- `customerId` — eigenaar van de commerciële overeenkomst;
- `propertyId` — optionele woningcontext, niet de autoriteitsbron voor toegang;
- `planCode` — `free`, `digital`, `basis`, `plus`, `premium`;
- `status` — `pending`, `active`, `past_due`, `paused`, `cancelled`, `expired`;
- `currency` — `EUR`;
- `amountMinor` — prijs in centen, geen floating point;
- `vatRateBps` en `vatAmountMinor` — btw expliciet vastgelegd;
- `provider` en `providerCustomerId`;
- `providerSubscriptionId` — uniek per provider;
- `currentPeriodStart`, `currentPeriodEnd`, `cancelAt`, `cancelledAt`;
- `createdAt`, `updatedAt`.

### 2. `paymentTransactions`

Per eerste betaling, periodieke incasso, refund, chargeback of mislukte poging:

- interne transactie-ID;
- `subscriptionId`, `customerId`;
- `providerPaymentId`, `mandateId`, `sequenceType`;
- bedrag, btw-context, valuta en status;
- failure-/refund-/chargebackreden;
- timestamps en raw-providerpayload uitsluitend volgens retentiebeleid.

### 3. `paymentWebhookEvents`

- `provider`, `providerEventId` en `idempotencyKey` als unieke combinatie;
- ontvangen tijdstip;
- geverifieerde resource-ID;
- verwerkingsstatus `received`, `processed`, `ignored`, `failed`;
- retrycount, laatste fout en verwerkte tijdstip.

De webhookhandler moet eerst de actuele resource bij de provider ophalen en pas daarna een lokale statusmutatie uitvoeren. Een dubbele of vertraagde webhook mag nooit dubbele facturatie of dubbele toegangsrechten veroorzaken.

### 4. Scheiding van rechten

`propertyMembers` blijft de autoriteitslaag voor woningtoegang. Een subscription bepaalt commerciële entitlement, niet wie een woning mag zien. De effectieve rechten zijn dus de doorsnede van:

1. een geldige woningmembership;
2. een geldige subscription/entitlement voor de betreffende klant en functie;
3. de globale capabilitygate.

Een betaalfout zet hoogstens de betaalde entitlement op `past_due`; hij verwijdert of wijzigt nooit de membership van een andere gebruiker en koppelt nooit een woning aan een andere klant.

## D. Integratieadvies

### Mollie: betaling en periodieke incasso

Gebruik Mollie als payment orchestrator voor de commerciële betaalstroom. Laat de eerste betaling via checkout plaatsvinden. Mollie documenteert dat een eerste betaling met `sequenceType=first` toestemming kan vastleggen en bij iDEAL een `directdebit`-mandaat kan opleveren. Voor periodieke bedragen kan daarna een subscription of terugkerende payment met SEPA Direct Debit worden gebruikt. [1]

De implementatievolgorde wordt:

1. Maak in sandbox één Mollie customer aan.
2. Maak een eerste payment met unieke interne `checkoutAttemptId` en `sequenceType=first`.
3. Redirect naar Mollie Checkout.
4. Verwerk uitsluitend providerstatus na het ophalen van de payment via de webhook-ID.
5. Controleer een geldig mandaat.
6. Maak daarna pas de periodieke subscription aan.
7. Zet toegang pas op betaald entitlement na de definitieve betaalstatus, niet op basis van de browser-return.

Mollie waarschuwt dat webhooks opnieuw kunnen worden aangeboden en dat een endpoint tijdig `200 OK` moet retourneren. De lokale eventtabel en unieke provider-ID maken de verwerking idempotent. [2]

### Moneybird: boekhouding en facturatie

Gebruik Moneybird niet als autoriteitsbron voor producttoegang en ook niet als vervanging van Mollie. MijnComfortabel blijft de bron voor abonnementstatus, betaalentitlement en koppeling met `customerId`/`propertyId`. Moneybird ontvangt alleen de boekhoudkundige registratie.

De Moneybird-flow wordt:

1. Zoek of maak één contact met het eigen `customerId` in Moneybird `customer_id`.
2. Maak de verkoopfactuur met vaste referentie `Comfortabel subscriptionId-period`.
3. Gebruik vooraf vastgelegde ledger- en btw-ID’s.
4. Reconcileer betaalstatus via Mollie als betaalbron; gebruik Moneybird-webhooks voor factuurstatus en boekhoudkundige synchronisatie.
5. Maak retries idempotent op `subscriptionId + periodKey` en gebruik provider-webhook-idempotency.

Moneybird ondersteunt het zoeken/aanmaken van contacten, sales invoices en statusopvolging via webhooks of API. De Moneybird-webhook bevat een `Idempotency-Key`, een signature en retrygedrag; de endpoint moet HTTPS gebruiken en snel `200` antwoorden. [3] [4]

## E. Concrete implementatievolgorde voor Sprint 2 sandbox

1. Leg de tabellen en unieke indexen vast in een additieve migratie.
2. Maak een provideradapter-interface met alleen Mollie sandbox als eerste implementatie.
3. Voeg een sandbox-checkout aan voor één synthetische klant en één synthetische woning.
4. Voeg webhookopslag, signature-/resourcevalidatie en idempotente statusverwerking toe.
5. Voeg entitlementprojectie toe zonder `propertyMembers` te overschrijven.
6. Voeg Moneybird sandbox/mock-adapter toe met contact- en factuur-idempotency.
7. Test de scenario’s: betaald, geannuleerd, mislukt, dubbel webhook, late webhook, refund, chargeback, opzegging en woningmembership-conflict.
8. Laat pas daarna een afzonderlijk releasebesluit nemen voor één echte sandboxprovideraccount.

## F. Blokkades voor Sprint 2

- Mollie sandboxaccount en bevoegde API-configuratie ontbreken nog als aantoonbaar projectartefact.
- De exacte Moneybird-administratie, ledger account, btw-tarief-ID’s en sandbox-/testafspraken moeten door Patrick/financieel verantwoordelijke worden aangeleverd.
- Er is nog geen betaalreleasebesluit dat `payment`, `subscription` of `webhook` opent.
- Er is nog geen besluit over facturatiemoment: direct na geslaagde eerste betaling of via afzonderlijke factuurcyclus.

**Besluit Sprint 2:** `NO-GO` voor echte sandboxprovider-calls op dit moment; `GO` voor lokale adapter- en mockontwikkeling zodra de tabellen en testcontracten expliciet zijn goedgekeurd.

## G. Exacte wijzigingsset

- `shared/invoercentrum.ts` — stabiele daggebonden synthetische retentiehelper en gebruik in Sprint 6-fixture.
- `server/invoercentrumPartner.ts` — gebruik van dezelfde helper in de CSV-adapter.
- `docs/SPRINT-1-STABILISATIE-BETAALARCHITECTUUR-2026-11-19.md` — dit resultaat- en architectuurdocument.

De bronversie vóór het lokale werk blijft `1e4d064c80303ea6f0f8dda05d2b1e0640783bc2`; er is geen deployment of productiepush uitgevoerd. De branch bevat uitsluitend synthetische fixturecode en documentatie. Er zijn geen betaalprovider-calls, Moneybird-calls of secrets toegevoegd.

## References

[1]: https://docs.mollie.com/docs/recurring-payments "Mollie recurring payments"
[2]: https://docs.mollie.com/docs/webhooks "Mollie webhooks"
[3]: https://developer.moneybird.com/integration/creating-sales-invoices "Moneybird creating sales invoices"
[4]: https://developer.moneybird.com/webhooks/getting-started "Moneybird webhooks getting started"
