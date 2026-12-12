# Quick Activate — retentie, intrekking en herverwijdering

**Status: PROPOSED — uitvoering standaard UIT.** Dit is een ontwerp- en implementatiecontract voor de ongepubliceerde featurebranch, geen vastgesteld juridisch beleid. Het besluit is één flow op `https://mijncomfortabel.nl/activeer`. Er is geen productieopname, publicatie, echte mail, provideractie, betaling of schedule-registratie uitgevoerd.

## Voorstel voor gegevensbewaring

| Gegevens | Voorgestelde verwerking | Bewijs/uitzondering |
|---|---|---|
| Ongebonden, onbevestigde aanvraag | Verwijder op `createdAt + 90 dagen` | Alleen `userId=NULL`, `propertyId=NULL`, `confirmedAt=NULL`, `status=requested`, geen pilotledger en geen hold |
| First-party `acquisitionEvents` | Verwijder op `createdAt + 90 dagen` | Eigen eventhold of mogelijk gekoppelde requesthold blokkeert; geen resident-ID afleiden uit funnel/staff |
| Bevestigde/claim_pending aanvraag | Na tokenexpiry: naam/e-mail/adres/token/payload en pilotpseudoniemen NULL | Echte userId/propertyId, juridische versies/tijden, mode/status/medewerkerinstemming en originele audit blijven behouden |
| Minimale replaykey | requestKey maximaal 90 dagen vanaf aanvraag | Na termijn NULL. Payloadhash wordt eerder NULL; dit is geen nieuwe replaytoestemming |
| Minimale meetassociatie | Consent-gated funnel/campaign hoogstens 90 dagen | Tijdelijk nodig voor bestaande lifecyclemeting en latere verzoekscope-intrekking. Geen verse analytics-consent na scrub; na 90d NULL/false |
| Actieve hash-only pilotledger | Binnen `expiresAt` volledig behouden | Geen fake accountbinding; userId NULL is geen bewonersprovenance |
| Verlopen pilotledger | Direct na venster recipient/invite/capability/pilotRequestKey/requestKey NULL | Window/count/tijd-minimum blijft tot `expiresAt + 90 dagen`; daarna delete, tenzij hold |
| Juridisch/financieel bewijs | Niet automatisch wissen | Originele audit, legalAcceptances, betalingen, abonnementen, creditledgers, woning/membership en gedeelde/financiële bestanden buiten cleanup-allowlist |

90 dagen is exact inclusieve UTC-tijdsgrens; een mailretry verandert `createdAt` niet. Tokenexpiry volgt de al bestaande Quick TTL; tokens worden niet vervangen door nepwaarden. Alle acht private verplichte baselinevelden worden met de door migratieagent beheerde schema-aanpassing nullable. Geen nieuwe bewaartabel is nodig.

`followupConsent` is een operationele keuze: reguliere minimisatie bewaart deze keuze, intrekking/erasure zet false. Een gekoppelde `consents.quick_activate_followup` wordt bij bewonersintrekking revoked met behoud van `grantedAt`. Privacy-/terms-consent en originele audit worden hierdoor niet opnieuw geschreven. Geen naam, adres, mail, IP, rawtoken of recipienthash komt in nieuwe retentiereceipts.

## Veilige uitvoering

`QUICK_ACTIVATE_RETENTION_ENABLED=true` is onvoldoende. Ook `QUICK_ACTIVATE_RETENTION_APPROVED_POLICY=quick-activate-retention-proposed-v1` is nodig. Die exacte tweede instelling is een deploymentpoort na inhoudelijke goedkeuring, geen automatische juridisch akkoordverklaring. Laat beide nu oningesteld. Alleen een trusted caller kan `{execution:'synthetic'}` injecteren in `NODE_ENV=test`, `TEST_ISOLATED=true`, zonder projectdatabase-/Resend-environment. Een echte testdatabase vereist vóór verbinding afzonderlijk `isolatedDatabaseGuard`.

Een batch scant maximaal 100 aanvragen plus 100 oude events (standaard 50 per tabel), keyset op id, in één eindige transactie. Iedere geselecteerde mutatierij krijgt `FOR UPDATE`; ontbrekende lockcapability faalt. Auditbewijs is verplicht in dezelfde transactie. Er is geen eindeloze loop of timer. Bij fout rollback; bij herhaald callbackverzoek blijven NULL-scrub en delete idempotent. Echte SQLdeadlocks/timeouts zijn retriable callbackfouten, geen gedeeltelijk succes.

De native wrapper bewaart minimale `nextRequestId`/`nextEventId` in `auditLog` met een actiekey die een echte hash van de **geverifieerde schedule-taskUid** bevat. De cursor wordt samen met wijzigingen gecommit, ook als een pagina alleen jonge/held records bevat. Kleine/lege eindpagina wrapt naar nul voor volgende sweeps. Responseverlies kan dus geen reset naar eerste50 records veroorzaken. Gelijktijdige callbacks mogen dezelfde pagina herhalen; dit creëert geen nieuwe identiteit of rechten. AppDB-audit is restorebaar en is nadrukkelijk **niet** het onafhankelijke wisjournal.

Holds zijn append-only `quick_activate.retention_hold`/`quick_activate.retention_release` receipts op echte request/event-id, met policy, boolean active en reason uit `legal|financial|dispute|restriction`. Adminholdwriter en cleanup locken dezelfde entiteit; ongeldig holdbewijs blokkeert. Originele bewijsrijen worden nooit herschreven. Vóór productie moet de organisatie aantonen dat alle relevante juridische/financiële holds tijdig in deze opslag zijn opgenomen en na restore uit een onafhankelijke bron zijn hersteld. Dit is nog onbewezen; de code pretendeert niet zelf wettelijke bewaarplicht af te leiden.

## Intrekking en gegevensscope

`authorizeQuickActivateSubjectFromResolvedSession` mag alleen een door de bestaande app actief opgeloste sessie ontvangen. **request.userId is de enige bewonersbinding**. De medewerker in `initiatedByUserId`, dezelfde e-mail, hetzelfde adres, propertyId of clientfunnel geeft geen autorisatie voor een bewoner. Onbevestigde aanvragen zonder userId blijven uitsluitend requestscope: een echte 96-hex, verzonden, niet-verlopen verificatietoken kan `authorizeQuickActivateRequestToken` geven, nooit accountscope.

`withdrawQuickActivation` onderscheidt followup-/analyticsintrekking van annulering van een onbevestigde aanvraag. Optionele verwerking stopt ook bij een hold; held payload en meetassociaties blijven intact met `eventScopeBlocked=true`. Annulering en account-private erasure blokkeren onder hold. Een funnel wordt alleen requestscoped verwerkt wanneer precies één Quick-request deze gebruikt; een gedeelde/te grote scope wordt niet tot bewonersprovenance verheven. Er is geen absolute individuele eventprovenance in het huidige eventschema. Strikte erasure weigert een ambigue scope; optionele intrekking stopt nieuwe verwerking en rapporteert de blokkade voor review.

Verwijderen van eventrecords geeft geen permanent browser-opt-outbewijs. Parent/client moet de bestaande analyticskeuze intrekken en verse registratie van events voorkomen; een HTTP-body kan nooit een testoverride, scopeuserId of staffidentiteit instellen. Externe processors zijn niet aangeroepen.

## Restore integratie en contract

`DrizzlePrivacyRestoreDb(db, codec, quickRetentionOptions={})` verwerkt echte Quick-private records in dezelfde bestaande geautoriseerde erasuretransactie. Het valideert account id+createdAt opnieuw onder lock. De Quick-helper raakt alleen userId-gebonden requests, scrubs werkelijke nullable velden en verwijdert uitsluitend unieke requestscope-events. Financial/juridische joins blijven bestaan. Nieuwe privacyvoorstellen geven geen nieuwe accountdelete-route of toestemming om storagequarantine te openen.

`verifyQuickActivatePrivateAbsentForSubject` kijkt naar werkelijke private NULLs/false-keuzes, inclusief vier pilotpseudoniemen. Herstelde PII geeft false en houdt bestaande serviceverificatie/reopening gesloten; een nieuwe restore-replay scrubt de teruggebrachte echte records werkelijk opnieuw. Bij ontbrekende approval, hold of scopeambiguïteit blijft retry/quarantine gesloten. Het onafhankelijke bestaande wisjournal blijft leidend voor accountintents en herstelpoorten.

## Parent-mounts en exports

Uit `server/quickActivateRetentionHttp.ts`:

- `createQuickActivateRetentionCallbackHandler({db:()=>Promise<db>, authentication?, execution?, batchSize?})` op **POST `/api/scheduled/quick-activate-retention`**. Authentication: platformcookie `app_session_id`; HS256 `MANUS_JWT_SECRET`, `openId=cron_*`, `appId=MANUS_PROJECT_ID`, expiry; vervolgens server-side `GetUserInfoWithJwt` met `jwt_token` en `project_id`; returned `taskUid` moet gelijk `QUICK_ACTIVATE_RETENTION_TASK_UID` zijn. Geen business-id/cursor uit body. Ontbrekende config/auth lookup blokkeert vóór DB. Disabled authenticated call retourneert200 status disabled.
- `createQuickActivateWithdrawalHandler({db, resolveSession(request), appOrigin:'https://mijncomfortabel.nl', execution?})` op **POST `/api/quick-activate/withdraw`**. Parent verzorgt begrensde JSONparser, rate limiter en actieve sessie-oplossing. Strict body: token?, requestId?, followup?, analytics?, cancelUnconfirmed?. Exact Origin verplicht. Geen token in URL/logs. Retourneert completed of standaard disabled503.

Uit `server/quickActivateRetention.ts`: policy, execution gate, bounded batch, scheduled batch, authhelpers, holdsetter, withdrawal, `eraseQuickActivatePrivateForSubject(tx,userId,options)` en `verifyQuickActivatePrivateAbsentForSubject(db,userId)`.

CLI `scripts/quick-activate-retention.mts --policy` opent geen DB. `--dry-run`/`--synthetic` zijn uitsluitend voor door parent bewaakte isolated release3 runner, één batch, nooit productie. Geen scheduler wordt geregistreerd vóór expliciete publicatie/approval.

## Testbewijs en beperkingen

Persistente Vitesttests testen werkelijke functies: nullable scrub, replaytermijn, restore/re-erasure, financial/membershippreservation, staff/andere/ongebonden isolatie, holds/release/corrupt receipt, authenticatie, strict body/origin, dry-run, auditrollback, SQL FOR UPDATE/keysets en durable cursors. Bestaande restore-, privacy- en registratiecases zijn behouden, niet geskipt als PASS. In-memory concurrency is slechts een interleavingstest, geen echte MySQL-lockproof. Echte MySQLtests draaien uitsluitend op de door parent toegewezen geïsoleerde loopbacknamespace met definitief93-tabellenschema; geen DROP/RESET/ALTER door deze agent.

Nog te accepteren: inhoudelijk beleid; onafhankelijke hold-restauratie; production-like TiDB/concurrency/replicaplan; onafhankelijke opslag-/backupwisbewijzen; daadwerkelijke provider-, scheduler- en gepubliceerde callbackwerking; clientopt-out en parent integratie. Geen van die punten wordt door synthetische tests als productie-PASS voorgesteld.
