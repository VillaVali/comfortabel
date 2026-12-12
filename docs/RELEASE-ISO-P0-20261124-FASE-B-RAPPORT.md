# RELEASE-ISO-P0-20261124 — Fase B
## Geïsoleerde testomgeving, REG-01 en releasebewijs

**Branch:** `chg/release-iso-p0-20261124-phase-b`  
**Basis:** productiecheckpoint `b8f6b8cfd51a190e5e5d7bfb26c6793250a16caa`  
**Scope:** uitsluitend lokale/sandboxcode en synthetische mocks. Geen productieverbinding, productiequery, externe provider, e-mail, accountwijziging, webhook, publicatie, DNS-wijziging of secretrotatie.

## 1. Isolatiebesluit

Een lokale MySQL-client is aanwezig, maar er draait geen MySQL/MariaDB-server op loopback; de gecontroleerde socket en poorten 3306/3307 waren niet actief. Er is daarom geen lokale database gestart en er is geen netwerkverbinding gemaakt.

De toegestane fallback is gebruikt: een in-process FakeDb/mocks voor router- en route-tests. Daarnaast is een echte databaseguard en een apart migratiescript toegevoegd voor het geval later een disposable loopback-MySQL wordt gestart.

**Test-DSN-type:** MySQL loopback, uitsluitend `127.0.0.1`, synthetische databasenaam in namespace `comfortabel_*`. Er is geen ingevulde DSN, wachtwoord of cloudsecret opgeslagen.

## 2. Hard negative guard

Toegevoegd: `server/test/isolatedDatabaseGuard.ts`.

De guard accepteert uitsluitend wanneer:

- `NODE_ENV=test`;
- `TEST_ISOLATED=true`;
- een expliciete `TEST_DATABASE_URL` wordt aangeleverd;
- protocol exact `mysql:` is;
- host exact `127.0.0.1` is;
- databasenaam begint met `comfortabel_`;
- `DATABASE_URL` en `DRIZZLE_DATABASE_URL` ontbreken;
- hostfragment `tidbcloud.com` niet voorkomt;
- productieproject-database-id `a8mtKNzoQHQb2xC9nTShme` niet voorkomt.

De guard wordt uitgevoerd vóór `mysql.createPool()`. Daardoor kan een verboden productie-DSN geen connectiepoging veroorzaken.

**NEG-01: PASS.** Een doelbewust aangeleverde TiDB-host/projectdatabase-DSN werd zonder netwerkverbinding afgewezen; `createPool` werd niet aangeroepen.

Ook getest:

- ontbrekende DSN zonder fallback: PASS;
- geërfde `DATABASE_URL`: PASS;
- geërfde `DRIZZLE_DATABASE_URL`: PASS;
- loopback-URL met productiedatabase-naam: PASS;
- cloudhost, verkeerd protocol en niet-synthetische databasenaam: PASS.

Guardtests: **8/8 PASS**.

## 3. Fail-closed migratiepad

Toegevoegd:

- `scripts/migrate-isolated-test.mts`;
- package-script `db:migrate:isolated`.

Het script gebruikt uitsluitend `TEST_DATABASE_URL` en weigert runtime-DSN’s. De negatieve migratietest zonder expliciete test-DSN eindigde met exitcode 1 en foutcode `ISOLATED_TEST_DATABASE_REQUIRED`, vóór databaseverbinding of migratie.

Er zijn dus geen migraties uitgevoerd op TiDB of een andere externe database.

## 4. REG-01 — “Aanmelden is niet gelukt”

### Root cause

De route `/api/founding-100` schrijft de aanvraag eerst op. Daarna wordt de bevestigingsmail aangeroepen. De e-mailgate in `server/featureGates.ts` staat permanent dicht. De provider wordt daardoor niet aangeroepen, maar de oude route kon vervolgens alsnog een notificatiefout behandelen als een mislukte aanvraag. De gebruiker zag daardoor een foutmelding terwijl de aanvraag al was opgeslagen.

### Minimale patch

In `server/founding100.ts` controleert de route vóór interne notificatie expliciet `isCapabilityOpen("email")`.

Wanneer de gate gesloten is:

- blijft de aanvraag opgeslagen;
- blijven toestemmingswaarden behouden, inclusief `marketingOptIn=false`;
- wordt geen interne e-mailpoging gedaan;
- wordt HTTP 201 teruggegeven met `notifications: "disabled"` en code `EMAIL_GATE_CLOSED`;
- wordt geen capabilitygate geopend.

De patch opent geen e-mailfunctionaliteit en verandert geen providerconfiguratie.

REG-01 route-regressietest: **1/1 PASS**.

## 5. Synthetische testmatrix

| Onderdeel | Resultaat | Bewijs |
|---|---:|---|
| Isolatieguard en NEG-01 | PASS | 8/8 tests |
| Aanvraagvalidatie en opslag | PASS | bestaande founding100-tests |
| Marketingopt-out | PASS | `marketingOptIn=false` gecontroleerd |
| Adminreview / approve / reject | PASS | founding100Leads-tests |
| Uitnodiging en retry-idempotentie | PASS | founding100Leads + inviteBinding |
| Fail-closed e-mailgate | PASS | email-tests + REG-01 route-test |
| Activatiebinding met synthetische invite | PASS | inviteBinding-tests; beperkte synthetische scope blijft gate-afhankelijk |
| Login/resetlogica | PASS | auth reset-tests; live DB-sessie-integratie niet uitgevoerd |
| Kruis-account A/B-autorisatie | PASS in bestaande FakeDb-scenario’s | bestaande `integration.test.ts` / `scenarios.test.ts` |

Finale afgebakende suite: **8 testfiles, 42 tests PASS**.

## 6. Regressie, typecheck en build

Uitgevoerd zonder `DATABASE_URL` en `DRIZZLE_DATABASE_URL`:

```text
pnpm check       PASS
pnpm build       PASS
```

De build produceerde alleen lokale buildartefacts. Er is niet gepubliceerd.

Volledige `pnpm test` is eveneens gestart met beide runtime-DSN’s verwijderd. Resultaat:

- 51 testfiles PASS;
- 3 bestaande testfiles SKIP;
- 8 bestaande database-integratiesuites konden niet draaien omdat lokaal geen MySQL/MariaDB-server actief is;
- deze suites faalden op hun bestaande expliciete “Database required”-voorwaarde of kregen `getDb() === null`;
- er was geen fallback naar TiDB en er vond geen productiequery plaats.

Dit is **geen volledige regressie-PASS**. Voor volledige integratiedekking is een echte disposable loopback-MySQL nodig. Die is in deze sandbox niet beschikbaar en daarom niet gefingeerd.

## 7. Gewijzigde bestanden

- `server/test/isolatedDatabaseGuard.ts` — nieuwe fail-closed guard en poolfactory;
- `server/isolatedDatabaseGuard.test.ts` — 8 negatieve/positieve guardtests;
- `scripts/migrate-isolated-test.mts` — expliciet geïsoleerd migratiepad;
- `package.json` — `db:migrate:isolated` toegevoegd;
- `server/founding100.ts` — minimale REG-01-fix voor gesloten e-mailgate;
- `server/founding100Route.test.ts` — synthetische route-regressietest;
- `docs/RELEASE-CHG-P0-20261124-FASE-A-READ-ONLY.md` — Fase-A-rapport uit vorige stap.

## 8. Productie-effect

Niet uitgevoerd:

- geen TiDB-verbinding via testcode;
- geen productiequery of productie-write;
- geen live deployment of publicatie;
- geen merge naar main;
- geen e-mail of Resend-call;
- geen betaling, Moneybird-webhook of DNS-actie;
- geen credentialrotatie;
- geen featuregate-opening;
- geen echte accounts of klantgegevens.

## 9. Checkpointbesluit

De branch is geschikt voor overdracht van de codewijziging, maar niet voor productiepublicatie.

**Fase B status:** synthetische isolatie en REG-01-patch geslaagd.  
**Volledige DB-integratie:** geblokkeerd totdat een echte disposable loopback-MySQL/MariaDB-server beschikbaar is.  
**Productie-release:** NO-GO; afzonderlijk GO vereist na volledige integratie- en securitycontrole.
