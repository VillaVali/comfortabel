# RELEASE-CHG-P0-20261124 — Fase A
## Productie-identiteit en beveiligingsinventarisatie (read-only)

**Project:** MijnComfortabel / Comfortabel  
**Datum:** 24 november 2026 (UTC)  
**Scope:** uitsluitend inventarisatie en bewijsregistratie. Geen productiepublicatie, database-mutatie, credentialrotatie, e-mail, betaling, DNS-wijziging of gate-opening uitgevoerd.

## Beslissamenvatting

**Fase A: afgerond.** Productie-identiteit is aantoonbaar vastgesteld. **Productie-isolatie is niet aantoonbaar.** De actieve WebDev-preview en de gepubliceerde MijnComfortabel-versie gebruiken dezelfde projectdatabase-identiteit. Daarom blijft Fase B geblokkeerd totdat een echte, disposable synthetische database aantoonbaar actief is en een negatieve guard verhindert dat de test-runtime naar de projectdatabase kan wijzen.

De live-build bleef ongewijzigd op checkpoint/commit `b8f6b8cfd51a190e5e5d7bfb26c6793250a16caa`.

## 1. BEWEZEN / ONBEKEND / RISICO / ACTIE

| Onderwerp | Bewezen | Onbekend | Risico | Vereiste actie |
|---|---|---|---|---|
| Live productie-identiteit | `https://comfortabel.manus.space/api/build-info` antwoordde HTTP 200 met `mode=production`, service `mijncomfortabel`, commit `b8f6b8cfd51a190e5e5d7bfb26c6793250a16caa`, server-bundlehash `136e4b74…2bd90`. Buildtijd: `2026-11-22T21:05:02.510Z`. | Geen onbekendheid over de geteste buildidentiteit. | Een andere deploymentbron dan Manus is niet bewezen. | Voor wijzigingen uitsluitend werken vanuit een geïsoleerde branch/kopie; geen publicatie zonder afzonderlijk GO. |
| Tweede Manus-domein | `https://mijncomfort-a8mtknzo.manus.space/api/build-info` gaf dezelfde commit, bundlehash, buildtijd en productiemodus. | Geen aparte afwijkende build aangetroffen. | Twee publieke ingangen delen dezelfde release en dus dezelfde onderliggende risicogrens. | Beide domeinen als dezelfde productie-release behandelen. |
| Custom domein | `https://comfortabel.org/api/build-info` gaf geen MijnComfortabel-build-info maar HTML; eerdere documentatie toont een afzonderlijke legacy/static omgeving met Netlify Identity. | Productie-eigenaarschap, dataflow en actuele privacy-/backupstatus van die legacy omgeving zijn niet in deze fase vastgesteld. | Verwarring tussen de publieke website en het portal kan tot verkeerde release- of data-aannames leiden. | Custom domein apart auditen voordat het als MijnComfortabel-release-ingang wordt gebruikt. |
| Lokale broncode | Branch `main`; HEAD `b8f6b8cfd51a190e5e5d7bfb26c6793250a16caa`; werkboom clean. | Geen. | Lokale bron en GitHub-main zijn niet dezelfde bewezen bron: GitHub-main stond op `9b79a035…` en de live-build is niet via GitHub-deployment bewezen. | Releaseprovenance expliciet vastleggen bij iedere volgende gecontroleerde publicatie. |
| GitHub PR #2 | Draft PR #2 verwijdert `.project-config.json` uit de branch `security/remove-tracked-project-config-20261124`. | Geen bewijs dat de PR is gemerged of dat historie is herschreven. | Verwijderen uit een branch verwijdert credentialmateriaal niet uit bestaande Git-historie. | Secretwaarden als gecompromitteerd behandelen; rotatie en historische opschoning afzonderlijk door bevoegde beheerder laten uitvoeren. |
| Credentialbestand | `.project-config.json` staat lokaal, is door `.gitignore` uitgesloten, maar komt historisch voor in de publieke repository. Het bestand bevat credentialvelden. Waarden zijn niet weergegeven. | Niet vastgesteld welke afzonderlijke waarde nog actief of geldig is bij iedere provider. | P0: historische blootstelling kan hergebruik of later misbruik mogelijk maken. | Provider voor provider rotatie/revocation uitvoeren; nieuwe waarden uitsluitend via beheerde secrets injecteren; daarna oude waarden intrekken. |
| Credentialconfiguratie | Betrokken configuratienamen zijn onder meer `DATABASE_URL`, `RESEND_API_KEY`, `RESEND_FROM`, `JWT_SECRET`, `COMFORTABEL_SESSION_SECRET`, Forge-configuratie, `MONEYBIRD_API_TOKEN`, `FOUNDING100_EMAIL_MODE` en `FOUNDING100_STORAGE_MODE`. Runtimewaarden kwamen eerder overeen met lokale config, vastgesteld zonder waarden te tonen. | Geldigheid, scope, verloopdatum, toegangslogboeken en overlap tussen oude en nieuwe waarden zijn onbekend. | Rotatie zonder providerinventaris kan downtime of gedeeltelijke uitval veroorzaken. | Maak per provider een rotatieplan met overlapperiode, healthcheck en directe intrekking van oude credentials. Geen rotatie uitgevoerd in deze fase. |
| Sessiesleutel | `server/context.ts` gebruikt eerst `COMFORTABEL_SESSION_SECRET`; alleen bij afwezigheid valt de code terug op `JWT_SECRET`. Beide moeten minimaal 32 tekens zijn. De productieconfiguratie bevatte een bruikbare project-session-secret; de waarde is niet opgenomen. | Geen onafhankelijk providerbewijs over secretversies of rotatiestatus. | Oude `JWT_SECRET`-historie kan nog steeds operationeel relevant zijn als de voorkeurssecret ontbreekt in een omgeving. | In iedere omgeving expliciet `COMFORTABEL_SESSION_SECRET` beheren; fallback alleen tijdelijk en aantoonbaar niet gebruiken. Na rotatie bestaande sessies gecontroleerd ongeldig maken. |
| Databaseprovider | Runtime-`DATABASE_URL` identificeert technisch een TiDB Cloud/MySQL-compatibel endpoint: `gateway06.us-east-1.prod.aws.tidbcloud.com:4000`; database-id `a8mtKNzoQHQb2xC9nTShme`; server `TiDB 8.0.11-TiDB-v8.5.3-serverless`. | Juridische verwerkersrol, opslagregio, DPA, backupretentie, point-in-time restore en hard-deletegedrag zijn niet officieel in de projectconfiguratie bewezen. | Preview en productie kunnen dezelfde schrijfbare dataset gebruiken. | Richt een aparte disposable testdatabase in en bewijs providerretentie/restore/hard-delete via officiële providerstukken. |
| Productie/testscheiding | De actieve preview gebruikte dezelfde database-identiteit als de projectruntime. Bestaande tests weigeren niet-loopback databases; loopback-patroon bestaat, maar een actuele geïsoleerde testdatabase is niet gestart of bewezen. | Niet bewezen dat een andere verborgen testdatabase bestaat. | P0: synthetische tests kunnen productiegegevens muteren. | Eerst geïsoleerde MySQL/TiDB-testdatabase starten; migraties laden; negatieve guard testen: publieke/project-DB-URL moet hard falen. |
| Database schrijfbaarheid | Metadataquery gaf `readOnly=0` en `globalReadOnly=0`. | Provider-side beschermingsbeleid en aparte productierechten zijn onbekend. | Elke foutieve test kan schrijven. | Geen mutatietests op de huidige runtime; alleen read-only inspectie totdat isolatie bewezen is. |
| Bestandsopslag | `server/storage.ts` gebruikt Forge via `BUILT_IN_FORGE_API_URL` en `BUILT_IN_FORGE_API_KEY`; documentopslag staat achter de gesloten `document_storage`-gate. | Opslagregio, subverwerker, DPA, versie-/backupretentie en officiële byte-delete/restore-API zijn onbekend. De bestaande template beschrijft geen delete-endpoint. | AVG-verwijdering en herstel na backup kunnen niet aantoonbaar veilig worden afgerond. | Providerbewijs en geauthenticeerde delete-/restoreprocedure verkrijgen voordat documentopslag of erasure live wordt vrijgegeven. |
| E-mail | `server/email.ts` gebruikt Resend-configuratie via `RESEND_API_KEY` en `RESEND_FROM`; e-mailgate is fail-closed. | Verified-domainstatus in de actieve productieconfiguratie, DPA, regio, retentie en logverwijdering zijn niet volledig bewezen. | Geen echte klantmail mag worden gebruikt als de gate niet afzonderlijk is vrijgegeven. | Geen gate-opening in deze fase; providerstatus en rotatie afzonderlijk verifiëren. |
| Moneybird | De Moneybird-route verwacht `MONEYBIRD_ADMINISTRATION_ID`, `MONEYBIRD_DIGITAL_PRODUCT_ID`, `MONEYBIRD_API_TOKEN` en `MONEYBIRD_WEBHOOK_SECRET`; de pilot is alleen actief bij `MONEYBIRD_PILOT_ENABLED=true`. | Live providerkoppeling, rechten, webhookregistratie en productie-status zijn niet in deze fase getest. | Betalingen/webhooks kunnen verkeerde omgeving of data raken. | Alleen synthetische provider-mocks in een bewezen geïsoleerde database; geen live provideractie. |
| Releasegates | Broncode houdt `email`, `ai`, `public_data`, `partner_intake`, `document_storage`, `customer_activation` en `historical_import` permanent gesloten. De beperkte-releasevarianten vereisen niet-productie, loopbackdatabase, geldige scope en tijd-/gebruikslimiet. | Geen actieve beperkte release in de gecontroleerde runtime is aangetoond; de actuele `COMFORTABEL_LIMITED_RELEASE`-variabele was niet aanwezig. | Configuratiefout mag geen gate openen, maar testclaims kunnen alsnog onterecht worden geïnterpreteerd. | Gates gesloten houden; beperkte release pas na isolatiebewijs en afzonderlijk besluit. |
| Backups / restore | Er is geen projectbewijs gevonden dat providerbackupretentie, restoreprocedure, hard delete of post-restore reconciliation vastlegt. | Retentie, regio, RPO/RTO, herstelrechten, immutability, restore-test en opnieuw toepassen van verwijderingen zijn onbekend. | Verwijderde persoonsgegevens kunnen na restore terugkeren; herstelbaarheid is niet bewezen. | Officiële providerattestaties en een gecontroleerde restore/reconciliation-procedure verkrijgen en testen buiten productie. |
| Rollback | Live build-identiteit en checkpoint zijn bekend; een inhoudelijke rollback is niet uitgevoerd. | Deploymenthistorie, providerrollback, database-schema-rollback en datarollback zijn niet volledig bewezen. | Code terugzetten zonder databasecompatibiliteit kan schade veroorzaken. | Voor iedere release een immutable artifact, schema-compatibiliteit en getest rollback/runbook vastleggen. |

## 2. Credential- en rotatiebesluit

De historische `.project-config.json`-blootstelling is een **P0-security issue**, ook zonder bewijs dat iedere waarde nu nog geldig is. Er worden daarom geen waarden in dit rapport genoemd en er is geen poging gedaan om credentials te testen, te tonen of te roteren.

Veilige volgorde voor een latere, afzonderlijk geautoriseerde rotatie:

1. Maak per provider een nieuwe secret aan via de provider of beheerde secretstore.
2. Plaats de nieuwe secret in de juiste runtimeomgeving en voer een niet-mutatieve healthcheck uit.
3. Controleer sessies, databaseverbinding, Forge, Resend en Moneybird afzonderlijk; geen echte mail of betaling.
4. Trek de oude secret direct in zodra de nieuwe route aantoonbaar actief is.
5. Beoordeel GitHub-historie en voer historische secret-revocation/opschoning uit volgens de GitHub-procedure.
6. Leg uitsluitend metadata, secretnaam, rotatiedatum en status vast; nooit de waarde.

Deze rotatie is **niet uitgevoerd** omdat de opdracht alleen inspectie toestond.

## 3. Fasebesluit

| Fase | Status | Reden |
|---|---|---|
| Fase A — productie-identiteit en inventarisatie | **COMPLEET** | Live commit, domeinen, bronstatus, database-identiteit, credentialrisico’s en gates zijn read-only vastgesteld. |
| Fase B — geïsoleerde synthetische reproductie en patch | **GEBLOKKEERD** | Geen actuele, aantoonbaar gescheiden testdatabase. De preview gebruikt dezelfde projectdatabase-identiteit en die verbinding is schrijfbaar. |
| Fase C — release/commit/publicatie | **NIET GESTART** | Geen codewijzigingen, branch, commit, merge, publicatie, productie-DB-write of gate-opening toegestaan of uitgevoerd. |

## 4. Ongewijzigd-bewijs

- Live `comfortabel.manus.space` bleef op commit `b8f6b8cfd51a190e5e5d7bfb26c6793250a16caa`.
- Het tweede Manus-domein bleef dezelfde build leveren.
- Branch bleef `main`; lokale HEAD bleef dezelfde commit; werkboom bleef clean bij aanvang van deze rapportage.
- Geen databasewrites, e-mails, betalingen, provideracties, credentialrotaties, DNS-acties, publicatie of rollback uitgevoerd.

## 5. Eerstvolgende veilige actie

**Stop hier.** Fase B mag pas starten na afzonderlijke bevestiging van deze technische voorwaarden:

- disposable geïsoleerde testdatabase op loopback of aantoonbaar aparte provider-database;
- alleen synthetische migraties en identiteiten;
- negatieve database-guard die de projectdatabase hard weigert;
- onafhankelijke verbindingstest die productie- en testidentiteit onderscheidt;
- vastgelegde backup/restore- en providerbeperkingen voor de testscope;
- daarna pas synthetische reproductie van `Aanmelden is niet gelukt` en de gesloten e-mailgate.

**Eindstatus: FASE A READ-ONLY COMPLEET — FASE B NO-GO TOT PRODUCTIE-ISOLATIE AANTOONBAAR IS.**
