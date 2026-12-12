# VV-2026-007 — Persistent Import Acceptance Report

**Datum:** 20 oktober 2026  
**Scope:** Security Release Check & Persistent Import Validation  
**Referentie:** `4050d580b65016cd92570f7ed59735379e51987a` / `VV-2026-007_FINAL_TECHNICAL_READINESS.md`  
**Eindbesluit:** **NO-GO** — de persistente MySQL-importfase is niet gestart, omdat de vereiste server-side productieverificatie en een noodzakelijke securityrelease eerst formeel moeten worden afgerond.

> Dit rapport bevat uitsluitend synthetische, geaggregeerde of technische metadata. Er zijn geen echte klantrecords gelezen, gewijzigd, geïmporteerd of geactiveerd.

## 1. Vastgestelde deploymentversie en securitystatus

| Controle | Vaststelling | Classificatie |
|---|---|---|
| Lokale bronbranch | `feature/intelligent-invoercentrum-sprint-a` | VERIFIED |
| Lokale HEAD | `9c2ec1266b0a4ae8dc9ee367c01a591bf384c8ff` | VERIFIED |
| Ownershipfix | `4050d580b65016cd92570f7ed59735379e51987a` is ancestor van HEAD; daarna veranderden alleen documentatie en todo | VERIFIED |
| WebDev-projectversie | `9c2ec126` | VERIFIED voor de huidige ontwikkelomgeving |
| Publieke clientbundle | Beide gekoppelde domeinen leveren `assets/index-CnUHZxE4.js`; SHA-256 is identiek aan de lokaal gebouwde bundle | VERIFIED — **alleen clientbundle** |
| Publieke servercommit | Geen server-side commit/buildhash/attestatie in HTTP-headers of beschikbare WebDev-releasehistorie | UNKNOWN |
| Productieserver draait fix `4050d58` | Niet onafhankelijk aantoonbaar zonder server-releaseattestatie | UNKNOWN |
| Anonieme property/paspoortroutes | `properties.myProperties`, `passport.myPassports` en `properties.listByCustomer` retourneren ieder `401 UNAUTHORIZED` zonder sessie | VERIFIED |

De identieke clientbundle is ondersteunend bewijs dat de gekoppelde websites dezelfde frontend-build leveren als de lokale build. De ownershipregel draait server-side in tRPC; een clientbundle kan daarom **niet** bewijzen welke Express/tRPC-servercommit op de publieke omgeving draait.

## 2. Status van de ownershipfix

### Hersteld in lokale bron

De volgende verbeteringen uit `4050d58` zijn op HEAD aanwezig:

- `visiblePropertyIdsForUser` geeft alleen een woning terug bij een actieve membership die geen `pending_applicant` is.
- Een `pending`, `revoked` of foutief `pending_applicant/active` membership blokkeert de legacy `customers.userId → properties.customerId`-fallback.
- `properties.myProperties`, `passport.myPassports` en de niet-staff tak van `properties.listByCustomer` gebruiken die centrale zichtbaarheidspolitiek.
- `properties.get` gebruikt de centrale `assertPropertyAccess`-controle.
- `myPendingClaims` retourneert uitsluitend ontvangst-/statusmetadata; geen property-ID, adres of paspoortinhoud.
- Bestaande gerichte regressies dekken pending, malformed-active-applicant, legacy-fallback, bevestiging en compatibele legacy-eigendom.

### Nieuwe bevinding: vrij te geven uploadpad

De read-only codeaudit vond een afwijkend property-scoped pad in `server/upload.ts` (`POST /api/upload/client`):

- het gebruikt niet de centrale `canUserAccessProperty`/`assertPropertyAccess`-helper;
- het accepteert een `active` membership zonder expliciete uitsluiting van `pending_applicant`;
- bij afwezigheid van een actieve membership valt het onvoorwaardelijk terug naar de legacy klantkoppeling, ook als voor dezelfde combinatie een `pending` of `revoked` membership bestaat.

**Classificatie:** **HIGH — latent autorisatierisico vóór document-storagevrijgave.** Er is geen exploit in de productieomgeving aangetoond, geen echte sessie gebruikt en geen upload gedaan. De huidige lokale `document_storage` capability staat fail-closed; zonder server-side releaseattestatie is de runtimegate echter niet als productiefeit te bevestigen.

## 3. Besluit Fase 1 — Security Release Check

**SPECIFIC TECHNICAL HOLD.**

De volgende noodzakelijke securityrelease is alleen **voorbereid**, niet uitgevoerd:

1. Vervang de custom uploadautorisatie door de centrale `assertPropertyAccess`-controle, ná de bestaande fail-closed document-storagegate.
2. Voeg negatieve regressies toe voor `pending`, `revoked`, `pending_applicant/active` en pending-plus-legacy bij de uploadroute; verwacht geen objectopslag, geen documentrij en `FORBIDDEN`/gatefout.
3. Voer gerichte tests, volledige regressiesuite, typecheck en productiebuild uit.
4. Lever een deploymentbewijs met actieve **server**-buildhash/commit, release-ID, rollbackreferentie en post-deploy negatieve autorisatietest.

**Vereiste vóór uitvoering/release:** expliciete CISO-goedkeuring én bevoegde releasegoedkeuring. Er is geen GitHub-push, deployment, capabilitywijziging, productieaanpassing of securitygate-opening uitgevoerd.

## 4. Testdatabasearchitectuur en isolatie

### Huidige vaststelling

| Onderdeel | Vaststelling | Status |
|---|---|---|
| Huidige database-engine | TiDB `8.0.11-TiDB-v8.5.3-serverless` | VERIFIED |
| Huidige projectdatabase | Eén projectschema, niet als test/staging gemarkeerd | VERIFIED |
| Huidige principal | Alleen rechten op het bestaande projectschema, plus read-only `information_schema`; geen `CREATE DATABASE` of credentialbeheer | VERIFIED |
| Testdatabasecredential | Niet aanwezig/aantoonbaar beschikbaar | UNKNOWN / ontbreekt |
| Lokaal echte MySQL-server | Niet geïnstalleerd; MySQL Server 8.0.46 is kosteloos als pakket beschikbaar, sandbox heeft voldoende capaciteit en geen draaiende MySQL-service | VERIFIED |
| Afzonderlijke testdatabase | Niet aangemaakt | VERIFIED |
| Productiecredential gebruikt | Nee | VERIFIED |

Een lokaal gebonden, disposable **MySQL 8.0**-instantie op een niet-publieke loopbackpoort is technisch mogelijk zonder nieuwe betaalde resource. Vanwege de Fase-1 security hold is deze server, database, credential en configuratie **bewust niet aangemaakt**. Er bestaat dus nog geen geïsoleerde persistent-testomgeving.

## 5. Fase 2 — resultaten per fictief klantdossier

De opdracht bepaalt dat de fases opeenvolgend zijn. Omdat Fase 1 een security hold heeft, zijn geen persistent MySQL-schema, geen fixtures, geen migrations en geen importtests uitgevoerd.

| Scenario | Persistent MySQL-uitvoering | Resultaat |
|---|---|---|
| A — nieuwe fictieve klant | Niet gestart | BLOCKED BY PHASE 1 SECURITY HOLD |
| B — bestaande fictieve klant | Niet gestart | BLOCKED BY PHASE 1 SECURITY HOLD |
| C — replay na herstart | Niet gestart | BLOCKED BY PHASE 1 SECURITY HOLD |
| D — conflicterende woningclaim | Niet gestart | BLOCKED BY PHASE 1 SECURITY HOLD |
| E — offerte, factuur en reviewed uitvoering | Niet gestart | BLOCKED BY PHASE 1 SECURITY HOLD |

De eerdere `FakeDb`-tests blijven bruikbaar als semantisch orakel, maar zijn geen persistent MySQL-bewijs.

## 6. Vereiste persistente betrouwbaarheid — huidige kloof

| Onderwerp | Bestaand/herbruikbaar | Nog nodig vóór MySQL-test |
|---|---|---|
| CSV-contract en staging | Strikt v1-contract, canonical hashes, bronversie, review en completion-evidence | v2-velden voor uitvoeringdatum/-zekerheid en correctierelatie |
| Identiteit | Unieke `users.email`, `properties.normalizedAddressKey`, `propertyMembers(propertyId,userId)` | `UNIQUE(customers.userId)` of een expliciet ander canoniek policybesluit |
| Actieve projectie | Alleen test-lokale `FakeDb`-simulator | Injecteerbare MySQL-projectieservice, niet de simulator aan productie koppelen |
| Idempotency | Staging heeft unieke submission/source/assertion/payloadpatronen | Persistente actieve `importRun` en `sourceLine/binding`-tabellen met database-unieke sleutels |
| Onderhouds-lineage | Stagingbron/evidence-versies bestaan | Relationele koppeling naar actieve onderhoudsregel, niet alleen `notes`/audit-JSON |
| Replay en concurrency | In-memory replay/rollback | Atomisch reserveer/upsert patroon, MySQL duplicate-key-herlezing, begrensde deadlock/lock-timeout retry en minstens twee onafhankelijke connecties |
| Audit | Append-only stagingevents | Actieve operation-ID, pogingen, vorige/nieuwe staat, bron/evidence/review en output-IDs relationeel gekoppeld |
| Historische datum | `dataAt` en documentversie beperkt beschikbaar | `workDate`, `workDateCertainty`, `dateBasis`, `supersedesDocumentVersion`/`correctionOf` en correctiereden per werkregel |

Een factuurdatum of fixturedatum mag niet automatisch als bewezen uitvoeringsdatum worden geprojecteerd. Bij `unknown` wordt geen geconstrueerde `executedAt` opgeslagen; een correctie maakt een nieuwe versie/reversal en overschrijft geen oud bronfeit.

## 7. Concurrency-, rollback- en migratietests

Niet uitgevoerd wegens de security hold en het ontbreken van een aparte testdatabase. De volgende tests zijn verplicht zodra Fase 1 formeel is gesloten:

- gecontroleerde Drizzle-migraties in een lege disposable MySQL 8-database;
- scenario A–E met alleen `.invalid`-identiteiten en fictieve adressen;
- gelijktijdige identieke en conflicterende imports via minimaal twee onafhankelijke connecties;
- replay vóór en na een verwerkerherstart;
- foutinjectie na user, customer, property, membership en onderhoud/lineage; elke fout moet volledig terugrollen;
- constraint-, foreign-key-, audit- en lineagecontrole;
- volledige reset/verwijdering van uitsluitend testdatabase en testcredential.

## 8. Bewijs dat de bestaande 11 accounts onaangetast zijn

Voor en tijdens deze securitycheck is uitsluitend een geaggregeerde, niet-inhoudelijke telling uitgevoerd:

| Entiteit | Aantal |
|---|---:|
| Actieve users | 11 |
| Actieve customers | 11 |
| Actieve properties | 11 |
| `propertyMembers`-rijen | 10 |

Er is geen insert, update, delete, import, activation, providercall of documentactie tegen deze database uitgevoerd. De telling is geen bewijs dat dit een formeel afzonderlijke productieomgeving is; het is bewijs dat de benaderde projectdatabase niet door deze opdracht is gemuteerd.

## 9. Beslismatrix voor één echte historische klant

| Blokkade | Verantwoordelijke | Bewijsvereiste | Status |
|---|---|---|---|
| Actieve serversource attesteren | Releasebeheerder / Manus-platform | Server-release-ID, commit/buildhash, rollbackpunt en post-deploy testbewijs | OPEN |
| Uploadautorisatie centraliseren | CTO / engineering | Code review, negatieve uploadtests, regressies en build | OPEN — HIGH |
| Securityrelease toelaten | CISO + releasebevoegde | Expliciete goedkeuring na bovenstaande evidence | OPEN |
| Disposable MySQL-testdatabase | CTO / platformbeheer | Eigen loopback DB, eigen tijdelijke credential, lege gemigreerde schema, resetbewijs | NOT STARTED |
| Durable actieve importledger | CTO / engineering | Migrations, unique/FK-constraints, lineage/audit en multi-connectiontests | OPEN |
| CSV-v2 werkdatumsemantiek | Product/CTO + data-eigenaar | Geversioneerd contract, onzekerheid/correcties en mappingtests | OPEN |
| Privacy, bronrecht en dataretentie | CLO/DPO | DPIA, rechtsgrond, toestemming/bronrecht, retentie en delete/back-upbewijs | OPEN |
| Infra/providerattestaties | Platform-/providerbeheerder | KMS, WAF/rate limits, observability, DPA/regio/subprocessors/retentie | OPEN |
| Eerste echte import | Human CEO, CTO, CISO, CLO | Expliciete beperkte vrijgave na alle relevante gates | BLOCKED |

## 10. Eindbesluit

**GO:** geen.

**FIX:** de ownershipfix is lokaal aanwezig en de clientbundle matcht de lokale build, maar een server-side deploymentattestatie ontbreekt. Daarnaast moet `POST /api/upload/client` vóór iedere document-storagevrijgave op de centrale propertyautoriteit worden aangesloten en negatief worden getest.

**NO-GO:** geen afzonderlijk te autoriseren import van één echte historische klant. Ook de persistente MySQL-importtest is nog niet gestart: dit is correct, omdat Fase 1 eerst een CISO- en releasebesluit vereist.

**Stopstatus:** geen echte klantimport, productiedatabasemutatie, accountactivatie, klantcommunicatie, providercall, gate-opening, deployment, GitHub-push of volgende sprint is automatisch uitgevoerd.
