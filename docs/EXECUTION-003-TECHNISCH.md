# Execution003 — technische oplevering

De ongepubliceerde kandidaat bevat de nieuwe billing- en restorekern. Volledige commerciële vrijgave blijft NO-GO. Alle nieuwe flags blijven standaard false; er is geen schedule, provideractie, betaling, publicatie of productie-DDL uitgevoerd.

## Changelog

Multi-klantcheckout, verificatie en de bestaande ondertekende Moneybird-webhook gebruiken bij `BILLING_V2_ENABLED=true` duurzame account/woning/contact/contractbindings. De oude pilot blijft compatibel wanneer V2 uitstaat; bestaande echte bindings worden niet geadopteerd of vervangen. De aparte `BILLING_V2_PROVIDER_WRITES_ENABLED` is verplicht vóór checkoutmutaties en providerwrites. Koopgereedheid is accountgebonden en niet meer gebaseerd op één globale pilotmail.

Lifecycle: duurzame events, onafhankelijke binding- en eventleases, herverwerking, factuur-/paymentledgers, eerste betaling en vervolgbetalingen, mislukking/storno en gecontroleerd herstel. Alleen actuele providerreadback kan betalen bevestigen. Financiële scope, EUR995, maandcontract, workflow, product en SEPA blijven verplicht. Detailsperiode wordt strikt als `YYYYMMDD..YYYYMMDD` gelezen, met inclusieve provider-einddag naar exclusief UTC-einde en exacte contractmaand. Onbekende periodevormen falen gesloten.

De normale woninglijst, woningdetailroute en creditrouter gebruiken de gebundelde rechtenprojectie. Een actief gratis paspoort kan betaald Digitaal niet langer overschrijven. Geldige andere handmatige rechten blijven behouden. V2 schrijft geen afgeleide abonnementsbooleans terug in de woning. Opzegging legt de betaalde einddatum vast; providerstop vereist exacte resource-GET-identiteit en einddatumreadback. Kritieke factuur-, herstel-, opzeg- en stopaudits zijn transactioneel.

Privacy: minimaal HMAC-journal buiten het herstelgebied, onafhankelijke trusted-head/CAS-anchor, appDB-jobs/epochs, replay, verify en gecontroleerde unquarantine. De API-gate staat vóór auth, upload, partner, tRPC en financiële webhooks. Originele Moneybird-rawbytes blijven intact. Expliciete startuprestore/quarantine en ongeldige mode sluiten de API, ook als een geïnjecteerde service normaal zou staan. Na verificatie moet een expliciete startupquarantine door een gecontroleerde normal-mode-herstart beëindigd worden.

Repository: `.env.production`, `.env.test` en `runtime-env.json` zijn genegeerd. De vier bewezen juridische klantcorrecties zijn meegenomen; juridische inhoud/gates blijven ongewijzigd. Historische privébewijzen worden uitsluitend als vooraf gecontroleerde hashes bijgeleverd. MATI/YEPI staan in een aparte backlog; geen AI-aanroepen.

## API

| Route | Autorisatie en gedrag |
|---|---|
| `subscriptions.moneybirdPilotAvailable` | Ingelogd; V2 account/contact- en configuratiecontrole plus aparte writegate; legacy wanneer V2 uit |
| `subscriptions.createMoneybirdCheckoutRequest` | Ingelogd; eigen actieve woning/customer/contact; beide V2-flags verplicht |
| `subscriptions.verifyMoneybirdNativeCheckout` | Ingelogd; actuele scoped providerreadback, geen activatie op browserreturn |
| `POST /api/webhooks/moneybird` | Originele signature/admincontrole; minimale duurzame events; nulbyte health blijft zonder DB buiten quarantine |
| `subscriptions.requestCancellation` | Ingelogd en eigenaar; exacte reeds betaalde einddatum; legacybindings blijven op legacyroute |
| `subscriptions.executeMoneybirdCancellation` | Admin; aparte providerwritegate en exacte stopreadback |
| `subscriptions.reconcileBilling` | Admin; één begrensde batch van 1–25, geen timer of schedule |
| `subscriptions.approveBillingRecovery` | Admin; één nieuwe providerpayment-ID toestaan; nooit zelf rechten toekennen |
| `/api/privacy-restore-admin/{validatejournal,startrestore,replay,verify,unquarantine}` | Alleen met vertrouwde service gemount; POST, exact geconfigureerde Origin, lege input, bestaande signed-cookie/actieve admin; geen headerbypass |
| `GET /api/build-info` | Alleen niet-gevoelige versie-/bundlemetadata, bereikbaar in quarantine |

## Database

`billingBindings` koppelt bestaande user/customer/property/subscription/checkout aan administration/contact/product/template/workflow, immutable baseline, providercontract, polling en leases. `billingInvoices` bewaart minimaal factuur-/paymentbewijs, periode, status, SEPA-herkomst en herstelgoedkeuring. `billingEvents` bewaart geen providerbody, alleen identifiers/hash, processingstatus en retry/lease. `billingEntitlements` bevat uitsluitend de door V2 toegekende perioderechten. Unieke constraints voorkomen dubbele contract-, factuur-, periode- en paymentbindings.

`privacyRestoreEpochs` en `privacyRestoreJobs` zijn uitsluitend appDB-projecties. Het journal, de sleutel en de onafhankelijke anchor mogen niet samen met de appDB teruggezet worden. Privémapping wist eigen auth/contact/profile/tokens/chat/notes/invitations/casepayloads en privé-documentreferenties. Gedeelde woningen/memberships, woninggebonden files en beperkte financiële/audit/juridische scope blijven behouden. Privé-storagekeys blijven minimaal in gecontroleerde tombstones voor betrouwbare fysieke retry; geen permanente providerdeleteclaim.

## Migratie en rollback

1. Houd V2- en providerwriteflags uit. Maak bij een later geautoriseerde productie-uitrol eerst een getest herstelpunt; controleer DBA-eigendom, restore- en loggingrechten.
2. Review `0050_execution003_billing.sql` en `0051_execution003_privacy_restore.sql`. Het zijn vier plus twee additieve CREATE TABLE IF NOT EXISTS-statements, geen legacy-ALTER of backfill. Hier uitsluitend op de tweede synthetische MariaDB toegepast: totaal90 tabellen.
3. Pas productie-DDL pas onder afzonderlijke vrijgave toe. Bestaande klanten/contracten mogen niet automatisch naar V2 overgezet worden. De eerste echte pilot blijft bewijs en vereist een afzonderlijk gecontroleerd adoptieplan.
4. Rollback: beide V2-flags false, kandidaat terug naar baseline623855d4. Nieuwe tabellen niet verwijderen zodra daarin financiële of privacybewijzen staan. Bestaande domeinen/configuratie/data behouden.
5. Privacyrollback mag quarantine nooit omzeilen. Ingress/replicas draineren vóór restore; onafhankelijke journalanchor behouden; replay en verify uitvoeren; pas daarna gecontroleerd openen. Geen distributed drain of providerrestore in deze module.

## Bewuste resterende hiaten

De inherited Moneybird-lijstadapter faalt gesloten bij meer dan25 contactfacturen. Een duurzame cursor-/paginatieadapter is nog nodig voor langdurige contracten; dit is een applicatiehiaat, geen ontbrekende providerbevoegdheid. De bounded executor is uitgevoerd en bruikbaar, maar een platform-geauthenticeerde managed Heartbeat-callback moet bij latere operationele uitrol nog worden aangesloten. Geen in-process timers gebruiken.

Echte multi-klantprovideracceptatie, authentieke eventaflevering, vervolgbetaling/storno, geautoriseerde providerstop en bewijs dat volgende facturatie stopt ontbreken. Privacy vereist een onafhankelijk beheerde productieanchor/sleutel, ondersteunde fysieke providerdelete met receipts en een echte gecontroleerde providerrestore. De directie heeft de DPA geaccepteerd en verzonden; ontvangstbevestiging blijft PENDING. Credentialrotatie/intrekking/toegangslogcontrole blijft bij de bevoegde beheerder/Manus Security.

## Welke beslissing kan Mati nu nemen?

Op basis van bevestigde billingdata kan het platform bepalen welk betaalrecht op een woning nu geldt, of hercontrole nodig is en welke betaalde einddatum bij opzegging hoort. Mati mag daar later op aansluiten, zonder zelf een betaling te initiëren. Bij privacyquarantine kan het platform alle dossierverwerking blokkeren totdat replay en verificatie aantoonbaar zijn afgerond. Deze release voert daarvoor geen AI-aanroepen uit.
