# Nulmeting → PDF en MijnComfortabel — uitvoeringsbewijs

**3 november 2026 — TECHNISCHE SYNTHETISCHE DEMO PASS / LOMANSTRAAT PILOT BLOCKED.** Dit is geen volledige productieoplevering of AVG-/providerattestatie. Geen echte klantuitnodiging, externe AI, e-mail, klantimport, projectdatabase-migratie, GitHub-push of deployment uitgevoerd.

## Exacte bron en actieve demo

Manus-project `WJw4ZeLs7ebcnBD8dgSpF6`; bestaande WebDev-app `a8mtKNzoQHQb2xC9nTShme`. Branch `feature/intelligent-invoercentrum-sprint-a`. **Codecommit:** `1bceefebcb23b4314e3d6259ecc336b8fc625a8f`, lokaal; niet naar GitHub gesynchroniseerd. Baseline `ec7de29e17cf29f602ab12217ae44dbf196c620b`.

Actieve afzonderlijke testserver: poort **3100**, mode `test`, lokale bestaande MySQL `comfortabel_import_test` op `127.0.0.1:3307`. Black-box `/api/build-info`: commit hierboven, `worktreeClean=true`, gebouwd `2026-11-03T21:51:11.099Z`, gestart `2026-11-03T21:51:43.883Z`. **Serverbundel SHA-256:** `2b9caaaf8a72927cfd2792ae73ff09e9493cd3be243edeb4ed6bd0f4cdfe7985`.

De gewone preview op 3000 meldt `inspectionWorkflow.available=false`; de aparte demo meldt `true`. Geen bestaande capabilitygate gewijzigd: `email`, `ai`, `public_data`, `partner_intake`, `document_storage`, `customer_activation`, `historical_import` blijven gesloten. De testlauncher heeft geen bruikbare externe providercredentials. Fictieve accounts zijn testfixtures, **geen bewijs van werkelijk uitgevoerde uitnodigingsactivatie**.

## Wat werkelijk werkt

| Onderdeel | Uitgevoerd bewijs |
|---|---|
| Eén bron, twee weergaven | Import in bestaande `properties → inspections → inspectionItems → maintenanceIssues` met inspectiegebonden details; hetzelfde gehashte snapshot voedt portaal en echte doorzoekbare PDF. Geen tweede paspoort. |
| Codes en idempotentie | Exact 19 fictieve hoofdbevindingen V1–V7/G1–G5/A1–A7; aparte deelacties ondersteund. Identieke replay/concurrente retry maakt geen duplicaten; gewijzigde inhoud op dezelfde ID en afwijkende toevoeging worden geweigerd. |
| Kritieke audit/rollback | Opzettelijke auditfout in echte lokale MySQL-transactie rolt de volledige import terug. Geen gebruiker, klant, factuur of uitnodiging uit de import. |
| Review en revisies | Concept is niet zichtbaar voor eigenaar. Alle bevindingen vereisen staff-review, daarna admin-revisievastlegging. G1 verandert in v2; JSON/PDF v1 blijven vaste momentopnamen. Review is in de proef met fictieve rollen gesimuleerd, geen Patrick-/Manon-vrijgave. |
| Private media | Alleen synthetische JPEG/MP4-testbytes; SHA-256/typecontrole, originelen niet overschrijven, lokale bestanden buiten publieke webroot. Account-/objectcontrole vóór directe download en video-range; `private, no-store`. Geen oude `/manus-storage`-key als dossierbewijs. |
| Login en QR | PDF heeft interne code-index, echte QR en beschermde V1-link. Desktop en mobiel: login keert terug naar dezelfde V1; 19 codes zichtbaar, revisiekeuze werkt, werkelijke testfoto/video laden. Twee eigenaars: B krijgt geen A-dossier, PDF, foto of videobytes. |
| Monitoring/veiligheid | 12 kwartaalvoorstellen inclusief baseline, 11 vervolgrondes voor drie jaar. Vergelijkingsresultaat met bewijsreferentie blijft in historie. V1/V2 blijven open zonder gecontroleerd schriftelijk deskundig vrijgavedocument. |
| Uitnodiging | Concepttekst en eigen-dossierpad genereerbaar; `sent=false`, `tokenGenerated=false`; uitnodigingstabel verandert niet. Werkelijke activatie is nog apart geblokkeerd. |

**Testuitvoer:** 46 nieuwe gerichte Vitest-tests PASS (14 contract/runtime, 29 PDF, 3 sessie/onboarding); volledige suite **398 PASS, 12 opt-in overgeslagen** in 47 geslaagde/3 overgeslagen bestanden. Daarnaast **15 echte lokale MySQL/HTTP-checks PASS** en desktop/mobiel/admin-browsercases PASS, geen pageerrors of horizontale overflow. Typecheck, build en diffcheck PASS. Tests zijn uitgevoerd op de bronboom die vervolgens in genoemde commit is vastgezet; de build is na commit opnieuw gemaakt met dezelfde bundelhash. Geen oude testuitslag als nieuwe uitvoering gebruikt.

**Concrete reparaties:** de eerste nieuwe migratie liep tegen MySQL’s 64-teken-FK-limiet; twee FK’s kregen expliciete korte namen. Alleen zes lege lokale testtabellen zijn niet-destructief afgemaakt en geverifieerd. De browsertest vond een onterechte onboardingredirect: bestaande `users.onboardingCompletedAt` ontbrak in de veilige sessieprojectie. Dit is gericht hersteld en met drie negatieve/positieve regressies getest. Geen accountstatus handmatig gecorrigeerd.

**Actieve basis normale projectdatabase:** uitsluitend geaggregeerd gecontroleerd na de tests: **11 users, 11 customers, 11 properties, 10 memberships**, dezelfde aantallen als vóór de opdracht. Er zijn geen echte dossiers geopend.

## Schema, API en artefacten

Additieve migratie `drizzle/migrations/0036_loud_the_fallen.sql`; SHA-256 `d4f0645b30892f1590a23c51d77506a99d8e34ecea6df591208d87eb1b08f9ea`. Nieuwe tabellen: `inspectionImportRuns`, `inspectionFindingDetails`, `inspectionEvidenceLinks`, `inspectionReportVersions`, `inspectionMonitoringRounds`, `inspectionMonitoringResults`. Geen migratie van de normale projectdatabase.

`tRPC inspectionWorkflow`: status, list, importPackage, draft, snapshot, review, updateStatus, publish, revisions, monitoring, invitationConcept. Geen ongegate productiepad: runtime eist expliciete synthetische modus, loopback-testdatabase en niet-productie. REST: geautoriseerde `/api/inspection-media/:id` en `/api/inspection-reports/:runId/:revision`. UI: `/admin/importeer-nulmeting` en `/mijn/woning/:propertyId/inspecties/:runId?bevinding=V1`.

Rapportvoorbeeld v1 SHA-256 `ccfce75ab77aebe96ec4de87c81716fd8c2a64fc079977913e83d8273bff7dad`; v2 `3b02aa1107b692d3131493bc81e35be5ed76e5a810ec4ca308474043950d2c47`. Rapporten zijn nadrukkelijk **synthetisch**, niet een technisch rapport over Lomanstraat. Screenshot-/browserresultaat en geschoonde testlogs staan in het downloadpakket. Testcredentials zijn apart gehouden en komen niet in rapport, QR of ZIP.

## Precies wat voor Lomanstraat nog ontbreekt

| Open punt | Vereiste actie / verantwoordelijke |
|---|---|
| Echt register en aanvullend advies ontbreken | Patrick levert de vijf genoemde exportbronnen, prioritair `Comfortabel_Lomanstraat_13-2_bevindingen.json` (of CSV plus inspectiemetadata) en het aanvullende advies. Gevonden concept-Doc is ook inclusief tabs leeg. Geen echte waarneming of beeldmatch wordt verzonnen. |
| Objecttoevoeging onbevestigd | Patrick/inspecteur bevestigt dat **13-2** hetzelfde object is als de map **13bv**. Geen BAG/PDOK-call uitgevoerd. Arjan is niet gekoppeld of geactiveerd. |
| Mediaverzameling wijkt af | Via gekozen Workspace-account read-only 33 JPG’s, 18 MP4-entries en één leeg Doc. Eén exact checksumduplicaat: **17 unieke video’s**, niet 13. Aanvullende analyse van tien video’s niet aangeleverd. Inspecteur bevestigt de werkelijk relevante bronnen/tijdcodes. |
| Echte media-/conceptrelease en private opslag | Patrick/releaseverantwoordelijke + Manon/privacyverantwoordelijke bepalen toepasselijke scope en omgeving. De oude publieke-keyredirect is geen objectautorisatie. Nieuwe lokale testopslag is **geen** bewezen productieopslag, retentie- of back-upvoorziening. |
| Technische folder-/media-afwerking | Appbrede Drive-folderconnector, bewaring/transcodes van echte grote video’s met voortgang/retry, specialist-rechten per object en nieuwe vervolgbevindingen toevoegen zijn nog niet operationeel. JSON-adminimport en CSV/Markdown-serviceadapter zijn wel bewezen. Dit zijn bouwpunten, niet op te lossen met alleen een handtekening. |
| Werkelijke uitnodiging | Bestaande aparte activatie-/e-mailbesluiten en uitvoerproef vereist. Alleen een concepttekst is nu nieuw gegenereerd. Geen claim dat een timeboxed token of echte activatie succesvol is geweest. |

**Eerstvolgende stap:** bronregister en adresbevestiging aanleveren. Daarna een gecontroleerde conceptsessie plannen in de daarvoor vrijgegeven omgeving; niet stilzwijgend de testmodus tot echte-klantroute promoveren. Voor de volledige “één folder”-route resteert technische media-/rechtenafwerking; een definitieve doorlooptijd vereist de opslag-/connector-keuze en passende vrijgave. De actuele synthetische demo is nu geleverd.

**Budget:** plafond 5.000 credits blijft leidend. Actueel agent-/totaalverbruik is **UNKNOWN**: geen uitleesbare creditsmeting beschikbaar. Geen betaalde AI/e-mail/media-provideroproep uitgevoerd; dat bewijst niet dat agentverbruik nul is of dat het plafond meetbaar bevestigd is.

**Welke beslissing kan Mati nu nemen?** Ontbrekend bronbewijs, nog onbevestigde verantwoordelijkheden en open veiligheidsacties signaleren. Geen echte Lomanstraat-feiten of veiligheidsgarantie; AI-output is hier niet aangevraagd.
