# Quick Activate: gecontroleerde additieve reconciliatie

Het release-manifest voegt uitsluitend de 14 tabellen toe die ontbreken in de productie-metadata van 12 december 2026. Er vindt geen historische migratiereplay, customerbackfill of volledige baselinerebuild plaats. De metadata is gebaseerd op broncommit `f9c16cebf0658ea9c9a09c8b2cb2d88307f0f722`.

## Manifest en bronnen

`drizzle/release-quick-activate/manifest.json` bevat de exacte allowlist, alle SQL-operationchecksums, de SQL-bestandschecksum en de 79 structurele baseline-DDL-definities. Live AUTO_INCREMENT-startwaarden zijn verwijderd. De twee originele `__drizzle_migrations`-rijen zijn uitsluitend een metadata-preflightcontract, geen INSERT-doel van de release.

| Onderdeel | Nieuwe tabellen | Bron |
|---|---|---|
| BillingV2 | billingBindings, billingEntitlements, billingEvents, billingInvoices | 0050_execution003_billing.sql |
| Privacy-restore | privacyRestoreEpochs, privacyRestoreJobs | 0051_execution003_privacy_restore.sql |
| Acquisitie / activatie | acquisitionEvents, quickActivateRequests | 0052_acquisition.sql, 0053_quick_activate.sql |
| Inspectie | inspectionImportRuns, inspectionFindingDetails, inspectionEvidenceLinks, inspectionReportVersions, inspectionMonitoringRounds, inspectionMonitoringResults | migrations/0036_loud_the_fallen.sql |

`additive.sql` bevat alleen CREATE TABLE. Alle inspectie-FKs en indexes uit 0036 zijn in dependency-volgorde in de CREATE-definities opgenomen. Er is geen ALTER van bestaande productietabellen. Foreign-key ondersteunende indexes hebben expliciete namen. Engine en collation zijn expliciet InnoDB / utf8mb4_unicode_ci.

## Definitieve requestcontracten

De nog ontbrekende `quickActivateRequests` wordt direct met nullable `requestKey`, `payloadHash`, `tokenHash`, `email`, `firstName`, `lastName`, `addressJson` en `normalizedAddressKey` gemaakt. Dit maakt echte NULL-scrubbing mogelijk. Unieke indexes en foreign keys blijven bestaan. Consentversies, consenttijdstippen en daadwerkelijke user-/propertybindingen blijven behouden.

De tabel bevat ook negen pilotkolommen: `pilotLedger`, `pilotWindowId`, `pilotParticipantHash`, `pilotInviteHash`, `pilotCapabilityHash`, `pilotRedeemedAt`, `pilotActivationCount`, `pilotResetCount` en `pilotRequestKey`. Counters starten op nul. Ledgerlookup gebruikt de bestaande UNIQUE requestKey-index. Er wordt geen vijftiende tabel toegevoegd.

Deze extensies zijn afgestemd op `pilot-schema-contract.md` en `privacy-schema-contract.md` buiten de repository. Parent heeft de runtime-Drizzledefinitie aangepast; de migratieagent wijzigt `schema.ts` niet. Een al aanwezige oude 0053-tabel zonder deze exacte shape wordt fail-closed afgewezen. De runner doet geen automatische MODIFY/ALTER. Voor zo'n andere baseline is afzonderlijke review nodig; wijzig de oude behouden testdatabases niet.

De fysieke indexnamen van de twee request UNIQUE-indexes verschillen van de automatisch gegenereerde Drizzle-namen. De functionele unieke kolomsets zijn gelijk. Inline- versus named primary keys zijn gelijk. Pilotkolomvolgorde verschilt van de runtime-objectvolgorde; Drizzle selecteert expliciete kolomnamen. Alle 92 runtime-tabellen zijn op het gekopieerde baseline-schema met echte Drizzle SELECTs getest, zonder compatibility failures.

## Fail-closed preflight

`scripts/quick-activate-migrate.mts` is uitsluitend de lokale bewijsrunner. Hij vereist NODE_ENV=test, TEST_ISOLATED=true en een expliciete RELEASE_NAMESPACE van de vorm `comfortabel_release3_<12hex>`. TEST_DATABASE_URL moet exact die namespace op 127.0.0.1:3307 adresseren. Productie-DSNs, beide behouden oudere namespaces, afwijkende host/port en geërfde DATABASE_URL/DRIZZLE_DATABASE_URL worden vóór verbinding afgewezen.

De runner valideert bovendien retained PID 295512, de mariadbd-commandline, het datadir, de TCP-listener en de exacte Unixsocketlistener. Na verbinding controleert hij DATABASE(), port en MariaDB-versie. De productieprovider wordt bewust niet door deze lokale runner toegelaten.

Het schema moet alle 79 baseline-tabellen bevatten. Alleen tabellen uit de 14-table allowlist mogen daarnaast bestaan. Voor elke bestaande baseline- of releasetabel worden kolomnamen, volgorde, type, unsigned, nullability, default, timestamp-precision, auto_increment, collation, indexes inclusief unieke status en kolomvolgorde, FKs en engine vergeleken. Iedere afwijking blokkeert alle volgende manifest-DDL. De twee originele historierijen moeten exact gelijk zijn.

De goed te keuren baseline-shapefingerprint is `5ca676e757dd4d9d08a0b6a85f33116609b55b2e235498145511ed22281e0a93`. Dit is een structurele metadatahash, geen klantdatahash. Een ontbrekende of afwijkende approval blokkeert vóór een lockquery. De manifest- en SQL-checksums worden apart geverifieerd.

## Nontransactional DDL en hervatten

MySQL CREATE TABLE is niet atomair met de hele release. De runner claimt geen rollback. GET_LOCK op de exacte namespace blokkeert een gelijktijdige manifestuitvoering. Het externe JSONL-checkpointlog registreert preflight, ddl_started, ddl_verified, already_verified, halted en complete met operation- en manifestchecksums.

Een fout na CREATE laat de tabel bestaan. Hervatten inspecteert opnieuw het volledige schema en de originele historie. Een reeds bestaande tabel wordt alleen overgeslagen nadat zijn exacte shape is bewezen. Het log is auditbewijs, nooit voldoende om een tabel of historische migratie als uitgevoerd te beschouwen. Wanneer de shape niet klopt, volgt een stop voor handmatige beoordeling.

De runner schrijft nooit naar `__drizzle_migrations`. Een fysieke tabel is geen bewijs dat een oude migratie in zijn geheel is uitgevoerd. Gebruik geen `db:push`, drizzle-kit migrate, historical baseline replay of handmatige SQL-bestandsuitvoering voor deze release.

## Lokale bewijsomgeving

De definitieve namespace is `comfortabel_release3_7cf93532fb91`. De credentialvrije wrapper staat buiten de repository op `/home/ubuntu/quick-activate-final-20261212/run-release3-final.py`. Hij leest alleen eigen private credentials, gebruikt letterlijk `env -i` en geeft geen providerkeys door.

```sh
python3 /home/ubuntu/quick-activate-final-20261212/run-release3-final.py preflight
python3 /home/ubuntu/quick-activate-final-20261212/run-release3-final.py apply
python3 /home/ubuntu/quick-activate-final-20261212/run-release3-final.py exec pnpm exec vitest run server/quickActivateMigration.test.ts
python3 /home/ubuntu/quick-activate-final-20261212/run-release3-final.py exec env QUICK_ACTIVATE_DB_TEST=true pnpm exec vitest run server/pilot.mysql.test.ts
```

`apply` op de voltooide namespace is een gecontroleerde no-op. `bootstrap` maakt zonder IF NOT EXISTS een nieuw eigen schema; het reset nooit een bestaande database. `probes` bevat first-pass interruptiontests en is niet opnieuw bedoeld voor een reeds complete namespace. De database blijft behouden voor parentintegratietests. Print of lever geen private owner-/credentialbestanden.

De 79 productie-DDL-definities zijn lokaal gekopieerd zonder echte klantregels. Alle AUTO_INCREMENT-startwaarden zijn verwijderd. Twee synthetische accounts, woningen en oudere abonnementen zijn gezaaid, met inspecties en bestaande Moneybirdcontact-/checkout-/payment-/webhookbindingen. Voor en na migratie zijn alle 79 tabellen deterministisch op rowbytes en counts vergeleken. Er zijn geen bestaande BillingV2-feiten gezaaid vóór de migratie, omdat die tabellen ontbreken.

## Enginegrenzen en resultaat

De lokale engine is MariaDB 10.11.14. Alleen lokale TiDB-commentaarsyntax voor clustered indexes is uit de gekopieerde DDL verwijderd. Integer display widths en CURRENT_TIMESTAMP-rendering zijn structureel genormaliseerd. MariaDB JSON wordt als LONGTEXT met json_valid-check uitgevoerd; MySQL/TiDB gebruiken native JSON. Deze specifieke lokale representatie is expliciet gemapt. TiDB clustered-indexsemantiek en named-lock-/DDL-/JSON-providerproof zijn niet lokaal bewezen.

De schone finalmanifest-proef rapporteert 12/12 gerichte probes PASS: NEG01, schema-preflight, verkeerde fingerprint, manifestlock, interruption na drie committed CREATEs, resume van elf, rerun nul, behoud van alle baselinebytes/counts, accountrechten, exact 14 tabellen, queries en foutieve pre-existing shape. De gerichte Vitest-suite rapporteert 13/13 PASS; zes pilot-MySQL-tests zijn ook PASS. Een echte productprivacy-scrubtest gebruikt de nullable tabel in een teruggedraaide synthetic transactie en behoudt juridische/accountbindingen en het andere account.

Twee fouten in een aanvullend geschoond retention-unitrun zijn afzonderlijk gemeld aan parent; ze veranderen het additieve migratiebewijs niet. Productie-uitvoering, provider/mailcalls en de volledige applicatiesuite zijn niet uitgevoerd. Productiemigratie blijft NOT_EXECUTED totdat engine-/providerproof en de afzonderlijke releasegoedkeuring zijn afgerond.
