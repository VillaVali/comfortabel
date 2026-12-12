# VV-2026-007 — Existing Functionality Audit

**Datum:** 19 oktober 2026  
**Auditbaseline:** `0d1b084254c51f33607453db4544bc0c8d6ab642` op `feature/intelligent-invoercentrum-sprint-a`  
**Methode:** uitsluitend read-only broncode-, route-, test- en Git-historie-inspectie.  
**Niet gedaan:** geen testuitvoering, databaseactie, deployment, klantimport, providercall, GitHub-actie of applicatiecodewijziging.

## Kernconclusie

Er bestaat al substantieel herbruikbare **synthetische intake-, review-, queue-, audit- en adres/claim-infrastructuur**. Die infrastructuur is bewust afgescheiden van actieve klanten, woningen, accounts, e-mail, documentopslag en providers. Voor de beoogde vijf Villa Vali-klanten is daarom alleen een interne synthetische dry-run mogelijk; een echte klantimport of activatie is **niet vrijgegeven**.

Onder de strikte auditdefinitie krijgt geen complete functie de status **WERKT** voor echte Villa Vali-klantgegevens. Historische testresultaten bewijzen wel delen van de ongewijzigde synthetische keten, maar vormen geen productievrijgave.

## Inventaris per gevraagde functie

| Functie | Status | Bestaande implementatie en bewijs | Reële-klantgrens / afhankelijkheid |
|---|---|---|---|
| Klantenimport via CSV | **GEDEELTELIJK** | Synthetische CSV-adapter → partner-envelope → concept/review; `server/invoercentrumPartner.ts`; P06 in `server/invoercentrumPartner.integration.test.ts`. | Geen `customers`/actieve woningen; alleen synthetic-only batch en ongepubliceerde conceptlaag. |
| Klantenimport via Excel/XLSX | **ONTBREEKT** | Geen XLS/XLSX-parser, dependency, uploadroute, kolommapping of parser-test aangetroffen. | Nieuwe parserbasis nodig als de bron uitsluitend Excel is. |
| Import via algemene API | **GEBLOKKEERD** | `POST /api/partner/v1/submissions`, receipt-route, JSON/CSV-contract, idempotentie, queue en review in `server/invoercentrumPartnerApi.ts` / `server/invoercentrumPartner.ts`; P01–P14 historisch groen. | `partner_intake` stopt vóór parsing/authenticatie met `503`; geen live partnercredential of klantvrijgave. |
| Moneybird-koppeling/import | **GEBLOKKEERD** | Alleen `moneybird_simulated` fixtures en admin-only preview in `server/invoercentrum.ts` / `shared/invoercentrum.ts`. | Geen Moneybird SDK/API-adapter, OAuth/tokenflow of live providerbewijs. |
| Bestaande klant handmatig toevoegen | **GEDEELTELIJK** | `users.create` (admin-only) maakt een user; bestaande customer-router heeft list/get/update/delete; UI `client/src/pages/admin/Users.tsx`. | Geen bewezen complete `customer → user → property/member`-flow; `customers.create` niet aangetroffen. |
| Opdrachten/onderhoudshistorie overnemen | **GEDEELTELIJK** | Lokale modellen, lifecycle en weergave voor inspecties, onderhoud, planning en serviceverzoeken; o.a. `server/routers.ts`, `shared/maintenanceLifecycle.ts`. | Geen import-, mapping- of backfillpad voor externe bestaande historie. |
| Klantrecord koppelen aan vastgoedobject | **GEDEELTELIJK** | Actueel `propertyMembers`-model plus legacy `customers.userId` / `properties.customerId`; `passport.createOrClaim`, `users.linkCustomer`. | De actuele create/claim-flow schrijft geen customer-record-koppeling; dual-model is niet end-to-end bewezen. |
| Adresherkenning/-validatie | **GEBLOKKEERD** | PDOK-normalisatie en onboarding-UI in `server/publicData.ts`, `shared/addressValidation.ts`, `client/src/pages/client/Onboarding.tsx`; unit-tests aanwezig. | `public_data` is fail-closed; handmatige invoer is geen BAG-validatie. |
| Dubbele klanten/woningen voorkomen | **GEDEELTELIJK** | `normalizedAddressKey`, conflict/claim-uitkomst en update-collisionchecks via `passport.createOrClaim` / `properties.create`; relevante test- en scenariobestanden aanwezig. | Adresdeduplicatie bestaat; canonieke klantidentiteit met unieke constraint en regressietest ontbreekt. |
| WoningPaspoort uit bestaande gegevens | **GEDEELTELIJK** | Persistente adres-create/claim- en staffvalidatiecode (`passport.createOrClaim`, `validateProperty`) plus intern synthetisch Profiel B. | Geaccepteerde demo is in-memory; klantactivatie, BAG/PDOK en actieve dossierimport zijn niet vrijgegeven. |
| Gebruikers uitnodigen | **GEBLOKKEERD** | Uitnodigingen, registratie met invite-token, Resend-templates en resetflow in `server/auth.ts`, `server/email.ts`, `server/routers.ts`. | `customer_activation` en `email` staan dicht; de providercheck is opt-in en geen actuele vrijgave. |
| Bestaand woningdossier toewijzen | **AANWEZIG** | Claim → pending membership → adminbevestiging/intrekking via `passport.createOrClaim`, `listClaims`, `confirmClaim`, `revokeClaim`; UI `client/src/pages/admin/Validation.tsx`. | Geen aangetroffen router+DB end-to-end bewijs voor echte dossiers; pending geeft terecht geen gevoelige toegang. |
| Beheerderstoegang/importrechten | **GEDEELTELIJK** | Admin-/manager-/klantgrenzen, Invoercentrumroute en gerichte toegangschecks in `server/invoercentrumAccess.test.ts` en `server/invoercentrumRoute.test.ts`. | Alleen synthetische batches; manager is beperkt tot lezen; productieimport blijft dicht. |
| Importvalidatie/foutmeldingen | **GEDEELTELIJK** | Contractvalidatie, review_required, exception bucket, retry/backoff, leases en dead letter queue in `server/invoercentrum*.ts`; Sprint 5/6 testmatrices. | Alleen servergegenereerde synthetische records, geen echte bron- of klantimport. |
| Auditregistratie import/mutaties | **GEDEELTELIJK** | Transactionele auditpatronen voor synthetische Invoercentrumketen, bronversies, review en reset. | Generieke auditlaag is niet overal fail-closed; retentie/export/append-only-bewijs ontbreekt. |
| Verborgen/geblokkeerde functionaliteit | **GEBLOKKEERD** | Adminroute `/admin/invoercentrum` is bereikbaar voor de juiste rol; meerdere routes bestaan in code. | `email`, `ai`, `public_data`, `partner_intake`, `document_storage` en `customer_activation` staan centraal gesloten. |

## Wat aantoonbaar werkt — en wat dat niet betekent

**Aantoonbaar getest als synthetische deelketen:** partner-CSV-contracten, idempotentie, review/exception-afhandeling, queue/retry/dead-letter, synthetische Moneybird-preview, rolgrenzen, adresnormalisatie, claim/pending membership en de DB-vrije Profiel-B-demo. Historische testmatrices en gerichte tests documenteren deze delen.

**Niet bewezen of vrijgegeven:** CSV/Excel/API/Moneybird-import van echte klantgegevens, live PDOK, actieve klant-/woningmutaties, uitnodigingen/e-mail, documentverwerking, AI/MATI, partneroverdracht, externe onderhoudshistorie en productiepublicatie.

Een **bestaande importfunctie**, een **synthetisch werkende importfunctie** en een **voor echte persoonsgegevens vrijgegeven importfunctie** zijn dus nadrukkelijk drie verschillende dingen.

## Direct herbruikbaar zonder dubbel werk

1. **Synthetische CSV-contractbasis:** CSV → partner-envelope → validatie → idempotentie → ongepubliceerd concept → menselijke review.
2. **Veilige verwerkingspatronen:** testBatchKey, synthetische tenant/credential, bronversie, SHA-256/lineage, exception bucket, retry/backoff, dead letter en reset met auditbehoud.
3. **Adresgebonden paspoortpatroon:** `normalizedAddressKey`, bestaand adres → pending claim, nul gevoelige toegang vóór expliciete adminbevestiging.
4. **Bestaande dossiercomponenten:** inspecties, onderhoudspunten, planning en serviceverzoeken voor reeds lokaal vastgelegde, synthetische inhoud.

Gebruik deze onderdelen als bouwstenen. Maak geen tweede importservice, klantdatabase, paspoortmodel of claimmechanisme.

## Minimaal synthetisch importprofiel voor vijf dry-runs

| Veldgroep | Minimale inhoud | Harde grens |
|---|---|---|
| Batch | Toegestane synthetische `testBatchKey`; `fixture/synthetic-only` marker | Geen productiebatch |
| Bronidentiteit | Synthetische tenant/partner, kanaal (`csv`, `json` of interne REST-fixture) en alleen synthetische credential | Geen echte partneraccount/API-key |
| Traceerbaarheid | `sourceRecordId`, `sourceVersion`, payload-/lineage-hash en idempotency-key | Geen persoonsgegevens in sleutel/metadata |
| Inhoud | Contractconform fictief aanbod met alleen teststatussen, eventueel `MISSING_WORK_ADDRESS` of `review_required` | Geen klant-, e-mail-, document-, woning- of providerdata |
| Uitkomst | Ongepubliceerd concept met reviewstatus/audit | Geen customer/property-link, account, uitnodiging, mail of publicatie |

## Wat minimaal ontbreekt vóór veilige onboarding van vijf echte klanten

1. Een **bronkeuze en adapter**: bestaande CSV-basis kan alleen na aparte vrijgave worden verbreed; Excel ontbreekt; een live Moneybird-adapter ontbreekt volledig.
2. Eén **canonieke bestaande-klantketen**: customer-identiteit → user → property/propertyMembers, met een modelbesluit voor het legacy- en actuele membershipmodel.
3. **Klantdeduplicatie** met een race-safe unieke identiteitsregel, idempotente create/claim-procedure en regressietests tegen een echte databaseomgeving.
4. Een optionele, maar voor overname noodzakelijke **mapping voor onderhoudshistorie**; huidige inspectie-/onderhoudsmodellen zijn geen importfunctie.
5. Afzonderlijke releasebesluiten voor klantactivatie, e-mail, publieke data, documentopslag, AI en partnerintake, ná de bestaande security-, provider-, DPIA- en juridische gates.
6. End-to-end acceptatie met strikt geautoriseerde gegevens, objectautorisatie, audit/retentie en rollbackbewijs. Deze audit heeft dat bewust niet uitgevoerd.

## Gericht uitvoeringsbesluit gevraagd

**Voorgesteld eerste, beperkte werkpakket: synthetische Excel/XLSX-importbasis naar de bestaande conceptlaag.**

Scope uitsluitend: admin-only bestandselectie, parser, expliciete kolommapping, contractvalidatie, foutmelding per rij, idempotentie/audit en tests met synthetische XLS/XLSX-bestanden. Uitkomst blijft ongepubliceerd concept/review.

Expliciet buiten scope: echte klantgegevens, Moneybird, klant-/woningkoppeling, accountactivatie, e-mail, documenten opslaan, partnercalls, gate-opening, deployment en GitHub-push.

**Alternatief:** als de beschikbare bedrijfsadministratie eerst als CSV kan worden geëxporteerd, is er géén Excel-parser nodig; dan kan na alle latere vrijgaven de bestaande CSV-contractbasis worden hergebruikt. Een live Moneybird-koppeling is op dit moment geen kleine configuratiestap maar ontbrekende integratieontwikkeling.
