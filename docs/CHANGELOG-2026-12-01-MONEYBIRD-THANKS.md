# Moneybird-bedankpagina — 1 december 2026

Baseline/rollback: `398a6ce603dad57d0bdb306901e860974b47eb88`.

## Wijziging

Nieuwe route `/abonnementen/bedankt` met duidelijke bevestiging, €9,95 incl. btw per maand, de betreffende eigen woning en een directe knop naar het WoningPaspoort. De groene succesweergave verschijnt uitsluitend na een nieuwe passende `active`-respons van de bestaande beschermde native serververificatie. De pagina onderscheidt controleren, ontbrekend account/woning, `not_started`, `pending_contract`, `pending_payment`, `pending_mandate` en controlefouten. Een terugkeer, browsermarker of `paid/success`-parameter geldt nooit als betaalbewijs.

Prijs en gekozen aanbod zijn op zichzelf geen betaalbevestiging. De pagina vraagt nooit een checkout of betaling aan. Bij vertraagde bevestiging waarschuwt de pagina tegen opnieuw betalen; handmatige controle en browserfocus gebruiken alleen de bestaande verificatie. Eén lopende aanvraag per gebruikers-/woningtarget; late responses van een ander target worden genegeerd. Bestaande financiële en autorisatiechecks blijven ongewijzigd.

Adresgegevens komen uitsluitend uit de beschermde eigen-woningenquery. Een expliciete ongeldige of vreemde woning-ID valt nooit terug op een andere woning. Zonder bruikbaar target is een bewuste keuze vereist. Storage is optioneel. Alleen de exacte lokale bedankroute met optionele veilige positieve woning-ID is aan de bestaande loginretour-allowlist toegevoegd; externe URL's en willekeurige queryparameters blijven geweigerd.

Na een succesvolle checkoutlinkresponse slaat Pricing een tabgebonden navigatiehint op met gebruiker, woning en tijd. Bij terugkeer naar Pricing via herladen/mount of BFCache-pageshow volgt één replace naar de bedankpagina, uitsluitend bij dezelfde gebruiker, eigen woning en een marker van maximaal twee uur oud. De marker wordt verbruikt; alleen de oude woningvoorkeur of focus veroorzaakt geen redirect. Er is tevens een expliciete link naar betaalstatus/bevestiging voor de gekozen woning. Op de bedankpagina is de zwevende dienstenpromotie verborgen zodat deze op mobiel geen betaalinformatie bedekt.

## Officiële providergrens

De native `sales_link`-API documenteert alleen contact_id, start_date en product_id; er is geen ongedocumenteerde return_url toegevoegd. De officiële hosted-guide beschrijft een directe terugkeer indien deze in de Moneybird-workflow is geconfigureerd. Deze wijziging verandert of claimt geen Moneybird-workflowinstelling. De nieuwe bedankroute kan als retourbestemming worden gebruikt; zonder ingestelde providerredirect werkt terugkeer via de browser en de betaalstatuslink. Er is geen echte betaling uitgevoerd om een automatische providerredirect te bewijzen.

Bronnen: https://developer.moneybird.com/api/subscription-templates en https://developer.moneybird.com/integration/hosted-subscription-management (gelezen 1 december 2026).

## Tests

De echte TSX met deterministische hook-/API-doubles: 67 nieuwe bedankpaginatests en 44 Pricing-tests (111/111 PASS in de gerichte run). Extra pure helper-/loginretourtests toetsen onveilige IDs, markerbinding/expiry en open-redirectweigering. De brede DB-vrije regressie omvat alle nieuwe tests: 899 PASS, 0 FAIL, 35 SKIP; 62 bestanden PASS, 6 SKIP. Dertien ongewijzigde verplichte DB-bestanden zijn expliciet uitgesloten zoals bij de baseline; geen DB-integratieclaim voor deze UI-wijziging.

Daarnaast 12 scenario's in echte Chromium met ALLE API-calls onderschept: actieve betaling desktop/mobiel, pending machtiging/betaling/contract, niet gestart, controlefout, vreemde woning, uitgelogd en ontbrekend target; plus de echte browser-terugknop vanuit een gesimuleerde checkout bij active en pending_payment. Beide retourproeven tonen automatisch de bedankroute, verbruiken de marker en starten exact één checkout, nooit een tweede. Geen echte API-, database- of providerrequest. Prijs/CTA/eigen adres/status en afwezigheid van horizontale overflow gecontroleerd. Succespagina desktop 1280 breed en mobiel 390 breed visueel bekeken. Dit is synthetische UI-acceptatie, geen bewijs van een echte betaling of providerredirect.

`pnpm check` en `pnpm build` PASS. Geen nieuwe dependencies, schema-/databasemigratie, secrets-, providerconfiguratie-, mail-, bank- of financiële handeling. De pilot blijft beperkt.

## API en datamodel

Geen nieuw endpoint of databasetabel. Bestaande procedures: `subscriptions.moneybirdPilotAvailable`, `properties.myProperties` en `subscriptions.verifyMoneybirdNativeCheckout({propertyId})`. Alleen serverbewijs kan het bestaande abonnement activeren; het retourpad verandert geen financiële beslissing.

**Welke beslissing kan Mati nu nemen?** Alleen bij serverbevestiging van betaling én machtiging voor de exacte eigen woning mag de UI melden dat Digitaal Premium actief is. In alle andere gevallen begeleidt de pagina de bewoner naar wachten, veilige hercontrole of hulp, zonder tweede betaling te starten.
