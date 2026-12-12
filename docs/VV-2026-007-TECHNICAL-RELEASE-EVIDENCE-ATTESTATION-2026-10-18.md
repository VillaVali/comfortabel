# VV-2026-007 — Technical Release Evidence Attestation

**Datum/tijd:** 18 oktober 2026, 13:28 CEST  
**Scope:** actuele MijnComfortabel-ontwikkelomgeving en beoogde eerste releasescope.  
**Niet uitgevoerd:** productiepublicatie, rechtenwijziging, openen van klantdossiers/incidentpayloads/logregels, live provideroproepen met klantdata, echte e-mail, Moneybird-import of klantuitnodiging.

## Attestatiestatus

| Status | Betekenis |
|---|---|
| **VERIFIED** | Rechtstreeks vastgesteld uit de actuele runtime, buildartefacten, testuitvoer of lokale projectmetadata. |
| **CODE-ONLY** | Vastgesteld in de actuele broncode of declaratieve configuratie; geen externe provider- of productieattestatie. |
| **PROVIDER ATTESTED** | Door een bevoegde provider schriftelijk bevestigd. |
| **UNKNOWN** | Niet aantoonbaar via de toegestane inspectie; vereist officiële provider-/hostingbevestiging. |
| **NOT AVAILABLE** | Technisch niet aanwezig in de actuele build. |

## Attestatie-oordeel

**Geen positieve first-release technical release attestation.** De ontwikkelomgeving is aantoonbaar bouwbaar en bevat bruikbare toegangs-, concept- en registratiegates. De eerste release is echter technisch **niet vrijgavegereed** door ten minste vier blockers: een JWT-secretfallback in actuele code, generieke auditlogging die fail-open is, ontbrekende privacycontact-/privacyverzoekregistratie en niet-aantoonbare byteverwijdering/back-upretentie. Daarnaast is `users.create` voor een manager bereikbaar en kan die procedure een `admin`-rol meegeven; dit omzeilt de publieke registratiegate voor geautoriseerde beheerders en is een privilege-escalatierisico.

## 1. Identiteit van de beoordeelde build

| Onderdeel | Status | Waarde / bewijs |
|---|---|---|
| Manus Project-ID | **VERIFIED** | `WJw4ZeLs7ebcnBD8dgSpF6` |
| WebDev Project-ID | **VERIFIED** | `a8mtKNzoQHQb2xC9nTShme` |
| Werkmap | **VERIFIED** | `/home/ubuntu/copy-of-mijncomfortabel-—-grip-op-je-woning.-rust-in-je-hoofd.` |
| Git-branch | **VERIFIED** | `feature/intelligent-invoercentrum-sprint-a` |
| Commit | **VERIFIED** | `5b769ab994ae0b5df6f52d5cee329743ad0f989b` (`5b769ab`) |
| Git remote | **VERIFIED** | Beheerde WebDev-S3 remote; geen actuele GitHub-remote in deze checkout aangetroffen. |
| Applicatieversie | **VERIFIED** | `package.json`: `1.0.0` |
| Juridische configuratie | **VERIFIED** | `legal-brand-config-2026-10-18-v1`; release `pending_approval`; privacy/voorwaarden `not_published`; registratie dicht. |
| Browserbundle | **VERIFIED** | `index-DE3PHPjT.js`, SHA-256 `fda06437faf377e71bc9645d5a73a292901e00eea4882718e40dda75bd57d815` |
| CSS-bundle | **VERIFIED** | `index-DfMpTT9p.css`, SHA-256 `1e0dfd3d817f05e25a268a89dfecedd024cafe6a92320009316848827ec4cfd9` |
| Serverbundle | **VERIFIED** | `dist/index.js`, SHA-256 `f273a34f3cf4fdb4d9f280c42d394cfe4914179c14ac6a8dba89958fa0246f04` |
| Actieve ontwikkelpreview | **VERIFIED** | Manus WebDev, devserver draaiend op poort 3000; de preview is geen productieattestatie. |

## 2. Feitelijk actieve routes, gegevensstromen en serverblokkades

De Express-server registreert `/api/partner`, `/api/founding-100`, `/api/public-data`, `/api/auth`, `/api/reports`, `/api/upload`, `/api/invoercentrum`, `/api/chat` en `/api/trpc`. Deze registratie is **CODE-ONLY** voor productie-exposure: de ontwikkelserver draait aantoonbaar, maar er is geen productiepublicatie in deze scope bevestigd.

| Onderdeel | Status | Feitelijke grens |
|---|---|---|
| Wachtwoord-login en bestaande sessies | **CODE-ONLY** | `/api/auth/login` valideert wachtwoord, actieve status en maakt een HTTP-only sessiecookie met 7 dagen expiry. |
| Nieuwe publieke registratie | **VERIFIED** | Synthetische `POST /api/auth/register` gaf HTTP `503` met `LEGAL_PUBLICATION_REQUIRED`; de juridische gate staat vóór databasegebruik. |
| Beheerdersaanmaak van gebruikers | **CODE-ONLY — BLOCKER** | `users.create` is `managerProcedure` en accepteert rol `admin`; dit is geen publieke route, maar omzeilt wel de registratiegate voor managers. |
| Privacycontact/verzoek | **NOT AVAILABLE — BLOCKER** | Synthetische POSTs naar `/api/privacy/contact`, `/api/privacy/request` en `/api/privacy/requests` gaven alle HTTP `404`. Geen intake, case-ID, SLA, bewijs of workflow aanwezig. |
| S7A onboardingvrijgave | **CODE-ONLY** | De staginglaag bevat alleen fictieve dossiers en gesimuleerde readiness; geen publicatie-, klantactivatie-, e-mail- of uitnodigingsroute. |
| Partnerinvoer | **CODE-ONLY** | `/api/partner/v1/submissions` vereist credential, scope, tenant/batchgrenzen, idempotency en quota; de huidige contracten zijn synthetisch/testgebonden. |
| Video-transcriptie | **VERIFIED als niet-beschikbaar** | Expliciete status `transcription_unavailable`; geen Nederlandse spraakverwerking geattesteerd. |
| Toekomstige Comfortabel B.V.-overgang | **VERIFIED als geblokkeerd** | Centrale configuratie retourneert altijd `false`; er is geen activeringsroute. |

## 3. Hosting, opslag, e-mail, AI en externe gegevensstromen

| Component / providerrol | Status | Aantoonbare technische waarneming |
|---|---|---|
| Hosting/runtime | **VERIFIED** | Manus WebDev beheert het actieve ontwikkelproject en de devserver. Formele productiehosting- en regioattestatie ontbreekt. |
| Relationele database | **CODE-ONLY** | De app gebruikt `mysql2`/Drizzle met een geïnjecteerde `DATABASE_URL`. De concrete dienstverlener, regio, back-up en encryptieconfiguratie zijn niet uitgelezen. |
| Bestandsopslag | **CODE-ONLY** | Uploads gebruiken `BUILT_IN_FORGE_API_URL` + `BUILT_IN_FORGE_API_KEY` richting `/v1/storage/upload`. Sprint 2/3 uses een private-objectcontract; de generieke documentupload bewaart ook `fileUrl` in de database. |
| E-mail | **CODE-ONLY** | De Resend SDK en een aanwezige `RESEND_API_KEY`/`RESEND_FROM` worden gebruikt. In deze attestatie is geen echte e-mail verzonden. |
| AI | **CODE-ONLY** | MATI kan via de Forge-chatadapter `gemini-3-flash-preview` (vision) en `claude-3-5-sonnet-20241022` aanroepen. Geen live AI-call of klantcontext is in deze attestatie uitgevoerd. |
| Publieke adresbron | **CODE-ONLY** | `/api/public-data/address` kan een postcode/huisnummer-query sturen naar PDOK Locatieserver v3.1, met lokale rate limit van 20 per 15 minuten. |
| Kaartproxy | **CODE-ONLY** | De frontend bevat een Forge Maps-proxyverwijzing. Effectieve kaartprovider en verwerking zijn niet in deze scope aangeroepen of geattesteerd. |

**Regio, subprocessors, DPA-status, doorgiften en providerretentie:** voor Manus/WebDev/Forge, de feitelijke databaseprovider, Resend, de achterliggende AI-modelprovider(s), PDOK en de kaartproxy zijn deze gegevens **UNKNOWN**. De broncode en omgevingsmetadata bevatten geen formele DPA, regio-, subprocessor-, transfer- of retentieattestatie.

## 4. Verwijdering, retentie en back-ups

| Onderwerp | Status | Feitelijke conclusie |
|---|---|---|
| Accountstop/deactivatie | **VERIFIED (synthetisch)** | Gerichte test: `setActive(false)` revoket actieve woninglidmaatschappen; toegang wordt geweigerd en het adresgebonden paspoort blijft bestaan. |
| Account-“verwijdering” | **CODE-ONLY, beperkt** | `users.delete` anonimiseert naam/e-mail, verwijdert wachtwoordhash, deactiveert en revoket lidmaatschappen. Het verwijdert niet aantoonbaar alle gerelateerde persoonsgegevens, chatgeschiedenis, profiel-, consent- of e-mailloggegevens. |
| Documentverwijdering in database | **CODE-ONLY, beperkt** | `documents.delete` verwijdert alleen de database-rij; in die procedure is geen zichtbare auditwrite aanwezig. |
| Byteverwijdering uit objectopslag | **NOT ATTESTED — BLOCKER** | Geen storage-delete API-call of object-deletion helper aangetroffen. Daarom is geen verwijdering van documentbytes, versies of replicas aantoonbaar. |
| Applicatie-auditlogs | **CODE-ONLY** | Auditlog heeft geen TTL/expiry/retentiejob. Verwijdering of bewaartermijn is niet aangetoond. |
| Partner-synthetische retentie | **CODE-ONLY, beperkt** | Testpartnercontracten kennen een `retentionUntil` (max. 30 dagen), maar er is geen generieke purgejob voor productiegegevens aangetroffen. |
| Back-ups, restores en replica’s | **UNKNOWN — BLOCKER** | Geen beleid, configuratie of providerattestatie beschikbaar in de toegestane omgeving. |

## 5. Toegang, objectautorisatie, tenantgrenzen en logging

| Controle | Status | Waarneming |
|---|---|---|
| Sessies | **CODE-ONLY — BLOCKER** | `mc_session` is HTTP-only en tokenverificatie controleert actieve userstatus. `context.ts` en `upload.ts` hebben echter nog de fallback `mijncomfortabel-secret-key-2025` wanneer `JWT_SECRET` ontbreekt. De oudere JWT-fallback is dus **niet opgelost**. |
| Rolgrenzen | **CODE-ONLY** | tRPC gebruikt `protectedProcedure`, `adminProcedure`, `managerProcedure` en `staffProcedure`; gerichte tests voor deactivatie/paspoortrechten waren groen. |
| Woning-/documentautorisatie | **CODE-ONLY** | Documentlijst gebruikt `assertPropertyAccess`; client-upload checkt actieve property membership of legacy klantkoppeling. Een directe generieke document-downloadproxy met per-objecthercontrole is niet aangetroffen. De clientupload controleert een allowlist op aangeleverde MIME; de generieke adminupload heeft in het beoordeelde pad geen equivalente MIME-allowlist of zichtbare malware/contentscan. |
| Invoercentrum tenantgrenzen | **CODE-ONLY** | Sprint 6 gebruikt tenant-, batch-, credential- en composiete databasegrenzen voor uitsluitend synthetische partnerinvoer. Dit bewijst geen generieke multi-tenantisolatie voor de rest van de applicatie. |
| Onafhankelijke read-only/no-export reviewer | **NOT AVAILABLE** | Geen bestaande globale auditorrol, read-only auditreader of no-export-control. |
| Generieke auditfailures | **CODE-ONLY — BLOCKER** | `server/lib/audit.ts` vangt auditfouten af en logt alleen een warning; de onderliggende businessmutatie gaat door. De oudere niet-fail-closed auditlogging is dus **niet volledig opgelost**. Sprint 4–7A hebben deels afzonderlijke fail-closed auditpatronen, maar dit dekt niet alle generieke mutaties. In de standaard documentverwijderprocedure ontbreekt bovendien een zichtbare auditwrite. |
| Auditretentie / exportbeperking | **UNKNOWN / NOT AVAILABLE** | Geen TTL; geen auditlog-reader/exportcontrol gevonden. |

## 6. Synthetische privacy- en stoproutecontrole

De gevraagde volledige privacy-end-to-endketen is **niet uitvoerbaar** omdat privacycontact en privacyverzoekregistratie niet zijn geïmplementeerd. De volgende testbewijzen bestaan wel:

| Test | Uitkomst | Status |
|---|---|---|
| Privacycontact / verzoekregistratie | Drie beoogde privacy-POST-routes geven `404`. | **NOT AVAILABLE** |
| Publieke registratie-stop | Synthetische registratie retourneert `503 LEGAL_PUBLICATION_REQUIRED`; geen account aangemaakt. | **VERIFIED** |
| Deactivatie | 21 bestaande synthetische integratietests plus scenario 10 tonen revoked membership, geweigerde toegang en behouden paspoort. | **VERIFIED in fake DB** |
| Anonimisering | Scenario 11 toont anonimisering en inactieve login, maar geen volledig erasurebewijs buiten die tabellen. | **CODE-ONLY, beperkt** |
| Object-/rol-/juridische grens | 73 gerichte tests groen: integration (21), passport (48), legalConfig (4). | **VERIFIED in testomgeving** |

## 7. Volledige testreferenties

De meest recente volledige verificatie vóór deze read-only attestatie rapporteerde **282 geslaagde Vitest-tests** en **1 overgeslagen opt-in Resend-providercheck**, plus geslaagde TypeScript-check en productiebuild. Relevante technische bewijsstukken zijn:

- `docs/VV-2026-006-PLATFORMBEHEER-VERIFICATIE-2026-10-17.md`
- `docs/CHANGELOG-2026-10-18-RECHTSPERSOON-MERKCONFIGURATIE.md`
- `docs/LEGAL-CORRECTIE-TESTMATRIX-2026-10-18.md`
- `docs/SPRINT-7A-TESTMATRIX-2026-10-17.md`
- `server/integration.test.ts` (deactivering en anonimisering)
- `server/passport.test.ts` (paspoort-/toegangsregels)
- `server/legalConfig.test.ts` (juridische registratiegate en entiteitovergang)

## 8. Metadata die alleen officiële Manus-/hosting-/providerondersteuning moet bevestigen

1. Manus workspace-/tenant-ID, formele owner/admin/collaboratorrollen en toegang tot platformaudit-/sessielogs.
2. Manus/WebDev/Forge: contractpartij, DPA, actuele subprocessors, verwerkingsregio’s, internationale doorgiften, encryptie, back-up-/restorebeleid, objectopslagretentie en incidentrespons.
3. Feitelijke databaseprovider: dienst, regio, encryptie, backups, restoretest, retentie en subprocessor/DPA-status.
4. Resend: DPA, verwerkingsregio, subprocessor- en retentiebeleid voor verzonden e-mailmetadata en inhoud.
5. Achterliggende AI-modelprovider(s): welke provider(s) Forge feitelijk routeert, regio, prompt-/image-/file-retentie, trainingbeleid, doorgiften en DPA.
6. PDOK en kaartproxy: logging, doorgiften, relevante verwerkingsovereenkomst en retentie voor toekomstige productiequery’s.
7. Of er een officiële open supportcase bestaat. De projecttaken tonen geen supportcase en de huidige supportconnector is niet ingeschakeld; dit is **geen** bewijs dat geen case bestaat.

**Bevoegde route voor 1, 2 en 7:** officiële Manus Support via <https://help.manus.im>. Provideronderdelen 3–6 moeten door de desbetreffende contract-/providerowner worden bevestigd.

## Conclusie voor CISO/CLO

De ontwikkelbuild is traceerbaar en de openbare registratie, toekomstige B.V.-overgang en synthetische onboardingpublicatie zijn aantoonbaar geblokkeerd. Dit is onvoldoende voor een positieve technische releaseattestatie. Vrijgave moet geblokkeerd blijven totdat minimaal de JWT-fallback is verwijderd en getest, generieke kritieke auditmutaties fail-closed of aantoonbaar compenserend zijn ingericht, documentverwijdering en uploadcontentcontrole volledig zijn geaudit/afgedwongen, privacycontact/verzoek/erasureworkflow is geïmplementeerd en getest, object-byteverwijdering en back-upretentie aantoonbaar zijn, de manager→admin-escalatie is hersteld, en de in hoofdstuk 8 genoemde providerattestaties zijn ontvangen.
