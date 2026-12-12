# Moneybird-native Digitaal Premium — 1 december 2026

Status: geteste, ongepubliceerde kandidaat. Baseline/rollback: `86346b7ac1c504ccecde3f366f021747be08f2b4`. Er is geen brede commerciële vrijgave.

## Geïmplementeerde maandroute

De aangeleverde handleiding ‘Abonnementen aanbieden aan je klant’ wordt toegepast via Moneybird Online Verkopen > Abonnementsvormen, niet via een losse eenmalige factuur. De adapter kiest precies één abonnementsvorm voor het geconfigureerde Digitaal-product. Hij controleert de administratie, het EUR-maandproduct, 21% btw, €9,95 consumentenprijs en een actieve workflow met Moneybird Online Betaalmethoden en `adyen_recurring`.

`POST /api/v2/{administration_id}/subscription_templates/{id}/sales_link.json` genereert telkens een verse, een uur geldige verkooplink. `contact_id` en `product_id` zijn queryparameters. Succes is HTTP 201 met een JSON-string. Een statische `MONEYBIRD_DIGITAL_CHECKOUT_URL` en een webhooksecret zijn niet langer vereisten voor deze native checkout. De aparte handtekeningcontrole voor echte webhookevents blijft intact.

Bij de echte API-controle retourneerde Moneybird een HTTP-link op zijn productiehost onder `/o/`. De exactezelfde resource was via HTTPS bereikbaar met HTTP 200. Alleen de scheme wordt daarom naar HTTPS genormaliseerd; host, pad en token worden niet gewijzigd. De uitgegeven URL moet daarna de bestaande strikte HTTPS-host/pad-allowlist passeren. Credentials, querystrings, fragments, onbekende hosts en eenmalige `/p/`-links blijven geweigerd. Persoonlijke verkooplinks worden niet opgeslagen of gelogd.

De klant betaalt en autoriseert zelf in Moneybird. Moneybird verzorgt het abonnement, de machtiging en toekomstige maandfacturatie/incasso. De agent heeft geen betaling, machtiging, incasso, klantaanmaak, factuurmutatie of e-mail uitgevoerd.

## Woningbinding en betaalbewijs

Voor linkuitgifte controleert de server de exacte pilotidentiteit en actief lidmaatschap, de account-/klant-/woningbinding en Moneybirds contact-ID, administratie en e-mailadres. Een verkeerd geconfigureerd contact sluit zowel de pilotknop als checkout en activatie.

Een bestaande verkeerd gebonden lokale pending-aanvraag wordt niet overschreven. Hergebruik zoekt ook op het correcte providercontact; oude aanvragen en rechten blijven behouden. Nieuwe aanvragen zijn immutable en contact-/woninggebonden. Een klantrow-lock serialiseert het aanmaken van checkoutbindings. Andere open aanvragen voor hetzelfde providercontact blokkeren een tweede woningcheckout.

Voor uitgifte wordt een baseline van bestaande providerabonnements-ID’s als auditrecord opgeslagen. Bij terugkeer accepteert de server uitsluitend precies één nieuw passend maandcontract ten opzichte van die baseline. Een browserredirect, aangeleverd provider-ID of bestaande lokale pakketstatus is nooit betaalbewijs. Dubbele passende contracten of facturen blijven gesloten.

De terugkeercontrole leest opnieuw het maandcontract, de catalogus/workflow, de gekoppelde factuur en `GET /contacts/{contact_id}/moneybird_payments_mandate.json`. Nodig zijn exact de juiste administratie, contact, product, workflow, subscription en eventuele recurring-invoice-koppeling, volledig betaalde EUR 9,95 en een actieve boolean `sepa_mandate`. De bestaande strikte eis van één productregel en één concrete betalingstransactie blijft behouden; dit is applicatiebeleid, niet een universele Moneybird-garantie. Het officiële mandaatantwoord heeft geen gegarandeerde unieke mandate-ID: `mandateId` blijft null; bron, contact, status en tijd komen in de audit.

Activatie gebruikt de bestaande transactie en betaal-idempotencykey, controleert de exacte gebruiker en woning opnieuw en activeert uitsluitend die woning. API-verificatie krijgt auditbron `moneybird_native_api`. Er wordt geen fictief webhookevent aangemaakt. Maandeinddatums worden kalenderbewust berekend, ook bij een start op dag 29–31.

## API en database

De bestaande beschermde tRPC-query `subscriptions.moneybirdPilotAvailable` controleert nu ook de echte contactidentiteit. `subscriptions.createMoneybirdCheckoutRequest` behoudt alleen `customerId` en `propertyId` als browserinput en retourneert een verse gecontroleerde checkout-URL.

Nieuw: beschermde tRPC-mutation `subscriptions.verifyMoneybirdNativeCheckout`, eveneens alleen met `customerId` en `propertyId`. Statussen zijn `not_started`, `pending_contract`, `pending_payment`, `pending_mandate` en `active`. Fouten bevatten geen secrets of providerpayloads.

Geen schemawijziging en geen productiemigratie. De bestaande tabellen `paymentCheckoutRequests`, `subscriptions`, `paymentTransactions`, `subscriptionAuditEvents`, `propertyMembers`, `customers` en `properties` worden gebruikt. Native baselines staan onder correlation key `moneybird:native:{requestId}`. De originele `paymentWebhookEvents`-route blijft voor authentieke webhookevents bestaan.

De browser bewaart alleen de gekozen lokale woning-ID in sessionStorage, blokkeert directe dubbelkliks en controleert betaling bij paginaladen/terugkeer/focus. Een knop ‘Controleer betaling’ maakt vertraagd betaal- of mandaatbewijs opnieuw controleerbaar. Dit is geen onbeheerde achtergrondtaak.

## Werkelijk bewezen

De officiële productie-API controleerde het juiste maandtemplate, €9,95 inclusief btw, actieve automatische-incassoworkflow en één uniek bestaand contact met exact de pilot-e-mail. Voor dat juiste contact waren er nul providerabonnementen. Een via de officiële API gegenereerde nieuwe persoonlijke link was via HTTPS bereikbaar met HTTP 200. Alleen deze metadata is vastgelegd; geen persoonlijke verkooplink of contactpayload.

De huidige beveiligde `MONEYBIRD_PILOT_CONTACT_ID` wijst echter naar een ander contact dan de pilot-e-mail. De kandidaat sluit die binding aantoonbaar: `moneybirdPilotReady` retourneert false, ook voor andere accounts. De juiste bestaande contact-ID moet in het beveiligde projectveld worden bevestigd. De klant hoeft niet opnieuw als Moneybird-contact te worden aangemaakt.

Gerichte echte loopbackdatabaseproef: `server/moneybird.test.ts` 20/20 PASS, inclusief ondertekende webhooks, één woningactivatie, concurrente native controles, exact één betaling/audit en herstel na vertraagd mandaat. Voor elke fixture is eerst de negatieve DB-guard 8/8 PASS uitgevoerd. Een actuele CREATE TABLE-baseline is zonder databaseverbinding vanuit Drizzle geëxporteerd; alleen overlange constraintnamen zijn genormaliseerd. MariaDB was uitsluitend op 127.0.0.1:3307 bereikbaar. Eigen proces, testdata en tijdelijke credentials zijn verwijderd; poort 3307 is gesloten.

Nieuwe synthetische adapter-/native tests: 361/361 PASS. Brede DB-vrije regressie: 726 PASS, 0 FAIL, 34 SKIP; 59 geslaagde en 6 overgeslagen testbestanden. Dertien onvoorwaardelijke DB-afhankelijke bestanden van niet-gewijzigde modules zijn expliciet apart gehouden; dit is geen claim dat de volledige DB-suite opnieuw is uitgevoerd. De 16 overgeslagen DB-proeven binnen de Moneybird-suite zijn afzonderlijk in de echte lokale run wel uitgevoerd. Overige skips betreffen bestaande opt-in runtime-/activatie-/import-/providerproeven en de nieuwe expliciet opt-in read-only contactconfiguratietest.

TypeScriptcheck en productiebuild PASS. Desktop- en mobiele preview tonen de maandprijs, native incassouitleg en beperkte pilotbeschikbaarheid. Geen productiesecrets in gewijzigde bestanden aangetroffen; gevoelige configuratiebestanden zijn niet gewijzigd. De productie bleef tijdens deze uitvoering op `86346b7ac1c504ccecde3f366f021747be08f2b4`.

## Grenzen en eerstvolgende handeling

Eerst het beveiligde pilotcontactveld corrigeren; daarna de opt-in alleen-lezen identiteitstest en gecontroleerde publicatie van deze kandidaat. De eerste echte betaling en machtiging worden uitsluitend door Manon in Moneybird uitgevoerd. Pas het werkelijk gevonden providerbetaalbewijs bewijst commerciële activatie; een synthetische test bewijst dat niet.

Er is nog geen werkende Moneybird-webhookregistratie. De native eerste activatie kan zonder webhook via de terugkeer-/controlefunctie worden bevestigd. Onbeheerde achtergrondreconciliatie voor volgende termijnen, storneringen en wijzigingen is niet in deze patch aangemaakt of geactiveerd. De Moneybird-billing loopt wel provider-native; dit is geen claim van bewezen toekomstige afschrijving.

`contact_can_update` is false. Zelfstandig providerportal-opzeggen/upgraden/downgraden wordt niet als actief beloofd. De bestaande klantopzegaanvraag en afzonderlijke admin/providerroute blijven behouden; een lokale aanvraag alleen stopt geen maandfacturatie. De huidige alleen-lezen factuursleutel bewijst geen write-bevoegdheid voor provideropzegging. Daarom geen brede marketingvrijgave van een volledig autonoom abonnementslifecycle.

**Welke beslissing kan Mati nu nemen?** Uitsluitend op server-side geverifieerd nieuw maandcontract, volledig betaalde juiste factuur en actieve SEPA-machtiging mag de gekozen woning Digitaal Premium krijgen. Bij ontbrekend, vertraagd, verkeerd of ambigu bewijs blijft het bestaande recht ongewijzigd en wordt geen nieuwe financiële actie gestart.

## Testcommando’s

```sh
# Echte lokale Moneybird-suite en automatische fixturecleanup, buiten de appbroncode:
python3 /home/ubuntu/native-moneybird-local-test.py

# Brede unitregressie met synthetische config en expliciet gescheiden DB-groepen:
python3 /home/ubuntu/native-unit-regression.py

# Gerichte native mocks, geen echte providerkeys/DB:
env -u DATABASE_URL -u DRIZZLE_DATABASE_URL -u MONEYBIRD_API_TOKEN -u MONEYBIRD_LINK_SETUP_TOKEN NODE_ENV=test TEST_ISOLATED=true pnpm exec vitest run server/moneybirdHosted.test.ts server/moneybirdNative.test.ts

pnpm check
pnpm build

# Alleen na beveiligde configuratiecorrectie: expliciet geautoriseerde read-only identiteitcheck.
env -u DATABASE_URL -u DRIZZLE_DATABASE_URL RUN_MONEYBIRD_PILOT_IDENTITY_CHECK=1 NODE_ENV=test pnpm exec vitest run server/moneybird.pilotContact.credentials.test.ts
```

## Bronnen

- Aangeleverde tekst: `/home/ubuntu/upload/pasted_content_3.txt`.
- [Actuele Moneybird abonnementsvorm-API](https://developer.moneybird.com/api/subscription-templates).
- [Hosted Subscription Management](https://developer.moneybird.com/integration/hosted-subscription-management). Deze handleiding noemt nog `checkout_identifier`; de actuele API/OpenAPI noemt `sales_link`. De actuele API is gebruikt.
- [Abonnementen](https://developer.moneybird.com/api/subscriptions).
- [Verkoopfacturen](https://developer.moneybird.com/api/sales-invoices).
- [Contacten en machtigingscontrole](https://developer.moneybird.com/api/contacts).
- [Workflow](https://developer.moneybird.com/api/workflows).

## Configuratiecorrectie en herpublicatie — vervolg 1 december 2026

De bovenstaande kandidaatstatus beschrijft het moment van checkpoint `022f93844713c5a05d609e753b9881e8f0a03ebb`. Daarna is deze versie daadwerkelijk gepubliceerd: publiek `/api/build-info` bevestigde dezelfde commit, serverbundle-SHA256 `1cbb5bdf5258a5de8ddbb9eab7bdc504a0605315f729cf355947ff34eb66ba98`, buildtijd 11:06:13 UTC en productiestart 11:07:30 UTC.

Het beveiligde projectformulier bevestigde eerst ongewijzigde invoer; de expliciete read-only identiteitstest faalde terecht met `MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH`. Na de tweede beveiligde invoer is uitsluitend `MONEYBIRD_PILOT_CONTACT_ID` gecorrigeerd naar het unieke bestaande contact van de exacte ingestelde pilot-e-mail. Dezelfde opt-in Vitest-proef slaagde vervolgens 1/1, zonder database, verkooplink, providerwrite of financiële handeling. Een afzonderlijke aanroep van de bestaande `moneybirdPilotReady`-functie met de gecorrigeerde omgeving gaf `true` voor de ingestelde pilot en `false` voor een ander synthetisch e-mailadres; beide databasevariabelen waren verwijderd.

De productie was nog vóór de configuratiecorrectie gestart. Daarom is een gecontroleerde herpublicatie nodig voordat de nieuwe omgevingswaarde als actief op productie mag gelden. De Manus-interface toonde voor de ongewijzigde gepubliceerde versie geen expliciete losse productierestart. Deze vervolgcheckpoint wijzigt alleen dit changelog en maakt de configuratieherpublicatie traceerbaar; applicatiecode, schema, routes, rechten, tarieven en betaalcontroles blijven byte-identiek aan de geteste kandidaat.

De publieke curl-rooktest vóór herpublicatie gaf HTTP 200 voor `/`, `/login`, `/abonnementen` en `/api/build-info`; de beschermde pilotquery gaf zonder sessie correct HTTP 401. Python urllib ontving op dezelfde publieke routes HTTP 403 aan de rand; de reguliere curl-client kon de routes wel lezen. Dit is niet als applicatiefout of klantloginbewijs aangemerkt. De uiteindelijke productiestart en release-identiteit moeten na herpublicatie opnieuw via `/api/build-info` worden gecontroleerd.

Er is nog geen echte eerste betaling of machtiging uitgevoerd. Alleen Manon kan deze via haar normale ingelogde woninggebonden route autoriseren. Een correcte nieuwe productiestart bewijst de uitrol, niet de ingelogde productiepilotgate of financiële activatie; daarvoor blijft het normale klantmoment nodig. De eerder vastgelegde beperkingen rond webhookregistratie, onbeheerde vervolgreconciliatie en provideropzegging blijven ongewijzigd.
