# Releaseacceptatie consumentenvoorwaarden v1.3

**Kandidaat:** ongepubliceerde WebDev-preview; nieuw checkpoint wordt na deze wijziging opgeslagen
**Basis:** bestaande kandidaat na juridische synchronisatie vanaf `ddd7ea63d7fb7ed8e28cf7c93067be46001388a6`
**Branch:** `chg/geo-service-area-v13-20261125`
**Omgeving:** geïsoleerde, ongepubliceerde preview; uitsluitend synthetische fixtures en mocks

## Definitieve juridische status

De consumentenvoorwaarden zijn exact opnieuw opgebouwd uit het goedgekeurde Google Doc:

- **Google Doc-ID:** `1Uudwe6TJo_iOvsNAi4sgeS9o0z7ijxAxo0_ybADW6IU`
- **Titel:** `Comfortabel - Algemene voorwaarden Zorgeloos Wonen - consumentenversie 1.3 - 2026-11-25 - DEFINITIEF`
- **Goedkeuring:** inhoudelijk goedgekeurd door Patrick Valpoort op 25 november 2026
- **Versie:** `consumer-terms-2026-11-25-v1.3`
- **Approval state:** `approved`
- **Publication state:** `not_published`
- **Canonieke inhoudshash (SHA-256):** `a50ebe3c508757e702c3f1f2a5fba8ad8c5c6704b38df48eba47fb5ff27e1a1d`

De definitieve juridische tekst is inhoudelijk goedgekeurd en technisch publicatiegereed, maar niet gepubliceerd. Registratie-, betaal-, e-mail- en andere capabilitygates blijven gesloten.

## PDF-bewijs

De PDF is rechtstreeks uit de goedgekeurde Google Doc geëxporteerd en staat als statisch downloadartefact in de kandidaat:

- **Pad:** `/legal/algemene-voorwaarden-v1.3.pdf`
- **Lokaal bestand:** `client/public/legal/algemene-voorwaarden-v1.3.pdf`
- **SHA-256:** `bdd600daf0e5ca475b0ee1c30f7a8c7f11cd6f809a9df302263492339671c32f`
- **Grootte:** `75.029 bytes`
- **PDF:** versie 1.4, 4 A4-pagina’s
- **Browserdownload:** dezelfde SHA-256 en dezelfde grootte als het lokale artefact

## UI- en downloadacceptatie

De geïsoleerde browserpreview is echt gecontroleerd op `/algemene-voorwaarden`.

| Controle | Resultaat | Bewijs |
|---|---:|---|
| Pagina laadt | PASS | HTTP 200 en browserweergave |
| Definitieve versie en datum zichtbaar | PASS | v1.3, 25 november 2026 |
| Patrick Valpoort en goedkeuring zichtbaar | PASS | expliciete goedkeuringsregel in de UI |
| Niet-gepubliceerde status zichtbaar | PASS | “gereed voor publicatie”, nog niet productie gepubliceerd |
| PDF-knop zichtbaar | PASS | zichtbare knop “PDF downloaden” |
| PDF-download | PASS | browserdownload 75.029 bytes; hash identiek aan lokaal bestand |
| Mobiele layout | PASS | preview-screenshot; tekst en knop blijven bruikbaar binnen viewport |

De browserpagina toont bovendien de correcte consumentenprijzen en definitieve servicegebiedtekst. De SEO-metadata wordt nu centraal en reactief door `LegalDraftPage` gezet voor client-side navigatie. De browsercontrole kon in deze hervatting niet opnieuw worden afgerond omdat de tijdelijke preview na wake-up naar Manus-login doorstuurde; daarom claim ik geen nieuwe browser-PASS. De gerichte regressietest controleert nu de centrale renderer.

## Functionele en synthetische acceptatie

De bestaande synthetische aanvraag- en toegangsproef blijft geslaagd: **114/114 PASS in 13 testbestanden**. Dit dekt aanvraagvalidatie, akkoordvelden, admin-only aanvraagbeheer, idempotente goedkeuring, gescheiden goedkeurings- en uitnodigingsstatus, invite-retry zonder dubbel account, wachtwoordreset met generieke response, eigen woningtoegang en A/B-kruisaccountisolatie.

Goedkeuring alleen creëert geen woning en geeft geen woningtoegang. Echte bevestigings-, uitnodigings- en resetmails zijn niet verzonden; de mock-provider en gesloten gate zijn onderdeel van deze acceptatie.

De bestaande Moneybird-mockproef blijft geslaagd: ondertekende webhook, duurzame opslag als `pending_link`, herverwerking na lokale subscription-link, exact betaalde €9,95, één betaalrecord, één activatie voor de gekozen woning, geen activatie voor de tweede woning, duplicate/concurrency-idempotency en fail-closed ambiguïteit/onbetaalde factuur.

## Regressie, typecheck en build

- **Volledige regressie:** **62 testbestanden PASS, 3 SKIP**
- **Tests:** **466 PASS, 12 SKIP, 478 totaal**
- **TypeScript-check:** PASS (`pnpm check`)
- **Productiebuild:** PASS (`pnpm build`)
- **Buildwaarschuwingen:** alleen bestaande pnpm-configuratie-, bundle-size- en verouderde browserdata-waarschuwingen; geen compileer- of buildfout
- **Build commit-info:** bestaande commitreferentie `ddd7ea63d7fb7ed8e28cf7c93067be46001388a6`

De 12 skips blijven bewust gesloten: 10 historische-importtests (nieuwe loopback-only MySQL vereist), 1 Resend-credentialtest (`RUN_RESEND_LIVE=1`, echte providerinteractie) en 1 runtime-integratietest (specifieke WebDev-runtime-/DB-context vereist).

## Moneybird-sandboxcontrole

Uitsluitend de Moneybird-sandboxadministratie `504509451222386209` is gebruikt. De volgende herkenbare synthetische fixtures zijn aangemaakt; er is geen echte klantmail, betaling, incasso of factuurverzending uitgevoerd.

| Fixture | ID | Gecontroleerde status |
|---|---|---|
| Nulmeting-product | `504764914224596936` | synthetisch product |
| Digitaal Premium-product | `504764916284000049` | synthetisch product |
| Basis-product | `504764918322431360` | synthetisch product |
| Plus-product | `504764920125982256` | synthetisch product |
| Premium-product | `504764921383224820` | synthetisch product |
| Synthetisch contact | `504764944647980206` | zonder e-mailadres; geen mailboxdoel |
| Synthetische subscription | `504764947933169434` | toekomstig; start `2026-11-26` |
| Recurring invoice-reference | `504764948006569770` | door Moneybird aangemaakt; factuurresource vóór startdatum niet beschikbaar via nummer |
| Conceptfactuur | `504765029136991289` | `draft`, `sent=false`, `paid=false`, totaal incl. btw €9,95 |

De productprijzen zijn vóór btw vastgelegd met 21%-btw, zodat de beoogde consumentenprijzen inclusief btw afronden op €99, €9,95, €49, €89 en €129. Het sandboxcontact heeft bewust geen e-mailadres. Er is geen betaling, incasso, factuurverzending of e-mail uitgevoerd.

| Controle | Resultaat |
|---|---:|
| `GET /api/v2/administrations.json` | HTTP 200 |
| Sandboxadministratie zichtbaar | JA |
| Toegangsstatus | `user`; niet gesuspendeerd |
| `GET /products.json` | HTTP 200; daarna vijf synthetische Comfortabel-productfixtures aangemaakt |
| Gecontroleerde Comfortabel-product-ID’s aanwezig | 5 van 5, hierboven vastgelegd |
| `GET /users.json?include_api_users=true` | HTTP 200 |
| Beschikbare rechtennamen | owner: bank/documents/estimates/ownership/sales_invoices/settings/time_entries; API-user: bank/documents/estimates/sales_invoices/settings/time_entries |

Dit bewijst de aangemaakte sandboxfixtures en gecontroleerde niet-verzendstatus, maar niet dat webhookcapaciteit of persistent extern endpoint beschikbaar is. Er is geen Moneybird-webhook geregistreerd en geen provider-event afgeleverd.

**Concrete externe blokkades:**

1. Geen deploytool voor een afzonderlijk testproject met bewezen databasescheiding.
2. Geen persistent tunnel of Reserved Hosting beschikbaar in deze sandbox; de huidige WebDev-preview is tijdelijk en deelt projectcontext.
3. Geen afzonderlijk testproject/testdatabase met aantoonbare isolatie van de bestaande projectcontext.
4. Providerbewijs van echte sandbox-webhookaflevering ontbreekt; daarom is registratie bewust niet uitgevoerd.
5. Beheerder-, backup- en restore-rechten voor de applicatie-/WebDev-database zijn niet als externe beheeractie of restoreproef aangetoond; geen backup/restore-PASS geclaimd.

De preview-URL is alleen een ongepubliceerde ontwikkelpreview en is niet als extern persistent webhookendpoint gebruikt.

## Niet uitgevoerd

- Geen productiepublicatie of rollback.
- Geen productie-DB-read/write.
- Geen echte klantregistratie, accountwijziging of woningtoegang.
- Geen echte e-mail of wachtwoordresetmail.
- Geen Moneybird-webhookregistratie.
- Geen factuur, abonnement, betaling, incasso of terugbetaling.
- Geen DNS-, credential- of featureflagwijziging.

## Besluit

**Code-acceptatie:** PASS voor de gecontroleerde, ongepubliceerde synthetische releasecandidate.
**Juridische publicatie:** NO-GO zonder afzonderlijke publicatievrijgave; technisch is v1.3 definitief goedgekeurd en gereed.
**Live betaal-/webhookacceptatie:** NO-GO zolang stabiel sandbox-HTTPS, sandboxproducten/-abonnement en integraal providerbewijs ontbreken.
**Productie-impact:** geen productiepublicatie, productie-DB-write, productierecht, betaling, e-mail, webhookregistratie of credentialwijziging uitgevoerd.
